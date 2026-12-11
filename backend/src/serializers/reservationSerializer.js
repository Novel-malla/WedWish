/**
 * Privacy-enforcing DTO serializers for reservations.
 */

const HOURS_24_MS = 24 * 60 * 60 * 1000;

const serializeGiftSummary = (gift) =>
  gift
    ? {
        id: gift.id,
        name: gift.name,
        category: gift.category,
        imageUrl: gift.image_url,
        productUrl: gift.product_url,
        estimatedPrice:
          gift.estimated_price !== null && gift.estimated_price !== undefined
            ? Number(gift.estimated_price).toFixed(2)
            : null,
        currency: gift.currency,
        status: gift.status
      }
    : null;

const serializeReservationBase = (r, gift = null) => {
  const expiresMs = new Date(r.expires_at).getTime();
  const remainingMs = expiresMs - Date.now();
  const expiringSoon =
    r.status === 'ACTIVE' && remainingMs > 0 && remainingMs <= HOURS_24_MS;

  return {
    id: r.id,
    giftId: r.gift_id,
    weddingId: r.wedding_id,
    status: r.status,
    reservedAt: r.reserved_at,
    expiresAt: r.expires_at,
    expiringSoon,
    purchasedAt: r.purchased_at || null,
    receivedAt: r.received_at || null,
    cancelledAt: r.cancelled_at || null,
    expiredAt: r.expired_at || null,
    resetAt: r.reset_at || null,
    statusHistory: r.status_history || [],
    gift: serializeGiftSummary(gift)
  };
};

export const serializeReservationForOwner = (
  reservation,
  gift = null,
  guestMember = null
) => ({
  ...serializeReservationBase(reservation, gift),
  guest: guestMember
    ? {
        memberId: guestMember.id,
        name: guestMember.guest_name,
        phone: guestMember.guest_phone,
        email: guestMember.guest_email
      }
    : null
});

export const serializeReservationForGuest = (reservation, gift = null) =>
  serializeReservationBase(reservation, gift);
