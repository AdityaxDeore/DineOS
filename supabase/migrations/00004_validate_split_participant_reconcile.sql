-- Validate split participant ownership during payment reconciliation.
--
-- Run after 00003_supabase_rpc_functions.sql. This replaces
-- internal_reconcile_payment_success() so the database enforces the same
-- rule as createRazorpayCheckoutOrder(): a split participant may only be
-- settled against the order (and restaurant) its parent bill split belongs
-- to. Previously the function updated the participant by id alone, so a
-- payment row recorded against order B could settle a participant share
-- from order A's bill split. Mismatches now raise before any row is
-- updated, rolling back the calling capture/webhook/cash transaction
-- instead of leaving inconsistent payment records behind.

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
  v_split public.bill_splits%ROWTYPE;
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

    IF NOT FOUND THEN
      RAISE EXCEPTION 'RESTRO_ERR:404:Split participant not found.' USING ERRCODE = 'P0001';
    END IF;

    -- The participant's parent bill split must belong to the order and
    -- restaurant being reconciled. Checking the participant id (or its
    -- restaurant) alone is not enough: within one restaurant, a share from
    -- another order's split must never be settled by this payment.
    SELECT * INTO v_split
    FROM public.bill_splits
    WHERE id = v_part.bill_split_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_part.restaurant_id <> p_restaurant_id
       OR v_split.restaurant_id <> p_restaurant_id
       OR v_split.order_id <> p_order_id THEN
      RAISE EXCEPTION 'RESTRO_ERR:409:This split participant does not belong to this order.'
        USING ERRCODE = 'P0001';
    END IF;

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

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESTRO_ERR:404:Order not found.' USING ERRCODE = 'P0001';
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

REVOKE ALL ON FUNCTION public.internal_reconcile_payment_success(UUID, UUID, UUID, INT, payment_method) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.internal_reconcile_payment_success(UUID, UUID, UUID, INT, payment_method) TO service_role;
