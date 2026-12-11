import { GIFT_CATEGORIES, GIFT_PRIORITIES } from '../constants/gifts.js';
import { serializeGiftForOwner } from '../serializers/giftSerializer.js';
import {
  serializeSuggestionForGuest,
  serializeSuggestionForOwner
} from '../serializers/suggestionSerializer.js';
import { Errors } from '../utils/errors.js';
import {
  assertIntegerInRange,
  assertNonEmptyString,
  assertOptionalString,
  assertSafeHttpUrl
} from '../utils/validators.js';

const SUGGESTION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

export const normalizeSuggestionName = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const validateCategory = (value) => {
  if (value === undefined || value === null || String(value).trim() === '') {
    return 'Other';
  }
  const trimmed = String(value).trim();
  if (!GIFT_CATEGORIES.includes(trimmed)) {
    throw Errors.validation(
      `category must be one of: ${GIFT_CATEGORIES.join(', ')}.`,
      { field: 'category' }
    );
  }
  return trimmed;
};

const validatePrice = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 999999999.99) {
    throw Errors.validation('estimatedPrice must be a valid non-negative amount.', {
      field: 'estimatedPrice'
    });
  }
  return Number(num.toFixed(2));
};

const mapSuggestionRpcError = (error) => {
  const msg = String(error?.message || '');
  if (msg.includes('SUGGESTION_ALREADY_REVIEWED')) {
    return Errors.conflict('This suggestion has already been reviewed.');
  }
  if (msg.includes('SUGGESTION_NOT_FOUND')) {
    return Errors.notFound('Gift suggestion not found.');
  }
  if (msg.includes('FORBIDDEN_OWNER')) {
    return Errors.forbidden('Only couple owners can review suggestions.');
  }
  return Errors.internal('Failed to process suggestion review.');
};

export const createSuggestion = async (
  { supabaseAdmin },
  weddingId,
  weddingMember,
  payload
) => {
  const giftName = assertNonEmptyString(payload?.giftName, 'giftName', {
    min: 2,
    max: 180
  });
  const normalizedName = normalizeSuggestionName(giftName);
  const description = assertOptionalString(payload?.description, 'description', {
    max: 2000
  });
  const category = validateCategory(payload?.category);
  const imageUrl = assertSafeHttpUrl(payload?.imageUrl, 'imageUrl');
  const productUrl = assertSafeHttpUrl(payload?.productUrl, 'productUrl');
  const estimatedPrice = validatePrice(payload?.estimatedPrice);

  // Duplicate check against existing registry gifts
  const { data: existingGifts } = await supabaseAdmin
    .from('gifts')
    .select('id, name')
    .eq('wedding_id', weddingId);

  const duplicateGift = (existingGifts || []).some(
    (g) => normalizeSuggestionName(g.name) === normalizedName
  );
  if (duplicateGift) {
    throw Errors.conflict('A gift with this name is already in the wedding registry.');
  }

  // Duplicate check against PENDING suggestions
  const { data: pendingSuggestions } = await supabaseAdmin
    .from('gift_suggestions')
    .select('id, normalized_name')
    .eq('wedding_id', weddingId)
    .eq('approval_status', 'PENDING');

  const duplicatePending = (pendingSuggestions || []).some(
    (s) => s.normalized_name === normalizedName
  );
  if (duplicatePending) {
    throw Errors.conflict('A suggestion with this name is already pending review.');
  }

  const { data: wedding } = await supabaseAdmin
    .from('weddings')
    .select('currency')
    .eq('id', weddingId)
    .maybeSingle();

  const { data: created, error } = await supabaseAdmin
    .from('gift_suggestions')
    .insert({
      wedding_id: weddingId,
      guest_member_id: weddingMember.id,
      gift_name: giftName,
      normalized_name: normalizedName,
      description,
      category,
      image_url: imageUrl,
      product_url: productUrl,
      estimated_price: estimatedPrice,
      currency: wedding?.currency || 'INR',
      approval_status: 'PENDING'
    })
    .select('*')
    .single();

  if (error || !created) {
    if (error?.code === '23505') {
      throw Errors.conflict('A suggestion with this name is already pending review.');
    }
    throw Errors.internal('Failed to submit gift suggestion.');
  }

  // Notify couple owners
  const { data: owners } = await supabaseAdmin
    .from('wedding_members')
    .select('id')
    .eq('wedding_id', weddingId)
    .eq('role', 'OWNER')
    .eq('status', 'ACTIVE');

  if (owners && owners.length > 0) {
    await supabaseAdmin.from('notifications').insert(
      owners.map((o) => ({
        wedding_id: weddingId,
        recipient_member_id: o.id,
        type: 'SUGGESTION_RECEIVED',
        title: 'New gift suggestion',
        message: `${weddingMember.guest_name} suggested "${giftName}".`,
        metadata: { suggestionId: created.id }
      }))
    );
  }

  return { suggestion: serializeSuggestionForGuest(created) };
};

export const listWeddingSuggestions = async (
  { supabaseAdmin },
  weddingId,
  { actorRole, weddingMember },
  query = {}
) => {
  let reqBuilder = supabaseAdmin
    .from('gift_suggestions')
    .select('*')
    .eq('wedding_id', weddingId);

  if (actorRole === 'GUEST') {
    reqBuilder = reqBuilder.eq('guest_member_id', weddingMember.id);
  }

  const { data: rows, error } = await reqBuilder;
  if (error) {
    throw Errors.internal('Failed to load gift suggestions.');
  }

  let suggestions = [...(rows || [])];

  if (typeof query.status === 'string' && query.status.trim().length > 0) {
    const st = query.status.trim().toUpperCase();
    if (st !== 'ALL') {
      if (!SUGGESTION_STATUSES.includes(st)) {
        throw Errors.validation(`Invalid status filter: ${st}.`);
      }
      suggestions = suggestions.filter((s) => s.approval_status === st);
    }
  }

  suggestions.sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  if (actorRole === 'OWNER') {
    const guestIds = [...new Set(suggestions.map((s) => s.guest_member_id))];
    let guestMap = new Map();
    if (guestIds.length > 0) {
      const { data: guests } = await supabaseAdmin
        .from('wedding_members')
        .select('id, guest_name, guest_phone, guest_email')
        .in('id', guestIds);
      guestMap = new Map((guests || []).map((g) => [g.id, g]));
    }

    return {
      suggestions: suggestions.map((s) =>
        serializeSuggestionForOwner(s, guestMap.get(s.guest_member_id) || null)
      )
    };
  }

  return {
    suggestions: suggestions.map(serializeSuggestionForGuest)
  };
};

export const approveSuggestion = async (
  { supabaseAdmin },
  suggestion,
  user,
  payload = {}
) => {
  const name =
    payload?.name !== undefined
      ? assertNonEmptyString(payload.name, 'name', { min: 1, max: 180 })
      : null;
  const description =
    payload?.description !== undefined
      ? assertOptionalString(payload.description, 'description', { max: 2000 })
      : null;
  const category =
    payload?.category !== undefined ? validateCategory(payload.category) : null;
  const estimatedPrice =
    payload?.estimatedPrice !== undefined
      ? validatePrice(payload.estimatedPrice)
      : null;

  let priority = 'MEDIUM';
  if (payload?.priority !== undefined && payload?.priority !== '') {
    const normalized = String(payload.priority).trim().toUpperCase();
    if (!GIFT_PRIORITIES.includes(normalized)) {
      throw Errors.validation('Invalid priority value.', { field: 'priority' });
    }
    priority = normalized;
  }

  const quantity =
    payload?.quantity !== undefined && payload?.quantity !== ''
      ? assertIntegerInRange(payload.quantity, 'quantity', { min: 1, max: 1000 })
      : 1;

  const { data, error } = await supabaseAdmin.rpc(
    'approve_gift_suggestion_atomic',
    {
      p_suggestion_id: suggestion.id,
      p_owner_user_id: user.id,
      p_name: name,
      p_description: description,
      p_category: category,
      p_estimated_price: estimatedPrice,
      p_priority: priority,
      p_quantity: quantity
    }
  );

  if (error || !data) {
    throw mapSuggestionRpcError(error);
  }

  const { data: guestMember } = await supabaseAdmin
    .from('wedding_members')
    .select('id, guest_name, guest_phone, guest_email')
    .eq('id', suggestion.guest_member_id)
    .maybeSingle();

  return {
    suggestion: serializeSuggestionForOwner(data.suggestion, guestMember || null),
    gift: serializeGiftForOwner(data.gift)
  };
};

export const rejectSuggestion = async (
  { supabaseAdmin },
  suggestion,
  user,
  payload = {}
) => {
  const rejectionReason = assertOptionalString(
    payload?.rejectionReason,
    'rejectionReason',
    { max: 500 }
  );

  const { data: updated, error } = await supabaseAdmin.rpc(
    'reject_gift_suggestion_atomic',
    {
      p_suggestion_id: suggestion.id,
      p_owner_user_id: user.id,
      p_rejection_reason: rejectionReason
    }
  );

  if (error || !updated) {
    throw mapSuggestionRpcError(error);
  }

  const { data: guestMember } = await supabaseAdmin
    .from('wedding_members')
    .select('id, guest_name, guest_phone, guest_email')
    .eq('id', suggestion.guest_member_id)
    .maybeSingle();

  return {
    suggestion: serializeSuggestionForOwner(updated, guestMember || null)
  };
};
