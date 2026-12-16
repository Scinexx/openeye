// A fake OpenRotMG game server that returns the same formats as the real one
// (taken from Open-RotMG-Server src/server.rs, src/store/hiscores.rs, src/store/legends.rs).
// Used for tests and for previewing OpenEye with sample data:
//   node test/mock-game-server.js 18900
//   OPENEYE_API=http://127.0.0.1:18900 npm start
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(readFileSync(join(root, 'public/catalog/items.json'), 'utf8'));
const classes = JSON.parse(readFileSync(join(root, 'public/catalog/classes.json'), 'utf8'));

// Deterministic pseudo-random numbers so the sample world is stable.
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = a => a[Math.floor(rand() * a.length)];

const NAMES = ['Bracken', 'Marlow', 'Tyde', 'Oryxbane', 'Tishy', 'Mulch', 'Petrichor', 'Vexil', 'Zakk', 'Brindle',
  'Quillon', 'Sorrel', 'Hexen', 'Lumen', 'Fennick', 'Grue', 'Ashlar', 'Kestrel', 'Nim', 'Ombra', 'Pyx', 'Rook', 'Sable', 'Tamsin', 'Wren'];
const KILLERS = ['Pirate', 'Snake', 'Lich', 'Ent Ancient', 'Red Demon', 'Cyclops God', 'Medusa', 'Oryx the Mad God', 'Ghost King', 'Sprite God', 'Beholder', 'Septavius the Ghost God'];
const collectible = catalog.filter(i => i.sprite && !i.soulbound).map(i => i.id);
const bySlot = slot => catalog.filter(i => i.slot === slot && i.sprite);

const start = Math.floor(Date.now() / 1000) - 21 * 86400;
const players = NAMES.map((name, i) => ({
  account: [5, 8, 45][i] ?? 50 + i * 3,
  name,
  discord_id: rand() < 0.5 ? String(100000000000000000n + BigInt(Math.floor(rand() * 1e15))) : null,
  base_fame: 0, total_fame: 0, collection: 0, quests: 0, stars: 0,
  items: new Map()
}));
for (const p of players) {
  const n = Math.floor(rand() * 70);
  for (let k = 0; k < n; k++) p.items.set(pick(collectible), start + Math.floor(rand() * 20 * 86400));
  p.base_fame = Math.floor(rand() * 900);
  p.quests = Math.floor(rand() * 40);
  p.stars = Math.floor(rand() * 66);
}

// Bots, like on the real server: they play and die, but never appear on the hiscores.
const BOT_NAMES = ['Amitbist', 'BaBlouGaa', 'Cake', 'DrZoidy', 'Greenape', 'HECTA', 'LucidOne', 'Nutzz', 'PlanBam', 'Wildnub'];
const bots = BOT_NAMES.map((name, i) => ({account: 9000 + i, name}));

let charSeq = 1000;
const deaths = [];
function addDeath(when) {
  const p = rand() < 0.35 ? pick(bots) : pick(players);
  const cls = pick(classes);
  const equipment = cls.slotTypes.map(slot => (rand() < 0.92 ? pick(bySlot(slot))?.id ?? -1 : -1));
  while (equipment.length < 12) equipment.push(rand() < 0.3 ? pick([2594, 2591, 2592, 2593, 2636, 2613]) : -1);
  const base = Math.floor(rand() * rand() * 2500) + 5;
  const bonus = Math.floor(base * rand() * 0.6);
  const d = {
    account: p.account, charId: charSeq++, name: p.name, class: cls.id, level: Math.min(20, 5 + Math.floor(rand() * 18)),
    tex1: 0, tex2: 0, equipment, base, total: base + bonus, diedAt: when, killedBy: pick(KILLERS),
    bonuses: bonus ? [{id: 'Ancestor', desc: 'First death of a character with this class', amount: Math.floor(bonus / 2)},
      {id: 'Tunnel Rat', desc: 'Completed every dungeon type', amount: bonus - Math.floor(bonus / 2)}] : []
  };
  d.stats = {
    shots: Math.floor(rand() * 40000), hits: 0, tiles: Math.floor(rand() * 9000), kills: Math.floor(rand() * 3000),
    gods: Math.floor(rand() * 400), oryx: rand() < 0.2 ? 1 : 0, quests: Math.floor(rand() * 60), assists: Math.floor(rand() * 30),
    caves: Math.floor(rand() * 5), lairs: Math.floor(rand() * 4), abysses: Math.floor(rand() * 3), pits: Math.floor(rand() * 4),
    dens: Math.floor(rand() * 5), sprites: Math.floor(rand() * 3), tombs: Math.floor(rand() * 2)
  };
  d.stats.hits = Math.floor(d.stats.shots * (0.4 + rand() * 0.4));
  // Base stats at death, which /api/graveyard can include as "stats".
  d.baseStats = ['hp', 'mp', 'att', 'def', 'spd', 'dex', 'vit', 'wis'].map(k => (rand() < 0.35 ? cls.max[k] : cls.base[k] + Math.floor(rand() * (cls.max[k] - cls.base[k]))));
  if (p.items) p.total_fame += d.total;
  deaths.push(d);
}
for (let i = 0; i < 60; i++) addDeath(start + Math.floor(rand() * 21 * 86400));

// Living characters, published by servers with OpenRotMG PR #624 (stats: base hp..wis).
const living = [];
for (const p of players) {
  const n = 1 + Math.floor(rand() * 3);
  for (let k = 0; k < n; k++) {
    const cls = pick(classes);
    const keys = ['hp', 'mp', 'att', 'def', 'spd', 'dex', 'vit', 'wis'];
    living.push({account: p.account, id: charSeq++, class: cls.id, level: 1 + Math.floor(rand() * 20), exp: Math.floor(rand() * 90000),
      fame: Math.floor(rand() * 1500), stats: keys.map(k => (rand() < 0.4 ? cls.max[k] : cls.base[k] + Math.floor(rand() * (cls.max[k] - cls.base[k])))),
      equipment: cls.slotTypes.map(slot => (rand() < 0.9 ? pick(bySlot(slot))?.id ?? -1 : -1)), tex1: 0, tex2: 0,
      created_at: start + Math.floor(rand() * 20 * 86400)});
  }
}

function tick() {
  // The world moves a little between polls.
  const p = pick(players);
  p.base_fame += Math.floor(rand() * 40);
  if (rand() < 0.6) p.items.set(pick(collectible), Math.floor(Date.now() / 1000));
  if (rand() < 0.3) addDeath(Math.floor(Date.now() / 1000));
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const guestBudget = new Map();
function admit(ip) {
  const nowMs = Date.now();
  const e = guestBudget.get(ip);
  if (!e || nowMs - e.start >= 60000) { guestBudget.set(ip, {start: nowMs, count: 1}); return true; }
  e.count++;
  return e.count <= 20;
}
// Guilds, as servers with guilds in /api/hiscores share them: each member's death pays its
// total fame to the guild (earned) and to the member's contribution; halls bought from fame.
const GUILDS = [{id: 1, name: 'Mad Gods', baseline: 120000}, {id: 2, name: 'Realm Rats', baseline: 15000}, {id: 3, name: 'Pure Dex', baseline: 500}];
const guildOf = p => { const i = players.indexOf(p); return i % 4 === 3 ? null : GUILDS[i % 4]; };
const HALL_SPENT = [0, 10000, 110000, 360000];
function guildData() {
  const paid = new Map();
  for (const d of deaths) paid.set(d.account, (paid.get(d.account) ?? 0) + d.total);
  const seen = new Map();
  const roster = players.map(p => {
    const g = guildOf(p);
    if (!g) return null;
    const n = seen.get(g.id) ?? 0;
    seen.set(g.id, n + 1);
    return {account: p.account, id: g.id, name: g.name, rank: n === 0 ? 40 : n === 1 ? 30 : n === 2 ? 20 : 10, fame: paid.get(p.account) ?? 0};
  });
  const guilds = GUILDS.map(g => {
    const members = roster.filter(m => m && m.id === g.id);
    const earned = g.baseline + members.reduce((t, m) => t + m.fame, 0);
    const level = earned >= 360000 ? 4 : earned >= 110000 ? 3 : earned >= 10000 ? 2 : 1;
    return {id: g.id, name: g.name, level, fame: earned - HALL_SPENT[level - 1], earned, members: members.length};
  });
  return {roster, guilds};
}
const form = req => new Promise(res => { let b = ''; req.on('data', c => (b += c)); req.on('end', () => res(new URLSearchParams(b))); });

/**
 * ticking: the world changes between polls.
 * pr624: serve living characters in /api/hiscores and /api/graveyard, as servers with
 *   OpenRotMG PR #624 do. Without it both are missing, as on servers before that PR.
 *   leakBots also lists a bot's character and death, to check OpenEye drops them itself.
 */
export function createMock({ticking = true, pr624 = false, leakBots = false, deathStats = false, guilds = false, cheaters = false} = {}) {
  // Changeable while running (tests switch stats at death on, as a server upgrade would).
  // cheaters: account ids the server has marked (its reviewed_accounts), or false for an older server.
  const options = {deathStats, guilds, cheaters};
  const stats = {requests: {}};
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    stats.requests[url.pathname] = (stats.requests[url.pathname] ?? 0) + 1;
    const sendJson = (v, s = 200) => { res.writeHead(s, {'content-type': 'application/json'}); res.end(JSON.stringify(v)); };
    const sendXml = (v, s = 200) => { res.writeHead(s, {'content-type': 'application/xml'}); res.end(v); };
    if (url.pathname === '/health') {
      return sendJson({status: 'development', uptime_seconds: 3600, worlds: 11, players: Math.floor(rand() * 9), bots: 20, revision: 'mock'});
    }
    if (url.pathname === '/api/bots') {
      return sendJson({bots: bots.slice(0, 8).map(b => ({name: b.name, age_ms: 12, viewers: 0, frame: null})), llm: {}, grounds: {}});
    }
    if (url.pathname === '/api/hiscores') {
      if (ticking) tick();
      for (const p of players) p.collection = p.items.size;
      const g = options.guilds ? guildData() : null;
      return sendJson({updated_at: Math.floor(Date.now() / 1000), collectible_items: collectible,
        players: players.map(({items, ...p}, i) => (g?.roster[i] ? {...p, guild: {id: g.roster[i].id, name: g.roster[i].name, rank: g.roster[i].rank, fame: g.roster[i].fame}} : p)),
        ...(g ? {guilds: g.guilds} : {}),
        ...(options.cheaters ? {reviewed_accounts: options.cheaters.map(account => ({account, reviewed_on: '2026-12-10'}))} : {}),
        ...(pr624 ? {characters: [...living, ...(leakBots ? [{...living[0], account: bots[0].account, id: 99999}] : [])]} : {})});
    }
    if (url.pathname === '/api/graveyard' && pr624) {
      const since = Number(url.searchParams.get('since') ?? 0);
      if (!Number.isSafeInteger(since)) return sendJson({error: 'since must be a unix time'}, 400);
      const botAccounts = new Set(bots.map(b => b.account));
      const rows = deaths.filter(d => d.diedAt >= since && (leakBots || !botAccounts.has(d.account)))
        .sort((a, b) => a.diedAt - b.diedAt || a.charId - b.charId).slice(0, 500);
      return sendJson({deaths: rows.map(d => ({account: d.account, id: d.charId, name: d.name, class: d.class, level: d.level,
        base_fame: d.base, total_fame: d.total, died_at: d.diedAt, killed_by: d.killedBy, equipment: d.equipment.slice(0, 4), tex1: 0, tex2: 0,
        ...(options.deathStats && d.baseStats ? {stats: d.baseStats} : {})}))});
    }
    const col = url.pathname.match(/^\/api\/collection\/(\d+)$/);
    if (col) {
      const p = players.find(x => x.account === Number(col[1]));
      if (!p) return sendJson({error: 'player has no competitive profile'}, 400);
      return sendJson({account: p.account, name: p.name, items: [...p.items].sort((a, b) => a[0] - b[0]).map(([item, found_at]) => ({item, found_at}))});
    }
    if (url.pathname === '/legacy-api/fame/list' && req.method === 'POST') {
      if (!admit(req.socket.remoteAddress)) return sendXml('<Error>Too many guest entry requests; retry in one minute.</Error>', 429);
      const f = await form(req);
      const span = f.get('timespan');
      const window = {week: 7 * 86400, month: 30 * 86400, all: Infinity}[span];
      if (!window) return sendXml('<Error>timespan must be week, month or all</Error>', 400);
      const cutoff = Date.now() / 1000 - window;
      const top = deaths.filter(d => d.diedAt > cutoff).sort((a, b) => b.total - a.total || a.diedAt - b.diedAt).slice(0, 20);
      return sendXml(`<FameList timespan="${span}">` + top.map(d =>
        `<FameListElem accountId="${d.account}" charId="${d.charId}"><Name>${esc(d.name)}</Name><ObjectType>${d.class}</ObjectType><Tex1>0</Tex1><Tex2>0</Tex2><Equipment>${d.equipment.join(',')}</Equipment><TotalFame>${d.total}</TotalFame></FameListElem>`).join('') + '</FameList>');
    }
    if (url.pathname === '/legacy-api/char/fame' && req.method === 'POST') {
      const f = await form(req);
      const d = deaths.find(x => x.account === Number(f.get('accountId')) && x.charId === Number(f.get('charId')));
      if (!d) return sendXml('<Error>Query returned no rows</Error>', 400);
      const s = d.stats;
      return sendXml(`<Fame><Char id="${d.charId}"><Account><Name>${esc(d.name)}</Name></Account><ObjectType>${d.class}</ObjectType><Level>${d.level}</Level><Tex1>0</Tex1><Tex2>0</Tex2></Char><CreatedOn>${d.diedAt}</CreatedOn><KilledBy>${esc(d.killedBy)}</KilledBy><TotalFame>${d.total}</TotalFame><Shots>${s.shots}</Shots><ShotsThatDamage>${s.hits}</ShotsThatDamage><TilesUncovered>${s.tiles}</TilesUncovered><MonsterKills>${s.kills}</MonsterKills><GodKills>${s.gods}</GodKills><OryxKills>${s.oryx}</OryxKills><QuestsCompleted>${s.quests}</QuestsCompleted><PirateCavesCompleted>${s.caves}</PirateCavesCompleted><UndeadLairsCompleted>${s.lairs}</UndeadLairsCompleted><AbyssOfDemonsCompleted>${s.abysses}</AbyssOfDemonsCompleted><SnakePitsCompleted>${s.pits}</SnakePitsCompleted><SpiderDensCompleted>${s.dens}</SpiderDensCompleted><SpriteWorldsCompleted>${s.sprites}</SpriteWorldsCompleted><TombsCompleted>${s.tombs}</TombsCompleted><LevelUpAssists>${s.assists}</LevelUpAssists><BaseFame>${d.base}</BaseFame>${d.bonuses.map(b => `<Bonus id="${b.id}" desc="${b.desc}">${b.amount}</Bonus>`).join('')}</Fame>`);
    }
    sendJson({error: 'not found'}, 404);
  }).on('listening', function () { this.stats = stats; this.players = players; this.living = living; this.deaths = deaths; this.bots = bots; this.options = options; });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 18900);
  createMock({pr624: process.argv.includes('--pr624'), deathStats: process.argv.includes('--death-stats'), guilds: process.argv.includes('--guilds'),
    cheaters: process.argv.includes('--cheaters') ? [players[1].account, players[4].account] : false}).listen(port, '127.0.0.1', () => console.log(`Mock OpenRotMG API on http://127.0.0.1:${port}`));
}
