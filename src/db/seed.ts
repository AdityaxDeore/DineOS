import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadLocalEnv() {
  const envPath = resolve(process.cwd(), '.env.local');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadLocalEnv();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment / .env.local');
    process.exit(1);
  }

  const supabase = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const demoRestaurantId = '11111111-1111-4111-8111-111111111111';

  const { error: delErr } = await supabase.from('restaurants').delete().eq('slug', 'spice-bistro');
  if (delErr) throw delErr;

  const { error: restErr } = await supabase.from('restaurants').insert({
    id: demoRestaurantId,
    slug: 'spice-bistro',
    name: 'Spice Bistro',
    address: '42 MG Road, Bangalore, Karnataka 560001',
    phone: '+91 98765 43210',
    email: 'hello@spicebistro.in',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    restaurant_type: 'DINE_IN',
    order_sequence: 103,
    onboarding_progress: {
      profileCompleted: true,
      menuAdded: true,
      tablesConfigured: true,
      qrGenerated: true,
      staffInvited: false,
      paymentsConfigured: true,
      inventoryConfigured: true,
    },
  });
  if (restErr) throw restErr;

  const { error: tblErr } = await supabase.from('restaurant_tables').insert([
    {
      id: '21111111-1111-4111-8111-111111111101',
      restaurant_id: demoRestaurantId,
      table_number: 'A-1',
      section: 'Main Hall',
      capacity: 4,
      qr_token: 'sb_qr_9f4b2c71a8e04d3fa1c8b90e4471d201',
    },
    {
      id: '21111111-1111-4111-8111-111111111102',
      restaurant_id: demoRestaurantId,
      table_number: 'A-2',
      section: 'Main Hall',
      capacity: 2,
      qr_token: 'sb_qr_8c3e1a90b7d1452eb2d9c01f5582e302',
    },
    {
      id: '21111111-1111-4111-8111-111111111103',
      restaurant_id: demoRestaurantId,
      table_number: 'A-3',
      section: 'Window',
      capacity: 6,
      qr_token: 'sb_qr_7b2d0f81c6e2461dc3e0d12a6693f403',
    },
    {
      id: '21111111-1111-4111-8111-111111111104',
      restaurant_id: demoRestaurantId,
      table_number: 'B-1',
      section: 'Patio',
      capacity: 4,
      qr_token: 'sb_qr_6a1c9e72d5f3470ed4f1e23b7704a504',
    },
  ]);
  if (tblErr) throw tblErr;

  const catIds = {
    starters: '31111111-1111-4111-8111-111111111101',
    mains: '31111111-1111-4111-8111-111111111102',
    biryani: '31111111-1111-4111-8111-111111111103',
    desserts: '31111111-1111-4111-8111-111111111104',
    drinks: '31111111-1111-4111-8111-111111111105',
  };

  const { error: catErr } = await supabase.from('menu_categories').insert([
    { id: catIds.starters, restaurant_id: demoRestaurantId, name: 'Starters', description: 'Char-grilled small plates', display_order: 1 },
    { id: catIds.mains, restaurant_id: demoRestaurantId, name: 'Main Course', description: 'Signature curries & breads', display_order: 2 },
    { id: catIds.biryani, restaurant_id: demoRestaurantId, name: 'Biryani', description: 'Slow-cooked dum rice', display_order: 3 },
    { id: catIds.desserts, restaurant_id: demoRestaurantId, name: 'Desserts', description: 'Warm sweets', display_order: 4 },
    { id: catIds.drinks, restaurant_id: demoRestaurantId, name: 'Beverages', description: 'Chilled lassi & coolers', display_order: 5 },
  ]);
  if (catErr) throw catErr;

  const { error: itemErr } = await supabase.from('menu_items').insert([
    {
      id: '41111111-1111-4111-8111-111111111101',
      restaurant_id: demoRestaurantId,
      category_id: catIds.starters,
      name: 'Paneer Tikka',
      description: 'Char-grilled cottage cheese marinated in spiced yogurt with mint chutney',
      price_paise: 24900,
      dietary_type: 'VEG',
      is_popular: true,
      is_recommended: true,
      prep_time_minutes: 12,
    },
    {
      id: '41111111-1111-4111-8111-111111111103',
      restaurant_id: demoRestaurantId,
      category_id: catIds.mains,
      name: 'Butter Chicken',
      description: 'Tender tandoor chicken simmered in rich tomato makhani gravy',
      price_paise: 32900,
      dietary_type: 'NON_VEG',
      is_popular: true,
      is_recommended: true,
      prep_time_minutes: 20,
    },
    {
      id: '41111111-1111-4111-8111-111111111105',
      restaurant_id: demoRestaurantId,
      category_id: catIds.mains,
      name: 'Garlic Naan',
      description: 'Tandoor-baked flatbread brushed with roasted garlic butter',
      price_paise: 4900,
      dietary_type: 'VEG',
      is_popular: true,
      prep_time_minutes: 5,
    },
    {
      id: '41111111-1111-4111-8111-111111111106',
      restaurant_id: demoRestaurantId,
      category_id: catIds.biryani,
      name: 'Hyderabadi Chicken Biryani',
      description: 'Aged basmati layered with spiced chicken and saffron, served with raita',
      price_paise: 29900,
      dietary_type: 'NON_VEG',
      is_popular: true,
      is_recommended: true,
      prep_time_minutes: 25,
    },
  ]);
  if (itemErr) throw itemErr;

  const { error: custErr } = await supabase.from('menu_item_customizations').insert([
    {
      id: '51111111-1111-4111-8111-111111111101',
      restaurant_id: demoRestaurantId,
      menu_item_id: '41111111-1111-4111-8111-111111111101',
      group_name: 'Portion',
      option_type: 'VARIANT',
      name: 'Regular (6 pcs)',
      price_delta_paise: 0,
      is_required: true,
    },
    {
      id: '51111111-1111-4111-8111-111111111102',
      restaurant_id: demoRestaurantId,
      menu_item_id: '41111111-1111-4111-8111-111111111101',
      group_name: 'Portion',
      option_type: 'VARIANT',
      name: 'Large (10 pcs)',
      price_delta_paise: 10000,
      is_required: true,
    },
  ]);
  if (custErr) throw custErr;

  const { error: ingErr } = await supabase.from('ingredients').insert([
    {
      id: '61111111-1111-4111-8111-111111111101',
      restaurant_id: demoRestaurantId,
      name: 'Basmati Rice',
      sku: 'SKU-RICE-01',
      unit: 'kg',
      cost_per_unit_paise: 8500,
      supplier: 'FreshMart Wholesale',
    },
    {
      id: '61111111-1111-4111-8111-111111111102',
      restaurant_id: demoRestaurantId,
      name: 'Chicken Breast',
      sku: 'SKU-CHK-01',
      unit: 'kg',
      cost_per_unit_paise: 22000,
      supplier: 'MeatCo',
    },
  ]);
  if (ingErr) throw ingErr;

  const { error: invErr } = await supabase.from('inventory').insert([
    {
      restaurant_id: demoRestaurantId,
      ingredient_id: '61111111-1111-4111-8111-111111111101',
      current_quantity: '25.500',
      low_stock_threshold: '5.000',
    },
    {
      restaurant_id: demoRestaurantId,
      ingredient_id: '61111111-1111-4111-8111-111111111102',
      current_quantity: '8.200',
      low_stock_threshold: '10.000',
    },
  ]);
  if (invErr) throw invErr;

  const { error: recErr } = await supabase.from('recipes').insert({
    id: '81111111-1111-4111-8111-111111111102',
    restaurant_id: demoRestaurantId,
    menu_item_id: '41111111-1111-4111-8111-111111111106',
    instructions: 'Layer par-boiled basmati with spiced chicken, dum 25 min.',
  });
  if (recErr) throw recErr;

  const { error: recIngErr } = await supabase.from('recipe_ingredients').insert([
    {
      restaurant_id: demoRestaurantId,
      recipe_id: '81111111-1111-4111-8111-111111111102',
      ingredient_id: '61111111-1111-4111-8111-111111111101',
      quantity_required: '0.250',
    },
    {
      restaurant_id: demoRestaurantId,
      recipe_id: '81111111-1111-4111-8111-111111111102',
      ingredient_id: '61111111-1111-4111-8111-111111111102',
      quantity_required: '0.180',
    },
  ]);
  if (recIngErr) throw recIngErr;

  const { error: alertErr } = await supabase.from('alerts').insert({
    restaurant_id: demoRestaurantId,
    type: 'LOW_STOCK',
    priority: 'HIGH',
    status: 'OPEN',
    title: 'Low stock: Chicken Breast',
    description: 'Chicken Breast is below minimum threshold (8.200 kg remaining, threshold 10.000 kg)',
    related_entity_type: 'ingredient',
    related_entity_id: '61111111-1111-4111-8111-111111111102',
    dedupe_key: 'low_stock:61111111-1111-4111-8111-111111111102',
  });
  if (alertErr) throw alertErr;

  console.log('RestroOS Supabase seed completed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
