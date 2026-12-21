import { PersistentMap } from './storage.js';
// Only the authenticated admin API writes membership. Use immutable internal IDs.
export const creators = new PersistentMap('team-creators');
export function isCreator(id) { return Boolean(id && creators.has(id)); }
