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
