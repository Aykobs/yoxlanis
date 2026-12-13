const $ = s => document.querySelector(s);
const API = 'https://api.audius.co/v1', APP = 'aykhaannmusic';
let token = localStorage.getItem('am_token') || sessionStorage.getItem('am_token'), me = null;
let cur = null, Q = [], qi = -1, shuf = false, rep = false, fetching = false, qSeen = false, follows = new Set();
const played = new Set(), au = $('#audio');
hydrateIcons();

/* ---------- Yardımcılar ---------- */
const mk = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const lead = s => String(s).replace(/^[^\p{L}\p{N}]+/u, '');
const plain = k => lead(tx(k));
const icBtn = (name, text, cls, on) => { const b = mk('button', null, cls); b.innerHTML = ic(name) + (text ? `<span>${text}</span>` : ''); if (on) b.onclick = on; return b; };
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); };
function askConfirm(msg, okLabel) {
  return new Promise(resolve => {
    let settled = false;
    const d = document.createElement('dialog');
    d.style.cssText = 'max-width:90vw;padding:0;border:none';
    const box = mk('div'); box.style.cssText = 'padding:20px;background:var(--bg);border-radius:18px;box-shadow:var(--out);border:1px solid #8883;width:min(340px,90vw)';
    const h = mk('h1', msg, null); h.style.cssText = 'font-size:1.15rem;margin:0;font-weight:600';
    const acts = mk('div'); acts.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;margin-top:18px';
    const no = mk('button', tx('cancel'), 'btn');
    const yes = mk('button', okLabel || tx('btnDelete'), 'btn'); yes.style.color = 'var(--red)'; yes.style.borderColor = 'var(--red)';
    acts.append(no, yes); box.append(h, acts); d.append(box); document.body.append(d);
    const fin = v => { if (settled) return; settled = true; d.close(); setTimeout(() => d.remove(), 200); resolve(v); };
    no.onclick = () => fin(false); yes.onclick = () => fin(true);
    d.addEventListener('click', e => { if (e.target === d) fin(false); });
    d.showModal();
  });
}
function needLogin(msg) {
  $('#nlMsg').textContent = msg || tx('guestNeedLogin'); $('#loginNote').classList.add('on');
  clearTimeout(needLogin.t); needLogin.t = setTimeout(() => $('#loginNote').classList.remove('on'), 5000);
}
$('#nlGo').onclick = () => { sessionStorage.removeItem('am_guest'); location.hash = ''; location.reload(); };
$('#nlX').onclick = () => $('#loginNote').classList.remove('on');
const ph = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="hsl(${h},70%,45%)"/><stop offset="1" stop-color="hsl(${(h + 60) % 360},70%,25%)"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)"/><text x="5" y="6.8" font-size="5" text-anchor="middle" fill="#fff9">♪</text></svg>`); };
const fmt = s => isFinite(s) ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '0:00';
const hueOf = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const rel = at => { const s = Math.round((at - Date.now()) / 1000), a = Math.abs(s); let v = s, u = 'second';
  if (a >= 86400) { v = Math.round(s / 86400); u = 'day'; } else if (a >= 3600) { v = Math.round(s / 3600); u = 'hour'; } else if (a >= 60) { v = Math.round(s / 60); u = 'minute'; }
  try { return new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' }).format(v, u); } catch { return new Date(at).toLocaleDateString(); } };

let LOCAL = false;
async function srv(path, o = {}) {
  if (LOCAL) return localApi(path, o);
  const h = {}; if (token) h.Authorization = 'Bearer ' + token;
  let body = o.body; if (o.json) { h['Content-Type'] = 'application/json'; body = JSON.stringify(o.json); }
  let r; try { r = await fetch(path, { method: o.method || 'GET', headers: h, body }); } catch { throw new Error(tx('serverError')); }
  if (!(r.headers.get('content-type') || '').includes('json')) {
    if (path.startsWith('/api/')) { LOCAL = true; showDemo(); return localApi(path, o); }
    throw new Error(tx('serverWarn'));
  }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(REV[d.error] ? tx(REV[d.error]) : (d.error || 'Error')); return d;
}

/* ---------- Gece / Gündüz modu ---------- */
const paintTheme = () => { const t = document.documentElement.dataset.theme || 'light', m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = t === 'dark' ? '#26272d' : '#e6e7ee'; document.querySelectorAll('.themeBtn').forEach(b => b.innerHTML = ic(t === 'dark' ? 'sun' : 'moon')); };
const toggleTheme = () => { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('am_theme', d.dataset.theme); paintTheme(); };
document.querySelectorAll('.themeBtn').forEach(b => b.onclick = toggleTheme);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => { if (!localStorage.getItem('am_theme')) { document.documentElement.dataset.theme = e.matches ? 'dark' : 'light'; paintTheme(); } });
paintTheme();

/* ---------- Dil sistemi ---------- */
const REV = {}, REV2 = {}, ORIG = new WeakMap();
Object.entries(T.tr).forEach(([k, v]) => { if (typeof v !== 'string') return; if (!(v in REV)) REV[v] = k; const l = lead(v); if (l && l !== v && !(l in REV2)) REV2[l] = k; });
const trText = o => { let k = REV[o]; if (k) return tx(k); k = REV2[o]; return k ? lead(tx(k)) : null; };
function translateDom(root = document.body) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) {
    const raw = n.nodeValue, core = raw.trim(); if (!core) continue;
    const o = ORIG.get(n) || core, r = trText(o); if (r == null) continue; ORIG.set(n, o); n.nodeValue = raw.replace(core, r);
  }
  root.querySelectorAll('[placeholder],[title]').forEach(e => ['placeholder', 'title'].forEach(a => {
    if (!e.hasAttribute(a)) return; const dk = 'o' + a, o = e.dataset[dk] || e.getAttribute(a), r = trText(o); if (r == null) return; e.dataset[dk] = o; e.setAttribute(a, r); }));
}
function applyLang() {
  document.documentElement.lang = lang; document.documentElement.dir = ['ur', 'ar'].includes(lang) ? 'rtl' : 'ltr';
  translateDom(); if (typeof rebuildChips === 'function') rebuildChips(); if (typeof paintPlayer === 'function') paintPlayer();
  if (me && typeof route === 'function') route();
}
function openLangDlg() {
  const grid = $('#langGrid'); grid.textContent = '';
  Object.entries(LANGS).forEach(([code, info]) => { const b = mk('button', null, 'langBtn' + (code === lang ? ' on' : '')); b.dataset.c = code;
    b.innerHTML = '<span class="fl">' + info.flag + '</span>' + info.name; b.onclick = () => { setLang(code); $('#langDlg').close(); }; grid.append(b); });
  $('#langDlg').showModal();
}
$('#langClose').onclick = () => $('#langDlg').close();

/* ---------- Giriş / Kayıt / Konuk ---------- */
document.querySelectorAll('[data-go]').forEach(a => a.onclick = e => {
  e.preventDefault(); $('#lErr').textContent = $('#sErr').textContent = '';
  $('#flipper').classList.toggle('flip', a.dataset.go === 'signup');
});
$('#guestGo').onclick = e => { e.preventDefault(); sessionStorage.setItem('am_guest', '1'); me = { guest: true, name: lang === 'tr' ? 'Konuk' : (lang === 'az' ? 'Qonaq' : 'Guest') }; start(); };
$('#forgot').onclick = e => { e.preventDefault(); $('#fpErr').textContent = ''; $('#fpDlg').showModal(); };
let pending = false;
function showRc(code) { $('#rcCode').textContent = code; pending = true; $('#rcDlg').showModal(); }
function authDone(d, remember) { token = d.token; me = d.user; sessionStorage.removeItem('am_guest'); (remember ? localStorage : sessionStorage).setItem('am_token', token); d.recovery ? showRc(d.recovery) : start(); }
$('#rcDlg').addEventListener('close', () => { if (pending) { pending = false; start(); } });
$('#rcOk').onclick = () => $('#rcDlg').close();
$('#rcCopy').onclick = () => navigator.clipboard.writeText($('#rcCode').textContent).then(() => toast(tx('codeCopied')), () => {});
$('#fpCancel').onclick = () => $('#fpDlg').close();
$('#fpForm').addEventListener('submit', async e => { e.preventDefault();
  try { const d = await srv('/api/reset', { method: 'POST', json: { id: $('#fpId').value, code: $('#fpCode').value, pass: $('#fpPass').value } }); $('#fpDlg').close(); e.target.reset(); authDone(d, true); }
  catch (x) { $('#fpErr').textContent = x.message; } });
$('#signupForm').onsubmit = async e => { e.preventDefault();
  try {
    // Doğum tarihi + cinsiyet kayıtta istenir (18+ kilidi ve profil için)
    const dobEl = $('#sDob'), gEl = $('#sGender');
    authDone(await srv('/api/signup', { method: 'POST', json: { name: $('#sName').value, mail: $('#sMail').value, pass: $('#sPass').value,
      dob: dobEl ? dobEl.value : '', gender: gEl ? gEl.value : '' } }), true);
  }
  catch (x) { $('#sErr').textContent = x.message; } };
$('#loginForm').onsubmit = async e => { e.preventDefault();
  try { authDone(await srv('/api/login', { method: 'POST', json: { id: $('#lUser').value, pass: $('#lPass').value } }), $('#remember').checked); }
  catch (x) { $('#lErr').textContent = x.message; } };
function doLogout() { localStorage.removeItem('am_token'); sessionStorage.removeItem('am_token'); sessionStorage.removeItem('am_guest'); location.hash = ''; location.reload(); }
function start() {
  $('#gate').classList.add('hidden'); $('#app').classList.remove('hidden'); $('#who').textContent = me.name;
  if (!me.guest) {
    refreshFollowing(); refreshFriends(); loadNotifs(); startPresence(); startNotifPoll();
    loadMeMeta();
  }
  adStartClock();
  route();
}

/* ---------- Hesap ayarları, hesabı silme, bildirme ---------- */
$('#acCancel').onclick = () => $('#acDlg').close();
$('#acForm').addEventListener('submit', async e => { e.preventDefault();
  if (!$('#acNew').value) { $('#acErr').textContent = tx('typeNewPass'); return; }
  try { await srv('/api/password', { method: 'POST', json: { old: $('#acOld').value, pass: $('#acNew').value } }); $('#acDlg').close(); e.target.reset(); toast(tx('passChanged')); }
  catch (x) { $('#acErr').textContent = x.message; } });
$('#acRc').onclick = async e => { e.preventDefault();
  try { const d = await srv('/api/recovery', { method: 'POST', json: { pass: $('#acOld').value } }); $('#acDlg').close(); $('#acForm').reset(); showRc(d.recovery); }
  catch (x) { $('#acErr').textContent = x.message; } };
$('#acDel').onclick = e => { e.preventDefault(); $('#acDlg').close(); $('#daErr').textContent = ''; $('#daPass').value = ''; $('#daDlg').showModal(); };
$('#daCancel').onclick = () => $('#daDlg').close();
$('#daForm').addEventListener('submit', async e => { e.preventDefault();
  try { await srv('/api/account', { method: 'DELETE', json: { pass: $('#daPass').value } }); $('#daDlg').close(); toast(tx('accountDeleted')); setTimeout(doLogout, 900); }
  catch (x) { $('#daErr').textContent = x.message; } });
function openReport(key) { $('#rpDlg').dataset.key = key || ''; $('#rpText').value = ''; $('#rpErr').textContent = ''; $('#rpDlg').showModal(); }
$('#rpCancel').onclick = () => $('#rpDlg').close();
$('#rpForm').addEventListener('submit', async e => { e.preventDefault();
  try { await srv('/api/feedback', { method: 'POST', json: { text: $('#rpText').value, type: 'Rapor' } }); $('#rpDlg').close(); toast(tx('reportSent')); }
  catch (x) { $('#rpErr').textContent = x.message; } });
function reportTrack(t) { if (me.guest) return needLogin(); openReport(t.id); }

/* ---------- "Daha fazla" menüsü ---------- */
function openMore() {
  const m = $('#moreMenu'); m.textContent = '';
  const I = (icon, key, on, cls) => m.append(icBtn(icon, tx(key), 'mi' + (cls ? ' ' + cls : ''), () => { m.classList.remove('on'); on(); }));
  if (!me.guest) {
    I('user-gear', 'menuSettings', () => location.hash = '#/settings');
    I('ban', 'settingsBlocked', () => { location.hash = '#/settings'; setTimeout(() => openSettingsTab('blocked'), 60); });
    I('r-bell', 'settingsNotifications', () => openNotifPanel());
  }
  I('globe', 'language', openLangDlg);
  I(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon', 'menuAppearance', toggleTheme);
  if (!me.guest) { I('bookmark', 'menuSaved', () => location.hash = '#/fav'); I('table-cells', 'library', () => location.hash = '#/lib'); I('circle-exclamation', 'menuReport', () => openReport('')); I('arrow-right-arrow-left', 'menuSwitch', doLogout); }
  I('right-from-bracket', me.guest ? 'loginLink' : 'menuLogout', doLogout, 'sep'); m.classList.add('on'); m.style.top = ($('#moreBtn').getBoundingClientRect().bottom + 8) + 'px';
}
$('#moreBtn').onclick = e => { e.stopPropagation(); const m = $('#moreMenu'); m.classList.contains('on') ? m.classList.remove('on') : openMore(); };
document.addEventListener('click', e => { if (!e.target.closest('#moreMenu')) $('#moreMenu').classList.remove('on'); });

/* ---------- Yönlendirme ---------- */
window.addEventListener('hashchange', () => me && route());
$('.logo').onclick = () => { $('#q').value = ''; !location.hash || location.hash === '#/' ? route() : location.hash = '#/'; };
$('#cab').onclick = () => me.guest ? needLogin(tx('guestCabinet')) : location.hash = '#/u/' + me.id;
function route() {
  const h = location.hash, m = /^#\/(u|t|album)\/(\w+)/.exec(h), fl = /^#\/flist\/(\w+)\/(followers|following)/.exec(h);
  const fv = h === '#/fav', sv = h === '#/settings', lv = h === '#/lib';
  if (fv && me.guest) { needLogin(tx('guestFavPage')); location.hash = '#/'; return; }
  if ((sv || lv) && me.guest) { needLogin(tx('guestNeedLogin')); location.hash = '#/'; return; }
  const kind = m ? m[1] : '', pageOn = kind === 'u' || kind === 't';
  $('#home').classList.toggle('hidden', !!m || !!fl || fv || sv || lv);
  $('#profile').classList.toggle('hidden', !pageOn);
  $('#albumView').classList.toggle('hidden', kind !== 'album');
  $('#flist').classList.toggle('hidden', !fl);
  $('#favs').classList.toggle('hidden', !fv);
  $('#settingsPage').classList.toggle('hidden', !sv);
  $('#library').classList.toggle('hidden', !lv);
  $('#rFav').classList.toggle('on', fv);
  closeNP();

  // Sohbet paneli: arkadaş profiline girilince otomatik aç, çıkınca kapat
  if (kind === 'u' && !me.guest && m[2] !== me.id && !LOCAL) {
    const f = friends.find(x => String(x.id) === String(m[2]));
    if (f) openChat(f); else closeChat();
  } else {
    closeChat();
  }

  if (fv) return favs();
  if (sv) return settingsPage();
  if (lv) return libraryPage();
  if (fl) return flistPage(fl[1], fl[2]);
  if (kind === 'album') return albumView(m[2]);
  if (!m) return load($('#q').value.trim());
  if (kind === 'u') return profile(m[2]);
  srv('/api/track/' + m[2]).then(t => profile(t.userId, t.id)).catch(() => { toast(tx('noTracks2')); location.hash = '#/'; });
}
async function flistPage(uid, mode) {
  const box = $('#flist'); box.textContent = tx('loading');
  const list = await srv('/api/user/' + uid + '/' + mode).catch(() => []);
  box.textContent = '';
  const head = mk('div', null, 'libHead');
  head.append(mk('h2', mode === 'followers' ? tx('tabFollowers') : tx('statFollowing'), 'sec'));
  head.append(icBtn('xmark', '', 'lBtn', () => location.hash = '#/u/' + uid));
  box.append(head);
  const uList = mk('div', null, 'uList');
  list.forEach(u => uList.append(userRow(u, u.musicCount > 0)));
  box.append(uList);
}

/* ---------- Sol menü: takip ettiklerim + kaydedilenler ---------- */
const FL = $('#followWrap');
const closeFS = () => { const m = document.querySelector('.modalFS.on'); if (m && m._close) m._close(); };
$('#rFollow').onclick = e => { e.stopPropagation(); if (me.guest) return needLogin(tx('guestFollow')); if (matchMedia('(max-width:640px)').matches) { openFollowModal(); return; } FL.classList.toggle('open'); };
document.addEventListener('click', () => FL.classList.remove('open'));
$('#rFav').onclick = () => me.guest ? needLogin(tx('guestFavPage')) : location.hash = '#/fav';
async function refreshFollowing() {
  try {
    const l = await srv('/api/following'), box = $('#followList'); follows = new Set(l.map(u => u.id)); $('#fCount').textContent = l.length; box.textContent = '';
    if (!l.length) { box.append(mk('p', tx('noFollow'), 'frEmpty')); paintPlayer(); return; }
    const rank = u => u.status === 'online' ? 0 : u.status === 'dnd' ? 1 : 2;
    l.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    l.forEach(u => {
      const a = mk('a', null, 'rfr');
      const av = mk('span', null, 'fav st-' + u.status);
      av.style.background = u.avatar ? `url("${u.avatar}") center/cover` : `linear-gradient(135deg,hsl(${hueOf(u.name)},75%,55%),hsl(${(hueOf(u.name)+60)%360},75%,40%))`;
      const tx2 = mk('span', null, 'frTx');
      const nm = mk('span', u.name);
      if (u.tick) nm.append(tickEl(u.tick));
      tx2.append(nm, mk('small', statusLabel(u), u.listeningTo ? 'listen' : ''));
      a.append(av, tx2);
      a.onclick = () => { closeFS(); FL.classList.remove('open'); location.hash = '#/u/' + u.id; };
      box.append(a);
    });
    paintPlayer();
  } catch {}
}

/* ---------- Beğeni / Favori / Takip / Story / Paylaşım ---------- */
const metaOf = t => t.ext ? { json: { meta: { title: t.title, artist: t.artist, img: t.img, src: t.src, tag: t.tag } } } : {};
async function act(kind, t) {
  if (me.guest) return needLogin(kind === 'like' ? tx('guestLike') : tx('guestFav'));
  try {
    const d = await srv(`/api/${kind}/` + t.id, { method: 'POST', ...metaOf(t) });
    if (kind === 'like') { t.liked = d.liked; t.likes = d.likes; } else { t.fav = d.fav; toast(d.fav ? tx('favAdded') : tx('favRemoved')); }
    t.repaint && t.repaint();
    if (cur && cur !== t && cur.id === t.id) Object.assign(cur, { liked: t.liked, likes: t.likes, fav: t.fav });
    paintPlayer(); return true;
  } catch (x) { toast(x.message); }
}
async function toggleFollow(uid, name) {
  if (me.guest) return needLogin(tx('guestFollow'));
  try { const r = await srv('/api/follow/' + uid, { method: 'POST' }); r.following ? follows.add(uid) : follows.delete(uid);
    refreshFollowing(); toast(r.following ? name + tx('followAdded') : tx('followRemoved')); return r; } catch (x) { toast(x.message); }
}
async function share(h, text) {
  const url = location.origin + location.pathname + h;
  if (navigator.share) { try { await navigator.share({ title: 'AykhaannMusic', text, url }); return; } catch {} }
  try { await navigator.clipboard.writeText(url); toast(tx('linkCopied')); } catch { prompt('URL:', url); }
}
async function addStory(t) {
  if (me.guest) return needLogin(tx('storyNeedLogin')); if (!t.id) return;
  try { await srv('/api/story/' + t.id, { method: 'POST', ...metaOf(t) }); toast(tx('storyAdded')); loadStories(); } catch (x) { toast(x.message); }
}

/* ---------- 18+ yaş kilidi ---------- */
let A18 = localStorage.getItem('am_adult') === '1';
const userOver18 = () => !!me && !me.guest && (me.dob ? ageOf(me.dob) >= 18 : A18);
function ageOf(d) { const d2 = new Date(d), now = new Date(); let a = now.getFullYear() - d2.getFullYear();
  const m = now.getMonth() - d2.getMonth(); if (m < 0 || (m === 0 && now.getDate() < d2.getDate())) a--; return a; }
function isLocked(t) { return t && t.ageRating === '18' && !userOver18(); }
function showAgeGate() {
  const g = $('#ageGate'); g.hidden = false;
  $('#agTitle').textContent = tx('ageGateTitle'); $('#agDesc').textContent = tx('ageGateDesc');
  $('#agYes').textContent = tx('ageGateYes'); $('#agNo').textContent = tx('ageGateNo');
}
function lockGateFor(t) { if (isLocked(t)) { toast(tx('ageLocked')); showAgeGate(); return true; } return false; }

/* ---------- Bildirimler ---------- */
async function loadNotifs() {
  if (me.guest || LOCAL) return;
  try {
    const l = await srv('/api/notifications');
    const unread = l.filter(n => !n.read).length;
    paintNotifBadge(unread);
    renderNotifPanel(l);
  } catch {}
}
function paintNotifBadge(n) {
  const b = $('#notifyCount'); if (!b) return;
  b.textContent = n > 99 ? '99+' : String(n);
  b.classList.toggle('zero', !n);
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function notifRow(n) {
  const d = n.data || {}, row = mk('div', null, 'nrow' + (n.read ? '' : ' unread'));
  const av = mk('span', null, 'nav');
  av.style.background = d.fromUserAvatar ? `url("${d.fromUserAvatar}") center/cover` : `linear-gradient(135deg,hsl(${hueOf(d.fromUserName||'?')},70%,50%),hsl(${(hueOf(d.fromUserName||'?')+60)%360},70%,40%))`;
  const tx2 = mk('span', null, 'ntx');
  const verb = n.type === 'like' ? tx('nLike') : n.type === 'comment' ? tx('nComment') : tx('nFollow');
  tx2.innerHTML = `<b>${esc(d.fromUserName)}</b> ${verb}${n.type === 'comment' && d.commentText ? ` “${esc(d.commentText)}”` : ''}${d.trackTitle ? ` <small style="color:var(--mut)">· ${esc(d.trackTitle)}</small>` : ''}`;
  tx2.append(mk('span', rel(n.at), 'ntime'));
  // Bildirimden gelen kişinin profiline gidilebilir bağlantı
  const gl = mk('span', '» ' + tx('notifGoProfile'), 'npx');
  tx2.append(gl);
  row.append(av, tx2);
  // Bildirimi okundu işaretle + gönderen kişinin profiline git
  row.onclick = async ev => {
    try { await srv('/api/notifications/' + n.id + '/read', { method: 'POST' }); n.read = true; } catch {}
    if (d.fromUserId) { closeNotifPanel(); location.hash = '#/u/' + d.fromUserId; } else loadNotifs();
  };
  return row;
}
function renderNotifPanel(l) {
  const p = $('#notifPanel'); if (!p) return; p.textContent = '';
  const h = mk('h4', tx('notifications'));
  const mb = mk('button', tx('markAll'));
  mb.onclick = async () => { try { await srv('/api/notifications/read-all', { method: 'POST' }); loadNotifs(); } catch {} };
  h.append(mb); p.append(h);
  if (!l.length) { p.append(mk('p', tx('noNotifs'), 'nempty')); return; }
  l.slice(0, 40).forEach(n => p.append(notifRow(n)));
}
let notifOpen = false;
function openNotifPanel() {
  if (me.guest) return needLogin();
  notifOpen = !notifOpen;
  $('#notifPanel').classList.toggle('on', notifOpen);
  loadNotifs();
}
function closeNotifPanel() { notifOpen = false; const p = $('#notifPanel'); if (p) p.classList.remove('on'); }

/* ---------- Arkadaş paneli ---------- */
let friends = [], frTimer = 0;
async function refreshFriends() {
  if (me.guest || LOCAL) { friends = []; paintFrCount(); renderFriendList(); return; }
  try { friends = await srv('/api/friends'); paintFrCount(); renderFriendList(); }
  catch { friends = []; paintFrCount(); }
}
function paintFrCount() { const c = $('#frCount'); if (!c) return; c.textContent = friends.length; c.style.display = friends.length ? '' : 'none'; }
function tickEl(t) { const e = mk('i', null, 'tick ' + t); e.innerHTML = ic('check'); e.title = tx('verified'); return e; }
function statusLabel(f) { return f.listeningTo ? tx('listeningNow') + ': ' + f.listeningTo.title + ' – ' + f.listeningTo.artist : (f.status === 'online' ? tx('onNow') : f.status === 'dnd' ? tx('dndNow') : tx('offNow')); }
function renderFriendList() {
  const box = $('#friendList'); if (!box) return; box.textContent = '';
  const q = ($('#frSearch').value || '').trim().toLowerCase();
  const l = friends.filter(f => !q || f.name.toLowerCase().includes(q));
  if (!l.length) { box.append(mk('p', friends.length ? tx('noResult') : tx('noFriends'), 'frEmpty')); return; }
  l.forEach(f => {
    const a = mk('a', null, 'rfr');
    const av = mk('span', null, 'fav st-' + f.status);
    av.style.background = f.avatar ? `url("${f.avatar}") center/cover` : `linear-gradient(135deg,hsl(${hueOf(f.name)},75%,55%),hsl(${(hueOf(f.name)+60)%360},75%,40%))`;
    const tx2 = mk('span', null, 'frTx');
    const nm = mk('span', f.name);
    if (f.tick) nm.append(tickEl(f.tick));
    tx2.append(nm, mk('small', statusLabel(f), f.listeningTo ? 'listen' : ''));
    const ac = mk('span', null, 'frActs');
    ac.append(icBtn('comments', '', '', () => openChat(f)), icBtn('ban', '', '', async () => {
      try { await srv('/api/blocked/' + f.id, { method: 'POST' }); toast(tx('youBlocked')); friends = friends.filter(x => x.id !== f.id); paintFrCount(); renderFriendList(); } catch (x) { toast(x.message); } }));
    a.append(av, tx2, ac);
    a.onclick = e => { if (e.target.closest('.frActs')) return; location.hash = '#/u/' + f.id; };
    box.append(a);
  });
  clearInterval(frTimer); frTimer = setInterval(() => { if (me && !me.guest && !LOCAL && !document.hidden) refreshFriends(); }, 30000);
}

/* ---------- Sohbet paneli ---------- */
let cp = null;
function openChat(f) {
  if (me.guest) return needLogin();
  $('#friendWrap').classList.remove('open');
  const p = $('#chatPanel'); p.hidden = false; requestAnimationFrame(() => p.classList.add('on'));
  cp = { friend: f, chatId: null, msgs: [] };
  const st = { on: tx('onNow'), dnd: tx('dndNow'), off: tx('offNow') }[f.status === 'online' ? 'on' : f.status === 'dnd' ? 'dnd' : 'off'] || tx('offNow');
  p.innerHTML = `
    <div class="cpHead">
      <span class="fav st-${f.status}"></span>
      <div class="cpName"><b></b><small class="${f.status === 'online' ? 'on' : ''}"></small></div>
      <button id="cpMusic">${ic('music')}</button>
      <button id="cpExp" title="Büyüt / Küçült">${ic('expand')}</button>
      <button id="cpX">${ic('xmark')}</button>
    </div>
    <div class="cpPick" id="cpPick"></div>
    <div class="cpMsgs" id="cpMsgs"></div>
    <div class="cpInput">
      <input id="cpTxt" placeholder="${tx('typeMsg')}" maxlength="300">
      <button class="sendB" id="cpSend">${ic('r-paper-plane')}</button>
    </div>`;
  const head = p.querySelector('.cpHead .fav');
  head.style.background = f.avatar ? `url("${f.avatar}") center/cover` : `linear-gradient(135deg,hsl(${hueOf(f.name)},75%,55%),hsl(${(hueOf(f.name)+60)%360},75%,40%))`;
  p.querySelector('.cpName b').textContent = f.name;
  p.querySelector('.cpName small').textContent = st;
  p.querySelector('#cpX').onclick = closeChat;
  p.querySelector('#cpSend').onclick = () => sendMsg('text');
  p.querySelector('#cpTxt').onkeydown = e => { if (e.key === 'Enter') sendMsg('text'); };
  p.querySelector('#cpMusic').onclick = togglePick;
  p.classList.remove('expanded');
  p.querySelector('#cpExp').onclick = () => {
    const exp = p.classList.toggle('expanded');
    p.querySelector('#cpExp').innerHTML = ic(exp ? 'compress' : 'expand');
  };
  loadChatMsgs();
}
function closeChat() {
  const p = $('#chatPanel'); p.classList.remove('on', 'expanded'); cp = null;
  const m = document.querySelector('.modalFS');
  setTimeout(() => { p.hidden = true; p.textContent = ''; if (m) m.classList.add('on'); }, 300);
}
async function loadChatMsgs() {
  if (!cp) return;
  try {
    const c = await srv('/api/chats', { method: 'POST', json: { targetId: cp.friend.id } });
    cp.chatId = c.id;
    cp.msgs = await srv('/api/chats/' + c.id + '/messages');
    renderMsgs();
  } catch {}
}
function renderMsgs() {
  const box = $('#cpMsgs'); if (!box || !cp) return; box.textContent = '';
  cp.msgs.forEach(m => box.append(m.type === 'music' ? musMsg(m) : txtMsg(m)));
  box.scrollTop = box.scrollHeight;
}
function txtMsg(m) {
  const e = mk('div', null, 'msg ' + (m.fromMe ? 'me' : 'them'));
  e.append(mk('span', m.content), mk('small', new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), 'mtime'));
  return e;
}
function musMsg(m) {
  const t = m.music || {};
  const e = mk('div', null, 'msg them mus');
  const row = mk('div', null, 'mrow');
  const im = mk('img'); im.src = t.cover || ph(t.title || '♪');
  const d = mk('div'); d.append(mk('b', t.title || tx('chatMusic')), mk('small', t.artist || ''));
  row.append(im, d, icBtn('circle-play', '', '', () => play({ id: t.id, title: t.title, artist: t.artist, img: t.cover, src: t.src, ext: t.ext, ageRating: t.ageRating || 'all', userId: t.userId || '' })));
  e.append(row);
  return e;
}
async function sendMsg(kind, music) {
  if (!cp || !cp.chatId) return;
  if (kind === 'text') {
    const inp = $('#cpTxt'), v = (inp.value || '').trim(); if (!v) return;
    inp.value = '';
    try { cp.msgs.push(await srv('/api/chats/' + cp.chatId + '/messages', { method: 'POST', json: { type: 'text', content: v } })); renderMsgs(); } catch (x) { toast(x.message); }
  } else if (kind === 'music' && music) {
    try { const m = await srv('/api/chats/' + cp.chatId + '/messages', { method: 'POST', json: { type: 'music', musicTrackId: music.id, musicMeta: { title: music.title, artist: music.artist, img: music.cover, src: music.src } } });
      m.music = m.music || { id: music.id, title: music.title, artist: music.artist, cover: music.cover, src: music.src, ext: music.ext };
      cp.msgs.push(m); $('#cpPick').classList.remove('on'); $('#cpPick').textContent = ''; renderMsgs(); } catch (x) { toast(x.message); }
  }
}
async function togglePick() {
  const pick = $('#cpPick'); if (!cp) return;
  if (pick.classList.contains('on')) { pick.classList.remove('on'); return; }
  pick.textContent = '';
  pick.append(mk('p', tx('musicPickTitle'), 'cpT'));
  const search = mk('input', null, 'cpSearch'); search.placeholder = tx('searching') || '...';
  pick.append(search);
  const list = mk('div', null, 'cpList'); pick.append(list);
  pick.classList.add('on');
  let all = [];
  try { all = await srv('/api/chats/music-pick'); } catch {}
  if (!all.length) { list.append(mk('p', tx('noMusicToShare') || '—', 'cpT')); return; }
  const doSend = t => async ev => {
    ev.stopPropagation();
    const body = { type: 'music', musicTrackId: t.id };
    if (t.ext) body.musicMeta = { title: t.title, artist: t.artist, img: t.cover, src: t.src };
    try { const m = await srv('/api/chats/' + cp.chatId + '/messages', { method: 'POST', json: body });
      m.music = m.music || { id: t.id, title: t.title, artist: t.artist, cover: t.cover, src: t.src, ext: t.ext };
      cp.msgs.push(m); pick.classList.remove('on'); pick.textContent = ''; renderMsgs();
    } catch (x) { toast(x.message); }
  };
  const row = t => {
    const r = mk('div', null, 'cpM');
    const im = mk('img'); im.src = t.cover || ph(t.title); im.onerror = () => im.src = ph(t.title);
    r.append(im);
    const dv = mk('div'); dv.append(mk('b', t.title), mk('small', t.artist));
    r.append(dv, mk('button', tx('sendMusic')));
    r.querySelector('button').onclick = doSend(t);
    return r;
  };
  const fill = q => {
    list.textContent = '';
    const m = all.filter(t => !q || (t.title + ' ' + t.artist).toLowerCase().includes(q.toLowerCase())).slice(0, 200);
    if (!m.length) { list.append(mk('p', tx('noResult'), 'cpT')); return; }
    m.forEach(t => list.append(row(t)));
  };
  fill('');
  let st; search.oninput = () => { clearTimeout(st); st = setTimeout(() => fill(search.value.trim()), 200); };
}

/* ---------- Ayarlar sayfası ---------- */
async function settingsPage() {
  const box = $('#settingsPage'); box.textContent = tx('loading');
  if (me.guest) { needLogin(); return; }
  box.textContent = '';
  const w = mk('div', null, 'setWrap');
  const tabs = mk('div', null, 'chips');
  [['profile', tx('settingsProfile')], ['status', tx('settingsStatus')], ['privacy', tx('settingsPrivacy')], ['blocked', tx('settingsBlocked')]]
    .forEach(([k, label], i) => { const b = mk('button', label, i === 0 ? 'on' : ''); b.onclick = () => openSettingsTab(k); tabs.append(b); });
  const body = mk('div');
  w.append(mk('h2', tx('settingsTitle'), 'sec'), tabs, body);
  box.append(w);
  await loadMeMeta();
  openSettingsTab('profile');
}
async function openSettingsTab(k) {
  const wrap = $('#settingsPage .setWrap'); if (!wrap) return;
  const body = wrap.lastElementChild; body.textContent = '';
  if (k === 'profile') {
    const s = mk('div', null, 'setSec');
    s.append(mk('h3', tx('settingsProfile')));
    const row = (label, input, desc) => { const r = mk('div', null, 'setRow'); const l = mk('div'); l.textContent = label; if (desc) l.append(mk('small', desc, 'sd')); r.append(l, input); return r; };
    const ni = mk('input', null, 'setIn'); ni.value = me.name || ''; ni.maxLength = 40; ni.placeholder = tx('yourName');
    const bi = mk('input', null, 'setIn'); bi.value = me.bio || ''; bi.maxLength = 200; bi.placeholder = tx('bioPlaceholder');
    const gi = mk('select', null, 'setIn');
    [['', tx('selectGender')], ['m', tx('genderM')], ['f', tx('genderF')], ['other', tx('genderOther')], ['na', tx('genderNa')]].forEach(([v, l]) => gi.append(new Option(l, me.gender || v)));
    gi.value = me.gender || 'na';
    const di = mk('input', null, 'setIn'); di.type = 'date'; di.max = new Date().toISOString().slice(0, 10); di.value = me.dob || '';
    s.append(row(tx('yourName'), ni), row(tx('bio'), bi), row(tx('genderLabel'), gi), row(tx('birthLabel'), di, tx('birthDesc')));
    const sv = icBtn('check', tx('save'), 'pill', async () => {
      try {
        await srv('/api/settings', { method: 'POST', json: { gender: gi.value || 'na', dob: di.value } });
        await srv('/api/profile', { method: 'POST', json: { name: ni.value, bio: bi.value } });
        toast(tx('profileUpdated')); await loadMeMeta(); openSettingsTab('profile');
      } catch (x) { toast(x.message); }
    });
    s.append(sv); body.append(s);
  } else if (k === 'status') {
    const s = mk('div', null, 'setSec');
    s.append(mk('h3', tx('statusLabel')), mk('p', tx('statusWho'), 'setDesc'));
    const seg = mk('div', null, 'seg');
    [['online', 'house', tx('statusNormal')], ['dnd', 'ban', tx('statusDnd')], ['offline', 'moon', tx('statusInvisible')]].forEach(([v, icn, l]) => {
      const b = icBtn(icn, l, me.status === v ? 'on' : '', async () => {
        try { me.status = v; await srv('/api/settings', { method: 'POST', json: { status: v } }); toast(v === 'online' ? tx('onNow') : v === 'dnd' ? tx('dndNow') : tx('offNow')); startPresence(); openSettingsTab('status'); refreshFriends(); } catch (x) { toast(x.message); }
      });
      seg.append(b);
    });
    s.append(seg); body.append(s);
  } else if (k === 'privacy') {
    const s = mk('div', null, 'setSec');
    s.append(mk('h3', tx('settingsPrivacy')), mk('p', tx('listenVisLabel'), 'setDesc'), mk('p', tx('listenDesc'), 'setDesc'));
    const seg = mk('div', null, 'seg');
    [['followers', tx('listenAll')], ['friends', tx('listenFriends')], ['only_me', tx('listenOnlyMe')]].forEach(([v, l]) => {
      const b = icBtn('', l, (me.listenVisibility || 'all') === v ? 'on' : '', async () => {
        try { me.listenVisibility = v; await srv('/api/friends/listen-visibility', { method: 'POST', json: { visibility: v } }); toast('✓'); openSettingsTab('privacy'); } catch (x) { toast(x.message); }
      });
      seg.append(b);
    });
    s.append(seg); body.append(s);
  } else if (k === 'blocked') {
    const s = mk('div', null, 'setSec');
    s.append(mk('h3', tx('settingsBlocked')), mk('p', tx('blockedEmpty'), 'setDesc'));
    let l = []; try { l = await srv('/api/blocked'); } catch {}
    if (!l.length) body.append(mk('p', tx('blockedEmpty'), 'nempty'));
    l.forEach(u => {
      const r = mk('div', null, 'blkRow');
      const av = mk('span', null, 'fav st-off'); av.style.background = u.avatar ? `url("${u.avatar}") center/cover` : `linear-gradient(135deg,hsl(${hueOf(u.name)},75%,55%),hsl(${(hueOf(u.name)+60)%360},75%,40%))`;
      r.append(av, mk('span', u.name, 'bname'));
      r.append(icBtn('', tx('unblockNow'), 'pill', async () => {
        try { await srv('/api/blocked/' + u.id, { method: 'DELETE' }); toast(tx('unblockNow') + ' ✓'); openSettingsTab('blocked'); } catch (x) { toast(x.message); }
      }));
      s.append(r);
    });
    body.append(s);
  }
  document.querySelectorAll('#settingsPage .chips button').forEach((b, i) => b.classList.toggle('on', ['profile', 'status', 'privacy', 'blocked'][i] === k));
}
async function loadMeMeta() {
  if (me.guest || LOCAL) return;
  try { const d = await srv('/api/me'); if (d.me) Object.assign(me, d.me); } catch {}
}

/* ---------- Kitaplık / Albümler (Spotify kutuphanesi tarzı) ---------- */
let alEditId = null, alVis = 'public', alCur = null;
async function libraryPage() {
  const box = $('#library'); box.textContent = tx('loading');
  if (me.guest) { needLogin(); return; }
  box.textContent = '';
  const head = mk('div', null, 'libHead');
  head.append(mk('h2', tx('library'), 'sec'));
  head.append(icBtn('plus', tx('newAlbum'), 'lBtn', () => { alEditId = null; alVis = 'public'; alCur = null; resetAlDlg(); $('#alDlg').showModal(); }));
  const grid = mk('div', null, 'albumGrid');
  box.append(head, grid);
  const all = [];
  try { const l = await srv('/api/albums'); all.push(...l); } catch {}
  if (!all.length) { grid.append(mk('p', tx('albumEmpty'), 'nempty')); return; }
  // Spotify kutuphanesi: başlık + kapak + tür/saat + "..." butonu olan düzenli satırlar
  const list = mk('div', null, 'albList');
  all.forEach(a => list.append(albCard(a, true)));
  box.append(list);
}
function albCard(a, inList) {
  const c = mk('div', null, inList ? 'albRow' : 'alb');
  const cov = mk('div', null, inList ? 'albRowCov' : 'albCov');
  if (a.cover) cov.style.backgroundImage = `url("${a.cover}")`; else cov.innerHTML = ic('music');
  const visLabel = { public: tx('albumPublic'), friends: tx('albumFriends'), private: tx('albumPrivate') };
  const visCls = { public: 'pub', friends: 'fri', private: 'pri' };
  c.append(cov);
  const d = mk('div', null, 'albInfo');
  d.append(mk('b', a.title || 'Albüm'), mk('small', (a.ageRating === '18' ? '18+ · ' : a.ageRating === '13' ? '13+ · ' : '') + (a.trackCount || 0) + ' ' + tx('tracks')));
  c.append(d);
  const menu = mk('div', null, 'albMenu');
  menu.append(icBtn('ellipsis', '', '', e => { e.stopPropagation(); openAlbMenu(a, menu); }));
  c.append(menu);
  const v = mk('span', null, 'albVis ' + (visCls[a.visibility] || '')); v.textContent = visLabel[a.visibility] || a.visibility; c.append(v);
  c.onclick = () => openAlbum(a);
  return c;
}
async function albumView(id) {
  // Albümü kendi sayfasında, Spotify albüm detayı gibi aç
  const box = $('#albumView'); box.textContent = tx('loading');
  let d; try { d = await srv('/api/albums/' + id); } catch (x) { box.textContent = ''; toast(x.message); location.hash = '#/lib'; return; }
  box.textContent = '';
  const head = mk('div', null, 'albViewHead');
  const cov = mk('div', null, 'albViewCov');
  if (d.cover) cov.style.backgroundImage = `url("${d.cover}")`; else cov.innerHTML = ic('music');
  head.append(cov, mk('h1', d.title || tx('albums')));
  const sub = mk('p', null, 'albViewSub');
  sub.innerHTML = `${d.owner ? esc(d.owner.name) : ''} · ${(d.tracks || []).length} ${tx('tracks')} · ${d.ageRating === '18' ? '18+' : d.ageRating === '13' ? '13+' : tx('ageAll')}`;
  head.append(sub);
  if (d.owner && d.owner.avatar) { const av = mk('img', null, 'albOwner'); av.src = d.owner.avatar; head.append(av); }
  box.append(head);
  if (d.description) box.append(mk('p', d.description, 'albViewDesc'));
  const act = mk('div', null, 'albViewActs');
  const playAll = icBtn('circle-play', tx('playAll'), 'pill red', async () => {
    const items = (d.tracks || []).filter(t => t.src || t.file).map(t => trkOfAlb(t));
    if (items.length) play(items[0], items); else toast(tx('albumEmpty'));
  });
  act.append(playAll);
  const own = !me.guest && me.id === d.userId;
  if (own) {
    act.append(icBtn('pen', tx('editAlbum'), 'pill', () => { alEditId = d.id; alVis = d.visibility; alCur = d; resetAlDlg(d); $('#alDlg').showModal(); }));
    act.append(icBtn('trash', tx('btnDelete'), 'pill danger', async () => {
      if (!(await askConfirm(tx('deleteAlbum')))) return;
      try { await srv('/api/albums/' + d.id, { method: 'DELETE' }); toast(tx('deleteDone')); location.hash = '#/lib'; } catch (x) { toast(x.message); } }));
  }
  box.append(act);
  const list = mk('div', null, 'albTrackList');
  (d.tracks || []).forEach((t, i) => {
    const r = mk('div', null, 'albTRow');
    const n = mk('span', String(i + 1), 'albTNo');
    const im = mk('img'); im.src = t.cover || ph(t.title); im.onerror = () => im.src = ph(t.title);
    const d2 = mk('div', null, 'albTInfo'); d2.append(mk('b', t.title), mk('small', t.artist || ''));
    r.append(n, im, d2);
    const pl = icBtn('circle-play', '', '', () => { const items = (d.tracks || []).filter(x => x.src || x.file).map(trkOfAlb); const idx = items.findIndex(x => x.id === t.id); play(items[idx < 0 ? 0 : idx], items); });
    r.append(pl);
    if (own) r.append(icBtn('minus', tx('removeTrack'), '', async () => {
      try { await srv(`/api/albums/${d.id}/tracks/${t.id}`, { method: 'DELETE' }); toast('✓'); albumView(d.id); } catch (x) { toast(x.message); } }));
    r.onclick = e => { if (e.target.closest('button')) return; play(t, (d.tracks || []).map(trkOfAlb)); };
    list.append(r);
  });
  if (!(d.tracks || []).length) list.append(mk('p', tx('albEmpty2'), 'nempty'));
  box.append(list);
  if (own) {
    const add = mk('div', null, 'albAddRow');
    add.append(icBtn('plus', tx('addTrackToAlb'), 'lBtn', async () => {
      // Kendi müziklerini seçip albüme ekle
      const mine = await srv('/api/tracks').catch(() => []);
      const have = new Set((d.tracks || []).map(t => t.id));
      const missing = mine.filter(t => !have.has(t.id));
      if (!missing.length) { toast(tx('noResult')); return; }
      const dlg = document.createElement('dialog'); dlg.id = 'pickAlbDlg';
      dlg.innerHTML = '<h1 style="font-size:1.3rem">' + tx('pickFromSongs') + '</h1><div id="pickList"></div><div style="margin-top:14px"><button class="btn" id="pickClose">' + tx('cancel') + '</button></div>';
      document.body.append(dlg); dlg.showModal();
      const L = dlg.querySelector('#pickList');
      missing.forEach(t => { const b = mk('button', null, 'pickItem'); b.innerHTML = `<img src="${t.cover || ph(t.title)}" onerror="this.style.display='none'"><div><b>${esc(t.title)}</b><small>${esc(t.artist || '')}</small></div>`;
        b.onclick = async () => { await srv('/api/albums/' + d.id + '/tracks', { method: 'POST', json: { trackId: t.id } }).catch(() => {}); b.disabled = true; b.style.opacity = .5; b.querySelector('div').append(mk('small', '✓')); }; L.append(b); });
      dlg.querySelector('#pickClose').onclick = async () => { dlg.close(); dlg.remove(); await new Promise(r => setTimeout(r, 250)); albumView(d.id); };
    }));
    box.append(add);
  }
}
const trkOfAlb = t => ({ id: t.id, title: t.title, artist: t.artist, img: t.cover || ph(t.title), src: t.src, ext: t.ext, tag: '', userId: t.userId || '' });
function openAlbMenu(a, anchor) {
  const m = mk('div');
  m.style.cssText = 'position:fixed;z-index:85;background:var(--bg);box-shadow:var(--out);border-radius:14px;padding:6px;min-width:170px;border:1px solid #8883';
  const item = (icon, label, fn, danger) => m.append(icBtn(icon, label, 'mi' + (danger ? ' miDanger' : ''), fn));
  item('pen', tx('editAlbum'), () => { alEditId = a.id; alVis = a.visibility; resetAlDlg(a); $('#alDlg').showModal(); m.remove(); });
  item('trash', tx('deleteAlbum'), async () => {
    if (!(await askConfirm(tx('deleteAlbum')))) return m.remove();
    try { await srv('/api/albums/' + a.id, { method: 'DELETE' }); toast(tx('deleteDone')); m.remove(); libraryPage(); } catch (x) { toast(x.message); m.remove(); }
  }, true);
  const r = anchor.getBoundingClientRect();
  m.style.top = Math.min(r.bottom + 4, innerHeight - 120) + 'px';
  m.style.insetInlineStart = Math.min(r.left, innerWidth - 190) + 'px';
  document.body.append(m);
  setTimeout(() => { document.addEventListener('click', function h() { m.remove(); document.removeEventListener('click', h); }); }, 30);
}
function resetAlDlg(a) {
  $('#alTitle').textContent = a ? tx('editAlbum') : tx('newAlbum');
  $('#alName').value = a ? a.title : ''; $('#alDesc').value = a ? (a.description || '') : '';
  alVis = a ? a.visibility : 'public';
  document.querySelectorAll('#alVis button').forEach(b => b.classList.toggle('on', b.dataset.v === alVis));
  $('#alAge').value = (a && a.ageRating) || 'all';
  if ($('#alCover')) { $('#alCover').value = ''; $('#alCover').parentElement.style.display = ''; }
  $('#alErr').textContent = '';
}
document.querySelectorAll('#alVis button').forEach(b => b.onclick = () => { alVis = b.dataset.v; document.querySelectorAll('#alVis button').forEach(x => x.classList.toggle('on', x === b)); });
$('#alCancel').onclick = () => $('#alDlg').close();
$('#alSave').onclick = async () => {
  const title = $('#alName').value.trim();
  if (!title) { $('#alErr').textContent = tx('albumName'); return; }
  try {
    let newId = alEditId;
    if (alEditId) {
      await srv('/api/albums/' + alEditId, { method: 'PUT', json: { title, description: $('#alDesc').value, visibility: alVis } });
      await srv('/api/albums/' + alEditId + '/age', { method: 'POST', json: { age: $('#alAge').value } }).catch(() => {});
      const cf = $('#alCover').files[0];
      if (cf) { await srv(`/api/albums/${alEditId}/cover?ext=${cf.name.split('.').pop().toLowerCase()}`, { method: 'POST', body: cf }); toast(tx('coverUpdated')); }
    } else {
      const r = await srv('/api/albums', { method: 'POST', json: { title, description: $('#alDesc').value, visibility: alVis } });
      newId = r.id || r;
      await srv('/api/albums/' + newId + '/age', { method: 'POST', json: { age: $('#alAge').value } }).catch(() => {});
      const cf = $('#alCover').files[0];
      if (cf) { await srv(`/api/albums/${newId}/cover?ext=${cf.name.split('.').pop().toLowerCase()}`, { method: 'POST', body: cf }); toast(tx('coverUpdated')); }
    }
    $('#alDlg').close(); toast('✓ ' + tx('albumPublic'));
    if (location.hash === '#/album/' + alEditId) albumView(alEditId); else if (location.hash === '#/lib') libraryPage(); else libraryPage();
  } catch (x) { $('#alErr').textContent = x.message; }
};
async function openAlbum(a) {
  // Albümü Spotify detay sayfası gibi tam sayfada aç
  location.hash = '#/album/' + a.id;
}

/* ---------- Canlı durum kalp atışı + bildirim yoklaması ---------- */
let presTimer = 0, nTimer = 0;
function startPresence() {
  clearInterval(presTimer);
  if (!me || me.guest || LOCAL) return;
  const beat = () => srv('/api/presence', { method: 'POST', json: { status: me.status || 'online', currentTrack: cur ? { id: cur.id, title: cur.title, artist: cur.artist } : null } }).catch(() => {});
  beat();
  presTimer = setInterval(beat, 20000);
}
function startNotifPoll() { clearInterval(nTimer); if (me && !me.guest && !LOCAL) nTimer = setInterval(loadNotifs, 25000); }

/* ---------- Rail butonları + bildirim + footer ---------- */
const FRL = $('#friendWrap');
function openFollowModal() {
  if (me.guest) return needLogin(tx('guestFollow'));
  const modal = document.createElement('div');
  modal.className = 'modalFS';
  modal.innerHTML = `
    <header>
      <h3>${tx('followPanel')}</h3>
      <button class="closeBtn">×</button>
    </header>
    <div class="modalBody"></div>`;
  document.body.appendChild(modal);
  const body = modal.querySelector('.modalBody');
  // #followList kutusunu moda taşı (render fonksiyonu #followList'ı hedefler)
  const followBox = document.querySelector('#followWrap .rbox');
  const moved = [];
  const move = n => { if (!n) return; moved.push({ n, p: n.parentNode, nx: n.nextSibling }); body.append(n); };
  move(followBox);
  const close = () => {
    modal.classList.remove('on');
    moved.forEach(({ n, p, nx }) => { if (n.parentNode) p.insertBefore(n, nx); });
    setTimeout(() => { document.body.removeChild(modal); }, 350);
  };
  modal._close = close;
  requestAnimationFrame(() => modal.classList.add('on'));
  modal.querySelector('.closeBtn').onclick = () => close();
  document.addEventListener('click', (e) => { if (e.target === modal) close(); }, {once: true});
  refreshFollowing();
}
function openFriendsModal() {
  if (me.guest) return needLogin(tx('guestFollow'));
  const modal = document.createElement('div');
  modal.className = 'modalFS';
  modal.innerHTML = `
    <header>
      <h3>Arkadaşlar</h3>
      <button class="closeBtn">×</button>
    </header>
    <div class="modalBody"></div>`;
  document.body.appendChild(modal);
  const body = modal.querySelector('.modalBody');
  // Arkadaş kutusunu moda taşı (render fonksiyonları #friendList/#frSearch'ı hedefler)
  const friendBox = document.querySelector('#friendWrap .rbox');
  const moved = [];
  const move = n => { if (!n) return; moved.push({ n, p: n.parentNode, nx: n.nextSibling }); body.append(n); };
  move(friendBox);
  const close = () => {
    modal.classList.remove('on');
    moved.forEach(({ n, p, nx }) => { if (n.parentNode) p.insertBefore(n, nx); });
    setTimeout(() => { document.body.removeChild(modal); }, 350);
  };
  requestAnimationFrame(() => modal.classList.add('on'));
  modal.querySelector('.closeBtn').onclick = () => close();
  document.addEventListener('click', (e) => { if (e.target === modal) close(); }, {once: true});
  renderFriendList();
}
function closeModal(m) { m.classList.remove('on'); setTimeout(() => { document.body.removeChild(m); }, 350); }
$('#rFriends').onclick = e => { e.stopPropagation(); openFriendsModal(); };
$('#frSearch').onclick = e => e.stopPropagation();
$('#frSearch').oninput = renderFriendList;
// Arkadaş bulma (öneriler): müzik yüklemeyen kullanıcılar öncelikli önerilir
const SGL = $('#sugWrap');
let sugTimer = 0;
async function loadSuggest() {
  if (me.guest || LOCAL) { if ($('#sugList')) $('#sugList').textContent = ''; return; }
  try {
    const l = await srv('/api/suggest'); const box = $('#sugList'); if (!box) return; box.textContent = '';
    const c = $('#sugCount'); if (c) { c.textContent = l.length; c.style.display = l.length ? '' : 'none'; }
    if (!l.length) { box.append(mk('p', tx('suggestEmpty'), 'frEmpty')); return; }
    l.slice(0, 20).forEach(u => {
      const r = userRow(u, u.musicCount > 0);
      r.addEventListener('click', e => { if (e.target.closest('button')) return; SGL.classList.remove('open'); location.hash = '#/u/' + u.id; });
      box.append(r);
    });
  } catch {}
}
$('#rSug').onclick = e => {
  e.stopPropagation(); if (me.guest) return needLogin(tx('guestFollow'));
  const modal = document.createElement('div'); modal.className = 'modalFS';
  modal.innerHTML = `<header><h3>Arkadaş Bul</h3><button class="closeBtn">×</button></header><div class="modalBody"></div>`;
  document.body.appendChild(modal);
  const sugBox = document.querySelector('#sugWrap .rbox');
  const orig = sugBox ? { n: sugBox, p: sugBox.parentNode, nx: sugBox.nextSibling } : null;
  if (sugBox) modal.querySelector('.modalBody').append(sugBox);
  const close = () => {
    modal.classList.remove('on');
    if (orig && orig.n.parentNode) orig.p.insertBefore(orig.n, orig.nx);
    setTimeout(() => { document.body.removeChild(modal); }, 350);
  };
  requestAnimationFrame(() => modal.classList.add('on'));
  modal.querySelector('.closeBtn').onclick = () => close();
  document.addEventListener('click', (e) => { if (e.target === modal) close(); }, {once: true});
  loadSuggest();
};
document.addEventListener('click', () => SGL.classList.remove('open'));
$('#rLib').onclick = () => me.guest ? needLogin(tx('guestNeedLogin')) : (location.hash = '#/lib');
$('#notifyBtn').onclick = e => { e.stopPropagation(); openNotifPanel(); };
$('#ftPrivacy').onclick = e => { e.preventDefault(); toast(tx('footerPrivacy')); };
$('#ftTerms').onclick = e => { e.preventDefault(); toast(tx('footerTerms')); };

/* ---------- Kategori yenileme ---------- */
function mountCatRefresh() {
  const note = $('#note'); if (!note) return;
  if (note.querySelector('#catRefresh')) return;
  const b = icBtn('clock-rotate-left', tx('refreshCat'), '', () => { const q = $('#q').value.trim(); if (q) load(q); });
  b.id = 'catRefresh';
  b.style.cssText = 'border:0;background:var(--bg);box-shadow:var(--out);border-radius:14px;min-height:40px;padding:0 14px;cursor:pointer;color:var(--red);font-weight:600;font-size:.78rem;display:inline-flex;align-items:center;gap:6px;margin-inline-start:10px';
  note.append(b);
}

/* ---------- Reklamlar (Voice Ads) ---------- */
/* Sesli reklam: sadece ses, görüntü yok. Şarkıyı bölmez.
   15 dakika müzik dinlendikten sonra ÇALAN şarkı biter, reklam araya girer,
   reklam bitince sıradaki şarkıya devam edilir. Cinsiyet ters: erkeğe kadın sesi, kadına erkek sesi. */
const AD_INTERVAL = 15 * 60; // 15 dakika (saniye)
let adListened = 0;          // bu turda dinlenen müzik süresi (saniye)
let adClock = null, adPlaying = false, adPending = false, adVoicesReady = false;

const AD_TEXTS = {
  tr: "Merhaba! AykhaannMusic'e hoş geldiniz. Sitedeki en iyi müziği keşfedin! İş teklifleri için bana ulaşın: WhatsApp +994 55 781 1875, Instagram aykhandi, TikTok kick_aykhaann, YouTube aykhaann, e-posta ayxanvelizade313@gmail.com. Tüm bağlantılar sitenin altındadır. AykhaannMusic'i seçtiğiniz için teşekkürler, iyi günler dileriz.",
  az: "Salam! AykhaannMusic-ə xoş gəlmisiniz. Sitedəki ən yaxşı musiqini kəşf edin! İş təklifləri üçün mənimlə əlaqə saxlayın: WhatsApp +994 55 781 1875, Instagram aykhandi, TikTok kick_aykhaann, YouTube aykhaann, e-poçt ayxanvelizade313@gmail.com. Bütün əlaqələr sitenin altındadır. AykhaannMusic-i seçdiyiniz üçün təşəkkürlər, yaxşı günlər arzulayırıq.",
  en: "Hello! Welcome to AykhaannMusic. Discover the best music on the site! For business offers, contact me: WhatsApp +994 55 781 1875, Instagram aykhandi, TikTok kick_aykhaann, YouTube aykhaann, email ayxanvelizade313@gmail.com. All links are at the bottom of the site. Thank you for choosing AykhaannMusic, have a nice day.",
  ru: "Здравствуйте! Добро пожаловать в AykhaannMusic. Откройте для себя лучшую музыку на сайте! По деловым предложениям обращайтесь: WhatsApp +994 55 781 1875, Instagram aykhandi, TikTok kick_aykhaann, YouTube aykhaann, электронная почта ayxanvelizade313@gmail.com. Все ссылки находятся внизу сайта. Спасибо, что выбрали AykhaannMusic, хорошего дня!",
  de: "Hallo! Willkommen bei AykhaannMusic. Entdecke die beste Musik auf der Seite! Für Geschäftsanfragen kontaktieren Sie mich: WhatsApp +994 55 781 1875, Instagram aykhandi, TikTok kick_aykhaann, YouTube aykhaann, E-Mail ayxanvelizade313@gmail.com. Alle Links befinden sich unten auf der Seite. Danke, dass Sie AykhaannMusic gewählt haben, einen schönen Tag!",
  ur: "خوش آمدید! AykhaannMusic میں خوش آمدید۔ سائٹ پر بہترین موسیقی دریافت کریں! کاروباری پیشکشوں کے لیے رابطہ کریں: WhatsApp +994 55 781 1875، Instagram aykhandi، TikTok kick_aykhaann، YouTube aykhaann، ای میل ayxanvelizade313@gmail.com۔ تمام روابط سائٹ کے نیچے ہیں۔ AykhaannMusic منتخب کرنے کا شکریہ، آپ کا دن خوشگوار ہو۔",
  zh: "您好！欢迎来到 AykhaannMusic。发现本站最好的音乐！商务合作请联系我：WhatsApp +994 55 781 1875，Instagram aykhandi，TikTok kick_aykhaann，YouTube aykhaann，电子邮件 ayxanvelizade313@gmail.com。所有链接都在网站底部。感谢您选择 AykhaannMusic，祝您好运！",
  ja: "こんにちは！AykhaannMusicへようこそ。サイトで最高の音楽を見つけましょう！お仕事のご依頼はこちらへ：WhatsApp +994 55 781 1875、Instagram aykhandi、TikTok kick_aykhaann、YouTube aykhaann、メール ayxanvelizade313@gmail.com。すべてのリンクはサイトの下部にあります。AykhaannMusicを選んでいただきありがとうございます、良い一日をお過ごしください！",
  pl: "Cześć! Witamy w AykhaannMusic. Odkryj najlepszą muzykę na stronie! W sprawach biznesowych skontaktuj się ze mną: WhatsApp +994 55 781 1875, Instagram aykhandi, TikTok kick_aykhaann, YouTube aykhaann, e-mail ayxanvelizade313@gmail.com. Wszystkie linki znajdują się na dole strony. Dziękujemy za wybór AykhaannMusic, miłego dnia!",
  pt: "Olá! Bem-vindo ao AykhaannMusic. Descubra a melhor música do site! Para propostas comerciais, entre em contato comigo: WhatsApp +994 55 781 1875, Instagram aykhandi, TikTok kick_aykhaann, YouTube aykhaann, e-mail ayxanvelizade313@gmail.com. Todos os links estão no rodapé do site. Obrigado por escolher o AykhaannMusic, tenha um bom dia!",
  ar: "مرحبا! مرحباً بكم في AykhaannMusic. اكتشف أفضل الموسيقى على الموقع! للعروض التجارية تواصل معي: WhatsApp +994 55 781 1875، Instagram aykhandi، TikTok kick_aykhaann، YouTube aykhaann، البريد الإلكتروني ayxanvelizade313@gmail.com. جميع الروابط في أسفل الموقع. شكراً لاختيارك AykhaannMusic، نتمنى لك يوماً سعيداً.",
  es: "¡Hola! Bienvenido a AykhaannMusic. ¡Descubre la mejor música del sitio! Para ofertas comerciales, contáctame: WhatsApp +994 55 781 1875, Instagram aykhandi, TikTok kick_aykhaann, YouTube aykhaann, correo ayxanvelizade313@gmail.com. Todos los enlaces están al pie del sitio. Gracias por elegir AykhaannMusic, ¡que tengas un buen día!"
};

/* Kullanıcı cinsiyeti: kayıt / profil ayarlarından gelir ('m' erkek, 'f' kadın) */
function adUserGender() {
  if (!me || me.guest) return null;
  if (me.gender === 'm' || me.gender === 'f') return me.gender;
  return null;
}

/* Kadın/erkek sesleri isimden tahmin et (tarayıcılar cinsiyeti etiketlemez) */
function adVoiceGender(v) {
  const n = (v.name || '').toLowerCase();
  /* Önce kadın isimleri (male kelimesinin içinde 'female' var, o yüzden female öncelikli) */
  if (/female|woman|zira|samantha|victoria|karen|serena|fiona|moira|tessa|veena|lekha|heera|priya|aisha|fatima|emma|aria|jenny|google uk english female/.test(n)) return 'f';
  if (/male|\bman\b|david|daniel|alex|fred|george|brian|arthur|christopher|eric|guy|roger|stefan|thomas|google uk english male/.test(n)) return 'm';
  return null;
}
function adVoiceIsFemale(v) { return adVoiceGender(v) === 'f'; }
function adVoiceIsMale(v) { return adVoiceGender(v) === 'm'; }

/* Ses listesi bazı tarayıcılarda geç gelir; hazır olunca tekrar dene */
if ('speechSynthesis' in window && !adVoicesReady) {
  speechSynthesis.getVoices();
  speechSynthesis.addEventListener('voiceschanged', () => { adVoicesReady = true; });
}

/* Reklamı seslendir: erkek kullanıcıya KADIN sesi, kadın kullanıcıya ERKEK sesi.
   Dil = sitenin dili; ses yoksa o dilde varsayılan ses kullanılır. */
function adSpeak(done) {
  if (!('speechSynthesis' in window)) return done && done();
  try { speechSynthesis.cancel(); } catch {}
  const wantFemale = adUserGender() === 'm'; // erkek -> kadın sesi; kadın/belirsiz -> erkek sesi
  const wantLang = (typeof lang !== 'undefined' && lang) || 'tr';
  const text = AD_TEXTS[wantLang] || AD_TEXTS.tr;
  const trySpeak = () => {
    const voices = speechSynthesis.getVoices() || [];
    const wantG = wantFemale ? 'f' : 'm';
    const norm = l => (l || '').toLowerCase().replace('_', '-');
    const score = v => {
      let sc = 0;
      const g = adVoiceGender(v);
      if (g === wantG) sc += 100;
      else if (g) sc -= 200;
      const vl = norm(v.lang);
      if (vl === wantLang) sc += 50;
      else if (vl.split('-')[0] === wantLang) sc += 30;
      if (wantG === 'f' && /female|zira|samantha|victoria|karen|serena/.test((v.name || '').toLowerCase())) sc += 10;
      if (wantG === 'm' && /(^| )david|(^| )alex|(^| )guy/.test((v.name || '').toLowerCase())) sc += 10;
      return sc;
    };
    const voice = voices.slice().sort((a, b) => score(b) - score(a) || ((b.default ? 1 : 0) - (a.default ? 1 : 0)))[0];
    const u = new SpeechSynthesisUtterance(text);
    if (voice && voice.lang) u.lang = voice.lang;
    if (voice) u.voice = voice;
    u.rate = 0.95; u.pitch = 1;
    let finished = false;
    const fin = () => { if (!finished) { finished = true; done && done(); } };
    u.onend = fin; u.onerror = fin;
    adPlaying = true;
    try { speechSynthesis.speak(u); } catch { fin(); }
    /* Tarayıcı takılırsa reklamı sonsuza kadar bekletme */
    setTimeout(fin, Math.min(60000, Math.max(12000, text.length * 90)));
  };
  if (!speechSynthesis.getVoices().length && !adVoicesReady) {
    let tried = 0;
    const iv = setInterval(() => {
      if (speechSynthesis.getVoices().length || ++tried > 15) { clearInterval(iv); trySpeak(); }
    }, 200);
  } else trySpeak();
}

/* Reklamı oynat (şarkı zaten bitmiş olur), sonra sıradaki şarkıya devam et */
function adPlayThenNext() {
  if (!adPending || adPlaying) return;
  adPending = false;
  adListened = 0;
  const finish = () => {
    adPlaying = false;
    next(); // reklam sonrası sıradaki müzik (next() başlangıcı kendisi çalar)
  };
  adSpeak(finish);
}

/* 'ended' anında: 15 dk dolduysa şarkıyı bölme, reklamı araya sok */
function adTryAfterTrack() {
  if (adListened >= AD_INTERVAL) { adPending = true; adPlayThenNext(); return true; }
  return false;
}

/* Müzik çaldıkça sayacı işlet; duraklatılınca sayaç durur */
function adStartClock() {
  if (adClock) return;
  let last = null;
  adClock = setInterval(() => {
    if (!au.paused && !document.hidden && !adPlaying && cur) {
      const now = Date.now();
      if (last) adListened += Math.min(5, (now - last) / 1000);
      last = now;
    } else last = null;
  }, 1000);
}

/* ---------- Zevk takibi ---------- */
const GENRES = ['Keşfet', 'Phonk', 'Funk', 'Pop', 'Rock', 'Sad', 'Fun', 'Hip-Hop', 'Rap', 'Electronic', 'Lo-fi', 'Chill', 'Metal', 'Jazz', 'R&B', 'Latin', 'Türkçe Pop', 'Arabesk', 'Slowed Reverb', 'Remix'];
const DEF = ['Pop', 'Rock', 'Phonk', 'Funk', 'Lo-fi', 'Hip-Hop', 'Chill', 'Türkçe Pop', 'Electronic', 'Sad', 'Remix'];
let taste; try { taste = JSON.parse(localStorage.getItem('am_taste')) || { a: {}, g: {} }; } catch { taste = { a: {}, g: {} }; }
const bump = (k, v) => { if (!v) return; taste[k][v] = (taste[k][v] || 0) + 1; localStorage.setItem('am_taste', JSON.stringify(taste)); };
const topOf = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 5).map(e => e[0]);
const hasTaste = () => topOf(taste.a).length + topOf(taste.g).length > 0;
const pickQ = diff => { const t = [...topOf(taste.a), ...topOf(taste.g)]; return !diff && t.length && Math.random() < .8 ? t[Math.random() * t.length | 0] : DEF[Math.random() * DEF.length | 0]; };

/* ---------- Oynatıcı + sıradaki müzikler ---------- */
const likeIcon = t => ic(t.liked ? 'heart' : 'r-heart'), favIcon = t => ic(t.fav ? 'bookmark' : 'r-bookmark');
function paintPlayer() {
  const pl = ic(au.paused ? 'play' : 'pause'); $('#bPlay').innerHTML = pl;
  $('#bShuf').classList.toggle('on', shuf); $('#bRep').classList.toggle('on', rep);
  const t = cur;
  $('#bLike').innerHTML = (t ? likeIcon(t) : ic('r-heart')) + `<span>${t ? t.likes || 0 : 0}</span>`; $('#bLike').classList.toggle('on', !!(t && t.liked));
  $('#bComm').innerHTML = ic('r-comment') + `<span>${t ? t.comments || 0 : 0}</span>`;
  $('#bFav').innerHTML = t ? favIcon(t) : ic('r-bookmark'); $('#bFav').classList.toggle('on', !!(t && t.fav));
  if (t) {
    $('#pCover').src = t.img || ph(t.title); $('#pTitle').textContent = t.title; $('#pArtist').textContent = t.artist;
    const f = $('#bFollow'), fl = follows.has(t.userId); f.hidden = !(t.userId && me && t.userId !== me.id);
    f.innerHTML = ic(fl ? 'user-check' : 'user-plus') + `<span>${tx(fl ? 'btnFollowing' : 'btnFollow')}</span>`;
  }
  paintNP();
}
function fillQueue(box) {
  box.textContent = '';
  Q.forEach((t, i) => { if (i < qi) return; const r = mk('div', null, 'qi' + (i === qi ? ' now' : '')), im = mk('img'), d = mk('div');
    im.src = t.img || ph(t.title); d.append(mk('b', (i === qi ? '▶ ' : '') + t.title), mk('small', t.artist)); r.append(im, d);
    r.onclick = () => { qi = i; startTrack(t); if (Q.length - qi < 6) more(); }; box.append(r); });
  if (fetching || Q.length - qi < 2) box.append(mk('p', tx('queueNote'), 'note'));
}
function renderQueue() { fillQueue($('#qlist')); if (!$('#np').classList.contains('hidden') && npTab === 'q') fillQueue($('#npQ')); }
function startTrack(t) {
  if (lockGateFor(t)) return;
  cur = t; played.add(t.id); au.src = t.src; au.play().catch(() => {}); paintPlayer(); renderQueue();
  bump('a', t.artist); bump('g', t.genre);
  if (!qSeen && innerWidth > 1100) { qSeen = true; document.body.classList.add('qopen'); }
  if (t.ext && t.likes === undefined) srv('/api/stats?keys=' + t.id).then(s => { Object.assign(t, { likes: 0, liked: false, plays: 0, comments: 0, fav: false }, s[t.id]); paintPlayer(); }).catch(() => {});
  if (t.id && !me.guest) srv('/api/play/' + t.id, { method: 'POST', ...metaOf(t) }).then(d => { t.plays = d.plays; t.onPlays && t.onPlays(d.plays); }).catch(() => {});
  if (!$('#np').classList.contains('hidden')) loadComments();
}
function play(t, ctx) {
  played.clear();
  if (ctx && ctx.includes(t)) { Q = ctx.slice(); qi = Q.indexOf(t); } else { Q = [t]; qi = 0; }
  startTrack(t); if (Q.length - qi < 6) more();
}
async function more() {
  if (fetching || !cur) return; fetching = true; renderQueue(); const base = cur;
  try {
    const q1 = base.artist, q2 = pickQ(true);
    const r = await Promise.allSettled([itunes(q1), audius(q1), community(q1), itunes(q2), audius(q2)]);
    const seen = new Set(Q.map(x => x.id)), ok = i => (r[i].value || []).filter(x => x.src && !seen.has(x.id));
    const sim = [...ok(0), ...ok(1), ...ok(2)], dif = [...ok(3), ...ok(4)], add = [];
    while ((sim.length || dif.length) && add.length < 16) {
      for (let k = 0; k < 2 && sim.length; k++) { const x = sim.shift(); if (!seen.has(x.id)) { seen.add(x.id); add.push(x); } }
      if (dif.length) { const x = dif.shift(); if (!seen.has(x.id)) { seen.add(x.id); add.push(x); } }
    }
    if (Q.includes(base)) Q.push(...add);
  } catch {} finally { fetching = false; renderQueue(); }
}
function next(auto) {
  if (!Q.length) return;
  if (rep && auto) { au.currentTime = 0; au.play(); return; }
  let n = -1;
  if (shuf) { const c = Q.map((_, i) => i).filter(i => i !== qi && !played.has(Q[i].id)); if (c.length) n = c[Math.random() * c.length | 0]; }
  else if (qi + 1 < Q.length) n = qi + 1;
  if (n < 0) { more().then(() => { if (Q.length > qi + 1) next(); }); return; }
  qi = n; startTrack(Q[qi]); if (Q.length - qi < 6) more();
}
function prev() { if (au.currentTime > 3 || qi <= 0) { au.currentTime = 0; return; } qi--; startTrack(Q[qi]); }
const togglePlay = () => cur ? (au.paused ? au.play() : au.pause()) : toast(tx('selectPlayer'));
const seekTo = v => { if (au.duration) au.currentTime = v / 1000 * au.duration; };
['play', 'pause'].forEach(e => au.addEventListener(e, paintPlayer));
au.addEventListener('timeupdate', () => { const c = fmt(au.currentTime), v = au.duration ? au.currentTime / au.duration * 1000 : 0; $('#tCur').textContent = c; $('#seek').value = v; $('#npCur').textContent = c; $('#npSeek').value = v; });
au.addEventListener('loadedmetadata', () => { $('#tDur').textContent = fmt(au.duration); $('#npDur').textContent = fmt(au.duration); });
au.addEventListener('ended', () => { if (adTryAfterTrack()) return; next(true); });
au.addEventListener('error', () => { if (cur && au.src) { toast(tx('cantPlay')); next(true); } });
$('#bPlay').onclick = togglePlay; $('#seek').oninput = e => seekTo(e.target.value);
$('#bNext').onclick = () => next(); $('#bPrev').onclick = prev;
const toggleShuf = () => { shuf = !shuf; paintPlayer(); toast(shuf ? tx('shuffleOn') : tx('shuffleOff')); };
const toggleRep = () => { rep = !rep; paintPlayer(); toast(rep ? tx('repeatOn') : tx('repeatOff')); };
$('#bShuf').onclick = toggleShuf; $('#bRep').onclick = toggleRep;
$('#bLike').onclick = () => cur && act('like', cur); $('#bFav').onclick = () => cur && act('fav', cur);
$('#bFollow').onclick = () => cur && toggleFollow(cur.userId, cur.artist);
$('#bStory').onclick = () => cur && addStory(cur);
$('#bComm').onclick = () => openNP('c'); $('#plLeft').onclick = () => openNP('c');
$('#bQ').onclick = () => document.body.classList.toggle('qopen'); $('#qx').onclick = () => document.body.classList.remove('qopen');

/* ---------- Büyük oynatıcı: Şimdi çalıyor + yorumlar ---------- */
let npTab = 'c', cmts = [], npRAF = 0; const npT0 = performance.now();
function setTab(t) {
  npTab = t; document.querySelectorAll('.npTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $('#npCP').classList.toggle('hidden', t !== 'c'); $('#npQ').classList.toggle('hidden', t !== 'q'); if (t === 'q') fillQueue($('#npQ'));
}
function openNP(tab) {
  if (!cur) return toast(tx('selectPlayer'));
  $('#np').classList.remove('hidden'); document.body.style.overflow = 'hidden'; setTab(tab || 'c'); paintNP(); loadComments();
  cancelAnimationFrame(npRAF); npRAF = requestAnimationFrame(drawNP);
}
function closeNP() { $('#np').classList.add('hidden'); document.body.style.overflow = ''; cancelAnimationFrame(npRAF); }
function paintNP() {
  if ($('#np').classList.contains('hidden') || !cur) return; const t = cur, img = t.img || ph(t.title);
  if ($('#npImg').dataset.s !== img) { $('#npImg').dataset.s = img; $('#npImg').src = img; $('#npBg').style.backgroundImage = `url("${img.replace(/"/g, '')}")`; }
  $('#npTitle').textContent = t.title; $('#npArtist').textContent = t.artist; $('#npPlay').innerHTML = ic(au.paused ? 'play' : 'pause');
  $('#npShuf').classList.toggle('on', shuf); $('#npRep').classList.toggle('on', rep);
  // Gösterge: altta sadece Beğeni + Yorum + Paylaş; kalan eylemler iç tarafa (yan panel) taşınır
  $('#npLike').innerHTML = likeIcon(t) + `<span>${t.likes || 0}</span>`; $('#npLike').classList.toggle('on', !!t.liked);
  $('#npComm').innerHTML = ic('r-comment') + `<span>${t.comments || 0}</span>`;
  $('#npShare').innerHTML = ic('share-nodes') + `<span>${tx('btnShare')}</span>`; $('#npShare').hidden = !!t.ext;
  paintNPSide();
}
function drawNP() {
  const cv = $('#npCv'), S = Math.max(2, Math.round(cv.getBoundingClientRect().width)), dpr = Math.min(devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(S * dpr)) { cv.width = Math.round(S * dpr); cv.height = Math.round(S * dpr); }
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, S, S);
  const t = (performance.now() - npT0) / 1000, on = !au.paused, N = 72, c = S / 2, art = S / 1.5, r0 = art / 2 * 1.13, maxL = c - r0 - 3, beat = on ? Math.exp(-((au.currentTime || t) % .5) * 5) : 0; let sum = 0;
  x.lineCap = 'round'; x.lineWidth = Math.max(3, S / 120); x.shadowBlur = 14;
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2 - Math.PI / 2, lv = on ? Math.max(.05, Math.min(1, .16 + .5 * beat * (.5 + .5 * Math.sin(i * .7 + t * 4)) + .24 * Math.pow(Math.sin(t * 5 + i * .36), 2))) : .05;
    sum += lv; const col = `hsl(${(i / N * 360 + t * 55) % 360},95%,62%)`, l = 5 + lv * maxL;
    x.strokeStyle = col; x.shadowColor = col; x.beginPath(); x.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); x.lineTo(c + Math.cos(a) * (r0 + l), c + Math.sin(a) * (r0 + l)); x.stroke();
  }
  $('#npImg').style.transform = `scale(${1 + .035 * (sum / N)})`;
  npRAF = requestAnimationFrame(drawNP);
}
async function loadComments() {
  const t = cur; if (!t) return; let l = []; try { l = await srv('/api/comments/' + t.id); } catch {}
  if (cur !== t) return; cmts = l; t.comments = l.length; renderComments(); paintPlayer(); t.repaint && t.repaint();
}
function renderComments() {
  const box = $('#npList'); box.textContent = ''; if (!cmts.length) { box.append(mk('p', tx('noComments'), 'npEmpty')); return; }
  const owner = cur && cur.userId;
  cmts.forEach(c => {
    const row = mk('div', null, 'cmt'), hue = hueOf(c.user.name), av = mk('div', c.user.avatar ? '' : c.user.name[0].toUpperCase(), 'cav');
    av.style.background = c.user.avatar ? `url("${c.user.avatar}") center/cover` : `linear-gradient(135deg,hsl(${hue},85%,58%),hsl(${(hue + 50) % 360},85%,46%))`; av.style.boxShadow = `0 0 0 2px #0b0b12,0 0 0 4px hsl(${hue},85%,60%)`;
    const bd = mk('div', null, 'cbd'), hd = mk('div'); bd.style.background = `hsla(${hue},85%,60%,.16)`; hd.append(mk('span', c.user.name, 'cn'), mk('span', rel(c.at), 'ct'));
    const ac = mk('div', null, 'cact'), lk = icBtn(c.liked ? 'heart' : 'r-heart', String(c.likes), 'cl' + (c.liked ? ' on' : '') + (c._pop ? ' pop' : '')); c._pop = false;
    lk.onclick = async () => { if (me.guest) return needLogin(tx('loginToComment')); try { const d = await srv('/api/commentlike/' + c.id, { method: 'POST' }); c.liked = d.liked; c.likes = d.likes; c._pop = d.liked; renderComments(); } catch (x) { toast(x.message); } };
    ac.append(lk);
    if (!me.guest && (me.id === c.user.id || me.id === owner)) { const dl = icBtn('trash', '', 'cd', async () => { try { await srv('/api/comment/' + c.id, { method: 'DELETE' }); cmts = cmts.filter(z => z !== c); cur.comments = cmts.length; renderComments(); paintPlayer(); cur.repaint && cur.repaint(); toast(tx('commentDeleted')); } catch (x) { toast(x.message); } }); dl.title = tx('btnDelete'); ac.append(dl); }
    bd.append(hd, mk('p', c.text), ac); row.append(av, bd); box.append(row);
  });
}
$('#npForm').onsubmit = async e => {
  e.preventDefault(); if (me.guest) return needLogin(tx('loginToComment')); const inp = $('#npInput'), v = inp.value.trim(); if (!v || !cur) return;
  try { const c = await srv('/api/comments/' + cur.id, { method: 'POST', json: { text: v, ...(cur.ext ? metaOf(cur).json : {}) } });
    inp.value = ''; cmts.unshift(c); cur.comments = cmts.length; renderComments(); paintPlayer(); cur.repaint && cur.repaint(); $('#npList').scrollTop = 0; } catch (x) { toast(x.message); }
};
['🔥', '❤️', '😍', '👏', '😂', '🎧', '🙌', '💯'].forEach(em => { const b = mk('button', em); b.type = 'button'; b.onclick = () => { $('#npInput').value += em; $('#npInput').focus(); }; $('#npEmo').append(b); });
document.querySelectorAll('.npTabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
$('#npClose').onclick = closeNP; $('#npPlay').onclick = togglePlay; $('#npPrev').onclick = prev; $('#npNext').onclick = () => next();
$('#npShuf').onclick = toggleShuf; $('#npRep').onclick = toggleRep; $('#npSeek').oninput = e => seekTo(e.target.value);
$('#npLike').onclick = () => cur && act('like', cur);
$('#npComm').onclick = () => { setTab('c'); $('#npInput').focus(); }; $('#npShare').onclick = () => cur && !cur.ext && share('#/t/' + cur.id, cur.title + ' - ' + cur.artist);

/* Yan panel içine taşınan eylemler: Kaydet, Story, Takip Et + Albüm seçici */
let npAlbOpen = false;
async function paintNPSide() {
  const t = cur; const side = $('#npActSide'); const ab = $('#npAlbs'); if (!side || !t) return;
  side.textContent = ''; ab.textContent = '';
  const favB = icBtn(t.fav ? 'bookmark' : 'r-bookmark', plain(t.fav ? 'saved' : 'save2'), 'nps', () => act('fav', t));
  favB.classList.toggle('on', !!t.fav);
  side.append(favB, icBtn('book-open', tx('btnStory'), 'nps', () => addStory(t)));
  const fl = follows.has(t.userId);
  if (t.userId && me && t.userId !== me.id) side.append(icBtn(fl ? 'user-check' : 'user-plus', tx(fl ? 'btnFollowing' : 'btnFollow'), 'nps', () => toggleFollow(t.userId, t.artist)));
  const addB = icBtn('table-cells', tx('addToAlbum'), 'nps', () => { npAlbOpen = !npAlbOpen; if (npAlbOpen) paintNpAlbPicker(); else ab.textContent = ''; });
  addB.title = tx('addToAlbum'); side.append(addB);
}
async function paintNpAlbPicker() {
  const ab = $('#npAlbs'); if (!ab || !cur) return; ab.textContent = '';
  ab.append(mk('small', tx('addToAlbum'), 'npAlbT'));
  let albs = []; try { albs = await srv('/api/albums').catch(() => []); } catch {}
  albs = albs.filter(a => a.userId === me.id);
  if (!albs.length) { ab.append(mk('p', tx('albumEmpty'), 'nempty')); return; }
  const list = mk('div', null, 'npAlbList');
  albs.forEach(a => {
    const r = mk('button', null, 'npAlbItem');
    const has = (a.trackIds || []).includes(cur.id);
    if (has) r.classList.add('on');
    const cov = mk('span', null, 'npAlbCov'); if (a.cover) cov.style.backgroundImage = `url("${a.cover}")`; else cov.innerHTML = ic('music');
    r.append(cov, mk('span', a.title, 'npAlbTx'));
    if (has) { const ck = mk('i', null, 'icCheck'); ck.innerHTML = ic('check'); r.append(ck); }
    r.onclick = async ev => {
      ev.stopPropagation();
      try {
        if (has) await srv(`/api/albums/${a.id}/tracks/${cur.id}`, { method: 'DELETE' });
        else await srv(`/api/albums/${a.id}/tracks`, { method: 'POST', json: { trackId: cur.id } });
        paintNpAlbPicker();
      } catch (x) { toast(x.message); }
    };
    list.append(r);
  });
  ab.append(list);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#np').classList.contains('hidden') && $('#sv').classList.contains('hidden')) closeNP(); });

/* ---------- Kartlar ve eylem çubuğu ---------- */
const trk = t => ({ id: t.id, title: t.title, artist: t.artist, img: t.cover, src: t.src, userId: t.userId, likes: t.likes, liked: t.liked, plays: t.plays, comments: t.comments, fav: t.fav, genre: t.genre, ext: !!t.ext, tag: t.ext ? t.tag : 'TOPLULUK' });
function actionBar(t, o = {}) {
  const bar = mk('div', null, 'abar'), B = (icon, cls, on, title) => { const b = mk('button', null, 'ab ' + cls); if (icon) b.innerHTML = icon; if (title) b.title = title; b.onclick = ev => { ev.stopPropagation(); on(); }; bar.append(b); return b; };
  // Sadece Like, Yorum ve Paylaş butonları kart üzerinde gözükür
  const lk = B('', 'lk', () => act('like', t)), cm = B('', 'cm', () => { play(t, o.ctx); openNP('c'); }), sh = B(ic('share-nodes'), 'sh', () => share('#/t/' + t.id, t.title + ' - ' + t.artist), tx('btnShare'));
  if (t.ext) sh.hidden = true;
  const pl = mk('span', null, 'pc'); bar.append(pl);
  t.onPlays = n => { pl.innerHTML = ic('play') + (n || 0); };
  t.repaint = () => { lk.innerHTML = likeIcon(t) + `<span>${t.likes || 0}</span>`; lk.classList.toggle('on', !!t.liked); cm.innerHTML = ic('r-comment') + `<span>${t.comments || 0}</span>`; t.onPlays(t.plays); };
  t.repaint(); return bar;
}
function card(t, o = {}) {
  const c = mk('div', null, 'card'), img = mk('img'); img.src = t.img || ph(t.title); img.loading = 'lazy'; c.append(img);
  if (t.tag) c.append(mk('em', t.tag));
  const s = mk('small', t.artist); if (t.userId) { s.className = 'link'; s.onclick = ev => { ev.stopPropagation(); location.hash = '#/u/' + t.userId; }; }
  c.append(mk('b', t.title), s); c.dataset.id = t.id || '';
  if (t.id) c.append(actionBar(t, { ctx: o.ctx, onFav: o.onFav, own: !me.guest && t.userId === me.id }));
  c.onclick = () => play(t, o.ctx); return c;
}
async function favs() {
  const box = $('#favs'); box.textContent = tx('loading');
  try {
    // Kaydedilenler bölümü ÖZELDIR: sadece kendi kaydedilen müziklerin + kendi albümlerin
    const [l, albs] = await Promise.all([srv('/api/favs').catch(() => []), srv('/api/albums').catch(() => [])]);
    box.textContent = '';
    box.append(mk('h2', plain('favTitle'), 'sec'), mk('p', tx('favSub'), 'note'));
    const items = l.map(trk), g = mk('div', null, 'grid'); items.forEach(t => g.append(card(t, { ctx: items, onFav: favs })));
    box.append(items.length ? g : mk('p', tx('noFav')));
    // Kaydedilenler içine albümler (kendi albümler) Spotify kutuphanesi satırları olarak eklenir
    const myAlbs = albs.filter(a => a.userId === me.id);
    if (myAlbs.length) {
      box.append(mk('h2', tx('albums'), 'sec'));
      const al = mk('div', null, 'albList'); myAlbs.forEach(a => al.append(albCard(a, true))); box.append(al);
    }
  } catch (x) { box.textContent = ''; toast(x.message); }
}

/* ---------- Kabinet: Instagram tarzı profil ---------- */
function tile(t, o = {}) {
  const w = mk('div', null, 'tileWrap'), c = mk('div', null, 'tile'), im = mk('img'), ov = mk('div', null, 'tov');
  im.src = t.img || ph(t.title); im.loading = 'lazy';
  ov.innerHTML = `<span>${ic('heart')}${t.likes || 0}</span><span>${ic('comment')}${t.comments || 0}</span><span>${ic('play')}${t.plays || 0}</span>`;
  c.append(im, ov, mk('div', t.title, 'ttl')); c.onclick = () => play(t, o.ctx); w.dataset.id = t.id || ''; w.append(c);
  if (t.id) w.append(actionBar(t, { ctx: o.ctx, onFav: o.onFav, own: !!o.own, hideStory: !!o.own }));
  if (o.own && o.onDelete) {
    const pr = mk('div', null, 'pills');
    pr.append(icBtn('book-open', tx('btnStory'), 'pill story', () => addStory(t)), icBtn('trash', tx('btnDelete'), 'pill danger', async () => {
      if (!(await askConfirm(tx('deleteConfirm'), tx('btnDelete')))) return;
      try { await srv('/api/tracks/' + t.id, { method: 'DELETE' }); toast(tx('deleteDone')); o.onDelete(); } catch (x) { toast(x.message); } }));
    w.append(pr);
  }
  return w;
}
async function profile(uid, hl) {
  const box = $('#profile'); box.textContent = tx('loading');
  let d, sgAll = []; try { [d, sgAll] = await Promise.all([srv('/api/user/' + uid), srv('/api/stories').catch(() => [])]); } catch (x) { box.textContent = ''; toast(x.message); return; }
  const u = d.user, own = !me.guest && me.id === u.id, gi = sgAll.findIndex(g => g.user.id === u.id);
  const likes = d.tracks.reduce((a, t) => a + t.likes, 0), plays = d.tracks.reduce((a, t) => a + t.plays, 0);
  box.textContent = ''; const ig = mk('div', null, 'ig'), top = mk('div', null, 'igTop');
  const ring = mk('div', null, 'igRing' + (gi >= 0 ? ' has' : '')), av = mk('div', u.avatar ? '' : u.name[0].toUpperCase(), 'igAv'); av.style.backgroundImage = `url("${u.avatar || ph(u.name)}")`; ring.append(av);
  if (gi >= 0) { ring.style.cursor = 'pointer'; ring.onclick = () => { SG = sgAll; openStory(gi); }; }
  const info = mk('div', null, 'igInfo'), r1 = mk('div', null, 'igRow1');
  const h2 = mk('h2', u.name); if (u.tick) h2.append(tickEl(u.tick)); r1.append(h2);
  // Kullanıcı adı (handle) üstüne/ustalık: profilde isim altında gösterilir
  if (u.handle) { const hd = mk('small', u.handle, 'igHandle'); r1.append(hd); }
  if (!own && (u.status === 'online' || u.status === 'dnd')) {
    const sd = document.createElement('span');
    sd.style.cssText = `display:inline-block;width:10px;height:10px;border-radius:50%;margin-inline-start:8px;vertical-align:2px;background:${u.status === 'online' ? '#22c55e' : '#ef4444'}`;
    sd.title = u.status === 'online' ? tx('onNow') : tx('dndNow');
    r1.append(sd);
  }
  if (own) { const g = icBtn('gear', '', 'igGear', () => openMore()); g.title = tx('menuMore'); r1.append(g); }
  // TikTok tarzı: takipçi / takip sayıları TIKLANINCA tam sayfa liste açılır; profilin altına sekme olarak DURMAZ
  const stats = mk('div', null, 'igStats');
  const st = (n, label, go) => { const s = mk('span', null, 'stItem'); s.append(mk('b', String(n)), ' ' + label); if (go) { s.classList.add('link'); s.title = go; s.onclick = () => location.hash = go; } stats.append(s); };
  st(d.tracks.length, tx('tracks'));
  st(d.followers, tx('followers'), '#/flist/' + uid + '/followers');
  st(d.followingCount || 0, tx('statFollowing'), '#/flist/' + uid + '/following');
  const sub = mk('div', null, 'igSub'); sub.innerHTML = `<span>${ic('heart')} ${likes}</span><span>${ic('headphones')} ${plays}</span>`;
  info.append(r1, stats, sub); top.append(ring, info);
  const bio = u.bio || (own ? tx('noBio') : ''), btns = mk('div', null, 'igBtns');
  if (own) btns.append(icBtn('pen-to-square', tx('btnEditProfile'), 'pill', openEdit));
  else { const fb = mk('button', null, 'pill'), pB = () => { const f = follows.has(uid); fb.innerHTML = ic(f ? 'user-check' : 'user-plus') + `<span>${tx(f ? 'btnFollowing' : 'btnFollow')}</span>`; }; pB();
    fb.onclick = async () => { const r = await toggleFollow(uid, u.name); if (r) { d.followers = r.followers; pB(); profile(uid, hl); } }; btns.append(fb); }
  btns.append(icBtn('share-nodes', tx('btnShare'), 'pill', () => share('#/u/' + uid, u.name + ' - AykhaannMusic')));
  const hlRow = mk('div', null, 'igHl');
  if (own) { const nb = mk('button', null, 'hl'), c = mk('span', null, 'hlc'); c.innerHTML = ic('plus'); nb.append(c, tx('newCircle')); nb.onclick = () => $('#upDlg').showModal(); hlRow.append(nb); }
  if (gi >= 0) sgAll[gi].items.forEach((it, k) => { const b = mk('button', null, 'hl has'), c = mk('span', null, 'hlc'); c.style.backgroundImage = `url("${(it.track.cover || ph(it.track.title)).replace(/"/g, '')}")`; b.append(c, it.track.title.slice(0, 12)); b.onclick = () => { SG = sgAll; openStory(gi, k); }; hlRow.append(b); });
  const tabs = mk('div', null, 'igTabs'), grid = mk('div', null, 'igGrid');
  const show = async tab => {
    tabs.querySelectorAll('.igTab').forEach(b => b.classList.toggle('on', b.dataset.t === tab)); grid.textContent = '';
    let list = d.tracks, saved = false;
    if (tab === 's') { saved = true; try { list = await srv('/api/favs'); } catch { list = []; } }
    if (tab === 'a') {
      grid.className = 'albumGrid';
      (d.albums || []).forEach(a => grid.append(albCard(a)));
      if (!(d.albums || []).length) grid.append(mk('p', tx('albumEmpty'), 'nempty'));
      return;
    }
    grid.className = 'igGrid';
    const items = list.map(trk); items.forEach(t => grid.append(tile(t, { ctx: items, own: own && !saved && !t.ext, onDelete: () => profile(uid), onFav: saved ? () => show('s') : undefined })));
    if (!items.length) grid.append(mk('p', saved ? tx('noFav') : (own ? tx('noTracks') : tx('noTracksOther'))));
    if (hl && !saved) { const c = grid.querySelector(`[data-id="${hl}"]`); if (c) { c.classList.add('hl'); c.scrollIntoView({ block: 'center' }); toast(tx('sharedHere')); hl = null; } }
  };
  // Takipçi satırı: kullanıcı adı, durum noktası ve Takip Et / Takip Ediliyor butonu ile
  const followRow = u => userRow(u, false);
  const tb = (icon, key, t) => { const b = icBtn(icon, tx(key), 'igTab'); b.dataset.t = t; b.onclick = () => show(t); tabs.append(b); };
  tb('table-cells', 'tabTracks', 'm');
  if ((d.albums || []).length) tb('music', 'albums', 'a');
  if (own) tb('bookmark', 'menuSaved', 's');
  ig.append(top); if (bio) ig.append(mk('p', bio, 'igBio')); ig.append(btns, hlRow, tabs, grid); box.append(ig); show('m');
}
function openEdit() { $('#epName').value = me.name; $('#epBio').value = me.bio || ''; $('#epErr').textContent = ''; $('#epDlg').showModal(); }
$('#epCancel').onclick = () => $('#epDlg').close();
$('#epForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    let d = await srv('/api/profile', { method: 'POST', json: { name: $('#epName').value, bio: $('#epBio').value } });
    const f = $('#epAvatar').files[0]; if (f) d = await srv('/api/avatar?ext=' + f.name.split('.').pop().toLowerCase(), { method: 'POST', body: f });
    me = d.user; $('#who').textContent = me.name; $('#epDlg').close(); e.target.reset(); toast(tx('profileUpdated')); profile(me.id);
  } catch (x) { $('#epErr').textContent = x.message; }
});

/* ---------- Yükleme penceresi ---------- */
function fillGenres() { const s = $('#upGenre'), v = s.value; s.textContent = ''; GENRES.slice(1).forEach((g, i) => s.append(new Option(tx('genres')[i + 1], g))); if (v) s.value = v; }
fillGenres();
$('#upCancel').onclick = () => $('#upDlg').close();
$('#upForm').addEventListener('submit', async e => {
  e.preventDefault(); const f = $('#upFile').files[0], c = $('#upCover').files[0], ext = n => n.split('.').pop().toLowerCase();
  $('#upBtn').disabled = true; $('#upBtn').textContent = tx('uploading'); $('#upErr').textContent = '';
  try {
    const t = await srv(`/api/upload?title=${encodeURIComponent($('#upTitle').value.trim())}&genre=${encodeURIComponent($('#upGenre').value)}&age=${encodeURIComponent($('#upAge').value)}&ext=${ext(f.name)}`, { method: 'POST', body: f });
    if (c) await srv(`/api/cover/${t.id}?ext=${ext(c.name)}`, { method: 'POST', body: c });
    $('#upDlg').close(); e.target.reset(); toast(tx('uploadDone')); profile(me.id);
  } catch (x) { $('#upErr').textContent = x.message; }
  $('#upBtn').disabled = false; $('#upBtn').textContent = tx('uploadBtn');
});

/* ---------- Ana sayfa: kapak alanı + Popüler müzikler ---------- */
function rebuildChips() {
  if (typeof fillGenres === 'function') fillGenres();
  const chips = $('#chips'); if (!chips) return; const q = ($('#q').value || '').trim(), on = q ? GENRES.indexOf(q) : 0;
  chips.textContent = ''; tx('genres').forEach((g, i) => { const b = mk('button', g); b.classList.toggle('on', i === on);
    b.onclick = () => { if (i > 0) bump('g', GENRES[i]); go(i === 0 ? '' : GENRES[i]); }; chips.append(b); });
}
rebuildChips();
function go(q) { $('#q').value = q; /^#\/([ut]\/|fav)/.test(location.hash) ? location.hash = '#/' : load(q); }
async function audius(q) {
  const p = q ? `/tracks/search?query=${encodeURIComponent(q)}&limit=30` : '/tracks/trending?limit=30';
  const d = (await (await fetch(`${API}${p}&app_name=${APP}`)).json()).data || [];
  return d.filter(t => /^\w{1,40}$/.test(t.id)).map(t => ({ id: 'a_' + t.id, ext: true, title: t.title, artist: t.user.name, img: t.artwork?.['480x480'] || '', src: `${API}/tracks/${t.id}/stream?app_name=${APP}`, tag: 'TAM' }));
}
async function itunes(q) {
  const d = (await (await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q || 'top hits')}&media=music&entity=song&limit=40`)).json()).results || [];
  return d.filter(t => t.previewUrl && t.trackId).map(t => ({ id: 'i_' + t.trackId, ext: true, title: t.trackName, artist: t.artistName, img: (t.artworkUrl100 || '').replace('100x100', '400x400'), src: t.previewUrl, tag: '30 SN' }));
}
async function community(q) {
  const l = q.toLowerCase(), d = await srv('/api/tracks');
  return d.filter(t => !q || [t.title, t.artist, t.genre].some(x => (x || '').toLowerCase().includes(l))).map(trk);
}
function hero(t, personal) {
  const h = $('#hero'); h.classList.remove('hidden'); h.textContent = '';
  const bg = mk('div', null, 'bg'), box = mk('div', null, 'hbox'), img = (t.img || ph(t.title)).replace('400x400', '600x600').replace(/"/g, '');
  bg.style.backgroundImage = `url("${img}")`;
  const b1 = icBtn('play', tx('listenNow').replace('▶ ', ''), 'hbtn red', () => play(t)), b2 = mk('button', tx('otherTracks'), 'hbtn'); b2.onclick = () => $('#title').scrollIntoView({ behavior: 'smooth' });
  const meta = mk('p', null, 'hmeta'); meta.innerHTML = `${ic('heart')} ${t.likes || 0} &nbsp;·&nbsp; ${ic('play')} ${t.plays || 0} ${tx('listeners')} &nbsp;·&nbsp; ${t.tag}`;
  box.append(mk('span', personal ? tx('personalBadge') : tx('featuredBadge'), 'badge'), mk('h1', t.title), meta, mk('p', tx('heroDesc').replace('{a}', t.artist), 'hdesc'), b1, b2);
  h.append(bg, box);
}
async function load(q = '') {
  const searching = !!q;
  document.querySelectorAll('#chips button').forEach((b, i) => b.classList.toggle('on', i === (q ? GENRES.indexOf(q) : 0)));
  $('#stories').classList.toggle('hidden', searching); if (!searching) loadStories();
  // Arama yapınca tüm kategoriler (chips) gizlenir; onun yerine TikTok tarzı sekmeler gelir
  $('#chips').classList.toggle('hidden', searching);
  $('#hero').classList.add('hidden');
  $('#searchRes').classList.toggle('hidden', !searching);
  $('#grid').classList.toggle('hidden', searching);
  if (searching) { $('#title').textContent = `"${q}" ${tx('resultsFor')}`; $('#note').textContent = ''; return buildSearchTabs(q); }
  const query = pickQ(), personal = hasTaste();
  $('#title').textContent = tx('trending');
  $('#note').textContent = `${tx('todayFor')} ${query}`;
  mountCatRefresh();
  $('#grid').textContent = tx('loading');
  const [c, a, i] = await Promise.allSettled([community(q), audius(query), itunes(query)]);
  const A = a.value || [], I = i.value || [], all = [...(c.value || [])];
  for (let k = 0; k < Math.max(A.length, I.length); k++) { if (I[k]) all.push(I[k]); if (A[k]) all.push(A[k]); }
  const ext = all.filter(t => t.ext);
  if (ext.length) { const st = await srv('/api/stats?keys=' + ext.map(t => t.id).join(',')).catch(() => ({})); ext.forEach(t => Object.assign(t, { likes: 0, liked: false, plays: 0, comments: 0, fav: false }, st[t.id])); }
  if (!q) { const withImg = all.filter(t => t.img), pool = (withImg.length ? withImg : all).slice(0, 14); if (pool.length) hero(pool[Math.random() * pool.length | 0], personal); }
  $('#grid').textContent = ''; all.forEach(t => $('#grid').append(card(t)));
  if (!all.length) $('#grid').textContent = tx('noResult');
}

/* ---------- Arama sekmeleri: TikTok tarzı (Hepsi / Şarkılar / Sanatçılar / Kullanıcılar) ---------- */
let stTab = 'all', stData = { all: [], songs: [], artists: [], users: [] }, stBusy = false;
async function buildSearchTabs(q) {
  stBusy = true; stTab = 'all';
  const tabs = $('#stTabs'), pane = $('#stPane');
  tabs.textContent = '';
  const mkTab = (k, label) => { const b = mk('button', label, k === 'all' ? 'on' : ''); b.dataset.k = k; b.onclick = () => { stTab = k; tabs.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.k === k)); renderStPane(); }; tabs.append(b); };
  mkTab('all', tx('stAll')); mkTab('songs', tx('stSongs')); mkTab('artists', tx('stArtists')); mkTab('users', tx('stUsers'));
  pane.textContent = tx('loading');
  try {
    const [sr] = await Promise.allSettled([srv('/api/search?q=' + encodeURIComponent(q))]);
    const s = sr.value || { tracks: [], artists: [], users: [] };
    const local = s.tracks.map(trk);
    const [a, it] = await Promise.allSettled([audius(q), itunes(q)]);
    const ext = [...(it.value || []), ...(a.value || [])];
    if (ext.length) { const st = await srv('/api/stats?keys=' + ext.map(t => t.id).join(',')).catch(() => ({})); ext.forEach(t => Object.assign(t, { likes: 0, liked: false, plays: 0, comments: 0, fav: false }, st[t.id])); }
    stData = { all: [...local, ...ext], songs: local, artists: s.artists, users: s.users };
    stBusy = false; renderStPane();
  } catch { pane.textContent = tx('noResult'); stBusy = false; }
}
function renderStPane() {
  const pane = $('#stPane'); pane.textContent = '';
  if (stBusy) { pane.append(mk('p', tx('loading'), 'note')); return; }
  if (stTab === 'all' || stTab === 'songs') {
    const list = stTab === 'all' ? stData.all : stData.songs;
    const g = mk('div', null, 'grid');
    list.forEach(t => g.append(card(t, { ctx: list })));
    if (!list.length) g.append(mk('p', stTab === 'all' ? tx('noResult') : tx('stSongsEmpty'), 'nempty'));
    pane.append(g);
  } else if (stTab === 'artists') {
    const box = mk('div', null, 'uList');
    stData.artists.forEach(u => box.append(userRow(u, true)));
    if (!stData.artists.length) box.append(mk('p', tx('stArtistsEmpty'), 'nempty'));
    pane.append(box);
  } else {
    const box = mk('div', null, 'uList');
    stData.users.forEach(u => box.append(userRow(u, false)));
    if (!stData.users.length) box.append(mk('p', tx('stUsersEmpty'), 'nempty'));
    pane.append(box);
  }
}
function userRow(u, artist) {
  const r = mk('div', null, 'uRow');
  const av = mk('span', u.avatar ? '' : (u.name || '?')[0].toUpperCase(), 'mini');
  av.style.background = u.avatar ? `url("${u.avatar}") center/cover` : `linear-gradient(135deg,hsl(${hueOf(u.name)},75%,55%),hsl(${(hueOf(u.name)+60)%360},75%,40%))`;
  r.append(av);
  const d = mk('div', null, 'uInfo');
  const nm = mk('b', u.name); if (u.tick) nm.append(tickEl(u.tick));
  const hnd = u.handle || ''; if (hnd && hnd !== '@' + (u.name || '').toLowerCase()) d.append(mk('small', hnd, 'uh'));
  d.append(nm);
  if (!artist && u.musicCount === 0) d.append(mk('em', tx('noMusicYet'), 'noM'));
  r.append(d);
  if (me && !me.guest && u.id !== me.id) {
    const f = icBtn(follows.has(u.id) ? 'user-check' : 'user-plus', tx(follows.has(u.id) ? 'btnFollowing' : 'btnFollow'), 'pill small', () => toggleFollow(u.id, u.name));
    r.append(f);
  }
  if (u.status === 'online' || u.status === 'dnd') r.append(mk('i', null, 'udot ' + (u.status === 'dnd' ? 'dnd' : 'on')));
  r.onclick = () => location.hash = '#/u/' + u.id;
  return r;
}
let timer; $('#q').oninput = e => { clearTimeout(timer); timer = setTimeout(() => go(e.target.value.trim()), 400); };

/* ---------- Story'ler ---------- */
let SG = [], sg = 0, si = 0, sT0 = 0, sRAF = 0, sCur = null, sAC = null, sAN = null, sBuf = null, sImg = new Image(), sLvl = 0;
const SDUR = 15000;
async function loadStories() {
  const bar = $('#stories'); if (!bar) return;
  try { SG = await srv('/api/stories'); } catch { SG = []; }
  bar.textContent = '';
  const add = mk('button', null, 'stb add'), sp = mk('span', null, 'stav'); sp.innerHTML = ic('plus'); add.append(sp, mk('small', tx('storyYou')));
  add.onclick = () => me.guest ? needLogin(tx('storyNeedLogin')) : toast(tx('storyHow')); bar.append(add);
  SG.forEach((g, i) => { const b = mk('button', null, 'stb'), av = mk('span', g.user.avatar ? '' : g.user.name[0].toUpperCase(), 'stav ring');
    av.style.background = `url("${g.user.avatar || ph(g.user.name)}") center/cover`; b.append(av, mk('small', g.user.name)); b.onclick = () => openStory(i); bar.append(b); });
}
function openStory(i, k = 0) { sg = i; si = k; au.pause(); $('#sv').classList.remove('hidden'); document.body.style.overflow = 'hidden'; showStory(); cancelAnimationFrame(sRAF); sRAF = requestAnimationFrame(drawStory); }
function closeStory() { cancelAnimationFrame(sRAF); $('#sv').classList.add('hidden'); document.body.style.overflow = $('#np').classList.contains('hidden') ? '' : 'hidden'; ['svA1', 'svA2'].forEach(id => { const a = $('#' + id); a.pause(); a.removeAttribute('src'); }); }
function showStory() {
  const g = SG[sg], it = g.items[si], tk = it.track; sCur = tk; sT0 = performance.now();
  $('#svBars').textContent = ''; g.items.forEach(() => { const i = document.createElement('i'); i.append(document.createElement('b')); $('#svBars').append(i); });
  const av = $('#svAv'); av.style.backgroundImage = `url("${g.user.avatar || ph(g.user.name)}")`; av.textContent = '';
  $('#svName').textContent = g.user.name; $('#svAgo').textContent = new Date(it.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  $('#svDel').hidden = me.guest || me.id !== g.user.id;
  const img = tk.cover || ph(tk.title); $('#svBg').style.backgroundImage = `url("${img.replace(/"/g, '')}")`; sImg = new Image(); sImg.src = img;
  $('#svTitle').textContent = tk.title; $('#svArtist').textContent = tk.artist;
  ['svA1', 'svA2'].forEach(id => $('#' + id).pause());
  const local = tk.src.startsWith('/uploads/'), el = $(local ? '#svA2' : '#svA1');
  if (local && !sAC) { try { sAC = new (window.AudioContext || window.webkitAudioContext)(); const s = sAC.createMediaElementSource($('#svA2'));
    sAN = sAC.createAnalyser(); sAN.fftSize = 128; sBuf = new Uint8Array(sAN.frequencyBinCount); s.connect(sAN); sAN.connect(sAC.destination); } catch { sAC = null; sAN = null; } }
  if (sAC && sAC.state === 'suspended') sAC.resume();
  el.src = tk.src; el.currentTime = 0; el.play().catch(() => {});
}
function drawStory() {
  const cv = $('#svCv'), dpr = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
  const t = (performance.now() - sT0) / 1000, tk = sCur, local = tk.src.startsWith('/uploads/'), el = $(local ? '#svA2' : '#svA1'), N = 40, lv = [];
  if (local && sAN) { sAN.getByteFrequencyData(sBuf); for (let i = 0; i < N; i++) lv.push(sBuf[Math.floor(i / N * 40)] / 255); }
  else { const beat = Math.exp(-((el.currentTime || t) % .6) * 6); for (let i = 0; i < N; i++) lv.push(Math.max(0, Math.min(1, .22 + .5 * beat * (.55 + .45 * Math.sin(i * 1.7 + t * 3)) + .18 * Math.sin(t * 5 + i * .8)))); }
  sLvl += (lv.reduce((a, b) => a + b, 0) / N - sLvl) * .25;
  const cx = w / 2, cy = h * .47, R = Math.min(w, h * .7) * .22 * (1 + .07 * sLvl);
  x.lineCap = 'round'; x.lineWidth = 4;
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2 - Math.PI / 2, c = Math.cos(a), s = Math.sin(a), r0 = R * 1.28, r1 = r0 + R * (.12 + .6 * lv[i]);
    x.strokeStyle = `hsla(${352 + lv[i] * 30},100%,${66 + lv[i] * 22}%,${.78 + .22 * lv[i]})`; x.beginPath();
    x.moveTo(cx + c * r0, cy + s * r0); x.lineTo(cx + c * r1, cy + s * r1);
    const bx = cx + c * (r1 - 9), by = cy + s * (r1 - 9); x.moveTo(bx - s * 7, by + c * 7); x.lineTo(cx + c * r1, cy + s * r1); x.lineTo(bx + s * 7, by - c * 7); x.stroke(); }
  x.strokeStyle = `rgba(255,255,255,${.15 + .3 * sLvl})`; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, R * 1.12, 0, 7); x.stroke();
  x.save(); x.beginPath(); x.roundRect(cx - R, cy - R, R * 2, R * 2, R * .22); x.clip();
  if (sImg.complete && sImg.naturalWidth) x.drawImage(sImg, cx - R, cy - R, R * 2, R * 2); else { x.fillStyle = '#333'; x.fill(); } x.restore();
  const ms = performance.now() - sT0, bars = $('#svBars').children;
  for (let i = 0; i < bars.length; i++) bars[i].firstChild.style.width = (i < si ? 100 : i === si ? Math.min(100, ms / SDUR * 100) : 0) + '%';
  if (ms >= SDUR) nextStory();
  sRAF = requestAnimationFrame(drawStory);
}
function nextStory() { const g = SG[sg]; if (si < g.items.length - 1) { si++; showStory(); } else if (sg < SG.length - 1) { sg++; si = 0; showStory(); } else closeStory(); }
function prevStory() { if (si > 0) { si--; showStory(); } else if (sg > 0) { sg--; si = 0; showStory(); } else showStory(); }
$('#svR').onclick = nextStory; $('#svL').onclick = prevStory; $('#svX').onclick = closeStory;
$('#svDel').onclick = async () => { try { await srv('/api/story/' + SG[sg].items[si].id, { method: 'DELETE' }); closeStory(); toast(tx('deleteDone')); loadStories(); } catch (x) { toast(x.message); } };
document.addEventListener('keydown', e => { if ($('#sv').classList.contains('hidden')) return; if (e.key === 'Escape') closeStory(); if (e.key === 'ArrowRight') nextStory(); if (e.key === 'ArrowLeft') prevStory(); });

/* ---------- Demo (sunucusuz) mod: Netlify gibi statik yerlerde düğmeler çalışsın ---------- */
function showDemo() {
  if (document.getElementById('demoBar')) return; const b = mk('div'); b.id = 'demoBar'; b.append(mk('span', tx('demoBanner')));
  const x = mk('button', '✕'); x.onclick = () => b.remove(); b.append(x); document.body.prepend(b);
}
const LD = () => { try { return JSON.parse(localStorage.getItem('am_ldb')) || { users: [], ext: {}, stories: [], comments: [] }; } catch { return { users: [], ext: {}, stories: [], comments: [] }; } };
const LS = d => localStorage.setItem('am_ldb', JSON.stringify(d));
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
const rid = () => Math.random().toString(16).slice(2, 14).padEnd(12, '0');
const newRc = () => { const h = (rid() + '0000').toUpperCase().slice(0, 10); return h.slice(0, 5) + '-' + h.slice(5); };
const nrc = c => String(c || '').toUpperCase().replace(/[^A-F0-9]/g, '');
const pu_ = u => ({ id: u.id, name: u.name, bio: u.bio || '', avatar: u.avatar || '', gender: u.gender || 'na', dob: u.dob || '' });
async function localApi(path, o = {}) {
  const u = new URL(path, 'http://x'), p = u.pathname, q = u.searchParams, mt = o.method || 'GET', b = o.json || {}, d = LD(), E = k => { throw new Error(tx(k)); };
  if (!d.comments) d.comments = [];
  const me_ = d.users.find(x => x.id === token), sess = x => ({ token: x.id, user: pu_(x) }); let r;
  const cc = k => d.comments.filter(c => c.key === k).length;
  const px_ = x => ({ id: x.key, title: x.title, artist: x.artist, userId: '', src: x.src, cover: x.img, tag: x.tag, ext: true, likes: x.likes.length, liked: !!me_ && x.likes.includes(me_.id), plays: x.listeners.length, comments: cc(x.key), fav: !!me_ && me_.favs.includes(x.key) });
  const item = (key, meta) => d.ext[key] || (meta && meta.src && meta.title ? (d.ext[key] = { key, title: String(meta.title).slice(0, 120), artist: String(meta.artist || '').slice(0, 80), img: meta.img || '', src: meta.src, tag: meta.tag || '30 SN', likes: [], listeners: [] }) : null);
  const find = id => { id = String(id || '').trim().toLowerCase(); return d.users.find(y => y.mail === id || y.name.toLowerCase() === id); };
  const pcm = c => { const x = d.users.find(y => y.id === c.userId); return { id: c.id, text: c.text, at: c.at, user: x ? pu_(x) : { id: '', name: '?', avatar: '' }, likes: c.likes.length, liked: !!me_ && c.likes.includes(me_.id) }; };
  if (p === '/api/signup') {
    const name = String(b.name || '').trim().slice(0, 40), mail = String(b.mail || '').trim().toLowerCase();
    if (!name || !mail.includes('@') || String(b.pass || '').length < 6) E('errInput'); if (d.users.some(x => x.mail === mail || x.name.toLowerCase() === name.toLowerCase())) E('errExists');
    const rc = newRc(), x = { id: rid(), name, mail, pass: await sha(b.pass), rc: await sha(nrc(rc)), bio: '', avatar: '', favs: [], gender: ['m','f','other'].includes(b.gender) ? b.gender : 'na', dob: b.dob || '' }; d.users.push(x); LS(d); return { ...sess(x), recovery: rc };
  }
  if (p === '/api/login') { const x = find(b.id); if (!x || x.pass !== await sha(String(b.pass || ''))) E('errLogin'); return sess(x); }
  if (p === '/api/reset') { const x = find(b.id); if (!x || !x.rc || String(b.pass || '').length < 6 || x.rc !== await sha(nrc(b.code))) E('errReset');
    const rc = newRc(); x.pass = await sha(b.pass); x.rc = await sha(nrc(rc)); LS(d); return { ...sess(x), recovery: rc }; }
  if (p === '/api/me') return me_ ? { user: pu_(me_) } : E('errAuth');
  if (p === '/api/tracks') return [];
  if ((r = /^\/api\/user\/(\w+)$/.exec(p))) { const x = d.users.find(y => y.id === r[1]); if (!x) E('errAuth'); return { user: pu_(x), followers: 0, followingCount: 0, following: false, tracks: [] }; }
  if ((r = /^\/api\/comments\/(\w+)$/.exec(p)) && mt === 'GET') { const it = d.ext[r[1]]; return it ? d.comments.filter(c => c.key === it.key).sort((a, c) => c.at - a.at).map(pcm) : []; }
  if (p === '/api/stats') { const s = {}; (q.get('keys') || '').split(',').slice(0, 120).forEach(k => { const x = d.ext[k]; if (x) s[k] = { likes: x.likes.length, liked: !!me_ && x.likes.includes(me_.id), plays: x.listeners.length, comments: cc(k), fav: !!me_ && me_.favs.includes(k) }; }); return s; }
  if (p === '/api/stories') { const now = Date.now(), by = {}; d.stories.filter(s => now - s.at < 864e5).forEach(s => { const x = d.users.find(y => y.id === s.userId), it = d.ext[s.key]; if (!x || !it) return;
    (by[x.id] = by[x.id] || { user: pu_(x), items: [] }).items.push({ id: s.id, at: s.at, track: px_(it) }); }); return Object.values(by); }
  if (!me_) E('errAuth');
  if (p === '/api/following') return [];
  if (p === '/api/favs') return me_.favs.slice().reverse().map(k => d.ext[k]).filter(Boolean).map(px_);
  if ((r = /^\/api\/play\/(\w+)$/.exec(p))) { const it = item(r[1], b.meta); if (!it) E('errAuth'); if (!it.listeners.includes(me_.id)) it.listeners.push(me_.id); LS(d); return { plays: it.listeners.length }; }
  if ((r = /^\/api\/like\/(\w+)$/.exec(p))) { const it = item(r[1], b.meta); if (!it) E('errAuth'); const i = it.likes.indexOf(me_.id); i < 0 ? it.likes.push(me_.id) : it.likes.splice(i, 1); LS(d); return { liked: i < 0, likes: it.likes.length }; }
  if ((r = /^\/api\/fav\/(\w+)$/.exec(p))) { const it = item(r[1], b.meta); if (!it) E('errAuth'); const i = me_.favs.indexOf(it.key); i < 0 ? me_.favs.push(it.key) : me_.favs.splice(i, 1); LS(d); return { fav: i < 0 }; }
  if ((r = /^\/api\/comments\/(\w+)$/.exec(p)) && mt === 'POST') { const text = String(b.text || '').trim().slice(0, 300), it = item(r[1], b.meta); if (!text || !it) E('errEmpty');
    const c = { id: rid(), key: it.key, userId: me_.id, text, at: Date.now(), likes: [] }; d.comments.push(c); LS(d); return pcm(c); }
  if ((r = /^\/api\/comment\/(\w+)$/.exec(p))) { d.comments = d.comments.filter(c => !(c.id === r[1] && c.userId === me_.id)); LS(d); return {}; }
  if ((r = /^\/api\/commentlike\/(\w+)$/.exec(p))) { const c = d.comments.find(x => x.id === r[1]); if (!c) E('errAuth'); const i = c.likes.indexOf(me_.id); i < 0 ? c.likes.push(me_.id) : c.likes.splice(i, 1); LS(d); return { liked: i < 0, likes: c.likes.length }; }
  if (p === '/api/report') return {};
  if (p === '/api/account') { if (me_.pass !== await sha(String(b.pass || ''))) E('errPass'); d.users = d.users.filter(x => x.id !== me_.id); d.stories = d.stories.filter(s => s.userId !== me_.id); d.comments = d.comments.filter(c => c.userId !== me_.id); LS(d); return {}; }
  if ((r = /^\/api\/story\/(\w+)$/.exec(p))) {
    if (mt === 'DELETE') { d.stories = d.stories.filter(s => !(s.id === r[1] && s.userId === me_.id)); LS(d); return {}; }
    const it = item(r[1], b.meta); if (!it) E('errAuth'); d.stories = d.stories.filter(s => !(s.userId === me_.id && s.key === it.key)); d.stories.push({ id: rid(), userId: me_.id, key: it.key, at: Date.now() }); LS(d); return { ok: true };
  }
  if (p === '/api/profile') { const name = String(b.name || '').trim().slice(0, 40); if (name.length < 2) E('errName'); if (d.users.some(x => x.id !== me_.id && x.name.toLowerCase() === name.toLowerCase())) E('errNameTaken');
    me_.name = name; me_.bio = String(b.bio || '').trim().slice(0, 200); LS(d); return { user: pu_(me_) }; }
  if (p === '/api/avatar') { const im = await createImageBitmap(o.body), c = document.createElement('canvas'); c.width = c.height = 160; const s = Math.min(im.width, im.height);
    c.getContext('2d').drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 160, 160); me_.avatar = c.toDataURL('image/jpeg', .8); LS(d); return { user: pu_(me_) }; }
  if (p === '/api/password') { if (me_.pass !== await sha(String(b.old || '')) || String(b.pass || '').length < 6) E('errPassOld'); me_.pass = await sha(b.pass); LS(d); return {}; }
  if (p === '/api/recovery') { if (me_.pass !== await sha(String(b.pass || ''))) E('errPass'); const rc = newRc(); me_.rc = await sha(nrc(rc)); LS(d); return { recovery: rc }; }
  if (/^\/api\/follow\//.test(p)) return { following: false, followers: 0 };
  // Yeni uçlar demo modda nazikçe boş dönsün (sunucu gerektirenler uploadNeedServer hatası verir)
  if (p === '/api/friends' || p === '/api/blocked') return [];
  if (p === '/api/notifications' || p === '/api/chats' || p === '/api/albums' || p === '/api/presence' || p === '/api/blocked' || p === '/api/settings' || p === '/api/chats/music-pick') return p === '/api/chats/music-pick' || p === '/api/albums' ? [] : {};
  if (/^\/api\/friends\//.test(p) || /^\/api\/notifications\//.test(p) || /^\/api\/albums/.test(p) || /^\/api\/chats/.test(p) || /^\/api\/blocked/.test(p)) return {};
  if (p === '/api/me') return me_ ? { user: pu_(me_), me: { gender: me_.gender || 'na', dob: me_.dob || '', status: me_.status || 'offline', listenVisibility: me_.listenVisibility || 'all', currentTrack: null, tick: null, followers: 0, over18: A18 } } : E('errAuth');
  if (/^\/api\/(upload|cover)/.test(p)) E('uploadNeedServer');
  throw new Error('?');
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('/sw.js').catch(() => {});

/* ---------- Açılış ---------- */
paintPlayer(); applyLang();
(async () => {
  if (token) { try { me = (await srv('/api/me')).user; return start(); } catch { localStorage.removeItem('am_token'); sessionStorage.removeItem('am_token'); token = null; } }
  if (sessionStorage.getItem('am_guest')) { me = { guest: true, name: lang === 'tr' ? 'Konuk' : (lang === 'az' ? 'Qonaq' : 'Guest') }; start(); }
})();
