import { database, PersistentMap } from '../storage.js';
const heartbeats = new PersistentMap('worker-heartbeats');
export function markWorkerAlive(id) { heartbeats.set(id, { lastSeen: Date.now() }); }
export function removeWorkerHeartbeat(id) { heartbeats.delete(id); }
export function workerReady() {
    return Boolean(database.prepare(`SELECT 1 FROM records WHERE namespace='worker-heartbeats'
    AND json_extract(value,'$.lastSeen')>=? LIMIT 1`).get(Date.now() - 30000));
}
