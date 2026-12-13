// server-albums.js — Album/Playlist system endpoints for Aykhaann Music
// Integrate into server.js by requiring this module

const crypto = require('crypto');
const fs = require('fs'), path = require('path');

module.exports = function registerAlbumRoutes(app, db, save, auth, uid, upDir) {
  // Ensure albums array exists
  db.albums = db.albums || [];

  // Visibility constants
  const VISIBILITY = {
    PUBLIC: 'public',        // Everyone can see
    FRIENDS: 'friends',      // Only mutual followers
    PRIVATE: 'private'       // Only owner
  };

  // POST /api/albums - Create a new album/playlist
  app.post('/api/albums', auth, (req, res) => {
    const me = req.user;
    const { title, description, visibility, trackIds } = req.body;

    if (!title || title.trim().length === 0) {
      return res.status(400).json({ error: 'Albüm adı gerekli' });
    }
    if (!Object.values(VISIBILITY).includes(visibility)) {
      return res.status(400).json({ error: 'Geçersiz görünürlük' });
    }

    const album = {
      id: uid(),
      userId: me.id,
      title: title.trim(),
      description: description?.trim() || '',
      visibility,
      trackIds: trackIds || [],
      cover: null,
      likes: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    db.albums.push(album);
    save();
    res.status(201).json(album);
  });

  // GET /api/albums - List albums (with visibility filtering)
  app.get('/api/albums', auth, (req, res) => {
    const me = req.user;
    const { userId } = req.query;

    let albums = db.albums;

    if (userId) {
      // Viewing specific user's albums
      const target = db.users.find(u => u.id === userId);
      if (!target) return res.status(404).json({ error: 'Kullanıcı bulunamadı' });

      const isOwner = me.id === userId;
      const isFriend = target.following?.includes(me.id) && me.following?.includes(target.id);

      albums = albums.filter(a => {
        if (a.userId !== userId) return false;
        if (a.visibility === VISIBILITY.PUBLIC) return true;
        if (a.visibility === VISIBILITY.FRIENDS) return isOwner || isFriend;
        return isOwner; // PRIVATE
      });
    } else {
      // Home feed: public albums + own albums + friends' friends-only albums
      const following = me.following || [];
      const friends = db.users.filter(u =>
        u.id !== me.id && following.includes(u.id) && (u.following || []).includes(me.id)
      ).map(u => u.id);

      albums = albums.filter(a => {
        if (a.visibility === VISIBILITY.PUBLIC) return true;
        if (a.userId === me.id) return true;
        if (a.visibility === VISIBILITY.FRIENDS && friends.includes(a.userId)) return true;
        return false;
      });
    }

    // Enrich with user info and track count
    const enriched = albums.map(a => {
      const owner = db.users.find(u => u.id === a.userId);
      return {
        ...a,
        cover: a.cover ? '/uploads/' + a.cover : (a.coverUrl || ''),
        owner: owner ? { id: owner.id, name: owner.name, avatar: owner.avatar ? '/uploads/' + owner.avatar : '' } : null,
        trackCount: a.trackIds?.length || 0,
        likeCount: a.likes?.length || 0,
        isLiked: a.likes?.includes(me.id) || false
      };
    });

    res.json(enriched.sort((a, b) => b.createdAt - a.createdAt));
  });

  // GET /api/albums/:id - Get single album with tracks
  app.get('/api/albums/:id', auth, (req, res) => {
    const me = req.user;
    const album = db.albums.find(a => a.id === req.params.id);
    if (!album) return res.status(404).json({ error: 'Albüm bulunamadı' });

    // Check visibility
    const owner = db.users.find(u => u.id === album.userId);
    const isOwner = me.id === album.userId;
    const isFriend = owner && owner.following?.includes(me.id) && me.following?.includes(owner.id);

    let canView = false;
    if (album.visibility === VISIBILITY.PUBLIC) canView = true;
    else if (album.visibility === VISIBILITY.FRIENDS) canView = isOwner || isFriend;
    else canView = isOwner;

    if (!canView) return res.status(403).json({ error: 'Bu albümü göremezsiniz' });

    // Get full track details
    const tracks = album.trackIds.map(tid => {
      const track = db.tracks.find(t => t.id === tid) || db.ext[tid];
      if (!track) return null;
      const owner = db.users.find(u => u.id === track.userId);
      const isLocal = db.tracks.some(t => t.id === tid);
      return {
        id: track.id || track.key,
        title: track.title,
        artist: owner ? owner.name : (track.artist || 'Bilinmiyor'),
        genre: track.genre || '',
        cover: track.cover ? '/uploads/' + track.cover : (track.img || ''),
        // Yerel müzikler /uploads/ altında; dış müzikler kendi https src'sini kullanır
        src: isLocal ? ('/uploads/' + track.file) : (track.src || ''),
        ext: !isLocal,
        ageRating: track.ageRating || 'all',
        duration: track.duration
      };
    }).filter(Boolean);

    res.json({
      ...album,
      cover: album.cover ? '/uploads/' + album.cover : (album.coverUrl || ''),
      owner: owner ? { id: owner.id, name: owner.name, avatar: owner.avatar ? '/uploads/' + owner.avatar : '' } : null,
      tracks,
      likeCount: album.likes?.length || 0,
      isLiked: album.likes?.includes(me.id) || false
    });
  });

  // PUT /api/albums/:id - Update album (title, description, visibility, tracks)
  app.put('/api/albums/:id', auth, (req, res) => {
    const me = req.user;
    const album = db.albums.find(a => a.id === req.params.id);
    if (!album) return res.status(404).json({ error: 'Albüm bulunamadı' });
    if (album.userId !== me.id) return res.status(403).json({ error: 'Bu albümü düzenleyemezsiniz' });

    const { title, description, visibility, trackIds, cover } = req.body;

    if (title !== undefined) album.title = title.trim();
    if (description !== undefined) album.description = description.trim();
    if (visibility !== undefined) {
      if (!Object.values(VISIBILITY).includes(visibility)) {
        return res.status(400).json({ error: 'Geçersiz görünürlük' });
      }
      album.visibility = visibility;
    }
    if (trackIds !== undefined) album.trackIds = trackIds;
    if (cover !== undefined) album.cover = cover;
    album.updatedAt = Date.now();

    save();
    res.json(album);
  });

  // DELETE /api/albums/:id - Delete album
  app.delete('/api/albums/:id', auth, (req, res) => {
    const me = req.user;
    const idx = db.albums.findIndex(a => a.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Albüm bulunamadı' });
    if (db.albums[idx].userId !== me.id) return res.status(403).json({ error: 'Bu albümü silemezsiniz' });

    db.albums.splice(idx, 1);
    save();
    res.json({ ok: true });
  });

  // POST /api/albums/:id/like - Like/unlike album
  app.post('/api/albums/:id/like', auth, (req, res) => {
    const me = req.user;
    const album = db.albums.find(a => a.id === req.params.id);
    if (!album) return res.status(404).json({ error: 'Albüm bulunamadı' });

    album.likes = album.likes || [];
    const idx = album.likes.indexOf(me.id);
    if (idx === -1) {
      album.likes.push(me.id);
    } else {
      album.likes.splice(idx, 1);
    }
    save();
    res.json({ liked: idx === -1, likeCount: album.likes.length });
  });

  // POST /api/albums/:id/tracks - Add track to album
  app.post('/api/albums/:id/tracks', auth, (req, res) => {
    const me = req.user;
    const album = db.albums.find(a => a.id === req.params.id);
    if (!album) return res.status(404).json({ error: 'Albüm bulunamadı' });
    if (album.userId !== me.id) return res.status(403).json({ error: 'Bu albümde değişiklik yapamazsınız' });

    const { trackId } = req.body;
    if (!trackId) return res.status(400).json({ error: 'Şarkı ID gerekli' });

    const track = db.tracks.find(t => t.id === trackId) || db.ext[trackId];
    if (!track) return res.status(404).json({ error: 'Şarkı bulunamadı' });

    album.trackIds = album.trackIds || [];
    if (!album.trackIds.includes(trackId)) {
      album.trackIds.push(trackId);
      album.updatedAt = Date.now();
      save();
    }
    res.json({ ok: true, trackCount: album.trackIds.length });
  });

  // POST /api/albums/:id/tracks/bulk - Spotify tarzı: aynı anda ÇOKLU şarkı ekle (sitedeki müziklerin hepsini birden)
  app.post('/api/albums/:id/tracks/bulk', auth, (req, res) => {
    const me = req.user;
    const album = db.albums.find(a => a.id === req.params.id);
    if (!album) return res.status(404).json({ error: 'Albüm bulunamadı' });
    if (album.userId !== me.id) return res.status(403).json({ error: 'Bu albümde değişiklik yapamazsınız' });
    const ids = Array.isArray(req.body.trackIds) ? req.body.trackIds : [];
    album.trackIds = album.trackIds || [];
    let added = 0;
    ids.slice(0, 300).forEach(id => {
      const t = db.tracks.find(x => x.id === id) || db.ext[id];
      if (t && !album.trackIds.includes(id)) { album.trackIds.push(id); added++; }
    });
    if (added) { album.updatedAt = Date.now(); save(); }
    res.json({ ok: true, added, trackCount: album.trackIds.length });
  });

  // DELETE /api/albums/:id/tracks/:trackId - Remove track from album
  app.delete('/api/albums/:id/tracks/:trackId', auth, (req, res) => {
    const me = req.user;
    const album = db.albums.find(a => a.id === req.params.id);
    if (!album) return res.status(404).json({ error: 'Albüm bulunamadı' });
    if (album.userId !== me.id) return res.status(403).json({ error: 'Bu albümde değişiklik yapamazsınız' });

    album.trackIds = album.trackIds.filter(tid => tid !== req.params.trackId);
    album.updatedAt = Date.now();
    save();
    res.json({ ok: true, trackCount: album.trackIds.length });
  });

  // POST /api/albums/:id/cover?ext=png - Albüm kapağı yükle (ham gövde = resim dosyası)
  app.post('/api/albums/:id/cover', auth, async (req, res) => {
    const me = req.user, album = db.albums.find(a => a.id === req.params.id);
    if (!album) return res.status(404).json({ error: 'Albüm bulunamadı' });
    if (album.userId !== me.id) return res.status(403).json({ error: 'Bu albümün kapağını değiştiremezsin' });
    const ext = (req.query.ext || '').toLowerCase();
    if (!['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return res.status(400).json({ error: 'Kapak resimi seç (jpg, png, webp).' });
    // Gövde router tarafından okunur; resim dosyası req.rawBody içinde hazır bekler
    const buf = req.rawBody;
    if (!buf || !buf.length) return res.status(400).json({ error: 'Kapak resimi alınamadı, tekrar dene.' });
    const name = uid() + '.' + ext;
    fs.writeFileSync(path.join(upDir, name), buf);
    if (album.cover) { try { fs.unlinkSync(path.join(upDir, album.cover)); } catch {} }
    album.cover = name;
    delete album.coverUrl;
    album.updatedAt = Date.now();
    save();
    res.json({ ok: true, cover: '/uploads/' + name });
  });

  // POST /api/albums/:id/age - Albüm yaş grubunu ayarla (all / 13 / 18)
  app.post('/api/albums/:id/age', auth, (req, res) => {
    const me = req.user, album = db.albums.find(a => a.id === req.params.id);
    if (!album) return res.status(404).json({ error: 'Albüm bulunamadı' });
    if (album.userId !== me.id) return res.status(403).json({ error: 'Bu albümü düzenleyemezsin' });
    const v = req.body.age;
    if (!['all', '13', '18'].includes(v)) return res.status(400).json({ error: 'Geçersiz yaş grubu' });
    album.ageRating = v;
    album.updatedAt = Date.now();
    save();
    res.json({ ok: true, ageRating: v });
  });
};