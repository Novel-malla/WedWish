import { env } from '../config/env.js';
import { generateSecureToken, hashToken } from '../utils/crypto.js';
import { Errors } from '../utils/errors.js';
import {
  assertNonEmptyString,
  assertValidEmail,
  normalizePhoneIN
} from '../utils/validators.js';

const formatPublicWedding = (wedding) => ({
  id: wedding.id,
  weddingName: wedding.wedding_name,
  partner1Name: wedding.partner_1_name,
  partner2Name: wedding.partner_2_name,
  weddingDate: wedding.wedding_date,
  weddingLocation: wedding.wedding_location,
  description: wedding.description,
  coverImageUrl: wedding.cover_image_url,
  invitationsEnabled: wedding.invitations_enabled,
  currency: wedding.currency,
  timezone: wedding.timezone
});

const findInvitationWithWedding = async (supabaseAdmin, rawCode) => {
  const code = typeof rawCode === 'string' ? rawCode.trim() : '';
  if (code.length < 8) {
    throw Errors.notFound('Invitation link is invalid.');
  }

  const { data: invitation, error } = await supabaseAdmin
    .from('invitations')
    .select('id, wedding_id, invite_type, code, is_active, expires_at, used_at')
    .eq('code', code)
    .maybeSingle();

  if (error) {
    throw Errors.internal('Failed to verify invitation code.');
  }

  if (!invitation || !invitation.is_active) {
    throw Errors.notFound('Invitation link is invalid or no longer active.');
  }

  if (invitation.expires_at && new Date(invitation.expires_at).getTime() <= Date.now()) {
    throw Errors.notFound('This invitation link has expired.');
  }

  const { data: wedding, error: weddingError } = await supabaseAdmin
    .from('weddings')
    .select(
      'id, wedding_name, partner_1_name, partner_2_name, wedding_date, wedding_location, description, cover_image_url, invitations_enabled, currency, timezone'
    )
    .eq('id', invitation.wedding_id)
    .maybeSingle();

  if (weddingError || !wedding) {
    throw Errors.notFound('Wedding associated with this invitation was not found.');
  }

  return { invitation, wedding };
};

export const getInvitationPreview = async ({ supabaseAdmin }, code, guestSession) => {
  const { invitation, wedding } = await findInvitationWithWedding(supabaseAdmin, code);

  let alreadyJoined = false;
  let memberStatus = null;

  if (invitation.invite_type === 'GUEST' && guestSession) {
    const { data: member } = await supabaseAdmin
      .from('wedding_members')
      .select('id, status')
      .eq('wedding_id', wedding.id)
      .eq('guest_session_id', guestSession.id)
      .eq('role', 'GUEST')
      .maybeSingle();

    if (member) {
      memberStatus = member.status;
      alreadyJoined = member.status === 'ACTIVE';
    }
  }

  return {
    inviteType: invitation.invite_type,
    invitationsEnabled: wedding.invitations_enabled,
    alreadyJoined,
    memberStatus,
    wedding: formatPublicWedding(wedding)
  };
};

export const joinWeddingAsGuest = async (
  { supabaseAdmin },
  code,
  payload,
  existingGuestSession
) => {
  const { invitation, wedding } = await findInvitationWithWedding(supabaseAdmin, code);

  if (invitation.invite_type !== 'GUEST') {
    throw Errors.forbidden('This link is a partner invitation, not a guest invitation.');
  }

  if (!wedding.invitations_enabled) {
    throw Errors.forbidden('Invitations are currently paused for this wedding.');
  }

  const name = assertNonEmptyString(payload?.name, 'name', { min: 1, max: 120 });
  const phone = normalizePhoneIN(payload?.phone);
  const email =
    payload?.email !== undefined &&
    payload?.email !== null &&
    String(payload.email).trim() !== ''
      ? assertValidEmail(payload.email, 'email')
      : null;

  let guestSession = existingGuestSession;
  let rawTokenToSet = null;

  if (!guestSession) {
    rawTokenToSet = generateSecureToken(32);
    const tokenHash = hashToken(rawTokenToSet);
    const expiresAt = new Date(
      Date.now() + env.guestSessionDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const { data: createdSession, error: sessionError } = await supabaseAdmin
      .from('guest_sessions')
      .insert({
        token_hash: tokenHash,
        display_name: name,
        phone,
        email,
        expires_at: expiresAt
      })
      .select('id, display_name, phone, email, expires_at, created_at')
      .single();

    if (sessionError || !createdSession) {
      throw Errors.internal('Failed to create guest session.');
    }

    guestSession = createdSession;
  }

  // Check if guest already belongs to this wedding
  const { data: existingMember, error: memberCheckError } = await supabaseAdmin
    .from('wedding_members')
    .select('id, status, guest_name, guest_phone, guest_email, joined_at')
    .eq('wedding_id', wedding.id)
    .eq('guest_session_id', guestSession.id)
    .eq('role', 'GUEST')
    .maybeSingle();

  if (memberCheckError) {
    throw Errors.internal('Failed to check wedding membership.');
  }

  if (existingMember) {
    if (existingMember.status === 'REMOVED') {
      throw Errors.forbidden('Your access to this wedding registry has been removed.');
    }

    const { data: updatedMember, error: updateError } = await supabaseAdmin
      .from('wedding_members')
      .update({
        guest_name: name,
        guest_phone: phone ?? existingMember.guest_phone,
        guest_email: email ?? existingMember.guest_email
      })
      .eq('id', existingMember.id)
      .select('id, wedding_id, guest_name, guest_phone, guest_email, status, joined_at')
      .single();

    if (updateError) {
      throw Errors.internal('Failed to update guest details.');
    }

    return {
      isNewJoin: false,
      rawTokenToSet,
      wedding: formatPublicWedding(wedding),
      member: {
        id: updatedMember.id,
        guestName: updatedMember.guest_name,
        guestPhone: updatedMember.guest_phone,
        guestEmail: updatedMember.guest_email,
        joinedAt: updatedMember.joined_at
      }
    };
  }

  const { data: member, error: insertError } = await supabaseAdmin
    .from('wedding_members')
    .insert({
      wedding_id: wedding.id,
      role: 'GUEST',
      guest_session_id: guestSession.id,
      guest_name: name,
      guest_phone: phone,
      guest_email: email,
      status: 'ACTIVE'
    })
    .select('id, wedding_id, guest_name, guest_phone, guest_email, status, joined_at')
    .single();

  if (insertError || !member) {
    throw Errors.internal('Failed to join wedding registry.');
  }

  // Notify couple owners (best-effort)
  const { data: owners } = await supabaseAdmin
    .from('wedding_members')
    .select('id')
    .eq('wedding_id', wedding.id)
    .eq('role', 'OWNER')
    .eq('status', 'ACTIVE');

  if (owners && owners.length > 0) {
    const notifications = owners.map((owner) => ({
      wedding_id: wedding.id,
      recipient_member_id: owner.id,
      type: 'GUEST_JOINED',
      title: 'New guest joined',
      message: `${name} joined ${wedding.wedding_name}.`,
      metadata: { guestMemberId: member.id }
    }));
    await supabaseAdmin.from('notifications').insert(notifications);
  }

  return {
    isNewJoin: true,
    rawTokenToSet,
    wedding: formatPublicWedding(wedding),
    member: {
      id: member.id,
      guestName: member.guest_name,
      guestPhone: member.guest_phone,
      guestEmail: member.guest_email,
      joinedAt: member.joined_at
    }
  };
};
