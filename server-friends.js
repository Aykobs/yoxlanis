// server-friends.js — Arkadaş sistemi uçları (imza: app, db, save, auth, uid)
module.exports = function registerFriendRoutes(app, db, save, auth, uid) {
  const statusOf = u => u.status === 'dnd' ? 'dnd' : (u.status === 'online' ? 'online' : 'offline');
  const av = u => u.avatar ? '/uploads/' + u.avatar : '';
  const friendsOf = me => db.users.filter(u => u.id !== me.id && (me.following || []).includes(u.id) && (u.following || []).includes(me.id));
  // Bir kullanıcı başka birinin ne dinlediğini görme iznine sahip mi?
  const canSee = (me, u) => {
    if (u.id === me.id) return true;
    const vis = u.listenVisibility || 'all';
    if (vis === 'all') return true;
    if (vis === 'only_me') return false;
    if (vis === 'followers') return (me.following || []).includes(u.id);
    return (me.following || []).includes(u.id) && (u.following || []).includes(me.id); // friends
  };
  const tickOf = n => n >= 1e6 ? 'blue' : n >= 1e5 ? 'red' : n >= 1e4 ? 'green' : null;
  const friendRow = (me, u) => {
    const fol = db.users.filter(x => (x.following || []).includes(u.id)).length;
    return {
      id: u.id, name: u.name, avatar: av(u), status: statusOf(u), lastSeen: u.lastSeen || null,
      following: !!(me.following || []).includes(u.id), followers: fol, tick: tickOf(fol),
      listeningTo: canSee(me, u) ? (u.currentTrack ? { id: u.currentTrack.id, title: u.currentTrack.title, artist: u.currentTrack.artist } : null) : null,
    };
  };

  // GET /api/friends — Ortak takipçiler (arkadaşlar), canlı durumla
  app.get('/api/friends', auth, (req, res) => {
    const me = req.user;
    res.json(friendsOf(me).map(u => friendRow(me, u)));
  });

  // POST /api/friends/status — Çevrimiçi durumu (online / dnd / offline)
  app.post('/api/friends/status', auth, (req, res) => {
    const me = req.user, s = req.body.status;
    if (!['online', 'dnd', 'offline'].includes(s)) return res.status(400).json({ error: 'Geçersiz durum' });
    me.status = s; me.doNotDisturb = s === 'dnd'; if (s !== 'offline') me.lastSeen = Date.now(); save();
    res.json({ ok: true, status: me.status });
  });

  // POST /api/friends/listen-visibility — Ne dinlediğin kimin görünebilir
  app.post('/api/friends/listen-visibility', auth, (req, res) => {
    const me = req.user, v = req.body.visibility;
    if (!['all', 'followers', 'friends', 'only_me'].includes(v)) return res.status(400).json({ error: 'Geçersiz görünürlük' });
    me.listenVisibility = v; save();
    res.json({ ok: true, visibility: v });
  });

  // POST /api/friends/current-track — Şu an çalan parçayı yayınla (arkadaşlara göster)
  app.post('/api/friends/current-track', auth, (req, res) => {
    const me = req.user, b = req.body;
    me.currentTrack = b.trackId ? { id: b.trackId, title: String(b.title || '').slice(0, 80), artist: String(b.artist || '').slice(0, 60), at: Date.now() } : null;
    save(); res.json({ ok: true });
  });
};
