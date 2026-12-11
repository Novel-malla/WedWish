import { env } from '../config/env.js';
import { generateInviteCode } from '../utils/crypto.js';
import { Errors } from '../utils/errors.js';
import {
  assertIntegerInRange,
  assertNonEmptyString,
  assertOptionalString,
  assertSafeHttpUrl,
  assertValidDate,
  assertValidEmail,
  isValidUuid
} from '../utils/validators.js';

const getBaseFrontendUrl = () => env.frontendUrls[0] || 'http://localhost:5173';

export const buildGuestInviteUrl = (code) => `${getBaseFrontendUrl()}/wedding/${code}`;
export const buildPartnerInviteUrl = (code) => `${getBaseFrontendUrl()}/partner-invite/${code}`;

export const formatWeddingForOwner = (w) => ({
  id: w.id,
  weddingName: w.wedding_name,
  partner1Name: w.partner_1_name,
  partner2Name: w.partner_2_name,
  weddingDate: w.wedding_date,
  weddingLocation: w.wedding_location,
  description: w.description,
  coverImageUrl: w.cover_image_url,
  invitationCode: w.invitation_code,
  invitationUrl: buildGuestInviteUrl(w.invitation_code),
  invitationsEnabled: w.invitations_enabled,
  reservationExpiryDays: w.reservation_expiry_days,
  currency: w.currency,
  timezone: w.timezone,
  createdBy: w.created_by,
  createdAt: w.created_at,
  updatedAt: w.updated_at
});

export const createWedding = async ({ supabaseAdmin }, user, payload) => {
  const weddingName = assertNonEmptyString(payload?.weddingName, 'weddingName', {
    min: 2,
    max: 150
  });
  const partner1Name = assertNonEmptyString(payload?.partner1Name, 'partner1Name', {
    min: 1,
    max: 120
  });
  const partner2Name = assertNonEmptyString(payload?.partner2Name, 'partner2Name', {
    min: 1,
    max: 120
  });
  const weddingDate = assertValidDate(payload?.weddingDate, 'weddingDate');
  const weddingLocation = assertNonEmptyString(
    payload?.weddingLocation,
    'weddingLocation',
    { min: 2, max: 200 }
  );
  const description = assertOptionalString(payload?.description, 'description', {
    max: 2000
  });
  const coverImageUrl = assertSafeHttpUrl(payload?.coverImageUrl, 'coverImageUrl');
  const reservationExpiryDays =
    payload?.reservationExpiryDays !== undefined && payload?.reservationExpiryDays !== ''
      ? assertIntegerInRange(payload.reservationExpiryDays, 'reservationExpiryDays', {
          min: 1,
          max: 60
        })
      : 7;

  const invitationCode = generateInviteCode(9);

  const { data: wedding, error: weddingError } = await supabaseAdmin
    .from('weddings')
    .insert({
      wedding_name: weddingName,
      partner_1_name: partner1Name,
      partner_2_name: partner2Name,
      wedding_date: weddingDate,
      wedding_location: weddingLocation,
      description,
      cover_image_url: coverImageUrl,
      invitation_code: invitationCode,
      invitations_enabled: true,
      reservation_expiry_days: reservationExpiryDays,
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      created_by: user.id
    })
    .select('*')
    .single();

  if (weddingError || !wedding) {
    throw Errors.internal('Failed to create wedding registry.');
  }

  const { error: memberError } = await supabaseAdmin.from('wedding_members').insert({
    wedding_id: wedding.id,
    role: 'OWNER',
    user_id: user.id,
    status: 'ACTIVE'
  });

  if (memberError) {
    throw Errors.internal('Wedding created, but failed to assign owner membership.');
  }

  const { error: inviteError } = await supabaseAdmin.from('invitations').insert({
    wedding_id: wedding.id,
    invite_type: 'GUEST',
    code: invitationCode,
    is_active: true,
    expires_at: null,
    created_by: user.id
  });

  if (inviteError) {
    throw Errors.internal('Wedding created, but failed to initialize guest invitation.');
  }

  const formatted = formatWeddingForOwner(wedding);
  return {
    wedding: formatted,
    invitationUrl: formatted.invitationUrl
  };
};

export const listOwnedWeddings = async ({ supabaseAdmin }, user) => {
  const { data: memberships, error: memberError } = await supabaseAdmin
    .from('wedding_members')
    .select('wedding_id')
    .eq('user_id', user.id)
    .eq('role', 'OWNER')
    .eq('status', 'ACTIVE');

  if (memberError) {
    throw Errors.internal('Failed to fetch wedding memberships.');
  }

  const weddingIds = (memberships || []).map((m) => m.wedding_id);
  if (weddingIds.length === 0) {
    return { weddings: [] };
  }

  const { data: weddings, error: weddingsError } = await supabaseAdmin
    .from('weddings')
    .select('*')
    .in('id', weddingIds);

  if (weddingsError) {
    throw Errors.internal('Failed to load your weddings.');
  }

  const sorted = [...(weddings || [])].sort((a, b) =>
    String(a.wedding_date).localeCompare(String(b.wedding_date))
  );

  return {
    weddings: sorted.map(formatWeddingForOwner)
  };
};

export const updateWedding = async ({ supabaseAdmin }, weddingId, payload) => {
  const updates = {};

  if (payload?.weddingName !== undefined) {
    updates.wedding_name = assertNonEmptyString(payload.weddingName, 'weddingName', {
      min: 2,
      max: 150
    });
  }
  if (payload?.partner1Name !== undefined) {
    updates.partner_1_name = assertNonEmptyString(payload.partner1Name, 'partner1Name', {
      min: 1,
      max: 120
    });
  }
  if (payload?.partner2Name !== undefined) {
    updates.partner_2_name = assertNonEmptyString(payload.partner2Name, 'partner2Name', {
      min: 1,
      max: 120
    });
  }
  if (payload?.weddingDate !== undefined) {
    updates.wedding_date = assertValidDate(payload.weddingDate, 'weddingDate');
  }
  if (payload?.weddingLocation !== undefined) {
    updates.wedding_location = assertNonEmptyString(
      payload.weddingLocation,
      'weddingLocation',
      { min: 2, max: 200 }
    );
  }
  if (payload?.description !== undefined) {
    updates.description = assertOptionalString(payload.description, 'description', {
      max: 2000
    });
  }
  if (payload?.coverImageUrl !== undefined) {
    updates.cover_image_url = assertSafeHttpUrl(payload.coverImageUrl, 'coverImageUrl');
  }
  if (payload?.invitationsEnabled !== undefined) {
    if (typeof payload.invitationsEnabled !== 'boolean') {
      throw Errors.validation('invitationsEnabled must be a boolean.', {
        field: 'invitationsEnabled'
      });
    }
    updates.invitations_enabled = payload.invitationsEnabled;
  }
  if (payload?.reservationExpiryDays !== undefined) {
    updates.reservation_expiry_days = assertIntegerInRange(
      payload.reservationExpiryDays,
      'reservationExpiryDays',
      { min: 1, max: 60 }
    );
  }

  if (Object.keys(updates).length === 0) {
    throw Errors.validation('Provide at least one field to update.');
  }

  const { data: updated, error } = await supabaseAdmin
    .from('weddings')
    .update(updates)
    .eq('id', weddingId)
    .select('*')
    .single();

  if (error || !updated) {
    throw Errors.internal('Failed to update wedding settings.');
  }

  return { wedding: formatWeddingForOwner(updated) };
};

export const deleteWedding = async ({ supabaseAdmin }, weddingId) => {
  const { error } = await supabaseAdmin.from('weddings').delete().eq('id', weddingId);
  if (error) {
    throw Errors.internal('Failed to delete wedding.');
  }
  return { message: 'Wedding deleted successfully.' };
};

export const manageGuestInvitation = async (
  { supabaseAdmin },
  weddingId,
  user,
  payload
) => {
  const action = payload?.action;
  if (action !== 'regenerate' && action !== 'toggle') {
    throw Errors.validation("action must be 'regenerate' or 'toggle'.", {
      field: 'action'
    });
  }

  const { data: wedding, error: fetchError } = await supabaseAdmin
    .from('weddings')
    .select('*')
    .eq('id', weddingId)
    .maybeSingle();

  if (fetchError || !wedding) {
    throw Errors.notFound('Wedding not found.');
  }

  if (action === 'toggle') {
    const nextEnabled =
      typeof payload?.invitationsEnabled === 'boolean'
        ? payload.invitationsEnabled
        : !wedding.invitations_enabled;

    const { data: updated, error } = await supabaseAdmin
      .from('weddings')
      .update({ invitations_enabled: nextEnabled })
      .eq('id', weddingId)
      .select('*')
      .single();

    if (error || !updated) {
      throw Errors.internal('Failed to update invitation status.');
    }

    return {
      invitationCode: updated.invitation_code,
      invitationUrl: buildGuestInviteUrl(updated.invitation_code),
      invitationsEnabled: updated.invitations_enabled
    };
  }

  // Regenerate guest link: deactivate prior active GUEST invites & issue new code
  await supabaseAdmin
    .from('invitations')
    .update({ is_active: false })
    .eq('wedding_id', weddingId)
    .eq('invite_type', 'GUEST')
    .eq('is_active', true);

  const newCode = generateInviteCode(9);

  const { error: insertError } = await supabaseAdmin.from('invitations').insert({
    wedding_id: weddingId,
    invite_type: 'GUEST',
    code: newCode,
    is_active: true,
    expires_at: null,
    created_by: user.id
  });

  if (insertError) {
    throw Errors.internal('Failed to generate new guest invitation code.');
  }

  const { data: updatedWedding, error: updateError } = await supabaseAdmin
    .from('weddings')
    .update({ invitation_code: newCode })
    .eq('id', weddingId)
    .select('*')
    .single();

  if (updateError || !updatedWedding) {
    throw Errors.internal('Failed to save regenerated invitation code.');
  }

  return {
    invitationCode: updatedWedding.invitation_code,
    invitationUrl: buildGuestInviteUrl(updatedWedding.invitation_code),
    invitationsEnabled: updatedWedding.invitations_enabled
  };
};

export const createPartnerInvitation = async (
  { supabaseAdmin },
  weddingId,
  user,
  payload
) => {
  const { data: owners, error: ownersError } = await supabaseAdmin
    .from('wedding_members')
    .select('id, user_id')
    .eq('wedding_id', weddingId)
    .eq('role', 'OWNER')
    .eq('status', 'ACTIVE');

  if (ownersError) {
    throw Errors.internal('Failed to check wedding owners.');
  }

  if ((owners || []).length >= 2) {
    throw Errors.conflict('This wedding already has two active couple owners.');
  }

  const invitedEmail =
    payload?.invitedEmail !== undefined &&
    payload?.invitedEmail !== null &&
    String(payload.invitedEmail).trim() !== ''
      ? assertValidEmail(payload.invitedEmail, 'invitedEmail')
      : null;

  if (invitedEmail && invitedEmail === user.email.toLowerCase()) {
    throw Errors.validation('You are already an owner of this wedding.');
  }

  // Deactivate previous unused partner invites
  await supabaseAdmin
    .from('invitations')
    .update({ is_active: false })
    .eq('wedding_id', weddingId)
    .eq('invite_type', 'PARTNER')
    .eq('is_active', true);

  const inviteCode = generateInviteCode(12);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const { data: invite, error: insertError } = await supabaseAdmin
    .from('invitations')
    .insert({
      wedding_id: weddingId,
      invite_type: 'PARTNER',
      code: inviteCode,
      invited_email: invitedEmail,
      is_active: true,
      expires_at: expiresAt,
      created_by: user.id
    })
    .select('*')
    .single();

  if (insertError || !invite) {
    throw Errors.internal('Failed to create partner invitation.');
  }

  return {
    inviteCode: invite.code,
    inviteUrl: buildPartnerInviteUrl(invite.code),
    invitedEmail: invite.invited_email,
    expiresAt: invite.expires_at
  };
};

export const acceptPartnerInvitation = async ({ supabaseAdmin }, rawCode, user) => {
  const code = typeof rawCode === 'string' ? rawCode.trim() : '';
  if (code.length < 8) {
    throw Errors.notFound('Partner invitation link is invalid.');
  }

  const { data: invite, error } = await supabaseAdmin
    .from('invitations')
    .select('*')
    .eq('code', code)
    .eq('invite_type', 'PARTNER')
    .maybeSingle();

  if (error) {
    throw Errors.internal('Failed to verify partner invitation.');
  }

  if (!invite || !invite.is_active || invite.used_at) {
    throw Errors.notFound('Partner invitation is invalid or has already been used.');
  }

  if (invite.expires_at && new Date(invite.expires_at).getTime() <= Date.now()) {
    throw Errors.notFound('This partner invitation has expired.');
  }

  if (invite.invited_email && invite.invited_email !== user.email.toLowerCase()) {
    throw Errors.forbidden(
      'This partner invitation was created for a different email address.'
    );
  }

  const { data: owners, error: ownersError } = await supabaseAdmin
    .from('wedding_members')
    .select('id, user_id')
    .eq('wedding_id', invite.wedding_id)
    .eq('role', 'OWNER')
    .eq('status', 'ACTIVE');

  if (ownersError) {
    throw Errors.internal('Failed to verify existing wedding owners.');
  }

  const alreadyOwner = (owners || []).some((o) => o.user_id === user.id);
  if (!alreadyOwner) {
    if ((owners || []).length >= 2) {
      throw Errors.conflict('This wedding already has two active couple owners.');
    }

    const { error: memberError } = await supabaseAdmin.from('wedding_members').insert({
      wedding_id: invite.wedding_id,
      role: 'OWNER',
      user_id: user.id,
      status: 'ACTIVE'
    });

    if (memberError) {
      throw Errors.internal('Failed to add partner as co-owner.');
    }
  }

  await supabaseAdmin
    .from('invitations')
    .update({
      is_active: false,
      used_by: user.id,
      used_at: new Date().toISOString()
    })
    .eq('id', invite.id);

  const { data: wedding, error: weddingError } = await supabaseAdmin
    .from('weddings')
    .select('*')
    .eq('id', invite.wedding_id)
    .single();

  if (weddingError || !wedding) {
    throw Errors.notFound('Wedding not found.');
  }

  return {
    role: 'OWNER',
    wedding: formatWeddingForOwner(wedding)
  };
};

export const listWeddingGuests = async ({ supabaseAdmin }, weddingId) => {
  const { data: guests, error } = await supabaseAdmin
    .from('wedding_members')
    .select('id, guest_name, guest_phone, guest_email, status, joined_at')
    .eq('wedding_id', weddingId)
    .eq('role', 'GUEST')
    .eq('status', 'ACTIVE');

  if (error) {
    throw Errors.internal('Failed to load joined guests.');
  }

  const { data: reservations } = await supabaseAdmin
    .from('gift_reservations')
    .select('id, guest_member_id, status')
    .eq('wedding_id', weddingId)
    .in('status', ['ACTIVE', 'PURCHASED']);

  const countByGuest = new Map();
  for (const r of reservations || []) {
    countByGuest.set(
      r.guest_member_id,
      (countByGuest.get(r.guest_member_id) || 0) + 1
    );
  }

  const formatted = [...(guests || [])]
    .sort((a, b) => new Date(b.joined_at).getTime() - new Date(a.joined_at).getTime())
    .map((g) => ({
      id: g.id,
      guestName: g.guest_name,
      guestPhone: g.guest_phone,
      guestEmail: g.guest_email,
      status: g.status,
      joinedAt: g.joined_at,
      activeReservationsCount: countByGuest.get(g.id) || 0
    }));

  return { guests: formatted };
};

export const removeWeddingGuest = async ({ supabaseAdmin }, weddingId, guestMemberId) => {
  if (!isValidUuid(guestMemberId)) {
    throw Errors.validation('Invalid guestId parameter.');
  }

  const { data: member, error } = await supabaseAdmin
    .from('wedding_members')
    .select('id, wedding_id, role, status')
    .eq('id', guestMemberId)
    .eq('wedding_id', weddingId)
    .eq('role', 'GUEST')
    .eq('status', 'ACTIVE')
    .maybeSingle();

  if (error) {
    throw Errors.internal('Failed to lookup guest membership.');
  }
  if (!member) {
    throw Errors.notFound('Active guest not found in this wedding.');
  }

  // Release any ACTIVE reservations held by this guest so gifts return to AVAILABLE
  const { data: activeReservations } = await supabaseAdmin
    .from('gift_reservations')
    .select('id, gift_id')
    .eq('wedding_id', weddingId)
    .eq('guest_member_id', guestMemberId)
    .eq('status', 'ACTIVE');

  if (activeReservations && activeReservations.length > 0) {
    const now = new Date().toISOString();
    const resIds = activeReservations.map((r) => r.id);
    const giftIds = activeReservations.map((r) => r.gift_id);

    await supabaseAdmin
      .from('gift_reservations')
      .update({ status: 'CANCELLED', cancelled_at: now })
      .in('id', resIds);

    await supabaseAdmin
      .from('gifts')
      .update({ status: 'AVAILABLE' })
      .in('id', giftIds);
  }

  const { error: removeError } = await supabaseAdmin
    .from('wedding_members')
    .update({ status: 'REMOVED', removed_at: new Date().toISOString() })
    .eq('id', guestMemberId);

  if (removeError) {
    throw Errors.internal('Failed to remove guest.');
  }

  return { message: 'Guest removed from wedding registry.' };
};
