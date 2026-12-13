// server-chat.js — Sohbet sistemi uçları (imza: app, db, save, auth, uid)
// Sadece sitedeki müzikler paylaşılır; dosya/fotoğraf gönderilemez.
module.exports = function registerChatRoutes(app, db, save, auth, uid) {
  db.chats = db.chats || [];
  db.chatMessages = db.chatMessages || [];

  // Güvenilir dış ses/hostlar (sadece Audius + iTunes önizlemesi)
  const HOSTS = ['audius.co', 'mzstatic.com', 'itunes.apple.com'];
  const okExt = src => { try { const u = new URL(src); return u.protocol === 'https:' && HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h)); } catch { return false; } };

  // Müzik meta verisi (kapak, sanatçı, çalma linki)
  const musOf = key => {
    const t = db.tracks.find(x => x.id === key) || db.ext[key];
    if (!t) return null;
    const owner = t.userId ? db.users.find(u => u.id === t.userId) : null;
    // Yerel yüklemeler dosya (file) alanıyla saklanır; db.ext dış kayıtlarında sadece src vardır.
    // Önceki sürüm t.ext'e bakıyordu ama db.ext kayıtlarında bu alan saklanmıyordu →
    // dış müziklerin src'si /uploads/undefined oluyordu ve müzik çalınamıyordu.
    const isExt = t.ext === true || (!!t.src && !t.file);
    return { id: key, title: t.title, artist: owner ? owner.name : (t.artist || '?'),
      cover: t.cover ? '/uploads/' + t.cover : (t.img || ''), src: isExt ? String(t.src || '') : ('/uploads/' + t.file),
      ext: isExt, ageRating: t.ageRating || 'all' };
  };
  const msgOut = (m, me) => {
    const o = { id: m.id, type: m.type, content: m.content, musicTrackId: m.musicTrackId,
      userId: m.userId, fromMe: m.userId === me.id, at: m.at };
    if (m.type === 'music') {
      o.music = musOf(m.musicTrackId);
      if (!o.music && m.musicMeta) o.music = { id: m.musicTrackId, title: m.musicMeta.title, artist: m.musicMeta.artist,
        cover: m.musicMeta.img || '', src: m.musicMeta.src, ext: true };
    }
    return o;
  };

  // POST /api/chats - Karşı tarafla 1:1 sohbeti başlat/alan
  app.post('/api/chats', auth, (req, res) => {
    const me = req.user, targetId = req.body.targetId;
    if (!targetId) return res.status(400).json({ error: 'Hedef kullanıcı gerekli' });
    if (targetId === me.id) return res.status(400).json({ error: 'Kendinle sohbet başlatamazsın' });
    const target = db.users.find(u => u.id === targetId);
    if (!target) return res.status(404).json({ error: 'Kullanıcı bulunamadı' });
    if ((me.blocked || []).includes(targetId) || (target.blocked || []).includes(me.id))
      return res.status(403).json({ error: 'Bu kullanıcıyla sohbet edemezsin.' });
    let chat = db.chats.find(c => c.userIds.length === 2 && c.userIds.includes(me.id) && c.userIds.includes(targetId));
    if (!chat) { chat = { id: uid(), userIds: [me.id, targetId], messages: [], createdAt: Date.now(), updatedAt: Date.now() }; db.chats.push(chat); save(); }
    res.json(chat);
  });

  // GET /api/chats - Sohbet listesi
  app.get('/api/chats', auth, (req, res) => {
    const me = req.user;
    const av = u => u.avatar ? '/uploads/' + u.avatar : '';
    const list = db.chats.filter(c => c.userIds.includes(me.id)).map(c => {
      const other = db.users.find(u => u.id === c.userIds.find(id => id !== me.id));
      const last = c.messages[c.messages.length - 1] || null;
      return { id: c.id, otherUser: other ? { id: other.id, name: other.name, avatar: av(other), status: other.status || 'offline' } : null,
        last: last ? msgOut(last, me) : null, updatedAt: c.updatedAt };
    }).filter(c => c.otherUser).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    res.json(list);
  });

  // GET /api/chats/:id/messages - Mesajlar
  app.get('/api/chats/:id/messages', auth, (req, res) => {
    const me = req.user, chat = db.chats.find(c => c.id === req.params.id);
    if (!chat) return res.status(404).json({ error: 'Sohbet bulunamadı' });
    if (!chat.userIds.includes(me.id)) return res.status(403).json({ error: 'Erişimin yok' });
    res.json(chat.messages.map(m => msgOut(m, me)));
  });

  // POST /api/chats/:id/messages - Mesaj gönder (metin veya müzik)
  app.post('/api/chats/:id/messages', auth, async (req, res) => {
    const me = req.user, chat = db.chats.find(c => c.id === req.params.id);
    if (!chat) return res.status(404).json({ error: 'Sohbet bulunamadı' });
    if (!chat.userIds.includes(me.id)) return res.status(403).json({ error: 'Erişimin yok' });
    const { type, content, musicTrackId, musicMeta } = req.body;
    if (!['text', 'music'].includes(type)) return res.status(400).json({ error: 'Geçersiz mesaj tipi' });
    if (type === 'text' && !String(content || '').trim()) return res.status(400).json({ error: 'Mesaj boş olamaz' });
    if (type === 'music') {
      let ok = !!musOf(musicTrackId);
      if (!ok && musicMeta && okExt(musicMeta.src) && String(musicMeta.title || '').trim()) ok = true;
      if (!ok) return res.status(404).json({ error: 'Bu müzik sitemizde bulunamadı' });
    }
    const m = { id: uid(), chatId: chat.id, userId: me.id, type,
      content: type === 'text' ? String(content).trim().slice(0, 300) : '',
      musicTrackId: type === 'music' ? musicTrackId : null,
      musicMeta: type === 'music' && musicMeta ? {
        title: String(musicMeta.title || '').slice(0, 120), artist: String(musicMeta.artist || '').slice(0, 80),
        img: String(musicMeta.img || '').slice(0, 300), src: String(musicMeta.src).slice(0, 500) } : null,
      at: Date.now() };
    chat.messages.push(m); chat.updatedAt = Date.now();
    if (db.chatMessages.push(m) > 2000) db.chatMessages.shift();
    save(); res.json(msgOut(m, me));
  });

  // GET /api/chats/music-pick - Paylaşmak için TÜM site müzikleri
  // Sıralama: şu an çalan > favoriler > kendi yükledikler > topluluk (en yeni) > keşfedilen dış müzikler
  app.get('/api/chats/music-pick', auth, (req, res) => {
    const me = req.user, out = [], seen = new Set();
    const push = (m, source) => { if (m && !seen.has(m.id)) { seen.add(m.id); out.push({ ...m, source }); } };
    // 1) Şu an çalan
    if (me.currentTrack && me.currentTrack.id) push(musOf(me.currentTrack.id), 'playing');
    // 2) Favoriler
    (me.favs || []).forEach(k => push(musOf(k), 'fav'));
    // 3) Kendi yükledikler
    db.tracks.filter(t => t.userId === me.id).forEach(t => push(musOf(t.id), 'upload'));
    // 4) Tüm topluluk müzikleri (yeni > eski, beğenilere göre karışık)
    db.tracks.slice().sort((a, b) => b.at - a.at).forEach(t => push(musOf(t.id), 'community'));
    // 5) Sitede keşfedilen dış müzikler (Audius/iTunes) — arama/kuyrukta görülenler
    Object.values(db.ext || {}).forEach(x => push(musOf(x.key), 'ext'));
    res.json(out); // üst sınır yok: sitede ne varsa paylaşılabilir
  });
};
