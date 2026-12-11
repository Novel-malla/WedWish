import { serializeGiftForGuest, serializeGiftForOwner } from '../serializers/giftSerializer.js';
import {
  serializeReservationForGuest,
  serializeReservationForOwner
} from '../serializers/reservationSerializer.js';
import { Errors } from '../utils/errors.js';

const mapRpcError = (error) => {
  const msg = String(error?.message || '');
  if (error?.code === '23505' || msg.includes('GIFT_NOT_AVAILABLE')) {
    return Errors.conflict('This gift is no longer available for reservation.');
  }
  if (msg.includes('PURCHASED_CANNOT_CANCEL')) {
    return Errors.conflict(
      'Purchased reservations cannot be cancelled by guests. Contact the couple if you need it reset.'
    );
  }
  if (msg.includes('RESERVATION_EXPIRED')) {
    return Errors.conflict('This reservation has already expired.');
  }
  if (msg.includes('INVALID_RESERVATION_STATE')) {
    return Errors.conflict('This reservation cannot be changed in its current state.');
  }
  if (msg.includes('FORBIDDEN_RESERVATION')) {
    return Errors.forbidden('You can only manage your own reservations.');
  }
  if (msg.includes('FORBIDDEN_OWNER')) {
    return Errors.forbidden('Only wedding owners can perform this action.');
  }
  if (msg.includes('GUEST_NOT_ACTIVE')) {
    return Errors.forbidden('Your guest membership is not active for this wedding.');
  }
  if (msg.includes('GIFT_NOT_FOUND')) {
    return Errors.notFound('Gift not found.');
  }
  if (msg.includes('RESERVATION_NOT_FOUND')) {
    return Errors.notFound('Reservation not found.');
  }
  return Errors.internal('Reservation operation failed.');
};

export const expireStaleReservations = async (supabaseAdmin, weddingId) => {
  if (!supabaseAdmin?.rpc) return;
  const { error } = await supabaseAdmin.rpc('expire_stale_reservations', {
    p_wedding_id: weddingId
  });
  if (error) {
    throw Errors.internal('Failed to refresh reservation expirations.');
  }
};

export const reserveGift = async ({ supabaseAdmin }, gift, weddingMember, payload) => {
  if (payload?.confirmIdentityVisibility !== true) {
    throw Errors.validation(
      'Please confirm that your name will be visible to the couple before reserving this gift.',
      { field: 'confirmIdentityVisibility' }
    );
  }

  const { data: reservation, error } = await supabaseAdmin.rpc('reserve_gift_atomic', {
    p_gift_id: gift.id,
    p_guest_member_id: weddingMember.id
  });

  if (error || !reservation) {
    throw mapRpcError(error);
  }

  const { data: updatedGift } = await supabaseAdmin
    .from('gifts')
    .select('*')
    .eq('id', gift.id)
    .single();

  return {
    gift: serializeGiftForGuest(updatedGift, reservation, weddingMember.id),
    reservation: serializeReservationForGuest(reservation, updatedGift)
  };
};

export const listWeddingReservations = async (
  { supabaseAdmin },
  weddingId,
  { actorRole, weddingMember },
  query = {}
) => {
  await expireStaleReservations(supabaseAdmin, weddingId);

  let reqBuilder = supabaseAdmin
    .from('gift_reservations')
    .select('*')
    .eq('wedding_id', weddingId);

  if (actorRole === 'GUEST') {
    reqBuilder = reqBuilder.eq('guest_member_id', weddingMember.id);
  }

  const { data: rows, error } = await reqBuilder;
  if (error) {
    throw Errors.internal('Failed to load reservations.');
  }

  let reservations = [...(rows || [])];
  if (query.includeHistory === 'false') {
    reservations = reservations.filter((r) =>
      ['ACTIVE', 'PURCHASED', 'RECEIVED'].includes(r.status)
    );
  }

  reservations.sort(
    (a, b) => new Date(b.reserved_at).getTime() - new Date(a.reserved_at).getTime()
  );

  const giftIds = [...new Set(reservations.map((r) => r.gift_id))];
  let giftMap = new Map();
  if (giftIds.length > 0) {
    const { data: gifts } = await supabaseAdmin
      .from('gifts')
      .select('*')
      .in('id', giftIds);
    giftMap = new Map((gifts || []).map((g) => [g.id, g]));
  }

  if (actorRole === 'OWNER') {
    const guestIds = [...new Set(reservations.map((r) => r.guest_member_id))];
    let guestMap = new Map();
    if (guestIds.length > 0) {
      const { data: guests } = await supabaseAdmin
        .from('wedding_members')
        .select('id, guest_name, guest_phone, guest_email')
        .in('id', guestIds);
      guestMap = new Map((guests || []).map((g) => [g.id, g]));
    }

    return {
      reservations: reservations.map((r) =>
        serializeReservationForOwner(
          r,
          giftMap.get(r.gift_id) || null,
          guestMap.get(r.guest_member_id) || null
        )
      )
    };
  }

  return {
    reservations: reservations.map((r) =>
      serializeReservationForGuest(r, giftMap.get(r.gift_id) || null)
    )
  };
};

export const markReservationPurchased = async (
  { supabaseAdmin },
  reservation,
  weddingMember
) => {
  if (reservation.guest_member_id !== weddingMember.id) {
    throw Errors.forbidden('You can only manage your own reservations.');
  }

  const { data: updatedRes, error } = await supabaseAdmin.rpc(
    'mark_reservation_purchased_atomic',
    {
      p_reservation_id: reservation.id,
      p_guest_member_id: weddingMember.id
    }
  );

  if (error || !updatedRes) {
    throw mapRpcError(error);
  }

  const { data: updatedGift } = await supabaseAdmin
    .from('gifts')
    .select('*')
    .eq('id', reservation.gift_id)
    .single();

  return {
    reservation: serializeReservationForGuest(updatedRes, updatedGift),
    gift: serializeGiftForGuest(updatedGift, updatedRes, weddingMember.id)
  };
};

export const cancelReservation = async (
  { supabaseAdmin },
  reservation,
  weddingMember
) => {
  if (reservation.guest_member_id !== weddingMember.id) {
    throw Errors.forbidden('You can only cancel your own reservations.');
  }

  const { data: updatedRes, error } = await supabaseAdmin.rpc(
    'cancel_reservation_atomic',
    {
      p_reservation_id: reservation.id,
      p_guest_member_id: weddingMember.id
    }
  );

  if (error || !updatedRes) {
    throw mapRpcError(error);
  }

  const { data: updatedGift } = await supabaseAdmin
    .from('gifts')
    .select('*')
    .eq('id', reservation.gift_id)
    .single();

  return {
    reservation: serializeReservationForGuest(updatedRes, updatedGift),
    gift: serializeGiftForGuest(updatedGift, null, weddingMember.id)
  };
};

export const resetReservationByCouple = async (
  { supabaseAdmin },
  reservation,
  user
) => {
  const { data: updatedRes, error } = await supabaseAdmin.rpc(
    'reset_reservation_by_couple_atomic',
    {
      p_reservation_id: reservation.id,
      p_owner_user_id: user.id
    }
  );

  if (error || !updatedRes) {
    throw mapRpcError(error);
  }

  const { data: updatedGift } = await supabaseAdmin
    .from('gifts')
    .select('*')
    .eq('id', reservation.gift_id)
    .single();

  return {
    reservation: serializeReservationForOwner(updatedRes, updatedGift, null),
    gift: serializeGiftForOwner(updatedGift, null, null)
  };
};

export const markGiftReceived = async ({ supabaseAdmin }, gift, user) => {
  const { data: updatedGift, error } = await supabaseAdmin.rpc(
    'mark_gift_received_atomic',
    {
      p_gift_id: gift.id,
      p_owner_user_id: user.id
    }
  );

  if (error || !updatedGift) {
    throw mapRpcError(error);
  }

  const { data: liveRes } = await supabaseAdmin
    .from('gift_reservations')
    .select('*')
    .eq('gift_id', gift.id)
    .in('status', ['RECEIVED'])
    .maybeSingle();

  let guestMember = null;
  if (liveRes?.guest_member_id) {
    const { data: gm } = await supabaseAdmin
      .from('wedding_members')
      .select('id, guest_name, guest_phone, guest_email')
      .eq('id', liveRes.guest_member_id)
      .maybeSingle();
    guestMember = gm || null;
  }

  return {
    gift: serializeGiftForOwner(updatedGift, liveRes || null, guestMember)
  };
};
