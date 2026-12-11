const serializeSuggestionBase = (s) => ({
  id: s.id,
  weddingId: s.wedding_id,
  giftName: s.gift_name,
  description: s.description,
  category: s.category,
  imageUrl: s.image_url,
  productUrl: s.product_url,
  estimatedPrice:
    s.estimated_price !== null && s.estimated_price !== undefined
      ? Number(s.estimated_price).toFixed(2)
      : null,
  currency: s.currency,
  approvalStatus: s.approval_status,
  rejectionReason: s.rejection_reason || null,
  createdGiftId: s.created_gift_id || null,
  reviewedAt: s.reviewed_at || null,
  createdAt: s.created_at,
  updatedAt: s.updated_at
});

export const serializeSuggestionForOwner = (s, guestMember = null) => ({
  ...serializeSuggestionBase(s),
  guest: guestMember
    ? {
        memberId: guestMember.id,
        name: guestMember.guest_name,
        phone: guestMember.guest_phone,
        email: guestMember.guest_email
      }
    : null
});

export const serializeSuggestionForGuest = (s) => serializeSuggestionBase(s);
