/**
 * Privacy-enforcing DTO serializers for gifts.
 * Owners see full reserving guest identity; guests NEVER see another guest's identity or contact details.
 */

const serializeGiftBase = (gift) => ({
  id: gift.id,
  weddingId: gift.wedding_id,
  name: gift.name,
  description: gift.description,
  category: gift.category,
  imageUrl: gift.image_url,
  productUrl: gift.product_url,
  estimatedPrice:
    gift.estimated_price !== null && gift.estimated_price !== undefined
      ? Number(gift.estimated_price).toFixed(2)
      : null,
  currency: gift.currency,
  priority: gift.priority,
  quantity: gift.quantity,
  status: gift.status,
  sourceSuggestionId: gift.source_suggestion_id || null,
  createdAt: gift.created_at,
  updatedAt: gift.updated_at
});

export const serializeGiftForOwner = (gift, liveReservation = null, guestMember = null) => ({
  ...serializeGiftBase(gift),
  activeReservation: liveReservation
    ? {
        id: liveReservation.id,
        status: liveReservation.status,
        reservedAt: liveReservation.reserved_at,
        expiresAt: liveReservation.expires_at,
        purchasedAt: liveReservation.purchased_at || null,
        receivedAt: liveReservation.received_at || null,
        guest: guestMember
          ? {
              memberId: guestMember.id,
              name: guestMember.guest_name,
              phone: guestMember.guest_phone,
              email: guestMember.guest_email
            }
          : null
      }
    : null
});

export const serializeGiftForGuest = (
  gift,
  liveReservation = null,
  requestingGuestMemberId = null
) => {
  const isReservedByMe = Boolean(
    liveReservation &&
      requestingGuestMemberId &&
      liveReservation.guest_member_id === requestingGuestMemberId
  );

  return {
    ...serializeGiftBase(gift),
    isReservedByMe,
    myReservation: isReservedByMe
      ? {
          id: liveReservation.id,
          status: liveReservation.status,
          reservedAt: liveReservation.reserved_at,
          expiresAt: liveReservation.expires_at,
          purchasedAt: liveReservation.purchased_at || null
        }
      : null
  };
};

export const serializeGiftForActor = (
  gift,
  { actorRole, weddingMember, liveReservation = null, reservingGuest = null }
) => {
  if (actorRole === 'OWNER') {
    return serializeGiftForOwner(gift, liveReservation, reservingGuest);
  }
  return serializeGiftForGuest(gift, liveReservation, weddingMember?.id);
};
