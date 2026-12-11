import {
  GIFT_CATEGORIES,
  GIFT_PRIORITIES,
  GIFT_STATUSES,
  PRIORITY_RANK
} from '../constants/gifts.js';
import { serializeGiftForActor, serializeGiftForOwner } from '../serializers/giftSerializer.js';
import { Errors } from '../utils/errors.js';
import { expireStaleReservations } from './reservationService.js';
import {
  assertIntegerInRange,
  assertNonEmptyString,
  assertOptionalString,
  assertSafeHttpUrl
} from '../utils/validators.js';

const assertValidCategory = (value) => {
  if (typeof value !== 'string' || !GIFT_CATEGORIES.includes(value.trim())) {
    throw Errors.validation(
      `category must be one of: ${GIFT_CATEGORIES.join(', ')}.`,
      { field: 'category' }
    );
  }
  return value.trim();
};

const assertValidPriority = (value) => {
  const normalized = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!GIFT_PRIORITIES.includes(normalized)) {
    throw Errors.validation(
      `priority must be one of: ${GIFT_PRIORITIES.join(', ')}.`,
      { field: 'priority' }
    );
  }
  return normalized;
};

const assertValidPrice = (value) => {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 999999999.99) {
    throw Errors.validation('estimatedPrice must be a valid non-negative amount.', {
      field: 'estimatedPrice'
    });
  }
  return Number(num.toFixed(2));
};

const loadLiveReservationMap = async (supabaseAdmin, weddingId, giftIds) => {
  if (!giftIds || giftIds.length === 0) return { reservationMap: new Map(), guestMap: new Map() };

  const { data: reservations, error } = await supabaseAdmin
    .from('gift_reservations')
    .select('*')
    .eq('wedding_id', weddingId)
    .in('gift_id', giftIds)
    .in('status', ['ACTIVE', 'PURCHASED', 'RECEIVED']);

  if (error) {
    throw Errors.internal('Failed to load gift reservation statuses.');
  }

  const reservationMap = new Map();
  const guestIds = [];
  for (const r of reservations || []) {
    reservationMap.set(r.gift_id, r);
    if (r.guest_member_id) guestIds.push(r.guest_member_id);
  }

  return { reservationMap, guestIds };
};

const loadGuestMemberMap = async (supabaseAdmin, guestIds) => {
  const uniqueIds = [...new Set(guestIds)];
  if (uniqueIds.length === 0) return new Map();

  const { data: guests, error } = await supabaseAdmin
    .from('wedding_members')
    .select('id, guest_name, guest_phone, guest_email')
    .in('id', uniqueIds);

  if (error) {
    throw Errors.internal('Failed to load reserving guest profiles.');
  }

  return new Map((guests || []).map((g) => [g.id, g]));
};

export const createGift = async ({ supabaseAdmin }, weddingId, payload) => {
  const name = assertNonEmptyString(payload?.name, 'name', { min: 1, max: 180 });
  const description = assertOptionalString(payload?.description, 'description', {
    max: 2000
  });
  const category = assertValidCategory(payload?.category);
  const imageUrl = assertSafeHttpUrl(payload?.imageUrl, 'imageUrl');
  const productUrl = assertSafeHttpUrl(payload?.productUrl, 'productUrl');
  const estimatedPrice = assertValidPrice(payload?.estimatedPrice);
  const priority =
    payload?.priority !== undefined && payload?.priority !== ''
      ? assertValidPriority(payload.priority)
      : 'MEDIUM';
  const quantity =
    payload?.quantity !== undefined && payload?.quantity !== ''
      ? assertIntegerInRange(payload.quantity, 'quantity', { min: 1, max: 1000 })
      : 1;

  const { data: wedding } = await supabaseAdmin
    .from('weddings')
    .select('currency')
    .eq('id', weddingId)
    .maybeSingle();

  const { data: created, error } = await supabaseAdmin
    .from('gifts')
    .insert({
      wedding_id: weddingId,
      name,
      description,
      category,
      image_url: imageUrl,
      product_url: productUrl,
      estimated_price: estimatedPrice,
      currency: wedding?.currency || 'INR',
      priority,
      quantity,
      status: 'AVAILABLE'
    })
    .select('*')
    .single();

  if (error || !created) {
    throw Errors.internal('Failed to create gift.');
  }

  return { gift: serializeGiftForOwner(created) };
};

export const listWeddingGifts = async (
  { supabaseAdmin },
  weddingId,
  actorContext,
  query = {}
) => {
  await expireStaleReservations(supabaseAdmin, weddingId);

  const { data: rawGifts, error } = await supabaseAdmin
    .from('gifts')
    .select('*')
    .eq('wedding_id', weddingId);

  if (error) {
    throw Errors.internal('Failed to load wedding gifts.');
  }

  let gifts = [...(rawGifts || [])];

  // Search filter (name, description, category)
  if (typeof query.search === 'string' && query.search.trim().length > 0) {
    const q = query.search.trim().toLowerCase();
    gifts = gifts.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        (g.description && g.description.toLowerCase().includes(q)) ||
        g.category.toLowerCase().includes(q)
    );
  }

  // Category filter
  if (typeof query.category === 'string' && query.category.trim().length > 0) {
    const cat = query.category.trim();
    if (cat !== 'ALL') {
      gifts = gifts.filter((g) => g.category === cat);
    }
  }

  // Status filter
  if (typeof query.status === 'string' && query.status.trim().length > 0) {
    const st = query.status.trim().toUpperCase();
    if (st !== 'ALL') {
      if (!GIFT_STATUSES.includes(st)) {
        throw Errors.validation(`Invalid status filter: ${st}.`);
      }
      gifts = gifts.filter((g) => g.status === st);
    }
  }

  // Priority filter
  if (typeof query.priority === 'string' && query.priority.trim().length > 0) {
    const pr = query.priority.trim().toUpperCase();
    if (pr !== 'ALL') {
      if (!GIFT_PRIORITIES.includes(pr)) {
        throw Errors.validation(`Invalid priority filter: ${pr}.`);
      }
      gifts = gifts.filter((g) => g.priority === pr);
    }
  }

  // Sort
  const sort = typeof query.sort === 'string' ? query.sort.trim() : 'newest';
  gifts.sort((a, b) => {
    if (sort === 'price_asc') {
      const pa = a.estimated_price === null ? Number.POSITIVE_INFINITY : Number(a.estimated_price);
      const pb = b.estimated_price === null ? Number.POSITIVE_INFINITY : Number(b.estimated_price);
      return pa - pb;
    }
    if (sort === 'price_desc') {
      const pa = a.estimated_price === null ? -1 : Number(a.estimated_price);
      const pb = b.estimated_price === null ? -1 : Number(b.estimated_price);
      return pb - pa;
    }
    if (sort === 'priority') {
      return (PRIORITY_RANK[a.priority] || 9) - (PRIORITY_RANK[b.priority] || 9);
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const giftIds = gifts.map((g) => g.id);
  const { reservationMap, guestIds } = await loadLiveReservationMap(
    supabaseAdmin,
    weddingId,
    giftIds
  );

  // Privacy invariant: only resolve reserving guest details when caller is OWNER
  const guestMap =
    actorContext.actorRole === 'OWNER'
      ? await loadGuestMemberMap(supabaseAdmin, guestIds)
      : new Map();

  const serialized = gifts.map((gift) => {
    const liveReservation = reservationMap.get(gift.id) || null;
    const reservingGuest =
      actorContext.actorRole === 'OWNER' && liveReservation
        ? guestMap.get(liveReservation.guest_member_id) || null
        : null;

    return serializeGiftForActor(gift, {
      ...actorContext,
      liveReservation,
      reservingGuest
    });
  });

  return { gifts: serialized };
};

export const getGiftDetail = async ({ supabaseAdmin }, gift, actorContext) => {
  await expireStaleReservations(supabaseAdmin, gift.wedding_id);
  const { data: freshGift } = await supabaseAdmin
    .from('gifts')
    .select('*')
    .eq('id', gift.id)
    .single();
  const targetGift = freshGift || gift;

  const { reservationMap, guestIds } = await loadLiveReservationMap(
    supabaseAdmin,
    targetGift.wedding_id,
    [targetGift.id]
  );

  const liveReservation = reservationMap.get(targetGift.id) || null;
  let reservingGuest = null;
  if (actorContext.actorRole === 'OWNER' && liveReservation && guestIds.length > 0) {
    const guestMap = await loadGuestMemberMap(supabaseAdmin, guestIds);
    reservingGuest = guestMap.get(liveReservation.guest_member_id) || null;
  }

  return {
    gift: serializeGiftForActor(targetGift, {
      ...actorContext,
      liveReservation,
      reservingGuest
    })
  };
};

export const updateGift = async ({ supabaseAdmin }, gift, payload) => {
  if (payload?.status !== undefined) {
    throw Errors.validation(
      'Gift status cannot be edited directly. Use reservation or receive actions.'
    );
  }

  const updates = {};
  if (payload?.name !== undefined) {
    updates.name = assertNonEmptyString(payload.name, 'name', { min: 1, max: 180 });
  }
  if (payload?.description !== undefined) {
    updates.description = assertOptionalString(payload.description, 'description', {
      max: 2000
    });
  }
  if (payload?.category !== undefined) {
    updates.category = assertValidCategory(payload.category);
  }
  if (payload?.imageUrl !== undefined) {
    updates.image_url = assertSafeHttpUrl(payload.imageUrl, 'imageUrl');
  }
  if (payload?.productUrl !== undefined) {
    updates.product_url = assertSafeHttpUrl(payload.productUrl, 'productUrl');
  }
  if (payload?.estimatedPrice !== undefined) {
    updates.estimated_price = assertValidPrice(payload.estimatedPrice);
  }
  if (payload?.priority !== undefined) {
    updates.priority = assertValidPriority(payload.priority);
  }
  if (payload?.quantity !== undefined) {
    updates.quantity = assertIntegerInRange(payload.quantity, 'quantity', {
      min: 1,
      max: 1000
    });
  }

  if (Object.keys(updates).length === 0) {
    throw Errors.validation('Provide at least one field to update.');
  }

  const { data: updated, error } = await supabaseAdmin
    .from('gifts')
    .update(updates)
    .eq('id', gift.id)
    .select('*')
    .single();

  if (error || !updated) {
    throw Errors.internal('Failed to update gift.');
  }

  return getGiftDetail({ supabaseAdmin }, updated, { actorRole: 'OWNER' });
};

export const deleteGift = async ({ supabaseAdmin }, gift) => {
  if (gift.status === 'RESERVED' || gift.status === 'PURCHASED') {
    throw Errors.conflict(
      'Cannot delete a gift with an active or purchased reservation. Reset the reservation first.'
    );
  }

  const { error } = await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
  if (error) {
    throw Errors.internal('Failed to delete gift.');
  }

  return { message: 'Gift deleted successfully.' };
};
