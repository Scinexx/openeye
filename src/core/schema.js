// Database schema, shared by Cloudflare D1 and local SQLite. Every statement is
// idempotent, so it is safe to run on every start.
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS players (
    account INTEGER PRIMARY KEY, name TEXT NOT NULL, discord_id TEXT,
    base_fame INTEGER NOT NULL DEFAULT 0, total_fame INTEGER NOT NULL DEFAULT 0,
    stars INTEGER NOT NULL DEFAULT 0, quests INTEGER NOT NULL DEFAULT 0, collection INTEGER NOT NULL DEFAULT 0,
    first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, listed INTEGER NOT NULL DEFAULT 1)`,
  `CREATE INDEX IF NOT EXISTS players_name ON players(name COLLATE NOCASE)`,
  // One row each time any ranked number changes, used for history graphs.
  `CREATE TABLE IF NOT EXISTS player_history (
    account INTEGER NOT NULL, at INTEGER NOT NULL, base_fame INTEGER NOT NULL, total_fame INTEGER NOT NULL,
    stars INTEGER NOT NULL, quests INTEGER NOT NULL, collection INTEGER NOT NULL, PRIMARY KEY (account, at))`,
  `CREATE TABLE IF NOT EXISTS name_history (
    account INTEGER NOT NULL, name TEXT NOT NULL, first_seen INTEGER NOT NULL, PRIMARY KEY (account, name))`,
  `CREATE TABLE IF NOT EXISTS collection_items (
    account INTEGER NOT NULL, item INTEGER NOT NULL, found_at INTEGER NOT NULL, PRIMARY KEY (account, item))`,
  `CREATE INDEX IF NOT EXISTS collection_by_item ON collection_items(item, found_at)`,
  `CREATE INDEX IF NOT EXISTS collection_by_time ON collection_items(found_at)`,
  `CREATE TABLE IF NOT EXISTS collection_sync (
    account INTEGER PRIMARY KEY, synced_count INTEGER NOT NULL, synced_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS collectible_items (item INTEGER PRIMARY KEY)`,
  // Dead characters, discovered through the Legends lists, with full death details.
  `CREATE TABLE IF NOT EXISTS deaths (
    account INTEGER NOT NULL, char_id INTEGER NOT NULL, name TEXT NOT NULL, class INTEGER NOT NULL,
    tex1 INTEGER NOT NULL DEFAULT 0, tex2 INTEGER NOT NULL DEFAULT 0, equipment TEXT NOT NULL,
    total_fame INTEGER NOT NULL, base_fame INTEGER, level INTEGER, died_at INTEGER, killed_by TEXT,
    stats TEXT, bonuses TEXT, discovered_at INTEGER NOT NULL, detail_status TEXT NOT NULL DEFAULT 'pending',
    detail_error TEXT, detail_tries INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (account, char_id))`,
  `CREATE INDEX IF NOT EXISTS deaths_by_time ON deaths(died_at)`,
  `CREATE INDEX IF NOT EXISTS deaths_by_fame ON deaths(total_fame)`,
  `CREATE INDEX IF NOT EXISTS deaths_pending ON deaths(detail_status, discovered_at)`,
  `CREATE TABLE IF NOT EXISTS legends (
    timespan TEXT NOT NULL, rank INTEGER NOT NULL, account INTEGER NOT NULL, char_id INTEGER NOT NULL,
    total_fame INTEGER NOT NULL, PRIMARY KEY (timespan, rank))`,
  `CREATE TABLE IF NOT EXISTS server_status (
    at INTEGER PRIMARY KEY, ok INTEGER NOT NULL, players INTEGER, bots INTEGER, worlds INTEGER, uptime INTEGER, revision TEXT)`,
  // Names of the server's bots from the public /api/bots list. Bots never appear on
  // the hiscores, so any account missing from players is also treated as a bot.
  `CREATE TABLE IF NOT EXISTS bots (name TEXT PRIMARY KEY COLLATE NOCASE, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`,
  // Fame earned: every rise in a player's living fame, as seen between hiscores polls.
  // The living fame a player already had when tracking began is one entry dated a day
  // before. players.fame_earned is the running total of these rows.
  `CREATE TABLE IF NOT EXISTS fame_gains (
    account INTEGER NOT NULL, at INTEGER NOT NULL, amount INTEGER NOT NULL, PRIMARY KEY (account, at))`,
  // Living characters of ranked players, replaced on every hiscores poll once the server
  // publishes them (OpenRotMG PR #624). stats: base [hp, mp, att, def, spd, dex, vit, wis].
  `CREATE TABLE IF NOT EXISTS characters (
    char_id INTEGER PRIMARY KEY, account INTEGER NOT NULL, class INTEGER NOT NULL, level INTEGER NOT NULL,
    exp INTEGER NOT NULL DEFAULT 0, fame INTEGER NOT NULL DEFAULT 0, stats TEXT NOT NULL, equipment TEXT NOT NULL,
    tex1 INTEGER NOT NULL DEFAULT 0, tex2 INTEGER NOT NULL DEFAULT 0, created_at INTEGER, seen_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS characters_by_account ON characters(account)`,
  // Last seen base stats of every character, kept after it dies so its grave (x/8 maxed)
  // is known even though the death records do not include stats.
  `CREATE TABLE IF NOT EXISTS char_stats (
    char_id INTEGER PRIMARY KEY, account INTEGER NOT NULL, class INTEGER NOT NULL, level INTEGER NOT NULL,
    stats TEXT NOT NULL, seen_at INTEGER NOT NULL)`,
  // Guilds, once the hiscores share them. As in the game, a member's death pays its total
  // fame (with bonuses) to the guild: fame is what the guild can spend on its hall, earned
  // everything it has ever been paid. level is the Guild Hall (1 to 4).
  `CREATE TABLE IF NOT EXISTS guilds (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 1, fame INTEGER NOT NULL DEFAULT 0,
    earned INTEGER NOT NULL DEFAULT 0, members INTEGER NOT NULL DEFAULT 0, first_seen INTEGER NOT NULL,
    last_seen INTEGER NOT NULL, listed INTEGER NOT NULL DEFAULT 1)`,
  `CREATE INDEX IF NOT EXISTS guilds_name ON guilds(name COLLATE NOCASE)`,
  // One row each time a guild's numbers change, for its fame graph.
  `CREATE TABLE IF NOT EXISTS guild_history (
    guild INTEGER NOT NULL, at INTEGER NOT NULL, level INTEGER NOT NULL, fame INTEGER NOT NULL,
    earned INTEGER NOT NULL, members INTEGER NOT NULL, PRIMARY KEY (guild, at))`,
  // What happened in a guild: joined, left, rank (detail = new rank), upgrade (detail = hall level).
  `CREATE TABLE IF NOT EXISTS guild_events (
    guild INTEGER NOT NULL, at INTEGER NOT NULL, account INTEGER NOT NULL, kind TEXT NOT NULL, detail INTEGER,
    PRIMARY KEY (guild, at, account, kind))`,
  // Accounts the game server has marked as cheaters (the hiscores' reviewed_accounts), with the
  // date of the mark. Replaced on every poll, so a lifted mark disappears.
  `CREATE TABLE IF NOT EXISTS cheaters (account INTEGER PRIMARY KEY, reviewed_on TEXT NOT NULL)`
];
// Columns added after the first release. SQLite has no ADD COLUMN IF NOT EXISTS, so
// "duplicate column" errors are expected and ignored.
const COLUMNS = [
  'ALTER TABLE players ADD COLUMN fame_earned INTEGER NOT NULL DEFAULT 0',
  // Base stats at death [hp, mp, att, def, spd, dex, vit, wis], when the graveyard sends them.
  'ALTER TABLE deaths ADD COLUMN base_stats TEXT',
  // 1 once the player's history before tracking has been filled in (src/core/backfill.js).
  'ALTER TABLE players ADD COLUMN backfilled INTEGER NOT NULL DEFAULT 0',
  // The player's guild, their rank in it (0 Initiate ... 40 Founder) and the fame they have paid it.
  'ALTER TABLE players ADD COLUMN guild_id INTEGER',
  'ALTER TABLE players ADD COLUMN guild_rank INTEGER',
  'ALTER TABLE players ADD COLUMN guild_fame INTEGER NOT NULL DEFAULT 0',
  // The guild the character's death paid its fame to (deaths after guild tracking began).
  'ALTER TABLE deaths ADD COLUMN guild_id INTEGER'
];

/** Create every table and index if missing. `db` is a D1 database or the local adapter. */
export async function ensureSchema(db) {
  await db.batch(SCHEMA.map(sql => db.prepare(sql)));
  for (const sql of COLUMNS) {
    try { await db.prepare(sql).run(); } catch (e) { if (!/duplicate column/i.test(String(e?.message ?? e))) throw e; }
  }
}

export const now = () => Math.floor(Date.now() / 1000);

export async function getMeta(db, key) {
  const row = await db.prepare('SELECT value FROM meta WHERE key = ?').bind(key).first();
  return row ? row.value : null;
}
export function setMetaStmt(db, key, value) {
  return db.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, String(value));
}
export async function setMeta(db, key, value) {
  await setMetaStmt(db, key, value).run();
}
