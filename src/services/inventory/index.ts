import 'server-only';
import type { ActiveMembershipContext } from '@/lib/auth/session';
import { requireSupabaseDb, unwrapData, unwrapList } from '@/lib/db';
import { DomainError } from '@/lib/errors';
import {
  mapIngredient,
  mapInventory,
  mapRecipe,
  mapStockMovement,
} from '@/lib/supabase/mappers';
import {
  adjustStockSchema,
  createIngredientSchema,
  upsertRecipeSchema,
} from '@/lib/validations/schemas';
import { createOrTouchAlert } from '@/services/alerts';
import { getRestaurantTimeZone } from '@/services/analytics';
import {
  buildStockMovementsCsv,
  buildStockOverviewCsv,
  fetchAllPages,
  inventoryCsvFilename,
  resolveMovementExportRange,
} from '@/services/inventory/export';
import { isLowStock } from '@/services/inventory/logic';
import { buildAlertDedupeKey } from '@/services/orders/logic';
import type {
  DbIngredientRow,
  DbInventoryRow,
  DbMenuItemRow,
  DbProfileRow,
  DbRecipeIngredientRow,
  DbRecipeRow,
  DbStockMovementRow,
} from '@/types/database';

export async function listInventoryOverview(restaurantId: string) {
  const db = requireSupabaseDb();

  const [ingRows, invRows, recipeRows, recipeIngRows, movementRows, dishRows] = await Promise.all([
    unwrapList(
      await db
        .from('ingredients')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .eq('is_active', true)
        .order('name', { ascending: true })
        .returns<DbIngredientRow[]>(),
      'listIngredients'
    ),
    unwrapList(
      await db
        .from('inventory')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .returns<DbInventoryRow[]>(),
      'listInventoryRows'
    ),
    unwrapList(
      await db
        .from('recipes')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .returns<DbRecipeRow[]>(),
      'listRecipes'
    ),
    unwrapList(
      await db
        .from('recipe_ingredients')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .returns<DbRecipeIngredientRow[]>(),
      'listRecipeIngredients'
    ),
    unwrapList(
      await db
        .from('stock_movements')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false })
        .limit(60)
        .returns<DbStockMovementRow[]>(),
      'listStockMovements'
    ),
    unwrapList(
      await db
        .from('menu_items')
        .select('id, name')
        .eq('restaurant_id', restaurantId)
        .eq('is_archived', false)
        .order('name', { ascending: true })
        .returns<Array<Pick<DbMenuItemRow, 'id' | 'name'>>>(),
      'listInventoryMenuItems'
    ),
  ]);

  const invByIng = new Map(invRows.map((inv) => [inv.ingredient_id, mapInventory(inv)]));
  const ingById = new Map(ingRows.map((i) => [i.id, mapIngredient(i)]));
  const dishNameById = new Map(dishRows.map((d) => [d.id, d.name]));

  const missingRecipeDishIds = Array.from(
    new Set(recipeRows.map((r) => r.menu_item_id).filter((id) => !dishNameById.has(id)))
  );
  if (missingRecipeDishIds.length > 0) {
    const extraDishes = unwrapList(
      await db
        .from('menu_items')
        .select('id, name')
        .in('id', missingRecipeDishIds)
        .returns<Array<Pick<DbMenuItemRow, 'id' | 'name'>>>(),
      'extraRecipeMenuItems'
    );
    extraDishes.forEach((d) => dishNameById.set(d.id, d.name));
  }

  const byRecipe = new Map<
    string,
    Array<{
      id: string;
      recipeId: string;
      ingredientId: string;
      ingredientName: string;
      unit: string;
      quantityRequired: string;
    }>
  >();

  for (const ri of recipeIngRows) {
    const ing = ingById.get(ri.ingredient_id);
    if (!ing) continue;
    const arr = byRecipe.get(ri.recipe_id) ?? [];
    arr.push({
      id: ri.id,
      recipeId: ri.recipe_id,
      ingredientId: ri.ingredient_id,
      ingredientName: ing.name,
      unit: ing.unit,
      quantityRequired: String(ri.quantity_required),
    });
    byRecipe.set(ri.recipe_id, arr);
  }

  return {
    ingredients: ingRows.map((row) => {
      const ing = mapIngredient(row);
      const inv = invByIng.get(ing.id);
      const currentQuantity = Number(inv?.currentQuantity ?? 0);
      const lowStockThreshold = Number(inv?.lowStockThreshold ?? 0);
      return {
        id: ing.id,
        name: ing.name,
        sku: ing.sku,
        unit: ing.unit,
        costPerUnitPaise: ing.costPerUnitPaise,
        supplier: ing.supplier,
        isActive: ing.isActive,
        currentQuantity,
        lowStockThreshold,
        updatedAt: inv?.updatedAt ?? ing.updatedAt,
        isLowStock: isLowStock(currentQuantity, lowStockThreshold),
      };
    }),
    recipes: recipeRows.map((r) => ({
      id: r.id,
      menuItemId: r.menu_item_id,
      menuItemName: dishNameById.get(r.menu_item_id) ?? 'Unknown item',
      instructions: r.instructions,
      ingredients: byRecipe.get(r.id) ?? [],
    })),
    movements: movementRows
      .map((mvRow) => {
        const mv = mapStockMovement(mvRow);
        const ing = ingById.get(mv.ingredientId);
        return {
          id: mv.id,
          ingredientId: mv.ingredientId,
          ingredientName: ing?.name ?? 'Ingredient',
          unit: ing?.unit ?? '',
          movementType: mv.movementType,
          quantityDelta: mv.quantityDelta,
          balanceAfter: mv.balanceAfter,
          notes: mv.notes,
          createdAt: mv.createdAt,
        };
      }),
    menuItems: dishRows,
  };
}

export async function createIngredient(
  actor: ActiveMembershipContext,
  rawInput: unknown,
  ipAddress?: string | null
) {
  const parsed = createIngredientSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError(parsed.error.issues[0]?.message || 'Invalid ingredient data', 400);
  }
  const input = parsed.data;
  const db = requireSupabaseDb();

  const createdRow = unwrapData<DbIngredientRow>(
    await db.rpc('rpc_create_ingredient', {
      p_restaurant_id: actor.restaurantId,
      p_actor_user_id: actor.userId,
      p_actor_member_id: actor.memberId,
      p_name: input.name,
      p_sku: input.sku || null,
      p_unit: input.unit,
      p_cost_per_unit_paise: input.costPerUnitPaise,
      p_supplier: input.supplier || null,
      p_initial_quantity: input.initialQuantity,
      p_low_stock_threshold: input.lowStockThreshold,
      p_ip_address: ipAddress ?? null,
    }),
    'rpc_create_ingredient'
  );

  const created = mapIngredient(createdRow);

  if (isLowStock(input.initialQuantity, input.lowStockThreshold)) {
    await createOrTouchAlert({
      restaurantId: actor.restaurantId,
      type: 'LOW_STOCK',
      title: `Low stock: ${input.name}`,
      description: `${input.name} is at ${input.initialQuantity} ${input.unit} (threshold ${input.lowStockThreshold} ${input.unit})`,
      relatedEntityType: 'ingredient',
      relatedEntityId: created.id,
      dedupeKey: buildAlertDedupeKey('LOW_STOCK', created.id),
    });
  }

  return created;
}

export async function adjustIngredientStock(
  actor: ActiveMembershipContext,
  ingredientId: string,
  rawInput: unknown,
  ipAddress?: string | null
) {
  const parsed = adjustStockSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError(parsed.error.issues[0]?.message || 'Invalid stock adjustment', 400);
  }
  const input = parsed.data;
  const db = requireSupabaseDb();

  const rpcRes = unwrapData<{
    ingredient: DbIngredientRow;
    inventory: DbInventoryRow;
    nextQty: number;
    nextThreshold: number;
  }>(
    await db.rpc('rpc_adjust_inventory_stock', {
      p_restaurant_id: actor.restaurantId,
      p_ingredient_id: ingredientId,
      p_actor_user_id: actor.userId,
      p_actor_member_id: actor.memberId,
      p_movement_type: input.movementType,
      p_quantity_delta: input.quantityDelta,
      p_low_stock_threshold: input.lowStockThreshold ?? null,
      p_notes: input.notes || null,
      p_ip_address: ipAddress ?? null,
    }),
    'rpc_adjust_inventory_stock'
  );

  const ingredient = mapIngredient(rpcRes.ingredient);
  const inventory = mapInventory(rpcRes.inventory);

  if (isLowStock(rpcRes.nextQty, rpcRes.nextThreshold)) {
    await createOrTouchAlert({
      restaurantId: actor.restaurantId,
      type: 'LOW_STOCK',
      title: `Low stock: ${ingredient.name}`,
      description: `${ingredient.name} is at ${Number(rpcRes.nextQty).toFixed(3)} ${ingredient.unit} (threshold ${Number(rpcRes.nextThreshold).toFixed(3)} ${ingredient.unit})`,
      relatedEntityType: 'ingredient',
      relatedEntityId: ingredient.id,
      dedupeKey: buildAlertDedupeKey('LOW_STOCK', ingredient.id),
    });
  }

  return {
    ingredient,
    inventory,
    nextQty: Number(rpcRes.nextQty),
    nextThreshold: Number(rpcRes.nextThreshold),
  };
}

export async function upsertRecipe(
  actor: ActiveMembershipContext,
  rawInput: unknown,
  ipAddress?: string | null
) {
  const parsed = upsertRecipeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError(parsed.error.issues[0]?.message || 'Invalid recipe payload', 400);
  }
  const input = parsed.data;
  const db = requireSupabaseDb();

  const recipeRow = unwrapData<DbRecipeRow>(
    await db.rpc('rpc_upsert_recipe', {
      p_restaurant_id: actor.restaurantId,
      p_actor_user_id: actor.userId,
      p_actor_member_id: actor.memberId,
      p_menu_item_id: input.menuItemId,
      p_instructions: input.instructions || null,
      p_ingredients: input.ingredients,
      p_ip_address: ipAddress ?? null,
    }),
    'rpc_upsert_recipe'
  );

  return mapRecipe(recipeRow);
}

/** CSV of the current stock overview for the active restaurant (#28). */
export async function exportStockOverviewCsv(restaurantId: string, exportedAt = new Date()) {
  const { ingredients } = await listInventoryOverview(restaurantId);
  return {
    csv: buildStockOverviewCsv(ingredients),
    filename: inventoryCsvFilename('stock', { exportedAt }),
  };
}

const PROFILE_LOOKUP_CHUNK = 200;

/**
 * CSV of stock movements for the active restaurant (#28), oldest first.
 * Without dates it covers the whole history; with both dates it covers those
 * restaurant-local calendar days. Every page is read, so long histories are
 * never silently cut short.
 */
export async function exportStockMovementsCsv(
  restaurantId: string,
  params: { from?: string | null; to?: string | null },
  exportedAt = new Date()
) {
  const timeZone = await getRestaurantTimeZone(restaurantId);
  const resolved = resolveMovementExportRange(params, { timeZone });
  if (!resolved.ok) throw new DomainError(resolved.error, 400);
  const range = resolved.range;
  const db = requireSupabaseDb();

  const movementRows = await fetchAllPages<DbStockMovementRow>(async (offset, limit) => {
    let query = db
      .from('stock_movements')
      .select('*')
      .eq('restaurant_id', restaurantId);
    if (range) {
      query = query
        .gte('created_at', range.from.toISOString())
        .lte('created_at', range.to.toISOString());
    }
    return unwrapList(
      await query
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + limit - 1)
        .returns<DbStockMovementRow[]>(),
      'exportStockMovements'
    );
  });

  // Inactive ingredients are included so older movements keep their names.
  const ingredientRows = await fetchAllPages<
    Pick<DbIngredientRow, 'id' | 'name' | 'sku' | 'unit'>
  >(async (offset, limit) =>
    unwrapList(
      await db
        .from('ingredients')
        .select('id, name, sku, unit')
        .eq('restaurant_id', restaurantId)
        .order('id', { ascending: true })
        .range(offset, offset + limit - 1)
        .returns<Array<Pick<DbIngredientRow, 'id' | 'name' | 'sku' | 'unit'>>>(),
      'exportStockIngredients'
    )
  );
  const ingredientById = new Map(ingredientRows.map((i) => [i.id, i]));

  const actorIds = Array.from(
    new Set(movementRows.map((m) => m.performed_by).filter((id): id is string => Boolean(id)))
  );
  const actorNameById = new Map<string, string>();
  for (let i = 0; i < actorIds.length; i += PROFILE_LOOKUP_CHUNK) {
    const profiles = unwrapList(
      await db
        .from('profiles')
        .select('id, full_name, email')
        .in('id', actorIds.slice(i, i + PROFILE_LOOKUP_CHUNK))
        .returns<Array<Pick<DbProfileRow, 'id' | 'full_name' | 'email'>>>(),
      'exportStockActors'
    );
    profiles.forEach((p) => actorNameById.set(p.id, p.full_name || p.email || 'Staff member'));
  }

  const rows = movementRows.map((row) => {
    const mv = mapStockMovement(row);
    const ing = ingredientById.get(mv.ingredientId);
    return {
      createdAt: mv.createdAt,
      ingredientName: ing?.name ?? 'Ingredient',
      sku: ing?.sku ?? null,
      unit: ing?.unit ?? '',
      movementType: mv.movementType,
      quantityDelta: mv.quantityDelta,
      balanceAfter: mv.balanceAfter,
      notes: mv.notes,
      // No performer means the system recorded it (for example an order deduction).
      actor: mv.performedBy ? (actorNameById.get(mv.performedBy) ?? 'Staff member') : 'System',
    };
  });

  return {
    csv: buildStockMovementsCsv(rows),
    filename: inventoryCsvFilename('movements', { range, exportedAt }),
  };
}
