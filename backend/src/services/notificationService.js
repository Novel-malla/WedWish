import { Errors } from '../utils/errors.js';
import { isValidUuid } from '../utils/validators.js';
import { expireStaleReservations } from './reservationService.js';

const serializeNotification = (n) => ({
  id: n.id,
  weddingId: n.wedding_id,
  type: n.type,
  title: n.title,
  message: n.message,
  metadata: n.metadata || {},
  isRead: Boolean(n.is_read),
  readAt: n.read_at || null,
  createdAt: n.created_at
});

export const listNotifications = async (
  { supabaseAdmin },
  actorMembers,
  query = {}
) => {
  if (!actorMembers || actorMembers.length === 0) {
    return { notifications: [], unreadCount: 0 };
  }

  let targetMembers = actorMembers;
  if (typeof query.weddingId === 'string' && query.weddingId.trim() !== '') {
    const weddingId = query.weddingId.trim();
    if (!isValidUuid(weddingId)) {
      throw Errors.validation('Invalid weddingId query parameter.');
    }
    targetMembers = actorMembers.filter((m) => m.wedding_id === weddingId);
    if (targetMembers.length === 0) {
      throw Errors.forbidden('You do not belong to this wedding.');
    }
  }

  // Refresh expiry & approaching-expiry warnings for target weddings
  const uniqueWeddingIds = [...new Set(targetMembers.map((m) => m.wedding_id))];
  for (const wId of uniqueWeddingIds) {
    await expireStaleReservations(supabaseAdmin, wId);
  }

  const memberIds = targetMembers.map((m) => m.id);
  const { data: rows, error } = await supabaseAdmin
    .from('notifications')
    .select('*')
    .in('recipient_member_id', memberIds);

  if (error) {
    throw Errors.internal('Failed to load notifications.');
  }

  const sorted = [...(rows || [])].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const unreadCount = sorted.filter((n) => !n.is_read).length;
  const filtered =
    query.unreadOnly === 'true' ? sorted.filter((n) => !n.is_read) : sorted;

  return {
    notifications: filtered.map(serializeNotification),
    unreadCount
  };
};

export const markNotificationRead = async (
  { supabaseAdmin },
  actorMembers,
  notificationId
) => {
  if (!isValidUuid(notificationId)) {
    throw Errors.validation('Invalid notificationId parameter.');
  }

  const { data: notif, error } = await supabaseAdmin
    .from('notifications')
    .select('*')
    .eq('id', notificationId)
    .maybeSingle();

  if (error) {
    throw Errors.internal('Failed to load notification.');
  }
  if (!notif) {
    throw Errors.notFound('Notification not found.');
  }

  const isOwnedByActor = (actorMembers || []).some(
    (m) => m.id === notif.recipient_member_id
  );
  if (!isOwnedByActor) {
    throw Errors.forbidden('You cannot modify another user notification.');
  }

  if (notif.is_read) {
    return { notification: serializeNotification(notif) };
  }

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .select('*')
    .single();

  if (updateError || !updated) {
    throw Errors.internal('Failed to mark notification as read.');
  }

  return { notification: serializeNotification(updated) };
};

export const markAllNotificationsRead = async (
  { supabaseAdmin },
  actorMembers,
  payload = {}
) => {
  if (!actorMembers || actorMembers.length === 0) {
    return { updatedCount: 0 };
  }

  let targetMembers = actorMembers;
  if (payload?.weddingId) {
    if (!isValidUuid(payload.weddingId)) {
      throw Errors.validation('Invalid weddingId.');
    }
    targetMembers = actorMembers.filter((m) => m.wedding_id === payload.weddingId);
    if (targetMembers.length === 0) {
      throw Errors.forbidden('You do not belong to this wedding.');
    }
  }

  const memberIds = targetMembers.map((m) => m.id);
  const { data: unread, error } = await supabaseAdmin
    .from('notifications')
    .select('id')
    .in('recipient_member_id', memberIds)
    .eq('is_read', false);

  if (error) {
    throw Errors.internal('Failed to inspect unread notifications.');
  }

  const unreadIds = (unread || []).map((n) => n.id);
  if (unreadIds.length === 0) {
    return { updatedCount: 0 };
  }

  const { error: updateError } = await supabaseAdmin
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .in('id', unreadIds);

  if (updateError) {
    throw Errors.internal('Failed to mark notifications as read.');
  }

  return { updatedCount: unreadIds.length };
};

export const getWeddingDashboard = async (
  { supabaseAdmin },
  weddingId,
  ownerMember
) => {
  await expireStaleReservations(supabaseAdmin, weddingId);

  const [giftsRes, suggestionsRes, guestsRes, notificationsRes] = await Promise.all([
    supabaseAdmin.from('gifts').select('id, status').eq('wedding_id', weddingId),
    supabaseAdmin
      .from('gift_suggestions')
      .select('id, approval_status')
      .eq('wedding_id', weddingId),
    supabaseAdmin
      .from('wedding_members')
      .select('id')
      .eq('wedding_id', weddingId)
      .eq('role', 'GUEST')
      .eq('status', 'ACTIVE'),
    supabaseAdmin
      .from('notifications')
      .select('*')
      .eq('recipient_member_id', ownerMember.id)
      .eq('wedding_id', weddingId)
  ]);

  if (giftsRes.error || suggestionsRes.error || guestsRes.error || notificationsRes.error) {
    throw Errors.internal('Failed to compute wedding dashboard statistics.');
  }

  const gifts = giftsRes.data || [];
  const suggestions = suggestionsRes.data || [];
  const guests = guestsRes.data || [];
  const notifications = [...(notificationsRes.data || [])].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const stats = {
    totalGifts: gifts.length,
    availableGifts: gifts.filter((g) => g.status === 'AVAILABLE').length,
    reservedGifts: gifts.filter((g) => g.status === 'RESERVED').length,
    purchasedGifts: gifts.filter((g) => g.status === 'PURCHASED').length,
    receivedGifts: gifts.filter((g) => g.status === 'RECEIVED').length,
    pendingSuggestions: suggestions.filter((s) => s.approval_status === 'PENDING').length,
    totalGuests: guests.length,
    unreadNotifications: notifications.filter((n) => !n.is_read).length
  };

  return {
    stats,
    recentActivities: notifications.slice(0, 15).map(serializeNotification)
  };
};
