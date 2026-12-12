'use strict';
/* Shelf — a personal remote for your Spotify audiobooks.
   Spotify does all the streaming; this app only reads your library and sends playback commands. */

const API = 'https://api.spotify.com/v1';
const SCOPES = [
  'user-library-read',            // your saved audiobooks
  'user-read-playback-position',  // where you got to in each chapter
  'user-read-playback-state',     // what is playing, and on which device
  'user-modify-playback-state',   // play / pause / seek / switch speaker
  'user-read-currently-playing'
].join(' ');
const CH_TTL = 30 * 60 * 1000;

/* ---------- small helpers ---------- */
const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem('shelf.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('shelf.' + k, JSON.stringify(v)); } catch { /* storage full: ignore */ } },
  del(k) { localStorage.removeItem('shelf.' + k); }
};
const redirectUri = () => location.origin + location.pathname;
class AuthError extends Error {}

function fmtHM(ms) { // 6H08
  const m = Math.max(0, Math.round(ms / 60000));
  return Math.floor(m / 60) + 'H' + String(m % 60).padStart(2, '0');
}
function fmtHMWords(ms) { // 6h 8m
  const m = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  return (h ? h + 'h ' : '') + (m % 60) + 'm';
}
function fmtClock(ms) { // 12:04 or 1:02:03
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0');
}
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

/* ---------- icons ---------- */
const I = {
  play: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
  pause: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
  search: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  more: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  down: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg>',
  list: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>',
  check: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  ext: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  sortDown: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
  moon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  speaker: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="3"/><circle cx="12" cy="14" r="3.2"/><path d="M12 7h.01"/></svg>',
  phone: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></svg>',
  computer: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 20h8"/></svg>',
  skip(dir) {
    const p = dir < 0
      ? '<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 3.5v4h4"/>'
      : '<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 3.5v4h-4"/>';
    return '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p +
      '<text x="' + (dir < 0 ? 12.5 : 11.5) + '" y="15" font-size="7" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="Space Mono, monospace">30</text></svg>';
  }
};

/* ---------- state ---------- */
const S = {
  ready: false, authed: false, demo: false, authError: null,
  view: 'library', bookId: null,
  books: [], booksLoaded: false, chapters: {},
  filter: 'all', sort: LS.get('sort', 'recent'), query: '', searching: false,
  pb: null, pbAt: 0, live: null,          // playback from Spotify, when it was read, and which book/chapter it is
  nowBookId: LS.get('nowBookId', null),
  finished: LS.get('finished', {}), lastPlayed: LS.get('lastPlayed', {}),
  sleep: { mode: 0, endsAt: 0 }, sheet: null,
  skin: LS.get('skin', 'nothing')         // player look: 'nothing' or 'tape'
};

/* ---------- Spotify sign-in (Authorization Code with PKCE: no server, no secret) ---------- */
function b64url(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function login() {
  const clientId = LS.get('clientId');
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
  LS.set('pkce', { verifier, state });
  const p = new URLSearchParams({
    response_type: 'code', client_id: clientId, scope: SCOPES, redirect_uri: redirectUri(),
    code_challenge_method: 'S256', code_challenge: challenge, state
  });
  location.href = 'https://accounts.spotify.com/authorize?' + p;
}
async function handleCallback() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return;
  history.replaceState(null, '', redirectUri());
  if (q.get('error')) throw new AuthError(q.get('error') === 'access_denied' ? 'Spotify sign-in was cancelled.' : 'Spotify said: ' + q.get('error'));
  const pk = LS.get('pkce'); LS.del('pkce');
  if (!pk || pk.state !== q.get('state')) throw new AuthError('Sign-in got mixed up. Please try again.');
  await tokenRequest({
    grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirectUri(),
    client_id: LS.get('clientId'), code_verifier: pk.verifier
  });
}
async function tokenRequest(params) {
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new AuthError(j.error_description || j.error || 'Spotify sign-in failed.');
  const prev = LS.get('token', {});
  LS.set('token', { access: j.access_token, refresh: j.refresh_token || prev.refresh, expiresAt: Date.now() + (j.expires_in - 60) * 1000 });
}
let refreshing = null;
async function accessToken() {
  const t = LS.get('token');
  if (!t) throw new AuthError('Please connect Spotify.');
  if (Date.now() < t.expiresAt) return t.access;
  if (!refreshing) {
    refreshing = tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: LS.get('clientId') })
      .finally(() => { refreshing = null; });
  }
  await refreshing;
  return LS.get('token').access;
}
function signOut(msg) {
  LS.del('token'); LS.del('books'); LS.del('chapters');
  S.authed = false; S.books = []; S.chapters = {}; S.pb = null; S.live = null;
  S.authError = msg || null;
  location.hash = '#/';
  closeSheet(); render();
}

/* ---------- Web API ---------- */
async function api(method, path, body, tries = 0) {
  if (S.demo) return Demo.api(method, path, body);
  const token = await accessToken();
  const r = await fetch(API + path, {
    method,
    headers: Object.assign({ Authorization: 'Bearer ' + token }, body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  if (r.status === 401 && tries < 1) {
    const t = LS.get('token'); if (t) { t.expiresAt = 0; LS.set('token', t); }
    return api(method, path, body, tries + 1);
  }
  if (r.status === 429 && tries < 3) {
    await sleep(Math.min(30, Number(r.headers.get('Retry-After')) || 2 * (tries + 1)) * 1000);
    return api(method, path, body, tries + 1);
  }
  const text = r.status === 204 ? '' : await r.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!r.ok) {
    const e = new Error((j && j.error && (j.error.message || j.error)) || 'Spotify error ' + r.status);
    e.status = r.status; e.reason = j && j.error && j.error.reason;
    throw e;
  }
  return j;
}

function pickImage(imgs) {
  if (!imgs || !imgs.length) return null;
  const s = [...imgs].sort((a, b) => (b.width || 0) - (a.width || 0));
  return (s.find((i) => (i.width || 0) <= 640) || s[0]).url;
}
function mapBook(a, addedAt, i) {
  return {
    id: a.id, uri: a.uri, title: a.name,
    authors: (a.authors || []).map((x) => x.name).join(', '),
    narrators: (a.narrators || []).map((x) => x.name).join(', '),
    image: pickImage(a.images), url: a.external_urls && a.external_urls.spotify,
    total: a.total_chapters, addedAt: addedAt || null, order: i
  };
}
async function loadLibrary() {
  const out = [];
  for (let off = 0; ; off += 50) {
    const j = await api('GET', '/me/audiobooks?limit=50&offset=' + off);
    const items = (j && j.items) || [];
    for (const it of items) {
      const a = it.audiobook || it;
      if (a && a.id) out.push(mapBook(a, it.added_at, out.length));
    }
    if (!j || !j.next || !items.length) break;
  }
  S.books = out; S.booksLoaded = true;
  if (!S.demo) LS.set('books', out);
}

const inflight = {};
function saveChapters() { if (!S.demo) LS.set('chapters', S.chapters); }
function loadChapters(id, maxAge = CH_TTL) {
  const c = S.chapters[id];
  if (c && Date.now() - c.at < maxAge) return Promise.resolve(c.list);
  if (inflight[id]) return inflight[id];
  inflight[id] = (async () => {
    const list = [];
    for (let off = 0; ; off += 50) {
      const j = await api('GET', '/audiobooks/' + id + '/chapters?market=from_token&limit=50&offset=' + off);
      const items = (j && j.items) || [];
      for (const ch of items) {
        const rp = ch.resume_point || {};
        list.push({ id: ch.id, uri: ch.uri, name: ch.name, dur: ch.duration_ms || 0, resume: rp.resume_position_ms || 0, played: !!rp.fully_played });
      }
      if (!j || !j.next || !items.length) break;
    }
    S.chapters[id] = { at: Date.now(), list };
    saveChapters();
    return list;
  })().finally(() => { delete inflight[id]; });
  return inflight[id];
}
async function fillChapters() { // progress for every book, two at a time, cached
  const queue = S.books.filter((b) => !S.chapters[b.id] || Date.now() - S.chapters[b.id].at > CH_TTL).map((b) => b.id);
  const worker = async () => {
    while (queue.length) {
      const id = queue.shift();
      try { await loadChapters(id); softRender(); } catch (e) { if (e instanceof AuthError) return handleErr(e); }
    }
  };
  await Promise.all([worker(), worker()]);
}

/* ---------- progress maths ---------- */
function prog(id) {
  const c = S.chapters[id];
  if (!c || !c.list.length) return null;
  const L = c.list;
  let total = 0, done = 0, anyPlayed = false;
  for (const ch of L) {
    total += ch.dur;
    if (ch.played) { done += ch.dur; anyPlayed = true; } else done += Math.min(ch.resume, ch.dur);
  }
  let cur = -1;
  if (S.live && S.live.bookId === id && S.live.idx >= 0) cur = S.live.idx;
  if (cur < 0) for (let i = L.length - 1; i >= 0; i--) if (!L[i].played && L[i].resume > 0) { cur = i; break; }
  if (cur < 0) { let last = -1; L.forEach((ch, i) => { if (ch.played) last = i; }); cur = Math.min(last + 1, L.length - 1); }
  const allPlayed = L.every((ch) => ch.played);
  let status = allPlayed ? 'f' : (done === 0 && !anyPlayed ? 'n' : 'p');
  if (S.finished[id]) status = 'f';
  const ch = L[cur];
  const chPos = ch.played ? 0 : Math.min(ch.resume, ch.dur);
  return {
    total, done, left: Math.max(0, total - done), pct: total ? Math.min(100, Math.round((done / total) * 100)) : 0,
    cur, n: L.length, status, chPos, chLeft: Math.max(0, ch.dur - chPos)
  };
}
function bookById(id) { return S.books.find((b) => b.id === id) || null; }
function continueBook() {
  const cand = S.books.map((b) => ({ b, p: prog(b.id) })).filter((x) => x.p && x.p.status === 'p');
  if (S.nowBookId) { const x = cand.find((c) => c.b.id === S.nowBookId); if (x) return x; }
  cand.sort((a, b) => (S.lastPlayed[b.b.id] || 0) - (S.lastPlayed[a.b.id] || 0) || a.b.order - b.b.order);
  return cand[0] || null;
}

/* ---------- playback ---------- */
function estPos() {
  if (!S.pb) return 0;
  const dur = (S.pb.item && S.pb.item.duration_ms) || 0;
  const p = S.pb.progress_ms + (S.pb.is_playing ? Date.now() - S.pbAt : 0);
  return dur ? Math.min(p, dur) : p;
}
function matchPlayback(pb) {
  if (!pb || !pb.item) return null;
  const it = pb.item, ctx = pb.context && pb.context.uri;
  for (const [bid, c] of Object.entries(S.chapters)) {
    const i = c.list.findIndex((ch) => ch.id === it.id || ch.uri === it.uri);
    if (i >= 0) return { bookId: bid, idx: i };
  }
  const parent = (it.audiobook && it.audiobook.id) || (it.show && it.show.id);
  const b = S.books.find((x) => x.id === parent || (ctx && x.uri === ctx));
  return b ? { bookId: b.id, idx: -1 } : null;
}
let polling = false;
async function poll() {
  if (polling || (!S.authed && !S.demo)) return;
  polling = true;
  try {
    const pb = await api('GET', '/me/player?additional_types=episode,track');
    S.pb = pb; S.pbAt = Date.now();
    const m = matchPlayback(pb);
    if (m && m.idx < 0) { loadChapters(m.bookId).then(() => { S.live = matchPlayback(S.pb); softRender(); }).catch(() => {}); }
    const changed = JSON.stringify(m) !== JSON.stringify(S.live) || (pb && pb.is_playing) !== S._wasPlaying;
    S.live = m; S._wasPlaying = pb && pb.is_playing;
    if (m) {
      setNowBook(m.bookId);
      const ch = m.idx >= 0 && S.chapters[m.bookId].list[m.idx];
      if (ch) { ch.resume = pb.progress_ms; ch.played = false; }
    }
    if (changed) softRender(); else updateLive();
  } catch (e) { handleErr(e, true); } finally { polling = false; }
}
function setNowBook(id) {
  if (S.nowBookId !== id) { S.nowBookId = id; LS.set('nowBookId', id); }
}
async function devices() {
  const j = await api('GET', '/me/player/devices');
  return ((j && j.devices) || []).filter((d) => d.id && !d.is_restricted);
}
async function pickDevice() {
  const list = await devices();
  if (!list.length) return null;
  const pref = LS.get('device');
  return list.find((d) => d.id === pref) || list.find((d) => d.is_active) || list.find((d) => d.type === 'Smartphone') || list[0];
}
async function play(bookId, idx, pos) {
  const b = bookById(bookId); if (!b) return;
  try {
    const L = await loadChapters(bookId, 2 * 60 * 1000);
    if (!L.length) return toast('No chapters found for this book.');
    const p = prog(bookId);
    let i = idx ?? p.cur, at = pos;
    if (idx == null && p.status === 'f') { i = 0; at = 0; }
    const ch = L[i];
    if (at == null) at = ch.played ? 0 : Math.min(ch.resume, Math.max(0, ch.dur - 5000));
    const dev = await pickDevice();
    if (!dev) return openDevices(true);
    const q = '/me/player/play?device_id=' + encodeURIComponent(dev.id);
    try {
      await api('PUT', q, { context_uri: b.uri, offset: { uri: ch.uri }, position_ms: Math.round(at) });
    } catch (e) {
      if (e.status !== 400 && e.status !== 403) throw e;
      await api('PUT', q, { uris: L.slice(i).slice(0, 50).map((c) => c.uri), position_ms: Math.round(at) });
    }
    S.lastPlayed[bookId] = Date.now(); LS.set('lastPlayed', S.lastPlayed);
    setNowBook(bookId);
    S.live = { bookId, idx: i };
    S.pb = { is_playing: true, progress_ms: at, item: { id: ch.id, uri: ch.uri, duration_ms: ch.dur, name: ch.name }, device: dev, context: { uri: b.uri } };
    S.pbAt = Date.now(); S._wasPlaying = true;
    if (S.view !== 'player') location.hash = '#/player'; else render();
    setTimeout(poll, 1500);
  } catch (e) { handleErr(e); }
}
async function togglePlay() {
  const live = S.live && S.pb;
  try {
    if (live && S.pb.is_playing) {
      S.pb.progress_ms = estPos(); S.pbAt = Date.now(); S.pb.is_playing = false;
      softRender();
      await api('PUT', '/me/player/pause');
    } else if (live) {
      S.pb.is_playing = true; S.pbAt = Date.now();
      softRender();
      await api('PUT', '/me/player/play' + (S.pb.device && S.pb.device.id ? '?device_id=' + encodeURIComponent(S.pb.device.id) : ''));
    } else if (S.nowBookId) {
      return play(S.nowBookId);
    }
    setTimeout(poll, 1200);
  } catch (e) {
    if (e.status === 404) return play(S.nowBookId);
    handleErr(e);
  }
}
async function seekTo(ms) {
  if (!S.pb || !S.live) return;
  const dur = (S.pb.item && S.pb.item.duration_ms) || 0;
  const to = Math.round(Math.max(0, Math.min(ms, dur ? dur - 1000 : ms)));
  S.pb.progress_ms = to; S.pbAt = Date.now(); updateLive();
  try { await api('PUT', '/me/player/seek?position_ms=' + to); setTimeout(poll, 1200); } catch (e) { handleErr(e); }
}
async function transfer(id) {
  LS.set('device', id);
  closeSheet();
  try {
    await api('PUT', '/me/player', { device_ids: [id], play: !!(S.pb && S.pb.is_playing) });
    toast('Switched speaker');
    setTimeout(poll, 1500);
  } catch (e) {
    if (e.status === 404 && S.nowBookId) return play(S.nowBookId);
    handleErr(e);
  }
}
const SLEEP = [['Off', 0], ['15M', 15], ['30M', 30], ['CH.', -1]];
function cycleSleep() {
  const mode = (S.sleep.mode + 1) % SLEEP.length;
  const mins = SLEEP[mode][1];
  S.sleep = { mode, endsAt: mins > 0 ? Date.now() + mins * 60000 : 0 };
  if (mode === 1) toast('Sleep timer on. Keep Shelf open on screen so it can pause Spotify.');
  else if (mode === 3) toast('Will pause at the end of this chapter.');
  else if (mode === 0) toast('Sleep timer off');
  render();
}
function tick() {
  const s = S.sleep;
  if (s.mode && S.pb && S.pb.is_playing) {
    const dur = (S.pb.item && S.pb.item.duration_ms) || 0;
    const due = s.endsAt ? Date.now() >= s.endsAt : (dur && estPos() >= dur - 2500);
    if (due) { S.sleep = { mode: 0, endsAt: 0 }; togglePlay(); toast('Sleep timer: paused'); }
  }
  updateLive();
}

/* ---------- errors & toasts ---------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 4200);
}
function handleErr(e, quiet) {
  console.warn(e);
  if (e instanceof AuthError) return signOut(e.message);
  if (e.reason === 'NO_ACTIVE_DEVICE' || (e.status === 404 && /device/i.test(e.message))) return openDevices(true);
  if (e.reason === 'PREMIUM_REQUIRED') return toast('Spotify only allows remote control with Premium.');
  if (!quiet) toast(e.status === 429 ? 'Spotify is busy, try again in a moment.' : e.message || 'Something went wrong.');
}

/* ---------- rendering ---------- */
function cover(b, cls = '') {
  if (b.image) return '<div class="cover ' + cls + '"><img src="' + esc(b.image) + '" alt="" loading="lazy" decoding="async"></div>';
  const pal = [['#2E5E4E', '#F4E9C8'], ['#A9442E', '#FFF4E6'], ['#3B2A5A', '#F0E3FF'], ['#22385C', '#E6D7A8'], ['#D8A23A', '#1B1408'], ['#E8E1D3', '#1E1E1E'], ['#F1C9A8', '#3A1F14'], ['#2A2A2A', '#F2C14E']];
  const [bg, fg] = pal[hash(b.id) % pal.length];
  return '<div class="cover ph ' + cls + '" style="background:' + bg + ';color:' + fg + '"><span class="ph-t">' + esc(b.title) + '</span><span class="ph-a">' + esc(b.authors) + '</span></div>';
}
function dots(pct, count = 10, cls = '') {
  return '<div class="dots ' + cls + '" style="width:' + count * 9 + 'px"><i style="width:' + Math.round((pct / 100) * count) * 9 + 'px"></i></div>';
}
function metaFor(p) {
  if (!p) return '<div class="label tiny">…</div>';
  if (p.status === 'p') return dots(p.pct, 9);
  if (p.status === 'n') return '<div class="label tiny">NEW · ' + fmtHM(p.total) + '</div>';
  return '<div class="label tiny">FINISHED</div>';
}

function visibleBooks() {
  const q = S.query.trim().toLowerCase();
  let list = S.books.map((b) => ({ b, p: prog(b.id) }));
  if (S.filter !== 'all') list = list.filter((x) => x.p && x.p.status === S.filter);
  if (q) list = list.filter((x) => (x.b.title + ' ' + x.b.authors + ' ' + x.b.narrators).toLowerCase().includes(q));
  const by = {
    recent: (a, b) => (S.lastPlayed[b.b.id] || 0) - (S.lastPlayed[a.b.id] || 0) || a.b.order - b.b.order,
    title: (a, b) => a.b.title.localeCompare(b.b.title),
    author: (a, b) => a.b.authors.localeCompare(b.b.authors) || a.b.title.localeCompare(b.b.title),
    progress: (a, b) => ((b.p && b.p.status === 'p' ? b.p.pct : -1) - (a.p && a.p.status === 'p' ? a.p.pct : -1))
  };
  return list.sort(by[S.sort] || by.recent);
}
function gridHTML() {
  const list = visibleBooks();
  if (!list.length) {
    const msg = !S.booksLoaded ? 'LOADING YOUR LIBRARY…' : S.books.length ? 'NOTHING HERE' : 'NO AUDIOBOOKS SAVED IN SPOTIFY YET';
    return '<div class="empty label">' + msg + '</div>';
  }
  return list.map(({ b, p }) =>
    '<a class="book" href="#/book/' + esc(b.id) + '">' + cover(b) +
    '<div class="book-info"><div class="book-title">' + esc(b.title) + '</div>' + metaFor(p) + '</div></a>').join('');
}
function countLabel() { const n = visibleBooks().length; return n + (n === 1 ? ' BOOK' : ' BOOKS'); }

function renderLibrary() {
  const c = continueBook();
  const chips = [['all', 'ALL'], ['p', 'LISTENING'], ['n', 'NOT STARTED'], ['f', 'FINISHED']]
    .map(([id, l]) => '<button class="chip' + (S.filter === id ? ' on' : '') + '" data-action="filter" data-v="' + id + '" aria-pressed="' + (S.filter === id) + '">' + l + '</button>').join('');
  let cont = '';
  if (c) {
    const { b, p } = c;
    cont = '<section class="cont">' +
      '<a class="tile light cont-main" href="#/book/' + esc(b.id) + '">' +
        '<div class="cont-top">' + cover(b, 'sm') + '<div class="label dark">CONTINUE<br>CH ' + (p.cur + 1) + ' / ' + p.n + '</div></div>' +
        '<div class="cont-title">' + esc(b.title) + '</div><div class="cont-author">' + esc(b.authors) + '</div>' +
        '<div class="cont-prog">' + dots(p.pct, 10, 'on-light') + '<span class="mono b">' + p.pct + '%</span></div>' +
      '</a>' +
      '<div class="cont-side">' +
        '<button class="circle red big" data-action="play" data-id="' + esc(b.id) + '" aria-label="Resume ' + esc(b.title) + '">' + I.play + '</button>' +
        '<div class="tile left-pill"><div class="doto">' + fmtHM(p.left) + '</div><div class="label tiny">LEFT</div></div>' +
      '</div></section>';
  }
  return '<main class="screen">' +
    '<header class="lib-head"><div><div class="label">' + (S.demo ? 'SAMPLE BOOKS' : 'AUDIOBOOKS / SPOTIFY') + '</div><h1 class="doto title">SHELF</h1></div>' +
      '<div class="row"><button class="circle" data-action="search" aria-label="Search your audiobooks" aria-expanded="' + S.searching + '">' + I.search + '</button>' +
      '<button class="circle" data-action="menu" aria-label="Settings">' + I.more + '</button></div></header>' +
    (S.searching ? '<label class="search"><span class="sr">Search</span><input id="q" type="search" placeholder="Title, author or narrator" value="' + esc(S.query) + '" autocomplete="off"></label>' : '') +
    cont +
    '<div class="chips">' + chips + '</div>' +
    '<div class="row-meta"><span class="label" id="count">' + countLabel() + '</span>' +
      '<button class="label-btn" data-action="sort">' + S.sort.toUpperCase() + ' ' + I.sortDown + '</button></div>' +
    '<div class="grid" id="grid">' + gridHTML() + '</div>' +
  '</main>' + miniHTML();
}

function miniHTML() {
  const b = S.nowBookId && bookById(S.nowBookId);
  if (!b || S.view === 'player') return '';
  const p = prog(b.id);
  const playing = S.live && S.live.bookId === b.id && S.pb && S.pb.is_playing;
  return '<div class="mini"><a class="mini-link" href="#/player">' + cover(b, 'cmini') +
    '<div class="mini-text"><div class="mini-title">' + esc(b.title) + '</div><div class="label tiny"><span class="reddot' + (playing ? ' on' : '') + '"></span>' +
    (p ? 'CH ' + (p.cur + 1) + ' · ' : '') + (playing ? 'IN SPOTIFY' : 'PAUSED') + '</div></div></a>' +
    '<button class="circle light" data-action="toggle" aria-label="' + (playing ? 'Pause' : 'Play') + '">' + (playing ? I.pause : I.play) + '</button></div>';
}

function renderBook() {
  const b = bookById(S.bookId);
  if (!b) return '<main class="screen"><div class="topbar"><a class="circle" href="#/" aria-label="Back to your shelf">' + I.back + '</a></div><div class="empty label">BOOK NOT FOUND</div></main>';
  const p = prog(b.id);
  const L = S.chapters[b.id] ? S.chapters[b.id].list : null;
  const fin = !!S.finished[b.id];
  let resume = '', chapters = '<div class="empty label">LOADING CHAPTERS…</div>', stats = '';
  if (p) {
    const verb = p.status === 'f' ? 'LISTEN AGAIN' : p.status === 'n' ? 'START' : 'RESUME';
    const sub = p.status === 'f' ? 'From chapter 1' : 'Chapter ' + (p.cur + 1) + ' · ' + fmtHMWords(p.left) + ' left';
    resume = '<button class="resume" data-action="play" data-id="' + esc(b.id) + '"><span class="circle red">' + I.play + '</span>' +
      '<span class="resume-text"><span class="mono b">' + verb + '</span><span>' + sub + '</span></span>' +
      (p.status === 'f' ? '' : '<span class="doto resume-time">' + fmtClock(p.chLeft) + '</span>') + '</button>';
    stats = '<section class="stats">' +
      '<div class="tile stat"><div class="doto">' + fmtHM(p.total) + '</div><div class="label tiny">LENGTH</div></div>' +
      '<div class="tile stat"><div class="doto">' + p.n + '</div><div class="label tiny">CHAPTERS</div></div>' +
      '<div class="tile light stat"><div class="doto">' + p.pct + '%</div>' + dots(p.pct, 10, 'on-light') + '</div></section>';
    chapters = L.map((ch, i) => {
      const cur = i === p.cur && p.status !== 'f';
      const sub = cur && ch.resume > 0 && !ch.played ? fmtClock(ch.dur - ch.resume) + ' LEFT' : fmtClock(ch.dur);
      const icon = ch.played ? '<span class="ch-ico done" role="img" aria-label="Played">' + I.check + '</span>'
        : cur ? '<span class="ch-ico" role="img" aria-label="Up next"><span class="reddot on big"></span></span>' : '<span class="ch-ico"></span>';
      return '<button class="ch' + (cur ? ' cur' : '') + (ch.played ? ' done' : '') + '" id="ch-' + i + '" data-action="play-ch" data-id="' + esc(b.id) + '" data-i="' + i + '">' +
        '<span class="doto ch-n">' + (i + 1) + '</span><span class="ch-name">' + esc(ch.name) + '</span><span class="mono ch-sub">' + sub + '</span>' + icon + '</button>';
    }).join('');
  }
  return '<main class="screen">' +
    '<div class="topbar"><a class="circle" href="#/" aria-label="Back to your shelf">' + I.back + '</a><div class="label grow center">BOOK / SPOTIFY</div>' +
      (b.url ? '<a class="circle" href="' + esc(b.url) + '" target="_blank" rel="noopener" aria-label="Open in Spotify">' + I.ext + '</a>' : '') +
      '<button class="circle' + (fin ? ' light' : '') + '" data-action="finish" data-id="' + esc(b.id) + '" aria-pressed="' + fin + '" aria-label="Mark finished">' + I.check + '</button></div>' +
    '<section class="tile light hero">' + cover(b, 'lg') + '<div class="hero-text"><h1>' + esc(b.title) + '</h1><div class="hero-author">' + esc(b.authors) + '</div>' +
      (b.narrators ? '<div class="label dark">READ BY<br>' + esc(b.narrators.toUpperCase()) + '</div>' : '') + '</div></section>' +
    stats + resume +
    '<div class="row-meta"><h2 class="label">CHAPTERS' + (p ? ' / ' + p.n : '') + '</h2>' + (p && p.cur > 2 ? '<button class="label-btn" data-action="jump">CURRENT</button>' : '') + '</div>' +
    '<div class="chapters">' + chapters + '</div>' +
  '</main>' + miniHTML();
}

function renderPlayer() {
  const b = S.nowBookId && bookById(S.nowBookId);
  if (!b) {
    return '<main class="screen"><div class="topbar"><a class="circle" href="#/" aria-label="Close player">' + I.down + '</a><div class="label grow center">NOW PLAYING</div><span class="circle ghost"></span></div>' +
      '<div class="empty label">NOTHING PLAYING YET. PICK A BOOK FROM YOUR SHELF.</div></main>';
  }
  const p = prog(b.id);
  const playing = S.live && S.live.bookId === b.id && S.pb && S.pb.is_playing;
  if (S.skin === 'tape') return renderTape(b, p, playing);
  const sl = SLEEP[S.sleep.mode];
  return '<main class="screen player">' +
    '<div class="topbar"><a class="circle" href="#/" aria-label="Close player">' + I.down + '</a><div class="label grow center">NOW PLAYING</div>' +
      '<a class="circle" href="#/book/' + esc(b.id) + '" aria-label="Chapters">' + I.list + '</a></div>' +
    '<div class="art">' + cover(b, 'xl') + '</div>' +
    '<div class="np-text"><div class="label" id="np-ch">' + (p ? 'CHAPTER ' + (p.cur + 1) + ' / ' + p.n : '&nbsp;') + '</div><h1>' + esc(b.title) + '</h1><div class="np-author">' + esc(b.authors) + '</div></div>' +
    '<div class="np-time"><div class="doto np-el" id="np-el">0:00</div><div class="np-right"><span id="np-rem" class="mono">&nbsp;</span><span id="np-book" class="label tiny">&nbsp;</span></div></div>' +
    '<button class="scrub dots big" id="np-scrub" data-action="scrub" aria-label="Seek in chapter"><i></i><b class="knob"></b></button>' +
    '<div class="controls">' +
      '<button class="circle light c60" data-action="devices" aria-label="Choose speaker">' + I.speaker + '</button>' +
      '<button class="circle c60" data-action="skip" data-d="-30000" aria-label="Back 30 seconds">' + I.skip(-1) + '</button>' +
      '<button class="circle red c88" data-action="toggle" aria-label="' + (playing ? 'Pause' : 'Play') + '">' + (playing ? I.pause : I.play) + '</button>' +
      '<button class="circle c60" data-action="skip" data-d="30000" aria-label="Forward 30 seconds">' + I.skip(1) + '</button>' +
      '<button class="circle c60 sleep' + (S.sleep.mode ? ' red' : ' light') + '" data-action="sleep" aria-label="Sleep timer: ' + sl[0] + '">' + I.moon + (S.sleep.mode ? '<span class="sleep-l">' + sl[0] + '</span>' : '') + '</button>' +
    '</div>' +
    '<button class="device-pill" data-action="devices"><span class="reddot' + (playing ? ' on' : '') + '"></span><span id="np-dev">' + deviceLine(playing) + '</span></button>' +
  '</main>';
}
function deviceLine(playing) {
  const d = S.pb && S.pb.device;
  if (!S.live) return S.pb && S.pb.is_playing ? 'SPOTIFY IS PLAYING SOMETHING ELSE' : 'TAP PLAY TO RESUME IN SPOTIFY';
  return (playing ? 'PLAYING IN SPOTIFY' : 'PAUSED') + (d ? ' · ' + esc(String(d.name).toUpperCase()) : '');
}

/* ---------- "Story tape" skin: an 80s cassette deck for the player screen ---------- */
const REEL = '<svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" fill="#EDE6D5"/><circle cx="22" cy="10" r="5" fill="#26231F"/><circle cx="32.4" cy="28" r="5" fill="#26231F"/><circle cx="11.6" cy="28" r="5" fill="#26231F"/><circle cx="22" cy="22" r="5.5" fill="#26231F"/><path d="M22 16.5v3M22 24.5v3M16.5 22h3M24.5 22h3" stroke="#EDE6D5" stroke-width="1.6"/></svg>';
const TK = {
  rew: '<svg width="24" height="20" viewBox="0 0 24 20" fill="currentColor" aria-hidden="true"><path d="M11 3v14L2 10zM21 3v14l-9-7z"/></svg>',
  ff: '<svg width="24" height="20" viewBox="0 0 24 20" fill="currentColor" aria-hidden="true"><path d="M3 3v14l9-7zM13 3v14l9-7z"/></svg>',
  play: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4v16l14-8z"/></svg>',
  pause: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/></svg>',
  eject: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 4l8 10H4zM4 17h16v3H4z"/></svg>'
};
function renderTape(b, p, playing) {
  const live = S.live && S.live.bookId === b.id && S.pb;
  const fs = Math.max(14, Math.min(23, Math.floor(258 / (Math.max(b.title.length, 1) * 0.56))));
  const dev = S.pb && S.pb.device ? String(S.pb.device.name).toUpperCase() : 'SPEAKER';
  const sl = SLEEP[S.sleep.mode];
  return '<main class="screen tape' + (playing ? ' playing' : '') + '">' +
    '<div class="tp-top"><a class="tp-btn" href="#/" aria-label="Close player">' + I.down + '</a>' +
      '<div class="tp-brand">SHELF · STORY TAPE</div>' +
      '<a class="tp-btn" href="#/book/' + esc(b.id) + '" aria-label="Chapters">' + I.list + '</a></div>' +
    '<div class="tp-grille" aria-hidden="true"></div>' +
    '<div class="tp-row">' +
      '<button class="tp-sleep" data-action="sleep" aria-label="Sleep timer: ' + sl[0] + '"><span class="tp-sleep-l">SLEEP</span>' +
        '<span class="tp-sw"><span class="tp-track"><span class="tp-knob" style="left:' + (3 + S.sleep.mode * 32) + 'px"></span></span>' +
        '<span class="tp-ticks"><span>OFF</span><span>15</span><span>30</span><span>CH</span></span></span></button>' +
      '<button class="tp-dev" data-action="devices" aria-label="Choose speaker"><span class="tp-led"></span><span class="tp-dev-n">' + esc(dev) + '</span></button>' +
    '</div>' +
    '<div class="tp-bezel"><div class="tp-win"><div class="tp-cass">' +
      '<i class="tp-screw" style="left:5px;top:5px"></i><i class="tp-screw" style="right:5px;top:5px"></i><i class="tp-screw" style="left:5px;bottom:5px"></i><i class="tp-screw" style="right:5px;bottom:5px"></i>' +
      '<div class="tp-label"><h1 class="tp-title" style="font-size:' + fs + 'px">' + esc(b.title) + '</h1>' +
        '<div class="tp-band"><div class="tp-side">A<span>SIDE</span></div>' +
          '<div class="tp-reelwin" aria-hidden="true"><i class="tp-spool" id="tp-sl"></i><i class="tp-spool" id="tp-sr"></i><i class="tp-glass"></i>' +
            '<div class="tp-reel l">' + REEL + '</div><div class="tp-reel r">' + REEL + '</div></div>' +
          '<div class="tp-ch"><span class="s">CH</span><span class="n">' + (p ? p.cur + 1 : '–') + '</span><span class="s">/ ' + (p ? p.n : '–') + '</span></div></div>' +
        '<div class="tp-foot"><span>' + esc(b.authors.toUpperCase()) + '</span><span>' + (p ? fmtHM(p.total) : '') + '</span></div></div>' +
      '<div class="tp-base" aria-hidden="true"><i></i><i></i><i></i></div>' +
    '</div></div>' +
    '<div class="tp-info"><div class="tp-ctr" id="tp-ctr" role="img" aria-label="Time in chapter"></div><div class="tp-rem" id="tp-rem"></div></div></div>' +
    '<div class="tp-deck"><div class="tp-keys-l" aria-hidden="true"><span>REW 30</span><span>PLAY</span><span>PAUSE</span><span>FF 30</span><span>EJECT</span></div>' +
      '<div class="tp-keys">' +
        '<button class="tp-key" data-action="skip" data-d="-30000" aria-label="Back 30 seconds">' + TK.rew + '</button>' +
        '<button class="tp-key play' + (playing ? ' down' : '') + '" data-action="tape-play" aria-label="Play" aria-pressed="' + !!playing + '">' + TK.play + '</button>' +
        '<button class="tp-key' + (live && !playing ? ' down' : '') + '" data-action="tape-pause" aria-label="Pause" aria-pressed="' + !!(live && !playing) + '">' + TK.pause + '</button>' +
        '<button class="tp-key" data-action="skip" data-d="30000" aria-label="Forward 30 seconds">' + TK.ff + '</button>' +
        '<a class="tp-key" href="#/" aria-label="Eject, back to your shelf">' + TK.eject + '</a>' +
      '</div></div>' +
  '</main>';
}
function updateTape(pos, dur, bookLeft) {
  const ctr = document.getElementById('tp-ctr');
  if (!ctr) return;
  const s = Math.max(0, Math.floor(pos / 1000));
  const t = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  if (ctr.dataset.t !== t) {
    ctr.dataset.t = t;
    ctr.innerHTML = [...t].map((c) => c === ':' ? '<i>:</i>' : '<b>' + c + '</b>').join('');
    ctr.setAttribute('aria-label', 'Time in chapter ' + t);
  }
  const rem = '−' + fmtClock(dur - pos) + ' · ' + fmtHMWords(bookLeft).toUpperCase() + ' IN BOOK';
  const re = document.getElementById('tp-rem');
  if (re.textContent !== rem) re.textContent = rem;
  const f = dur ? Math.min(1, Math.max(0, pos / dur)) : 0;
  const spool = (id, cx, d) => { const el = document.getElementById(id); el.style.cssText = 'width:' + d + 'px;height:' + d + 'px;left:' + (cx - d / 2) + 'px;top:' + (29 - d / 2) + 'px'; };
  spool('tp-sl', 29, Math.round(48 + 40 * f));
  spool('tp-sr', 161, Math.round(48 + 40 * (1 - f)));
}

function updateLive() {
  if (S.view !== 'player') return;
  const b = S.nowBookId && bookById(S.nowBookId);
  if (!b) return;
  const p = prog(b.id);
  const isLive = S.live && S.live.bookId === b.id && S.pb && S.pb.item;
  let pos, dur;
  if (isLive) { pos = estPos(); dur = S.pb.item.duration_ms || 0; } else if (p) { pos = p.chPos; dur = p.chPos + p.chLeft; } else return;
  const L = S.chapters[b.id] && S.chapters[b.id].list;
  let bookLeft = p ? p.left : 0;
  if (isLive && L && S.live.idx >= 0) {
    bookLeft = L.slice(S.live.idx + 1).reduce((s, c) => s + (c.played ? 0 : c.dur - Math.min(c.resume, c.dur)), 0) + (dur - pos);
  }
  if (S.skin === 'tape') return updateTape(pos, dur, bookLeft);
  const set = (id, v) => { const el = document.getElementById(id); if (el && el.textContent !== v) el.textContent = v; };
  set('np-el', fmtClock(pos));
  set('np-rem', '−' + fmtClock(dur - pos));
  set('np-book', fmtHMWords(bookLeft).toUpperCase() + ' LEFT IN BOOK');
  const sc = document.getElementById('np-scrub');
  if (sc && dur) {
    const n = Math.floor(sc.clientWidth / 9);
    const on = Math.round((pos / dur) * n);
    sc.querySelector('i').style.width = on * 9 + 'px';
    sc.querySelector('.knob').style.left = Math.min(on * 9, sc.clientWidth - 8) + 'px';
  }
}

function render() {
  const app = $('#app');
  if (!S.ready) { app.innerHTML = '<main class="screen center-all"><h1 class="doto title">SHELF</h1></main>'; return; }
  if (!S.authed && !S.demo) { app.innerHTML = renderSetup(); return; }
  app.innerHTML = S.view === 'book' ? renderBook() : S.view === 'player' ? renderPlayer() : renderLibrary();
  updateLive();
}
let softQueued = false;
function softRender() { // re-render without stealing focus from the search box
  if (softQueued) return;
  softQueued = true;
  requestAnimationFrame(() => {
    softQueued = false;
    if (S.view === 'library' && document.activeElement && document.activeElement.id === 'q') {
      $('#grid').innerHTML = gridHTML(); $('#count').textContent = countLabel();
    } else {
      const y = window.scrollY; render(); window.scrollTo(0, y);
    }
  });
}

function renderSetup() {
  const cid = LS.get('clientId', '');
  return '<main class="screen setup">' +
    '<div><div class="label">AUDIOBOOKS / SPOTIFY</div><h1 class="doto title">SHELF</h1></div>' +
    '<section class="tile light setup-card">' +
      '<p>Your Spotify audiobooks on a proper shelf. Spotify does the playing; Shelf is the remote.</p>' +
      '<ol>' +
        '<li>Open the <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">Spotify developer dashboard</a>, create an app and tick <b>Web API</b>.</li>' +
        '<li>Add this as the Redirect URI:<code>' + esc(redirectUri()) + '</code><button class="mini-btn" data-action="copy-uri">COPY</button></li>' +
        '<li>Paste the app’s Client ID below.</li>' +
      '</ol>' +
      '<label class="label dark" for="cid">CLIENT ID</label>' +
      '<input id="cid" class="field" value="' + esc(cid) + '" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="32 letters and numbers">' +
      '<button class="pill red" data-action="connect">CONNECT SPOTIFY</button>' +
      (S.authError ? '<p class="err" role="alert">' + esc(S.authError) + '</p>' : '') +
    '</section>' +
    '<button class="pill dark" data-action="demo">TRY WITH SAMPLE BOOKS</button>' +
  '</main>';
}

/* ---------- sheets ---------- */
function closeSheet() { S.sheet = null; $('#sheet').innerHTML = ''; }
function showSheet(inner, label) {
  $('#sheet').innerHTML = '<div class="sheet-bg" data-action="close-sheet"><div class="sheet" role="dialog" aria-modal="true" aria-label="' + label + '" data-action="noop">' + inner + '</div></div>';
}
async function openDevices(none) {
  showSheet('<div class="label">PLAY ON</div><div class="empty label">LOOKING FOR SPEAKERS…</div>', 'Choose speaker');
  let list = [];
  try { list = await devices(); } catch (e) { handleErr(e, true); }
  const ico = (t) => t === 'Smartphone' ? I.phone : t === 'Computer' ? I.computer : I.speaker;
  const rows = list.map((d) =>
    '<button class="dev' + (d.is_active ? ' on' : '') + '" data-action="pick-dev" data-dev="' + esc(d.id) + '">' + ico(d.type) +
    '<span class="dev-name">' + esc(d.name) + '</span><span class="label tiny">' + (d.is_active ? 'ACTIVE' : esc(String(d.type).toUpperCase())) + '</span></button>').join('');
  const help = list.length ? '' :
    '<p class="sheet-help">' + (none ? 'Spotify isn’t awake on any device. ' : '') + 'Open the Spotify app on your phone (or wake your speaker), then come back and press play again.</p>';
  showSheet('<div class="label">PLAY ON</div>' + rows + help +
    '<a class="pill light" href="spotify:" data-action="noop-link">OPEN SPOTIFY</a>', 'Choose speaker');
}
function openMenu() {
  const skin = (id, name) => '<button class="dev' + (S.skin === id ? ' on' : '') + '" data-action="skin" data-v="' + id + '" aria-pressed="' + (S.skin === id) + '">' +
    '<span class="dev-name">' + name + '</span><span class="label tiny">' + (S.skin === id ? 'ON' : '') + '</span></button>';
  showSheet('<div class="label">PLAYER LOOK</div>' + skin('nothing', 'Nothing') + skin('tape', 'Story tape') +
    '<div class="label" style="padding-top:10px">SHELF</div>' +
    '<button class="dev" data-action="refresh"><span class="dev-name">Refresh library</span></button>' +
    (S.demo ? '<button class="dev" data-action="exit-demo"><span class="dev-name">Leave sample mode</span></button>'
      : '<button class="dev" data-action="signout"><span class="dev-name">Disconnect Spotify</span></button>') +
    '<p class="sheet-help">Speed isn’t something Spotify lets other apps change. Set it once in the Spotify app and it sticks.</p>', 'Menu');
}

/* ---------- events ---------- */
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  if (a === 'noop' || a === 'noop-link') return;
  ev.preventDefault();
  switch (a) {
    case 'close-sheet': closeSheet(); break;
    case 'connect': {
      const v = ($('#cid').value || '').trim();
      if (!/^[0-9a-f]{32}$/i.test(v)) { S.authError = 'That doesn’t look like a Client ID. It’s 32 letters and numbers.'; render(); break; }
      LS.set('clientId', v); login(); break;
    }
    case 'copy-uri': try { await navigator.clipboard.writeText(redirectUri()); toast('Copied'); } catch { toast(redirectUri()); } break;
    case 'demo': LS.set('demo', true); S.demo = true; Demo.reset(); startData(); break;
    case 'exit-demo': LS.del('demo'); S.demo = false; closeSheet(); S.books = []; S.chapters = LS.get('chapters', {}); S.pb = null; S.live = null; S.nowBookId = null; location.hash = '#/'; render(); if (S.authed) startData(); break;
    case 'signout': signOut(); break;
    case 'refresh': closeSheet(); S.chapters = {}; saveChapters(); await safe(loadLibrary); render(); fillChapters(); poll(); break;
    case 'menu': openMenu(); break;
    case 'search': S.searching = !S.searching; if (!S.searching) S.query = ''; render(); if (S.searching) $('#q').focus(); break;
    case 'filter': S.filter = el.dataset.v; render(); break;
    case 'sort': { const o = ['recent', 'title', 'author', 'progress']; S.sort = o[(o.indexOf(S.sort) + 1) % o.length]; LS.set('sort', S.sort); render(); break; }
    case 'play': play(el.dataset.id); break;
    case 'play-ch': {
      const i = +el.dataset.i, ch = S.chapters[el.dataset.id].list[i];
      play(el.dataset.id, i, ch.played ? 0 : Math.min(ch.resume, Math.max(0, ch.dur - 5000))); break;
    }
    case 'finish': {
      const id = el.dataset.id;
      if (S.finished[id]) delete S.finished[id]; else S.finished[id] = Date.now();
      LS.set('finished', S.finished); render(); break;
    }
    case 'jump': { const p = prog(S.bookId); const r = p && document.getElementById('ch-' + p.cur); if (r) r.scrollIntoView({ behavior: 'smooth', block: 'center' }); break; }
    case 'toggle': togglePlay(); break;
    case 'tape-play': if (!(S.live && S.pb && S.pb.is_playing && S.live.bookId === S.nowBookId)) togglePlay(); break;
    case 'tape-pause': if (S.live && S.pb && S.pb.is_playing) togglePlay(); break;
    case 'skin': S.skin = el.dataset.v; LS.set('skin', S.skin); closeSheet(); render(); toast(S.skin === 'tape' ? 'Story tape on. Open the player to see it.' : 'Nothing look on.'); break;
    case 'skip': seekTo(estPos() + Number(el.dataset.d)); break;
    case 'scrub': {
      if (!S.pb || !S.live || !S.pb.item) break;
      const r = el.getBoundingClientRect();
      seekTo(((ev.clientX - r.left) / r.width) * (S.pb.item.duration_ms || 0)); break;
    }
    case 'sleep': cycleSleep(); break;
    case 'devices': openDevices(false); break;
    case 'pick-dev': transfer(el.dataset.dev); break;
  }
});
document.addEventListener('input', (ev) => {
  if (ev.target.id === 'q') { S.query = ev.target.value; $('#grid').innerHTML = gridHTML(); $('#count').textContent = countLabel(); }
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && $('#sheet').innerHTML) closeSheet(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (S.authed || S.demo)) {
    poll();
    if (S.view === 'book' && S.bookId) loadChapters(S.bookId, 60 * 1000).then(softRender).catch(() => {});
  }
});

async function safe(fn) { try { return await fn(); } catch (e) { handleErr(e); } }

function route() {
  const h = location.hash || '#/';
  const m = h.match(/^#\/book\/([^/?]+)/);
  const prev = S.view + S.bookId;
  if (m) { S.view = 'book'; S.bookId = decodeURIComponent(m[1]); }
  else if (h.startsWith('#/player')) S.view = 'player';
  else S.view = 'library';
  closeSheet();
  render();
  if (prev !== S.view + S.bookId) window.scrollTo(0, 0);
  if (S.view === 'book' && S.bookId && (S.authed || S.demo)) loadChapters(S.bookId, 2 * 60 * 1000).then(softRender).catch((e) => handleErr(e, true));
  if (S.view === 'player') poll();
}
window.addEventListener('hashchange', route);

let timers = false;
async function startData() {
  render();
  await safe(loadLibrary);
  S.booksLoaded = true;
  render();
  fillChapters();
  poll();
  if (!timers) {
    timers = true;
    setInterval(tick, 1000);
    setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const fast = S.view === 'player' || (S.pb && S.pb.is_playing);
      if (fast || Date.now() - S.pbAt > 15000) poll();
    }, 5000);
  }
}

async function boot() {
  S.demo = LS.get('demo', false);
  if (!S.demo) { S.books = LS.get('books', []); S.chapters = LS.get('chapters', {}); S.booksLoaded = S.books.length > 0; }
  try { await handleCallback(); } catch (e) { S.authError = e.message; }
  S.authed = !!LS.get('token');
  S.ready = true;
  if (S.demo) Demo.reset();
  route();
  if (S.authed || S.demo) startData();
}

/* ---------- sample mode: fake Spotify, for trying Shelf before connecting ---------- */
const Demo = {
  books: [
    ['phm', 'Project Hail Mary', 'Andy Weir', 'Ray Porter', 31, 0.62],
    ['bac', 'Born a Crime', 'Trevor Noah', 'Trevor Noah', 18, 0.78],
    ['tmc', 'The Thursday Murder Club', 'Richard Osman', 'Lesley Manville', 40, 0.45],
    ['mid', 'The Midnight Library', 'Matt Haig', 'Carey Mulligan', 22, 0.12],
    ['ah', 'Atomic Habits', 'James Clear', 'James Clear', 25, 1],
    ['pir', 'Piranesi', 'Susanna Clarke', 'Chiwetel Ejiofor', 20, 0],
    ['kts', 'Klara and the Sun', 'Kazuo Ishiguro', 'Sura Siu', 24, 1],
    ['sap', 'Sapiens', 'Yuval Noah Harari', 'Derek Perkins', 30, 0]
  ],
  reset() {
    this.chs = {};
    for (const [id, , , , n, pct] of this.books) {
      const list = [];
      let total = 0;
      for (let i = 0; i < n; i++) { const dur = (18 + (hash(id + i) % 22)) * 60000 + (hash(i + id) % 60) * 1000; list.push({ dur }); total += dur; }
      let want = total * pct;
      list.forEach((c, i) => {
        c.id = id + '-c' + i; c.uri = 'spotify:episode:' + c.id; c.name = 'Chapter ' + (i + 1);
        if (want >= c.dur) { c.played = true; c.resume = 0; want -= c.dur; } else { c.played = false; c.resume = Math.round(want); want = 0; }
      });
      this.chs[id] = list;
    }
    this.st = { bookId: null, i: 0, pos: 0, at: Date.now(), playing: false, device: 'd-phone' };
    this.devs = [
      { id: 'd-phone', name: 'iPhone', type: 'Smartphone' },
      { id: 'd-speaker', name: 'Living room speaker', type: 'Speaker' }
    ];
  },
  sync() {
    const s = this.st; if (!s.bookId) return;
    if (s.playing) { s.pos += Date.now() - s.at; }
    s.at = Date.now();
    const L = this.chs[s.bookId];
    while (s.pos >= L[s.i].dur) {
      L[s.i].played = true; L[s.i].resume = 0; s.pos -= L[s.i].dur;
      if (s.i + 1 >= L.length) { s.playing = false; s.pos = 0; break; }
      s.i++;
    }
    L[s.i].resume = s.pos;
  },
  async api(method, path, body) {
    await sleep(120);
    this.sync();
    const u = new URL(path, 'https://x');
    const p = u.pathname, s = this.st;
    if (p === '/me/audiobooks') {
      return { next: null, items: this.books.map(([id, name, author, narr, n], i) => ({
        added_at: new Date(Date.now() - i * 864e5).toISOString(),
        audiobook: { id, uri: 'spotify:show:' + id, name, authors: [{ name: author }], narrators: [{ name: narr }], images: [], total_chapters: n, external_urls: {} }
      })) };
    }
    let m = p.match(/^\/audiobooks\/([^/]+)\/chapters$/);
    if (m) {
      return { next: null, items: (this.chs[m[1]] || []).map((c, i) => ({ id: c.id, uri: c.uri, name: c.name, chapter_number: i, duration_ms: c.dur, resume_point: { fully_played: c.played, resume_position_ms: c.resume } })) };
    }
    if (p === '/me/player/devices') return { devices: this.devs.map((d) => ({ ...d, is_active: d.id === s.device, is_restricted: false })) };
    if (p === '/me/player' && method === 'GET') {
      if (!s.bookId) return null;
      const c = this.chs[s.bookId][s.i];
      return { is_playing: s.playing, progress_ms: Math.round(s.pos), device: this.devs.find((d) => d.id === s.device), context: { uri: 'spotify:show:' + s.bookId }, item: { id: c.id, uri: c.uri, name: c.name, duration_ms: c.dur, type: 'episode' } };
    }
    if (p === '/me/player' && method === 'PUT') { s.device = body.device_ids[0]; if (body.play) s.playing = true; return null; }
    if (p === '/me/player/play') {
      if (u.searchParams.get('device_id')) s.device = u.searchParams.get('device_id');
      if (body && body.context_uri) {
        s.bookId = body.context_uri.split(':').pop();
        s.i = Math.max(0, this.chs[s.bookId].findIndex((c) => c.uri === body.offset.uri));
        s.pos = body.position_ms || 0;
      }
      if (!s.bookId) { const e = new Error('No active device'); e.status = 404; e.reason = 'NO_ACTIVE_DEVICE'; throw e; }
      s.playing = true; s.at = Date.now(); return null;
    }
    if (p === '/me/player/pause') { s.playing = false; return null; }
    if (p === '/me/player/seek') { s.pos = Number(u.searchParams.get('position_ms')) || 0; return null; }
    return null;
  }
};

boot();
