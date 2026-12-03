import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { database, PersistentMap, transaction } from './storage.js';

export interface DbSession {
  id: string; title: string; model: string; sdk_session_id: string | null;
  created_at: string; updated_at: string;
}
export interface DbMessage {
  id: string; session_id: string; role: 'user' | 'assistant'; content: string;
  model: string | null; created_at: string; tool_calls: string | null;
}

const legacyFile = process.env.CHAT_FILE || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'chat.json');
const sessions = new PersistentMap<DbSession>('chat-sessions');
const messages = new PersistentMap<DbMessage>('chat-messages');

// Import both collections and the marker atomically. Damaged legacy data
// aborts startup and is never replaced with an empty store.
transaction(() => {
  const marker = 'json-v1:chat';
  if (database.prepare('SELECT name FROM migrations WHERE name=?').get(marker)) return;
  let raw: string | undefined;
  try { raw = fs.readFileSync(legacyFile, 'utf8'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  if (raw !== undefined) {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('INVALID_LEGACY_CHAT');
    for (const [collection, store] of [['sessions', sessions], ['messages', messages]] as const) {
      const records = data[collection] ?? {};
      if (!records || typeof records !== 'object' || Array.isArray(records)) throw new Error('INVALID_LEGACY_CHAT');
      for (const [id, value] of Object.entries(records)) {
        const record = value as any;
        if (!record || record.id !== id || typeof record.created_at !== 'string'
          || (collection === 'sessions' ? typeof record.title !== 'string'
            : typeof record.session_id !== 'string' || typeof record.content !== 'string')) {
          throw new Error('INVALID_LEGACY_CHAT_RECORD');
        }
        store.set(id, record);
      }
    }
  }
  database.prepare('INSERT INTO migrations(name) VALUES(?)').run(marker);
});

export function getPersistenceStatus(): { ok: boolean; lastSaveError: string | null } {
  try { database.prepare('SELECT 1').get(); return { ok: true, lastSaveError: null }; }
  catch { return { ok: false, lastSaveError: 'PERSISTENCE_UNAVAILABLE' }; }
}
export function getAllSessions(): DbSession[] {
  return Array.from(sessions.values()).sort((a,b) => b.updated_at.localeCompare(a.updated_at));
}
export function getSession(id: string): DbSession | undefined { return sessions.get(id); }
export function createSession(session: DbSession): DbSession { sessions.set(session.id,session); return session; }
export function updateSession(id: string, updates: Partial<Pick<DbSession,'title'|'model'|'sdk_session_id'>>): boolean {
  return transaction(() => {
    const session = sessions.get(id); if (!session) return false;
    sessions.set(id, { ...session, ...updates, updated_at: new Date().toISOString() }); return true;
  });
}
export function deleteSession(id: string): boolean {
  return transaction(() => {
    for (const message of messages.values()) if (message.session_id === id) messages.delete(message.id);
    return sessions.delete(id);
  });
}
export function getMessagesBySession(sessionId: string): DbMessage[] {
  return Array.from(messages.values()).filter(m => m.session_id === sessionId)
    .sort((a,b) => a.created_at.localeCompare(b.created_at));
}
export function createMessage(message: DbMessage): DbMessage {
  return transaction(() => {
    messages.set(message.id,message);
    if (sessions.has(message.session_id)) updateSession(message.session_id,{});
    return message;
  });
}
export function updateMessage(id: string, updates: Partial<Pick<DbMessage,'content'|'tool_calls'>>): boolean {
  return transaction(() => {
    const message = messages.get(id); if (!message) return false;
    messages.set(id,{...message,...updates}); return true;
  });
}
export function deleteMessage(id: string): boolean { return messages.delete(id); }
export function createMessages(records: DbMessage[]): void {
  transaction(() => { for (const message of records) createMessage(message); });
}
export function clearAllData(): void {
  transaction(() => {
    for (const id of messages.keys()) messages.delete(id);
    for (const id of sessions.keys()) sessions.delete(id);
  });
}
export default { sessions, messages };
