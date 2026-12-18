import 'server-only';
import Razorpay from 'razorpay';
import type { ActiveMembershipContext } from '@/lib/auth/session';
import { requireSupabaseDb, unwrapData, unwrapList, unwrapMaybe, unwrapVoid } from '@/lib/db';
import { DomainError } from '@/lib/errors';
import { PERMISSIONS, hasPermission } from '@/lib/permissions/rbac';
import { decryptSecret } from '@/lib/security/crypto';
import {
  mapBillSplit,
  mapOrder,
  mapOrderItem,
  mapPayment,
  mapRestaurant,
  mapSplitItem,
  mapSplitParticipant,
} from '@/lib/supabase/mappers';
import {
  createBillSplitSchema,
  createRazorpayOrderSchema,
  refundPaymentSchema,
  verifyRazorpayPaymentSchema,
} from '@/lib/validations/schemas';
import { createOrTouchAlert } from '@/services/alerts';
import { buildAlertDedupeKey } from '@/services/orders/logic';
import {
  calculateCustomSplit,
  calculateEqualSplit,
  calculateItemBasedSplit,
  validateSplitParticipantForOrder,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '@/services/payments/logic';
import { ensureReceiptForOrder } from '@/services/receipts';
import type {
  DbBillSplitRow,
  DbOrderItemRow,
  DbOrderRow,
  DbPaymentRow,
  DbRestaurantRow,
  DbSplitItemRow,
  DbSplitParticipantRow,
  PaymentConfig,
} from '@/types/database';

export interface OrderOwnershipRequester {
  staffRestaurantId?: string | null;
  tableSessionId?: string | null;
  customerId?: string | null;
  guestSessionId?: string | null;
}

function resolveRazorpayCredentials(paymentConfig: PaymentConfig): {
  keyId: string;
  keySecret: string;
} | null {
  const tenantKeyId = paymentConfig.razorpayKeyId?.trim();
  const tenantSecretEnc = paymentConfig.razorpayKeySecretEncrypted?.trim();

  if (tenantKeyId && tenantSecretEnc) {
    try {
      return {
        keyId: tenantKeyId,
        keySecret: decryptSecret(tenantSecretEnc),
      };
    } catch {
      return null;
    }
  }

  const envKeyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim();
  const envSecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (
    !envKeyId ||
    !envSecret ||
    envKeyId.includes('xxxxxxxx') ||
    envSecret.includes('your_razorpay_key_secret')
  ) {
    return null;
  }

  return { keyId: envKeyId, keySecret: envSecret };
}

function assertOrderOwnership(
  order: {
    restaurantId: string;
    tableSessionId: string | null;
    customerId: string | null;
    guestSessionId: string | null;
  },
  requester: OrderOwnershipRequester
) {
  const isStaff = Boolean(
    requester.staffRestaurantId && order.restaurantId === requester.staffRestaurantId
  );
  const isOwner =
    Boolean(requester.tableSessionId && order.tableSessionId === requester.tableSessionId) ||
    Boolean(requester.customerId && order.customerId === requester.customerId) ||
    Boolean(requester.guestSessionId && order.guestSessionId === requester.guestSessionId);

  if (!isStaff && !isOwner) {
    throw new DomainError('You do not have permission to access billing for this order.', 403);
  }
}

export async function getOrderBillSplit(
  orderId: string,
  requester: OrderOwnershipRequester
) {
  const db = requireSupabaseDb();

  const orderRow = unwrapMaybe(
    await db.from('orders').select('*').eq('id', orderId).maybeSingle<DbOrderRow>(),
    'getOrderForBillSplit'
  );
  if (!orderRow) throw new DomainError('Order not found.', 404);
  const order = mapOrder(orderRow);
  assertOrderOwnership(order, requester);

  const [itemRows, activeSplitRow] = await Promise.all([
    unwrapList(
      await db.from('order_items').select('*').eq('order_id', order.id).returns<DbOrderItemRow[]>(),
      'getBillSplitOrderItems'
    ),
    unwrapMaybe(
      await db
        .from('bill_splits')
        .select('*')
        .eq('order_id', order.id)
        .neq('status', 'CANCELLED')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle<DbBillSplitRow>(),
      'getActiveBillSplit'
    ),
  ]);

  const items = itemRows.map(mapOrderItem);
  if (!activeSplitRow) {
    return { order, items, billSplit: null, participants: [], splitItems: [] };
  }

  const activeSplit = mapBillSplit(activeSplitRow);
  const [partRows, sItemRows] = await Promise.all([
    unwrapList(
      await db
        .from('split_participants')
        .select('*')
        .eq('bill_split_id', activeSplit.id)
        .returns<DbSplitParticipantRow[]>(),
      'getSplitParticipants'
    ),
    unwrapList(
      await db
        .from('split_items')
        .select('*')
        .eq('bill_split_id', activeSplit.id)
        .returns<DbSplitItemRow[]>(),
      'getSplitItems'
    ),
  ]);

  return {
    order,
    items,
    billSplit: activeSplit,
    participants: partRows.map(mapSplitParticipant),
    splitItems: sItemRows.map(mapSplitItem),
  };
}

export async function createOrderBillSplit(
  orderId: string,
  rawInput: unknown,
  requester: OrderOwnershipRequester & { createdByUserId?: string | null }
) {
  const parsed = createBillSplitSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError(parsed.error.issues[0]?.message || 'Invalid bill split request', 400);
  }
  const input = parsed.data;
  const db = requireSupabaseDb();

  const orderRow = unwrapMaybe(
    await db.from('orders').select('*').eq('id', orderId).maybeSingle<DbOrderRow>(),
    'createSplitFindOrder'
  );
  if (!orderRow) throw new DomainError('Order not found.', 404);
  const order = mapOrder(orderRow);
  assertOrderOwnership(order, requester);

  if (order.status === 'CANCELLED') {
    throw new DomainError('Cannot split a cancelled order.', 409);
  }
  if (order.paymentStatus === 'SUCCESS') {
    throw new DomainError('Order is already fully paid.', 409);
  }

  const itemRows = unwrapList(
    await db.from('order_items').select('*').eq('order_id', order.id).returns<DbOrderItemRow[]>(),
    'createSplitOrderItems'
  );
  const items = itemRows.map(mapOrderItem);

  const totals = {
    subtotalPaise: order.subtotalPaise,
    taxAmountPaise: order.taxAmountPaise,
    serviceChargePaise: order.serviceChargePaise,
    discountAmountPaise: order.discountAmountPaise,
    totalAmountPaise: order.totalAmountPaise,
  };

  let calculated;
  try {
    if (input.splitType === 'EQUAL') {
      calculated = calculateEqualSplit(
        totals,
        input.participants.map((p) => p.participantName)
      );
    } else if (input.splitType === 'ITEM_BASED') {
      calculated = calculateItemBasedSplit(
        totals,
        items.map((i) => ({
          id: i.id,
          quantity: i.quantity,
          totalPricePaise: i.totalPricePaise,
        })),
        input.participants.map((p) => ({
          participantName: p.participantName,
          items: p.items ?? [],
        }))
      );
    } else {
      calculated = calculateCustomSplit(
        totals,
        input.participants.map((p) => ({
          participantName: p.participantName,
          amountDuePaise: p.amountDuePaise ?? 0,
        }))
      );
    }
  } catch (calcErr) {
    throw new DomainError(
      calcErr instanceof Error ? calcErr.message : 'Invalid split allocation.',
      400
    );
  }

  const rpcRes = unwrapData<{
    billSplit: DbBillSplitRow;
    participants: DbSplitParticipantRow[];
  }>(
    await db.rpc('rpc_create_bill_split', {
      p_restaurant_id: order.restaurantId,
      p_order_id: order.id,
      p_split_type: input.splitType,
      p_created_by: requester.createdByUserId ?? null,
      p_participants: calculated.map((c) => ({
        participantName: c.participantName,
        subtotalPaise: c.subtotalPaise,
        taxPaise: c.taxPaise,
        discountPaise: c.discountPaise,
        amountDuePaise: c.amountDuePaise,
        items: c.items.map((it) => ({
          orderItemId: it.orderItemId,
          quantityAllocated: Number(it.quantityAllocated.toFixed(3)),
          amountPaise: it.amountPaise,
        })),
      })),
    }),
    'rpc_create_bill_split'
  );

  return {
    billSplit: mapBillSplit(rpcRes.billSplit),
    participants: (rpcRes.participants ?? []).map(mapSplitParticipant),
  };
}

export async function createRazorpayCheckoutOrder(
  rawInput: unknown,
  requester: OrderOwnershipRequester
) {
  const parsed = createRazorpayOrderSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError(parsed.error.issues[0]?.message || 'Invalid Razorpay order request', 400);
  }
  const input = parsed.data;
  const db = requireSupabaseDb();

  const orderRow = unwrapMaybe(
    await db.from('orders').select('*').eq('id', input.orderId).maybeSingle<DbOrderRow>(),
    'rzpCreateFindOrder'
  );
  if (!orderRow) throw new DomainError('Order not found.', 404);
  const order = mapOrder(orderRow);
  assertOrderOwnership(order, requester);

  const restaurantRow = unwrapMaybe(
    await db
      .from('restaurants')
      .select('*')
      .eq('id', order.restaurantId)
      .maybeSingle<DbRestaurantRow>(),
    'rzpCreateFindRestaurant'
  );
  if (!restaurantRow) throw new DomainError('Restaurant not found.', 404);
  const restaurant = mapRestaurant(restaurantRow);

  if (order.status === 'CANCELLED') {
    throw new DomainError('Cannot pay for a cancelled order.', 409);
  }
  if (!restaurant.paymentConfig.allowOnline) {
    throw new DomainError('Online UPI payments are disabled for this restaurant.', 400);
  }

  const creds = resolveRazorpayCredentials(restaurant.paymentConfig);
  if (!creds) {
    throw new DomainError(
      'Razorpay online payments are not configured on this server yet. Use cash at table or configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
      503
    );
  }

  let amountPaise = 0;
  if (input.splitParticipantId) {
    const partRow = unwrapMaybe(
      await db
        .from('split_participants')
        .select('*')
        .eq('id', input.splitParticipantId)
        .eq('restaurant_id', restaurant.id)
        .maybeSingle<DbSplitParticipantRow>(),
      'rzpCreateFindParticipant'
    );
    if (!partRow) throw new DomainError('Split participant not found.', 404);

    // The participant must belong to a bill split of *this* order, not just
    // to this restaurant — otherwise a share from another order's split
    // could be paid against (and recorded on) the wrong order. Validate
    // before creating any Razorpay order or payment record, and before
    // revealing the share's paid status.
    const splitRow = unwrapMaybe(
      await db
        .from('bill_splits')
        .select('id, restaurant_id, order_id, status')
        .eq('id', partRow.bill_split_id)
        .eq('restaurant_id', restaurant.id)
        .maybeSingle<Pick<DbBillSplitRow, 'id' | 'restaurant_id' | 'order_id' | 'status'>>(),
      'rzpCreateFindParticipantBillSplit'
    );
    const validation = validateSplitParticipantForOrder(
      { restaurantId: partRow.restaurant_id, billSplitId: partRow.bill_split_id },
      splitRow
        ? {
            id: splitRow.id,
            restaurantId: splitRow.restaurant_id,
            orderId: splitRow.order_id,
            status: splitRow.status,
          }
        : null,
      { id: order.id, restaurantId: restaurant.id }
    );
    if (!validation.ok) {
      if (validation.reason === 'missing-bill-split') {
        throw new DomainError('Bill split not found.', 404);
      }
      if (validation.reason === 'cancelled-bill-split') {
        throw new DomainError('This bill split has been cancelled.', 409);
      }
      throw new DomainError('This split participant does not belong to this order.', 409);
    }

    if (partRow.payment_status === 'SUCCESS') {
      throw new DomainError('This participant share is already paid.', 409);
    }
    amountPaise = Math.max(0, Number(partRow.amount_due_paise) - Number(partRow.amount_paid_paise));
  } else {
    const successRows = unwrapList(
      await db
        .from('payments')
        .select('amount_paise')
        .eq('order_id', order.id)
        .eq('status', 'SUCCESS')
        .returns<Array<{ amount_paise: number }>>(),
      'rzpCreatePaidSum'
    );
    const alreadyPaid = successRows.reduce((s, p) => s + Number(p.amount_paise), 0);
    amountPaise = Math.max(0, order.totalAmountPaise - alreadyPaid);
  }

  if (amountPaise <= 0) {
    throw new DomainError('No remaining balance to pay for this order.', 409);
  }

  const razorpay = new Razorpay({
    key_id: creds.keyId,
    key_secret: creds.keySecret,
  });

  const rzpOrder = await razorpay.orders.create({
    amount: amountPaise,
    currency: restaurant.currency || 'INR',
    receipt: `ord_${order.orderNumber}_${Date.now().toString().slice(-6)}`,
    notes: {
      restaurantId: restaurant.id,
      orderId: order.id,
      splitParticipantId: input.splitParticipantId || '',
    },
  });

  const paymentRow = unwrapData<DbPaymentRow>(
    await db
      .from('payments')
      .insert({
        restaurant_id: restaurant.id,
        order_id: order.id,
        split_participant_id: input.splitParticipantId ?? null,
        amount_paise: amountPaise,
        method: 'UPI',
        status: 'PENDING',
        idempotency_key: `rzp_ord:${rzpOrder.id}`,
        razorpay_order_id: rzpOrder.id,
      })
      .select('*')
      .single<DbPaymentRow>(),
    'rzpInsertPendingPayment'
  );

  return {
    keyId: creds.keyId,
    razorpayOrderId: rzpOrder.id,
    amountPaise,
    currency: restaurant.currency || 'INR',
    restaurantName: restaurant.name,
    orderNumber: order.orderNumber,
    paymentId: paymentRow.id,
  };
}

export async function verifyAndCaptureRazorpayPayment(
  rawInput: unknown,
  requester: OrderOwnershipRequester
) {
  const parsed = verifyRazorpayPaymentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError(parsed.error.issues[0]?.message || 'Invalid verification payload', 400);
  }
  const input = parsed.data;
  const db = requireSupabaseDb();

  const paymentRowRaw = unwrapMaybe(
    await db
      .from('payments')
      .select('*')
      .eq('razorpay_order_id', input.razorpayOrderId)
      .maybeSingle<DbPaymentRow>(),
    'rzpVerifyFindPayment'
  );
  if (!paymentRowRaw) {
    throw new DomainError('Payment order record not found.', 404);
  }

  const [orderRowRaw, restaurantRowRaw] = await Promise.all([
    unwrapMaybe(
      await db.from('orders').select('*').eq('id', paymentRowRaw.order_id).maybeSingle<DbOrderRow>(),
      'rzpVerifyFindOrder'
    ),
    unwrapMaybe(
      await db
        .from('restaurants')
        .select('*')
        .eq('id', paymentRowRaw.restaurant_id)
        .maybeSingle<DbRestaurantRow>(),
      'rzpVerifyFindRestaurant'
    ),
  ]);

  if (!orderRowRaw) throw new DomainError('Order not found.', 404);
  const orderRow = mapOrder(orderRowRaw);
  assertOrderOwnership(orderRow, requester);

  if (!restaurantRowRaw) throw new DomainError('Restaurant not found.', 404);
  const restaurant = mapRestaurant(restaurantRowRaw);

  const creds = resolveRazorpayCredentials(restaurant.paymentConfig);
  if (!creds) {
    throw new DomainError('Razorpay secret not configured.', 503);
  }

  const valid = verifyRazorpayPaymentSignature(
    input.razorpayOrderId,
    input.razorpayPaymentId,
    input.razorpaySignature,
    creds.keySecret
  );

  if (!valid) {
    unwrapVoid(
      await db
        .from('payments')
        .update({
          status: 'FAILED',
          failure_reason: 'Invalid Razorpay signature',
          updated_at: new Date().toISOString(),
        })
        .eq('id', paymentRowRaw.id),
      'rzpMarkInvalidSignature'
    );
    throw new DomainError('Payment signature verification failed.', 400);
  }

  const rpcRes = unwrapData<{
    payment: DbPaymentRow;
    alreadyProcessed: boolean;
  }>(
    await db.rpc('rpc_capture_razorpay_payment', {
      p_payment_id: paymentRowRaw.id,
      p_razorpay_payment_id: input.razorpayPaymentId,
      p_razorpay_signature: input.razorpaySignature,
    }),
    'rpc_capture_razorpay_payment'
  );

  const result = {
    payment: mapPayment(rpcRes.payment),
    alreadyProcessed: Boolean(rpcRes.alreadyProcessed),
  };

  await ensureReceiptForOrder(result.payment.orderId).catch((e) =>
    console.error('[Receipt update after Razorpay verify]', e)
  );

  return result;
}

export async function processRazorpayWebhook(
  rawBody: string,
  signature: string,
  eventIdHeader?: string | null
) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret || webhookSecret.includes('your_razorpay_webhook_secret')) {
    throw new DomainError('Razorpay webhook secret is not configured.', 503);
  }

  if (!verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret)) {
    throw new DomainError('Invalid Razorpay webhook signature.', 401);
  }

  const payload = JSON.parse(rawBody) as {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          order_id?: string;
          error_description?: string;
        };
      };
    };
  };

  const eventType = payload.event || 'unknown';
  const paymentEntity = payload.payload?.payment?.entity;
  const rzpOrderId = paymentEntity?.order_id;
  const rzpPaymentId = paymentEntity?.id;
  const eventId =
    eventIdHeader?.trim() || `${eventType}:${rzpPaymentId || rzpOrderId || Date.now()}`;

  const db = requireSupabaseDb();

  const outcome = unwrapData<{
    duplicate: boolean;
    orderId: string | null;
    failedAlert: { restaurantId: string; orderId: string; reason: string } | null;
  }>(
    await db.rpc('rpc_process_razorpay_webhook', {
      p_event_id: eventId,
      p_event_type: eventType,
      p_payload: payload as unknown as Record<string, unknown>,
      p_razorpay_order_id: rzpOrderId ?? null,
      p_razorpay_payment_id: rzpPaymentId ?? null,
      p_error_description: paymentEntity?.error_description ?? null,
    }),
    'rpc_process_razorpay_webhook'
  );

  if (outcome.failedAlert) {
    await createOrTouchAlert({
      restaurantId: outcome.failedAlert.restaurantId,
      type: 'PAYMENT_FAILED',
      title: 'Online payment failed',
      description: outcome.failedAlert.reason,
      relatedEntityType: 'order',
      relatedEntityId: outcome.failedAlert.orderId,
      dedupeKey: buildAlertDedupeKey('PAYMENT_FAILED', outcome.failedAlert.orderId),
    });
  } else if (outcome.orderId) {
    await ensureReceiptForOrder(outcome.orderId).catch((e) =>
      console.error('[Receipt update after webhook]', e)
    );
  }

  return outcome;
}

export async function confirmSplitParticipantCash(
  actor: ActiveMembershipContext,
  participantId: string,
  ipAddress?: string | null
) {
  if (!hasPermission(actor.role, actor.permissions, PERMISSIONS.PAYMENTS_CONFIRM_CASH)) {
    throw new DomainError('Missing permission to confirm cash collection.', 403);
  }

  const db = requireSupabaseDb();

  const rpcRes = unwrapData<{
    orderId: string;
    payment: DbPaymentRow;
  }>(
    await db.rpc('rpc_confirm_split_participant_cash', {
      p_restaurant_id: actor.restaurantId,
      p_participant_id: participantId,
      p_actor_user_id: actor.userId,
      p_actor_member_id: actor.memberId,
      p_ip_address: ipAddress ?? null,
    }),
    'rpc_confirm_split_participant_cash'
  );

  const res = {
    orderId: rpcRes.orderId,
    payment: mapPayment(rpcRes.payment),
  };

  await ensureReceiptForOrder(res.orderId).catch((e) =>
    console.error('[Receipt update after split cash]', e)
  );

  return res;
}

export async function listAdminPayments(
  restaurantId: string,
  filters?: { status?: string; method?: string }
) {
  const db = requireSupabaseDb();
  let query = db.from('payments').select('*').eq('restaurant_id', restaurantId);

  if (filters?.status && filters.status !== 'ALL') {
    query = query.eq('status', filters.status);
  }
  if (filters?.method && filters.method !== 'ALL') {
    query = query.eq('method', filters.method);
  }

  const paymentRows = unwrapList(
    await query.order('created_at', { ascending: false }).limit(150).returns<DbPaymentRow[]>(),
    'listAdminPayments'
  );

  const orderIds = Array.from(new Set(paymentRows.map((p) => p.order_id)));
  const orderRows =
    orderIds.length > 0
      ? unwrapList(
          await db
            .from('orders')
            .select('id, order_number')
            .in('id', orderIds)
            .returns<Array<{ id: string; order_number: number }>>(),
          'listAdminPaymentOrders'
        )
      : [];

  const orderMap = new Map(orderRows.map((o) => [o.id, Number(o.order_number)]));

  return paymentRows.map((row) => {
    const p = mapPayment(row);
    return {
      id: p.id,
      orderId: p.orderId,
      orderNumber: orderMap.get(p.orderId) ?? 0,
      amountPaise: p.amountPaise,
      refundedAmountPaise: p.refundedAmountPaise,
      method: p.method,
      status: p.status,
      razorpayOrderId: p.razorpayOrderId,
      razorpayPaymentId: p.razorpayPaymentId,
      failureReason: p.failureReason,
      confirmedAt: p.confirmedAt,
      createdAt: p.createdAt,
    };
  });
}

export async function refundPaymentRecord(
  actor: ActiveMembershipContext,
  paymentId: string,
  rawInput: unknown,
  ipAddress?: string | null
) {
  if (!hasPermission(actor.role, actor.permissions, PERMISSIONS.PAYMENTS_REFUND)) {
    throw new DomainError('Missing permission to process refunds.', 403);
  }
  const parsed = refundPaymentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError(parsed.error.issues[0]?.message || 'Invalid refund payload', 400);
  }
  const input = parsed.data;
  const db = requireSupabaseDb();

  const updatedRow = unwrapData<DbPaymentRow>(
    await db.rpc('rpc_refund_payment', {
      p_restaurant_id: actor.restaurantId,
      p_payment_id: paymentId,
      p_amount_paise: input.amountPaise,
      p_reason: input.reason,
      p_actor_user_id: actor.userId,
      p_actor_member_id: actor.memberId,
      p_ip_address: ipAddress ?? null,
    }),
    'rpc_refund_payment'
  );

  return mapPayment(updatedRow);
}
