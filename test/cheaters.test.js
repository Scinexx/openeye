// Marked cheaters: the hiscores' reviewed_accounts, kept in step with the server and served
// (every name each account has used) at /api/cheaters for the red C badge.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup, rows} from './helpers.js';
import {routeApi} from '../src/core/site.js';

const names = async t => (await routeApi(t.api, new URL('http://x/api/cheaters'))).cheaters;

test('marked accounts are stored and served by every name they have used', async () => {
  const t = await setup({ticking: false});
  try {
    const [a, b] = [t.mock.players[1], t.mock.players[4]];
    t.mock.options.cheaters = [a.account, b.account];
    await t.collector().syncHiscores();
    assert.deepEqual((await rows(t.db, 'SELECT account, reviewed_on FROM cheaters ORDER BY account')),
      [a, b].map(p => ({account: p.account, reviewed_on: '2026-12-10'})).sort((x, y) => x.account - y.account));
    assert.deepEqual((await names(t)).map(c => c.name).sort(), [a.name, b.name].sort());
    assert.ok((await names(t)).every(c => c.since === '2026-12-10'));

    // A renamed cheater keeps the badge on the old name too (their old deaths carry it).
    const old = a.name;
    a.name = `${old}x`;
    await t.collector().syncHiscores();
    assert.deepEqual((await names(t)).map(c => c.name).filter(n => n.startsWith(old)).sort(), [old, `${old}x`]);

    // A lifted mark disappears on the next poll.
    t.mock.options.cheaters = [b.account];
    await t.collector().syncHiscores();
    assert.deepEqual((await names(t)).map(c => c.name), [b.name]);
    t.mock.options.cheaters = [];
    await t.collector().syncHiscores();
    assert.deepEqual(await names(t), []);
  } finally { t.close(); }
});

test('a server without reviewed_accounts leaves the list alone', async () => {
  const t = await setup({ticking: false, cheaters: false});
  try {
    await t.db.prepare("INSERT INTO cheaters(account, reviewed_on) VALUES(1, '2026-12-01')").run();
    await t.collector().syncHiscores();
    assert.equal((await rows(t.db, 'SELECT * FROM cheaters')).length, 1);
  } finally { t.close(); }
});

test('malformed entries are dropped, not stored', async () => {
  const t = await setup({ticking: false});
  try {
    const good = t.mock.players[2].account;
    t.mock.options.cheaters = [good, 'nope', null];
    await t.collector().syncHiscores();
    assert.deepEqual((await rows(t.db, 'SELECT account FROM cheaters')).map(r => r.account), [good]);
  } finally { t.close(); }
});

test('clean mode leaves cheaters out of every board and feed, and the rest move up', async () => {
  const t = await setup({ticking: false, pr624: true, guilds: true});
  try {
    const c = t.collector();
    await c.tick(true);
    await c.syncDeathDetails();
    const api = path => routeApi(t.api, new URL(`http://x${path}`));
    // Mark the top stars player, the top living fame player and someone with deaths and loot.
    const all = (await api('/api/rankings/stars')).players;
    const marked = new Set([all[0].account, (await api('/api/rankings/base_fame')).players[0].account]);
    const died = (await rows(t.db, 'SELECT d.account FROM deaths d JOIN players p USING(account) LIMIT 1'))[0]?.account;
    if (died) marked.add(died);
    t.mock.options.cheaters = [...marked];
    await t.collector().syncHiscores(); // a fresh run: the tick above spent this one's request budget

    const clean = (await api('/api/rankings/stars?clean=1')).players;
    assert.equal(clean.length, all.length - marked.size);
    assert.ok(clean.every(p => !marked.has(p.account)));
    assert.equal(clean[0].rank, 1, 'ranks are worked out again');
    assert.equal(clean[0].account, all.find(p => !marked.has(p.account)).account);

    const home = await api('/api/summary?clean=1');
    for (const b of Object.keys(home.top)) assert.ok(home.top[b].every(p => !marked.has(p.account)), b);
    assert.ok(home.recentDeaths.every(d => !marked.has(d.account)));
    assert.ok(home.recentFinds.every(f => !marked.has(f.account)));
    assert.ok(home.living.every(ch => !marked.has(ch.account)));
    assert.equal(home.counts.players, (await api('/api/summary')).counts.players - marked.size);
    const names = new Set((await rows(t.db, 'SELECT name FROM players WHERE account IN (SELECT account FROM cheaters)')).map(r => r.name));
    assert.ok((await api('/api/fame-earned?days=30&clean=1')).players.every(p => !names.has(p.name)));
    assert.ok(!names.has((await api('/api/crown?clean=1')).name));
    assert.ok((await api('/api/graveyard?clean=1')).rows.every(d => !marked.has(d.account)));
    assert.ok((await api('/api/loot?clean=1')).rows.every(r => !marked.has(r.account)));
    assert.ok((await api('/api/legends/all?clean=1')).rows.every(d => !marked.has(d.account)));
    assert.ok((await api('/api/characters?clean=1')).characters.every(ch => !marked.has(ch.account)));

    // Without clean nothing changes.
    assert.equal((await api('/api/rankings/stars')).players.length, all.length);
    // Guild pages keep their members (the site crosses cheaters out there).
    const g = (await api('/api/guilds')).guilds[0];
    if (g) assert.deepEqual((await api(`/api/guild/${encodeURIComponent(g.name)}?clean=1`)).members, (await api(`/api/guild/${encodeURIComponent(g.name)}`)).members);
  } finally { t.close(); }
});
