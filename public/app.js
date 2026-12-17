// OpenEye front end: a small single-page app with no dependencies.

// ---------- HTML helpers (everything interpolated is escaped unless wrapped in raw) ----------
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const raw = s => new Raw(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
function h(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => {
    const part = Array.isArray(v) ? v.map(x => (x instanceof Raw ? x.s : esc(x))).join('') : v instanceof Raw ? v.s : esc(v);
    out += part + strings[i + 1];
  });
  return raw(out);
}

// ---------- data ----------
const cache = new Map();
// With Hide cheaters on, every board and feed is asked for without marked cheaters (clean=1),
// so the lists fill up with the next players instead of showing gaps.
const hidingCheaters = () => document.documentElement.classList.contains('hide-cheaters');
async function get(path) {
  if (hidingCheaters() && path.startsWith('/api/') && !/^\/api\/(cheaters|status)\b/.test(path)) path += `${path.includes('?') ? '&' : '?'}clean=1`;
  const res = await fetch(path, {cache: 'no-store'});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? `Request failed (${res.status})`), {status: res.status});
  return data;
}
async function staticJson(path) {
  if (!cache.has(path)) cache.set(path, get(path));
  return cache.get(path);
}
let ITEMS, CLASSES, TOP_TIER;
async function loadCatalog() {
  const [items, classes] = await Promise.all([staticJson('/catalog/items.json'), staticJson('/catalog/classes.json')]);
  ITEMS = new Map(items.map(i => [i.id, i]));
  CLASSES = new Map(classes.map(c => [c.id, c]));
  TOP_TIER = {};
  // Best tier that can actually drop for each slot (from the server's loot tables).
  for (const i of items) if (i.topTier) TOP_TIER[i.slot] = i.tier;
}

// ---------- formatting ----------
const fmt = n => (n ?? 0).toLocaleString('en-US');
const BOARDS = {
  stars: {title: 'Stars', short: 'Stars', help: 'Class stars from each class’s best fame.'},
  base_fame: {title: 'Living fame', short: 'Living fame', help: 'Highest fame of a character that is still alive.'},
  fame_earned: {title: 'Fame earned', short: 'Fame earned', help: 'Every rise in living fame, added up. Living fame a player already had when tracking began counts as earned the day before.'},
  collection: {title: 'Collection', short: 'Collection', help: 'Different items personally looted from enemies.'},
  quests: {title: 'Quests', short: 'Quests', help: 'Assigned quests completed across all characters.'}
};
const STAT_NAMES = {0: 'HP', 3: 'MP', 20: 'ATT', 21: 'DEF', 22: 'SPD', 26: 'VIT', 27: 'WIS', 28: 'DEX'};
const SPANS = {week: 'This week', month: 'This month', all: 'All time'};

function ago(ts) {
  if (!ts) return 'unknown';
  const s = Math.floor(Date.now() / 1000) - ts;
  if (s < 60) return 'just now';
  const units = [[31536000, 'year'], [2592000, 'month'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
  for (const [n, u] of units) if (s >= n) { const v = Math.floor(s / n); return `${v} ${u}${v > 1 ? 's' : ''} ago`; }
}
const date = ts => (ts ? new Date(ts * 1000).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'}) : '');
const day = ts => (ts ? new Date(ts * 1000).toLocaleDateString(undefined, {dateStyle: 'medium'}) : '');
const when = ts => h`<time datetime="${new Date((ts ?? 0) * 1000).toISOString()}" title="${date(ts)}">${ago(ts)}</time>`;

function tierInfo(item) {
  if (!item) return {label: '', cls: ''};
  if (item.untiered) return {label: 'UT', cls: 'ut'};
  if (item.tier === null) return {label: '', cls: ''};
  // 'high' = the best tier that can drop in this slot (or above); every other tier is 'low'.
  return {label: `T${item.tier}`, cls: item.tier >= (TOP_TIER[item.slot] ?? 99) ? 'high' : 'low'};
}
function bag(item) {
  const t = tierInfo(item).cls;
  return t === 'ut' ? 'bag-ut' : t === 'high' ? 'bag-top' : '';
}

// ---------- sprites ----------
// Items are drawn as the game's inventory draws them: the 8px sprite at `scale` (4 is the
// client's 32px) with one sprite pixel of margin, so a 4x item fills a 40px slot like the game's.
// items.png keeps each sprite in a 16px cell, 4px in, so the box starts 3px into the cell.
// `classic` keeps the earlier look (the sprite in its whole 16px cell, on bordered slots
// coloured by bag), still used by Latest loot and the Loot page.
function itemSprite(id, scale = 4, {missing = false, classic = false} = {}) {
  const it = ITEMS.get(id);
  if (classic) {
    const size = 16 * scale;
    if (!it?.sprite) return h`<span class="sprite classic none" ${it ? raw(`data-tip="${Number(id)}"`) : ''} style="width:${size}px;height:${size}px"></span>`;
    const dye = dyeIcon(id, 4);
    if (dye) return h`<span class="sprite classic${missing ? ' missing' : ''}" data-tip="${id}" style="width:${size}px;height:${size}px;background:url(${dye}) 0 0 / 100% 100%"></span>`;
    return h`<span class="sprite classic${missing ? ' missing' : ''}" data-tip="${id}" style="width:${size}px;height:${size}px;background-size:${320 * scale}px auto;background-position:-${it.sprite.x * scale}px -${it.sprite.y * scale}px"></span>`;
  }
  const size = 10 * scale;
  if (!it?.sprite) return h`<span class="sprite none" ${it ? raw(`data-tip="${Number(id)}"`) : ''} style="width:${size}px;height:${size}px"></span>`;
  const dye = dyeIcon(id);
  if (dye) return h`<span class="sprite${missing ? ' missing' : ''}" data-tip="${id}" style="width:${size}px;height:${size}px;background:url(${dye}) 0 0 / 100% 100%"></span>`;
  return h`<span class="sprite${missing ? ' missing' : ''}" data-tip="${id}" style="width:${size}px;height:${size}px;background-size:${320 * scale}px auto;background-position:-${(it.sprite.x + 3) * scale}px -${(it.sprite.y + 3) * scale}px"></span>`;
}
function itemSlot(id, scale = 4, opts = {}) {
  const size = (opts.classic ? 16 : 10) * scale;
  if (id === -1 || id === null || id === undefined) return h`<span class="slot empty-slot${opts.classic ? ' classic' : ''}" title="Empty slot"><span style="width:${size}px;height:${size}px;display:inline-block"></span></span>`;
  const it = ITEMS.get(id);
  const t = tierInfo(it);
  const title = it ? `${it.name}${t.label ? ` (${t.label})` : ''}` : `Unknown item ${id}`;
  return h`<a class="slot ${bag(it)}${opts.classic ? ' classic' : ''}" href="/item/${id}" data-link aria-label="${title}">${itemSprite(id, scale, opts)}</a>`;
}
function classSprite(classId, size = 32, char = null) {
  const c = CLASSES.get(classId);
  if (!c) return h`<span class="sprite none" style="width:${size}px;height:${size}px"></span>`;
  const dyed = char && dyedSprite(classId, char.tex1, char.tex2);
  return h`<img class="cls" src="${dyed ?? `/catalog/classes/${c.slug}.png`}" width="${size}" height="${size}" alt="${c.name}" title="${c.name}">`;
}

// ---- Dyes and cloths ----
// Characters are drawn in the dyes and cloths they wore, the way the 2012 client does it
// (TextureRedrawer and its texture shader, read from client.swf): the sprite is scaled 5x;
// where its mask (dyes.png, cut from the client) is red, the first dye/cloth (tex1) replaces
// the colour, where it is green the second (tex2), each times the mask's brightness. A tex
// value's top byte is 1 for a dye (the low 24 bits are its colour) or a cloth's tile size
// (4, 5, 9 or 10, the low bits its index in that textile sheet); cloth tiles repeat one
// texel per pixel of the 5x sprite, so they are finer than the sprite's own pixels.
let DYES = null;
const imagePixels = src => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    resolve(g.getImageData(0, 0, c.width, c.height));
  };
  img.onerror = reject;
  img.src = src;
});
async function loadDyes() {
  try {
    const [meta, chars, textiles] = await Promise.all([staticJson('/catalog/dyes.json'), imagePixels('/catalog/dyes.png?v=2'), imagePixels('/catalog/textiles.png?v=2')]);
    DYES = {meta, chars, textiles, cache: new Map()};
  } catch { DYES = null; }
}
function dyeTexture(tex) {
  if (!tex) return null;
  const size = Math.floor(tex / 0x1000000) & 255, value = tex % 0x1000000;
  if (size === 1) { const rgb = [value >> 16 & 255, value >> 8 & 255, value & 255]; return () => rgb; }
  const sheet = DYES.meta.textiles[size];
  if (!sheet) return null;
  const per = Math.floor(sheet.width / size), cx = (value % per) * size, cy = sheet.y + Math.floor(value / per) * size;
  if (cy + size > sheet.y + sheet.height) return null;
  const t = DYES.textiles;
  return (x, y) => { const i = ((cy + y % size) * t.width + cx + x % size) * 4; return [t.data[i], t.data[i + 1], t.data[i + 2]]; };
}
// Draws row `row` of dyes.png (a sprite and its mask) recoloured by tex1/tex2, at 5x, with
// `pad` empty sprite pixels around it.
function dyedImage(row, tex1, tex2, pad = 0) {
  const key = `${row}:${tex1}:${tex2}:${pad}`;
  if (DYES.cache.has(key)) return DYES.cache.get(key);
  let url = null;
  if (row !== undefined) {
    const t1 = dyeTexture(tex1), t2 = dyeTexture(tex2), src = DYES.chars, size = (8 + 2 * pad) * 5;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d'), out = g.createImageData(size, size);
    for (let oy = 0; oy < 40; oy++) for (let ox = 0; ox < 40; ox++) {
      const sx = Math.floor(ox / 5), sy = row * 8 + Math.floor(oy / 5);
      const si = (sy * src.width + sx) * 4, mi = (sy * src.width + 8 + sx) * 4, di = ((oy + pad * 5) * size + ox + pad * 5) * 4;
      const mr = src.data[mi], mg = src.data[mi + 1], ma = src.data[mi + 3];
      const t = ma === 0 ? null : mr > 0 ? t1 && [t1, mr] : mg > 0 ? t2 && [t2, mg] : null;
      if (!t) { for (let k = 0; k < 4; k++) out.data[di + k] = src.data[si + k]; continue; }
      const [rgb, m] = [t[0](ox, oy), t[1] / 255];
      out.data[di] = rgb[0] * m; out.data[di + 1] = rgb[1] * m; out.data[di + 2] = rgb[2] * m; out.data[di + 3] = 255;
    }
    g.putImageData(out, 0, 0);
    url = c.toDataURL();
  }
  DYES.cache.set(key, url);
  return url;
}
function dyedSprite(classId, tex1, tex2) {
  if (!DYES || (!tex1 && !tex2)) return null;
  return dyedImage(DYES.meta.rows[classId], tex1, tex2);
}
// A dye or cloth item in its own colour, as a 16px item cell (8px art, 4px around it).
function dyeIcon(id, pad = 1) {
  const icon = DYES?.meta.icons?.[id];
  return icon ? dyedImage(icon.row, icon.tex1, icon.tex2, pad) : null;
}
// The dye or cloth items behind a character's look, for its death page.
function dyeItems(char) {
  if (!DYES || !char) return [];
  return [[char.tex1, 'clothing'], [char.tex2, 'accessory']].map(([tex, part]) => DYES.meta.items[tex]?.[part]).filter(id => id && ITEMS.has(id));
}
const className = id => CLASSES.get(id)?.name ?? 'Unknown class';
// Star colours and thresholds from the 2012 client (FameUtil.as): the colour steps up
// every <class count> stars, and a player with every star gets a plain white one.
const STAR_COLORS = ['#8a98de', '#314ddb', '#c1272d', '#f7931e', '#ffff00', '#ffffff'];
const STAR_COLOR_LIST = STAR_COLORS;
function starIcon(stars, size = 16) {
  if (stars === null || stars === undefined) return '';
  const tier = Math.min(5, Math.floor(stars / Math.max(1, CLASSES.size)));
  const label = `${fmt(stars)} star${stars === 1 ? '' : 's'}`;
  return h`<svg class="star" width="${size}" height="${size}" viewBox="0 0 24 24" role="img" aria-label="${label}"><title>${label}</title><path fill="${STAR_COLORS[tier]}" stroke="#1b1e26" stroke-width="1.6" stroke-linejoin="round" d="M12 1.8l3.1 6.5 7.1.9-5.2 4.9 1.3 7-6.3-3.4-6.3 3.4 1.3-7-5.2-4.9 7.1-.9z"/></svg>`;
}
// The crown: whoever has earned the most fame in the last 24 hours. It replaces their star
// next to their name everywhere, and sits beside it on their profile.
let CROWN = null;
async function loadCrown() {
  try { CROWN = (await get('/api/crown')).name?.toLowerCase() ?? null; } catch { /* keep the last holder */ }
}
const crowned = name => !!CROWN && String(name ?? '').toLowerCase() === CROWN;
function crownIcon(stars, size = 16, fill = null) {
  // Our own crown, filled with the same colour as the player's rank star (or `fill`).
  const tier = Math.min(5, Math.floor((stars ?? 0) / Math.max(1, CLASSES.size)));
  const STAR_COLORS = fill ? Array(6).fill(fill) : STAR_COLOR_LIST;
  const label = 'Most fame earned in the last 24 hours';
  return h`<svg class="crown" width="${size}" height="${size}" viewBox="0 0 24 24" role="img" aria-label="${label}"><title>${label}</title><path fill="${STAR_COLORS[tier]}" stroke="#1b1e26" stroke-width="1.6" stroke-linejoin="round" d="M2.5 7.5l5 4.5 4.5-8 4.5 8 5-4.5-1.8 12.5H4.3z"/><path fill="#1b1e26" fill-opacity=".28" d="M4 17.2h16l-.3 2.3H4.3z"/><circle cx="2.5" cy="7.2" r="1.5" fill="${STAR_COLORS[tier]}" stroke="#1b1e26" stroke-width="1.2"/><circle cx="12" cy="3.4" r="1.5" fill="${STAR_COLORS[tier]}" stroke="#1b1e26" stroke-width="1.2"/><circle cx="21.5" cy="7.2" r="1.5" fill="${STAR_COLORS[tier]}" stroke="#1b1e26" stroke-width="1.2"/></svg>`;
}
// Marked cheaters: accounts the game server has confirmed cheating (its hiscores'
// reviewed_accounts), by every name they have played under. The Hide cheaters switch leaves
// them out of the lists (crossed out where they stay). While they are shown, a poop takes the
// place of their star on the leaderboards (Rankings and Legends), or on every page if the
// visitor turns that on with the poop button in the settings menu.
let CHEATERS = new Map();
async function loadCheaters() {
  try { CHEATERS = new Map((await get('/api/cheaters')).cheaters.map(c => [c.name.toLowerCase(), c.since])); } catch { /* keep the last list */ }
}
const cheater = name => CHEATERS.has(String(name ?? '').toLowerCase());
let poopEverywhere = false;
try { poopEverywhere = localStorage.getItem('poopStars') === '1'; } catch { /* storage unavailable */ }
const onLeaderboard = () => /^\/(rankings|legends)(\/|$)/.test(location.pathname);
const pooped = name => cheater(name) && !hidingCheaters() && (poopEverywhere || onLeaderboard());
function poopIcon(stars, size = 16) {
  // Coloured like the rank star it replaces: one silhouette with a dark outline, nothing inside.
  const tier = Math.min(5, Math.floor((stars ?? 0) / Math.max(1, CLASSES.size)));
  const shape = '<rect x="2" y="15" width="20" height="7.5" rx="3.6"/><rect x="4.8" y="9.6" width="14.4" height="6.6" rx="3.2"/><path d="M8 10.6c0-2.6 1.8-3.9 4-4.1 1.2-.1 1.6-1.2 1-2.9 2.9.6 4.2 2.8 4 4.9-.1 1.2-.5 2.1-1 2.1z"/>';
  return h`<svg class="poop" width="${size}" height="${size}" viewBox="0 0 24 24" role="img" aria-label="Cheater"><title>Cheater</title><g fill="#1b1e26" stroke="#1b1e26" stroke-width="3" stroke-linejoin="round">${raw(shape)}</g><g fill="${STAR_COLOR_LIST[tier]}">${raw(shape)}</g></svg>`;
}
const rankIcon = (name, stars, size = 16, star = true) => (pooped(name) ? poopIcon(stars, size) : crowned(name) ? crownIcon(stars, size) : star ? starIcon(stars, size) : '');
const playerLink = (name, stars, {star = true} = {}) => h`<span class="player${cheater(name) ? ' is-cheater' : ''}">${rankIcon(name, stars, 16, star)}<a href="/player/${encodeURIComponent(name)}" data-link>${name}</a></span>`;
// Bots have no player page, so their name is plain text with a badge.
const ownerLink = d => (d.is_bot ? h`<span class="who">${d.name} <span class="badge bot" title="A computer-controlled character run by the game server">Bot</span></span>`
  : d.is_guest ? h`<span class="who">${d.name} <span class="badge" title="A player on an account that never chose a name; not on the hiscores, so no profile">Guest</span></span>`
  : playerLink(d.player ?? d.name, d.player_stars));
const discordIcon = id => (id ? h`<a class="discord" href="https://discord.com/users/${id}" rel="noopener" title="Discord account linked" aria-label="Discord profile"><svg viewBox="0 0 16 12" width="16" height="12" aria-hidden="true"><path fill="#8b9cf7" d="M13.5 1A13 13 0 0 0 10.3 0l-.4.8a12 12 0 0 0-3.8 0L5.7 0a13 13 0 0 0-3.2 1C.4 4 0 7 .2 9.9A13 13 0 0 0 4.1 12l.8-1.3a8 8 0 0 1-1.3-.6l.3-.2a9 9 0 0 0 8.2 0l.3.2-1.3.6.8 1.3a13 13 0 0 0 3.9-2c.3-3.4-.5-6.3-2.3-8.9ZM5.4 8.3c-.8 0-1.4-.7-1.4-1.6s.6-1.6 1.4-1.6 1.4.7 1.4 1.6-.6 1.6-1.4 1.6Zm5.2 0c-.8 0-1.4-.7-1.4-1.6s.6-1.6 1.4-1.6S12 5.8 12 6.7s-.6 1.6-1.4 1.6Z"/></svg></a>` : '');
const gear = (equipment, scale = 4, count = 4) => h`<span class="gear">${(equipment ?? []).slice(0, count).map(id => itemSlot(id, scale))}</span>`;

// ---------- in-game item tooltips ----------
// The text of each tooltip is built from the game data by tools/tooltip.mjs, which is a
// port of the 2012 client's EquipmentToolTip. This part only draws it the way the client
// does: same box, colours, sizes, spacing, icon treatment and mouse-following position.
const TIP = {data: null, el: null, for: null, sheet: null, icons: new Map()};
// The tooltip boxes are sized from their text, so wait for the tooltip font as well.
const loadTips = () => (TIP.data ??= Promise.all([
  staticJson('/catalog/tooltips.json'),
  ...['14px', '16px', '700 16px'].map(f => document.fonts?.load(`${f} "Tooltip Sans"`).catch(() => {}))
]).then(([tips]) => tips, () => { TIP.data = null; return {}; }));
const tipColor = c => (/^#[0-9a-f]{6}$/i.test(c ?? '') ? c : '#b3b3b3');

// TextureRedrawer.redraw(): the sprite scaled up on a canvas with 12px of room around it,
// darkened towards the bottom (GlowRedrawer's gradient), given a 1px black outline at 80%
// (OUTLINE_FILTER) and a soft black shadow (GLOW_FILTER).
function gameTexture(img, sx, sy, w, h, scale) {
  const src = document.createElement('canvas');
  src.width = w; src.height = h;
  const s = src.getContext('2d');
  s.drawImage(img, sx, sy, w, h, 0, 0, w, h);
  const px = s.getImageData(0, 0, w, h).data;
  const W = w * scale + 24, H = h * scale + 24;
  const tex = new ImageData(W, H), d = tex.data;
  for (let y = 0; y < H; y++) {
    const g = Math.max(0, ((y + 0.5) / H * 255 - 127) / 128 * 0x28);
    for (let x = 0; x < W; x++) {
      const tx = Math.floor((x - 12) / scale), ty = Math.floor((y - 12) / scale);
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
      const i = (ty * w + tx) * 4, o = (y * W + x) * 4;
      if (!px[i + 3]) continue;
      d[o] = Math.max(0, px[i] - g); d[o + 1] = Math.max(0, px[i + 1] - g); d[o + 2] = Math.max(0, px[i + 2] - g); d[o + 3] = px[i + 3];
    }
  }
  const solid = Uint8Array.from({length: W * H}, (_, i) => d[i * 4 + 3] > 0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (solid[y * W + x]) continue;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) near = x + dx >= 0 && x + dx < W && solid[(y + dy) * W + x + dx] === 1;
    if (near) d[(y * W + x) * 4 + 3] = 204;
  }
  const flat = document.createElement('canvas');
  flat.width = W; flat.height = H;
  flat.getContext('2d').putImageData(tex, 0, 0);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const c = out.getContext('2d');
  c.shadowColor = 'rgba(0,0,0,0.6)';
  c.shadowBlur = 7;
  c.drawImage(flat, 0, 0);
  return out;
}
const sheetReady = () => new Promise(resolve => {
  if (!TIP.sheet) { TIP.sheet = new Image(); TIP.sheet.src = '/catalog/items.png?v=2'; }
  if (TIP.sheet.complete && TIP.sheet.naturalWidth) resolve(TIP.sheet); else TIP.sheet.addEventListener('load', () => resolve(TIP.sheet), {once: true});
});
// An item drawn the way the client does: tooltips use size 60 (3x, cropped by 4px), inventory slots size 80 (4x).
async function itemTexture(item, scale) {
  const key = `${item.id}:${scale}`;
  if (!TIP.icons.has(key)) TIP.icons.set(key, gameTexture(await sheetReady(), item.sprite.x + 4, item.sprite.y + 4, 8, 8, scale));
  return TIP.icons.get(key);
}
async function tipIcon(canvas, item) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 40, 40);
  if (!item?.sprite) return;
  const icon = await itemTexture(item, 3);
  ctx.clearRect(0, 0, 40, 40);
  ctx.drawImage(icon, -4, -4);
}

const tipLines = lines => lines.map(line => h`<div>${line.length ? line.map(([text, color]) => (color ? h`<span style="color:${tipColor(color)}">${text}</span>` : text)) : raw('&#8203;')}</div>`);
const tipBreak = () => raw('<div class="itip-line" aria-hidden="true"><svg width="226" height="8" viewBox="0 0 226 8"><path d="M4 0l4 4-4 4-4-4zM222 0l4 4-4 4-4-4zM4 3h218v2H4z"/></svg></div>');

async function showTip(target, x, y) {
  TIP.for = target;
  if (!TIP.el) {
    TIP.el = document.createElement('div');
    TIP.el.className = 'itip';
    TIP.el.setAttribute('role', 'tooltip');
    document.body.append(TIP.el);
  }
  const el = TIP.el;
  if (target.dataset.tipStats) {
    const [cls, list] = target.dataset.tipStats.split('|');
    const stats = list.split(',').map(Number), c = CLASSES.get(Number(cls)), max = c?.max;
    const n = max ? STAT_KEYS.filter(([k], i) => stats[i] >= max[k]).length : null;
    el.innerHTML = String(h`<div class="itip-title itip-text">${n === null ? 'Stats' : `${n} of 8 maxed`}</div>
      <div class="itip-stats">${STAT_KEYS.map(([k, label], i) => {
        const done = max && stats[i] >= max[k];
        return h`<span class="${done ? 'maxed' : ''}"><b>${label}</b>${stats[i]}${max ? h`<i>/${max[k]}</i>` : ''}</span>`;
      })}</div>`);
    el.hidden = false;
    return moveTip(x, y);
  }
  // TextToolTip: a bold white title and a grey line, in the same box (used by the Nexus button).
  if (target.dataset.tipTitle) {
    // data-tip-crown: the title is a crown holder, drawn with their crown (its value is their stars).
    const crown = target.dataset.tipCrown !== undefined ? h`${crownIcon(Number(target.dataset.tipCrown), 16)} ` : '';
    el.innerHTML = String(h`<div class="itip-title itip-text${crown ? ' itip-crowned' : ''}">${crown}${target.dataset.tipTitle}</div><div class="itip-desc itip-text">${target.dataset.tipText ?? ''}</div>`);
    el.hidden = false;
    return moveTip(x, y);
  }
  const id = Number(target.dataset.tip);
  const tip = (await loadTips())[id];
  if (TIP.for !== target || !tip) return;
  el.innerHTML = String(h`
    <div class="itip-head"><canvas width="40" height="40"></canvas>
      <div class="itip-name"><div class="itip-title">${tip.t}</div>${tip.r ? h`<div class="itip-tier"${tip.r === 'UT' ? raw(' style="color:#8a2be2"') : ''}>${tip.r}</div>` : ''}</div></div>
    <div class="itip-desc">${tip.d}</div>
    ${tip.e.length ? h`${tipBreak()}<div class="itip-fx">${tipLines(tip.e)}</div>` : ''}
    ${tip.x.length ? h`${tipBreak()}<div class="itip-req">${tip.x.map(([text, color, bold]) => h`<div style="color:${tipColor(color)}${bold ? ';font-weight:700' : ''}">${text}</div>`)}</div>` : ''}`);
  tipIcon(el.querySelector('canvas'), ITEMS.get(id));
  el.hidden = false;
  // SimpleText.updateMetrics(): the title and description boxes grow by 4px for every line.
  for (const [sel, lh] of [['.itip-title', 19], ['.itip-desc', 17]]) {
    const box = el.querySelector(sel);
    box.style.height = '';
    const lines = Math.max(1, Math.round((box.getBoundingClientRect().height - 4) / lh));
    box.style.height = `${lines * (lh + 4)}px`;
  }
  // A title taller than the icon sticks out above it, and the box grows to fit.
  const name = el.querySelector('.itip-name');
  el.style.paddingTop = `${6 + Math.max(0, (name.offsetHeight - 40) / 2)}px`;
  moveTip(x, y);
}
// ToolTip.position(): right of the mouse on the left half of the screen, left of it on the
// right half; below it in the top third, above it otherwise; never closer than 12px to an edge.
function moveTip(mx, my) {
  const el = TIP.el;
  if (!el || el.hidden) return;
  const w = el.offsetWidth, hgt = el.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
  let x = mx < vw / 2 ? mx + 6 : mx - w - 7;
  let y = my < vh / 3 ? my + 6 : my - hgt - 7;
  x = Math.max(6, Math.min(x, vw - w - 6));
  y = Math.max(6, Math.min(y, vh - hgt - 6));
  el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
function hideTip() {
  TIP.for = null;
  if (TIP.el) TIP.el.hidden = true;
}
const tipTarget = node => {
  const el = node?.closest?.('.slot, [data-tip], [data-tip-title], [data-tip-stats]');
  return el?.matches('[data-tip], [data-tip-title], [data-tip-stats]') ? el : el?.querySelector('[data-tip]') ?? null;
};
document.addEventListener('pointerover', e => {
  if (e.pointerType === 'touch') return;
  const t = tipTarget(e.target);
  if (t && t !== TIP.for) showTip(t, e.clientX, e.clientY);
});
document.addEventListener('pointermove', e => { if (TIP.for) moveTip(e.clientX, e.clientY); });
document.addEventListener('pointerout', e => {
  if (!TIP.for) return;
  const from = tipTarget(e.target), to = tipTarget(e.relatedTarget);
  if (from === TIP.for && to !== TIP.for) hideTip();
});
document.addEventListener('focusin', e => {
  const t = e.target.matches?.(':focus-visible') ? tipTarget(e.target) : null;
  if (!t) return;
  const r = t.getBoundingClientRect();
  showTip(t, r.right, r.bottom);
});
document.addEventListener('focusout', hideTip);
document.addEventListener('pointerdown', hideTip);
document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });

// ---------- small SVG charts ----------
function sparkline(points, {width = 220, height = 36} = {}) {
  if (points.length < 2) return '';
  const max = Math.max(1, ...points.map(p => p.v));
  const t0 = points[0].t, t1 = points.at(-1).t || t0 + 1;
  const xy = points.map(p => [((p.t - t0) / (t1 - t0 || 1)) * width, height - 2 - (p.v / max) * (height - 4)]);
  return h`<svg class="spark" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><polyline points="${xy.map(p => p.join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-width="2" shape-rendering="crispEdges"/></svg>`;
}

// Axis ticks on round numbers (1, 2, 2.5 or 5 times a power of ten), from 0 up past the top value.
function niceTicks(max, count = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / count, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw && (s >= 1 || mag < 1)) ?? Math.max(1, Math.ceil(raw));
  const unit = Math.max(1, step);
  const ticks = [];
  for (let v = 0; v < max + unit; v += unit) ticks.push(v);
  return ticks;
}
const fmtShort = n => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${+(n / 1e3).toFixed(1)}k` : fmt(n));
// Time ticks on whole local hours or days, at most `count` of them.
function timeTicks(t0, t1, count = 5) {
  const H = 3600, D = 86400;
  const steps = [H, 2 * H, 3 * H, 6 * H, 12 * H, D, 2 * D, 7 * D, 14 * D, 30 * D, 61 * D, 91 * D];
  const step = steps.find(s => (t1 - t0) / s <= count) ?? steps.at(-1);
  const start = new Date(t0 * 1000);
  if (step < D) start.setMinutes(0, 0, 0); else start.setHours(0, 0, 0, 0);
  const out = [];
  for (let t = start.getTime() / 1000; t <= t1; ) {
    if (t >= t0) out.push(t);
    const d = new Date(t * 1000);
    if (step < D) d.setHours(d.getHours() + step / H); else d.setDate(d.getDate() + step / D);
    t = d.getTime() / 1000;
  }
  const label = t => {
    const d = new Date(t * 1000);
    return step < D && (d.getHours() || d.getMinutes()) ? d.toLocaleTimeString(undefined, {hour: 'numeric'}) : d.toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
  };
  return out.map(t => ({t, label: label(t)}));
}
// Stars, collection and quests only change in whole steps; fame moves in between updates.
const STEPPED = new Set(['stars', 'collection', 'quests']);
let chartIds = 0;

/**
 * A history graph: the line over a soft fill, round-number gridlines, dates along the bottom
 * and a hover readout on every update. Times before `estimatedUntil` are drawn dashed over a
 * hatched band, since they were worked out rather than seen.
 */
function historyChart(history, key, {title = BOARDS[key]?.title ?? key, estimatedUntil = null, fame = key.includes('fame') || key === 'earned', width = 760} = {}) {
  // Drawn at the width it will show at (when known), so labels keep their size on phones.
  const W = Math.max(320, Math.round(width)), H = W < 560 ? 220 : 260, L = 58, R = 16, T = 18, B = 34;
  if (history.length < 2 && !(history.length === 1 && history[0][key])) {
    const v = history[0]?.[key] ?? 0;
    return h`<p class="empty" style="padding-left:0">${title} has stayed at ${fmt(v)}${history[0] ? h` since ${day(history[0].at)}` : ''}. The graph appears once it changes.</p>`;
  }
  const id = `hc${++chartIds}`, stepped = STEPPED.has(key);
  const nowTs = Math.floor(Date.now() / 1000);
  const pts = history.map(r => ({t: r.at, v: r[key] ?? 0}));
  pts.push({t: Math.max(nowTs, pts.at(-1).t + 1), v: pts.at(-1).v, now: true});
  const t0 = pts[0].t, t1 = pts.at(-1).t;
  const ticks = niceTicks(Math.max(...pts.map(p => p.v)));
  const vmax = ticks.at(-1);
  const x = t => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - R);
  const y = v => T + (1 - v / vmax) * (H - T - B);
  const r1 = n => Math.round(n * 10) / 10;
  let d = `M${r1(x(pts[0].t))},${r1(y(pts[0].v))}`;
  for (let i = 1; i < pts.length; i++) {
    d += stepped || pts[i].now ? ` H${r1(x(pts[i].t))} V${r1(y(pts[i].v))}` : ` L${r1(x(pts[i].t))},${r1(y(pts[i].v))}`;
  }
  const area = `${d} V${y(0)} H${x(t0)} Z`;
  const est = estimatedUntil && estimatedUntil > t0 ? Math.min(x(estimatedUntil), W - R) : null;
  const last = pts.at(-1);
  // Hover bands: each update owns the stretch closest to it.
  const shown = pts.filter((p, i) => i === 0 || p.now || p.v !== pts[i - 1].v || !stepped);
  const bands = shown.map((p, i) => {
    const a = i ? (x(shown[i - 1].t) + x(p.t)) / 2 : L, b = i < shown.length - 1 ? (x(p.t) + x(shown[i + 1].t)) / 2 : W - R;
    return {p, a, b};
  });
  return h`<svg class="chart${fame ? ' chart-fame' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title} over time, from ${fmt(pts[0].v)} to ${fmt(last.v)}">
    <defs>
      <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".38"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient>
      <pattern id="${id}h" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" class="hatch"/></pattern>
      ${est !== null ? h`<clipPath id="${id}e"><rect x="0" y="0" width="${est}" height="${H}"/></clipPath><clipPath id="${id}t"><rect x="${est}" y="0" width="${W}" height="${H}"/></clipPath>` : ''}
    </defs>
    ${est !== null ? h`<rect class="est-band" x="${L}" y="${T}" width="${Math.max(0, est - L)}" height="${H - T - B}" fill="url(#${id}h)"/>
      ${est - L > 70 ? h`<text class="est-label" x="${L + 8}" y="${T + 16}">Estimated</text>` : ''}` : ''}
    ${ticks.map(v => h`<line class="grid${v ? '' : ' base'}" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 10}" y="${y(v) + 5}" text-anchor="end">${fmtShort(v)}</text>`)}
    ${timeTicks(t0, t1, W < 560 ? 3 : 5).filter(k => x(k.t) > L + 90 && x(k.t) < W - R - 50).map(k => h`<line class="tick" x1="${x(k.t)}" x2="${x(k.t)}" y1="${H - B}" y2="${H - B + 5}"/><text class="axis" x="${x(k.t)}" y="${H - 9}" text-anchor="middle">${k.label}</text>`)}
    <text class="axis" x="${L}" y="${H - 9}">${new Date(t0 * 1000).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}</text>
    <text class="axis" x="${W - R}" y="${H - 9}" text-anchor="end">Now</text>
    <path class="area" d="${area}" fill="url(#${id}g)"/>
    ${est !== null ? h`<path class="line est" d="${d}" clip-path="url(#${id}e)"/><path class="line" d="${d}" clip-path="url(#${id}t)"/>` : h`<path class="line" d="${d}"/>`}
    <circle class="end-ring" cx="${x(last.t)}" cy="${y(last.v)}" r="7"/><circle class="end-dot" cx="${x(last.t)}" cy="${y(last.v)}" r="4"/>
    ${bands.map(({p, a, b}) => h`<g class="hov" data-tip-title="${fmt(p.v)} ${title.toLowerCase()}" data-tip-text="${p.now ? 'Now' : date(p.t)}${estimatedUntil && p.t < estimatedUntil ? ' (estimated)' : ''}">
      <rect class="hit" x="${a}" y="${T}" width="${Math.max(1, b - a)}" height="${H - T - B}"/>
      <line class="cross" x1="${x(p.t)}" x2="${x(p.t)}" y1="${T}" y2="${H - B}"/>
      <circle class="hdot" cx="${x(p.t)}" cy="${y(p.v)}" r="5"/>
    </g>`)}
  </svg>`;
}

// ---------- views ----------
const main = document.getElementById('main');
const view = (html) => { main.innerHTML = String(html); };
const loading = () => view(h`<p class="loading">Loading…</p>`);

// ---- First-find auras ----
// Each rare UT glows in its own colours: the two most prominent colours of its sprite and its
// brightest highlight (built from the sprite sheet by tools/codex/auras.mjs). Common UTs get none.
let AURAS = {};
async function loadAuras() { AURAS = await staticJson('/catalog/auras.json').catch(() => ({})); }
function auraOf(id) {
  const it = ITEMS.get(id);
  return it && !it.commonUt ? AURAS[id] ?? null : null;
}
const auraStyle = t => (t ? `--aura-a:${t.a};--aura-b:${t.b};--aura-s:${t.s}` : '');
// A small effect per UT or matching set, themed on the item (colours still from its sprite).
const AURA_FX = {
  flame: {label: 'Flickering flames', items: ['Demon Blade']},
  bubbles: {label: 'Rising bubbles', items: ['Coral Bow', 'Coral Ring', 'Coral Silk Armor', 'Coral Venom Trap']},
  ghost: {label: 'Ghostly wisps', items: ["Captain's Ring", 'Spectral Cloth Armor', 'Spirit Dagger', 'Ghostly Prism', 'Doom Bow']},
  sand: {label: 'Drifting sand', items: ['Ring of the Sphinx', 'Ring of the Nile', 'Ring of the Pyramid']},
  lightning: {label: 'Crackling lightning', items: ['Quiver of Thunder', 'Scepter of Fulmination']},
  toxic: {label: 'Bubbling fumes', items: ['Experimental Ring', 'Robe of the Mad Scientist']},
  holy: {label: 'Holy light', items: ['Tome of Purification', 'Chasuble of Holy Light', 'Tome of Holy Protection']},
  glint: {label: 'Crystal glints', items: ['Crystal Sword', 'Crystal Wand']},
  stars: {label: 'Orbiting stars', items: ['Cloak of the Planewalker', 'Staff of Extreme Prejudice']},
  dust: {label: 'Falling stone dust', items: ['Ancient Stone Sword']},
  pentagon: {label: 'Five turning points', items: ['Seal of Blasphemous Prayer']},
  cubes: {label: 'Tumbling cubes', items: ['Dirk of Cronus']},
  conflict: {label: 'Opposing motes', items: ['Orb of Conflict']},
  ward: {label: 'Protective ward', items: ['Shield of Ogmur']},
  bulwark: {label: 'Warding runes', items: ['Wand of the Bulwark']},
  stomp: {label: 'Heavy stomp', items: ['Helm of the Juggernaut']},
  revive: {label: 'Rising soul light', items: ['Amulet of Resurrection']}
};
const FX_BY_NAME = new Map(Object.entries(AURA_FX).flatMap(([k, f]) => f.items.map(n => [n, k])));
const auraFx = id => FX_BY_NAME.get(ITEMS.get(id)?.name) ?? 'sparks';
const firstFind = (id, title = '', {classic = false} = {}) => h`<span class="first-find fx-${auraFx(id)}"${title ? raw(` title="${esc(title)}"`) : ''}>${itemSlot(id, classic ? 2 : 4, {classic})}${raw('<i class="p"></i>'.repeat(6))}</span>`;

// ---- Graves ----
// The gravestone a death leaves, by the server's rule (src/world.rs finish_death): with no
// base stat maxed, Gravestone 1/2/3 by level (1, under 20, 20); with n maxed, Gravestone
// 3 + n (1 to 6), 10 (7) or 11 (8). Stats come from the death record when the server sends
// them, otherwise from the character's last seen stats; unknown stats show a plain grave.
let GRAVES = null;
async function loadGraves() {
  if (!GRAVES) GRAVES = await staticJson('/catalog/graves.json').catch(() => ({sheet: {width: 0}, graves: {}}));
  return GRAVES;
}
function deathMaxed(d) {
  const max = CLASSES.get(d.class)?.max;
  if (!max || !Array.isArray(d.base_stats) || d.base_stats.length !== 8) return null;
  return [['hp'], ['mp'], ['att'], ['def'], ['spd'], ['dex'], ['vit'], ['wis']].filter(([k], i) => d.base_stats[i] >= max[k]).length;
}
function graveType(d) {
  const n = deathMaxed(d);
  if (n === null) return 0x725;
  if (n === 0) return d.level === 1 ? 0x723 : (d.level ?? 1) < 20 ? 0x724 : 0x725;
  return n === 7 ? 0x734 : n === 8 ? 0x735 : 0x725 + n;
}
function graveSprite(d, scale = 2) {
  const g = GRAVES?.graves?.[graveType(d)];
  if (!g) return '';
  return h`<span class="grave-sprite" role="img" aria-label="${g.name}" style="width:${g.w * scale}px;height:${g.h * scale}px;background-size:${GRAVES.sheet.width * scale}px auto;background-position:-${g.x * scale}px -${g.y * scale}px"></span>`;
}
const graveBadge = (d, scale = 2) => {
  const n = deathMaxed(d);
  return h`<span class="grave${n === 8 ? ' hl' : ''}"${n === null ? raw(' title="Stats at death unknown"') : statsTipAttr(d.class, d.base_stats)}>${graveSprite(d, scale)}<span>${n === null ? '?' : n}/8</span></span>`;
};

// ---- Page arrows ----
// Left and right buttons styled after the game's minimap zoom buttons, with a page counter;
// clicking the page number lets you type the page to go to.
const ARROW = dir => raw(`<svg viewBox="0 0 8 8" width="10" height="10" aria-hidden="true"><path d="${dir === 'left' ? 'M6 0 L6 8 L1 4 Z' : 'M2 0 L2 8 L7 4 Z'}" fill="currentColor"/></svg>`);
function mountPager(el, {pages, page = 1, onPage}) {
  let current = Math.min(Math.max(1, page), Math.max(1, pages));
  const draw = () => {
    el.hidden = pages <= 1;
    el.innerHTML = String(h`
      <button type="button" class="zoom-btn" data-step="-1" aria-label="Previous page" ${current <= 1 ? raw('disabled') : ''}>${ARROW('left')}</button>
      <span class="page-count"><button type="button" class="page-num" aria-label="Go to page">${current}</button><span class="muted"> / ${pages}</span></span>
      <button type="button" class="zoom-btn" data-step="1" aria-label="Next page" ${current >= pages ? raw('disabled') : ''}>${ARROW('right')}</button>`);
  };
  const go = n => {
    const next = Math.min(Math.max(1, Math.round(n) || 1), pages);
    if (next !== current) { current = next; onPage(current); }
    draw();
  };
  el.addEventListener('click', e => {
    const step = e.target.closest('[data-step]');
    if (step) return go(current + Number(step.dataset.step));
    const num = e.target.closest('.page-num');
    if (!num) return;
    const input = document.createElement('input');
    Object.assign(input, {type: 'number', min: 1, max: pages, value: current, className: 'page-input'});
    input.setAttribute('aria-label', `Page, 1 to ${pages}`);
    num.replaceWith(input);
    input.focus(); input.select();
    let done = false;
    const finish = ok => { if (done) return; done = true; ok ? go(Number(input.value)) : draw(); };
    input.addEventListener('keydown', k => { if (k.key === 'Enter') finish(true); if (k.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  });
  draw();
}

// Low-level deaths in a row: when the same player loses several characters under level 10
// one after another, the run is folded into one line ("5 low-level deaths by Pyx") that opens
// to show them, so a burst of quick deaths does not push everyone else off the list.
const LOW_LEVEL = 10;
const lowLevel = d => Number.isFinite(d.level) && d.level < LOW_LEVEL;
function foldDeaths(rows) {
  const out = [];
  for (const d of rows) {
    const last = out.at(-1);
    if (lowLevel(d) && last && last.low && last.account === d.account) { last.rows.push(d); continue; }
    out.push({low: lowLevel(d), account: d.account, rows: [d]});
  }
  return out.map(g => (g.rows.length > 1 ? {group: g.rows} : {death: g.rows[0]}));
}
function foldSummary(rows) {
  const levels = rows.map(d => d.level), times = rows.map(d => d.died_at).filter(Boolean);
  const lo = Math.min(...levels), hi = Math.max(...levels);
  const span = times.length > 1 ? Math.max(...times) - Math.min(...times) : 0;
  const over = span < 60 ? 'within a minute' : span < 3600 ? `over ${Math.round(span / 60)} minutes` : span < 86400 ? `over ${Math.round(span / 3600)} hour${Math.round(span / 3600) === 1 ? '' : 's'}` : `over ${Math.round(span / 86400)} days`;
  return `Level${lo === hi ? ` ${lo}` : `s ${lo}–${hi}`}, ${over}`;
}

// A folded run shows its newest death, then "4 more similar deaths · Show" opening the rest.
let foldSeq = 0;
const foldToggle = (n, id, rows) => h`<button type="button" class="fold-more" data-fold-toggle="${id}" aria-expanded="false" title="${foldSummary(rows)}">${n} more similar death${n === 1 ? '' : 's'} · <span class="fold-word">Show</span></button>`;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fold-toggle]');
  if (!b) return;
  const open = b.getAttribute('aria-expanded') !== 'true';
  b.setAttribute('aria-expanded', String(open));
  b.querySelector('.fold-word').textContent = open ? 'Hide' : 'Show';
  document.querySelectorAll(`[data-fold-member="${b.dataset.foldToggle}"]`).forEach(r => { r.hidden = !open; });
});

function deathRows(rows, {showPlayer = true, limit = Infinity} = {}) {
  if (!rows.length) return h`<p class="empty">No deaths recorded yet.</p>`;
  const entries = (showPlayer ? foldDeaths(rows) : rows.map(d => ({death: d}))).slice(0, limit);
  return h`<ul class="rows">${entries.map(e => {
    if (!e.group) return deathRow(e.death, showPlayer);
    const id = `f${++foldSeq}`, [first, ...rest] = e.group;
    return h`${deathRow(first, showPlayer)}<li class="fold-line">${foldToggle(rest.length, id, e.group)}</li>${rest.map(d => deathRow(d, showPlayer, id))}`;
  })}</ul>`;
}
function deathRow(d, showPlayer, member = null) {
  return h`<li${member ? raw(` class="fold-member" data-fold-member="${member}" hidden`) : ''}>
    ${classSprite(d.class, 32, d)}
    <span class="grow">
      <a class="title" href="/death/${d.account}/${d.char_id}" data-link>${showPlayer ? h`${d.is_bot ? starIcon(d.player_stars) : rankIcon(d.name, d.player_stars)}${d.name}` : `${d.level ? `Level ${d.level} ` : ''}${className(d.class)}`}</a>
      <span class="sub">${showPlayer ? `${className(d.class)}${d.level ? `, level ${d.level}` : ''}` : ''}${d.killed_by ? raw(`${showPlayer ? ', ' : ''}killed by <span class="killed">${esc(d.killed_by)}</span>`) : ''}${d.died_at ? raw(` ${when(d.died_at)}`) : ''}</span>
    </span>
    ${gear(d.equipment)}
    ${graveBadge(d, 1)}
    <span class="num fame">${fmt(d.total_fame)}</span>
  </li>`;
}

async function home() {
  const s = await get('/api/summary');
  const st = s.status.server;
  const online = st?.ok ? h`<span class="light on"></span>` : st ? h`<span class="light off"></span>` : h`<span class="light"></span>`;
  const dayPoints = s.status.day.filter(r => r.ok).map(r => ({t: r.at, v: r.players ?? 0}));
  const hasData = s.counts.players > 0;
  view(h`
    <section class="hero">
      <p>Rankings, ${s.status.features.characters ? 'living characters, ' : ''}item collections and every player death, recorded from the live Open RotMG server around the clock.</p>
    </section>
    ${!hasData ? h`<div class="notice"><strong>Fetching the latest data.</strong> This page fills in within a few minutes.</div>` : ''}
    <section class="panel fame-box" aria-labelledby="fame-box-title">
      <header><h2 id="fame-box-title"><img class="fame-icon" src="/icons/fame.png" width="24" height="24" alt="">Most fame earned</h2>
        <nav class="fame-span" aria-label="Period">${FAME_SPANS.map(([d, label]) => h`<button type="button" data-days="${d}" aria-pressed="${d === 1}">${label}</button>`)}</nav></header>
      <div id="fame-top">${fameTop(s.fameToday, 1)}</div>
      <div id="crown-line">${crownLine(s.crowns ?? [], 1)}</div>
    </section>
    <div class="home-trio">
      ${loyalBox(s.loyal)}
      ${memorialBox(s.fallen)}
      ${strongestBox(s.living, s.status.features.characters)}
    </div>
    <section class="panel status-strip" aria-label="Server status">
      ${online}
      ${st && !st.ok && s.status.lastUp ? h`<div class="stat down" title="Last answered ${date(s.status.lastUp)}"><strong data-down-since="${s.status.lastUp}">${downFor(s.status.lastUp)}</strong><span>server unreachable</span></div>`
        : h`<div class="stat"><strong>${st?.ok ? fmt(st.players) : '–'}</strong><span>${st?.ok ? 'playing now' : st ? 'server unreachable' : 'checking server'}</span></div>`}
      <div class="stat"><strong>${s.status.peak24h ?? '–'}</strong><span>24h peak</span></div>
      <div class="stat"${s.status.peakAllTime?.at ? raw(` title="Set ${esc(date(s.status.peakAllTime.at))}"`) : ''}><strong>${s.status.peakAllTime ? fmt(s.status.peakAllTime.players) : '–'}</strong><span>all-time peak</span></div>
      <div class="stat"><strong>${fmt(s.counts.players)}</strong><span>registered players</span></div>
      <div class="stat"><strong>${fmt(s.counts.distinctItems)}<span class="muted"> / ${fmt(s.counts.collectible)}</span></strong><span>items discovered</span></div>
      ${sparkline(dayPoints)}
    </section>
    <div class="grid-2">
      <section class="panel">
        <header><h2>Latest level 20 deaths</h2><a href="/graveyard" data-link>Graveyard</a></header>
        ${s.recentDeaths.length ? deathRows(s.recentDeaths, {limit: 8}) : h`<p class="empty">No level 20 player has died yet.</p>`}
      </section>
      <section class="panel">
        <header><h2>Latest loot</h2><a href="/items" data-link>All items</a></header>
        ${s.recentFinds.length ? h`<ul class="rows">${s.recentFinds.slice(0, 10).map(f => h`<li style="${f.first ? auraStyle(auraOf(f.item)) : ''}">
          ${f.first ? firstFind(f.item, 'First ever found on the server', {classic: true}) : itemSlot(f.item, 2, {classic: true})}
          <span class="grow"><span class="title">${ITEMS.get(f.item)?.name ?? `Item ${f.item}`}</span>
          <span class="sub">${playerLink(f.name, f.stars)} ${when(f.found_at)}${f.first ? h` <span class="first-tag">First!</span>` : ''}</span></span>
          <span class="tier ${tierInfo(ITEMS.get(f.item)).cls}">${tierInfo(ITEMS.get(f.item)).label}</span>
        </li>`)}</ul>` : h`<p class="empty">No rare drops recorded yet.</p>`}
      </section>
    </div>
    <section class="panel" style="margin-top:24px">
      <header><h2>Top players</h2><a href="/rankings/stars" data-link>Full rankings</a></header>
      <div class="table-wrap"><table>
        <thead><tr>${Object.keys(BOARDS).map(b => h`<th><a href="/rankings/${b}" data-link>${BOARDS[b].title}</a></th>`)}</tr></thead>
        <tbody>${[0, 1, 2, 3, 4].map(i => h`<tr>${Object.keys(BOARDS).map(b => {
          const p = s.top[b][i];
          return p ? h`<td><span class="muted">${p.rank}.</span> ${playerLink(p.name, p.stars, {star: false})} <span class="${b.includes('fame') ? 'fame' : 'hl'}">${fmt(p[b])}</span></td>` : h`<td class="muted">–</td>`;
        })}</tr>`)}</tbody>
      </table></div>
    </section>`);
  if (!hasData) setTimeout(() => /^\/(homevault\/?)?$/.test(location.pathname) && route(), 15000);
  // While the server is unreachable, count up the time since it last answered.
  const down = main.querySelector('[data-down-since]');
  if (down) {
    const timer = setInterval(() => {
      if (!down.isConnected) return clearInterval(timer);
      down.textContent = downFor(Number(down.dataset.downSince));
    }, 1000);
  }
  // The fame box's period: today, this week or this month (remembered in this browser).
  const spanNav = main.querySelector('.fame-span');
  const pickSpan = async days => {
    spanNav.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.days) === days)));
    try { localStorage.setItem('fameSpan', String(days)); } catch { /* storage unavailable */ }
    const r = days === 1 ? {players: s.fameToday, crowns: s.crowns} : await get(`/api/fame-earned?days=${days}`).catch(() => null);
    const box = document.getElementById('fame-top'), line = document.getElementById('crown-line');
    if (r && box) box.innerHTML = String(fameTop(r.players, days));
    if (r && line) line.innerHTML = String(crownLine(r.crowns ?? [], days));
  };
  spanNav.addEventListener('click', e => { const b = e.target.closest('button'); if (b) pickSpan(Number(b.dataset.days)); });
  let saved = 1;
  try { saved = Number(localStorage.getItem('fameSpan')) || 1; } catch { /* storage unavailable */ }
  if (saved !== 1 && FAME_SPANS.some(([d]) => d === saved)) pickSpan(saved);
  fillLoyal(s.loyal);
}

// ---- Homepage boxes ----
// How long since the game server last answered: 45s, 12m 34s, 2h 05m, 1d 3h.
function downFor(since) {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - since);
  const d = Math.floor(s / 86400), hr = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return d ? `${d}d ${hr}h` : hr ? `${hr}h ${String(m).padStart(2, '0')}m` : m ? `${m}m ${String(sec).padStart(2, '0')}s` : `${sec}s`;
}
const FAME_SPANS = [[1, 'Day'], [7, 'Week'], [30, 'Month']];
const fameTop = (list, days) => (list.length ? h`<ol class="fame-top">${list.map((f, i) => h`<li>
  <span class="place">${i + 1}</span>
  ${playerLink(f.name, f.stars)}
  <span class="gain">+${fmt(f.fame)}</span>
</li>`)}</ol>` : h`<p class="empty">Nobody has earned fame in the last ${days === 1 ? '24 hours' : days === 7 ? 'week' : 'month'} yet.</p>`);
// Who wore the crown over the same period, each holder in the colour of their rank star. Holders
// whose stars share a colour get darker shades of it in turn (the most time first), and lighter
// ones once a shade would be too dark to see on the strip.
const starColor = stars => STAR_COLOR_LIST[Math.min(5, Math.floor((stars ?? 0) / Math.max(1, CLASSES.size)))];
function shade(hex, step) {
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const mix = (to, f) => rgb.map(c => Math.round(c + (to - c) * f));
  // Darker first while still visible, then lighter; skipping any too close to one already used.
  const shades = [rgb];
  for (const c of [...[0.18, 0.36, 0.54, 0.72].map(f => mix(0, f)).filter(c => lum(c) >= 55), ...[0.3, 0.55, 0.8].map(f => mix(255, f))]) {
    if (shades.every(o => Math.hypot(o[0] - c[0], o[1] - c[1], o[2] - c[2]) > 30)) shades.push(c);
  }
  return `#${shades[step % shades.length].map(c => c.toString(16).padStart(2, '0')).join('')}`;
}
/** Everyone who wore the crown in a list of reigns, most time first. */
function crownHolders(reigns) {
  const held = new Map();
  for (const [a, b, acc, name, stars] of reigns) if (acc !== null) {
    const e = held.get(acc) ?? {acc, name, stars, t: 0, n: 0, longest: null};
    e.t += b - a; e.n++;
    if (!e.longest || b - a > e.longest[1] - e.longest[0]) e.longest = [a, b];
    held.set(acc, e);
  }
  return [...held.values()].sort((x, y) => y.t - x.t);
}
function crownColors(holders) {
  const seen = new Map(), color = new Map();
  for (const e of holders) {
    const base = starColor(e.stars), n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    color.set(e.acc, shade(base, n));
  }
  return color;
}
function crownLine(reigns, days) {
  const holders = crownHolders(reigns);
  if (!holders.length) return '';
  const color = crownColors(holders);
  // Just the strip: hovering a stretch names who held the crown and for how long.
  return h`<div class="crown-line"><a href="/crown" data-link>Crown · ${days === 1 ? '24h' : `${days}d`}</a>${crownStrip(reigns, reigns[0][0], r => ({cls: 'held', color: color.get(r[2])}), {times: false})}<span>now</span></div>`;
}
// Oryx's most loyal: the enemy with the most level 20 player kills on record.
function loyalBox(l) {
  // .ly-a and .ly-b are free layers each theme can dress the box with (see style.css).
  return h`<section class="panel trio-box loyal-box" aria-labelledby="loyal-title">
    <i class="ly-a" aria-hidden="true"></i><i class="ly-b" aria-hidden="true"></i>
    <header><h2 id="loyal-title">Oryx’s most loyal</h2></header>
    <div class="trio-body">${l ? h`<span class="trio-pic loyal-sprite" id="loyal-sprite"></span>
      <span class="trio-text"><span class="trio-name" id="loyal-name">${l.name}</span>
      <span class="trio-line"><strong>${fmt(l.kills)}</strong> level 20 player${l.kills === 1 ? '' : 's'} slain</span>
      <span class="trio-line">Latest ${when(l.last)}</span></span>` : h`<p class="empty">No level 20 player has fallen yet.</p>`}</div>
  </section>`;
}
async function fillLoyal(l) {
  if (!l) return;
  const k = (await loadKillers())(l.name), e = k.enemy;
  const slot = document.getElementById('loyal-sprite'), n = document.getElementById('loyal-name');
  if (!slot) return;
  slot.innerHTML = String(e ? h`<a href="/enemy/${e.id}" data-link aria-label="${k.name}">${k.icon(48)}</a>` : k.icon(48));
  if (n) n.innerHTML = String(e ? h`<a href="/enemy/${e.id}" data-link>${k.name}</a>` : k.name);
}
// The most stats maxed (then fame) among a list of deaths or characters.
const strongestOf = (list, maxed) => list.map(x => ({x, n: maxed(x) ?? -1})).sort((a, b) => b.n - a.n || (b.x.total_fame ?? b.x.fame ?? 0) - (a.x.total_fame ?? a.x.fame ?? 0))[0]?.x ?? null;
const charMaxed = c => { const max = CLASSES.get(c.class)?.max; return max && c.stats?.length === 8 ? STAT_KEYS.filter(([k], i) => c.stats[i] >= max[k]).length : null; };
// Daily memorial: the grave of the most-maxed player death of the last 24 hours.
function memorialBox(fallen) {
  const d = strongestOf(fallen, deathMaxed);
  return h`<section class="panel trio-box memorial-box" aria-labelledby="memorial-title">
    <header><h2 id="memorial-title">Daily memorial</h2></header>
    <div class="trio-body">${d ? h`<a class="trio-pic" href="/death/${d.account}/${d.char_id}" data-link aria-label="Death of ${d.player}'s ${className(d.class)}">${graveSprite(d, 3)}</a>
      <span class="trio-text"><span class="trio-name">Here lies ${playerLink(d.player, null, {star: false})}</span>
      <span class="trio-line">${d.level ? `Level ${d.level} ` : ''}${className(d.class)} · ${statsMaxed(d.class, d.base_stats, deathMaxed(d))}</span>
      <span class="trio-line">${d.killed_by ? h`Killed by <span class="killed">${d.killed_by}</span> · ` : ''}${when(d.died_at)}</span></span>`
      : h`<p class="empty">No one has fallen in the last 24 hours.</p>`}</div>
  </section>`;
}
// Realm's strongest: the living character with the most stats maxed (then fame).
function strongestBox(living, on) {
  const c = on ? strongestOf(living, charMaxed) : null;
  return h`<section class="panel trio-box strongest-box" aria-labelledby="strongest-title">
    <header><h2 id="strongest-title">Realm’s strongest</h2></header>
    <div class="trio-body">${c ? h`<a class="trio-pic" href="/player/${encodeURIComponent(c.name)}" data-link aria-label="${c.name}'s profile">${classSprite(c.class, 48, c)}</a>
      <span class="trio-text"><span class="trio-name">${playerLink(c.name, c.stars)}</span>
      <span class="trio-line">Level ${c.level} ${className(c.class)} · ${statsMaxed(c.class, c.stats, charMaxed(c))}</span>
      <span class="trio-line"><span class="fame">${fmt(c.fame)}</span> fame</span></span>` : h`<p class="empty">No living characters to show yet.</p>`}</div>
  </section>`;
}

// ---- x/8 maxed, with the stats behind it on hover ----
// data-tip-stats carries the class and its 8 base stats; the tooltip lists them with the
// maxed ones in gold, so what is maxed shows at a glance.
const statsTipAttr = (cls, stats) => (Array.isArray(stats) && stats.length === 8 ? raw(` data-tip-stats="${Number(cls)}|${stats.map(Number).join(',')}"`) : '');
const statsMaxed = (cls, stats, n) => h`<span class="maxed-count${n === 8 ? ' hl' : ''}"${statsTipAttr(cls, stats)}>${n === null || n === undefined ? '?' : n}/8</span>`;

// Ranking tabs: the player boards, then Best characters.
const boardTabs = current => h`<nav class="tabs" aria-label="Ranking boards">${Object.entries(BOARDS).map(([k, b]) => h`<a href="/rankings/${k}" data-link ${k === current ? raw('aria-current="page"') : ''}>${b.title}</a>`)}<a href="/rankings/characters" data-link ${current === 'characters' ? raw('aria-current="page"') : ''}>Best characters</a><a href="/rankings/enemies" data-link ${current === 'enemies' ? raw('aria-current="page"') : ''}>Deadliest enemies</a></nav>`;

// Best characters: living characters of ranked players, by fame, by stats maxed (x/8, then
// fame) or by gear: the summed fame bonus % of the 4 equipped items, the same total the
// server pays out as "Well Equipped" on death.
const CHAR_SORTS = {
  fame: {title: 'Fame', help: 'Living characters by their current fame.'},
  maxed: {title: 'Maxed stats', help: 'Living characters by how many of their 8 stats are maxed, then by fame.'},
  gear: {title: 'Best gear', help: 'Living characters by the fame bonus of their equipment (the "Well Equipped" bonus paid on death), then by fame. Rarer gear carries a bigger bonus.'}
};
const gearBonus = equipment => (equipment ?? []).slice(0, 4).reduce((n, id) => n + (ITEMS.get(id)?.fameBonus ?? 0), 0);
async function bestCharacters() {
  const params = new URLSearchParams(location.search);
  const sort = CHAR_SORTS[params.get('sort')] ? params.get('sort') : 'fame';
  const dead = params.get('dead') === '1';
  const max20 = params.get('level') === '20';
  const [{characters}] = await Promise.all([get(`/api/characters${dead ? '?dead=1' : ''}`), loadGraves()]);
  const rows = characters.filter(c => !max20 || c.level >= 20).map(c => {
    const max = CLASSES.get(c.class)?.max;
    const known = max && Array.isArray(c.stats) && c.stats.length === 8;
    return {...c, maxed: known ? STAT_KEYS.filter(([k], i) => c.stats[i] >= max[k]).length : null, bonus: gearBonus(c.equipment)};
  });
  // Unknown stats (deaths from before stats were recorded) sort after every known count.
  const key = {fame: c => [c.fame], maxed: c => [c.maxed ?? -1, c.fame], gear: c => [c.bonus, c.fame]}[sort];
  rows.sort((a, b) => { const x = key(a), y = key(b); return (y[0] - x[0]) || ((y[1] ?? 0) - (x[1] ?? 0)) || (b.level ?? 0) - (a.level ?? 0) || a.char_id - b.char_id; });
  // Ties are broken by fame, then level, so every character gets its own rank.
  rows.forEach((c, i) => { c.rank = i + 1; });
  const link = changes => {
    const q = new URLSearchParams({...(sort !== 'fame' ? {sort} : {}), ...(dead ? {dead: '1'} : {}), ...(max20 ? {level: '20'} : {})});
    for (const [k, v] of Object.entries(changes)) { if (v === null) q.delete(k); else q.set(k, v); }
    const qs = q.toString();
    return `/rankings/characters${qs ? `?${qs}` : ''}`;
  };
  const draw = (filter = '') => {
    const f = filter.toLowerCase();
    const shown = rows.filter(c => c.name.toLowerCase().includes(f) || className(c.class).toLowerCase().includes(f));
    document.getElementById('char-body').innerHTML = String(shown.length ? h`${shown.map(c => h`<tr class="${c.rank === 1 ? 'top1' : ''}">
      <td class="rank">${c.rank}</td>
      <td>${dead ? h`<a class="who" href="/death/${c.account}/${c.char_id}" data-link>${classSprite(c.class, 32, c)} <span>${className(c.class)}</span></a>` : h`<span class="who">${classSprite(c.class, 32, c)} <span>${className(c.class)}</span></span>`}</td>
      <td>${playerLink(c.name, c.stars)}</td>
      <td class="n">${c.level ?? '–'}</td>
      <td class="n fame${sort === 'fame' ? ' main-metric' : ''}">${fmt(c.fame)}</td>
      <td class="n${sort === 'maxed' ? ' main-metric' : ''}${c.maxed === 8 ? ' hl' : ''}">${dead ? graveBadge({...c, base_stats: c.stats}, 1) : statsMaxed(c.class, c.stats, c.maxed)}</td>
      <td class="n${sort === 'gear' ? ' main-metric' : ''}">${c.bonus ? `+${c.bonus}%` : '0%'}</td>
      <td>${gear(c.equipment)}</td>
      ${dead ? h`<td>${c.died_at ? when(c.died_at) : ''}</td>` : ''}
    </tr>`)}` : h`<tr><td colspan="${dead ? 9 : 8}" class="empty">${rows.length ? `No characters match “${filter}”.` : max20 ? `No ${dead ? 'dead' : 'living'} level 20 characters yet.` : dead ? 'No player deaths yet.' : 'No living characters yet.'}</td></tr>`);
  };
  document.title = 'Best characters | OpenEye';
  view(h`
    <div class="page-head"><div><h1>Rankings</h1></div></div>
    ${boardTabs('characters')}
    <div class="controls">
      <nav class="tabs" style="margin:0" aria-label="Sort characters">${Object.entries(CHAR_SORTS).map(([k, o]) => h`<a href="${link({sort: k === 'fame' ? null : k})}" data-link ${k === sort ? raw('aria-current="page"') : ''}>${o.title}</a>`)}</nav>
      <label class="sr" for="char-filter">Filter characters</label><input id="char-filter" type="search" placeholder="Filter by player or class">
      <span class="muted">${fmt(rows.length)} ${dead ? 'dead' : 'living'}${max20 ? ' level 20' : ''} characters</span>
      <label class="check" style="margin-left:auto"><input type="checkbox" id="char-max20" ${max20 ? raw('checked') : ''}> Level 20</label>
      <nav class="tabs" style="margin:0" aria-label="Alive or dead">
        <a href="${link({dead: null})}" data-link ${!dead ? raw('aria-current="page"') : ''}>Alive</a>
        <a href="${link({dead: '1'})}" data-link ${dead ? raw('aria-current="page"') : ''}>Dead</a>
      </nav>
    </div>
    <section class="panel"><div class="table-wrap"><table class="chars-board">
      <thead><tr><th>Rank</th><th>Character</th><th>Player</th><th class="n">Level</th><th class="n"${sort === 'fame' ? raw(' aria-sort="descending"') : ''}>Fame</th><th class="n"${sort === 'maxed' ? raw(' aria-sort="descending"') : ''}>Maxed</th><th class="n"${sort === 'gear' ? raw(' aria-sort="descending"') : ''}>Gear bonus</th><th>Equipment</th>${dead ? h`<th>Died</th>` : ''}</tr></thead>
      <tbody id="char-body"></tbody>
    </table></div></section>`);
  draw();
  document.getElementById('char-filter').addEventListener('input', e => draw(e.target.value));
  document.getElementById('char-max20').addEventListener('change', e => navigate(link({level: e.target.checked ? '20' : null}), true));
}

// Deadliest enemies: what has killed the most players (as recorded in the graveyard), or only
// level 20 players.
async function deadliestEnemies() {
  const max20 = new URLSearchParams(location.search).get('level') === '20';
  const [{enemies: rows}, killer] = await Promise.all([get(`/api/deadliest${max20 ? '?level=20' : ''}`), loadKillers()]);
  document.title = 'Deadliest enemies | OpenEye';
  const draw = (filter = '') => {
    const f = filter.toLowerCase();
    const shown = rows.filter(r => r.name.toLowerCase().includes(f));
    document.getElementById('enemy-body').innerHTML = String(shown.length ? h`${shown.map(r => {
      const k = killer(r.name), e = k.enemy;
      return h`<tr class="${r.rank === 1 ? 'top1' : ''}">
        <td class="rank">${r.rank}</td>
        <td>${e ? h`<a class="who" href="/enemy/${e.id}" data-link>${k.icon(32)} <span>${k.name}</span></a>` : h`<span class="who">${k.icon(32)} <span>${k.name}</span></span>`}</td>
        <td class="n main-metric">${fmt(max20 ? r.kills20 : r.kills)}</td>
        ${max20 ? '' : h`<td class="n">${fmt(r.kills20)}</td>`}
        <td>${r.last ? when(r.last) : ''}</td>
      </tr>`;
    })}` : h`<tr><td colspan="${max20 ? 4 : 5}" class="empty">${rows.length ? `No enemies match “${filter}”.` : max20 ? 'No level 20 player has died yet.' : 'No player deaths recorded yet.'}</td></tr>`);
  };
  view(h`
    <div class="page-head"><div><h1>Rankings</h1></div></div>
    ${boardTabs('enemies')}
    <div class="controls">
      <label class="sr" for="enemy-filter">Filter enemies</label><input id="enemy-filter" type="search" placeholder="Filter by enemy">
      <span class="muted">${fmt(rows.length)} enem${rows.length === 1 ? 'y' : 'ies'}</span>
      <label class="check" style="margin-left:auto"><input type="checkbox" id="enemy-max20" ${max20 ? raw('checked') : ''}> Level 20</label>
    </div>
    <section class="panel"><div class="table-wrap"><table>
      <thead><tr><th>Rank</th><th>Enemy</th><th class="n" aria-sort="descending">${max20 ? 'Level 20 players killed' : 'Players killed'}</th>${max20 ? '' : h`<th class="n">Level 20</th>`}<th>Latest kill</th></tr></thead>
      <tbody id="enemy-body"></tbody>
    </table></div></section>`);
  draw();
  document.getElementById('enemy-filter').addEventListener('input', e => draw(e.target.value));
  document.getElementById('enemy-max20').addEventListener('change', e => navigate(`/rankings/enemies${e.target.checked ? '?level=20' : ''}`, true));
}

async function rankings(board) {
  if (board === 'total_fame') return navigate('/rankings/fame_earned', true); // retired board
  if (board === 'characters') return bestCharacters();
  if (board === 'enemies') return deadliestEnemies();
  if (!BOARDS[board]) return notFound();
  const {players} = await get(`/api/rankings/${board}`);
  // Columns stay in the same order on every board; the selected one is highlighted.
  const cols = Object.keys(BOARDS);
  const draw = (filter = '') => {
    const rows = players.filter(p => p.name.toLowerCase().includes(filter.toLowerCase()));
    document.getElementById('rank-body').innerHTML = String(rows.length ? h`${rows.map(p => h`<tr class="${p.rank === 1 ? 'top1' : ''}">
      <td class="rank">${p.rank}</td>
      <td><span class="who">${playerLink(p.name, p.stars)} ${discordIcon(p.discord_id)}</span></td>
      ${cols.map(c => h`<td class="n${c === board ? ' main-metric' : ''}${c.includes('fame') ? ' fame' : ''}">${fmt(p[c])}</td>`)}
    </tr>`)}` : h`<tr><td colspan="${cols.length + 2}" class="empty">No players match “${filter}”.</td></tr>`);
  };
  view(h`
    <div class="page-head"><div><h1>Rankings</h1></div></div>
    ${boardTabs(board)}
    <div class="controls"><label class="sr" for="rank-filter">Filter players</label><input id="rank-filter" type="search" placeholder="Filter by name"><span class="muted">${fmt(players.length)} ranked players</span></div>
    <section class="panel"><div class="table-wrap"><table>
      <thead><tr><th>Rank</th><th>Player</th>${cols.map(c => h`<th class="n"${c === board ? raw(' aria-sort="descending"') : ''}><a href="/rankings/${c}" data-link>${BOARDS[c].short}</a></th>`)}</tr></thead>
      <tbody id="rank-body"></tbody>
    </table></div></section>`);
  draw();
  document.getElementById('rank-filter').addEventListener('input', e => draw(e.target.value));
}

// ---- Profile stats: small charts drawn from the player's own record ----
const shortDay = ts => new Date(ts * 1000).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
const statCard = (title, sub, body) => h`<section class="stat-card"><header><h3>${title}</h3>${sub ? h`<span class="muted">${sub}</span>` : ''}</header>${body}</section>`;
const pctH = (v, max) => `${max ? Math.max(v ? 3 : 0, Math.round((v / max) * 1000) / 10) : 0}%`;

function deathClassCard(deaths) {
  if (!deaths.length) return '';
  const by = new Map();
  for (const d of deaths) {
    const e = by.get(d.class) ?? {cls: d.class, n: 0, best: 0, levels: 0, sample: d};
    e.n++; e.best = Math.max(e.best, d.total_fame ?? 0); e.levels += d.level ?? 0;
    by.set(d.class, e);
  }
  const rows = [...by.values()].sort((a, b) => b.n - a.n || b.best - a.best);
  const max = rows[0].n;
  return statCard('Deaths by class', `${fmt(deaths.length)} death${deaths.length === 1 ? '' : 's'} across ${rows.length} class${rows.length === 1 ? '' : 'es'}`, h`
    <ul class="hbars">${rows.slice(0, 6).map(r => h`<li data-tip-title="${className(r.cls)}" data-tip-text="${fmt(r.n)} death${r.n === 1 ? '' : 's'} · average level ${Math.round(r.levels / r.n)} · best ${fmt(r.best)} fame">
      ${classSprite(r.cls, 24, r.sample)}<span class="hb-name">${className(r.cls)}</span>
      <span class="hb-track"><i style="width:${pctH(r.n, max)}"></i></span><span class="hb-n">${fmt(r.n)}</span>
    </li>`)}</ul>
    ${rows.length > 6 ? h`<p class="stat-foot">And ${rows.length - 6} more class${rows.length - 6 === 1 ? '' : 'es'}.</p>` : ''}`);
}

function nemesisCard(deaths, killer) {
  const by = new Map();
  for (const d of deaths) if (d.killed_by) by.set(d.killed_by, (by.get(d.killed_by) ?? 0) + 1);
  if (!by.size) return '';
  const rows = [...by.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const max = rows[0][1], [top, topN] = rows[0];
  return statCard('Nemesis', h`<b>${top}</b>${topN > 1 ? `, ${topN} kills` : ''}`, h`
    <ul class="hbars nemesis">${rows.slice(0, 5).map(([name, n]) => {
      const k = killer(name), e = k.enemy;
      const label = h`${k.icon(24)}<span class="hb-name">${k.name}</span>`;
      return h`<li>${e ? h`<a class="hb-who" href="/enemy/${e.id}" data-link>${label}</a>` : h`<span class="hb-who">${label}</span>`}
        <span class="hb-track"><i style="width:${pctH(n, max)}"></i></span><span class="hb-n">${fmt(n)}</span></li>`;
    })}</ul>`);
}

const dayKey = ts => { const d = new Date(ts * 1000); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
/** Fame earned on each of the last 30 days (the viewer's days), oldest first. */
function fameByDay(gains, estimatedBefore) {
  if (!gains.length) return [];
  const sums = new Map();
  for (const g of gains) {
    const k = dayKey(g.at), e = sums.get(k) ?? {v: 0, est: true};
    e.v += g.amount;
    e.est &&= Boolean(estimatedBefore) && g.at < estimatedBefore;
    sums.set(k, e);
  }
  const end = new Date(); end.setHours(0, 0, 0, 0);
  const start = new Date(Math.max(gains[0].at * 1000, end.getTime() - 29 * 86400000)); start.setHours(0, 0, 0, 0);
  const days = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const at = d.getTime() / 1000, next = new Date(d); next.setDate(next.getDate() + 1);
    const e = sums.get(dayKey(at));
    days.push({at, v: e?.v ?? 0, est: e?.est ?? (Boolean(estimatedBefore) && next.getTime() / 1000 <= estimatedBefore)});
  }
  return days;
}

function fameDaysCard(days) {
  if (!days.some(d => d.v)) return '';
  const max = Math.max(...days.map(d => d.v)), best = days.reduce((a, b) => (b.v > a.v ? b : a));
  const today = days.at(-1);
  const labels = [days[0], days[Math.floor((days.length - 1) / 2)], today].filter((d, i, a) => a.indexOf(d) === i);
  return statCard('Fame per day', h`Best: <b class="fame">${fmt(best.v)}</b> on ${shortDay(best.at)}`, h`
    <div class="bars fame-bars" role="img" aria-label="Fame earned per day, best ${fmt(best.v)} on ${shortDay(best.at)}">
      ${days.map(d => h`<span class="bar${d.est ? ' est' : ''}${d === best ? ' best' : ''}" data-tip-title="${fmt(d.v)} fame" data-tip-text="${new Date(d.at * 1000).toLocaleDateString(undefined, {weekday: 'long', month: 'short', day: 'numeric'})}${d.est ? ' (estimated)' : ''}"><i style="height:${pctH(d.v, max)}"></i></span>`)}
    </div>
    <div class="bar-axis">${labels.map(d => h`<span>${d === today ? 'Today' : shortDay(d.at)}</span>`)}</div>
    <p class="stat-foot">Today so far: <b class="fame">${fmt(today.v)}</b> fame${days.some(d => d.est && d.v) ? ' · striped days are estimated' : ''}</p>`);
}

const lasted = s => {
  const d = Math.floor(s / 86400), hr = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${hr}h` : hr ? `${hr}h ${m}m` : `${Math.max(1, m)}m`;
};
/**
 * A strip of crown reigns from t0 to now. `paint` gives each reign its class and colour;
 * every reign, gaps included, says on hover who held the crown and for how long, and a
 * reign with a holder links to their profile.
 */
function crownStrip(reigns, t0, paint, {times = true} = {}) {
  const nowTs = Math.floor(Date.now() / 1000);
  const pos = t => Math.max(0, Math.min(100, ((t - t0) / Math.max(1, nowTs - t0)) * 100));
  return h`<div class="crown-strip" role="img" aria-label="Who held the crown, ${shortDay(t0)} to now">${reigns.map(r => {
    const [a, b, , name, stars] = r, {cls = '', color = ''} = paint(r);
    const tip = raw(`${name ? `data-tip-crown="${Number(stars) || 0}" ` : ''}data-tip-title="${esc(!times ? name ?? 'Nobody' : name ? `${name} wore the crown` : 'Nobody wore the crown')}" data-tip-text="${esc(times ? `${lasted(b - a)} · ${date(a)} to ${b >= nowTs - 120 ? 'now' : date(b)}` : lasted(b - a))}"`);
    const style = `left:${pos(a)}%;width:${pos(b) - pos(a)}%${color ? `;background:${color}` : ''}`;
    return name ? h`<a class="${cls}" href="/player/${encodeURIComponent(name)}" data-link style="${style}" ${tip}></a>` : h`<span class="none" style="${style}" ${tip}></span>`;
  })}</div>`;
}

/** How long the player has led the daily fame board, and when, on a strip from the start of records to now. */
function crownCard(reigns, account, stars) {
  const mine = reigns.filter(r => r[2] === account);
  if (!mine.length) return '';
  const nowTs = Math.floor(Date.now() / 1000), t0 = reigns[0][0];
  const total = mine.reduce((n, [a, b]) => n + (b - a), 0);
  const longest = mine.reduce((x, c) => (c[1] - c[0] > x[1] - x[0] ? c : x));
  const holding = mine.at(-1)[1] >= nowTs - 120;
  return statCard('Time holding the crown', holding ? h`<b>Wearing it now</b>` : h`Last held ${when(mine.at(-1)[1])}`, h`
    <div class="crown-total">${crownIcon(stars, 30)}<b>${lasted(total)}</b><span class="muted">as #1 in fame earned (last 24 hours)</span></div>
    ${crownStrip(reigns, t0, r => (r[2] === account ? {cls: 'mine'} : {cls: 'other'}))}
    <div class="bar-axis"><span>${shortDay(t0)}</span><span>Now</span></div>
    <p class="stat-foot">${fmt(mine.length)} reign${mine.length === 1 ? '' : 's'} · longest ${lasted(longest[1] - longest[0])}, from ${date(longest[0])} · hover the dark parts to see who had it</p>`);
}

function profileStats(data, p, estimated, killer) {
  const cards = [
    [deathClassCard(data.deaths), 'half'],
    [nemesisCard(data.deaths, killer), 'half'],
    [crownCard(data.crowns ?? [], p.account, p.stars), 'half'],
    [fameDaysCard(fameByDay(data.fameGains, estimated ? p.first_seen : null)), 'wide']
  ].filter(([c]) => c);
  // Half-width cards go in pairs; one left on its own stretches across.
  const halves = cards.filter(([, w]) => w === 'half');
  if (halves.length % 2) halves.at(-1)[1] = 'wide';
  return cards.length ? h`<section class="panel" style="margin-top:24px"><header><h2>Stats</h2></header><div class="panel-body stat-grid">${cards.map(([c, w]) => h`<div class="stat-cell${w === 'wide' ? ' wide' : ''}">${c}</div>`)}</div></section>` : '';
}

// ---- The Crown: every reign since records began ----
const CROWN_SPANS = [[1, '24 hours'], [7, '7 days'], [30, '30 days'], [0, 'All time']];
const ordinal = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const crownWho = (name, stars, size = 16) => h`<span class="player${cheater(name) ? ' is-cheater' : ''}">${pooped(name) ? poopIcon(stars, size) : crownIcon(stars, size)}<a href="/player/${encodeURIComponent(name)}" data-link>${name}</a></span>`;

async function crownPage() {
  const d = await get('/api/crown-history');
  document.title = 'The Crown | OpenEye';
  const reigns = d.reigns, all = crownHolders(reigns), allColors = crownColors(all);
  const last = reigns.at(-1), cur = last && last[2] !== null ? last : null;
  const lengths = reigns.map(r => r[1] - r[0]).sort((a, b) => b - a);
  const leader = d.board[0], second = d.board[1];

  // Handovers: each reign that began by taking the crown from someone (or from nobody).
  const handovers = [], pairs = new Map(), days = new Map();
  reigns.forEach((r, i) => {
    if (!i || r[2] === null) return;
    const prev = reigns[i - 1];
    handovers.push({at: r[0], to: r, from: prev[2] === null ? null : prev});
    const k = new Date(r[0] * 1000).toDateString();
    days.set(k, (days.get(k) ?? 0) + 1);
    if (prev[2] === null) return;
    const [x, y] = [prev, r].sort((p, q) => p[2] - q[2]), key = `${x[2]}:${y[2]}`;
    const e = pairs.get(key) ?? {a: x, b: y, n: 0, took: new Map()};
    e.n++; e.took.set(r[2], (e.took.get(r[2]) ?? 0) + 1);
    pairs.set(key, e);
  });
  const rivals = [...pairs.values()].sort((p, q) => q.n - p.n).slice(0, 5);
  const ended = reigns.filter(r => r[2] !== null && r !== cur);
  const briefest = ended.filter(r => r[1] - r[0] >= 60).sort((p, q) => (p[1] - p[0]) - (q[1] - q[0]))[0];
  const longest = reigns.filter(r => r[2] !== null).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0];
  const mostReigns = [...all].sort((p, q) => q.n - p.n || q.t - p.t)[0];
  const busiest = [...days.entries()].sort((p, q) => q[1] - p[1])[0];
  const totalTime = Math.max(1, d.now - d.from);

  const raceMax = Math.max(1, ...d.board.map(b => b.fame));
  const hero = cur ? h`
    <div class="crown-hero-main">
      <div class="crown-hero-icon" aria-hidden="true">${crownIcon(cur[4], 76)}</div>
      <div class="crown-hero-text">
        <p class="crown-eyebrow">Wearing the crown</p>
        <h1 class="crown-holder${cheater(cur[3]) ? ' is-cheater' : ''}"><a href="/player/${encodeURIComponent(cur[3])}" data-link>${cur[3]}</a></h1>
        <dl class="crown-facts">
          <div><dt>Reign</dt><dd class="gold" data-reign-since="${cur[0]}">${downFor(cur[0])}</dd>
            <span>${lengths.indexOf(cur[1] - cur[0]) >= 0 ? `${ordinal(lengths.indexOf(cur[1] - cur[0]) + 1)} longest of ${fmt(lengths.length)}` : ''}</span></div>
          <div><dt>Fame in 24h</dt><dd class="fame">+${fmt(leader?.fame ?? 0)}</dd><span>most of anyone</span></div>
          <div><dt>Lead</dt><dd>${second ? `+${fmt(leader.fame - second.fame)}` : '—'}</dd><span>${second ? h`over ${second.name}` : 'unchallenged'}</span></div>
          <div data-tip-title="If nobody earns more fame" data-tip-text="${d.forecast ? `Fame earned over 24 hours ago stops counting, so ${d.forecast.next ? `${d.forecast.next.name} would take the crown` : 'the crown would be left empty'} at ${date(d.forecast.until)}.` : 'Nothing is due to change.'}">
            <dt>Safe until</dt><dd>${d.forecast ? new Date(d.forecast.until * 1000).toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'}) : '—'}</dd>
            <span>${d.forecast?.next ? h`then ${d.forecast.next.name}` : 'if nobody earns more'}</span></div>
        </dl>
      </div>
    </div>` : h`<div class="crown-hero-main"><div class="crown-hero-icon empty" aria-hidden="true">${crownIcon(0, 76, '#5a4630')}</div>
      <div class="crown-hero-text"><p class="crown-eyebrow">The crown</p><h1 class="crown-holder">Unclaimed</h1><p class="muted">Nobody has earned fame in the last 24 hours. The first to earn any takes it.</p></div></div>`;

  view(h`
    <section class="crown-hero" aria-label="Current crown holder">
      ${hero}
      <div class="crown-race">
        <h2>The race <span>fame earned, last 24 hours</span></h2>
        ${d.board.length ? h`<ol>${d.board.map((b, i) => h`<li class="${i ? '' : 'lead'}">
          <span class="place">${i + 1}</span>
          <span class="who">${i ? playerLink(b.name, b.stars) : crownWho(b.name, b.stars)}</span>
          <span class="race-bar"><i style="width:${(b.fame / raceMax) * 100}%"></i></span>
          <span class="race-n">+${fmt(b.fame)}</span>
        </li>`)}</ol>` : h`<p class="muted">No fame earned in the last 24 hours.</p>`}
      </div>
    </section>

    <section class="panel crown-timeline">
      <header><h2>Timeline</h2><nav class="tabs mini-tabs" aria-label="Period">${CROWN_SPANS.map(([n, label]) => h`<button type="button" data-crown-span="${n}">${label}</button>`)}</nav></header>
      <div class="panel-body" id="crown-timeline"></div>
    </section>

    <div class="grid-2 crown-grid">
      <section class="panel">
        <header><h2>Most time crowned</h2><span class="muted">since ${day(d.from)}</span></header>
        ${all.length ? h`<div class="table-wrap"><table class="crown-table">
          <thead><tr><th>#</th><th>Player</th><th>Time crowned</th><th class="n">Reigns</th><th class="n">Longest</th></tr></thead>
          <tbody>${all.slice(0, 15).map((e, i) => h`<tr class="${i ? '' : 'top1'}">
            <td class="rank">${i + 1}</td>
            <td>${crownWho(e.name, e.stars)}</td>
            <td><span class="share"><i style="width:${(e.t / totalTime) * 100}%;background:${allColors.get(e.acc)}"></i></span><b>${lasted(e.t)}</b> <span class="muted">${Math.round((e.t / totalTime) * 100)}%</span></td>
            <td class="n">${fmt(e.n)}</td>
            <td class="n">${lasted(e.longest[1] - e.longest[0])}</td>
          </tr>`)}</tbody></table></div>` : h`<p class="empty">Nobody has worn the crown yet.</p>`}
      </section>
      <section class="panel">
        <header><h2>Records</h2></header>
        <div class="panel-body crown-records">
          ${[
            longest && ['Longest reign', lasted(longest[1] - longest[0]), longest, `from ${date(longest[0])}`],
            mostReigns && ['Most reigns', `${fmt(mostReigns.n)} reigns`, [0, 0, mostReigns.acc, mostReigns.name, mostReigns.stars], `${lasted(mostReigns.t)} in all`],
            briefest && ['Briefest reign', lasted(briefest[1] - briefest[0]), briefest, `on ${date(briefest[0])}`],
            busiest && ['Busiest day', `${fmt(busiest[1])} handover${busiest[1] === 1 ? '' : 's'}`, null, new Date(busiest[0]).toLocaleDateString(undefined, {weekday: 'long', month: 'short', day: 'numeric'})]
          ].filter(Boolean).map(([label, big, r, sub]) => h`<div class="record">
            <span class="record-label">${label}</span>
            <b class="record-big">${big}</b>
            ${r ? crownWho(r[3], r[4]) : ''}
            <span class="muted">${sub}</span>
          </div>`)}
        </div>
      </section>
      <section class="panel">
        <header><h2>Handovers</h2><span class="muted">${fmt(handovers.length)} in all</span></header>
        ${handovers.length ? h`<ul class="rows crown-feed">${handovers.slice(-8).reverse().map(x => h`<li>
          <span class="feed-crown">${crownIcon(x.to[4], 22)}</span>
          <span class="grow"><span class="title">${playerLink(x.to[3], x.to[4], {star: false})} ${x.from ? h`took the crown from ${playerLink(x.from[3], x.from[4], {star: false})}` : 'claimed the empty crown'}</span>
          <span class="sub">${x.from ? `${x.from[3]} had worn it ${lasted(x.from[1] - x.from[0])} · ` : ''}${when(x.at)}</span></span>
          <span class="muted">${x.to === cur ? 'still wearing it' : `kept it ${lasted(x.to[1] - x.to[0])}`}</span>
        </li>`)}</ul>` : h`<p class="empty">No handovers yet.</p>`}
      </section>
      <section class="panel">
        <header><h2>Rivalries</h2><span class="muted">most handovers between two players</span></header>
        ${rivals.length ? h`<ul class="rows crown-rivals">${rivals.map(r => h`<li>
          <span class="rival">${crownWho(r.a[3], r.a[4])} <b class="took">${r.took.get(r.a[2]) ?? 0}</b></span>
          <span class="versus"><i style="width:${((r.took.get(r.a[2]) ?? 0) / r.n) * 100}%;background:${allColors.get(r.a[2])}"></i><i style="width:${((r.took.get(r.b[2]) ?? 0) / r.n) * 100}%;background:${allColors.get(r.b[2])}"></i></span>
          <span class="rival right"><b class="took">${r.took.get(r.b[2]) ?? 0}</b> ${crownWho(r.b[3], r.b[4])}</span>
        </li>`)}</ul><p class="stat-foot" style="padding:0 16px 14px">The numbers are how many times each took the crown from the other.</p>` : h`<p class="empty">No rivalries yet: the crown has not changed hands between two players.</p>`}
      </section>
    </div>`);

  // Timeline: the strip with dates, then a lane for each holder in the period.
  const drawTimeline = n => {
    main.querySelectorAll('[data-crown-span]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.crownSpan) === n)));
    try { localStorage.setItem('crownSpan', String(n)); } catch { /* storage unavailable */ }
    const t0 = n ? Math.max(d.from, d.now - n * 86400) : d.from;
    const cut = reigns.filter(r => r[1] > t0).map(r => [Math.max(r[0], t0), ...r.slice(1)]);
    const holders = crownHolders(cut), color = crownColors(holders), span = Math.max(1, d.now - t0);
    const pct = t => `${((t - t0) / span) * 100}%`;
    const ticks = timeTicks(t0, d.now, 7).filter(k => (k.t - t0) / span > 0.06 && (k.t - t0) / span < 0.94);
    document.getElementById('crown-timeline').innerHTML = String(holders.length ? h`
      <div class="crown-main">${crownStrip(cut, t0, r => ({cls: 'held', color: color.get(r[2])}))}</div>
      <div class="crown-axis"><span class="first">${n === 1 ? new Date(t0 * 1000).toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'}) : shortDay(t0)}</span>${ticks.map(k => h`<span style="left:${pct(k.t)}">${k.label}</span>`)}<span class="last">Now</span></div>
      <div class="crown-lanes">${holders.slice(0, 10).map(e => h`<div class="lane">
        <span class="lane-who">${crownWho(e.name, e.stars, 14)}</span>
        ${crownStrip(cut.filter(r => r[2] === e.acc), t0, () => ({cls: 'held', color: color.get(e.acc)}))}
        <span class="lane-t"><b>${lasted(e.t)}</b> <span class="muted">${Math.round((e.t / span) * 100)}%</span></span>
      </div>`)}${holders.length > 10 ? h`<p class="muted">And ${holders.length - 10} more.</p>` : ''}</div>` : h`<p class="empty">Nobody wore the crown in this period.</p>`);
  };
  main.querySelector('.crown-timeline nav').addEventListener('click', e => { const b = e.target.closest('[data-crown-span]'); if (b) drawTimeline(Number(b.dataset.crownSpan)); });
  let saved = 1;
  try { const v = localStorage.getItem('crownSpan'); if (v !== null && CROWN_SPANS.some(([n]) => n === Number(v))) saved = Number(v); } catch { /* storage unavailable */ }
  drawTimeline(saved);

  // The current reign's clock keeps running.
  const clock = main.querySelector('[data-reign-since]');
  if (clock) {
    const timer = setInterval(() => {
      if (!clock.isConnected) return clearInterval(timer);
      clock.textContent = downFor(Number(clock.dataset.reignSince));
    }, 1000);
  }
}

async function player(name) {
  let data;
  try { data = await get(`/api/player/${encodeURIComponent(name)}`); }
  catch (e) { if (e.status === 404) return notFound(e.message); throw e; }
  if (data.redirect) return navigate(`/player/${encodeURIComponent(data.redirect)}`, true);
  const [{collectible}, killer] = await Promise.all([get('/api/items'), loadKillers()]);
  const p = data.player;
  // Estimated history only for players who were around before OpenEye began keeping records;
  // anyone who first showed up since then has been tracked from the start.
  const estimated = data.history.some(r => r.at < p.first_seen) && (data.history[0]?.at ?? Infinity) < (data.trackedFrom ?? 0);
  document.title = `${p.name} | OpenEye`;
  const found = new Map(data.collection.map(c => [c.item, c.found_at]));
  // Tier filter options: untiered, each tier that exists among collectible items, consumables.
  const tierKey = id => { const it = ITEMS.get(id); return !it ? 'other' : it.untiered ? 'ut' : it.tier !== null ? `t${it.tier}` : 'other'; };
  const tierNums = [...new Set(collectible.map(id => ITEMS.get(id)?.tier).filter(t => t !== null && t !== undefined))].sort((a, b) => a - b);
  const tierOptions = [['all', 'All tiers'], ['ut', 'Untiered'], ...tierNums.map(t => [`t${t}`, `Tier ${t}`]),
    ...(collectible.some(id => tierKey(id) === 'other') ? [['other', 'Consumables']] : [])];
  const formerNames = data.names.filter(n => n.name !== p.name);
  const legendsBySpan = data.legends;

  // Last active: the latest thing the player did that OpenEye saw (a change to their stars, fame,
  // quests or collection, fame earned, an item looted, a death). Being listed is not activity.
  const lastActive = Math.max(0,
    ...data.history.filter(r => r.at > p.first_seen).map(r => r.at),
    ...data.fameGains.map(g => g.at), ...data.collection.map(c => c.found_at), ...data.deaths.map(d => d.died_at ?? 0)) || null;
  view(h`
    <div class="player-head">
      ${pooped(p.name) ? poopIcon(p.stars, 34) : crowned(p.name) ? crownIcon(p.stars, 34) : starIcon(p.stars, 34)}
      <h1${raw(cheater(p.name) ? ' class="is-cheater"' : '')}>${p.name}</h1>
      ${discordIcon(p.discord_id)}
      ${!p.listed ? h`<span class="badge">No longer on the hiscores</span>` : ''}
    </div>
    <div class="player-meta">
      <span>Tracked since ${day(p.first_seen)}</span>
      ${lastActive ? h`<span>Last active ${when(lastActive)}</span>` : ''}
      ${formerNames.length ? h`<span>Formerly ${formerNames.map(n => n.name).join(', ')}</span>` : ''}
      ${data.guild ? h`<span>${GUILD_RANKS[data.guild.rank] ?? 'Member'} of <a href="/guild/${encodeURIComponent(data.guild.name)}" data-link>${data.guild.name}</a></span>` : ''}
    </div>
    <dl class="panel scoreboard">${Object.entries(BOARDS).map(([k, b]) => h`<div class="score">
      <dt>${b.title}</dt>
      <dd class="${k.includes('fame') ? 'fame' : k === 'stars' ? 'hl' : ''}">${fmt(p[k])}${k === 'collection' ? h`<span class="muted" style="font-size:1rem"> / ${collectible.length}</span>` : ''}</dd>
      <span class="rank-line">${data.ranks[k] ? h`<a href="/rankings/${k}" data-link>Rank ${data.ranks[k]}</a> of ${data.rankedPlayers}` : 'Unranked'}</span>
    </div>`)}</dl>
    ${data.features.characters || data.characters.length ? characterPanel(data.characters, p) : ''}
    ${legendsBySpan.length ? h`<section class="panel" style="margin-bottom:24px"><header><h2>On the Legends board</h2></header>
      <div class="panel-body legend-badges">${legendsBySpan.map(l => h`<a class="badge gold" href="/death/${p.account}/${l.char_id}" data-link>${SPANS[l.timespan]}: rank ${l.rank}, <span class="fame">${fmt(l.total_fame)}</span> fame</a>`)}</div></section>` : ''}
    <div class="grid-2">
      <section class="panel">
        <header><h2>Progress</h2></header>
        <div class="panel-body">
          <div class="tabs compact" role="group" aria-label="Chart metric">${Object.entries(BOARDS).map(([k, b], i) => h`<button type="button" data-metric="${k}" aria-pressed="${i === 0}">${b.short}</button>`)}</div>
          <div class="chart-head" id="chart-head"></div>
          <div id="chart" class="chart-wrap"></div>
          <p class="chart-readout">${fmt(data.history.filter(r => r.at >= p.first_seen).length)} update${data.history.filter(r => r.at >= p.first_seen).length === 1 ? '' : 's'} since ${day(p.first_seen)}.${estimated ? ` Stats before ${shortDay(p.first_seen)} are estimated from deaths, characters and loot dates.` : ''}</p>
        </div>
      </section>
      <section class="panel">
        <header><h2>Graveyard</h2><span class="muted">${fmt(data.deaths.length)} death${data.deaths.length === 1 ? '' : 's'}</span></header>
        <div id="death-page"></div>
        <div class="pager page-arrows" id="death-pager"></div>
      </section>
    </div>
    ${profileStats(data, p, estimated, killer)}
    <section class="panel" style="margin-top:24px">
      <header><h2>Collection</h2><span class="muted">${found.size} of ${collectible.length} items</span></header>
      <div class="panel-body">
        <div class="controls">
          <label for="col-sort">Sort</label>
          <select id="col-sort"><option value="recent">Recently found</option><option value="slot">By slot</option><option value="missing">Missing first</option></select>
          <label for="col-tier">Tier</label>
          <select id="col-tier">${tierOptions.map(([v, label]) => h`<option value="${v}">${label}</option>`)}</select>
          <label><input type="checkbox" id="col-owned"> Only items found</label>
          <span class="muted" id="col-count"></span>
        </div>
        <div class="item-grid" id="col-grid"></div>
        <p class="muted" style="margin-top:12px">Dark silhouettes are items ${p.name} has not looted yet.</p>
      </div>
    </section>`);

  document.getElementById('pots-toggle')?.addEventListener('change', e => {
    showPotions = e.target.checked;
    main.querySelector('.chars')?.classList.toggle('potions', showPotions);
    try { localStorage.setItem('potionsToMax', showPotions ? '1' : '0'); } catch { /* storage unavailable */ }
  });

  // Fame earned is charted from its own record of gains rather than the hiscores history.
  let earned = 0;
  const earnedHistory = data.fameGains.map(g => ({at: g.at, fame_earned: (earned += g.amount)}));
  // The graph starts from 0, where the player's history begins.
  if (earnedHistory.length) earnedHistory.unshift({at: Math.min(data.history[0]?.at ?? Infinity, earnedHistory[0].at - 60), fame_earned: 0});
  let chartKey = 'stars';
  const chartRows = key => (key === 'fame_earned' ? earnedHistory : data.history);
  const drawChart = () => {
    const rows = chartRows(chartKey), b = BOARDS[chartKey], fame = chartKey.includes('fame');
    const first = rows[0]?.[chartKey] ?? 0, now = rows.at(-1)?.[chartKey] ?? 0, change = now - first;
    document.getElementById('chart-head').innerHTML = String(h`
      <div class="chart-now"><b class="${fame ? 'fame' : 'hl'}">${fmt(now)}</b> <span>${b.title.toLowerCase()}</span></div>
      ${rows.length ? h`<span class="chart-delta ${change > 0 ? 'up' : change < 0 ? 'down' : ''}">${change ? `${change > 0 ? '+' : '−'}${fmt(Math.abs(change))}` : 'No change'} since ${shortDay(rows[0].at)}</span>` : ''}
`);
    const box = document.getElementById('chart');
    box.innerHTML = String(historyChart(rows, chartKey, {estimatedUntil: estimated ? p.first_seen : null, width: box.clientWidth - 4 || 760}));
  };
  drawChart();
  main.querySelectorAll('[data-metric]').forEach(b => b.addEventListener('click', () => {
    main.querySelectorAll('[data-metric]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    chartKey = b.dataset.metric;
    drawChart();
  }));

  const drawCollection = () => {
    const sort = document.getElementById('col-sort').value;
    const owned = document.getElementById('col-owned').checked;
    const tier = document.getElementById('col-tier').value;
    const inTier = collectible.filter(id => tier === 'all' || tierKey(id) === tier);
    let ids = inTier.filter(id => !owned || found.has(id));
    document.getElementById('col-count').textContent = tier === 'all' ? '' : `${inTier.filter(id => found.has(id)).length} of ${inTier.length} found`;
    const slotOf = id => ITEMS.get(id)?.slot ?? 99, tierOf = id => ITEMS.get(id)?.untiered ? 99 : ITEMS.get(id)?.tier ?? -1;
    if (sort === 'recent') ids.sort((a, b) => (found.get(b) ?? 0) - (found.get(a) ?? 0) || slotOf(a) - slotOf(b) || tierOf(a) - tierOf(b));
    if (sort === 'slot') ids.sort((a, b) => slotOf(a) - slotOf(b) || tierOf(a) - tierOf(b) || a - b);
    if (sort === 'missing') ids.sort((a, b) => Number(found.has(a)) - Number(found.has(b)) || slotOf(a) - slotOf(b) || tierOf(a) - tierOf(b));
    if (!ids.length) {
      document.getElementById('col-grid').innerHTML = String(h`<p class="muted" style="grid-column:1/-1">${owned ? 'No items found at this tier yet.' : 'No items at this tier.'}</p>`);
      return;
    }
    document.getElementById('col-grid').innerHTML = String(h`${ids.map(id => {
      const it = ITEMS.get(id);
      const title = `${it?.name ?? id}${found.has(id) ? `, found ${day(found.get(id))}` : ', not found yet'}`;
      return h`<a class="slot ${found.has(id) ? bag(it) : ''}" href="/item/${id}" data-link aria-label="${title}">${itemSprite(id, 4, {missing: !found.has(id)})}</a>`;
    })}`);
  };
  document.getElementById('col-sort').addEventListener('change', drawCollection);
  document.getElementById('col-owned').addEventListener('change', drawCollection);
  document.getElementById('col-tier').addEventListener('change', drawCollection);
  drawCollection();

  // Deaths, a page at a time.
  const PER = 6;
  const drawDeaths = n => { document.getElementById('death-page').innerHTML = String(deathRows(data.deaths.slice((n - 1) * PER, n * PER), {showPlayer: false})); };
  drawDeaths(1);
  mountPager(document.getElementById('death-pager'), {pages: Math.ceil(data.deaths.length / PER), onPage: drawDeaths});
}

// Living characters (published by the game server since OpenRotMG PR #624).
// Stats are base stats, shown against the class maximum like the in-game "x/8".
const STAT_KEYS = [['hp', 'HP'], ['mp', 'MP'], ['att', 'ATT'], ['def', 'DEF'], ['spd', 'SPD'], ['dex', 'DEX'], ['vit', 'VIT'], ['wis', 'WIS']];
// The stat potion for each stat and how much one adds (objects.xml IncrementStat: Life and
// Mana +5, the rest +1). The server stops a potion at the class cap, so the potions still
// needed are ceil((class max - base) / amount).
const STAT_POTIONS = [[2793, 5], [2794, 5], [2591, 1], [2592, 1], [2593, 1], [2636, 1], [2612, 1], [2613, 1]];
// Equipment stat bonuses (ActivateOnEquip IncrementStat). Stat ids as in the game: MaxHP 0,
// MaxMP 3, Attack 20, Defense 21, Speed 22, Dexterity 28, Vitality 26, Wisdom 27.
const STAT_IDS = [0, 3, 20, 21, 22, 28, 26, 27];
const gearBoosts = equipment => STAT_IDS.map(id => (equipment ?? []).reduce((sum, item) =>
  sum + (ITEMS.get(item)?.bonuses ?? []).filter(b => b.stat === id).reduce((n, b) => n + b.amount, 0), 0));
const potionsLeft = (c, max) => STAT_KEYS.map(([k], i) => Math.max(0, Math.ceil((max[k] - c.stats[i]) / STAT_POTIONS[i][1])));
let showPotions = false;
try { showPotions = localStorage.getItem('potionsToMax') === '1'; } catch { /* storage unavailable */ }
function characterPanel(chars, p) {
  return h`<section class="panel chars${showPotions ? ' potions' : ''}" style="margin-bottom:24px">
    <header><h2>Characters${chars.length ? h` <span class="muted count">${chars.length} alive</span>` : ''}</h2>
      ${chars.length ? h`<label class="check pot-toggle"><input type="checkbox" id="pots-toggle" ${showPotions ? raw('checked') : ''}> Toggle potions to max</label>` : ''}</header>
    ${chars.length ? h`<div class="table-wrap"><table>
      <thead><tr><th>Character</th><th class="n">Level</th><th class="n">Fame</th><th>Equipment</th><th class="n">Maxed</th><th><span class="stat-val">Stats</span><span class="pot-val">Potions to max</span></th></tr></thead>
      <tbody>${chars.map(c => {
        const max = CLASSES.get(c.class)?.max;
        const left = max ? potionsLeft(c, max) : null;
        const boost = gearBoosts(c.equipment);
        const maxed = left ? left.filter(n => n === 0).length : null;
        return h`<tr>
          <td class="c-who"><span class="who">${classSprite(c.class, 40, c)} <span>${className(c.class)}${c.created_at ? h`<span class="sub">Created ${day(c.created_at)}</span>` : ''}</span></span></td>
          <td class="n c-level" data-label="Level">${c.level}</td>
          <td class="n fame main-metric c-fame" data-label="Fame">${fmt(c.fame)}</td>
          <td class="c-gear">${gear(c.equipment)}</td>
          <td class="n c-maxed${maxed === 8 ? ' hl' : ''}" data-label="Maxed">${maxed === null ? '–' : statsMaxed(c.class, c.stats, maxed)}</td>
          <td class="c-stats"><span class="char-stats">${STAT_KEYS.map(([k, label], i) => {
            // As in the client's StatView: total with the gear bonus in brackets, gold when the
            // base stat is maxed, else green for a bonus and red for a penalty.
            const total = c.stats[i] + boost[i];
            const shown = boost[i] ? `${total} (${boost[i] > 0 ? '+' : ''}${boost[i]})` : String(total);
            const tone = boost[i] > 0 ? 'boosted' : boost[i] < 0 ? 'lowered' : '';
            if (!max) return h`<span class="${tone}"><b>${label}</b>${shown}</span>`;
            const done = left[i] === 0;
            const pot = ITEMS.get(STAT_POTIONS[i][0]);
            return h`<span class="${done ? 'maxed' : tone}">
              <span class="stat-val" title="${label} ${c.stats[i]} of ${max[k]}${boost[i] ? `, ${boost[i] > 0 ? '+' : ''}${boost[i]} from equipment` : ''}"><b>${label}</b>${shown}</span>
              <span class="pot-val" title="${done ? `${label} is maxed` : `${left[i]} ${pot?.name ?? 'potion'}${left[i] === 1 ? '' : 's'} to max ${label} (${max[k] - c.stats[i]} more)`}"><b>${label}</b>${left[i]}</span>
            </span>`;
          })}</span></td>
        </tr>`;
      })}</tbody>
    </table></div>` : h`<p class="empty">${p.name} has no living characters right now.</p>`}
  </section>`;
}

async function graveyard() {
  const params = new URLSearchParams(location.search);
  const st = {
    page: Number(params.get('page')) || 1,
    sort: params.get('sort') === 'fame' ? 'fame' : 'recent',
    cls: Number(params.get('class')) || 0,
    q: (params.get('q') ?? '').trim().slice(0, 20)
  };
  const qs = (changes = {}) => {
    const s = {...st, ...changes};
    const p = new URLSearchParams();
    if (s.q) p.set('q', s.q);
    if (s.sort !== 'recent') p.set('sort', s.sort);
    if (s.cls) p.set('class', s.cls);
    if (s.page > 1) p.set('page', s.page);
    return p.toString();
  };
  const link = changes => { const s = qs(changes); return `/graveyard${s ? `?${s}` : ''}`; };
  const load = () => get(`/api/graveyard?${qs({page: st.page || 1})}`);

  const draw = g => {
    const pages = Math.max(1, Math.ceil(g.total / g.per));
    const counts = new Map(g.byClass.map(c => [c.class, c.n]));
    document.getElementById('gy-filters').innerHTML = String(h`
      <nav class="tabs" style="margin:0" aria-label="Sort">
        <a href="${link({sort: 'recent', page: 1})}" data-link ${st.sort === 'recent' ? raw('aria-current="page"') : ''}>Most recent</a>
        <a href="${link({sort: 'fame', page: 1})}" data-link ${st.sort === 'fame' ? raw('aria-current="page"') : ''}>Most fame</a>
      </nav>
      <div class="class-filter tabs" style="margin:0" aria-label="Filter by class">
        <a href="${link({cls: 0, page: 1})}" data-link ${!st.cls ? raw('aria-current="page"') : ''}>All</a>
        ${[...CLASSES.values()].map(c => h`<a href="${link({cls: c.id, page: 1})}" data-link ${st.cls === c.id ? raw('aria-current="page"') : ''} title="${c.name}: ${counts.get(c.id) ?? 0} deaths" style="padding:4px 6px;line-height:0">${classSprite(c.id, 24)}</a>`)}
      </div>`);
    const row = (d, member = null) => h`<tr${member !== null ? raw(` class="fold-member" data-fold-member="${member}" hidden`) : ''}>
      <td><a class="who" href="/death/${d.account}/${d.char_id}" data-link>${classSprite(d.class, 32, d)} <span>${d.level ? `Level ${d.level} ` : ''}${className(d.class)}</span>${d.in_legends ? h`<span class="badge gold legend-tag" data-tip-title="Legend" data-tip-text="On a Legends board right now">Legend</span>` : ''}</a></td>
      <td>${ownerLink(d)}</td>
      <td class="n main-metric fame">${fmt(d.total_fame)}</td>
      <td>${graveBadge(d, 2)}</td>
      <td>${gear(d.equipment)}</td>
      <td class="killed">${d.killed_by ?? ''}</td>
      <td>${d.died_at ? when(d.died_at) : h`<span class="muted">Loading</span>`}</td>
    </tr>`;
    // Newest first, a player's run of low-level deaths folds into one row that opens in place.
    const entries = st.sort === 'recent' ? foldDeaths(g.rows) : g.rows.map(d => ({death: d}));
    document.getElementById('gy-body').innerHTML = String(g.rows.length ? h`${entries.map(e => {
      if (!e.group) return row(e.death);
      const id = `f${++foldSeq}`, [first, ...rest] = e.group;
      return h`${row(first)}<tr class="fold-line"><td colspan="7">${foldToggle(rest.length, id, e.group)}</td></tr>${rest.map(d => row(d, id))}`;
    })}` : h`<tr><td colspan="7" class="empty">${st.q ? `No deaths match “${st.q}”${st.cls ? ` for ${className(st.cls)}` : ''}.` : `No deaths recorded${st.cls ? ` for ${className(st.cls)}` : ''} yet.`}</td></tr>`);
    // The same page arrows as on profiles: click the page number to type one.
    const host = document.getElementById('gy-pager');
    host.innerHTML = String(h`<span class="muted">${fmt(g.total)} death${g.total === 1 ? '' : 's'}</span><div class="page-arrows inline-arrows"></div>`);
    mountPager(host.querySelector('.page-arrows'), {pages, page: st.page, onPage: n => navigate(link({page: n}))});
  };

  const [first] = await Promise.all([load(), loadGraves()]);
  view(h`
    <div class="page-head"><div><h1>Graveyard</h1><p>Every player death on the server, newest first</p></div></div>
    <div class="controls">
      <label class="sr" for="gy-search">Search by name</label>
      <input id="gy-search" type="search" placeholder="Search by name" maxlength="20" autocomplete="off" value="${st.q}">
    </div>
    <div class="controls" id="gy-filters"></div>
    <section class="panel">
      <div class="table-wrap"><table>
        <thead><tr><th>Character</th><th>Player</th><th class="n">Fame</th><th>Grave</th><th>Equipment</th><th>Killed by</th><th>Died</th></tr></thead>
        <tbody id="gy-body"></tbody>
      </table></div>
      <div class="pager" id="gy-pager"></div>
    </section>`);
  draw(first);

  // Typing refreshes the list in place, keeping the URL shareable.
  let seq = 0, timer = null;
  const refresh = async () => {
    const mine = ++seq;
    history.replaceState(null, '', link({}));
    const g = await load();
    if (mine === seq && location.pathname === '/graveyard') draw(g);
  };
  document.getElementById('gy-search').addEventListener('input', e => {
    clearTimeout(timer);
    timer = setTimeout(() => { st.q = e.target.value.trim().slice(0, 20); st.page = 1; refresh(); }, 250);
  });
}

async function death(account, charId) {
  let data;
  try { [data] = await Promise.all([get(`/api/death/${account}/${charId}`), loadGraves()]); }
  catch (e) { if (e.status === 404) return notFound(e.message); throw e; }
  const d = data.death, s = d.stats;
  document.title = `${d.name}'s ${className(d.class)} | OpenEye`;
  const acc = s && s.shots ? `${Math.round((s.shotsThatDamage / s.shots) * 100)}%` : '–';
  const dungeons = s ? [['Pirate Caves', s.pirateCaves], ['Spider Dens', s.spiderDens], ['Snake Pits', s.snakePits], ['Undead Lairs', s.undeadLairs], ['Abysses of Demons', s.abysses], ['Sprite Worlds', s.spriteWorlds], ['Tombs of the Ancients', s.tombs]] : [];
  view(h`
    <div class="page-head"><div>
      <h1>${d.name}’s ${className(d.class)}</h1>
      <p>${d.died_at ? h`${d.level ? `Level ${d.level} ` : ''}${className(d.class)} who died ${date(d.died_at)}${d.killed_by ? h`, killed by <span class="killed">${d.killed_by}</span>` : ''}.` : 'Full details for this death are still loading. Check back in a few minutes.'}</p>
    </div></div>
    <section class="panel"><div class="panel-body tombstone">
      <div>${classSprite(d.class, 96, d)}</div>
      <div class="stack" style="gap:16px">
        <div class="death-head-line"><span><span class="fame-total">${fmt(d.total_fame)}</span> <span class="muted">total fame</span></span>${graveBadge(d, 3)}</div>
        <div>${gear(d.equipment, 5, 4)}</div>
        ${d.equipment.slice(4).some(i => i !== -1) ? h`<div><span class="muted">Inventory</span><div style="margin-top:6px">${gear(d.equipment.slice(4), 4, 8)}</div></div>` : ''}
        ${d.guild_name ? h`<p class="muted">Its ${fmt(d.total_fame)} fame went to the guild <a href="/guild/${encodeURIComponent(d.guild_name)}" data-link>${d.guild_name}</a>.</p>` : ''}
        ${dyeItems(d).length ? h`<div class="dyes"><span class="muted">Dyes</span>${dyeItems(d).map(id => h`<span class="dye">${itemSlot(id)}<span>${ITEMS.get(id).name}</span></span>`)}</div>` : ''}
        <p class="muted">${d.is_bot ? 'Bot' : d.is_guest ? 'Guest' : 'Player'}: ${ownerLink(d)}${data.legends.length ? h`. On the Legends board: ${data.legends.map(l => `${SPANS[l.timespan]} rank ${l.rank}`).join(', ')}` : ''}.</p>
      </div>
    </div></section>
    ${s ? h`<div class="grid-2" style="margin-top:24px">
      <section class="panel"><header><h2>Fame breakdown</h2></header>
        <ul class="rows">
          <li><span class="grow">Base fame</span><span class="num">${fmt(d.base_fame)}</span></li>
          ${(d.bonuses ?? []).map(b => h`<li><span class="grow"><span class="title">${b.id}</span><span class="sub">${b.desc}</span></span><span class="num fame">+${fmt(b.amount)}</span></li>`)}
          <li><span class="grow"><strong>Total</strong></span><span class="num fame">${fmt(d.total_fame)}</span></li>
        </ul>
      </section>
      <section class="panel"><header><h2>Lifetime stats</h2></header>
        <dl class="kv">
          ${[['Shots fired', fmt(s.shots)], ['Accuracy', acc], ['Tiles uncovered', fmt(s.tilesUncovered)], ['Monsters killed', fmt(s.monsterKills)],
            ['Gods killed', fmt(s.godKills)], ['Oryx kills', fmt(s.oryxKills)], ['Quests completed', fmt(s.questsCompleted)], ['Level-up assists', fmt(s.levelUpAssists)]]
            .map(([k, v]) => h`<div><dt>${k}</dt><dd>${v}</dd></div>`)}
        </dl>
      </section>
      <section class="panel"><header><h2>Dungeons cleared</h2></header>
        <dl class="kv">${dungeons.map(([k, v]) => h`<div><dt>${k}</dt><dd>${fmt(v)}</dd></div>`)}</dl>
      </section>
    </div>` : ''}`);
}

// Legends board: "Players only" (ours, bots never) or "Vanilla" (the game's own list,
// bots included). Kept in the address and remembered per browser.
let legendsBoard = 'players';
try { if (localStorage.getItem('legendsBoard') === 'vanilla') legendsBoard = 'vanilla'; } catch { /* storage unavailable */ }
async function legends(span) {
  if (!SPANS[span]) return notFound();
  const asked = new URLSearchParams(location.search).get('board');
  if (asked === 'vanilla' || asked === 'players') {
    legendsBoard = asked;
    try { localStorage.setItem('legendsBoard', asked); } catch { /* storage unavailable */ }
  }
  const board = legendsBoard;
  const at = (s, b) => `/legends/${s}?board=${b}`;
  const l = await get(`/api/legends/${span}${board === 'vanilla' ? '?board=vanilla' : ''}`);
  view(h`
    <div class="page-head legends-head"><div><h1>Legends</h1><p>${board === 'vanilla'
      ? 'The game’s own Legends board, exactly as on Open RotMG, bots included.'
      : `The players on the game’s own board, without the bots: their ${l.size} highest-fame deaths in this period. Every player’s deaths are on the Rankings page.`} Updated ${l.updated ? ago(l.updated) : 'soon'}.</p></div></div>
    <div class="controls legends-controls">
      <nav class="tabs" style="margin:0" aria-label="Period">${Object.entries(SPANS).map(([k, t]) => h`<a href="${at(k, board)}" data-link ${k === span ? raw('aria-current="page"') : ''}>${t}</a>`)}</nav>
      <nav class="tabs" style="margin:0 0 0 auto" aria-label="Board">
        <a href="${at(span, 'vanilla')}" data-link ${board === 'vanilla' ? raw('aria-current="page"') : ''} title="The game’s own board, bots included">Vanilla</a>
        <a href="${at(span, 'players')}" data-link ${board === 'players' ? raw('aria-current="page"') : ''} title="Players on the game’s board, without the bots">Players only</a>
      </nav>
    </div>
    <section class="panel"><div class="table-wrap"><table class="legends-table">
      <colgroup><col class="c-rank"><col class="c-char"><col class="c-player"><col class="c-fame"><col class="c-gear"><col class="c-killer"><col class="c-died"></colgroup>
      <thead><tr><th>Rank</th><th>Character</th><th>Player</th><th class="n">Fame</th><th>Equipment</th><th>Killed by</th><th>Died</th></tr></thead>
      <tbody>${l.rows.length ? l.rows.map(d => h`<tr class="${d.rank === 1 ? 'top1' : ''}">
        <td class="rank">${d.rank}</td>
        <td><a class="who" href="/death/${d.account}/${d.char_id}" data-link>${classSprite(d.class, 32, d)} ${d.level ? `Level ${d.level} ` : ''}${className(d.class)}</a></td>
        <td>${ownerLink(d)}</td>
        <td class="n main-metric fame">${fmt(d.total_fame)}</td>
        <td>${gear(d.equipment)}</td>
        <td class="killed" title="${d.killed_by ?? ''}">${d.killed_by ?? ''}</td>
        <td>${d.died_at ? when(d.died_at) : ''}</td>
      </tr>`) : h`<tr><td colspan="7" class="empty">${board === 'vanilla' ? 'No deaths on this board yet.' : 'No player deaths on this board yet.'}</td></tr>`}</tbody>
    </table></div></section>`);
}

// ---------- loot history ----------
const LOOT_TYPE = [['weapon', 'Weapons'], ['ability', 'Abilities'], ['armor', 'Armor'], ['ring', 'Rings'], ['consumable', 'Consumables']];
const LOOT_DAYS = [['0', 'All time'], ['30', 'Last 30 days'], ['7', 'Last 7 days'], ['1', 'Last 24 hours']];

async function loot() {
  // Tier toggles: UT plus every tier that appears among collectible items.
  const {collectible} = await get('/api/items');
  const LOOT_TIER = [['ut', 'UT'], ...[...new Set(collectible.map(id => ITEMS.get(id))
    .filter(it => it && !it.untiered && it.tier !== null && it.slot !== 10).map(it => it.tier))]
    .sort((a, b) => a - b).map(t => [String(t), `T${t}`])];
  const params = new URLSearchParams(location.search);
  const listFrom = (name, all) => {
    const raw = params.get(name);
    return new Set(raw === null ? all.map(([v]) => v) : raw.split(',').filter(v => all.some(([a]) => a === v)));
  };
  const state = {
    tier: listFrom('tier', LOOT_TIER),
    type: listFrom('type', LOOT_TYPE),
    common: params.get('common') !== '0',
    days: LOOT_DAYS.some(([v]) => v === params.get('days')) ? params.get('days') : '0',
    player: params.get('player') ?? '',
    item: params.get('item') ?? '',
    page: Math.max(1, Number(params.get('page')) || 1)
  };
  const box = (group, value, label, checked) =>
    h`<label class="check"><input type="checkbox" data-group="${group}" value="${value}" ${checked ? raw('checked') : ''}> ${label}</label>`;
  view(h`
    <div class="page-head"><div><h1>Loot</h1><p>Every item players have looted, newest first.</p></div></div>
    <p class="notice">Only the first time each player obtains an item is recorded. Finding the same item again does not add a new entry.</p>
    <div class="loot-layout">
      <form class="panel loot-filters" id="loot-filters" aria-label="Filters">
        <header><h2>Filters</h2><a href="/loot" data-link>Reset</a></header>
        <div class="panel-body stack" style="gap:18px">
          <fieldset><legend>Item</legend>
            <label class="sr" for="loot-item">Item name</label>
            <input id="loot-item" type="search" placeholder="Any item" maxlength="40" spellcheck="false" value="${state.item}">
          </fieldset>
          <fieldset><legend>Tier <span class="legend-links"><button type="button" data-tiers="all">All</button><button type="button" data-tiers="none">None</button></span></legend>
            <div class="chips" style="grid-template-columns:repeat(${Math.ceil(LOOT_TIER.length / 2)}, 1fr)">${LOOT_TIER.map(([v, l]) => h`<label class="chip"><input type="checkbox" data-group="tier" value="${v}" ${state.tier.has(v) ? raw('checked') : ''}><span>${l}</span></label>`)}</div>
            ${box('common', '1', 'Include common UTs', state.common)}
          </fieldset>
          <fieldset><legend>Type</legend>${LOOT_TYPE.map(([v, l]) => box('type', v, l, state.type.has(v)))}</fieldset>
          <fieldset><legend>When</legend>
            <label class="sr" for="loot-days">Time range</label>
            <select id="loot-days">${LOOT_DAYS.map(([v, l]) => h`<option value="${v}" ${v === state.days ? raw('selected') : ''}>${l}</option>`)}</select>
          </fieldset>
          <fieldset><legend>Player</legend>
            <label class="sr" for="loot-player">Player name</label>
            <input id="loot-player" type="search" placeholder="Any player" maxlength="20" spellcheck="false" value="${state.player}">
          </fieldset>
        </div>
      </form>
      <section class="panel" id="loot-results" aria-live="polite"><p class="loading" style="padding:24px 16px">Loading…</p></section>
    </div>`);

  const form = document.getElementById('loot-filters');
  const query = () => {
    const q = new URLSearchParams();
    if (state.tier.size !== LOOT_TIER.length) q.set('tier', [...state.tier].join(','));
    if (state.type.size !== LOOT_TYPE.length) q.set('type', [...state.type].join(','));
    if (!state.common) q.set('common', '0');
    if (state.days !== '0') q.set('days', state.days);
    if (state.item.trim()) q.set('item', state.item.trim());
    if (state.player.trim()) q.set('player', state.player.trim());
    if (state.page > 1) q.set('page', state.page);
    return q.toString();
  };
  let seq = 0;
  const load = async () => {
    const qs = query();
    history.replaceState({}, '', `/loot${qs ? `?${qs}` : ''}`);
    const mine = ++seq;
    const results = document.getElementById('loot-results');
    if (!state.type.size) {
      results.innerHTML = String(h`<p class="empty">Pick at least one item type.</p>`);
      return;
    }
    let d;
    try { d = await get(`/api/loot${qs ? `?${qs}` : ''}`); }
    catch { if (mine === seq) results.innerHTML = String(h`<p class="empty">Loot could not load. Try again in a moment.</p>`); return; }
    if (mine !== seq) return;  // a newer filter change is already loading
    const pages = Math.max(1, Math.ceil(d.total / d.per));
    results.innerHTML = String(h`
      <header><h2>${fmt(d.total)} ${d.total === 1 ? 'item' : 'items'}</h2><span class="muted">${pages > 1 ? `Page ${d.page} of ${pages}` : ''}</span></header>
      ${d.rows.length ? h`<div class="table-wrap"><table>
        <thead><tr><th>Item</th><th>Tier</th><th>Type</th><th>Player</th><th>Found</th></tr></thead>
        <tbody>${d.rows.map(f => {
          const it = ITEMS.get(f.item), t = tierInfo(it);
          return h`<tr>
            <td><span class="who">${itemSlot(f.item, 1, {classic: true})}<a href="/item/${f.item}" data-link>${it?.name ?? `Item ${f.item}`}</a></span></td>
            <td><span class="tier ${t.cls}">${t.label || '–'}</span></td>
            <td class="muted">${it?.slotName ?? ''}</td>
            <td>${playerLink(f.name, f.stars)}</td>
            <td>${when(f.found_at)}</td>
          </tr>`;
        })}</tbody>
      </table></div>
      <div class="pager">
        ${d.page > 1 ? h`<button class="btn" type="button" data-page="${d.page - 1}">Previous</button>` : ''}
        ${d.page < pages ? h`<button class="btn" type="button" data-page="${d.page + 1}">Next</button>` : ''}
      </div>` : h`<p class="empty">No loot matches these filters.</p>`}`);
    results.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => {
      state.page = Number(b.dataset.page);
      load();
      results.scrollIntoView({block: 'start'});
    }));
  };

  form.addEventListener('submit', e => e.preventDefault());
  form.querySelectorAll('[data-tiers]').forEach(b => b.addEventListener('click', () => {
    const on = b.dataset.tiers === 'all';
    state.tier = new Set(on ? LOOT_TIER.map(([v]) => v) : []);
    form.querySelectorAll('[data-group="tier"]').forEach(c => { c.checked = on; });
    state.page = 1;
    load();
  }));
  form.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.group === 'tier' || el.dataset.group === 'type') {
      state[el.dataset.group][el.checked ? 'add' : 'delete'](el.value);
    } else if (el.dataset.group === 'common') {
      state.common = el.checked;
    } else if (el.id === 'loot-days') {
      state.days = el.value;
    } else return;
    state.page = 1;
    load();
  });
  let typing;
  for (const [id, key] of [['loot-player', 'player'], ['loot-item', 'item']]) {
    document.getElementById(id).addEventListener('input', e => {
      clearTimeout(typing);
      typing = setTimeout(() => { state[key] = e.target.value; state.page = 1; load(); }, 300);
    });
  }
  load();
}

async function items() {
  const data = await get('/api/items');
  const owners = new Map(data.owners.map(o => [o.item, o]));
  const list = data.collectible.map(id => ITEMS.get(id)).filter(Boolean);
  const params = new URLSearchParams(location.search);
  view(h`
    <div class="page-head"><div><h1>Items</h1><p>Every item that counts toward collections, and how many of the ${data.players} ranked players have looted it.</p></div></div>
    <div class="controls">
      <label class="sr" for="item-q">Search items</label><input id="item-q" type="search" placeholder="Search items" value="${params.get('q') ?? ''}">
      <label for="item-show">Show</label>
      <select id="item-show"><option value="all">All items</option><option value="found">Found by someone</option><option value="unfound">Never found</option></select>
    </div>
    <div id="catalog"></div>`);
  const draw = () => {
    const q = document.getElementById('item-q').value.toLowerCase(), show = document.getElementById('item-show').value;
    const groups = new Map();
    for (const it of list) {
      const o = owners.get(it.id);
      if (q && !it.name.toLowerCase().includes(q)) continue;
      if (show === 'found' && !o) continue;
      if (show === 'unfound' && o) continue;
      const g = it.slot === 10 ? 'Consumables' : it.untiered ? 'Untiered' : `${it.slotName}s`;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(it);
    }
    const order = [...groups.keys()].sort((a, b) => (a === 'Untiered' ? -1 : b === 'Untiered' ? 1 : a === 'Consumables' ? 1 : b === 'Consumables' ? -1 : a.localeCompare(b)));
    document.getElementById('catalog').innerHTML = String(order.length ? h`${order.map(g => h`<section class="catalog-group"><h3>${g}</h3><div class="catalog">${groups.get(g)
      .sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99) || a.name.localeCompare(b.name))
      .map(it => {
        const o = owners.get(it.id), t = tierInfo(it);
        return h`<a href="/item/${it.id}" data-link class="${o ? '' : 'unfound'}">${itemSprite(it.id, 4, {missing: !o})}<span class="grow"><span class="title">${it.name}</span>
          <span class="sub">${t.label && g !== 'Untiered' ? h`<span class="tier ${t.cls}">${t.label}</span> ` : ''}${o ? `found by ${o.owners}` : 'never found'}</span></span></a>`;
      })}</div></section>`)}` : h`<p class="empty">No items match.</p>`);
  };
  document.getElementById('item-q').addEventListener('input', draw);
  document.getElementById('item-show').addEventListener('change', draw);
  draw();
}

async function item(id) {
  const it = ITEMS.get(id);
  if (!it) return notFound('That item is not in the game catalog');
  const [d, E] = await Promise.all([get(`/api/item/${id}`), loadEnemies()]);
  const sources = (E.droppedBy.get(id) ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const t = tierInfo(it);
  document.title = `${it.name} | OpenEye`;
  view(h`
    <div class="item-hero">
      ${auraOf(id) ? h`<span class="aura-big" style="${auraStyle(auraOf(id))}">${firstFind(id, AURA_FX[auraFx(id)]?.label ?? '')}</span>` : h`<span class="slot ${bag(it)}">${itemSprite(id, 8)}</span>`}
      <div>
        <h1>${it.name}</h1>
        <p class="muted" style="margin-top:6px">${t.label ? h`<span class="tier ${t.cls}">${t.label === 'UT' ? 'Untiered' : `Tier ${it.tier}`}</span> ` : ''}${it.slotName}${it.soulbound ? ', soulbound' : ''}${it.fameBonus ? `, +${it.fameBonus}% fame bonus` : ''}</p>
      </div>
    </div>
    <div class="grid-2">
      <section class="panel"><header><h2>Details</h2></header><div class="panel-body">
        <p>${it.description || 'No description.'}</p>
        ${it.bonuses.length ? h`<ul class="bonus-list">${it.bonuses.map(b => h`<li>${b.amount > 0 ? '+' : ''}${b.amount} ${STAT_NAMES[b.stat] ?? `stat ${b.stat}`}</li>`)}</ul>` : ''}
        <p class="muted" style="margin-top:12px">${d.collectible ? `Found by ${d.owners.length} of ${d.players} ranked players.` : 'This item does not count toward collections.'}</p>
      </div></section>
      <section class="panel"><header><h2>Who found it</h2></header>
        ${d.owners.length ? h`<ul class="rows">${d.owners.map((o, i) => h`<li><span class="grow">${playerLink(o.name, o.stars)}${i === 0 ? h` <span class="badge gold">First</span>` : ''}</span><span class="sub">${date(o.found_at)}</span></li>`)}</ul>` : h`<p class="empty">Nobody has looted this yet.</p>`}
      </section>
    </div>
    <section class="panel" style="margin-top:24px"><header><h2>Dropped by</h2><span class="muted">In the current game code</span></header>
      ${sources.length ? h`<div class="panel-body"><div class="catalog enemy-cards">${sources.map(e => h`<a href="/enemy/${e.id}" data-link>${enemySprite(e, 40)}<span class="grow"><span class="title">${e.name}</span>
        <span class="sub">${e.hp !== null ? `${fmt(e.hp)} HP` : ''}${e.internal ? ` (${e.internal})` : ''}</span></span></a>`)}</div></div>` : h`<p class="empty">No enemy drops this item.</p>`}
    </section>
    ${d.deaths.length ? h`<section class="panel" style="margin-top:24px"><header><h2>Died wearing it</h2></header>${deathRows(d.deaths)}</section>` : ''}`);
}

// ---------- enemies ----------
// Built daily from the Open RotMG code (tools/codex): stats from objects.xml, drops from the
// server's own loot tables, sprites from the client.
let ENEMIES = null;
async function loadEnemies() {
  if (!ENEMIES) {
    const data = await staticJson('/catalog/enemies.json').catch(() => ({sheet: {width: 0}, enemies: []}));
    const list = data.enemies ?? [];
    ENEMIES = {list, sheetWidth: data.sheet?.width ?? 0, byId: new Map(list.map(e => [e.id, e])), droppedBy: new Map()};
    for (const e of list) for (const id of e.drops) {
      if (!ENEMIES.droppedBy.has(id)) ENEMIES.droppedBy.set(id, []);
      ENEMIES.droppedBy.get(id).push(e);
    }
  }
  return ENEMIES;
}
const BOSS_FLAGS = ['Quest', 'God', 'Hero', 'Encounter'];
const isBoss = e => e.flags.some(f => BOSS_FLAGS.includes(f));
// Health and Magic Potions drop from almost everything, so they do not count as "drops" in the list filter.
const BASIC_POTIONS = new Set([0xa22, 0xa23]);
const hasRealDrops = e => e.drops.some(id => !BASIC_POTIONS.has(id));
const FLAG_NAMES = {Quest: 'Quest', God: 'God', Hero: 'Hero', Encounter: 'Encounter', StasisImmune: 'Stasis immune', Flying: 'Flying', Oryx: 'Oryx'};
// Sprites drawn at a whole-number scale that fits the box, with the game's black outline.
function enemySprite(e, box = 40) {
  if (!e?.sprite) return h`<span class="esprite none" style="width:${box}px;height:${box}px"></span>`;
  const {x, y, w, h: ht} = e.sprite;
  const s = Math.max(1, Math.floor(box / Math.max(w, ht)));
  return h`<span class="esprite-box" style="width:${box}px;height:${box}px"><span class="esprite" role="img" aria-label="${e.name}" style="width:${w * s}px;height:${ht * s}px;background-size:${ENEMIES.sheetWidth * s}px auto;background-position:-${x * s}px -${y * s}px"></span></span>`;
}
// Killers: the enemy (or damaging floor) behind a name in the graveyard. The server records
// some killers by object id, so names are first mapped to what the game shows (killers.json,
// built by tools/codex/killers.mjs); floors like lava get their tile as an icon and no page.
let KILLERS = null;
async function loadKillers() {
  if (!KILLERS) {
    const [E, k] = await Promise.all([loadEnemies(), staticJson('/catalog/killers.json').catch(() => ({}))]);
    const K = {names: k.names ?? {}, hazards: k.hazards ?? {}, sheet: k.sheet ?? {width: 0}};
    const byName = new Map();
    for (const e of E.list) { const k = e.name.toLowerCase(); if (!byName.has(k) || (!byName.get(k).sprite && e.sprite)) byName.set(k, e); }
    KILLERS = name => {
      const shown = K.names[name] ?? name ?? '';
      const enemy = byName.get(shown.toLowerCase()) ?? null, tile = K.hazards[shown] ?? null;
      const icon = box => {
        if (enemy?.sprite || !tile) return enemySprite(enemy, box);
        const sc = Math.max(1, Math.floor(box / Math.max(tile.w, tile.h)));
        return h`<span class="esprite-box" style="width:${box}px;height:${box}px"><span class="esprite hazard" role="img" aria-label="${shown}" style="width:${tile.w * sc}px;height:${tile.h * sc}px;background-size:${K.sheet.width * sc}px auto;background-position:-${tile.x * sc}px -${tile.y * sc}px"></span></span>`;
      };
      return {name: shown, enemy, icon};
    };
  }
  return KILLERS;
}
const dropOrder = (a, b) => {
  // Consumables (potions first) at the top, then untiered items, then tiers from highest down.
  const rank = it => (!it ? 4 : it.slot === 10 ? (/^Potion of /.test(it.name) ? 0 : 1) : it.untiered ? 2 : 3);
  return rank(a) - rank(b) || (b?.tier ?? 0) - (a?.tier ?? 0) || (a?.name ?? '').localeCompare(b?.name ?? '');
};
const fmtDamage = d => (d === null ? '–' : Array.isArray(d) ? `${fmt(d[0])} – ${fmt(d[1])}` : fmt(d));

async function enemies() {
  const E = await loadEnemies();
  const params = new URLSearchParams(location.search);
  document.title = 'Enemies | OpenEye';
  view(h`
    <div class="page-head"><div><h1>Enemies</h1><p>Every enemy in the current Open RotMG code, with its stats, attacks and the items it can drop. Rebuilt daily from the game's code.</p></div></div>
    <div class="controls">
      <label class="sr" for="enemy-q">Search enemies</label><input id="enemy-q" type="search" placeholder="Search enemies or items" value="${params.get('q') ?? ''}">
      <label for="enemy-show">Show</label>
      <select id="enemy-show"><option value="all">All enemies</option><option value="drops" selected>With drops</option><option value="bosses">Bosses and quests</option></select>
      <label for="enemy-sort">Sort</label>
      <select id="enemy-sort"><option value="name">Name</option><option value="hp">Most HP</option><option value="drops">Most drops</option></select>
      <span class="muted" id="enemy-count"></span>
      <label class="push-right"><input type="checkbox" id="enemy-iconless"> Show icon-less enemies</label>
    </div>
    <div id="enemy-list"></div>`);
  const draw = () => {
    const q = document.getElementById('enemy-q').value.trim().toLowerCase();
    const show = document.getElementById('enemy-show').value, sort = document.getElementById('enemy-sort').value;
    const iconless = document.getElementById('enemy-iconless').checked;
    let rows = E.list.filter(e => (iconless || e.sprite) && (show !== 'drops' || hasRealDrops(e)) && (show !== 'bosses' || isBoss(e)));
    if (q) rows = rows.filter(e => e.name.toLowerCase().includes(q) || e.internal?.toLowerCase().includes(q)
      || e.drops.some(id => ITEMS.get(id)?.name.toLowerCase().includes(q)));
    if (sort === 'hp') rows = [...rows].sort((a, b) => (b.hp ?? 0) - (a.hp ?? 0));
    if (sort === 'drops') rows = [...rows].sort((a, b) => b.drops.length - a.drops.length);
    document.getElementById('enemy-count').textContent = `${fmt(rows.length)} shown`;
    document.getElementById('enemy-list').innerHTML = String(rows.length ? h`<div class="catalog enemy-cards">${rows.map(e => h`<a href="/enemy/${e.id}" data-link>
      ${enemySprite(e, 40)}
      <span class="grow"><span class="title">${e.name}</span>
      <span class="sub">${e.internal ? `${e.internal}: ` : ''}${e.hp !== null ? `${fmt(e.hp)} HP` : 'No HP'}${e.def ? `, ${fmt(e.def)} DEF` : ''}${e.drops.length ? `, ${e.drops.length} drop${e.drops.length === 1 ? '' : 's'}` : ''}</span></span>
    </a>`)}</div>` : h`<p class="empty">No enemies match.</p>`);
  };
  for (const id of ['enemy-q', 'enemy-show', 'enemy-sort', 'enemy-iconless']) document.getElementById(id).addEventListener(id === 'enemy-q' ? 'input' : 'change', draw);
  draw();
}

async function enemy(id) {
  const E = await loadEnemies();
  const e = E.byId.get(id);
  if (!e) return notFound('That enemy is not in the current game code');
  document.title = `${e.name} | OpenEye`;
  const drops = e.drops.map(i => ITEMS.get(i)).filter(Boolean).sort(dropOrder);
  view(h`
    <div class="item-hero">
      <span class="enemy-frame">${enemySprite(e, 96)}</span>
      <div>
        <h1>${e.name}</h1>
        <p class="muted" style="margin-top:6px">${e.internal ? `${e.internal}, ` : ''}${e.group ? `${e.group}, ` : ''}type 0x${e.id.toString(16)}</p>
        ${e.flags.length ? h`<p class="enemy-flags">${e.flags.map(f => h`<span class="badge${BOSS_FLAGS.includes(f) ? ' gold' : ''}">${FLAG_NAMES[f] ?? f}</span>`)}</p>` : ''}
      </div>
    </div>
    <dl class="panel kv" style="margin-bottom:24px">
      <div><dt>HP</dt><dd>${e.hp !== null ? fmt(e.hp) : '–'}</dd></div>
      <div><dt>Defense</dt><dd>${fmt(e.def)}</dd></div>
      ${e.level !== null ? h`<div><dt>Level</dt><dd>${fmt(e.level)}</dd></div>` : ''}
      <div><dt>Size</dt><dd>${e.size !== null ? fmt(e.size) : '–'}</dd></div>
      <div><dt>Attacks</dt><dd>${fmt(e.projectiles.length)}</dd></div>
      <div><dt>Drops</dt><dd>${fmt(drops.length)}</dd></div>
    </dl>
    <section class="panel" style="margin-bottom:24px">
      <header><h2>Projectiles</h2><span class="muted">Range in tiles</span></header>
      ${e.projectiles.length ? h`<div class="table-wrap"><table>
        <thead><tr><th>Shot</th><th class="n">Damage</th><th class="n">Range</th><th class="n">Speed</th><th class="n">Lifetime</th><th>Effects</th><th>Notes</th></tr></thead>
        <tbody>${e.projectiles.map(p => h`<tr>
          <td class="muted">${p.id}</td>
          <td class="n main-metric">${fmtDamage(p.damage)}</td>
          <td class="n">${p.range}</td>
          <td class="n">${fmt(p.speed)}</td>
          <td class="n">${fmt(p.lifetime)} ms</td>
          <td>${p.effects.length ? p.effects.map(c => `${c.name}${c.duration !== null ? ` for ${c.duration} secs` : ''}`).join(', ') : h`<span class="muted">–</span>`}</td>
          <td>${p.flags.length ? p.flags.map(f => ({MultiHit: 'Hits multiple targets', PassesCover: 'Passes through obstacles', ArmorPiercing: 'Armor piercing', Boomerang: 'Boomerang', Wavy: 'Wavy', Parametric: 'Parametric'}[f] ?? f)).join(', ') : h`<span class="muted">–</span>`}</td>
        </tr>`)}</tbody></table></div>` : h`<p class="empty">This enemy has no projectiles.</p>`}
    </section>
    <section class="panel">
      <header><h2>Drops</h2><span class="muted">Every item it can drop in the current code</span></header>
      ${drops.length ? h`<div class="panel-body"><div class="catalog">${drops.map(it => {
        const t = tierInfo(it);
        return h`<a href="/item/${it.id}" data-link>${itemSprite(it.id, 4)}<span class="grow"><span class="title">${it.name}</span>
          <span class="sub">${t.label ? h`<span class="tier ${t.cls}">${t.label}</span> ` : ''}${it.slotName}</span></span></a>`;
      })}</div></div>` : h`<p class="empty">This enemy drops nothing.</p>`}
    </section>`);
}

async function about() {
  const s = await get('/api/status');
  const names = {health: 'Server', hiscores: 'Players', legends: 'Legends', deaths: 'Deaths', graveyard: 'Graveyard'};
  view(h`
    <div class="page-head"><div><h1>About</h1></div></div>
    <section class="panel" style="margin-bottom:24px">
      <div class="panel-body"><p style="margin:0">OpenEye is a fan-made, open-source tracker for Open RotMG. It is not run by or affiliated with the Open RotMG developers. Data comes from the game server's public API.</p></div>
    </section>
    <div class="grid-2" style="align-items:start">
      <section class="panel">
        <header><h2>Last updated</h2></header>
        <ul class="rows">${Object.entries(s.jobs).map(([k, j]) => h`<li>
          <span class="light ${j.delayed ? 'off' : j.lastOk ? 'on' : ''}"></span>
          <span class="grow title">${names[k]}</span>
          <span class="sub">${j.delayed ? 'Delayed' : j.lastOk ? when(j.lastOk) : 'Starting'}</span>
        </li>`)}</ul>
      </section>
      <section class="panel">
        <header><h2>Source code</h2></header>
        <div class="panel-body"><p style="margin:0">OpenEye’s code is on GitHub: <a href="https://github.com/Scinexx/openeye" rel="noopener">github.com/Scinexx/openeye</a></p></div>
      </section>
      <section class="panel">
        <header><h2>Auras</h2></header>
        <div class="panel-body"><a href="/auras" data-link>See every first-find aura</a></div>
      </section>
    </div>`);
}

// Unlisted gallery of every first-find aura (not linked anywhere): /auras
function auras() {
  document.title = 'Auras | OpenEye';
  const ids = Object.keys(AURAS).map(Number).filter(id => auraOf(id)).sort((a, b) => ITEMS.get(a).name.localeCompare(ITEMS.get(b).name));
  view(h`
    <div class="page-head"><div><h1>Auras</h1><p>The glow a UT gets in Latest loot when it is the first ever found, in the item’s own colours.</p></div></div>
    <div class="aura-gallery">${ids.map(id => h`<div class="panel aura-card" style="${auraStyle(auraOf(id))}">
      ${firstFind(id, '', {classic: true})}
      <span class="grow"><span class="title">${ITEMS.get(id).name}</span><span class="sub">${AURA_FX[auraFx(id)]?.label ?? 'Sparks'}</span></span>
      <span class="first-tag">First!</span>
    </div>`)}</div>`);
}

// ---------- the Vault (unlisted: /vault) ----------
// Every theme in one place, kept in vault chests like the game's: click an item to use it
// as in the game (loading screens, sounds and effects included).
const THEME_NOTES = {
  '': 'The Nexus: the default stone theme.',
  life: 'Healing light: soft green crosses rise like the game’s heal effect.',
  mana: 'Magic in the air: golden motes drift and sparkle.',
  attack: 'Sword swipes flash across the page.',
  defense: 'Plain steel grey; drinking it sends a sheen across like light on armor.',
  speed: 'Wind streaks rush past.',
  dexterity: 'Arrows fly across the page.',
  vitality: 'A heartbeat pulses at the edges of the screen.',
  wisdom: 'Arcane rings turn slowly behind twinkling runes.',
  tomb: 'Sand blows across a golden tomb.',
  trench: 'Deep water: bubbles rise past glowing sea life.',
  manor: 'A blood moon, crimson edges and bats flitting past.',
  locker: 'Ghostly fog rolls over the sunken deck.',
  madlab: 'Monitor scanlines sweep down; toxic bubbles rise.',
  abyss: 'Embers rise from the magma below.',
  undead: 'Cold mist and lost souls drifting upward.',
  sprite: 'Twinkling stars, drifting nebulae and the odd shooting star.',
  cellar: 'Oryx’s Wine Cellar from the game’s own map, with the Mad God himself watching.',
  rum: 'Inside the ghostly bottle: rum sloshing, bubbles and spirits rising.',
  snakeoil: 'The tonic show’s spotless white: oily soap bubbles and a rainbow sheen.',
  mushroom: 'Amanita red, a turning rainbow, ripples and pulsing spores. Eat it to hallucinate.',
  sunrise: 'The sun climbs out of the sea between the palms while gulls glide by.',
  paradise: 'Under the lagoon: caustic light, sun shafts, bubbles and a passing school of fish.',
  passion: 'A warm magenta breeze carrying petals past soft lights.',
  jungle: 'A jungle bay at night: fireflies, moonlight and leaves spinning down.',
  pcave: 'A torchlit sea cave: parrots overhead, treasure glinting and Dreadstump on guard. Click him to fight.',
  sden: 'Webs in every corner, spiders lowering themselves on silk, and Arachna waiting in her web. Click her to fight.',
  spit: 'A vent in the floor with little snakes crawling out, and Stheno with her swarm. Click her to fight.',
  fjungle: 'The jungle temple at night: braziers, totems, drifting spirits and drums. Click Mixcoatl to fight.',
  beach: 'The Masked Party God’s beach: surf, palms, a beach ball and confetti. Click him to fight.',
  hp: 'Plain crimson; drinking it restores 100 HP.',
  mp: 'Plain deep blue; drinking it restores 100 MP.',
  pirum: 'Below decks on a pirate ship: planking, lanterns swinging, barrels and crates.',
  ichor: 'Veins of glowing ichor beating in the dark, beads of it rising like a lava lamp. Heals 150 HP.',
  holy: 'Light through a high window, dust turning in the beams. Heals 100 HP and cures Hexed, hallucinating and invisible.',
  coral: 'A clean pale page patterned with Thessal’s coral. Restores 100 HP and 100 MP.',
  pollen: 'Golden clouds of Forbidden Jungle pollen drifting over its flowers. Restores 100 MP to everyone within 10 tiles.',
  hexed: 'The Mad Lab’s floor and its two vats: the green that Hexes and the blue that cures. Drinking it Hexes you: everyone on the page turns into a pet for 30 seconds.'
};
// The vault's pieces, shared by /vault and the docked inventory on /homevault.
const VAULT_CHESTS = () => [['Potions', POTIONS], ['Endgame keys', KEYS], ['Dungeon keys', DUNGEON_KEYS], ['Consumables', BREWS]];
const currentTheme = () => document.documentElement.dataset.theme ?? '';
function vaultChests(scale) {
  const byName = new Map([...ITEMS.values()].map(i => [i.name, i]));
  const slotOf = ([key, label, item]) => {
    const it = byName.get(item);
    return h`<button type="button" class="vault-slot" data-vault="${key}" aria-pressed="${key === currentTheme()}" aria-label="${label}"${it ? raw(` data-tip="${it.id}"`) : ''}>${it ? itemSprite(it.id, scale) : ''}</button>`;
  };
  return VAULT_CHESTS().map(([title, list]) => h`<section class="vault-chest" aria-label="${title}">
    <h2>${title}</h2>
    <div class="vault-grid">${list.map(slotOf)}</div>
  </section>`);
}
const vaultNexus = size => h`<button type="button" class="vault-nexus" data-vault="" aria-pressed="${currentTheme() === ''}"><img src="/icons/nexus.png" width="${size}" height="${size}" alt=""><span>Nexus</span></button>`;
// Click an item to use it. Returns the function that redraws
// which slot is worn; it also runs whenever the theme changes some other way (the header menu).
function bindVault(box) {
  const sync = () => {
    if (!box.isConnected) return observer.disconnect();
    const key = currentTheme();
    box.querySelectorAll('[data-vault]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vault === key)));
    const entry = INV_ALL.find(t => t[0] === key);
    const name = box.querySelector('.vault-name'), note = box.querySelector('.vault-note');
    if (name) name.textContent = entry ? (BREWS.includes(entry) ? entry[2] : ALL_KEYS.includes(entry) ? entry[1] : `${entry[1]} potion`) : 'Nexus';
    if (note) note.textContent = THEME_NOTES[key] ?? '';
  };
  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  sync();
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-vault]');
    if (!b || mapLoading) return;
    const key = b.dataset.vault;
    // One click uses an item, like in the theme menu; the Nexus goes back to the default.
    if (!key) { sober(); setTheme(''); return sync(); }
    hideTip();
    useItem(key, fxAt(b));
    setTimeout(sync, 1100);
    sync();
  });
  return sync;
}
function vault() {
  document.title = 'Vault | OpenEye';
  view(h`
    <div class="page-head"><div><h1>Vault</h1><p>Every theme in one place. Click an item to use it like in the game.</p></div></div>
    <div class="vault">
      <div class="vault-top">
        ${vaultNexus(48)}
        <section class="panel vault-now" aria-live="polite"><p class="vault-name"></p><p class="vault-note"></p></section>
      </div>
      <div class="vault-chests">${vaultChests(5)}</div>
    </div>`);
  bindVault(main.querySelector('.vault'));
}

// ---------- the home vault (unlisted: /homevault) ----------
// The homepage with every theme item docked beside it, to try themes without leaving it.
async function homeVault() {
  await home();
  if (location.pathname.replace(/\/$/, '') !== '/homevault') return;
  document.getElementById('home-vault')?.remove();
  let open = true;
  try { open = localStorage.getItem('homeVaultOpen') !== '0'; } catch { /* storage unavailable */ }
  const dock = document.createElement('aside');
  dock.id = 'home-vault';
  dock.className = 'home-vault';
  dock.dataset.open = String(open);
  dock.setAttribute('aria-label', 'Vault');
  dock.innerHTML = String(h`
    <button type="button" class="hv-toggle" aria-expanded="${open}" aria-controls="hv-body" title="Show or hide the vault"><span>Vault</span></button>
    <div class="hv-body" id="hv-body">
      <div class="hv-now" aria-live="polite">${vaultNexus(32)}<p class="vault-name"></p></div>
      <div class="hv-chests">${vaultChests(4)}</div>
    </div>`);
  document.body.append(dock);
  bindVault(dock);
  dock.querySelector('.hv-toggle').addEventListener('click', e => {
    const now = dock.dataset.open !== 'true';
    dock.dataset.open = String(now);
    e.currentTarget.setAttribute('aria-expanded', String(now));
    try { localStorage.setItem('homeVaultOpen', now ? '1' : '0'); } catch { /* storage unavailable */ }
  });
}

// ---------- Guilds ----------
// As in the game: a member's death pays its total fame (with bonuses) to the guild as well as
// to the player. Guild fame is spent on the Guild Hall (10,000, 100,000 and 250,000 for halls
// 2, 3 and 4); total fame is everything the guild has ever been paid, and ranks guilds here.
const GUILD_RANKS = {0: 'Initiate', 10: 'Member', 20: 'Officer', 30: 'Leader', 40: 'Founder'};
const GUILD_EVENTS = {joined: 'joined', left: 'left', rank: 'became', upgrade: 'upgraded to'};
async function guildsPage() {
  document.title = 'Guilds | OpenEye';
  const {guilds} = await get('/api/guilds');
  view(h`
    <div class="page-head"><div><h1>Guilds</h1><p>Ranked by total fame: when a member’s character dies, its fame is paid to the guild as well as the player.</p></div></div>
    <section class="panel"><div class="table-wrap"><table>
      <thead><tr><th>Rank</th><th>Guild</th><th>Hall</th><th class="n">Members</th><th class="n" aria-sort="descending">Total fame</th><th class="n">Guild fame</th></tr></thead>
      <tbody>${guilds.length ? guilds.map(g => h`<tr class="${g.rank === 1 ? 'top1' : ''}">
        <td class="rank">${g.rank}</td>
        <td><a class="title" href="/guild/${encodeURIComponent(g.name)}" data-link>${g.name}</a></td>
        <td>Guild Hall ${g.level}</td>
        <td class="n">${fmt(g.members)}</td>
        <td class="n fame main-metric">${fmt(g.earned)}</td>
        <td class="n fame">${fmt(g.fame)}</td>
      </tr>`) : h`<tr><td colspan="6" class="empty">No guilds yet.</td></tr>`}</tbody>
    </table></div></section>`);
}
async function guildPage(name) {
  const data = await get(`/api/guild/${encodeURIComponent(name)}`);
  const g = data.guild;
  document.title = `${g.name} | OpenEye`;
  const toNext = g.next ? Math.min(1, g.fame / g.next) : 1;
  view(h`
    <div class="page-head"><div><h1>${g.name}</h1><p>Guild Hall ${g.level}${g.rank ? h` · <a href="/guilds" data-link>Rank ${g.rank}</a>` : ' · No longer listed'} · Seen since ${day(g.first_seen)}</p></div></div>
    <dl class="panel scoreboard">
      <div class="score"><dt>Total fame</dt><dd class="fame">${fmt(g.earned)}</dd><span class="rank-line">Ever paid to the guild</span></div>
      <div class="score"><dt>Guild fame</dt><dd class="fame">${fmt(g.fame)}</dd><span class="rank-line">To spend on the hall</span></div>
      <div class="score"><dt>Members</dt><dd>${fmt(g.members)}</dd><span class="rank-line">Of 50</span></div>
      <div class="score"><dt>Guild Hall</dt><dd class="hl">${g.level}</dd><span class="rank-line">${g.next ? `Hall ${g.level + 1}: ${fmt(g.next)} guild fame` : 'Fully upgraded'}</span></div>
    </dl>
    ${g.next ? h`<div class="guild-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${g.next}" aria-valuenow="${Math.min(g.fame, g.next)}" aria-label="Guild fame toward Guild Hall ${g.level + 1}"><span style="width:${(toNext * 100).toFixed(1)}%"></span><em>${fmt(Math.min(g.fame, g.next))} / ${fmt(g.next)} toward Guild Hall ${g.level + 1}</em></div>` : ''}
    <div class="grid-2" style="margin-top:24px">
      <section class="panel"><header><h2>Members</h2><span class="muted">${fmt(data.members.length)}</span></header>
        ${data.members.length ? h`<ul class="rows">${data.members.map(m => h`<li>
          <span class="grow"><span class="title">${playerLink(m.name, m.stars)}</span><span class="sub">${GUILD_RANKS[m.rank] ?? 'Member'}</span></span>
          <span class="num fame" title="Fame paid to the guild">${fmt(m.fame)}</span>
        </li>`)}</ul>` : h`<p class="empty">No members on the hiscores.</p>`}
      </section>
      <section class="panel"><header><h2>Fame from deaths</h2></header>
        ${data.deaths.length ? h`<ul class="rows">${data.deaths.map(d => h`<li>
          ${classSprite(d.class, 32, d)}
          <span class="grow"><a class="title" href="/death/${d.account}/${d.char_id}" data-link>${d.player}’s ${className(d.class)}</a><span class="sub">${d.died_at ? when(d.died_at) : ''}</span></span>
          <span class="num fame">+${fmt(d.total_fame)}</span>
        </li>`)}</ul>` : h`<p class="empty">No member deaths since ${data.since ? day(data.since) : 'tracking began'}.</p>`}
      </section>
    </div>
    <section class="panel" style="margin-top:24px"><header><h2>Total fame over time</h2></header>
      <div class="panel-body">${historyChart(data.history, 'earned', {title: 'Total fame'})}</div></section>
    ${data.events.length ? h`<section class="panel" style="margin-top:24px"><header><h2>Guild news</h2></header><ul class="rows">${data.events.map(e => h`<li>
      <span class="grow">${e.kind === 'upgrade' ? h`The guild upgraded to Guild Hall ${e.detail}` : h`${e.name ? playerLink(e.name, e.stars) : 'A player'} ${GUILD_EVENTS[e.kind]}${e.kind === 'rank' ? ` ${GUILD_RANKS[e.detail] ?? 'Member'}` : ''}`}</span>
      <span class="muted">${when(e.at)}</span>
    </li>`)}</ul></section>` : ''}`);
}

function notFound(message = 'There is nothing at this address.') {
  document.title = 'Not found | OpenEye';
  view(h`<div class="page-head"><div><h1>Not found</h1><p>${message}</p><p><a href="/" data-link>Go to the home page</a> or search for a player above.</p></div></div>`);
}

// ---------- router ----------
const routes = [
  [/^\/$/, () => home(), ''],
  [/^\/rankings\/?$/, () => navigate('/rankings/stars', true), 'rankings'],
  [/^\/rankings\/([a-z_]+)$/, m => rankings(m[1]), 'rankings'],
  [/^\/player\/([^/]+)$/, m => player(decodeURIComponent(m[1])), ''],
  [/^\/graveyard$/, () => graveyard(), 'graveyard'],
  [/^\/death\/(\d+)\/(\d+)$/, m => death(Number(m[1]), Number(m[2])), 'graveyard'],
  [/^\/legends\/?$/, () => legends('week'), 'legends'],
  [/^\/legends\/([a-z]+)$/, m => legends(m[1]), 'legends'],
  [/^\/loot$/, () => loot(), 'loot'],
  [/^\/items$/, () => items(), 'items'],
  [/^\/item\/(\d+)$/, m => item(Number(m[1])), 'items'],
  [/^\/enemies$/, () => enemies(), 'enemies'],
  [/^\/enemy\/(\d+)$/, m => enemy(Number(m[1])), 'enemies'],
  [/^\/about$/, () => about(), 'about'],
  [/^\/auras\/?$/, () => auras(), ''],
  [/^\/vault\/?$/, () => vault(), ''],
  [/^\/homevault\/?$/, () => homeVault(), ''],
  [/^\/crown\/?$/, () => crownPage(), ''],
  [/^\/guilds\/?$/, () => guildsPage(), 'guilds'],
  [/^\/guild\/([^/]+)$/, m => guildPage(decodeURIComponent(m[1])), 'guilds']
];

const TITLES = {guilds: 'Guilds', rankings: 'Rankings', graveyard: 'Graveyard', legends: 'Legends', loot: 'Loot', items: 'Items', enemies: 'Enemies', about: 'About'};
async function route() {
  hideTip();
  const path = location.pathname;
  if (!/^\/homevault\/?$/.test(path)) document.getElementById('home-vault')?.remove();
  for (const [re, fn, nav] of routes) {
    const m = path.match(re);
    if (!m) continue;
    document.querySelectorAll('[data-nav]').forEach(a => (a.dataset.nav === nav ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    // Pages with their own subject (a player, an item, a death) set a more specific title.
    document.title = TITLES[nav] ? `${TITLES[nav]} | OpenEye` : 'OpenEye';
    if (!main.innerHTML) loading();
    try { await fn(m); }
    catch (e) { console.error(e); view(h`<div class="notice error"><strong>This page could not load.</strong> ${e.status === 429 ? 'Too many requests. Wait a minute and try again.' : 'Try refreshing the page in a moment.'}</div>`); }
    return;
  }
  notFound();
}
function navigate(path, replace = false) {
  history[replace ? 'replaceState' : 'pushState']({}, '', path);
  window.scrollTo(0, 0);
  route().then(() => main.focus({preventScroll: true}));
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-link]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  navigate(a.getAttribute('href'));
});
window.addEventListener('popstate', route);

// ---------- header search: players, or items and enemies ----------
const input = document.getElementById('search-input');
const results = document.getElementById('search-results');
const MODES = {player: 'Find a player', codex: 'Find an item or enemy'};
let searchMode = 'player';
try { if (localStorage.getItem('searchMode') === 'codex') searchMode = 'codex'; } catch { /* storage unavailable */ }
let searchTimer, active = -1, pending = null;
const closeSearch = () => { results.hidden = true; active = -1; };
function setSearchMode(mode) {
  searchMode = mode;
  try { localStorage.setItem('searchMode', mode); } catch { /* storage unavailable */ }
  document.querySelectorAll('[data-search-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.searchMode === mode)));
  input.placeholder = MODES[mode];
  document.getElementById('search-label').textContent = MODES[mode];
  if (input.value.trim()) runSearch(); else closeSearch();
}
document.querySelectorAll('[data-search-mode]').forEach(b => b.addEventListener('click', () => { setSearchMode(b.dataset.searchMode); input.focus(); }));

// Best matches first: exact name, then names starting with the text, then anywhere in the name.
const matchScore = (name, q) => { const n = name.toLowerCase(); return n === q ? 0 : n.startsWith(q) ? 1 : n.split(/[\s'-]+/).some(w => w.startsWith(q)) ? 2 : n.includes(q) ? 3 : -1; };
async function codexResults(q) {
  const E = await loadEnemies();
  const found = [];
  for (const it of ITEMS.values()) { const s = matchScore(it.name, q); if (s >= 0) found.push({s, name: it.name, item: it}); }
  // Same-named enemy variants collapse to the one with the most drops.
  const best = new Map();
  for (const e of E.list) {
    const s = matchScore(e.name, q);
    if (s < 0) continue;
    const prev = best.get(e.name);
    if (!prev || e.drops.length > prev.enemy.drops.length || (!prev.enemy.sprite && e.sprite)) best.set(e.name, {s, name: e.name, enemy: e});
  }
  found.push(...best.values());
  found.sort((a, b) => a.s - b.s || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return found.slice(0, 10).map(r => r.item
    ? h`<li><a href="/item/${r.item.id}" data-link><span class="player">${itemSprite(r.item.id, 3)}${r.item.name}</span><span class="muted">${tierInfo(r.item).label || 'Item'}</span></a></li>`
    : h`<li><a href="/enemy/${r.enemy.id}" data-link><span class="player">${enemySprite(r.enemy, 16)}${r.enemy.name}</span><span class="muted">Enemy</span></a></li>`);
}
async function playerResults(q) {
  const r = await get(`/api/search?q=${encodeURIComponent(q)}`).catch(() => ({players: [], former: []}));
  return [
    ...r.players.map(p => h`<li><a href="/player/${encodeURIComponent(p.name)}" data-link><span class="player${cheater(p.name) ? ' is-cheater' : ''}">${rankIcon(p.name, p.stars)}${p.name}</span><span class="muted">${fmt(p.stars)}</span></a></li>`),
    ...r.former.map(f => h`<li><a href="/player/${encodeURIComponent(f.name)}" data-link><span class="player${cheater(f.name) ? ' is-cheater' : ''}">${rankIcon(f.name, f.stars)}${f.name}</span><span class="muted">was ${f.former}</span></a></li>`),
    ...(r.guilds ?? []).map(g => h`<li><a href="/guild/${encodeURIComponent(g.name)}" data-link><span class="player">${g.name}</span><span class="muted">Guild</span></a></li>`)
  ];
}
function runSearch() {
  clearTimeout(searchTimer);
  const q = input.value.trim();
  if (!q) { pending = null; return closeSearch(); }
  const mode = searchMode;
  const job = new Promise(resolve => {
    searchTimer = setTimeout(async () => {
      const rows = mode === 'player' ? await playerResults(q) : await codexResults(q.toLowerCase());
      if (pending === job) {
        results.innerHTML = String(rows.length ? h`${rows}` : h`<li class="hint">${mode === 'player' ? `No player called “${q}” has been seen yet.` : `No item or enemy matches “${q}”.`}</li>`);
        results.hidden = false;
        active = -1;
      }
      resolve();
    }, mode === 'player' ? 120 : 0);
  });
  pending = job;
}
input.addEventListener('input', runSearch);
input.addEventListener('keydown', e => {
  const links = [...results.querySelectorAll('a')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!links.length) return;
    e.preventDefault();
    active = (active + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
    links.forEach((l, i) => l.classList.toggle('active', i === active));
  } else if (e.key === 'Escape') closeSearch();
});
// Enter opens the highlighted result, or the top one; it waits for a search still in flight.
input.form.addEventListener('submit', async e => {
  e.preventDefault();
  if (pending) await pending;
  const links = [...results.querySelectorAll('a')];
  const target = links[Math.max(0, active)];
  if (target) navigate(target.getAttribute('href'));
  else if (searchMode === 'player' && input.value.trim()) navigate(`/player/${encodeURIComponent(input.value.trim())}`);
  else return;
  input.value = '';
  pending = null;
  closeSearch();
});
results.addEventListener('click', () => { input.value = ''; pending = null; closeSearch(); });
document.addEventListener('click', e => { if (!input.form.contains(e.target)) closeSearch(); });
setSearchMode(searchMode);

// ---------- themes ----------
// One theme per stat potion, coloured from the potion sprites; the choice is kept in this browser.
const THEMES = [
  ['', 'Nexus', null], ['life', 'Life', 'Potion of Life'], ['mana', 'Mana', 'Potion of Mana'],
  ['attack', 'Attack', 'Potion of Attack'], ['defense', 'Defense', 'Potion of Defense'], ['speed', 'Speed', 'Potion of Speed'],
  ['dexterity', 'Dexterity', 'Potion of Dexterity'], ['vitality', 'Vitality', 'Potion of Vitality'], ['wisdom', 'Wisdom', 'Potion of Wisdom']
];
// The keys to the eight hardest dungeons. Using a key loads into its dungeon (the client's
// loading screen with the dungeon's name) and dresses the site in that dungeon's colours.
const KEYS = [
  ['tomb', 'Tomb of the Ancients', 'Tomb of the Ancients Key'], ['trench', 'Ocean Trench', 'Ocean Trench Key'],
  ['manor', 'Manor of the Immortals', 'Manor Key'], ['locker', "Davy Jones' Locker", "Davy's Key"],
  ['madlab', 'Mad Lab', 'Lab Key'], ['abyss', 'Abyss of Demons', 'Abyss of Demons Key'],
  ['undead', 'Undead Lair', 'Undead Lair Key'], ['sprite', 'Sprite World', 'Sprite World Key']
];
// The other dungeons' keys. Each theme is that dungeon, and its boss waits in a corner of the
// page to be fought: [key, dungeon, item, verb, boss].
const DUNGEON_KEYS = [
  ['pcave', 'Pirate Cave', 'Pirate Cave Key', 'Use', 'Dreadstump the Pirate King'],
  ['sden', 'Spider Den', 'Spider Den Key', 'Use', 'Arachna the Spider Queen'],
  ['spit', 'Snake Pit', 'Snake Pit Key', 'Use', 'Stheno the Snake Queen'],
  ['fjungle', 'Forbidden Jungle', 'Totem Key', 'Use', 'Mixcoatl the Masked God'],
  ['beach', 'Beachzone', 'Beachzone Key', 'Use', 'Masked Party God']
];
const ALL_KEYS = [...KEYS, ...DUNGEON_KEYS];
// Consumables: every Nexus puts two of these consumables or dungeon keys (picked at random) in place of
// potions, each of the others still has a 1% chance to turn up too, and an item is certain to on the
// page of an enemy that drops it. Using one does what it does in the game (objects.xml Activate):
// Heal and Magic restore HP and MP (shown as the client's green and blue numbers), HealNova and
// MagicNova reach everyone within range, Holy Water also cures you of negative conditions, and the
// Transformation Potion Hexes you for 30 s, turning you into a pet (the objects.xml Group Hexable).
// Health and Magic Potions are everyday items, so their themes are as plain as the stat potions'. Each has
// its own theme with moving effects, and using it does what the item does in the game
// (objects.xml): the incantation opens the Wine Cellar with the key sound, Snake Oil heals 100 HP
// in a 10-tile nova, the mushroom makes you hallucinate for 30 s, and the rum and the Masked
// Party God's drinks give a burst of healing light (the ghost rum also turns you invisible for 4 s).
// [key, label, item, verb, effects]
const BREWS = [
  ['cellar', 'Wine Cellar', 'Wine Cellar Incantation', 'Use', {portal: 'Wine Cellar'}],
  ['rum', 'Ghost Pirate Rum', 'Ghost Pirate Rum', 'Drink', {invisible: 4}],
  ['snakeoil', 'Snake Oil', 'Snake Oil', 'Drink', {heal: 100, range: 10}],
  ['mushroom', 'Magic Mushroom', 'Magic Mushroom', 'Eat', {hallucinating: 30}],
  ['sunrise', 'Bahama Sunrise', 'Bahama Sunrise', 'Drink', {boost: true}],
  ['paradise', 'Blue Paradise', 'Blue Paradise', 'Drink', {boost: true}],
  ['passion', 'Pink Passion Breeze', 'Pink Passion Breeze', 'Drink', {boost: true}],
  ['jungle', 'Lime Jungle Bay', 'Lime Jungle Bay', 'Drink', {boost: true}],
  ['hp', 'Health Potion', 'Health Potion', 'Drink', {heal: 100, basic: true}],
  ['mp', 'Magic Potion', 'Magic Potion', 'Drink', {magic: 100, basic: true}],
  ['pirum', 'Pirate Rum', 'Pirate Rum', 'Drink', {}],
  ['ichor', 'Healing Ichor', 'Healing Ichor', 'Drink', {heal: 150}],
  ['holy', 'Holy Water', 'Holy Water', 'Drink', {heal: 100, cleanse: true}],
  ['coral', 'Coral Juice', 'Coral Juice', 'Drink', {heal: 100, magic: 100}],
  ['pollen', 'Pollen Powder', 'Pollen Powder', 'Use', {magic: 100, range: 10}],
  ['hexed', 'Transformation Potion', 'Transformation Potion', 'Drink', {hexed: 30}]
];
const BREW_CHANCE = 0.01;
const POTIONS = THEMES.filter(t => t[2]);
const INV_ALL = [...POTIONS, ...ALL_KEYS, ...BREWS];
// The inventory is the list of the eight slots' keys, kept in this browser until the next Nexus.
let inventory = POTIONS.map(t => t[0]);
try {
  const saved = localStorage.getItem('inventory');
  if (saved?.startsWith('[')) {
    const list = JSON.parse(saved);
    if (Array.isArray(list) && list.length === 8 && list.every(k => INV_ALL.some(t => t[0] === k))) inventory = list;
  }
} catch { /* storage unavailable */ }
const invItems = () => inventory.map(k => INV_ALL.find(t => t[0] === k));
const invKind = key => (ALL_KEYS.some(k => k[0] === key) ? 'key' : BREWS.some(b => b[0] === key) ? 'brew' : 'potion');
const BREWS_PER_NEXUS = 2;
function rollInventory(forced = new Set()) {
  const slots = POTIONS.map(t => t[0]);
  const pool = [...BREWS, ...ALL_KEYS];
  const found = BREWS.filter(b => forced.has(b[2]));
  // Two are guaranteed: top up with random picks the enemy page did not already force.
  const rest = pool.filter(b => !found.includes(b)).sort(() => Math.random() - 0.5);
  while (found.length < BREWS_PER_NEXUS && rest.length) found.push(rest.shift());
  for (const b of rest) if (Math.random() < BREW_CHANCE) found.push(b);
  const free = [...slots.keys()].sort(() => Math.random() - 0.5);
  found.slice(0, 8).forEach((b, i) => { slots[free[i]] = b[0]; });
  return slots;
}
const themeButton = document.getElementById('theme-button');
const themeMenu = document.getElementById('theme-menu');
// The theme menu is the game's inventory: eight slots (InventoryGrid: 40px slots, 4px apart,
// corner cuts on the grid's outside corners, hotkey numbers 1-8 behind the items) holding the
// eight stat potions, on the HUD's #363636, with the HUD's Nexus button to go back to the default.
const SLOT_CUTS = {0: 'tl', 3: 'tr', 4: 'bl', 7: 'br'};
// Drinking: click a potion to drink it. It plays the game's own
// use_potion sound, switches the site to that theme and leaves the slot empty until the
// next Nexus, which refills every potion and resets the theme.
let drunk = new Set();
try { drunk = new Set(JSON.parse(localStorage.getItem('drunkPotions') ?? '[]')); } catch { /* storage unavailable */ }
const saveDrunk = () => { try { localStorage.setItem('drunkPotions', JSON.stringify([...drunk])); } catch { /* storage unavailable */ } };
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// Every sound on the site goes through here, so the menu's sound button mutes them all.
let muted = false;
try { muted = localStorage.getItem('muted') === '1'; } catch { /* storage unavailable */ }
function playSound(src, volume = 0.5) {
  if (muted) return;
  try { const a = new Audio(src); a.volume = volume; a.play().catch(() => {}); } catch { /* no audio */ }
}
// A short cooldown between drinks.
const DRINK_COOLDOWN = 700;
let lastDrink = -Infinity;
function drink(key) {
  if (!key || drunk.has(key) || mapLoading) return;
  if (performance.now() - lastDrink < DRINK_COOLDOWN) return;
  lastDrink = performance.now();
  hideTip();
  const slot = themeMenu.querySelector(`.inv-slot[data-theme-key="${key}"]`);
  const at = fxAt(slot);
  drunk.add(key);
  saveDrunk();
  syncThemeMenu();
  useItem(key, at);
}
// Using an item, as in the game: keys (and the incantation) play the key sound and load into
// their dungeon; potions play use_potion; rare consumables also do what the item does.
function useItem(key, at) {
  const dungeon = ALL_KEYS.find(k => k[0] === key);
  if (dungeon) {
    playSound('/sfx/use_key.mp3');
    loadingScreen(dungeon[1], () => setTheme(key, {intro: true}));
    return;
  }
  const brew = BREWS.find(b => b[0] === key);
  if (brew?.[4].portal) {
    playSound('/sfx/use_key.mp3');
    loadingScreen(brew[4].portal, () => setTheme(key, {intro: true}));
    return;
  }
  playSound('/sfx/use_potion.mp3');
  setTheme(key, {intro: true});
  if (brew) brewEffects(brew[4], at);
}
// Nexus: the client's map loading screen, as read from client.swf (MapLoadingView and the code
// that opens it): a black screen; the character walking right, its frames
// AnimatedChar.imageFromDir(RIGHT, WALK, 0) and (…, 0.5) resized to 5x with no outline and
// swapped every 200 ms, placed at charContainer (399.5, 245.85) minus half its bitmap, plus 5;
// the map name in Myriad Pro bold 30px white, centred at mapNameContainer (399.5, 290.5); shown
// for at least 1000 ms, then faded out over 0.4 s. The character is a random class each time.
let WALK = null;
async function loadWalk() { WALK = await staticJson('/catalog/walk.json').catch(() => null); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function nexus() {
  closeThemes();
  // Two keys or consumables turn up among the potions. On the page of an enemy that drops one
  // of the consumables, it is certain to be there.
  const enemy = /^\/enemy\/(\d+)$/.exec(location.pathname);
  const forced = new Set();
  if (enemy) {
    const E = await loadEnemies();
    const names = new Set((E.byId.get(Number(enemy[1]))?.drops ?? []).map(id => ITEMS.get(id)?.name));
    for (const b of BREWS) if (names.has(b[2])) forced.add(b[2]);
  }
  inventory = rollInventory(forced);
  try { localStorage.setItem('inventory', JSON.stringify(inventory)); } catch { /* storage unavailable */ }
  await loadingScreen('Nexus', () => {
    drunk.clear();
    saveDrunk();
    setTheme('');
    drawThemeMenu();
    if (location.pathname !== '/') navigate('/');
  });
}
let mapLoading = false;
async function loadingScreen(name, behind) {
  if (mapLoading) return;
  mapLoading = true;
  const classes = [...CLASSES.values()];
  const c = classes[Math.floor(Math.random() * classes.length)];
  const screen = document.createElement('div');
  screen.className = 'map-loading';
  screen.setAttribute('role', 'status');
  const row = c && WALK?.rows?.[c.id];
  screen.innerHTML = String(h`${row !== undefined ? h`<span class="ml-char" role="img" aria-label="${c.name}" style="--walk-y:-${row * 40}px;background-size:${WALK.sheet.width * 5}px ${WALK.sheet.height * 5}px"></span>` : ''}<span class="ml-name">${name}</span>`);
  document.body.append(screen);
  try { behind(); } catch (e) { console.error(e); }
  await sleep(1000);
  screen.classList.add('out');
  await sleep(reducedMotion() ? 0 : 400);
  screen.remove();
  mapLoading = false;
}

// Updates the open inventory in place (selection and drunk slots) without rebuilding it, so a
// click that is already under way still lands on the same button.
function syncThemeMenu() {
  const current = document.documentElement.dataset.theme ?? '';
  themeMenu.querySelectorAll('[data-theme-key]').forEach(b => {
    b.setAttribute('aria-checked', String(b.dataset.themeKey === current));
    if (b.classList.contains('inv-slot') && drunk.has(b.dataset.themeKey) && !b.classList.contains('drunk')) {
      b.classList.add('drunk');
      b.querySelector('canvas')?.remove();
      b.removeAttribute('data-tip');
      b.setAttribute('aria-label', `${b.getAttribute('aria-label').replace(/^(Drink|Use|Eat) the | \((double-)?click\)$/g, '')}, used`);
    }
  });
}

function drawThemeMenu() {
  const current = document.documentElement.dataset.theme ?? '';
  const byName = new Map([...ITEMS.values()].map(i => [i.name, i]));
  const potions = invItems();
  themeMenu.innerHTML = String(h`<div class="inv-panel">
    <span class="inv-title">Themes</span>
    <button type="button" class="inv-poop" aria-pressed="${poopEverywhere}" aria-label="Cheaters' poop" data-tip-title="Cheaters' poop" data-tip-text="${poopTip()}"><canvas width="40" height="40"></canvas></button>
    <button type="button" class="inv-sound" aria-pressed="${!muted}" aria-label="Sound" data-tip-title="Sound" data-tip-text="${muted ? 'Off: click to turn sounds on' : 'On: click to mute every sound'}"><canvas width="40" height="40"></canvas></button>
    <button type="button" class="inv-nexus" role="menuitemradio" aria-checked="${current === ''}" aria-label="Nexus: default theme" data-theme-key="" data-tip-title="Nexus" data-tip-text="Default theme"><canvas width="40" height="40"></canvas></button>
    <div class="inv-grid">${potions.map(([key, label, potion, verb], i) => {
      const it = byName.get(potion);
      const gone = drunk.has(key);
      const kind = invKind(key);
      const what = kind === 'key' ? `${label} key` : kind === 'brew' ? potion : `${label} potion`;
      return h`<button type="button" class="inv-slot ${SLOT_CUTS[i] ?? ''}${gone ? ' drunk' : ''}" role="menuitemradio" aria-checked="${key === current}" aria-label="${gone ? `${what}, used` : `${verb ?? (kind === 'key' ? 'Use' : 'Drink')} the ${what} (click)`}" data-theme-key="${key}"${!gone && it ? raw(` data-tip="${it.id}"`) : ''}><span class="inv-num" aria-hidden="true">${i + 1}</span>${gone ? '' : h`<canvas width="56" height="56" data-potion="${it?.id ?? ''}"></canvas>`}</button>`;
    })}</div></div><button type="button" class="cheat-switch" role="switch" aria-checked="${document.documentElement.classList.contains('hide-cheaters')}" title="Hide cheaters"><span class="cs-track"><span class="cs-knob"></span></span><span class="cs-label">Hide cheaters</span></button>`);
  themeMenu.querySelectorAll('canvas[data-potion]').forEach(async c => {
    const it = ITEMS.get(Number(c.dataset.potion));
    if (it?.sprite) c.getContext('2d').drawImage(await itemTexture(it, 4), 0, 0);
  });
  // IconButtons: the Nexus icon (lofiInterfaceBig 6) redrawn at its own size, tinted gold on hover.
  drawIcon('.inv-nexus', '/icons/nexus.png');
  drawSoundIcon();
  drawPoopIcon();
}
// The poop button, beside the sound button: whether cheaters' poop shows on every page (brown)
// or only on the leaderboards (grey, the default). Only while cheaters are shown.
const poopTip = () => (poopEverywhere ? 'On every page: click for leaderboards only' : 'On leaderboards only: click to show it everywhere');
function drawPoopIcon() {
  const b = themeMenu.querySelector('.inv-poop');
  if (!b) return;
  b.setAttribute('aria-pressed', String(poopEverywhere));
  b.dataset.tipText = poopTip();
  drawIcon('.inv-poop', poopEverywhere ? '/icons/poop-on.png' : '/icons/poop-off.png');
}
function drawIcon(sel, src) {
  const img = new Image();
  img.src = src;
  img.onload = () => {
    const c = themeMenu.querySelector(`${sel} canvas`);
    if (!c) return;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(gameTexture(img, 0, 0, 16, 16, 1), 0, 0);
  };
}
// The game's sound button (lofiInterfaceBig 3 and 4: the speaker with and without its waves).
function drawSoundIcon() {
  const b = themeMenu.querySelector('.inv-sound');
  if (!b) return;
  b.setAttribute('aria-pressed', String(!muted));
  b.dataset.tipText = muted ? 'Off: click to turn sounds on' : 'On: click to mute every sound';
  drawIcon('.inv-sound', muted ? '/icons/sound-off.png' : '/icons/sound-on.png');
}
// With a potion theme, the logo becomes that potion (sprite positions come from the item catalog).
function drawBrand() {
  const key = document.documentElement.dataset.theme ?? '';
  const potion = [...THEMES, ...ALL_KEYS, ...BREWS].find(t => t[0] === key)?.[2];
  const it = potion && [...ITEMS.values()].find(i => i.name === potion);
  const el = document.getElementById('brand-potion');
  if (!it?.sprite) { el.removeAttribute('style'); return; }
  const s = 4; // 8px sprite at 4x, 32px tall like the logo
  el.style.cssText = `background-image:url(/catalog/items.png?v=2);background-size:${320 * s}px auto;background-position:-${(it.sprite.x + 4) * s}px -${(it.sprite.y + 4) * s}px`;
}
function setTheme(key, {intro = false} = {}) {
  if (key) document.documentElement.dataset.theme = key; else delete document.documentElement.dataset.theme;
  try { if (key) localStorage.setItem('theme', key); else localStorage.removeItem('theme'); } catch { /* storage unavailable */ }
  syncThemeMenu();
  drawBrand();
  themeFx(key, intro);
  if (!key) sober();
}

// ---------- rare consumable themes: moving layers and what using the item does ----------
// Every moving part only changes transform or opacity, so the browser can run it without
// redrawing the page, and nothing moves for people who ask for reduced motion.
const fxLayer = document.createElement('div');
fxLayer.id = 'theme-fx';
fxLayer.setAttribute('aria-hidden', 'true');
document.body.prepend(fxLayer);
// The themes' own sprites (themes.png, cut from the client by tools/codex/theme-sprites.mjs).
let THEME_ART = null;
async function loadThemeArt() {
  THEME_ART = await staticJson('/catalog/themes.json').catch(() => null);
  // The floor tiles become CSS variables (--tile-lab-floor, ...) so backdrops can repeat them.
  const tiles = Object.entries(THEME_ART?.sprites ?? {}).filter(([n]) => n.startsWith('ground:'));
  if (!tiles.length) return;
  const sheet = await new Promise(res => { const img = new Image(); img.onload = () => res(img); img.onerror = () => res(null); img.src = '/catalog/themes.png?v=2'; });
  if (!sheet) return;
  for (const [name, a] of tiles) {
    const c = document.createElement('canvas');
    c.width = a.w; c.height = a.h;
    c.getContext('2d').drawImage(sheet, a.x, a.y, a.w, a.h, 0, 0, a.w, a.h);
    document.documentElement.style.setProperty(`--tile-${name.slice(7).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, `url(${c.toDataURL()})`);
  }
}
/** One sprite from themes.png at a whole-number scale, as a positioned <i> for #theme-fx. */
function art(name, scale, cls = '', style = '') {
  const a = THEME_ART?.sprites[name];
  if (!a) return '';
  return `<i class="fx-art ${cls}" style="width:${a.w * scale}px;height:${a.h * scale}px;background-size:${THEME_ART.sheet.width * scale}px auto;background-position:-${a.x * scale}px -${a.y * scale}px;${style}"></i>`;
}
const rand = (a, b) => a + Math.random() * (b - a);
const pct = (a, b) => `${rand(a, b).toFixed(1)}%`;
const many = (n, make) => Array.from({length: n}, (_, i) => make(i)).join('');
const FX = {
  life: () => `<i class="fx-halo"></i>${many(12, () => `<i class="fx-mote fx-plus" style="left:${pct(2, 98)};--s:${rand(7, 13).toFixed(0)}px;--dx:${rand(-30, 30).toFixed(0)}px;--t:${rand(11, 20).toFixed(1)}s;--d:-${rand(0, 20).toFixed(1)}s"></i>`)}`,
  mana: () => `<i class="fx-swirl"></i>${many(20, () => `<i class="fx-fly fx-gold" style="left:${pct(2, 98)};top:${pct(5, 98)};--t:${rand(6, 12).toFixed(1)}s;--d:-${rand(0, 12).toFixed(1)}s;--dx:${rand(-70, 70).toFixed(0)}px;--dy:${rand(-70, 40).toFixed(0)}px"></i>`)}`,
  attack: () => many(6, () => `<i class="fx-slash" style="left:${pct(0, 75)};top:${pct(8, 92)};--r:${rand(-40, 40).toFixed(0)}deg;--t:${rand(5, 9).toFixed(1)}s;--d:-${rand(0, 9).toFixed(1)}s"></i>`),
  defense: () => '<i class="fx-sheen"></i>',
  speed: () => many(12, () => `<i class="fx-streak" style="top:${pct(3, 97)};--w:${rand(80, 260).toFixed(0)}px;--t:${rand(1.4, 3).toFixed(2)}s;--d:-${rand(0, 6).toFixed(1)}s"></i>`),
  dexterity: () => many(5, () => `<i class="fx-arrow" style="top:${pct(8, 92)};--r:${rand(-6, 6).toFixed(1)}deg;--dy:${rand(-60, 60).toFixed(0)}px;--t:${rand(6, 11).toFixed(1)}s;--d:-${rand(0, 11).toFixed(1)}s"></i>`),
  vitality: () => `<i class="fx-pulse"></i>${many(8, () => `<i class="fx-mote fx-cell" style="left:${pct(2, 98)};--s:${rand(6, 12).toFixed(0)}px;--dx:${rand(-30, 30).toFixed(0)}px;--t:${rand(14, 24).toFixed(1)}s;--d:-${rand(0, 24).toFixed(1)}s"></i>`)}`,
  wisdom: () => `<i class="fx-ring" style="width:90vmin;margin:-45vmin 0 0 -45vmin;--t:160s"></i><i class="fx-ring b" style="width:120vmin;margin:-60vmin 0 0 -60vmin;--t:220s"></i>${many(12, () => `<i class="fx-glint fx-rune" style="left:${pct(2, 98)};top:${pct(4, 96)};--t:${rand(4, 8).toFixed(1)}s;--d:-${rand(0, 8).toFixed(1)}s"></i>`)}`,
  tomb: () => `<i class="fx-halo fx-sunwarm"></i>${many(26, () => `<i class="fx-sand" style="top:${pct(5, 98)};--dy:${rand(-40, 40).toFixed(0)}px;--t:${rand(5, 10).toFixed(1)}s;--d:-${rand(0, 10).toFixed(1)}s"></i>`)}`,
  trench: () => `${many(3, i => `<i class="fx-ray fx-deepray" style="left:${15 + i * 30 + rand(-6, 6)}%;--a:${rand(-10, 10).toFixed(1)}deg;--t:${rand(9, 14).toFixed(1)}s;--d:-${rand(0, 14).toFixed(1)}s"></i>`)}${many(10, () => `<i class="fx-glow" style="left:${pct(2, 98)};top:${pct(30, 98)};--s:${rand(4, 10).toFixed(0)}px;--c:${Math.random() < .5 ? '#ff7aa8' : '#6fffe6'};--t:${rand(2, 5).toFixed(1)}s;--d:-${rand(0, 5).toFixed(1)}s"></i>`)}${many(10, () => `<i class="fx-bubble fx-sea" style="left:${pct(2, 98)};--s:${rand(4, 10).toFixed(0)}px;--t:${rand(8, 15).toFixed(1)}s;--d:-${rand(0, 15).toFixed(1)}s"></i>`)}`,
  manor: () => `<i class="fx-moon"></i>${many(5, () => `<i class="fx-bat" style="top:${pct(5, 55)};--k:${rand(.6, 1.2).toFixed(2)};--t:${rand(9, 16).toFixed(1)}s;--d:-${rand(0, 16).toFixed(1)}s"><b></b></i>`)}`,
  locker: () => `${many(4, i => `<i class="fx-fog" style="top:${10 + i * 22}%;--t:${rand(40, 70).toFixed(0)}s;--d:-${rand(0, 70).toFixed(0)}s"></i>`)}${many(9, () => `<i class="fx-fly fx-ghost" style="left:${pct(2, 98)};top:${pct(10, 95)};--t:${rand(7, 12).toFixed(1)}s;--d:-${rand(0, 12).toFixed(1)}s;--dx:${rand(-60, 60).toFixed(0)}px;--dy:${rand(-40, 30).toFixed(0)}px"></i>`)}`,
  madlab: () => `<i class="fx-scan"></i>${many(10, () => `<i class="fx-bubble fx-toxic" style="left:${pct(60, 99)};--s:${rand(5, 13).toFixed(0)}px;--t:${rand(5, 10).toFixed(1)}s;--d:-${rand(0, 10).toFixed(1)}s"></i>`)}`,
  abyss: () => `<i class="fx-halo fx-magma"></i>${many(22, () => `<i class="fx-mote fx-ember" style="left:${pct(1, 99)};--s:${rand(3, 7).toFixed(0)}px;--dx:${rand(-60, 60).toFixed(0)}px;--t:${rand(6, 13).toFixed(1)}s;--d:-${rand(0, 13).toFixed(1)}s"></i>`)}`,
  undead: () => `${many(2, i => `<i class="fx-fog fx-mist" style="--t:${50 + i * 20}s;--d:-${rand(0, 50).toFixed(0)}s"></i>`)}${many(4, i => `<i class="fx-wisp fx-soul" style="left:${8 + i * 24}%;--t:${rand(18, 28).toFixed(1)}s;--d:-${rand(0, 25).toFixed(1)}s"></i>`)}`,
  sprite: () => `<i class="fx-haze fx-nebula"></i>${many(16, () => `<i class="fx-glint fx-star" style="left:${pct(1, 99)};top:${pct(2, 98)};--c:${['#7cf7ff', '#ff7ad9', '#fff', '#b48cff'][Math.floor(Math.random() * 4)]};--t:${rand(3, 7).toFixed(1)}s;--d:-${rand(0, 7).toFixed(1)}s"></i>`)}${many(2, () => `<i class="fx-shoot" style="left:${pct(0, 50)};top:${pct(0, 35)};--t:${rand(9, 15).toFixed(1)}s;--d:-${rand(0, 15).toFixed(1)}s"></i>`)}`,
  cellar: () => `<i class="fx-cellar"></i><i class="fx-gloom"></i>${many(6, () => `<i class="fx-drip" style="left:${pct(3, 97)};--t:${rand(7, 14).toFixed(1)}s;--d:-${rand(0, 14).toFixed(1)}s"></i>`)}<i class="fx-oryx"><b></b><b></b></i><i class="fx-sigil"></i>`,
  rum: () => `<i class="fx-wave"></i><i class="fx-wave b"></i>${many(9, () => `<i class="fx-bubble" style="left:${pct(2, 98)};--s:${rand(4, 11).toFixed(0)}px;--t:${rand(6, 13).toFixed(1)}s;--d:-${rand(0, 13).toFixed(1)}s"></i>`)}${many(3, i => `<i class="fx-wisp" style="left:${10 + i * 32}%;--t:${rand(16, 24).toFixed(1)}s;--d:-${rand(0, 20).toFixed(1)}s"></i>`)}`,
  snakeoil: () => '<i class="fx-slick"></i>' + many(10, () => `<i class="fx-mote fx-soap" style="left:${pct(2, 98)};--s:${rand(16, 42).toFixed(0)}px;--dx:${rand(-50, 50).toFixed(0)}px;--t:${rand(16, 28).toFixed(1)}s;--d:-${rand(0, 28).toFixed(1)}s"></i>`),
  mushroom: () => `<i class="fx-trip"></i>${many(7, () => `<i class="fx-spore" style="left:${pct(0, 100)};top:${pct(10, 95)};--s:${rand(14, 40).toFixed(0)}px;--t:${rand(7, 12).toFixed(1)}s;--d:-${rand(0, 12).toFixed(1)}s"></i>`)}` + many(3, i => `<i class="fx-ripple" style="--c:${['#ff4d6d', '#fff35c', '#5cd6ff'][i]};--d:-${i * 3}s"></i>`),
  sunrise: () => '<i class="fx-sun"></i><i class="fx-glare"></i><i class="fx-palm"></i><i class="fx-palm b"></i>' + many(4, () => `<i class="fx-gull" style="top:${pct(8, 40)};--k:${rand(.5, 1).toFixed(2)};--dy:${rand(-40, 30).toFixed(0)}px;--t:${rand(26, 40).toFixed(1)}s;--d:-${rand(0, 40).toFixed(1)}s"><b></b></i>`),
  paradise: () => `<i class="fx-caustics"></i><i class="fx-caustics b"></i><i class="fx-surface"></i>${many(5, i => `<i class="fx-ray" style="left:${8 + i * 21 + rand(-5, 5)}%;--a:${rand(-14, 14).toFixed(1)}deg;--t:${rand(7, 12).toFixed(1)}s;--d:-${rand(0, 12).toFixed(1)}s"></i>`)}<i class="fx-deep"></i>${many(12, () => `<i class="fx-mote" style="left:${pct(2, 98)};--s:${rand(3, 9).toFixed(0)}px;--dx:${rand(-40, 40).toFixed(0)}px;--t:${rand(12, 24).toFixed(1)}s;--d:-${rand(0, 24).toFixed(1)}s"></i>`)}${many(5, () => `<i class="fx-glint" style="left:${pct(3, 97)};top:${pct(4, 30)};--t:${rand(3, 6).toFixed(1)}s;--d:-${rand(0, 6).toFixed(1)}s"></i>`)}` + many(7, () => `<i class="fx-fish" style="top:${pct(35, 60)};--dy:${rand(-50, 50).toFixed(0)}px;--t:28s;--d:-${rand(0, 3).toFixed(1)}s"><b></b></i>`),
  passion: () => `<i class="fx-haze"></i>${many(11, () => `<i class="fx-petal" style="top:${pct(-10, 70)};--s:${rand(10, 20).toFixed(0)}px;--t:${rand(11, 19).toFixed(1)}s;--d:-${rand(0, 19).toFixed(1)}s;--r:${rand(-200, 200).toFixed(0)}deg"></i>`)}` + many(7, () => `<i class="fx-bokeh" style="left:${pct(0, 95)};top:${pct(0, 90)};--s:${rand(60, 160).toFixed(0)}px;--dx:${rand(-80, 80).toFixed(0)}px;--dy:${rand(-60, 60).toFixed(0)}px;--t:${rand(8, 14).toFixed(1)}s;--d:-${rand(0, 14).toFixed(1)}s"></i>`),
  // ---- Dungeon keys: each dungeon as you would walk into it, its boss waiting to be fought ----
  // Pirate Cave: a torchlit sea cave. Parrots and macaws cross the cave, water drips from the
  // roof, the treasure glints, and Dreadstump stands guard.
  pcave: () => `<i class="fx-stalactites"></i><i class="fx-cave-glow l"></i><i class="fx-cave-glow r"></i><i class="fx-torch l"><b></b></i><i class="fx-torch r"><b></b></i>`
    + many(5, () => `<i class="fx-drip fx-water" style="left:${pct(5, 95)};--t:${rand(6, 12).toFixed(1)}s;--d:-${rand(0, 12).toFixed(1)}s"></i>`)
    + ['Cave Pirate Parrot', 'Cave Pirate Macaw', 'Cave Pirate Parrot'].map((n, i) => `<i class="fx-flyby" style="top:${8 + i * 17}%;--t:${18 + i * 7}s;--d:-${i * 9}s">${art(n, 5, 'fx-flap')}</i>`).join('')
    + `<i class="fx-hoard">${art('Treasure Chest', 7)}${many(6, i => `<i class="fx-glint fx-coin" style="left:${10 + i * 14}%;top:${rand(10, 60).toFixed(0)}%;--t:${rand(2.5, 5).toFixed(1)}s;--d:-${rand(0, 5).toFixed(1)}s"></i>`)}</i>`
    + bossMarkup('pcave'),
  // Spider Den: webs strung across the corners, spiders lowering themselves on silk and climbing
  // back, egg sacs pulsing, hatchlings scuttling, and Arachna in the middle of her web.
  sden: () => `<i class="fx-web l"></i><i class="fx-web r"></i>`
    + ['Black Den Spider', 'Red Spotted Den Spider', 'Brown Den Spider', 'Black Den Spider', 'Brown Den Spider'].map((n, i) => `<i class="fx-dangle" style="left:${[4, 11, 17, 84, 91][i] + rand(-2, 2)}%;--y:${rand(18, 55).toFixed(0)}vh;--t:${rand(7, 12).toFixed(1)}s;--d:-${rand(0, 12).toFixed(1)}s">${art(n, 4)}</i>`).join('')
    + many(4, i => `<i class="fx-eggsac" style="left:${4 + i * 7}%;--d:-${(i * 0.7).toFixed(1)}s">${art('Spider Egg Sac', 5)}</i>`)
    + many(3, i => `<i class="fx-scuttle" style="--t:${rand(16, 26).toFixed(0)}s;--d:-${rand(0, 26).toFixed(0)}s;bottom:${2 + i * 3}vh">${art('Green Den Spider Hatchling', 4)}</i>`)
    + bossMarkup('sden'),
  // Snake Pit: one vent in the floor, glowing, with little snakes crawling out of it and off
  // either side of the page; Stheno in the corner with her swarm (calmer than the server's).
  spit: () => `<i class="fx-vent"><b></b>${art('Snake Grate', 10)}</i>`
    + many(7, i => `<i class="fx-hatch${i % 2 ? ' back' : ''}" style="--dir:${i % 2 ? -1 : 1};--dy:${rand(-30, 20).toFixed(0)}px;--t:14s;--d:-${(i * 2).toFixed(1)}s">${art(['Pit Snake', 'Pit Snake', 'Brown Python', 'Pit Snake', 'Yellow Python', 'Pit Snake', 'Fire Python'][i], 3)}</i>`)
    + bossMarkup('spit', `<i class="fx-swarm">${many(4, i => `<b style="--a:${i * 90}deg">${art('Stheno Swarm', 4)}</b>`)}</i>`),
  // Forbidden Jungle: the temple at night. Braziers burn either side,
  // Totem Spirits drift between the totems, flowers glow, and the drums beat in the dark.
  fjungle: () => `<i class="fx-drums"></i>`
    + `<i class="fx-brazier l">${art('Jungle Brazier', 6)}<b></b></i><i class="fx-brazier r">${art('Jungle Brazier', 6)}<b></b></i>`
    + `<i class="fx-totem l">${art('Jungle Totem', 6)}</i><i class="fx-totem r">${art('Jungle Totem', 6)}</i>`
    + many(5, i => `<i class="fx-spirit" style="left:${10 + i * 19}%;top:${rand(22, 60).toFixed(0)}%;--t:${rand(6, 10).toFixed(1)}s;--d:-${rand(0, 10).toFixed(1)}s">${art('Totem Spirit', 4)}</i>`)
    + many(9, i => `<i class="fx-bloom" style="left:${2 + i * 11.5}%;--d:-${rand(0, 4).toFixed(1)}s">${art(i % 2 ? 'Pink Flowers' : 'Jungle Flower Bright', 4)}</i>`)
    + many(14, () => `<i class="fx-fly fx-ember-fly" style="left:${pct(2, 98)};top:${pct(30, 95)};--t:${rand(5, 10).toFixed(1)}s;--d:-${rand(0, 10).toFixed(1)}s;--dx:${rand(-60, 60).toFixed(0)}px;--dy:${rand(-70, 10).toFixed(0)}px"></i>`)
    + bossMarkup('fjungle'),
  // Beachzone: the Masked Party God's beach on a summer afternoon. Waves wash in, palms sway, a
  // beach ball bounces along the sand, Beach Bums lounge, confetti falls on the party.
  beach: () => `<i class="fx-beach-sun"></i><i class="fx-surf"></i><i class="fx-surf b"></i>`
    + `${art('Palm Tree', 17, 'fx-beach-palm l')}${art('Palm Tree', 14, 'fx-beach-palm r')}`
    + `<i class="fx-sandprops">${art('Beach Umbrella', 6)}${art('Sand Castle', 7)}</i>`
    + `<i class="fx-ball"><b></b></i>`
    + many(2, i => `<i class="fx-bum" style="left:${18 + i * 50}%;--d:-${i * 2}s">${art('Beach Bum', 5)}</i>`)
    + many(18, () => `<i class="fx-confetti" style="left:${pct(1, 99)};--c:${['#ff4fa3', '#ffd23f', '#3fd3ff', '#7cff6b', '#ff8a3d'][Math.floor(Math.random() * 5)]};--r:${rand(-540, 540).toFixed(0)}deg;--dx:${rand(-80, 80).toFixed(0)}px;--t:${rand(7, 13).toFixed(1)}s;--d:-${rand(0, 13).toFixed(1)}s"></i>`)
    + bossMarkup('beach'),
  // ---- Consumables ----
  // Health and Magic Potions: plain everyday themes, a short glow after drinking.
  hp: () => `<i class="fx-halo fx-redhalo"></i>${many(10, () => `<i class="fx-mote fx-plus fx-redplus" style="left:${pct(2, 98)};--s:${rand(7, 12).toFixed(0)}px;--dx:${rand(-30, 30).toFixed(0)}px;--t:${rand(9, 16).toFixed(1)}s;--d:-${rand(0, 16).toFixed(1)}s"></i>`)}`,
  mp: () => `<i class="fx-halo fx-bluehalo"></i>${many(16, () => `<i class="fx-fly fx-blue" style="left:${pct(2, 98)};top:${pct(10, 98)};--t:${rand(5, 10).toFixed(1)}s;--d:-${rand(0, 10).toFixed(1)}s;--dx:${rand(-60, 60).toFixed(0)}px;--dy:${rand(-80, 20).toFixed(0)}px"></i>`)}`,
  // Pirate Rum: below decks on a pirate ship: the game's dark planking, a rope along the beams,
  // lanterns swinging, barrels and crates of stores.
  pirum: () => `<i class="fx-rope"></i><i class="fx-lantern l"><b></b></i><i class="fx-lantern r"><b></b></i>`
    + `<i class="fx-stores l"><i class="fx-stack">${art('Wine Barrel', 9)}${art('Wine Barrel', 9)}</i>${art('Wine Barrel', 9)}${art('Treasure Chest', 7)}</i>`
    + `<i class="fx-stores r">${art('Treasure Chest', 7)}<i class="fx-stack">${art('Wine Barrel', 9)}${art('Wine Barrel', 9)}</i></i>`,
  // Healing Ichor: veins of glowing ichor beating across the dark, beads of it rising and
  // swelling like a lava lamp. Heals 150 HP.
  ichor: () => `<i class="fx-veins"></i>${many(7, i => `<i class="fx-orb" style="left:${[3, 9, 15, 83, 88, 94, 50][i] + rand(-2, 2)}%;--s:${rand(26, 64).toFixed(0)}px;--t:${rand(16, 26).toFixed(1)}s;--d:-${rand(0, 26).toFixed(1)}s"></i>`)}`,
  // Holy Water: light through a high window. Shafts of gold light, dust motes turning in them,
  // a halo breathing behind the page title. It heals and washes away Hexed, visions and invisibility.
  holy: () => `<i class="fx-window"></i>${many(4, i => `<i class="fx-ray fx-holyray" style="left:${84 + i * 2.5 + rand(-1, 1)}%;--a:${rand(22, 40).toFixed(1)}deg;--t:${rand(8, 13).toFixed(1)}s;--d:-${rand(0, 13).toFixed(1)}s"></i>`)}`
    + many(18, () => `<i class="fx-fly fx-dust" style="left:${pct(10, 90)};top:${pct(10, 95)};--t:${rand(8, 14).toFixed(1)}s;--d:-${rand(0, 14).toFixed(1)}s;--dx:${rand(-40, 40).toFixed(0)}px;--dy:${rand(-40, 40).toFixed(0)}px"></i>`),
  // Coral Juice: like Snake Oil, a light page with a repeating coral motif; a few pearly bubbles.
  coral: () => many(8, () => `<i class="fx-bubble fx-pearl" style="left:${pct(2, 98)};--s:${rand(6, 14).toFixed(0)}px;--t:${rand(12, 20).toFixed(1)}s;--d:-${rand(0, 20).toFixed(1)}s"></i>`),
  // Pollen Powder: ground from the Forbidden Jungle's flowers. Golden clouds of it drift across,
  // the flowers it came from nod along the bottom. Using it restores 100 MP to all within 10 tiles.
  pollen: () => many(6, () => `<i class="fx-pollen" style="left:${pct(-10, 80)};top:${pct(5, 75)};--s:${rand(120, 260).toFixed(0)}px;--dx:${rand(80, 220).toFixed(0)}px;--dy:${rand(-40, 40).toFixed(0)}px;--t:${rand(14, 22).toFixed(1)}s;--d:-${rand(0, 22).toFixed(1)}s"></i>`)
    + many(24, () => `<i class="fx-fly fx-grain" style="left:${pct(2, 98)};top:${pct(5, 95)};--t:${rand(6, 12).toFixed(1)}s;--d:-${rand(0, 12).toFixed(1)}s;--dx:${rand(20, 90).toFixed(0)}px;--dy:${rand(-40, 30).toFixed(0)}px"></i>`)
    + many(10, i => `<i class="fx-bloom" style="left:${1 + i * 10}%;--d:-${rand(0, 4).toFixed(1)}s">${art(i % 2 ? 'Pink Flowers' : 'Jungle Flower Bright', 4)}</i>`),
  // Transformation Potion: the Mad Lab floor with its two vats, the green that Hexes and the
  // blue that cures, each throwing up its sparks. Drinking it Hexes you for 30 s.
  hexed: () => `<i class="fx-vat-glow blue"></i><i class="fx-vat-glow green"></i><i class="fx-vat blue"></i><i class="fx-vat green"></i>`
    + many(14, () => `<i class="fx-spark" style="--c:#00e640;right:${rand(2, 30).toFixed(1)}vw;bottom:${rand(18, 28).toFixed(0)}vh;--t:${rand(.9, 1.6).toFixed(2)}s;--d:-${rand(0, 1.6).toFixed(2)}s"></i>`)
    + many(10, () => `<i class="fx-spark" style="--c:#2a9bff;left:${rand(2, 20).toFixed(1)}vw;bottom:${rand(12, 20).toFixed(0)}vh;--t:${rand(.9, 1.6).toFixed(2)}s;--d:-${rand(0, 1.6).toFixed(2)}s"></i>`),
  jungle: () => `<i class="fx-leaves"></i><i class="fx-leaves b"></i>${many(16, () => `<i class="fx-fly" style="left:${pct(2, 98)};top:${pct(25, 98)};--t:${rand(5, 10).toFixed(1)}s;--d:-${rand(0, 10).toFixed(1)}s;--dx:${rand(-60, 60).toFixed(0)}px;--dy:${rand(-50, 20).toFixed(0)}px"></i>`)}` + many(6, () => `<i class="fx-leaf" style="left:${pct(2, 98)};--dx:${rand(-120, 120).toFixed(0)}px;--t:${rand(14, 22).toFixed(1)}s;--d:-${rand(0, 22).toFixed(1)}s"></i>`)
};
// ---- Dungeon bosses: click to fight ----
// Each key's boss stands in a corner of the page. Clicking hits it (its own hit sound from
// objects.xml and a damage number); at 0 HP it dies (its death sound) and drops a loot bag with
// one item from its real drop list (enemies.json). Hover the bag to see it, click to pick it up.
// It comes back half a minute later. HP is the game's, damage is scaled so a fight lasts ~15 hits.
const BOSSES = {
  pcave: {name: 'Dreadstump the Pirate King', hp: 800, hit: 'pirate_king_hit', death: 'pirate_king_death', scale: 7},
  sden: {name: 'Arachna the Spider Queen', hp: 2700, hit: 'spider_queen_hit', death: 'spider_queen_death', scale: 8},
  spit: {name: 'Stheno the Snake Queen', hp: 7500, hit: 'snake_queen_hit', death: 'snake_queen_death', scale: 7},
  fjungle: {name: 'Mixcoatl the Masked God', hp: 4200, hit: 'slimes_death', death: 'flying_brain_death', scale: 7},
  beach: {name: 'Masked Party God', hp: 30000, hit: 'default_hit', death: 'dark_elves_death', scale: 7}
};
function bossMarkup(key, extra = '') {
  const b = BOSSES[key];
  return `<i class="fx-boss b-${key}" data-boss="${key}" role="button" tabindex="-1" aria-label="${b.name}" data-tip-title="${b.name}" data-tip-text="${fmt(b.hp)} HP. Click to attack.">${extra}${art(b.name, b.scale, 'fx-boss-art')}<b class="fx-hp"><b style="width:100%"></b></b></i>`;
}
// Bags by the item's BagType, as they look in game: brown, soulbound purple, purple (most
// dungeon UTs, Mixcoatl's included), cyan, white (the rarest, like the Incantation).
const BAGS = ['Loot Bag', 'Soulbound Loot Bag', 'Loot Bag 2', 'Loot Bag 3', 'Loot Bag 5'];
let bossHp = {};
async function hitBoss(el, e) {
  const key = el.dataset.boss, b = BOSSES[key];
  if (!b || el.classList.contains('dead')) return;
  bossHp[key] ??= b.hp;
  const dmg = Math.max(1, Math.round((b.hp / 15) * rand(0.7, 1.3)));
  bossHp[key] = Math.max(0, bossHp[key] - dmg);
  playSound(`/sfx/${b.hit}.mp3`, 0.4);
  burst('fx-status fx-status-dmg', {x: e.clientX, y: e.clientY - 10}, '', `-${fmt(dmg)}`);
  el.querySelector('.fx-hp > b').style.width = `${(bossHp[key] / b.hp) * 100}%`;
  el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
  if (bossHp[key] > 0) return;
  // Dead: the death sound, then a bag with one of its drops.
  playSound(`/sfx/${b.death}.mp3`, 0.5);
  el.classList.add('dead');
  delete bossHp[key];
  const E = await loadEnemies();
  const boss = E.list.find(x => x.name === b.name);
  const drops = (boss?.drops ?? []).map(id => ITEMS.get(id)).filter(Boolean);
  const uts = drops.filter(i => i.untiered), rest = drops.filter(i => !i.untiered);
  const item = (uts.length && Math.random() < 0.25) || !rest.length ? uts[Math.floor(Math.random() * uts.length)] : rest[Math.floor(Math.random() * rest.length)];
  if (item) {
    const bag = document.createElement('i');
    bag.className = 'fx-bag';
    bag.dataset.tip = item.id;
    bag.setAttribute('role', 'button');
    bag.innerHTML = art(BAGS[item.bag] ?? BAGS[0], 5);
    el.after(bag);
    const r = el.getBoundingClientRect();
    bag.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height * 0.7}px`;
    setTimeout(() => playSound('/sfx/loot_appears.mp3', 0.4), 500);
  }
  setTimeout(() => { if (el.isConnected) { el.classList.remove('dead', 'hit'); el.querySelector('.fx-hp > b').style.width = '100%'; } }, 30000);
}
fxLayer.addEventListener('click', e => {
  const boss = e.target.closest('.fx-boss');
  if (boss) return hitBoss(boss, e);
  const bag = e.target.closest('.fx-bag');
  if (bag) {
    const it = ITEMS.get(Number(bag.dataset.tip));
    playSound('/sfx/inventory_move_item.mp3', 0.5);
    hideTip();
    const r = bag.getBoundingClientRect();
    burst('fx-status fx-status-loot', {x: r.left + r.width / 2, y: r.top - 10}, '', it?.name ?? 'Loot');
    bag.remove();
  }
});
// Hexed: the Transformation Potion turns you into a pet. Every character on the page (the class
// sprites) becomes one of the Hexable pets, each its own, until it wears off.
const petImages = new Map();
let hexTimer = null, petSheet = null;
async function petURL(name) {
  if (petImages.has(name)) return petImages.get(name);
  const a = THEME_ART?.sprites[name];
  if (!a) return null;
  petSheet ??= await new Promise(res => { const img = new Image(); img.onload = () => res(img); img.onerror = () => res(null); img.src = '/catalog/themes.png?v=2'; });
  if (!petSheet) return null;
  const c = document.createElement('canvas');
  c.width = a.w; c.height = a.h;
  c.getContext('2d').drawImage(petSheet, a.x, a.y, a.w, a.h, 0, 0, a.w, a.h);
  const url = c.toDataURL();
  petImages.set(name, url);
  return url;
}
async function hex(on) {
  clearInterval(hexTimer);
  hexTimer = null;
  if (!on) {
    document.querySelectorAll('img[data-hexed]').forEach(el => { el.src = el.dataset.hexed; el.removeAttribute('data-hexed'); el.classList.remove('hexed-pet'); });
    return;
  }
  if (!THEME_ART) await loadThemeArt();
  const pets = Object.entries(THEME_ART?.sprites ?? {}).filter(([, a]) => a.pet).map(([n]) => n);
  if (!pets.length) return;
  const swap = async () => {
    for (const el of document.querySelectorAll('img.cls:not([data-hexed])')) {
      const url = await petURL(pets[Math.floor(Math.random() * pets.length)]);
      if (!url || el.dataset.hexed) continue;
      el.dataset.hexed = el.getAttribute('src');
      el.src = url;
      el.classList.add('hexed-pet');
    }
  };
  await swap();
  hexTimer = setInterval(swap, 1000);
}
// The stat potions are the plain everyday themes: their effects only play for a few seconds
// after drinking one, then fade away and leave the clean theme.
const POTION_FX_MS = 4000;
let fxTimer = null;
function themeFx(key, intro = false) {
  clearTimeout(fxTimer);
  const brief = POTIONS.some(t => t[0] === key) || BREWS.some(b => b[0] === key && b[4].basic);
  fxLayer.className = intro ? 'intro' : '';
  fxLayer.innerHTML = brief && !intro ? '' : FX[key]?.() ?? '';
  if (brief && intro) {
    fxTimer = setTimeout(() => {
      fxLayer.classList.add('outro');
      fxTimer = setTimeout(() => { fxLayer.innerHTML = ''; fxLayer.className = ''; }, 1000);
    }, POTION_FX_MS);
  }
}
// One-shot effects as the server sends them (src/world/consumables.rs): a nova ring around the
// player (the item's range, or 1 tile for a condition), and the healed amount in green.
const TILE = 28;
function fxAt(el) {
  const r = el?.getBoundingClientRect();
  return r ? {x: r.left + r.width / 2, y: r.top + r.height / 2} : {x: innerWidth / 2, y: innerHeight / 2};
}
function burst(cls, {x, y}, style = '', text = '') {
  if (reducedMotion() && cls !== 'fx-status') return;
  const el = document.createElement('div');
  el.className = `fx-burst ${cls}`;
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `left:${x}px;top:${y}px;${style}`;
  el.textContent = text;
  document.body.append(el);
  setTimeout(() => el.remove(), 1600);
}
const effectTimers = new Map();
function condition(name, seconds) {
  if (reducedMotion() && !['invisible', 'hexed'].includes(name)) return;
  clearTimeout(effectTimers.get(name));
  document.documentElement.classList.add(name);
  effectTimers.set(name, setTimeout(() => { document.documentElement.classList.remove(name); if (name === 'hallucinating') hallucinate(false); if (name === 'hexed') hex(false); }, seconds * 1000));
  if (name === 'hallucinating') hallucinate(true);
  if (name === 'hexed') hex(true);
}
function sober() {
  for (const [name, t] of effectTimers) { clearTimeout(t); document.documentElement.classList.remove(name); }
  effectTimers.clear();
  hallucinate(false);
  hex(false);
}
function brewEffects(fx, at) {
  // A nova shows only for items that reach others (HealNova, MagicNova); Heal and Magic are self only.
  if (fx.range) burst(fx.heal ? 'fx-nova' : 'fx-nova fx-nova-magic', at, `--r:${fx.range * TILE}px`);
  if (fx.heal) burst('fx-status', {x: at.x, y: at.y - 24}, '', `+${fx.heal}`);
  if (fx.magic) setTimeout(() => burst('fx-status fx-status-mp', {x: at.x, y: at.y - (fx.heal ? 48 : 24)}, '', `+${fx.magic}`), fx.heal ? 200 : 0);
  if (fx.boost) burst('fx-heal', at);
  if (fx.cleanse) {
    // RemoveNegativeConditionsSelf: hallucinating, invisible and Hexed all end.
    const cured = ['invisible', 'hallucinating', 'hexed'].filter(n => document.documentElement.classList.contains(n));
    for (const n of cured) { clearTimeout(effectTimers.get(n)); effectTimers.delete(n); document.documentElement.classList.remove(n); }
    if (cured.includes('hallucinating')) hallucinate(false);
    if (cured.includes('hexed')) hex(false);
    burst('fx-cleanse', at);
    if (cured.length) setTimeout(() => burst('fx-status fx-status-cure', {x: at.x, y: at.y - 48}, '', 'Purified'), 250);
  }
  if (fx.hexed) {
    burst('fx-nova fx-nova-hex', at, `--r:${TILE}px`);
    setTimeout(() => burst('fx-status fx-status-hex', {x: at.x, y: at.y - 24}, '', 'Hexed'), 150);
    condition('hexed', fx.hexed);
  }
  for (const name of ['invisible', 'hallucinating']) {
    if (!fx[name]) continue;
    burst('fx-nova', at, `--r:${TILE}px`);
    condition(name, fx[name]);
  }
}
// Hallucinating: as in the client, things are drawn with the wrong textures. Every sprite on the
// page (items, classes and enemies) is swapped for a random one, again and again, until it ends.
let tripTimer = null;
async function hallucinate(on) {
  clearInterval(tripTimer);
  tripTimer = null;
  if (!on) {
    document.querySelectorAll('[data-sober]').forEach(el => {
      if (el.tagName === 'IMG') el.src = el.dataset.sober; else el.style.backgroundPosition = el.dataset.sober;
      el.removeAttribute('data-sober');
    });
    return;
  }
  const E = await loadEnemies();
  const items = [...ITEMS.values()].filter(i => i.sprite);
  const classes = [...CLASSES.values()];
  const bySize = new Map();
  for (const e of E.list) if (e.sprite) { const k = `${e.sprite.w}x${e.sprite.h}`; if (!bySize.has(k)) bySize.set(k, []); bySize.get(k).push(e); }
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const swap = () => {
    for (const el of document.querySelectorAll('main .sprite:not(.none), main img.cls, main .esprite:not(.none)')) {
      if (Math.random() < 0.5) continue;
      if (!el.dataset.sober) el.dataset.sober = el.tagName === 'IMG' ? el.getAttribute('src') : el.style.backgroundPosition;
      if (el.tagName === 'IMG') { el.src = `/catalog/classes/${pick(classes).slug}.png`; continue; }
      const scale = parseFloat(el.style.backgroundSize) / (el.classList.contains('esprite') ? E.sheetWidth : 320);
      if (el.classList.contains('esprite')) {
        const same = bySize.get(`${Math.round(parseFloat(el.style.width) / scale)}x${Math.round(parseFloat(el.style.height) / scale)}`);
        const e = same && pick(same);
        if (e) el.style.backgroundPosition = `-${e.sprite.x * scale}px -${e.sprite.y * scale}px`;
      } else {
        const it = pick(items);
        const o = el.classList.contains('classic') ? 0 : 3;
        el.style.backgroundPosition = `-${(it.sprite.x + o) * scale}px -${(it.sprite.y + o) * scale}px`;
      }
    }
  };
  swap();
  tripTimer = setInterval(swap, 1200);
}
const closeThemes = () => { themeMenu.hidden = true; themeButton.setAttribute('aria-expanded', 'false'); };
themeButton.addEventListener('click', e => {
  e.stopPropagation();
  if (!themeMenu.hidden) return closeThemes();
  drawThemeMenu();
  themeMenu.hidden = false;
  themeButton.setAttribute('aria-expanded', 'true');
});
// Everything is a single click (or Enter): items, the Nexus and the sound button. The menu stays
// open, so items can be used one after another.
themeMenu.addEventListener('click', e => {
  e.stopPropagation();
  if (e.target.closest('.cheat-switch')) return setHideCheaters(!document.documentElement.classList.contains('hide-cheaters'));
  if (e.target.closest('.inv-poop')) {
    poopEverywhere = !poopEverywhere;
    try { localStorage.setItem('poopStars', poopEverywhere ? '1' : '0'); } catch { /* storage unavailable */ }
    hideTip();
    drawPoopIcon();
    return route();
  }
  if (e.target.closest('.inv-nexus')) return nexus();
  if (e.target.closest('.inv-sound')) {
    muted = !muted;
    try { localStorage.setItem('muted', muted ? '1' : '0'); } catch { /* storage unavailable */ }
    hideTip();
    return drawSoundIcon();
  }
  const b = e.target.closest('.inv-slot');
  if (b) drink(b.dataset.themeKey);
});
themeMenu.addEventListener('keydown', e => {
  const b = e.target.closest('.inv-slot');
  if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); drink(b.dataset.themeKey); }
});
// A click that reaches only the page root is not a click outside the menu (it happens when a
// press and release land on different elements).
document.addEventListener('click', e => { if (!themeMenu.hidden && e.target !== document.documentElement && !e.target.closest('.settings')) closeThemes(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !themeMenu.hidden) { closeThemes(); themeButton.focus(); } });

// Press / anywhere (outside a text field) to jump to the search box.
document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  e.preventDefault();
  input.focus();
  input.select();
});

// ---------- footer status ----------
async function footer() {
  try {
    const s = await get('/api/status');
    const last = s.jobs.hiscores.lastOk;
    // The Guilds page shows up once the game shares guilds.
    document.querySelector('[data-nav="guilds"]').hidden = !s.features?.guilds;
    document.getElementById('footer-status').textContent = last ? `Data updated ${ago(last)}.` : 'Waiting for the first update.';
    // Players are read every 5 minutes; if that has stopped for 20, say so rather than show old
    // numbers as if they were live.
    const note = document.getElementById('stale-note');
    const stale = last && s.now - last > 20 * 60;
    note.hidden = !stale;
    if (stale) note.textContent = `${s.server && !s.server.ok ? 'The game server is not answering, so' : 'Updates are paused:'} the numbers here are from ${ago(last)}.`;
  } catch { /* server stopped */ }
}

await Promise.all([loadCatalog(), loadCrown(), loadCheaters(), loadGraves(), loadAuras(), loadWalk(), loadDyes(), loadThemeArt()]);
drawBrand();
themeFx(document.documentElement.dataset.theme ?? '');
route();
footer();
// Keeping up to date: every minute the footer's status and the crown, and every five minutes the
// cheater list (the server only changes it with the hiscores, every five minutes). A tab in the
// background asks for nothing; when it is shown again it catches up at once, so nothing looks stale.
const POLL = 60000, CHEATER_POLL = 5 * 60000;
let lastPoll = Date.now(), lastCheaters = Date.now();
function poll() {
  if (document.hidden) return;
  const t = Date.now();
  if (t - lastPoll < POLL - 1000) return;
  lastPoll = t;
  footer();
  loadCrown();
  if (t - lastCheaters >= CHEATER_POLL) { lastCheaters = t; loadCheaters(); }
}
setInterval(poll, POLL);
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

// Hide cheaters: the switch beside the settings cog (and in the cog's menu on narrow screens).
// On, the boards, feeds and counts come from the API without marked cheaters (see get()), and
// the page is drawn again; where they still appear (guild pages, their own profile, search)
// their names are crossed out. On by default; only a visitor's own choice is saved, and
// theme.js applies it before the first paint.
function setHideCheaters(on, chosen = true) {
  document.documentElement.classList.toggle('hide-cheaters', on);
  document.querySelectorAll('.cheat-switch').forEach(b => b.setAttribute('aria-checked', String(on)));
  if (!chosen) return;
  try { localStorage.setItem('hideCheaters2', on ? '1' : '0'); localStorage.removeItem('hideCheaters'); } catch { /* storage unavailable */ }
  loadCrown().then(() => route());
}
document.addEventListener('click', e => {
  const b = e.target.closest('.cheat-switch');
  if (!b) return;
  e.stopPropagation();
  setHideCheaters(!document.documentElement.classList.contains('hide-cheaters'));
});
setHideCheaters(hidingCheaters(), false);
