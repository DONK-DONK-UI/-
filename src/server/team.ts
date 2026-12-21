import { PersistentMap } from './storage.js';

// Only the authenticated admin API writes membership. Use immutable internal IDs.
export const creators = new PersistentMap<{uid:string; since:string}>('team-creators');
export function isCreator(id?:string) { return Boolean(id && creators.has(id)); }
