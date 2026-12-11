-- ============================================================
-- RestroOS Transactional RPC Functions for Supabase-Only Data Layer
-- Run AFTER 00002_restroos_production_schema_and_rls.sql.
-- All functions are SECURITY DEFINER and locked down strictly to service_role.
-- ============================================================

-- 1. OWNER & AUTH TRANSACTIONS
CREATE OR REPLACE FUNCTION public.rpc_create_restaurant_with_owner(
  p_user_id UUID,
  p_user_email TEXT,
  p_full_name TEXT,
  p_phone TEXT,
  p_slug TEXT,
  p_restaurant_name TEXT,
  p_address TEXT,
  p_restaurant_email TEXT,
  p_currency TEXT,
  p_timezone TEXT,
  p_restaurant_type TEXT,
  p_tax_rate_percent NUMERIC,
  p_service_charge_percent NUMERIC,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_restaurant public.restaurants%ROWTYPE;
  v_member public.restaurant_members%ROWTYPE;
BEGIN
  IF EXISTS (SELECT 1 FROM public.restaurants WHERE slug = p_slug) THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:That restaurant URL slug is already taken. Choose another.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.profiles (id, full_name, email, phone)
  VALUES (p_user_id, p_full_name, p_user_email, p_phone)
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    phone = EXCLUDED.phone,
    updated_at = NOW();

  INSERT INTO public.restaurants (
    slug, name, address, phone, email, currency, timezone, restaurant_type,
    tax_config, onboarding_progress
  ) VALUES (
    p_slug,
    p_restaurant_name,
    p_address,
    p_phone,
    COALESCE(NULLIF(p_restaurant_email, ''), p_user_email),
    p_currency,
    p_timezone,
    p_restaurant_type,
    jsonb_build_object(
      'taxRatePercent', p_tax_rate_percent,
      'serviceChargePercent', p_service_charge_percent,
      'gstin', NULL,
      'legalName', NULL,
      'pricesIncludeTax', false
    ),
    jsonb_build_object(
      'profileCompleted', true,
      'menuAdded', false,
      'tablesConfigured', false,
      'qrGenerated', false,
      'staffInvited', false,
      'paymentsConfigured', false,
      'inventoryConfigured', false
    )
  )
  RETURNING * INTO v_restaurant;

  INSERT INTO public.restaurant_members (
    restaurant_id, user_id, role, status, permissions, joined_at, last_active_at
  ) VALUES (
    v_restaurant.id, p_user_id, 'OWNER', 'ACTIVE', '[]'::jsonb, NOW(), NOW()
  )
  RETURNING * INTO v_member;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    v_restaurant.id,
    p_user_id,
    v_member.id,
    'RESTAURANT_CREATED_WITH_OWNER',
    'restaurant',
    v_restaurant.id::text,
    jsonb_build_object('slug', v_restaurant.slug, 'restaurantName', v_restaurant.name),
    p_ip_address
  );

  RETURN jsonb_build_object(
    'restaurant', to_jsonb(v_restaurant),
    'member', to_jsonb(v_member)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_complete_pin_login(
  p_restaurant_id UUID,
  p_member_id UUID,
  p_user_id UUID,
  p_device_id TEXT,
  p_token_hash TEXT,
  p_expires_at TIMESTAMPTZ,
  p_ip_address TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.restaurant_members
  SET pin_failed_attempts = 0,
      pin_locked_until = NULL,
      last_active_at = NOW(),
      updated_at = NOW()
  WHERE id = p_member_id AND restaurant_id = p_restaurant_id;

  INSERT INTO public.staff_pin_sessions (restaurant_id, member_id, device_id, token_hash, expires_at)
  VALUES (p_restaurant_id, p_member_id, p_device_id, p_token_hash, p_expires_at);

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_user_id,
    p_member_id,
    'PIN_LOGIN_SUCCESS',
    'staff_pin_session',
    p_member_id::text,
    jsonb_build_object('deviceId', p_device_id),
    p_ip_address
  );
END;
$$;

-- 2. STAFF INVITATION & MEMBERSHIP TRANSACTIONS
CREATE OR REPLACE FUNCTION public.rpc_create_staff_invitation(
  p_restaurant_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_full_name TEXT,
  p_email TEXT,
  p_phone TEXT,
  p_role member_role,
  p_department TEXT,
  p_assigned_section TEXT,
  p_permissions JSONB,
  p_token_hash TEXT,
  p_expires_at TIMESTAMPTZ,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_created public.staff_invitations%ROWTYPE;
BEGIN
  INSERT INTO public.staff_invitations (
    restaurant_id, full_name, email, phone, role, department, assigned_section,
    permissions, invitation_token_hash, invited_by, status, expires_at
  ) VALUES (
    p_restaurant_id, p_full_name, p_email, p_phone, p_role, p_department, p_assigned_section,
    COALESCE(p_permissions, '[]'::jsonb), p_token_hash, p_actor_user_id, 'PENDING', p_expires_at
  )
  RETURNING * INTO v_created;

  UPDATE public.restaurants
  SET onboarding_progress = jsonb_set(COALESCE(onboarding_progress, '{}'::jsonb), '{staffInvited}', 'true'::jsonb, true),
      updated_at = NOW()
  WHERE id = p_restaurant_id;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'STAFF_INVITATION_CREATED',
    'staff_invitation',
    v_created.id::text,
    jsonb_build_object('role', p_role::text, 'email', p_email, 'phone', p_phone),
    p_ip_address
  );

  RETURN to_jsonb(v_created);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_accept_staff_invitation(
  p_token_hash TEXT,
  p_user_id UUID,
  p_user_email TEXT,
  p_user_full_name TEXT,
  p_user_phone TEXT,
  p_email_confirmed BOOLEAN,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv public.staff_invitations%ROWTYPE;
  v_existing public.restaurant_members%ROWTYPE;
  v_member public.restaurant_members%ROWTYPE;
BEGIN
  SELECT * INTO v_inv
  FROM public.staff_invitations
  WHERE invitation_token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Invitation not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_inv.status <> 'PENDING' THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:This invitation is already %.', lower(v_inv.status::text) USING ERRCODE = 'P0001';
  END IF;

  IF v_inv.expires_at < NOW() THEN
    UPDATE public.staff_invitations
    SET status = 'EXPIRED', updated_at = NOW()
    WHERE id = v_inv.id;
    RETURN jsonb_build_object('outcome', 'EXPIRED');
  END IF;

  IF v_inv.email IS NOT NULL THEN
    IF p_user_email IS NULL OR lower(v_inv.email) <> lower(p_user_email) THEN
      RAISE EXCEPTION 'RESTRO_ERR:403:This invitation was issued for %. Sign in with that email address to accept it.', v_inv.email USING ERRCODE = 'P0001';
    END IF;
    IF NOT p_email_confirmed THEN
      RAISE EXCEPTION 'RESTRO_ERR:403:Please verify your email address before accepting this invitation.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO public.profiles (id, full_name, email, phone)
  VALUES (
    p_user_id,
    COALESCE(NULLIF(p_user_full_name, ''), v_inv.full_name),
    p_user_email,
    COALESCE(NULLIF(p_user_phone, ''), v_inv.phone)
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = COALESCE(NULLIF(p_user_full_name, ''), v_inv.full_name),
    updated_at = NOW();

  SELECT * INTO v_existing
  FROM public.restaurant_members
  WHERE restaurant_id = v_inv.restaurant_id AND user_id = p_user_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.status = 'ACTIVE' THEN
      RAISE EXCEPTION 'RESTRO_ERR:409:You are already an active member of this restaurant.' USING ERRCODE = 'P0001';
    ELSIF v_existing.status = 'SUSPENDED' THEN
      RAISE EXCEPTION 'RESTRO_ERR:403:Your membership at this restaurant is suspended.' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.restaurant_members
    SET role = v_inv.role,
        status = 'ACTIVE',
        permissions = v_inv.permissions,
        department = v_inv.department,
        assigned_section = v_inv.assigned_section,
        invited_by = v_inv.invited_by,
        joined_at = NOW(),
        last_active_at = NOW(),
        updated_at = NOW()
    WHERE id = v_existing.id
    RETURNING * INTO v_member;
  ELSE
    INSERT INTO public.restaurant_members (
      restaurant_id, user_id, role, status, permissions, department, assigned_section,
      invited_by, joined_at, last_active_at
    ) VALUES (
      v_inv.restaurant_id, p_user_id, v_inv.role, 'ACTIVE', v_inv.permissions,
      v_inv.department, v_inv.assigned_section, v_inv.invited_by, NOW(), NOW()
    )
    RETURNING * INTO v_member;
  END IF;

  UPDATE public.staff_invitations
  SET status = 'ACCEPTED',
      accepted_at = NOW(),
      accepted_by_user_id = p_user_id,
      updated_at = NOW()
  WHERE id = v_inv.id;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    v_inv.restaurant_id,
    p_user_id,
    v_member.id,
    'STAFF_INVITATION_ACCEPTED',
    'restaurant_member',
    v_member.id::text,
    jsonb_build_object('invitationId', v_inv.id, 'role', v_inv.role::text),
    p_ip_address
  );

  RETURN jsonb_build_object(
    'outcome', 'ACCEPTED',
    'member', to_jsonb(v_member),
    'role', v_inv.role::text,
    'restaurantId', v_inv.restaurant_id::text
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_update_staff_member(
  p_restaurant_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_target_member_id UUID,
  p_target_user_id UUID,
  p_full_name TEXT,
  p_role member_role,
  p_department TEXT,
  p_update_department BOOLEAN,
  p_assigned_section TEXT,
  p_update_section BOOLEAN,
  p_permissions JSONB,
  p_status member_status,
  p_audit_metadata JSONB,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated public.restaurant_members%ROWTYPE;
BEGIN
  IF p_full_name IS NOT NULL AND p_full_name <> '' THEN
    UPDATE public.profiles
    SET full_name = p_full_name, updated_at = NOW()
    WHERE id = p_target_user_id;
  END IF;

  UPDATE public.restaurant_members
  SET role = COALESCE(p_role, role),
      department = CASE WHEN p_update_department THEN p_department ELSE department END,
      assigned_section = CASE WHEN p_update_section THEN p_assigned_section ELSE assigned_section END,
      permissions = COALESCE(p_permissions, permissions),
      status = COALESCE(p_status, status),
      updated_at = NOW()
  WHERE id = p_target_member_id AND restaurant_id = p_restaurant_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Staff member not found.' USING ERRCODE = 'P0001';
  END IF;

  IF p_status IN ('SUSPENDED', 'REVOKED') THEN
    UPDATE public.staff_pin_sessions
    SET revoked_at = NOW()
    WHERE member_id = p_target_member_id AND revoked_at IS NULL;
  END IF;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    CASE WHEN p_status IS NOT NULL THEN 'STAFF_STATUS_' || p_status::text ELSE 'STAFF_MEMBER_UPDATED' END,
    'restaurant_member',
    p_target_member_id::text,
    COALESCE(p_audit_metadata, '{}'::jsonb),
    p_ip_address
  );

  RETURN to_jsonb(v_updated);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_set_staff_pin(
  p_restaurant_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_target_member_id UUID,
  p_pin_hash TEXT,
  p_ip_address TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.restaurant_members
  SET pin_hash = p_pin_hash,
      pin_failed_attempts = 0,
      pin_locked_until = NULL,
      updated_at = NOW()
  WHERE id = p_target_member_id AND restaurant_id = p_restaurant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Staff member not found.' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.staff_pin_sessions
  SET revoked_at = NOW()
  WHERE member_id = p_target_member_id AND revoked_at IS NULL;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, ip_address
  ) VALUES (
    p_restaurant_id, p_actor_user_id, p_actor_member_id, 'STAFF_PIN_UPDATED', 'restaurant_member', p_target_member_id::text, p_ip_address
  );
END;
$$;

-- 3. TABLES & DINING SESSION TRANSACTIONS
CREATE OR REPLACE FUNCTION public.rpc_create_table(
  p_restaurant_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_table_number TEXT,
  p_section TEXT,
  p_capacity INT,
  p_qr_token TEXT,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_table public.restaurant_tables%ROWTYPE;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.restaurant_tables
    WHERE restaurant_id = p_restaurant_id AND table_number = p_table_number
  ) THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Table "%" already exists.', p_table_number USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.restaurant_tables (
    restaurant_id, table_number, section, capacity, qr_token, is_active
  ) VALUES (
    p_restaurant_id, p_table_number, p_section, p_capacity, p_qr_token, true
  )
  RETURNING * INTO v_table;

  UPDATE public.restaurants
  SET onboarding_progress = COALESCE(onboarding_progress, '{}'::jsonb) || '{"tablesConfigured":true,"qrGenerated":true}'::jsonb,
      updated_at = NOW()
  WHERE id = p_restaurant_id;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'TABLE_CREATED',
    'restaurant_table',
    v_table.id::text,
    jsonb_build_object('tableNumber', v_table.table_number, 'capacity', v_table.capacity),
    p_ip_address
  );

  RETURN to_jsonb(v_table);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_resolve_table_qr_session(
  p_restaurant_id UUID,
  p_table_id UUID,
  p_customer_id UUID,
  p_guest_session_id TEXT,
  p_display_name TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.table_sessions%ROWTYPE;
  v_participant public.table_session_participants%ROWTYPE;
BEGIN
  INSERT INTO public.table_sessions (restaurant_id, table_id, status)
  VALUES (p_restaurant_id, p_table_id, 'ACTIVE')
  ON CONFLICT DO NOTHING;

  SELECT * INTO v_session
  FROM public.table_sessions
  WHERE table_id = p_table_id AND status = 'ACTIVE'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:500:Unable to initialize dining session for this table.' USING ERRCODE = 'P0001';
  END IF;

  IF p_customer_id IS NOT NULL THEN
    SELECT * INTO v_participant
    FROM public.table_session_participants
    WHERE table_session_id = v_session.id AND customer_id = p_customer_id
    LIMIT 1;
  ELSIF p_guest_session_id IS NOT NULL THEN
    SELECT * INTO v_participant
    FROM public.table_session_participants
    WHERE table_session_id = v_session.id AND guest_session_id = p_guest_session_id
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    INSERT INTO public.table_session_participants (
      restaurant_id, table_session_id, customer_id, guest_session_id, display_name
    ) VALUES (
      p_restaurant_id, v_session.id, p_customer_id, p_guest_session_id, COALESCE(NULLIF(p_display_name, ''), 'Diner')
    )
    RETURNING * INTO v_participant;
  END IF;

  RETURN jsonb_build_object(
    'session', to_jsonb(v_session),
    'participant', to_jsonb(v_participant)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_close_table_session(
  p_restaurant_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_session_id UUID,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.table_sessions%ROWTYPE;
  v_open_count INT;
  v_unpaid_count INT;
  v_total_orders INT;
  v_updated public.table_sessions%ROWTYPE;
BEGIN
  SELECT * INTO v_session
  FROM public.table_sessions
  WHERE id = p_session_id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Table session not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_session.status = 'CLOSED' THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Table session is already closed.' USING ERRCODE = 'P0001';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE status NOT IN ('SERVED', 'COMPLETED', 'CANCELLED')),
    COUNT(*) FILTER (WHERE status <> 'CANCELLED' AND payment_status <> 'SUCCESS')
  INTO v_total_orders, v_open_count, v_unpaid_count
  FROM public.orders
  WHERE table_session_id = v_session.id;

  IF v_open_count > 0 THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Cannot close session: % order(s) are still active and not yet served/completed.', v_open_count USING ERRCODE = 'P0001';
  END IF;

  IF v_unpaid_count > 0 THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Cannot close session: % order(s) have pending or unreconciled payments.', v_unpaid_count USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.table_sessions
  SET status = 'CLOSED',
      closed_at = NOW(),
      closed_by = p_actor_user_id,
      updated_at = NOW()
  WHERE id = v_session.id
  RETURNING * INTO v_updated;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'TABLE_SESSION_CLOSED',
    'table_session',
    v_session.id::text,
    jsonb_build_object('tableId', v_session.table_id, 'orderCount', v_total_orders),
    p_ip_address
  );

  RETURN to_jsonb(v_updated);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_transfer_table_session(
  p_restaurant_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_from_session_id UUID,
  p_to_table_id UUID,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.table_sessions%ROWTYPE;
  v_target public.restaurant_tables%ROWTYPE;
  v_updated public.table_sessions%ROWTYPE;
BEGIN
  SELECT * INTO v_session
  FROM public.table_sessions
  WHERE id = p_from_session_id AND restaurant_id = p_restaurant_id AND status = 'ACTIVE'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Active source table session not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_session.table_id = p_to_table_id THEN
    RAISE EXCEPTION 'RESTRO_ERR:400:Target table is already the current table.' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_target
  FROM public.restaurant_tables
  WHERE id = p_to_table_id AND restaurant_id = p_restaurant_id AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Target table not found or inactive.' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.table_sessions WHERE table_id = p_to_table_id AND status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Table % already has an active dining session.', v_target.table_number USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.table_sessions
  SET table_id = p_to_table_id, updated_at = NOW()
  WHERE id = v_session.id
  RETURNING * INTO v_updated;

  UPDATE public.orders
  SET table_id = p_to_table_id, updated_at = NOW()
  WHERE table_session_id = v_session.id AND status <> 'CANCELLED';

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'TABLE_SESSION_TRANSFERRED',
    'table_session',
    v_session.id::text,
    jsonb_build_object('fromTableId', v_session.table_id, 'toTableId', p_to_table_id, 'toTableNumber', v_target.table_number),
    p_ip_address
  );

  RETURN to_jsonb(v_updated);
END;
$$;

-- 4. INTERNAL INVENTORY HELPERS & MENU RPCs
CREATE OR REPLACE FUNCTION public.internal_sync_inventory_alerts(
  p_restaurant_id UUID,
  p_ingredient_id UUID,
  p_new_qty NUMERIC,
  p_threshold NUMERIC,
  p_auto_out_of_stock BOOLEAN
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_auto_out_of_stock AND p_new_qty <= 0 THEN
    UPDATE public.menu_items mi
    SET is_available = false, updated_at = NOW()
    WHERE mi.restaurant_id = p_restaurant_id
      AND mi.id IN (
        SELECT r.menu_item_id
        FROM public.recipe_ingredients ri
        JOIN public.recipes r ON r.id = ri.recipe_id
        WHERE ri.restaurant_id = p_restaurant_id AND ri.ingredient_id = p_ingredient_id
      );
  END IF;

  IF p_new_qty > p_threshold THEN
    UPDATE public.alerts
    SET status = 'RESOLVED', resolved_at = NOW(), updated_at = NOW()
    WHERE restaurant_id = p_restaurant_id
      AND dedupe_key = 'low_stock:' || p_ingredient_id::text
      AND status <> 'RESOLVED';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.internal_deduct_inventory_for_order(
  p_restaurant_id UUID,
  p_order_id UUID,
  p_actor_user_id UUID DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_auto_oos BOOLEAN := false;
  v_req RECORD;
  v_inv RECORD;
  v_next_qty NUMERIC(12,3);
  v_idemp_key TEXT;
  v_inserted_id UUID;
  v_low_stock JSONB := '[]'::jsonb;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.inventory_deducted_at IS NOT NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE((ordering_preferences->>'autoOutOfStockOnZeroInventory')::boolean, false)
  INTO v_auto_oos
  FROM public.restaurants
  WHERE id = p_restaurant_id;

  FOR v_req IN
    SELECT
      ri.ingredient_id,
      ROUND(SUM(ri.quantity_required * oi.quantity), 3) AS deduct_qty
    FROM public.order_items oi
    JOIN public.recipes r ON r.menu_item_id = oi.menu_item_id AND r.restaurant_id = p_restaurant_id
    JOIN public.recipe_ingredients ri ON ri.recipe_id = r.id
    WHERE oi.order_id = v_order.id
      AND oi.menu_item_id IS NOT NULL
      AND oi.quantity > 0
    GROUP BY ri.ingredient_id
  LOOP
    IF v_req.deduct_qty <= 0 THEN
      CONTINUE;
    END IF;

    SELECT
      inv.id AS inv_id,
      inv.current_quantity,
      inv.low_stock_threshold,
      ing.name,
      ing.unit
    INTO v_inv
    FROM public.inventory inv
    JOIN public.ingredients ing ON ing.id = inv.ingredient_id
    WHERE inv.restaurant_id = p_restaurant_id AND inv.ingredient_id = v_req.ingredient_id
    FOR UPDATE OF inv;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    v_idemp_key := 'order_deduction:' || v_order.id::text || ':' || v_req.ingredient_id::text;
    v_next_qty := GREATEST(0, ROUND(v_inv.current_quantity - v_req.deduct_qty, 3));

    INSERT INTO public.stock_movements (
      restaurant_id, ingredient_id, movement_type, quantity_delta, balance_after,
      reference_order_id, idempotency_key, notes, performed_by
    ) VALUES (
      p_restaurant_id,
      v_req.ingredient_id,
      'ORDER_DEDUCTION',
      ROUND(-v_req.deduct_qty, 3),
      v_next_qty,
      v_order.id,
      v_idemp_key,
      'Order #' || v_order.order_number::text || ' accepted',
      p_actor_user_id
    )
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING id INTO v_inserted_id;

    IF v_inserted_id IS NULL THEN
      CONTINUE;
    END IF;

    UPDATE public.inventory
    SET current_quantity = v_next_qty, updated_at = NOW()
    WHERE id = v_inv.inv_id;

    PERFORM public.internal_sync_inventory_alerts(
      p_restaurant_id,
      v_req.ingredient_id,
      v_next_qty,
      v_inv.low_stock_threshold,
      v_auto_oos
    );

    IF v_next_qty <= v_inv.low_stock_threshold THEN
      v_low_stock := v_low_stock || jsonb_build_object(
        'ingredientId', v_req.ingredient_id,
        'name', v_inv.name,
        'unit', v_inv.unit,
        'newQty', v_next_qty::double precision,
        'threshold', v_inv.low_stock_threshold::double precision
      );
    END IF;
  END LOOP;

  UPDATE public.orders
  SET inventory_deducted_at = NOW()
  WHERE id = v_order.id;

  RETURN v_low_stock;
END;
$$;

CREATE OR REPLACE FUNCTION public.internal_restore_inventory_for_order(
  p_restaurant_id UUID,
  p_order_id UUID,
  p_actor_user_id UUID DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_mv public.stock_movements%ROWTYPE;
  v_inv public.inventory%ROWTYPE;
  v_restore_qty NUMERIC(12,3);
  v_next_qty NUMERIC(12,3);
  v_idemp_key TEXT;
  v_inserted_id UUID;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.inventory_deducted_at IS NULL OR v_order.inventory_restored_at IS NOT NULL THEN
    RETURN;
  END IF;

  FOR v_mv IN
    SELECT * FROM public.stock_movements
    WHERE restaurant_id = p_restaurant_id
      AND reference_order_id = v_order.id
      AND movement_type = 'ORDER_DEDUCTION'
  LOOP
    v_restore_qty := ABS(v_mv.quantity_delta);
    IF v_restore_qty <= 0 THEN
      CONTINUE;
    END IF;

    SELECT * INTO v_inv
    FROM public.inventory
    WHERE ingredient_id = v_mv.ingredient_id
    FOR UPDATE;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    v_idemp_key := 'order_cancel_restore:' || v_order.id::text || ':' || v_mv.ingredient_id::text;
    v_next_qty := ROUND(v_inv.current_quantity + v_restore_qty, 3);

    INSERT INTO public.stock_movements (
      restaurant_id, ingredient_id, movement_type, quantity_delta, balance_after,
      reference_order_id, idempotency_key, notes, performed_by
    ) VALUES (
      p_restaurant_id,
      v_mv.ingredient_id,
      'ORDER_CANCEL_RESTORE',
      v_restore_qty,
      v_next_qty,
      v_order.id,
      v_idemp_key,
      'Restored on cancellation of Order #' || v_order.order_number::text,
      p_actor_user_id
    )
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING id INTO v_inserted_id;

    IF v_inserted_id IS NULL THEN
      CONTINUE;
    END IF;

    UPDATE public.inventory
    SET current_quantity = v_next_qty, updated_at = NOW()
    WHERE id = v_inv.id;
  END LOOP;

  UPDATE public.orders
  SET inventory_restored_at = NOW()
  WHERE id = v_order.id;
END;
$$;

-- 5. ORDER LIFECYCLE & CASH CONFIRMATION TRANSACTIONS
CREATE OR REPLACE FUNCTION public.rpc_place_customer_order(
  p_restaurant_id UUID,
  p_table_id UUID,
  p_table_session_id UUID,
  p_customer_id UUID,
  p_guest_session_id TEXT,
  p_initial_status order_status,
  p_subtotal_paise INT,
  p_tax_amount_paise INT,
  p_service_charge_paise INT,
  p_discount_amount_paise INT,
  p_total_amount_paise INT,
  p_payment_method payment_method,
  p_special_instructions TEXT,
  p_items JSONB
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next_seq INT;
  v_order public.orders%ROWTYPE;
  v_item JSONB;
  v_low_stock JSONB := '[]'::jsonb;
BEGIN
  UPDATE public.restaurants
  SET order_sequence = order_sequence + 1, updated_at = NOW()
  WHERE id = p_restaurant_id
  RETURNING order_sequence INTO v_next_seq;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Restaurant not found.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.orders (
    restaurant_id, table_id, table_session_id, customer_id, guest_session_id,
    order_number, status, subtotal_paise, tax_amount_paise, service_charge_paise,
    discount_amount_paise, total_amount_paise, payment_status, preferred_payment_method,
    special_instructions
  ) VALUES (
    p_restaurant_id, p_table_id, p_table_session_id, p_customer_id, p_guest_session_id,
    v_next_seq, p_initial_status, p_subtotal_paise, p_tax_amount_paise, p_service_charge_paise,
    p_discount_amount_paise, p_total_amount_paise, 'PENDING', p_payment_method,
    p_special_instructions
  )
  RETURNING * INTO v_order;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb))
  LOOP
    INSERT INTO public.order_items (
      restaurant_id, order_id, menu_item_id, item_name_snapshot, quantity,
      unit_price_snapshot_paise, customization_snapshot, special_instructions, total_price_paise
    ) VALUES (
      p_restaurant_id,
      v_order.id,
      (v_item->>'menuItemId')::uuid,
      v_item->>'itemNameSnapshot',
      (v_item->>'quantity')::int,
      (v_item->>'unitPriceSnapshotPaise')::int,
      COALESCE(v_item->'customizations', '[]'::jsonb),
      NULLIF(v_item->>'specialInstructions', ''),
      (v_item->>'totalPricePaise')::int
    );
  END LOOP;

  INSERT INTO public.order_status_history (
    restaurant_id, order_id, previous_status, new_status, notes
  ) VALUES (
    p_restaurant_id, v_order.id, NULL, 'PLACED', 'Customer placed order via QR dining'
  );

  IF p_initial_status = 'ACCEPTED' THEN
    INSERT INTO public.order_status_history (
      restaurant_id, order_id, previous_status, new_status, notes
    ) VALUES (
      p_restaurant_id, v_order.id, 'PLACED', 'ACCEPTED', 'Auto-accepted by restaurant settings'
    );
  END IF;

  IF v_order.total_amount_paise > 0 THEN
    INSERT INTO public.payments (
      restaurant_id, order_id, amount_paise, method, status, idempotency_key
    ) VALUES (
      p_restaurant_id, v_order.id, v_order.total_amount_paise, p_payment_method, 'PENDING',
      'order:' || v_order.id::text || ':initial'
    );
  END IF;

  IF p_initial_status = 'ACCEPTED' THEN
    v_low_stock := public.internal_deduct_inventory_for_order(p_restaurant_id, v_order.id, p_customer_id);
    SELECT * INTO v_order FROM public.orders WHERE id = v_order.id;
  END IF;

  RETURN jsonb_build_object(
    'order', to_jsonb(v_order),
    'lowStockTriggered', COALESCE(v_low_stock, '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_cancel_customer_order(
  p_order_id UUID,
  p_table_session_id UUID,
  p_customer_id UUID,
  p_guest_session_id TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_updated public.orders%ROWTYPE;
  v_owns BOOLEAN := false;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Order not found.' USING ERRCODE = 'P0001';
  END IF;

  v_owns :=
    (p_table_session_id IS NOT NULL AND v_order.table_session_id = p_table_session_id) OR
    (p_customer_id IS NOT NULL AND v_order.customer_id = p_customer_id) OR
    (p_guest_session_id IS NOT NULL AND v_order.guest_session_id = p_guest_session_id);

  IF NOT v_owns THEN
    RAISE EXCEPTION 'RESTRO_ERR:403:You do not have access to cancel this order.' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.status <> 'PLACED' THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:This order has already been accepted by the kitchen. Please ask floor staff for assistance.' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.payment_status = 'SUCCESS' THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Paid orders cannot be self-cancelled. Ask a manager for refund assistance.' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.orders
  SET status = 'CANCELLED', updated_at = NOW()
  WHERE id = v_order.id
  RETURNING * INTO v_updated;

  INSERT INTO public.order_status_history (
    restaurant_id, order_id, previous_status, new_status, changed_by, notes
  ) VALUES (
    v_order.restaurant_id, v_order.id, v_order.status, 'CANCELLED', p_customer_id,
    'Cancelled by customer prior to kitchen acceptance'
  );

  UPDATE public.payments
  SET status = 'FAILED', failure_reason = 'Order cancelled by customer', updated_at = NOW()
  WHERE order_id = v_order.id AND status = 'PENDING';

  UPDATE public.alerts
  SET status = 'RESOLVED', resolved_at = NOW(), updated_at = NOW()
  WHERE restaurant_id = v_order.restaurant_id
    AND dedupe_key = 'new_order:' || v_order.id::text
    AND status <> 'RESOLVED';

  RETURN to_jsonb(v_updated);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_transition_order_status(
  p_restaurant_id UUID,
  p_order_id UUID,
  p_expected_status order_status,
  p_next_status order_status,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_notes TEXT DEFAULT NULL,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_updated public.orders%ROWTYPE;
  v_table_number TEXT;
  v_low_stock JSONB := '[]'::jsonb;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Order not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.status <> p_expected_status THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Order status changed concurrently. Refresh and try again.' USING ERRCODE = 'P0001';
  END IF;

  SELECT table_number INTO v_table_number
  FROM public.restaurant_tables
  WHERE id = v_order.table_id;

  UPDATE public.orders
  SET status = p_next_status, updated_at = NOW()
  WHERE id = v_order.id
  RETURNING * INTO v_updated;

  INSERT INTO public.order_status_history (
    restaurant_id, order_id, previous_status, new_status, changed_by, notes
  ) VALUES (
    p_restaurant_id, v_order.id, v_order.status, p_next_status, p_actor_user_id, NULLIF(p_notes, '')
  );

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'ORDER_STATUS_' || p_next_status::text,
    'order',
    v_order.id::text,
    jsonb_build_object('orderNumber', v_order.order_number, 'from', v_order.status::text, 'to', p_next_status::text),
    p_ip_address
  );

  IF p_next_status IN ('ACCEPTED', 'CANCELLED') THEN
    UPDATE public.alerts
    SET status = 'RESOLVED', resolved_by = p_actor_user_id, resolved_at = NOW(), updated_at = NOW()
    WHERE restaurant_id = p_restaurant_id
      AND dedupe_key = 'new_order:' || v_order.id::text
      AND status <> 'RESOLVED';
  END IF;

  IF p_next_status IN ('SERVED', 'COMPLETED') THEN
    UPDATE public.alerts
    SET status = 'RESOLVED', resolved_by = p_actor_user_id, resolved_at = NOW(), updated_at = NOW()
    WHERE restaurant_id = p_restaurant_id
      AND dedupe_key = 'order_ready:' || v_order.id::text
      AND status <> 'RESOLVED';
  END IF;

  IF p_next_status = 'ACCEPTED' THEN
    v_low_stock := public.internal_deduct_inventory_for_order(p_restaurant_id, v_order.id, p_actor_user_id);
    SELECT * INTO v_updated FROM public.orders WHERE id = v_order.id;
  ELSIF p_next_status = 'CANCELLED' THEN
    PERFORM public.internal_restore_inventory_for_order(p_restaurant_id, v_order.id, p_actor_user_id);
    SELECT * INTO v_updated FROM public.orders WHERE id = v_order.id;
  END IF;

  RETURN jsonb_build_object(
    'order', to_jsonb(v_updated),
    'tableNumber', COALESCE(v_table_number, '—'),
    'lowStockTriggered', COALESCE(v_low_stock, '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_confirm_cash_payment(
  p_restaurant_id UUID,
  p_order_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_collected_amount_paise INT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_existing_success INT;
  v_remaining INT;
  v_amount_to_confirm INT;
  v_pending_cash_id UUID;
  v_payment public.payments%ROWTYPE;
  v_total_paid INT;
  v_fully_paid BOOLEAN;
  v_updated_order public.orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Order not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Cannot confirm cash collection for a cancelled order.' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.payment_status = 'SUCCESS' THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:This order payment is already settled.' USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(SUM(amount_paise), 0) INTO v_existing_success
  FROM public.payments
  WHERE order_id = v_order.id AND restaurant_id = p_restaurant_id AND status = 'SUCCESS';

  v_remaining := GREATEST(0, v_order.total_amount_paise - v_existing_success);
  IF v_remaining <= 0 THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:No unpaid balance remains on this order.' USING ERRCODE = 'P0001';
  END IF;

  v_amount_to_confirm := COALESCE(p_collected_amount_paise, v_remaining);
  IF v_amount_to_confirm <= 0 THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Collected cash amount must be greater than zero.' USING ERRCODE = 'P0001';
  END IF;
  IF v_amount_to_confirm > v_remaining THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Collected amount exceeds remaining balance (% paise).', v_remaining USING ERRCODE = 'P0001';
  END IF;

  SELECT id INTO v_pending_cash_id
  FROM public.payments
  WHERE order_id = v_order.id
    AND restaurant_id = p_restaurant_id
    AND status = 'PENDING'
    AND method = 'CASH'
    AND amount_paise = v_amount_to_confirm
  LIMIT 1;

  IF v_pending_cash_id IS NOT NULL THEN
    UPDATE public.payments
    SET status = 'SUCCESS', confirmed_by = p_actor_user_id, confirmed_at = NOW(), updated_at = NOW()
    WHERE id = v_pending_cash_id
    RETURNING * INTO v_payment;
  ELSE
    INSERT INTO public.payments (
      restaurant_id, order_id, amount_paise, method, status, idempotency_key, confirmed_by, confirmed_at
    ) VALUES (
      p_restaurant_id, v_order.id, v_amount_to_confirm, 'CASH', 'SUCCESS',
      'cash:' || v_order.id::text || ':' || gen_random_uuid()::text, p_actor_user_id, NOW()
    )
    RETURNING * INTO v_payment;

    IF v_existing_success + v_amount_to_confirm >= v_order.total_amount_paise THEN
      UPDATE public.payments
      SET status = 'FAILED', failure_reason = 'Settled via staff cash collection', updated_at = NOW()
      WHERE order_id = v_order.id AND status = 'PENDING';
    END IF;
  END IF;

  v_total_paid := v_existing_success + v_amount_to_confirm;
  v_fully_paid := v_total_paid >= v_order.total_amount_paise;

  UPDATE public.orders
  SET payment_status = CASE WHEN v_fully_paid THEN 'SUCCESS'::payment_status ELSE 'PENDING'::payment_status END,
      updated_at = NOW()
  WHERE id = v_order.id
  RETURNING * INTO v_updated_order;

  IF v_fully_paid AND v_order.table_session_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.orders
      WHERE table_session_id = v_order.table_session_id
        AND status <> 'CANCELLED'
        AND payment_status <> 'SUCCESS'
    ) THEN
      UPDATE public.alerts
      SET status = 'RESOLVED', resolved_by = p_actor_user_id, resolved_at = NOW(), updated_at = NOW()
      WHERE restaurant_id = p_restaurant_id
        AND related_entity_id = v_order.table_session_id
        AND type IN ('BILL_REQUEST', 'PAYMENT_FAILED')
        AND status <> 'RESOLVED';
    END IF;
  END IF;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'CASH_PAYMENT_CONFIRMED',
    'payment',
    v_payment.id::text,
    jsonb_build_object(
      'orderId', v_order.id,
      'orderNumber', v_order.order_number,
      'amountPaise', v_amount_to_confirm,
      'notes', NULLIF(p_notes, '')
    ),
    p_ip_address
  );

  RETURN jsonb_build_object(
    'order', to_jsonb(v_updated_order),
    'payment', to_jsonb(v_payment)
  );
END;
$$;

-- 6. BILL SPLITTING & RAZORPAY / REFUND TRANSACTIONS
CREATE OR REPLACE FUNCTION public.internal_reconcile_payment_success(
  p_order_id UUID,
  p_restaurant_id UUID,
  p_split_participant_id UUID,
  p_amount_paise INT,
  p_method payment_method
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_part public.split_participants%ROWTYPE;
  v_next_paid INT;
  v_part_paid BOOLEAN;
  v_all_settled BOOLEAN;
  v_any_paid BOOLEAN;
  v_order public.orders%ROWTYPE;
  v_total_paid INT;
BEGIN
  IF p_split_participant_id IS NOT NULL THEN
    SELECT * INTO v_part
    FROM public.split_participants
    WHERE id = p_split_participant_id
    FOR UPDATE;

    IF FOUND THEN
      v_next_paid := v_part.amount_paid_paise + p_amount_paise;
      v_part_paid := v_next_paid >= v_part.amount_due_paise;

      UPDATE public.split_participants
      SET amount_paid_paise = v_next_paid,
          payment_method = p_method,
          payment_status = CASE WHEN v_part_paid THEN 'SUCCESS'::payment_status ELSE 'PENDING'::payment_status END,
          updated_at = NOW()
      WHERE id = v_part.id;

      SELECT
        bool_and(payment_status = 'SUCCESS'),
        bool_or(amount_paid_paise > 0)
      INTO v_all_settled, v_any_paid
      FROM public.split_participants
      WHERE bill_split_id = v_part.bill_split_id;

      UPDATE public.bill_splits
      SET status = CASE
            WHEN v_all_settled THEN 'SETTLED'::bill_split_status
            WHEN v_any_paid THEN 'PARTIALLY_PAID'::bill_split_status
            ELSE 'OPEN'::bill_split_status
          END,
          settled_at = CASE WHEN v_all_settled THEN NOW() ELSE NULL END,
          updated_at = NOW()
      WHERE id = v_part.bill_split_id;
    END IF;
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(amount_paise), 0) INTO v_total_paid
  FROM public.payments
  WHERE order_id = v_order.id AND status = 'SUCCESS';

  IF v_total_paid >= v_order.total_amount_paise AND v_order.payment_status <> 'SUCCESS' THEN
    UPDATE public.orders
    SET payment_status = 'SUCCESS', updated_at = NOW()
    WHERE id = v_order.id;

    UPDATE public.payments
    SET status = 'FAILED', failure_reason = 'Superseded by settled payment', updated_at = NOW()
    WHERE order_id = v_order.id AND status = 'PENDING';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_create_bill_split(
  p_restaurant_id UUID,
  p_order_id UUID,
  p_split_type split_type,
  p_created_by UUID,
  p_participants JSONB
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_split public.bill_splits%ROWTYPE;
  v_p JSONB;
  v_it JSONB;
  v_part public.split_participants%ROWTYPE;
  v_parts JSONB := '[]'::jsonb;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Order not found.' USING ERRCODE = 'P0001';
  END IF;
  IF v_order.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Cannot split a cancelled order.' USING ERRCODE = 'P0001';
  END IF;
  IF v_order.payment_status = 'SUCCESS' THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Order is already fully paid.' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.bill_splits
    WHERE order_id = v_order.id AND status IN ('PARTIALLY_PAID', 'SETTLED')
  ) THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Cannot recreate a bill split after one or more participants have already paid.' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.bill_splits
  SET status = 'CANCELLED', updated_at = NOW()
  WHERE order_id = v_order.id AND status = 'OPEN';

  INSERT INTO public.bill_splits (
    restaurant_id, order_id, split_type, total_amount_paise, status, created_by
  ) VALUES (
    p_restaurant_id, v_order.id, p_split_type, v_order.total_amount_paise, 'OPEN', p_created_by
  )
  RETURNING * INTO v_split;

  FOR v_p IN SELECT * FROM jsonb_array_elements(COALESCE(p_participants, '[]'::jsonb))
  LOOP
    INSERT INTO public.split_participants (
      restaurant_id, bill_split_id, participant_name, subtotal_paise, tax_paise,
      discount_paise, amount_due_paise, amount_paid_paise, payment_status
    ) VALUES (
      p_restaurant_id,
      v_split.id,
      v_p->>'participantName',
      COALESCE((v_p->>'subtotalPaise')::int, 0),
      COALESCE((v_p->>'taxPaise')::int, 0),
      COALESCE((v_p->>'discountPaise')::int, 0),
      (v_p->>'amountDuePaise')::int,
      0,
      'PENDING'
    )
    RETURNING * INTO v_part;

    v_parts := v_parts || to_jsonb(v_part);

    FOR v_it IN SELECT * FROM jsonb_array_elements(COALESCE(v_p->'items', '[]'::jsonb))
    LOOP
      INSERT INTO public.split_items (
        restaurant_id, bill_split_id, split_participant_id, order_item_id, quantity_allocated, amount_paise
      ) VALUES (
        p_restaurant_id,
        v_split.id,
        v_part.id,
        (v_it->>'orderItemId')::uuid,
        ROUND((v_it->>'quantityAllocated')::numeric, 3),
        (v_it->>'amountPaise')::int
      );
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object(
    'billSplit', to_jsonb(v_split),
    'participants', v_parts
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_capture_razorpay_payment(
  p_payment_id UUID,
  p_razorpay_payment_id TEXT,
  p_razorpay_signature TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Payment order record not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_payment.status = 'SUCCESS' THEN
    RETURN jsonb_build_object('payment', to_jsonb(v_payment), 'alreadyProcessed', true);
  END IF;

  UPDATE public.payments
  SET status = 'SUCCESS',
      razorpay_payment_id = p_razorpay_payment_id,
      razorpay_signature = p_razorpay_signature,
      confirmed_at = NOW(),
      updated_at = NOW()
  WHERE id = v_payment.id
  RETURNING * INTO v_payment;

  PERFORM public.internal_reconcile_payment_success(
    v_payment.order_id,
    v_payment.restaurant_id,
    v_payment.split_participant_id,
    v_payment.amount_paise,
    'UPI'
  );

  RETURN jsonb_build_object('payment', to_jsonb(v_payment), 'alreadyProcessed', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_process_razorpay_webhook(
  p_event_id TEXT,
  p_event_type TEXT,
  p_payload JSONB,
  p_razorpay_order_id TEXT DEFAULT NULL,
  p_razorpay_payment_id TEXT DEFAULT NULL,
  p_error_description TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_webhook_id UUID;
  v_payment public.payments%ROWTYPE;
  v_reason TEXT;
BEGIN
  INSERT INTO public.payment_webhook_events (provider, event_id, event_type, payload, status)
  VALUES ('RAZORPAY', p_event_id, p_event_type, COALESCE(p_payload, '{}'::jsonb), 'PROCESSED')
  ON CONFLICT (event_id) DO NOTHING
  RETURNING id INTO v_webhook_id;

  IF v_webhook_id IS NULL THEN
    RETURN jsonb_build_object('duplicate', true, 'orderId', NULL, 'failedAlert', NULL);
  END IF;

  IF p_razorpay_order_id IS NULL OR p_razorpay_order_id = '' THEN
    RETURN jsonb_build_object('duplicate', false, 'orderId', NULL, 'failedAlert', NULL);
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE razorpay_order_id = p_razorpay_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('duplicate', false, 'orderId', NULL, 'failedAlert', NULL);
  END IF;

  UPDATE public.payment_webhook_events
  SET restaurant_id = v_payment.restaurant_id
  WHERE id = v_webhook_id;

  IF p_event_type IN ('payment.captured', 'order.paid') THEN
    IF v_payment.status <> 'SUCCESS' THEN
      UPDATE public.payments
      SET status = 'SUCCESS',
          razorpay_payment_id = COALESCE(NULLIF(p_razorpay_payment_id, ''), razorpay_payment_id),
          confirmed_at = NOW(),
          updated_at = NOW()
      WHERE id = v_payment.id;

      PERFORM public.internal_reconcile_payment_success(
        v_payment.order_id,
        v_payment.restaurant_id,
        v_payment.split_participant_id,
        v_payment.amount_paise,
        'UPI'
      );
    END IF;
    RETURN jsonb_build_object('duplicate', false, 'orderId', v_payment.order_id, 'failedAlert', NULL);
  END IF;

  IF p_event_type = 'payment.failed' AND v_payment.status <> 'SUCCESS' THEN
    v_reason := COALESCE(NULLIF(p_error_description, ''), 'Online payment failed');
    UPDATE public.payments
    SET status = 'FAILED',
        razorpay_payment_id = COALESCE(NULLIF(p_razorpay_payment_id, ''), razorpay_payment_id),
        failure_reason = v_reason,
        updated_at = NOW()
    WHERE id = v_payment.id;

    RETURN jsonb_build_object(
      'duplicate', false,
      'orderId', v_payment.order_id,
      'failedAlert', jsonb_build_object(
        'restaurantId', v_payment.restaurant_id,
        'orderId', v_payment.order_id,
        'reason', v_reason
      )
    );
  END IF;

  RETURN jsonb_build_object('duplicate', false, 'orderId', NULL, 'failedAlert', NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_confirm_split_participant_cash(
  p_restaurant_id UUID,
  p_participant_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_part public.split_participants%ROWTYPE;
  v_split public.bill_splits%ROWTYPE;
  v_remaining INT;
  v_payment public.payments%ROWTYPE;
BEGIN
  SELECT * INTO v_part
  FROM public.split_participants
  WHERE id = p_participant_id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Split participant not found.' USING ERRCODE = 'P0001';
  END IF;
  IF v_part.payment_status = 'SUCCESS' THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Participant share is already settled.' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_split
  FROM public.bill_splits
  WHERE id = v_part.bill_split_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Bill split not found.' USING ERRCODE = 'P0001';
  END IF;

  v_remaining := GREATEST(0, v_part.amount_due_paise - v_part.amount_paid_paise);

  INSERT INTO public.payments (
    restaurant_id, order_id, split_participant_id, amount_paise, method, status,
    idempotency_key, confirmed_by, confirmed_at
  ) VALUES (
    p_restaurant_id, v_split.order_id, v_part.id, v_remaining, 'CASH', 'SUCCESS',
    'split_cash:' || v_part.id::text || ':' || gen_random_uuid()::text, p_actor_user_id, NOW()
  )
  RETURNING * INTO v_payment;

  PERFORM public.internal_reconcile_payment_success(
    v_split.order_id,
    p_restaurant_id,
    v_part.id,
    v_remaining,
    'CASH'
  );

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'SPLIT_CASH_CONFIRMED',
    'split_participant',
    v_part.id::text,
    jsonb_build_object('orderId', v_split.order_id, 'amountPaise', v_remaining),
    p_ip_address
  );

  RETURN jsonb_build_object('orderId', v_split.order_id, 'payment', to_jsonb(v_payment));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_refund_payment(
  p_restaurant_id UUID,
  p_payment_id UUID,
  p_amount_paise INT,
  p_reason TEXT,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_refundable INT;
  v_next_refunded INT;
  v_is_full BOOLEAN;
  v_next_status payment_status;
  v_updated public.payments%ROWTYPE;
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Payment record not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_payment.status NOT IN ('SUCCESS', 'PARTIALLY_REFUNDED') THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Only successful payments can be refunded.' USING ERRCODE = 'P0001';
  END IF;

  v_refundable := v_payment.amount_paise - v_payment.refunded_amount_paise;
  IF p_amount_paise > v_refundable THEN
    RAISE EXCEPTION 'RESTRO_ERR:400:Refund amount exceeds remaining refundable balance.' USING ERRCODE = 'P0001';
  END IF;

  v_next_refunded := v_payment.refunded_amount_paise + p_amount_paise;
  v_is_full := v_next_refunded >= v_payment.amount_paise;
  v_next_status := CASE WHEN v_is_full THEN 'REFUNDED'::payment_status ELSE 'PARTIALLY_REFUNDED'::payment_status END;

  UPDATE public.payments
  SET refunded_amount_paise = v_next_refunded,
      status = v_next_status,
      updated_at = NOW()
  WHERE id = v_payment.id
  RETURNING * INTO v_updated;

  IF v_is_full THEN
    UPDATE public.orders
    SET payment_status = 'REFUNDED', updated_at = NOW()
    WHERE id = v_payment.order_id;
  END IF;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'PAYMENT_REFUNDED',
    'payment',
    v_payment.id::text,
    jsonb_build_object('amountPaise', p_amount_paise, 'reason', p_reason, 'nextStatus', v_next_status::text),
    p_ip_address
  );

  RETURN to_jsonb(v_updated);
END;
$$;

-- 7. INVENTORY & RECIPE TRANSACTIONS
CREATE OR REPLACE FUNCTION public.rpc_create_ingredient(
  p_restaurant_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_name TEXT,
  p_sku TEXT,
  p_unit TEXT,
  p_cost_per_unit_paise INT,
  p_supplier TEXT,
  p_initial_quantity NUMERIC,
  p_low_stock_threshold NUMERIC,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ing public.ingredients%ROWTYPE;
  v_init_qty NUMERIC(12,3) := ROUND(p_initial_quantity, 3);
  v_thresh NUMERIC(12,3) := ROUND(p_low_stock_threshold, 3);
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.ingredients WHERE restaurant_id = p_restaurant_id AND name = p_name
  ) THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Ingredient "%" already exists.', p_name USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.ingredients (
    restaurant_id, name, sku, unit, cost_per_unit_paise, supplier
  ) VALUES (
    p_restaurant_id, p_name, NULLIF(p_sku, ''), p_unit, p_cost_per_unit_paise, NULLIF(p_supplier, '')
  )
  RETURNING * INTO v_ing;

  INSERT INTO public.inventory (
    restaurant_id, ingredient_id, current_quantity, low_stock_threshold
  ) VALUES (
    p_restaurant_id, v_ing.id, v_init_qty, v_thresh
  );

  IF v_init_qty > 0 THEN
    INSERT INTO public.stock_movements (
      restaurant_id, ingredient_id, movement_type, quantity_delta, balance_after, notes, performed_by
    ) VALUES (
      p_restaurant_id, v_ing.id, 'RESTOCK', v_init_qty, v_init_qty, 'Initial stock setup', p_actor_user_id
    );
  END IF;

  UPDATE public.restaurants
  SET onboarding_progress = jsonb_set(COALESCE(onboarding_progress, '{}'::jsonb), '{inventoryConfigured}', 'true'::jsonb, true),
      updated_at = NOW()
  WHERE id = p_restaurant_id;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'INGREDIENT_CREATED',
    'ingredient',
    v_ing.id::text,
    jsonb_build_object('name', v_ing.name, 'unit', v_ing.unit),
    p_ip_address
  );

  RETURN to_jsonb(v_ing);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_adjust_inventory_stock(
  p_restaurant_id UUID,
  p_ingredient_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_movement_type stock_movement_type,
  p_quantity_delta NUMERIC,
  p_low_stock_threshold NUMERIC DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ing public.ingredients%ROWTYPE;
  v_inv public.inventory%ROWTYPE;
  v_auto_oos BOOLEAN := false;
  v_signed_delta NUMERIC(12,3);
  v_next_qty NUMERIC(12,3);
  v_next_threshold NUMERIC(12,3);
  v_updated_inv public.inventory%ROWTYPE;
BEGIN
  SELECT * INTO v_ing
  FROM public.ingredients
  WHERE id = p_ingredient_id AND restaurant_id = p_restaurant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Ingredient not found.' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_inv
  FROM public.inventory
  WHERE ingredient_id = v_ing.id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Inventory record not found.' USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE((ordering_preferences->>'autoOutOfStockOnZeroInventory')::boolean, false)
  INTO v_auto_oos
  FROM public.restaurants
  WHERE id = p_restaurant_id;

  v_signed_delta := CASE
    WHEN p_movement_type = 'RESTOCK' THEN ABS(ROUND(p_quantity_delta, 3))
    WHEN p_movement_type = 'WASTAGE' THEN -ABS(ROUND(p_quantity_delta, 3))
    ELSE ROUND(p_quantity_delta, 3)
  END;

  v_next_qty := GREATEST(0, ROUND(v_inv.current_quantity + v_signed_delta, 3));
  v_next_threshold := COALESCE(ROUND(p_low_stock_threshold, 3), v_inv.low_stock_threshold);

  UPDATE public.inventory
  SET current_quantity = v_next_qty,
      low_stock_threshold = v_next_threshold,
      updated_at = NOW()
  WHERE id = v_inv.id
  RETURNING * INTO v_updated_inv;

  INSERT INTO public.stock_movements (
    restaurant_id, ingredient_id, movement_type, quantity_delta, balance_after, notes, performed_by
  ) VALUES (
    p_restaurant_id, v_ing.id, p_movement_type, v_signed_delta, v_next_qty, NULLIF(p_notes, ''), p_actor_user_id
  );

  PERFORM public.internal_sync_inventory_alerts(
    p_restaurant_id, v_ing.id, v_next_qty, v_next_threshold, v_auto_oos
  );

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'INVENTORY_' || p_movement_type::text,
    'ingredient',
    v_ing.id::text,
    jsonb_build_object('signedDelta', v_signed_delta::double precision, 'balanceAfter', v_next_qty::double precision),
    p_ip_address
  );

  RETURN jsonb_build_object(
    'ingredient', to_jsonb(v_ing),
    'inventory', to_jsonb(v_updated_inv),
    'nextQty', v_next_qty::double precision,
    'nextThreshold', v_next_threshold::double precision
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_upsert_recipe(
  p_restaurant_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_menu_item_id UUID,
  p_instructions TEXT,
  p_ingredients JSONB,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recipe public.recipes%ROWTYPE;
  v_ri JSONB;
  v_ing_count INT := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.menu_items WHERE id = p_menu_item_id AND restaurant_id = p_restaurant_id
  ) THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Menu item not found.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.recipes (restaurant_id, menu_item_id, instructions)
  VALUES (p_restaurant_id, p_menu_item_id, NULLIF(p_instructions, ''))
  ON CONFLICT (menu_item_id) DO UPDATE SET
    instructions = NULLIF(p_instructions, ''),
    updated_at = NOW()
  RETURNING * INTO v_recipe;

  DELETE FROM public.recipe_ingredients WHERE recipe_id = v_recipe.id;

  FOR v_ri IN SELECT * FROM jsonb_array_elements(COALESCE(p_ingredients, '[]'::jsonb))
  LOOP
    INSERT INTO public.recipe_ingredients (restaurant_id, recipe_id, ingredient_id, quantity_required)
    VALUES (
      p_restaurant_id,
      v_recipe.id,
      (v_ri->>'ingredientId')::uuid,
      ROUND((v_ri->>'quantityRequired')::numeric, 3)
    );
    v_ing_count := v_ing_count + 1;
  END LOOP;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'RECIPE_UPSERTED',
    'recipe',
    v_recipe.id::text,
    jsonb_build_object('menuItemId', p_menu_item_id, 'ingredientCount', v_ing_count),
    p_ip_address
  );

  RETURN to_jsonb(v_recipe);
END;
$$;

-- 8. MENU MANAGEMENT TRANSACTIONS
CREATE OR REPLACE FUNCTION public.rpc_reorder_menu_categories(
  p_restaurant_id UUID,
  p_ordered_ids UUID[]
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_idx INT;
BEGIN
  IF p_ordered_ids IS NULL OR array_length(p_ordered_ids, 1) IS NULL THEN
    RETURN;
  END IF;
  FOR v_idx IN 1..array_length(p_ordered_ids, 1) LOOP
    UPDATE public.menu_categories
    SET display_order = v_idx, updated_at = NOW()
    WHERE id = p_ordered_ids[v_idx] AND restaurant_id = p_restaurant_id;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_create_menu_item(
  p_restaurant_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_category_id UUID,
  p_name TEXT,
  p_description TEXT,
  p_price_paise INT,
  p_image_url TEXT,
  p_dietary_type dietary_type,
  p_prep_time_minutes INT,
  p_is_available BOOLEAN,
  p_is_popular BOOLEAN,
  p_is_recommended BOOLEAN,
  p_customizations JSONB DEFAULT '[]'::jsonb,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item public.menu_items%ROWTYPE;
  v_c JSONB;
  v_cust public.menu_item_customizations%ROWTYPE;
  v_custs JSONB := '[]'::jsonb;
  v_idx INT := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.menu_categories
    WHERE id = p_category_id AND restaurant_id = p_restaurant_id AND archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Selected category does not exist in this restaurant.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.menu_items (
    restaurant_id, category_id, name, description, price_paise, image_url,
    dietary_type, prep_time_minutes, is_available, is_popular, is_recommended, is_archived
  ) VALUES (
    p_restaurant_id, p_category_id, p_name, NULLIF(p_description, ''), p_price_paise, NULLIF(p_image_url, ''),
    p_dietary_type, p_prep_time_minutes, p_is_available, p_is_popular, p_is_recommended, false
  )
  RETURNING * INTO v_item;

  FOR v_c IN SELECT * FROM jsonb_array_elements(COALESCE(p_customizations, '[]'::jsonb))
  LOOP
    INSERT INTO public.menu_item_customizations (
      restaurant_id, menu_item_id, group_name, option_type, name, price_delta_paise,
      is_required, max_selections, is_available, display_order
    ) VALUES (
      p_restaurant_id,
      v_item.id,
      v_c->>'groupName',
      (v_c->>'optionType')::customization_type,
      v_c->>'name',
      COALESCE((v_c->>'priceDeltaPaise')::int, 0),
      COALESCE((v_c->>'isRequired')::boolean, false),
      CASE WHEN (v_c->>'optionType') = 'VARIANT' THEN 1 ELSE COALESCE((v_c->>'maxSelections')::int, 1) END,
      COALESCE((v_c->>'isAvailable')::boolean, true),
      COALESCE((v_c->>'displayOrder')::int, v_idx)
    )
    RETURNING * INTO v_cust;

    v_custs := v_custs || to_jsonb(v_cust);
    v_idx := v_idx + 1;
  END LOOP;

  UPDATE public.restaurants
  SET onboarding_progress = jsonb_set(COALESCE(onboarding_progress, '{}'::jsonb), '{menuAdded}', 'true'::jsonb, true),
      updated_at = NOW()
  WHERE id = p_restaurant_id;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'MENU_ITEM_CREATED',
    'menu_item',
    v_item.id::text,
    jsonb_build_object('name', v_item.name, 'pricePaise', v_item.price_paise),
    p_ip_address
  );

  RETURN jsonb_build_object('item', to_jsonb(v_item), 'customizations', v_custs);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_update_menu_item(
  p_restaurant_id UUID,
  p_actor_user_id UUID,
  p_actor_member_id UUID,
  p_item_id UUID,
  p_category_id UUID DEFAULT NULL,
  p_name TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_update_description BOOLEAN DEFAULT false,
  p_price_paise INT DEFAULT NULL,
  p_image_url TEXT DEFAULT NULL,
  p_update_image_url BOOLEAN DEFAULT false,
  p_dietary_type dietary_type DEFAULT NULL,
  p_prep_time_minutes INT DEFAULT NULL,
  p_is_available BOOLEAN DEFAULT NULL,
  p_is_popular BOOLEAN DEFAULT NULL,
  p_is_recommended BOOLEAN DEFAULT NULL,
  p_replace_customizations BOOLEAN DEFAULT false,
  p_customizations JSONB DEFAULT '[]'::jsonb,
  p_ip_address TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.menu_items%ROWTYPE;
  v_updated public.menu_items%ROWTYPE;
  v_c JSONB;
  v_cust public.menu_item_customizations%ROWTYPE;
  v_custs JSONB := '[]'::jsonb;
  v_idx INT := 0;
BEGIN
  SELECT * INTO v_existing
  FROM public.menu_items
  WHERE id = p_item_id AND restaurant_id = p_restaurant_id AND is_archived = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Menu item not found.' USING ERRCODE = 'P0001';
  END IF;

  IF p_category_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.menu_categories
      WHERE id = p_category_id AND restaurant_id = p_restaurant_id AND archived_at IS NULL
    ) THEN
      RAISE EXCEPTION 'RESTRO_ERR:404:Target category not found.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  UPDATE public.menu_items
  SET category_id = COALESCE(p_category_id, category_id),
      name = COALESCE(p_name, name),
      description = CASE WHEN p_update_description THEN NULLIF(p_description, '') ELSE description END,
      price_paise = COALESCE(p_price_paise, price_paise),
      image_url = CASE WHEN p_update_image_url THEN NULLIF(p_image_url, '') ELSE image_url END,
      dietary_type = COALESCE(p_dietary_type, dietary_type),
      prep_time_minutes = COALESCE(p_prep_time_minutes, prep_time_minutes),
      is_available = COALESCE(p_is_available, is_available),
      is_popular = COALESCE(p_is_popular, is_popular),
      is_recommended = COALESCE(p_is_recommended, is_recommended),
      updated_at = NOW()
  WHERE id = v_existing.id
  RETURNING * INTO v_updated;

  IF p_replace_customizations THEN
    DELETE FROM public.menu_item_customizations WHERE menu_item_id = v_existing.id;
    FOR v_c IN SELECT * FROM jsonb_array_elements(COALESCE(p_customizations, '[]'::jsonb))
    LOOP
      INSERT INTO public.menu_item_customizations (
        restaurant_id, menu_item_id, group_name, option_type, name, price_delta_paise,
        is_required, max_selections, is_available, display_order
      ) VALUES (
        p_restaurant_id,
        v_existing.id,
        v_c->>'groupName',
        (v_c->>'optionType')::customization_type,
        v_c->>'name',
        COALESCE((v_c->>'priceDeltaPaise')::int, 0),
        COALESCE((v_c->>'isRequired')::boolean, false),
        CASE WHEN (v_c->>'optionType') = 'VARIANT' THEN 1 ELSE COALESCE((v_c->>'maxSelections')::int, 1) END,
        COALESCE((v_c->>'isAvailable')::boolean, true),
        COALESCE((v_c->>'displayOrder')::int, v_idx)
      )
      RETURNING * INTO v_cust;

      v_custs := v_custs || to_jsonb(v_cust);
      v_idx := v_idx + 1;
    END LOOP;
  ELSE
    SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.display_order, c.name), '[]'::jsonb)
    INTO v_custs
    FROM public.menu_item_customizations c
    WHERE c.menu_item_id = v_existing.id;
  END IF;

  INSERT INTO public.staff_audit_logs (
    restaurant_id, actor_user_id, actor_member_id, action, entity_type, entity_id, metadata, ip_address
  ) VALUES (
    p_restaurant_id,
    p_actor_user_id,
    p_actor_member_id,
    'MENU_ITEM_UPDATED',
    'menu_item',
    v_existing.id::text,
    jsonb_build_object('name', v_updated.name, 'isAvailable', v_updated.is_available),
    p_ip_address
  );

  RETURN jsonb_build_object('item', to_jsonb(v_updated), 'customizations', v_custs);
END;
$$;

-- 9. MINI-GAMES TRANSACTIONS
CREATE OR REPLACE FUNCTION public.rpc_create_game(
  p_restaurant_id UUID,
  p_game_type game_type,
  p_mode game_mode,
  p_host_table_id UUID,
  p_host_session_id UUID,
  p_invited_table_id UUID,
  p_invited_session_id UUID,
  p_initial_state JSONB,
  p_customer_id UUID,
  p_guest_session_id TEXT,
  p_display_name TEXT,
  p_slot TEXT,
  p_expires_at TIMESTAMPTZ
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_game public.games%ROWTYPE;
  v_player public.game_players%ROWTYPE;
BEGIN
  INSERT INTO public.games (
    restaurant_id, game_type, mode, status, host_table_id, host_session_id,
    invited_table_id, invited_session_id, state, expires_at
  ) VALUES (
    p_restaurant_id, p_game_type, p_mode, 'PENDING_INVITE', p_host_table_id, p_host_session_id,
    p_invited_table_id, p_invited_session_id, COALESCE(p_initial_state, '{}'::jsonb), p_expires_at
  )
  RETURNING * INTO v_game;

  INSERT INTO public.game_players (
    restaurant_id, game_id, table_id, table_session_id, customer_id, guest_session_id,
    display_name, symbol_or_slot, status
  ) VALUES (
    p_restaurant_id, v_game.id, p_host_table_id, p_host_session_id, p_customer_id, p_guest_session_id,
    p_display_name, p_slot, 'ACCEPTED'
  )
  RETURNING * INTO v_player;

  UPDATE public.games
  SET current_turn_player_id = v_player.id, updated_at = NOW()
  WHERE id = v_game.id
  RETURNING * INTO v_game;

  RETURN to_jsonb(v_game);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_respond_game_invite(
  p_restaurant_id UUID,
  p_game_id UUID,
  p_table_id UUID,
  p_table_session_id UUID,
  p_customer_id UUID,
  p_guest_session_id TEXT,
  p_display_name TEXT,
  p_action TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_game public.games%ROWTYPE;
  v_updated public.games%ROWTYPE;
  v_slot TEXT;
BEGIN
  SELECT * INTO v_game
  FROM public.games
  WHERE id = p_game_id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Game not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_game.status <> 'PENDING_INVITE' THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Game invitation is already %.', lower(v_game.status::text) USING ERRCODE = 'P0001';
  END IF;

  IF v_game.expires_at < NOW() THEN
    UPDATE public.games SET status = 'EXPIRED', updated_at = NOW() WHERE id = v_game.id;
    RETURN jsonb_build_object('outcome', 'EXPIRED');
  END IF;

  IF v_game.invited_session_id <> p_table_session_id THEN
    RAISE EXCEPTION 'RESTRO_ERR:403:This invitation belongs to another table session.' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.game_players
    WHERE game_id = v_game.id
      AND (
        (p_customer_id IS NOT NULL AND customer_id = p_customer_id) OR
        (p_guest_session_id IS NOT NULL AND guest_session_id = p_guest_session_id)
      )
  ) THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:You are already in this match. Ask another player to join.' USING ERRCODE = 'P0001';
  END IF;

  IF p_action = 'DECLINE' THEN
    UPDATE public.games SET status = 'DECLINED', updated_at = NOW() WHERE id = v_game.id
    RETURNING * INTO v_updated;
    RETURN jsonb_build_object('outcome', 'OK', 'game', to_jsonb(v_updated));
  END IF;

  v_slot := CASE
    WHEN v_game.game_type = 'TIC_TAC_TOE' THEN 'O'
    WHEN v_game.game_type = 'CONNECT_FOUR' THEN 'Y'
    ELSE 'P2'
  END;

  INSERT INTO public.game_players (
    restaurant_id, game_id, table_id, table_session_id, customer_id, guest_session_id,
    display_name, symbol_or_slot, status
  ) VALUES (
    p_restaurant_id, v_game.id, p_table_id, p_table_session_id, p_customer_id, p_guest_session_id,
    p_display_name, v_slot, 'ACCEPTED'
  );

  UPDATE public.games SET status = 'ACTIVE', updated_at = NOW() WHERE id = v_game.id
  RETURNING * INTO v_updated;

  RETURN jsonb_build_object('outcome', 'OK', 'game', to_jsonb(v_updated));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_submit_game_move(
  p_restaurant_id UUID,
  p_game_id UUID,
  p_player_id UUID,
  p_move_payload JSONB,
  p_next_state JSONB,
  p_next_turn_player_id UUID,
  p_completed BOOLEAN,
  p_winner_player_id UUID,
  p_player_scores JSONB DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_game public.games%ROWTYPE;
  v_next_move_num INT;
  v_score_entry RECORD;
  v_updated public.games%ROWTYPE;
BEGIN
  SELECT * INTO v_game
  FROM public.games
  WHERE id = p_game_id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Game not found.' USING ERRCODE = 'P0001';
  END IF;
  IF v_game.status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'RESTRO_ERR:409:Game is not active.' USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(MAX(move_number), 0) + 1 INTO v_next_move_num
  FROM public.game_moves
  WHERE game_id = v_game.id;

  INSERT INTO public.game_moves (
    restaurant_id, game_id, player_id, move_number, move_payload
  ) VALUES (
    p_restaurant_id, v_game.id, p_player_id, v_next_move_num, COALESCE(p_move_payload, '{}'::jsonb)
  );

  IF p_player_scores IS NOT NULL THEN
    FOR v_score_entry IN SELECT key, value FROM jsonb_each_text(p_player_scores)
    LOOP
      UPDATE public.game_players
      SET score = (v_score_entry.value)::int
      WHERE id = (v_score_entry.key)::uuid AND game_id = v_game.id;
    END LOOP;
  END IF;

  UPDATE public.games
  SET state = COALESCE(p_next_state, '{}'::jsonb),
      current_turn_player_id = p_next_turn_player_id,
      status = CASE WHEN p_completed THEN 'COMPLETED'::game_status ELSE 'ACTIVE'::game_status END,
      winner_player_id = p_winner_player_id,
      updated_at = NOW()
  WHERE id = v_game.id
  RETURNING * INTO v_updated;

  RETURN to_jsonb(v_updated);
END;
$$;

-- 10. STRICT EXECUTION PERMISSIONS (service_role ONLY — never anon or authenticated)
REVOKE ALL ON FUNCTION public.rpc_create_restaurant_with_owner(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_restaurant_with_owner(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_complete_pin_login(UUID, UUID, UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_complete_pin_login(UUID, UUID, UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_create_staff_invitation(UUID, UUID, UUID, TEXT, TEXT, TEXT, member_role, TEXT, TEXT, JSONB, TEXT, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_staff_invitation(UUID, UUID, UUID, TEXT, TEXT, TEXT, member_role, TEXT, TEXT, JSONB, TEXT, TIMESTAMPTZ, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_accept_staff_invitation(TEXT, UUID, TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_accept_staff_invitation(TEXT, UUID, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_update_staff_member(UUID, UUID, UUID, UUID, UUID, TEXT, member_role, TEXT, BOOLEAN, TEXT, BOOLEAN, JSONB, member_status, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_update_staff_member(UUID, UUID, UUID, UUID, UUID, TEXT, member_role, TEXT, BOOLEAN, TEXT, BOOLEAN, JSONB, member_status, JSONB, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_set_staff_pin(UUID, UUID, UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_set_staff_pin(UUID, UUID, UUID, UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_create_table(UUID, UUID, UUID, TEXT, TEXT, INT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_table(UUID, UUID, UUID, TEXT, TEXT, INT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_resolve_table_qr_session(UUID, UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_resolve_table_qr_session(UUID, UUID, UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_close_table_session(UUID, UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_close_table_session(UUID, UUID, UUID, UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_transfer_table_session(UUID, UUID, UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_transfer_table_session(UUID, UUID, UUID, UUID, UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.internal_sync_inventory_alerts(UUID, UUID, NUMERIC, NUMERIC, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.internal_sync_inventory_alerts(UUID, UUID, NUMERIC, NUMERIC, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.internal_deduct_inventory_for_order(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.internal_deduct_inventory_for_order(UUID, UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.internal_restore_inventory_for_order(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.internal_restore_inventory_for_order(UUID, UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_place_customer_order(UUID, UUID, UUID, UUID, TEXT, order_status, INT, INT, INT, INT, INT, payment_method, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_place_customer_order(UUID, UUID, UUID, UUID, TEXT, order_status, INT, INT, INT, INT, INT, payment_method, TEXT, JSONB) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_cancel_customer_order(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_cancel_customer_order(UUID, UUID, UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_transition_order_status(UUID, UUID, order_status, order_status, UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_transition_order_status(UUID, UUID, order_status, order_status, UUID, UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_confirm_cash_payment(UUID, UUID, UUID, UUID, INT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_confirm_cash_payment(UUID, UUID, UUID, UUID, INT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.internal_reconcile_payment_success(UUID, UUID, UUID, INT, payment_method) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.internal_reconcile_payment_success(UUID, UUID, UUID, INT, payment_method) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_create_bill_split(UUID, UUID, split_type, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_bill_split(UUID, UUID, split_type, UUID, JSONB) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_capture_razorpay_payment(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_capture_razorpay_payment(UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_process_razorpay_webhook(TEXT, TEXT, JSONB, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_process_razorpay_webhook(TEXT, TEXT, JSONB, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_confirm_split_participant_cash(UUID, UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_confirm_split_participant_cash(UUID, UUID, UUID, UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_refund_payment(UUID, UUID, INT, TEXT, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_refund_payment(UUID, UUID, INT, TEXT, UUID, UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_create_ingredient(UUID, UUID, UUID, TEXT, TEXT, TEXT, INT, TEXT, NUMERIC, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_ingredient(UUID, UUID, UUID, TEXT, TEXT, TEXT, INT, TEXT, NUMERIC, NUMERIC, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_adjust_inventory_stock(UUID, UUID, UUID, UUID, stock_movement_type, NUMERIC, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_adjust_inventory_stock(UUID, UUID, UUID, UUID, stock_movement_type, NUMERIC, NUMERIC, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_upsert_recipe(UUID, UUID, UUID, UUID, TEXT, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_upsert_recipe(UUID, UUID, UUID, UUID, TEXT, JSONB, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_reorder_menu_categories(UUID, UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_reorder_menu_categories(UUID, UUID[]) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_create_menu_item(UUID, UUID, UUID, UUID, TEXT, TEXT, INT, TEXT, dietary_type, INT, BOOLEAN, BOOLEAN, BOOLEAN, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_menu_item(UUID, UUID, UUID, UUID, TEXT, TEXT, INT, TEXT, dietary_type, INT, BOOLEAN, BOOLEAN, BOOLEAN, JSONB, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_update_menu_item(UUID, UUID, UUID, UUID, UUID, TEXT, TEXT, BOOLEAN, INT, TEXT, BOOLEAN, dietary_type, INT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_update_menu_item(UUID, UUID, UUID, UUID, UUID, TEXT, TEXT, BOOLEAN, INT, TEXT, BOOLEAN, dietary_type, INT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, JSONB, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_create_game(UUID, game_type, game_mode, UUID, UUID, UUID, UUID, JSONB, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_game(UUID, game_type, game_mode, UUID, UUID, UUID, UUID, JSONB, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_respond_game_invite(UUID, UUID, UUID, UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_respond_game_invite(UUID, UUID, UUID, UUID, UUID, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_submit_game_move(UUID, UUID, UUID, JSONB, JSONB, UUID, BOOLEAN, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_submit_game_move(UUID, UUID, UUID, JSONB, JSONB, UUID, BOOLEAN, UUID, JSONB) TO service_role;
