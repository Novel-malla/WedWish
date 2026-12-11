import { Errors } from '../utils/errors.js';
import { buildGuestInviteUrl } from './weddingService.js';

export const getGuestSessionDetails = async ({ supabaseAdmin }, guestSession) => {
  const { data: memberships, error } = await supabaseAdmin
    .from('wedding_members')
    .select('id, wedding_id, guest_name, guest_phone, guest_email, status, joined_at')
    .eq('guest_session_id', guestSession.id)
    .eq('role', 'GUEST')
    .eq('status', 'ACTIVE');

  if (error) {
    throw Errors.internal('Failed to load guest memberships.');
  }

  const weddingIds = (memberships || []).map((m) => m.wedding_id);
  let weddingsById = new Map();

  if (weddingIds.length > 0) {
    const { data: weddings, error: weddingsError } = await supabaseAdmin
      .from('weddings')
      .select(
        'id, wedding_name, partner_1_name, partner_2_name, wedding_date, wedding_location, cover_image_url, currency, timezone'
      )
      .in('id', weddingIds);

    if (weddingsError) {
      throw Errors.internal('Failed to load joined weddings.');
    }

    weddingsById = new Map((weddings || []).map((w) => [w.id, w]));
  }

  const joinedWeddings = (memberships || [])
    .map((m) => {
      const wedding = weddingsById.get(m.wedding_id);
      if (!wedding) return null;
      return {
        memberId: m.id,
        guestName: m.guest_name,
        joinedAt: m.joined_at,
        wedding: {
          id: wedding.id,
          weddingName: wedding.wedding_name,
          partner1Name: wedding.partner_1_name,
          partner2Name: wedding.partner_2_name,
          weddingDate: wedding.wedding_date,
          weddingLocation: wedding.wedding_location,
          coverImageUrl: wedding.cover_image_url,
          currency: wedding.currency,
          timezone: wedding.timezone
        }
      };
    })
    .filter(Boolean);

  return {
    guest: {
      id: guestSession.id,
      displayName: guestSession.display_name,
      phone: guestSession.phone,
      email: guestSession.email,
      expiresAt: guestSession.expires_at
    },
    joinedWeddings
  };
};

export const revokeGuestSession = async ({ supabaseAdmin }, guestSession) => {
  const { error } = await supabaseAdmin
    .from('guest_sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', guestSession.id);

  if (error) {
    throw Errors.internal('Failed to revoke guest session.');
  }

  return { message: 'Guest session cleared.' };
};

export const getWeddingOverviewForActor = async (
  { supabaseAdmin },
  weddingId,
  actorRole,
  weddingMember
) => {
  const { data: wedding, error } = await supabaseAdmin
    .from('weddings')
    .select('*')
    .eq('id', weddingId)
    .maybeSingle();

  if (error || !wedding) {
    throw Errors.notFound('Wedding not found.');
  }

  const baseWedding = {
    id: wedding.id,
    weddingName: wedding.wedding_name,
    partner1Name: wedding.partner_1_name,
    partner2Name: wedding.partner_2_name,
    weddingDate: wedding.wedding_date,
    weddingLocation: wedding.wedding_location,
    description: wedding.description,
    coverImageUrl: wedding.cover_image_url,
    currency: wedding.currency,
    timezone: wedding.timezone,
    createdAt: wedding.created_at
  };

  if (actorRole === 'OWNER') {
    const { data: ownerRows } = await supabaseAdmin
      .from('wedding_members')
      .select('id, user_id, joined_at')
      .eq('wedding_id', weddingId)
      .eq('role', 'OWNER')
      .eq('status', 'ACTIVE');

    const ownerUserIds = (ownerRows || []).map((o) => o.user_id).filter(Boolean);
    let owners = [];
    if (ownerUserIds.length > 0) {
      const { data: users } = await supabaseAdmin
        .from('users')
        .select('id, full_name, email')
        .in('id', ownerUserIds);
      owners = (users || []).map((u) => ({
        id: u.id,
        fullName: u.full_name,
        email: u.email
      }));
    }

    return {
      role: 'OWNER',
      wedding: {
        ...baseWedding,
        invitationCode: wedding.invitation_code,
        invitationUrl: buildGuestInviteUrl(wedding.invitation_code),
        invitationsEnabled: wedding.invitations_enabled,
        reservationExpiryDays: wedding.reservation_expiry_days,
        updatedAt: wedding.updated_at
      },
      owners
    };
  }

  return {
    role: 'GUEST',
    wedding: baseWedding,
    myMembership: {
      id: weddingMember.id,
      guestName: weddingMember.guest_name,
      guestPhone: weddingMember.guest_phone,
      guestEmail: weddingMember.guest_email,
      joinedAt: weddingMember.joined_at
    }
  };
};
