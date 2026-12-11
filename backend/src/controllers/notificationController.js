import {
  getWeddingDashboard,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../services/notificationService.js';

export const list = async (req, res, next) => {
  try {
    const result = await listNotifications(
      req.app.locals.supabase,
      req.actorMembers,
      req.query
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const markRead = async (req, res, next) => {
  try {
    const result = await markNotificationRead(
      req.app.locals.supabase,
      req.actorMembers,
      req.params.notificationId
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const markAllRead = async (req, res, next) => {
  try {
    const result = await markAllNotificationsRead(
      req.app.locals.supabase,
      req.actorMembers,
      req.body
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const weddingDashboard = async (req, res, next) => {
  try {
    const result = await getWeddingDashboard(
      req.app.locals.supabase,
      req.params.weddingId,
      req.weddingMember
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};
