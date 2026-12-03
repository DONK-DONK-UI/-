import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// Node >=22.13 includes SQLite; no native npm addon is needed.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
export const databaseFile = process.env.SUNSHINE_DB_FILE?.trim()
    || fileURLToPath(new URL('../data/sunshine.sqlite', import.meta.url));
fs.mkdirSync(path.dirname(databaseFile), { recursive: true, mode: 0o700 });
fs.chmodSync(path.dirname(databaseFile), 0o700);
export const database = new DatabaseSync(databaseFile);
fs.chmodSync(databaseFile, 0o600);
database.exec(`PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;
  CREATE TABLE IF NOT EXISTS records (namespace TEXT NOT NULL, id TEXT NOT NULL,
    value TEXT NOT NULL CHECK(json_valid(value)), PRIMARY KEY(namespace,id));
  CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS payment_receipts (provider TEXT NOT NULL, trade_id TEXT NOT NULL,
    order_id TEXT NOT NULL UNIQUE, merchant_no TEXT NOT NULL, amount_cents INTEGER NOT NULL,
    PRIMARY KEY(provider,trade_id));
  CREATE TABLE IF NOT EXISTS rate_buckets (key TEXT PRIMARY KEY, start INTEGER NOT NULL, count INTEGER NOT NULL);
  CREATE UNIQUE INDEX IF NOT EXISTS users_email ON records(lower(json_extract(value,'$.email'))) WHERE namespace='users';
  CREATE UNIQUE INDEX IF NOT EXISTS users_name ON records(json_extract(value,'$.usernameKey')) WHERE namespace='users';
  CREATE UNIQUE INDEX IF NOT EXISTS users_uid ON records(json_extract(value,'$.uid')) WHERE namespace='users';
  CREATE UNIQUE INDEX IF NOT EXISTS asset_name ON records(json_extract(value,'$.nameKey')) WHERE namespace='assets';
  CREATE UNIQUE INDEX IF NOT EXISTS order_number ON records(json_extract(value,'$.orderNumber')) WHERE namespace='orders';
  CREATE UNIQUE INDEX IF NOT EXISTS order_request ON records(json_extract(value,'$.userId'),json_extract(value,'$.idempotencyKey'))
    WHERE namespace='orders' AND json_extract(value,'$.idempotencyKey') IS NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS job_request ON records(json_extract(value,'$.userId'),json_extract(value,'$.idempotencyKey'))
    WHERE namespace='jobs' AND json_extract(value,'$.idempotencyKey') IS NOT NULL;`);
// Older databases only stored the bucket start time. Each bucket needs its
// own expiry so a 15-minute request cannot erase hourly email limits.
database.exec('BEGIN IMMEDIATE');
try {
    if (!database.prepare('PRAGMA table_info(rate_buckets)').all().some((column) => column.name === 'expires_at')) {
        database.exec('ALTER TABLE rate_buckets ADD COLUMN expires_at INTEGER');
    }
    database.prepare('UPDATE rate_buckets SET expires_at=start+3600000 WHERE expires_at IS NULL').run();
    database.exec('COMMIT');
}
catch (error) {
    database.exec('ROLLBACK');
    throw error;
}
let depth = 0;
export function transaction(fn) {
    const savepoint = `nested_${depth}`;
    const outerDepth = depth;
    database.exec(depth ? `SAVEPOINT ${savepoint}` : 'BEGIN IMMEDIATE');
    depth++;
    try {
        const result = fn();
        if (result instanceof Promise)
            throw new Error('ASYNC_TRANSACTION_FORBIDDEN');
        database.exec(outerDepth ? `RELEASE ${savepoint}` : 'COMMIT');
        depth = outerDepth;
        return result;
    }
    catch (error) {
        depth = outerDepth;
        database.exec(outerDepth ? `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}` : 'ROLLBACK');
        throw error;
    }
}
/** Every read is a detached snapshot. Failed writes cannot poison an in-memory cache. */
export class PersistentMap {
    namespace;
    constructor(namespace, legacyFile, normalize) {
        this.namespace = namespace;
        if (!legacyFile)
            return;
        transaction(() => {
            const marker = `json-v1:${namespace}`;
            if (database.prepare('SELECT name FROM migrations WHERE name=?').get(marker))
                return;
            let legacyText;
            try {
                legacyText = fs.readFileSync(legacyFile, 'utf8');
            }
            catch (error) {
                if (error.code !== 'ENOENT')
                    throw error;
            }
            if (legacyText !== undefined) {
                const raw = JSON.parse(legacyText);
                if (!raw || typeof raw !== 'object' || Array.isArray(raw))
                    throw new Error(`INVALID_LEGACY_STORE:${namespace}`);
                for (const [id, value] of Object.entries(raw)) {
                    const record = normalize ? normalize(value) : value;
                    if (!record || typeof record !== 'object')
                        throw new Error(`INVALID_LEGACY_RECORD:${namespace}:${id}`);
                    const actualId = record.id ?? record.certificate?.certificateId;
                    if (actualId && actualId !== id)
                        throw new Error(`LEGACY_ID_MISMATCH:${namespace}:${id}`);
                    this.set(id, record);
                }
            }
            database.prepare('INSERT INTO migrations(name) VALUES(?)').run(marker);
        });
    }
    get(id) {
        const row = database.prepare('SELECT value FROM records WHERE namespace=? AND id=?').get(this.namespace, id);
        return row ? JSON.parse(row.value) : undefined;
    }
    set(id, value) {
        database.prepare('INSERT INTO records VALUES(?,?,?) ON CONFLICT(namespace,id) DO UPDATE SET value=excluded.value')
            .run(this.namespace, id, JSON.stringify(value));
        return this;
    }
    has(id) { return this.get(id) !== undefined; }
    keys() {
        return database.prepare('SELECT id FROM records WHERE namespace=?').all(this.namespace).map((row) => row.id);
    }
    delete(id) {
        return database.prepare('DELETE FROM records WHERE namespace=? AND id=?').run(this.namespace, id).changes > 0;
    }
    values() { return this.entriesArray().map(([, value]) => value)[Symbol.iterator](); }
    entries() { return this.entriesArray()[Symbol.iterator](); }
    [Symbol.iterator]() { return this.entries(); }
    entriesArray() {
        return database.prepare('SELECT id,value FROM records WHERE namespace=?').all(this.namespace)
            .map((row) => [row.id, JSON.parse(row.value)]);
    }
    get size() { return database.prepare('SELECT count(*) AS n FROM records WHERE namespace=?').get(this.namespace).n; }
}
export function consumeRate(key, limit, windowMs = 900_000) {
    return transaction(() => {
        const now = Date.now();
        database.prepare('DELETE FROM rate_buckets WHERE expires_at <= ?').run(now);
        database.prepare(`INSERT INTO rate_buckets(key,start,count,expires_at) VALUES(?,?,1,?)
      ON CONFLICT(key) DO UPDATE SET count=count+1`).run(key, now, now + windowMs);
        return database.prepare('SELECT count FROM rate_buckets WHERE key=?').get(key).count <= limit;
    });
}
