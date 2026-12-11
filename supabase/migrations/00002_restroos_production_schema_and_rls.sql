-- ============================================================
-- RestroOS Production Schema, Indexes, Strict RLS, Realtime & Storage
-- Brings database to the normalized 33-table multi-tenant schema.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. ENUMS
DO $$ BEGIN CREATE TYPE member_role AS ENUM ('OWNER', 'MANAGER', 'WAITER', 'KITCHEN', 'CUSTOMER'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE member_status AS ENUM ('INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE invitation_status AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE table_session_status AS ENUM ('ACTIVE', 'CLOSING', 'CLOSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE order_status AS ENUM ('PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'COMPLETED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE payment_method AS ENUM ('UPI', 'CASH', 'CARD', 'NETBANKING'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE payment_status AS ENUM ('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE document_type AS ENUM ('ORDER_CONFIRMATION', 'PAYMENT_RECEIPT', 'GST_TAX_INVOICE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE split_type AS ENUM ('EQUAL', 'ITEM_BASED', 'CUSTOM'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE bill_split_status AS ENUM ('OPEN', 'PARTIALLY_PAID', 'SETTLED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE alert_type AS ENUM ('NEW_ORDER', 'ORDER_READY', 'CALL_WAITER', 'BILL_REQUEST', 'LOW_STOCK', 'PAYMENT_FAILED', 'ORDER_DELAYED', 'CUSTOMER_FEEDBACK'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE alert_priority AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE alert_status AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE stock_movement_type AS ENUM ('RESTOCK', 'ORDER_DEDUCTION', 'ORDER_CANCEL_RESTORE', 'ADJUSTMENT', 'WASTAGE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE game_type AS ENUM ('TIC_TAC_TOE', 'TRIVIA', 'ROCK_PAPER_SCISSORS', 'CONNECT_FOUR'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE game_mode AS ENUM ('SAME_TABLE', 'CROSS_TABLE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE game_status AS ENUM ('PENDING_INVITE', 'ACTIVE', 'COMPLETED', 'DECLINED', 'EXPIRED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE game_player_status AS ENUM ('INVITED', 'ACCEPTED', 'DECLINED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE dietary_type AS ENUM ('VEG', 'NON_VEG', 'EGG', 'VEGAN'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE customization_type AS ENUM ('VARIANT', 'ADDON'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. CORE TENANTS & IDENTITY
CREATE TABLE IF NOT EXISTS public.restaurants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  logo_url TEXT,
  cover_image_url TEXT,
  address TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  restaurant_type TEXT NOT NULL DEFAULT 'DINE_IN',
  opening_hours JSONB NOT NULL DEFAULT '{"mon":"09:00-23:00","tue":"09:00-23:00","wed":"09:00-23:00","thu":"09:00-23:00","fri":"09:00-23:00","sat":"09:00-23:00","sun":"09:00-23:00"}'::jsonb,
  tax_config JSONB NOT NULL DEFAULT '{"taxRatePercent":5,"serviceChargePercent":0,"gstin":null,"legalName":null,"pricesIncludeTax":false}'::jsonb,
  payment_config JSONB NOT NULL DEFAULT '{"allowCash":true,"allowOnline":true,"upiId":null,"razorpayKeyId":null,"razorpayKeySecretEncrypted":null}'::jsonb,
  ordering_preferences JSONB NOT NULL DEFAULT '{"autoAcceptOrders":false,"allowGuestOrders":true,"enableGames":true,"autoOutOfStockOnZeroInventory":false,"overdueThresholdMinutes":15}'::jsonb,
  onboarding_progress JSONB NOT NULL DEFAULT '{"profileCompleted":true,"menuAdded":false,"tablesConfigured":false,"qrGenerated":false,"staffInvited":false,"paymentsConfigured":false,"inventoryConfigured":false}'::jsonb,
  order_sequence INT NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_restaurants_slug ON public.restaurants(slug);
CREATE INDEX IF NOT EXISTS idx_restaurants_active ON public.restaurants(is_active);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  phone TEXT,
  email TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles(phone);

CREATE TABLE IF NOT EXISTS public.restaurant_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role member_role NOT NULL,
  status member_status NOT NULL DEFAULT 'ACTIVE',
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  department TEXT,
  assigned_section TEXT,
  pin_hash TEXT,
  pin_failed_attempts INT NOT NULL DEFAULT 0,
  pin_locked_until TIMESTAMPTZ,
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  last_active_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_restaurant_members_active
  ON public.restaurant_members(restaurant_id, user_id)
  WHERE status IN ('INVITED', 'ACTIVE', 'SUSPENDED');
CREATE INDEX IF NOT EXISTS idx_restaurant_members_restaurant_status ON public.restaurant_members(restaurant_id, status);
CREATE INDEX IF NOT EXISTS idx_restaurant_members_user ON public.restaurant_members(user_id);

CREATE TABLE IF NOT EXISTS public.staff_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  role member_role NOT NULL,
  department TEXT,
  assigned_section TEXT,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  invitation_token_hash TEXT NOT NULL,
  invited_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status invitation_status NOT NULL DEFAULT 'PENDING',
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  accepted_by_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_invitations_token_hash ON public.staff_invitations(invitation_token_hash);
CREATE INDEX IF NOT EXISTS idx_staff_invitations_restaurant_status ON public.staff_invitations(restaurant_id, status);
CREATE INDEX IF NOT EXISTS idx_staff_invitations_email ON public.staff_invitations(email);

CREATE TABLE IF NOT EXISTS public.staff_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID REFERENCES public.restaurants(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_member_id UUID REFERENCES public.restaurant_members(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_staff_audit_logs_restaurant_created ON public.staff_audit_logs(restaurant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_staff_audit_logs_actor ON public.staff_audit_logs(actor_user_id);

CREATE TABLE IF NOT EXISTS public.staff_pin_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.restaurant_members(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_pin_sessions_token_hash ON public.staff_pin_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_staff_pin_sessions_member ON public.staff_pin_sessions(member_id);
CREATE INDEX IF NOT EXISTS idx_staff_pin_sessions_restaurant ON public.staff_pin_sessions(restaurant_id);

-- 3. TABLES & DINING SESSIONS
CREATE TABLE IF NOT EXISTS public.restaurant_tables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  table_number TEXT NOT NULL,
  section TEXT DEFAULT 'Main',
  capacity INT NOT NULL DEFAULT 4 CHECK (capacity > 0),
  qr_token TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  assigned_waiter_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_restaurant_tables_number ON public.restaurant_tables(restaurant_id, table_number);
CREATE UNIQUE INDEX IF NOT EXISTS uq_restaurant_tables_qr_token ON public.restaurant_tables(qr_token);
CREATE INDEX IF NOT EXISTS idx_restaurant_tables_restaurant ON public.restaurant_tables(restaurant_id, is_active);

CREATE TABLE IF NOT EXISTS public.table_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  table_id UUID NOT NULL REFERENCES public.restaurant_tables(id) ON DELETE CASCADE,
  status table_session_status NOT NULL DEFAULT 'ACTIVE',
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  closed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_table_sessions_one_active_per_table
  ON public.table_sessions(table_id) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_table_sessions_restaurant_status ON public.table_sessions(restaurant_id, status);
CREATE INDEX IF NOT EXISTS idx_table_sessions_table ON public.table_sessions(table_id);

CREATE TABLE IF NOT EXISTS public.table_session_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  table_session_id UUID NOT NULL REFERENCES public.table_sessions(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  guest_session_id TEXT,
  display_name TEXT NOT NULL DEFAULT 'Guest',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (customer_id IS NOT NULL OR guest_session_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_tsp_session ON public.table_session_participants(table_session_id);
CREATE INDEX IF NOT EXISTS idx_tsp_customer ON public.table_session_participants(customer_id);
CREATE INDEX IF NOT EXISTS idx_tsp_restaurant ON public.table_session_participants(restaurant_id);

-- 4. MENU
CREATE TABLE IF NOT EXISTS public.menu_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  display_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_menu_categories_restaurant_order ON public.menu_categories(restaurant_id, is_active, display_order);

CREATE TABLE IF NOT EXISTS public.menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.menu_categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  price_paise INT NOT NULL CHECK (price_paise >= 0),
  image_url TEXT,
  dietary_type dietary_type NOT NULL DEFAULT 'VEG',
  prep_time_minutes INT NOT NULL DEFAULT 15 CHECK (prep_time_minutes >= 0),
  is_available BOOLEAN NOT NULL DEFAULT true,
  is_popular BOOLEAN NOT NULL DEFAULT false,
  is_recommended BOOLEAN NOT NULL DEFAULT false,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_menu_items_restaurant_cat ON public.menu_items(restaurant_id, category_id, is_archived);
CREATE INDEX IF NOT EXISTS idx_menu_items_available ON public.menu_items(restaurant_id, is_available);

CREATE TABLE IF NOT EXISTS public.menu_item_customizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  group_name TEXT NOT NULL,
  option_type customization_type NOT NULL DEFAULT 'ADDON',
  name TEXT NOT NULL,
  price_delta_paise INT NOT NULL DEFAULT 0,
  is_required BOOLEAN NOT NULL DEFAULT false,
  max_selections INT NOT NULL DEFAULT 1,
  is_available BOOLEAN NOT NULL DEFAULT true,
  display_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_menu_item_customizations_item ON public.menu_item_customizations(menu_item_id);
CREATE INDEX IF NOT EXISTS idx_menu_item_customizations_restaurant ON public.menu_item_customizations(restaurant_id);

-- 5. ORDERS
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  table_id UUID REFERENCES public.restaurant_tables(id) ON DELETE SET NULL,
  table_session_id UUID REFERENCES public.table_sessions(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  guest_session_id TEXT,
  order_number INT NOT NULL,
  status order_status NOT NULL DEFAULT 'PLACED',
  subtotal_paise INT NOT NULL CHECK (subtotal_paise >= 0),
  tax_amount_paise INT NOT NULL DEFAULT 0,
  service_charge_paise INT NOT NULL DEFAULT 0,
  discount_amount_paise INT NOT NULL DEFAULT 0,
  total_amount_paise INT NOT NULL CHECK (total_amount_paise >= 0),
  payment_status payment_status NOT NULL DEFAULT 'PENDING',
  preferred_payment_method payment_method,
  special_instructions TEXT,
  inventory_deducted_at TIMESTAMPTZ,
  inventory_restored_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_restaurant_order_number ON public.orders(restaurant_id, order_number);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant_status_created ON public.orders(restaurant_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_table ON public.orders(table_id);
CREATE INDEX IF NOT EXISTS idx_orders_table_session ON public.orders(table_session_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON public.orders(customer_id);

CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  menu_item_id UUID REFERENCES public.menu_items(id) ON DELETE SET NULL,
  item_name_snapshot TEXT NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price_snapshot_paise INT NOT NULL,
  customization_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  special_instructions TEXT,
  total_price_paise INT NOT NULL CHECK (total_price_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_restaurant ON public.order_items(restaurant_id);

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  previous_status order_status,
  new_status order_status NOT NULL,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_status_history_order ON public.order_status_history(order_id, changed_at);
CREATE INDEX IF NOT EXISTS idx_order_status_history_restaurant ON public.order_status_history(restaurant_id);

-- 6. BILL SPLITS, PAYMENTS & RECEIPTS
CREATE TABLE IF NOT EXISTS public.bill_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  split_type split_type NOT NULL,
  total_amount_paise INT NOT NULL,
  status bill_split_status NOT NULL DEFAULT 'OPEN',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_bill_splits_order ON public.bill_splits(order_id);
CREATE INDEX IF NOT EXISTS idx_bill_splits_restaurant_status ON public.bill_splits(restaurant_id, status);

CREATE TABLE IF NOT EXISTS public.split_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  bill_split_id UUID NOT NULL REFERENCES public.bill_splits(id) ON DELETE CASCADE,
  participant_name TEXT NOT NULL,
  customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  guest_session_id TEXT,
  subtotal_paise INT NOT NULL DEFAULT 0,
  tax_paise INT NOT NULL DEFAULT 0,
  discount_paise INT NOT NULL DEFAULT 0,
  amount_due_paise INT NOT NULL CHECK (amount_due_paise >= 0),
  amount_paid_paise INT NOT NULL DEFAULT 0 CHECK (amount_paid_paise >= 0),
  payment_method payment_method,
  payment_status payment_status NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_split_participants_split ON public.split_participants(bill_split_id);
CREATE INDEX IF NOT EXISTS idx_split_participants_restaurant ON public.split_participants(restaurant_id);

CREATE TABLE IF NOT EXISTS public.split_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  bill_split_id UUID NOT NULL REFERENCES public.bill_splits(id) ON DELETE CASCADE,
  split_participant_id UUID NOT NULL REFERENCES public.split_participants(id) ON DELETE CASCADE,
  order_item_id UUID NOT NULL REFERENCES public.order_items(id) ON DELETE CASCADE,
  quantity_allocated NUMERIC(8,3) NOT NULL CHECK (quantity_allocated > 0),
  amount_paise INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_split_items_split ON public.split_items(bill_split_id);
CREATE INDEX IF NOT EXISTS idx_split_items_order_item ON public.split_items(order_item_id);
CREATE INDEX IF NOT EXISTS idx_split_items_restaurant ON public.split_items(restaurant_id);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  split_participant_id UUID REFERENCES public.split_participants(id) ON DELETE SET NULL,
  amount_paise INT NOT NULL CHECK (amount_paise > 0),
  method payment_method NOT NULL,
  status payment_status NOT NULL DEFAULT 'PENDING',
  idempotency_key TEXT NOT NULL,
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  razorpay_signature TEXT,
  confirmed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_at TIMESTAMPTZ,
  failure_reason TEXT,
  refunded_amount_paise INT NOT NULL DEFAULT 0 CHECK (refunded_amount_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_idempotency_key ON public.payments(idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_razorpay_order_id ON public.payments(razorpay_order_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_razorpay_payment_id ON public.payments(razorpay_payment_id);
CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_restaurant_status_created ON public.payments(restaurant_id, status, created_at);

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID REFERENCES public.restaurants(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'RAZORPAY',
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'PROCESSED',
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_webhook_events_event_id ON public.payment_webhook_events(event_id);
CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_restaurant ON public.payment_webhook_events(restaurant_id, processed_at);

CREATE TABLE IF NOT EXISTS public.receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  receipt_number TEXT NOT NULL,
  document_type document_type NOT NULL DEFAULT 'ORDER_CONFIRMATION',
  snapshot_data JSONB NOT NULL,
  storage_path TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_receipts_restaurant_number ON public.receipts(restaurant_id, receipt_number);
CREATE UNIQUE INDEX IF NOT EXISTS uq_receipts_order ON public.receipts(order_id);
CREATE INDEX IF NOT EXISTS idx_receipts_restaurant_generated ON public.receipts(restaurant_id, generated_at);
CREATE INDEX IF NOT EXISTS idx_receipts_customer ON public.receipts(customer_id);

-- 7. INVENTORY & RECIPES
CREATE TABLE IF NOT EXISTS public.ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sku TEXT,
  unit TEXT NOT NULL,
  cost_per_unit_paise INT NOT NULL DEFAULT 0 CHECK (cost_per_unit_paise >= 0),
  supplier TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ingredients_restaurant_name ON public.ingredients(restaurant_id, name);
CREATE INDEX IF NOT EXISTS idx_ingredients_restaurant ON public.ingredients(restaurant_id, is_active);

CREATE TABLE IF NOT EXISTS public.inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  current_quantity NUMERIC(12,3) NOT NULL DEFAULT 0.000,
  low_stock_threshold NUMERIC(12,3) NOT NULL DEFAULT 0.000,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_ingredient ON public.inventory(ingredient_id);
CREATE INDEX IF NOT EXISTS idx_inventory_restaurant ON public.inventory(restaurant_id);

CREATE TABLE IF NOT EXISTS public.recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  instructions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_recipes_menu_item ON public.recipes(menu_item_id);
CREATE INDEX IF NOT EXISTS idx_recipes_restaurant ON public.recipes(restaurant_id);

CREATE TABLE IF NOT EXISTS public.recipe_ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  recipe_id UUID NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  quantity_required NUMERIC(12,3) NOT NULL CHECK (quantity_required > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_recipe_ingredients_pair ON public.recipe_ingredients(recipe_id, ingredient_id);
CREATE INDEX IF NOT EXISTS idx_recipe_ingredients_restaurant ON public.recipe_ingredients(restaurant_id);

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  movement_type stock_movement_type NOT NULL,
  quantity_delta NUMERIC(12,3) NOT NULL,
  balance_after NUMERIC(12,3) NOT NULL,
  reference_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  idempotency_key TEXT,
  notes TEXT,
  performed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_stock_movements_idempotency ON public.stock_movements(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_stock_movements_restaurant_created ON public.stock_movements(restaurant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_stock_movements_ingredient ON public.stock_movements(ingredient_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_order ON public.stock_movements(reference_order_id);

-- 8. FEEDBACK, ALERTS, NOTIFICATIONS & GAMES
CREATE TABLE IF NOT EXISTS public.feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  guest_session_id TEXT,
  overall_rating INT NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
  food_rating INT NOT NULL CHECK (food_rating BETWEEN 1 AND 5),
  service_rating INT NOT NULL CHECK (service_rating BETWEEN 1 AND 5),
  wait_time_rating INT NOT NULL CHECK (wait_time_rating BETWEEN 1 AND 5),
  review TEXT,
  is_complaint BOOLEAN NOT NULL DEFAULT false,
  edit_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_feedback_order ON public.feedback(order_id);
CREATE INDEX IF NOT EXISTS idx_feedback_restaurant_created ON public.feedback(restaurant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_feedback_customer ON public.feedback(customer_id);

CREATE TABLE IF NOT EXISTS public.alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  type alert_type NOT NULL,
  priority alert_priority NOT NULL DEFAULT 'MEDIUM',
  status alert_status NOT NULL DEFAULT 'OPEN',
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  related_entity_type TEXT,
  related_entity_id UUID,
  dedupe_key TEXT,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  acknowledged_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_alerts_open_dedupe
  ON public.alerts(restaurant_id, dedupe_key)
  WHERE status != 'RESOLVED' AND dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_alerts_restaurant_status_created ON public.alerts(restaurant_id, status, created_at);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_restaurant ON public.notifications(restaurant_id);

CREATE TABLE IF NOT EXISTS public.games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  game_type game_type NOT NULL,
  mode game_mode NOT NULL DEFAULT 'SAME_TABLE',
  status game_status NOT NULL DEFAULT 'PENDING_INVITE',
  host_table_id UUID NOT NULL REFERENCES public.restaurant_tables(id) ON DELETE CASCADE,
  host_session_id UUID NOT NULL REFERENCES public.table_sessions(id) ON DELETE CASCADE,
  invited_table_id UUID REFERENCES public.restaurant_tables(id) ON DELETE SET NULL,
  invited_session_id UUID REFERENCES public.table_sessions(id) ON DELETE SET NULL,
  state JSONB NOT NULL DEFAULT '{}'::jsonb,
  current_turn_player_id UUID,
  winner_player_id UUID,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_games_restaurant_status ON public.games(restaurant_id, status);
CREATE INDEX IF NOT EXISTS idx_games_host_session ON public.games(host_session_id);
CREATE INDEX IF NOT EXISTS idx_games_invited_session ON public.games(invited_session_id);

CREATE TABLE IF NOT EXISTS public.game_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  table_id UUID NOT NULL REFERENCES public.restaurant_tables(id) ON DELETE CASCADE,
  table_session_id UUID NOT NULL REFERENCES public.table_sessions(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  guest_session_id TEXT,
  display_name TEXT NOT NULL,
  symbol_or_slot TEXT NOT NULL,
  score INT NOT NULL DEFAULT 0,
  status game_player_status NOT NULL DEFAULT 'INVITED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_game_players_game ON public.game_players(game_id);
CREATE INDEX IF NOT EXISTS idx_game_players_session ON public.game_players(table_session_id);
CREATE INDEX IF NOT EXISTS idx_game_players_restaurant ON public.game_players(restaurant_id);

CREATE TABLE IF NOT EXISTS public.game_moves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.game_players(id) ON DELETE CASCADE,
  move_number INT NOT NULL,
  move_payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_game_moves_seq ON public.game_moves(game_id, move_number);
CREATE INDEX IF NOT EXISTS idx_game_moves_game ON public.game_moves(game_id);
CREATE INDEX IF NOT EXISTS idx_game_moves_restaurant ON public.game_moves(restaurant_id);

-- 9. DROP INSECURE PROTOTYPE POLICIES IF PRESENT
DO $$ BEGIN
  DROP POLICY IF EXISTS "Public restaurants read" ON public.restaurants;
  DROP POLICY IF EXISTS "Public menu_categories read" ON public.menu_categories;
  DROP POLICY IF EXISTS "Public menu_items read" ON public.menu_items;
  DROP POLICY IF EXISTS "Staff read restaurant orders" ON public.orders;
  DROP POLICY IF EXISTS "Staff insert/update restaurant orders" ON public.orders;
  DROP POLICY IF EXISTS "Users read own profile" ON public.profiles;
  DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
EXCEPTION WHEN undefined_table THEN NULL;
END $$;
DO $$ BEGIN
  DROP POLICY IF EXISTS "Public tables read" ON public.tables;
EXCEPTION WHEN undefined_table THEN NULL;
END $$;

-- 10. ENABLE RLS ON ALL 33 TABLES
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_pin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.table_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.table_session_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_customizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.split_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.split_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_moves ENABLE ROW LEVEL SECURITY;

-- 11. SECURITY DEFINER MEMBERSHIP HELPERS
CREATE OR REPLACE FUNCTION public.is_active_member(p_restaurant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.restaurant_members rm
    WHERE rm.restaurant_id = p_restaurant_id
      AND rm.user_id = auth.uid()
      AND rm.status = 'ACTIVE'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_restaurant_role(p_restaurant_id UUID, p_roles member_role[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.restaurant_members rm
    WHERE rm.restaurant_id = p_restaurant_id
      AND rm.user_id = auth.uid()
      AND rm.status = 'ACTIVE'
      AND rm.role = ANY(p_roles)
  );
$$;

-- 12. STRICT TENANT-ISOLATED RLS POLICIES
-- Profiles
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles FOR SELECT USING (auth.uid() = id);
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);

-- Restaurants: members read own restaurant; only owners update
DROP POLICY IF EXISTS "restaurants_member_read" ON public.restaurants;
CREATE POLICY "restaurants_member_read" ON public.restaurants FOR SELECT USING (public.is_active_member(id));
DROP POLICY IF EXISTS "restaurants_owner_update" ON public.restaurants;
CREATE POLICY "restaurants_owner_update" ON public.restaurants FOR UPDATE USING (public.has_restaurant_role(id, ARRAY['OWNER']::member_role[]));

-- Restaurant Members
DROP POLICY IF EXISTS "members_self_or_manager_read" ON public.restaurant_members;
CREATE POLICY "members_self_or_manager_read" ON public.restaurant_members
  FOR SELECT USING (user_id = auth.uid() OR public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER']::member_role[]));

-- Staff Invitations & Audit Logs & PIN sessions (staff/admin only)
DROP POLICY IF EXISTS "invitations_admin_read" ON public.staff_invitations;
CREATE POLICY "invitations_admin_read" ON public.staff_invitations
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER']::member_role[]));
DROP POLICY IF EXISTS "audit_logs_admin_read" ON public.staff_audit_logs;
CREATE POLICY "audit_logs_admin_read" ON public.staff_audit_logs
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER']::member_role[]));
DROP POLICY IF EXISTS "pin_sessions_admin_read" ON public.staff_pin_sessions;
CREATE POLICY "pin_sessions_admin_read" ON public.staff_pin_sessions
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER']::member_role[]));

-- Tables & Sessions (NO anonymous direct table reads of qr_token!)
DROP POLICY IF EXISTS "tables_member_read" ON public.restaurant_tables;
CREATE POLICY "tables_member_read" ON public.restaurant_tables
  FOR SELECT USING (public.is_active_member(restaurant_id));
DROP POLICY IF EXISTS "table_sessions_member_read" ON public.table_sessions;
CREATE POLICY "table_sessions_member_read" ON public.table_sessions
  FOR SELECT USING (public.is_active_member(restaurant_id));
DROP POLICY IF EXISTS "tsp_member_read" ON public.table_session_participants;
CREATE POLICY "tsp_member_read" ON public.table_session_participants
  FOR SELECT USING (customer_id = auth.uid() OR public.is_active_member(restaurant_id));

-- Menu (Active non-archived public menu items readable, management restricted to OWNER/MANAGER)
DROP POLICY IF EXISTS "menu_categories_read" ON public.menu_categories;
CREATE POLICY "menu_categories_read" ON public.menu_categories
  FOR SELECT USING ((is_active = true AND archived_at IS NULL) OR public.is_active_member(restaurant_id));
DROP POLICY IF EXISTS "menu_items_read" ON public.menu_items;
CREATE POLICY "menu_items_read" ON public.menu_items
  FOR SELECT USING ((is_available = true AND is_archived = false) OR public.is_active_member(restaurant_id));
DROP POLICY IF EXISTS "menu_customizations_read" ON public.menu_item_customizations;
CREATE POLICY "menu_customizations_read" ON public.menu_item_customizations
  FOR SELECT USING (is_available = true OR public.is_active_member(restaurant_id));

-- Orders & Order Items & History (Authenticated customer sees own orders; staff sees tenant orders)
DROP POLICY IF EXISTS "orders_tenant_or_owner_read" ON public.orders;
CREATE POLICY "orders_tenant_or_owner_read" ON public.orders
  FOR SELECT USING (customer_id = auth.uid() OR public.is_active_member(restaurant_id));
DROP POLICY IF EXISTS "order_items_tenant_or_owner_read" ON public.order_items;
CREATE POLICY "order_items_tenant_or_owner_read" ON public.order_items
  FOR SELECT USING (
    public.is_active_member(restaurant_id) OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND o.customer_id = auth.uid()
    )
  );
DROP POLICY IF EXISTS "order_history_tenant_or_owner_read" ON public.order_status_history;
CREATE POLICY "order_history_tenant_or_owner_read" ON public.order_status_history
  FOR SELECT USING (
    public.is_active_member(restaurant_id) OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_status_history.order_id AND o.customer_id = auth.uid()
    )
  );

-- Payments, Splits, Receipts (KITCHEN excluded from financial reads)
DROP POLICY IF EXISTS "payments_authorized_read" ON public.payments;
CREATE POLICY "payments_authorized_read" ON public.payments
  FOR SELECT USING (
    public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER', 'WAITER']::member_role[])
    OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = payments.order_id AND o.customer_id = auth.uid())
  );
DROP POLICY IF EXISTS "webhook_events_owner_read" ON public.payment_webhook_events;
CREATE POLICY "webhook_events_owner_read" ON public.payment_webhook_events
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['OWNER']::member_role[]));
DROP POLICY IF EXISTS "bill_splits_authorized_read" ON public.bill_splits;
CREATE POLICY "bill_splits_authorized_read" ON public.bill_splits
  FOR SELECT USING (
    public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER', 'WAITER']::member_role[])
    OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = bill_splits.order_id AND o.customer_id = auth.uid())
  );
DROP POLICY IF EXISTS "split_participants_authorized_read" ON public.split_participants;
CREATE POLICY "split_participants_authorized_read" ON public.split_participants
  FOR SELECT USING (
    customer_id = auth.uid()
    OR public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER', 'WAITER']::member_role[])
  );
DROP POLICY IF EXISTS "split_items_authorized_read" ON public.split_items;
CREATE POLICY "split_items_authorized_read" ON public.split_items
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER', 'WAITER']::member_role[]));
DROP POLICY IF EXISTS "receipts_authorized_read" ON public.receipts;
CREATE POLICY "receipts_authorized_read" ON public.receipts
  FOR SELECT USING (
    customer_id = auth.uid()
    OR public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER', 'WAITER']::member_role[])
  );

-- Inventory & Recipes
DROP POLICY IF EXISTS "ingredients_staff_read" ON public.ingredients;
CREATE POLICY "ingredients_staff_read" ON public.ingredients
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER', 'KITCHEN']::member_role[]));
DROP POLICY IF EXISTS "inventory_staff_read" ON public.inventory;
CREATE POLICY "inventory_staff_read" ON public.inventory
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER', 'KITCHEN']::member_role[]));
DROP POLICY IF EXISTS "recipes_staff_read" ON public.recipes;
CREATE POLICY "recipes_staff_read" ON public.recipes
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER', 'KITCHEN']::member_role[]));
DROP POLICY IF EXISTS "recipe_ingredients_staff_read" ON public.recipe_ingredients;
CREATE POLICY "recipe_ingredients_staff_read" ON public.recipe_ingredients
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER', 'KITCHEN']::member_role[]));
DROP POLICY IF EXISTS "stock_movements_manager_read" ON public.stock_movements;
CREATE POLICY "stock_movements_manager_read" ON public.stock_movements
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER']::member_role[]));

-- Feedback, Alerts, Notifications, Games
DROP POLICY IF EXISTS "feedback_read" ON public.feedback;
CREATE POLICY "feedback_read" ON public.feedback
  FOR SELECT USING (
    customer_id = auth.uid()
    OR public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER']::member_role[])
  );
DROP POLICY IF EXISTS "alerts_staff_read" ON public.alerts;
CREATE POLICY "alerts_staff_read" ON public.alerts
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['OWNER', 'MANAGER', 'WAITER', 'KITCHEN']::member_role[]));
DROP POLICY IF EXISTS "notifications_own_read" ON public.notifications;
CREATE POLICY "notifications_own_read" ON public.notifications
  FOR SELECT USING (user_id = auth.uid());
DROP POLICY IF EXISTS "games_member_read" ON public.games;
CREATE POLICY "games_member_read" ON public.games
  FOR SELECT USING (public.is_active_member(restaurant_id));
DROP POLICY IF EXISTS "game_players_member_read" ON public.game_players;
CREATE POLICY "game_players_member_read" ON public.game_players
  FOR SELECT USING (customer_id = auth.uid() OR public.is_active_member(restaurant_id));
DROP POLICY IF EXISTS "game_moves_member_read" ON public.game_moves;
CREATE POLICY "game_moves_member_read" ON public.game_moves
  FOR SELECT USING (public.is_active_member(restaurant_id));

-- 13. REALTIME PUBLICATION
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['orders', 'alerts', 'restaurant_tables', 'table_sessions', 'payments', 'games', 'game_moves', 'notifications']
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END LOOP;
END $$;

-- 14. STORAGE BUCKETS (Private receipts + Public-read menu images)
INSERT INTO storage.buckets (id, name, public)
VALUES ('receipts', 'receipts', false)
ON CONFLICT (id) DO UPDATE SET public = false;

INSERT INTO storage.buckets (id, name, public)
VALUES ('menu-images', 'menu-images', true)
ON CONFLICT (id) DO UPDATE SET public = true;
