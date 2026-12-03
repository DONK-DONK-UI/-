import { database, PersistentMap } from '../storage.js';

const heartbeats = new PersistentMap<{ lastSeen: number }>('worker-heartbeats');
export function markWorkerAlive(id: string): void { heartbeats.set(id, { lastSeen: Date.now() }); }
export function removeWorkerHeartbeat(id: string): void { heartbeats.delete(id); }
export function workerReady(): boolean {
  return Boolean(database.prepare(`SELECT 1 FROM records WHERE namespace='worker-heartbeats'
    AND json_extract(value,'$.lastSeen')>=? LIMIT 1`).get(Date.now() - 30000));
}
