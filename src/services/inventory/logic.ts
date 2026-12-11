export interface RecipeIngredientRequirement {
  ingredientId: string;
  quantityRequired: number;
}

export interface OrderItemRecipeInput {
  menuItemId: string | null;
  quantity: number;
}

export function computeRecipeRequirements(
  items: OrderItemRecipeInput[],
  recipeByMenuItemId: Map<string, RecipeIngredientRequirement[]>
): Map<string, number> {
  const totals = new Map<string, number>();

  for (const item of items) {
    if (!item.menuItemId || item.quantity <= 0) continue;
    const reqs = recipeByMenuItemId.get(item.menuItemId);
    if (!reqs || reqs.length === 0) continue;

    for (const r of reqs) {
      const next = (totals.get(r.ingredientId) ?? 0) + r.quantityRequired * item.quantity;
      totals.set(r.ingredientId, Number(next.toFixed(3)));
    }
  }

  return totals;
}

export function buildStockMovementIdempotencyKey(
  type: 'ORDER_DEDUCTION' | 'ORDER_CANCEL_RESTORE',
  orderId: string,
  ingredientId: string
): string {
  return `${type.toLowerCase()}:${orderId}:${ingredientId}`;
}

export function isLowStock(
  currentQuantity: number | string,
  lowStockThreshold: number | string
): boolean {
  return Number(currentQuantity) <= Number(lowStockThreshold);
}
