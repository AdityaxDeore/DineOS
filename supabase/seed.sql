-- ============================================================
-- RestroOS — Clean Development Seed Data (Valid RFC-4122 UUIDs)
-- Run AFTER 00002_restroos_production_schema_and_rls.sql.
-- Safe to re-run: deletes demo tenant first (cascades cleanly).
-- ============================================================

DELETE FROM public.restaurants WHERE slug = 'spice-bistro';

-- 1. Restaurant (Spice Bistro)
INSERT INTO public.restaurants (
  id, slug, name, address, phone, email, currency, timezone, restaurant_type,
  tax_config, payment_config, ordering_preferences, onboarding_progress, order_sequence, is_active
) VALUES (
  '11111111-1111-4111-8111-111111111111',
  'spice-bistro',
  'Spice Bistro',
  '42 MG Road, Bangalore, Karnataka 560001',
  '+91 98765 43210',
  'hello@spicebistro.in',
  'INR',
  'Asia/Kolkata',
  'DINE_IN',
  '{"taxRatePercent":5,"serviceChargePercent":0,"gstin":null,"legalName":"Spice Bistro Hospitality Pvt Ltd","pricesIncludeTax":false}'::jsonb,
  '{"allowCash":true,"allowOnline":true,"upiId":"spicebistro@upi","razorpayKeyId":null,"razorpayKeySecretEncrypted":null}'::jsonb,
  '{"autoAcceptOrders":false,"allowGuestOrders":true,"enableGames":true,"autoOutOfStockOnZeroInventory":false,"overdueThresholdMinutes":15}'::jsonb,
  '{"profileCompleted":true,"menuAdded":true,"tablesConfigured":true,"qrGenerated":true,"staffInvited":false,"paymentsConfigured":true,"inventoryConfigured":true}'::jsonb,
  103,
  true
);

-- 2. Tables (unguessable random-hex QR tokens)
INSERT INTO public.restaurant_tables (id, restaurant_id, table_number, section, capacity, qr_token, is_active) VALUES
  ('21111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', 'A-1', 'Main Hall', 4, 'sb_qr_9f4b2c71a8e04d3fa1c8b90e4471d201', true),
  ('21111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111111', 'A-2', 'Main Hall', 2, 'sb_qr_8c3e1a90b7d1452eb2d9c01f5582e302', true),
  ('21111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-111111111111', 'A-3', 'Window',    6, 'sb_qr_7b2d0f81c6e2461dc3e0d12a6693f403', true),
  ('21111111-1111-4111-8111-111111111104', '11111111-1111-4111-8111-111111111111', 'B-1', 'Patio',     4, 'sb_qr_6a1c9e72d5f3470ed4f1e23b7704a504', true);

-- 3. Menu Categories
INSERT INTO public.menu_categories (id, restaurant_id, name, description, display_order, is_active) VALUES
  ('31111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', 'Starters',    'Char-grilled and crisp small plates', 1, true),
  ('31111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111111', 'Main Course', 'Signature curries and tandoor breads', 2, true),
  ('31111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-111111111111', 'Biryani',     'Slow-cooked dum rice dishes',          3, true),
  ('31111111-1111-4111-8111-111111111104', '11111111-1111-4111-8111-111111111111', 'Desserts',    'Warm Indian sweets',                   4, true),
  ('31111111-1111-4111-8111-111111111105', '11111111-1111-4111-8111-111111111111', 'Beverages',   'Chilled lassi and craft coolers',      5, true);

-- 4. Menu Items (paise)
INSERT INTO public.menu_items (id, restaurant_id, category_id, name, description, price_paise, dietary_type, is_available, is_popular, is_recommended, prep_time_minutes) VALUES
  ('41111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111101', 'Paneer Tikka',               'Char-grilled cottage cheese marinated in spiced yogurt with mint chutney', 24900, 'VEG',     true, true,  true,  12),
  ('41111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111101', 'Chicken 65',                 'Crisp South Indian spiced chicken with curry leaves and red chillies',     27900, 'NON_VEG', true, true,  false, 15),
  ('41111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111102', 'Butter Chicken',             'Tender tandoor chicken simmered in rich tomato makhani gravy',             32900, 'NON_VEG', true, true,  true,  20),
  ('41111111-1111-4111-8111-111111111104', '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111102', 'Dal Makhani',                '24-hour slow-cooked black lentils finished with cream and white butter',   21900, 'VEG',     true, false, true,  18),
  ('41111111-1111-4111-8111-111111111105', '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111102', 'Garlic Naan',                'Tandoor-baked flatbread brushed with roasted garlic butter',               4900,  'VEG',     true, true,  false, 5),
  ('41111111-1111-4111-8111-111111111106', '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111103', 'Hyderabadi Chicken Biryani', 'Aged basmati layered with spiced chicken and saffron, served with raita',  29900, 'NON_VEG', true, true,  true,  25),
  ('41111111-1111-4111-8111-111111111107', '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111103', 'Subz Dum Biryani',           'Seasonal vegetables and whole spices sealed in fragrant basmati rice',      22900, 'VEGAN',   true, false, false, 22),
  ('41111111-1111-4111-8111-111111111108', '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111104', 'Gulab Jamun (4 pcs)',        'Warm khoya dumplings steeped in rose and green cardamom syrup',            12900, 'VEG',     true, false, false, 5),
  ('41111111-1111-4111-8111-111111111109', '11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111105', 'Sweet Punjabi Lassi',        'Chilled churned yogurt topped with pistachio slivers',                     11900, 'VEG',     true, false, false, 4);

-- 5. Item Customizations (Variants & Add-ons)
INSERT INTO public.menu_item_customizations (id, restaurant_id, menu_item_id, group_name, option_type, name, price_delta_paise, is_required, max_selections, display_order) VALUES
  ('51111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', '41111111-1111-4111-8111-111111111101', 'Portion', 'VARIANT', 'Regular (6 pcs)', 0,     true,  1, 1),
  ('51111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111111', '41111111-1111-4111-8111-111111111101', 'Portion', 'VARIANT', 'Large (10 pcs)',  10000, true,  1, 2),
  ('51111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-111111111111', '41111111-1111-4111-8111-111111111101', 'Extras',  'ADDON',   'Extra Mint Chutney', 2900, false, 3, 1),
  ('51111111-1111-4111-8111-111111111104', '11111111-1111-4111-8111-111111111111', '41111111-1111-4111-8111-111111111103', 'Extras',  'ADDON',   'Extra Makhani Gravy', 3900, false, 2, 1),
  ('51111111-1111-4111-8111-111111111105', '11111111-1111-4111-8111-111111111111', '41111111-1111-4111-8111-111111111106', 'Extras',  'ADDON',   'Extra Boondi Raita', 2500, false, 2, 1);

-- 6. Ingredients, Inventory & Recipes
INSERT INTO public.ingredients (id, restaurant_id, name, sku, unit, cost_per_unit_paise, supplier) VALUES
  ('61111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', 'Basmati Rice',   'SKU-RICE-01', 'kg',     8500,  'FreshMart Wholesale'),
  ('61111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111111', 'Chicken Breast', 'SKU-CHK-01',  'kg',     22000, 'MeatCo'),
  ('61111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-111111111111', 'Paneer',         'SKU-PNR-01',  'kg',     32000, 'DairyFresh'),
  ('61111111-1111-4111-8111-111111111104', '11111111-1111-4111-8111-111111111111', 'Tomato Puree',   'SKU-TOM-01',  'liters', 4500,  'FreshMart Wholesale');

INSERT INTO public.inventory (id, restaurant_id, ingredient_id, current_quantity, low_stock_threshold) VALUES
  ('71111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', '61111111-1111-4111-8111-111111111101', 25.500, 5.000),
  ('71111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111111', '61111111-1111-4111-8111-111111111102', 8.200,  10.000),
  ('71111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-111111111111', '61111111-1111-4111-8111-111111111103', 4.500,  3.000),
  ('71111111-1111-4111-8111-111111111104', '11111111-1111-4111-8111-111111111111', '61111111-1111-4111-8111-111111111104', 12.000, 4.000);

INSERT INTO public.recipes (id, restaurant_id, menu_item_id, instructions) VALUES
  ('81111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', '41111111-1111-4111-8111-111111111103', 'Grill chicken, simmer in tomato makhani gravy 12 min.'),
  ('81111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111111', '41111111-1111-4111-8111-111111111106', 'Layer par-boiled basmati with spiced chicken, dum 25 min.');

INSERT INTO public.recipe_ingredients (id, restaurant_id, recipe_id, ingredient_id, quantity_required) VALUES
  ('91111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', '81111111-1111-4111-8111-111111111101', '61111111-1111-4111-8111-111111111102', 0.200),
  ('91111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111111', '81111111-1111-4111-8111-111111111101', '61111111-1111-4111-8111-111111111104', 0.080),
  ('91111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-111111111111', '81111111-1111-4111-8111-111111111102', '61111111-1111-4111-8111-111111111101', 0.250),
  ('91111111-1111-4111-8111-111111111104', '11111111-1111-4111-8111-111111111111', '81111111-1111-4111-8111-111111111102', '61111111-1111-4111-8111-111111111102', 0.180);

-- 7. Initial Low Stock Alert
INSERT INTO public.alerts (restaurant_id, type, priority, status, title, description, related_entity_type, related_entity_id, dedupe_key) VALUES
  ('11111111-1111-4111-8111-111111111111', 'LOW_STOCK', 'HIGH', 'OPEN', 'Low stock: Chicken Breast', 'Chicken Breast is below minimum threshold (8.200 kg remaining, threshold 10.000 kg)', 'ingredient', '61111111-1111-4111-8111-111111111102', 'low_stock:61111111-1111-4111-8111-111111111102');
