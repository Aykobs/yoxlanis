// server-notifications.js — Notification system endpoints for Aykhaann Music
// Integrate into server.js by requiring this module

module.exports = function registerNotificationRoutes(app, db, save, auth) {
  // Ensure notifications array exists on users
  function ensureNotifications(user) {
    user.notifications = user.notifications || [];
    return user.notifications;
  }

  // POST /api/notifications - Create a notification (internal use)
  function createNotification(targetId, type, data) {
    const target = db.users.find(u => u.id === targetId);
    if (!target) return;
    const notifs = ensureNotifications(target);
    notifs.unshift({
      id: crypto.randomBytes(8).toString('hex'),
      type, // 'like' | 'follow' | 'comment' | 'mention'
      data, // { trackId, trackTitle, fromUserId, fromUserName, fromUserAvatar }
      read: false,
      at: Date.now()
    });
    // Keep only last 100 notifications
    if (notifs.length > 100) notifs.length = 100;
    save();
  }

  // Expose createNotification for other modules
  app.locals.createNotification = createNotification;

  // GET /api/notifications - Get user's notifications
  app.get('/api/notifications', auth, (req, res) => {
    const me = req.user;
    const notifs = ensureNotifications(me);
    res.json(notifs);
  });

  // GET /api/notifications/unread-count - Get unread count
  app.get('/api/notifications/unread-count', auth, (req, res) => {
    const me = req.user;
    const notifs = ensureNotifications(me);
    const count = notifs.filter(n => !n.read).length;
    res.json({ count });
  });

  // POST /api/notifications/:id/read - Mark notification as read
  app.post('/api/notifications/:id/read', auth, (req, res) => {
    const me = req.user;
    const notifs = ensureNotifications(me);
    const notif = notifs.find(n => n.id === req.params.id);
    if (notif) {
      notif.read = true;
      save();
    }
    res.json({ ok: true });
  });

  // POST /api/notifications/read-all - Mark all as read
  app.post('/api/notifications/read-all', auth, (req, res) => {
    const me = req.user;
    const notifs = ensureNotifications(me);
    notifs.forEach(n => n.read = true);
    save();
    res.json({ ok: true });
  });

  // Helper to notify on like
  app.locals.notifyLike = (trackId, trackTitle, fromUserId, fromUserName, fromUserAvatar, targetUserId) => {
    if (fromUserId === targetUserId) return; // Don't notify self
    createNotification(targetUserId, 'like', {
      trackId,
      trackTitle,
      fromUserId,
      fromUserName,
      fromUserAvatar
    });
  };

  // Helper to notify on follow
  app.locals.notifyFollow = (fromUserId, fromUserName, fromUserAvatar, targetUserId) => {
    if (fromUserId === targetUserId) return;
    createNotification(targetUserId, 'follow', {
      fromUserId,
      fromUserName,
      fromUserAvatar
    });
  };

  // Helper to notify on comment
  app.locals.notifyComment = (trackId, trackTitle, fromUserId, fromUserName, fromUserAvatar, targetUserId, commentText) => {
    if (fromUserId === targetUserId) return;
    createNotification(targetUserId, 'comment', {
      trackId,
      trackTitle,
      fromUserId,
      fromUserName,
      fromUserAvatar,
      commentText: commentText.substring(0, 100)
    });
  };
};

const crypto = require('crypto');