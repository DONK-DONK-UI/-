'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { IDBFactory } = require('fake-indexeddb');
const ts = require('typescript');

const compiled = new Map(['shared-device', 'make-draft'].map((name) => [name,
  ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/lib', name + '.ts'), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText,
]));

function storage() {
  const data = new Map();
  return {
    get length() { return data.size; },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
  };
}

function browser(database = new IDBFactory(), session = storage(), local = storage()) {
  const globals = {
    indexedDB: database, sessionStorage: session, localStorage: local,
    window: { location: { search: '' } }, crypto: { randomUUID },
    URLSearchParams, Date, Promise, setTimeout, structuredClone, console, Math,
  };
  function load(name, dependency) {
    const exports = {};
    vm.runInNewContext(compiled.get(name), {
      ...globals, exports,
      require: (id) => { if (id === './shared-device') return dependency; throw new Error(id); },
    }, { filename: name + '.js' });
    return exports;
  }
  const shared = load('shared-device');
  return { shared, draft: load('make-draft', shared), session, local, globals };
}

function sample(text, extra = {}) {
  return {
    version: 1, updatedAt: Date.now(), ownerId: null, mode: 'passive', text,
    attachments: [], clues: { weather: ['小雨'] },
    active: { description: '', occasion: '', background: '' },
    moreOpen: false, nowOpen: false, ...extra,
  };
}
const photo = (index) => ({ id: 'p' + index, name: index + '.jpg', size: 15000, ext: 'jpg', kind: 'image', base64: 'X'.repeat(15000) });
const unavailable = { open() { throw new Error('IndexedDB unavailable'); } };

async function databaseWrite(database, key, value) {
  const db = await new Promise((resolve, reject) => {
    const request = database.open('sunshine-make-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', 'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      tx.objectStore('drafts').put(value, key);
    });
  } finally { db.close(); }
}

test('nine photos and five documents survive complete recovery', async () => {
  const { draft } = browser();
  const attachments = [...Array.from({ length: 9 }, (_, i) => photo(i)),
    ...Array.from({ length: 5 }, (_, i) => ({ id: 'd' + i, name: i + '.docx', size: 10, ext: 'docx', kind: 'doc', textContent: 'body' }))];
  assert.equal(await draft.saveMakeDraft(sample('attachments', { attachments })), 'full');
  const recovered = await draft.loadMakeDraft();
  assert.equal(recovered.partial, false);
  assert.deepEqual(JSON.parse(JSON.stringify(recovered.draft.attachments)), attachments);
});

test('an account lookup does not delete an anonymous draft without handoff', async () => {
  const { draft } = browser();
  await draft.saveMakeDraft(sample('anonymous'));
  assert.equal((await draft.loadMakeDraft('A')).draft, null);
  assert.equal((await draft.loadMakeDraft()).draft.text, 'anonymous');
});

test('login promotion survives repeated StrictMode reads and reload', async () => {
  const database = new IDBFactory(), b = browser(database);
  await b.draft.saveMakeDraft(sample('login', { attachments: [photo(1)] }));
  b.shared.markAuthDraftHandoff();
  for (let i = 0; i < 2; i += 1) {
    const result = await b.draft.loadMakeDraft('A');
    assert.equal(result.draft.text, 'login');
    assert.equal(result.draft.ownerId, 'A');
    assert.equal(result.draft.attachments.length, 1);
  }
  assert.equal(b.shared.canClaimAnonymousDraft(b.shared.draftTabSession()), false);
  assert.equal((await browser(database, b.session).draft.loadMakeDraft('A')).draft.text, 'login');
});

test('two tabs keep their own drafts through read, write and clear', async () => {
  const database = new IDBFactory(), a = browser(database), b = browser(database);
  await a.draft.saveMakeDraft(sample('tab A', { ownerId: 'same-account' }));
  assert.equal((await b.draft.loadMakeDraft('same-account')).draft, null);
  await b.draft.saveMakeDraft(sample('tab B', { ownerId: 'same-account' }));
  assert.equal((await a.draft.loadMakeDraft('same-account')).draft.text, 'tab A');
  assert.equal((await b.draft.loadMakeDraft('same-account')).draft.text, 'tab B');
  assert.equal(await b.draft.clearMakeDraft(), true);
  assert.equal((await a.draft.loadMakeDraft('same-account')).draft.text, 'tab A');
  assert.equal((await b.draft.loadMakeDraft('same-account')).draft, null);
});

test('two accounts in one tab cannot overwrite or delete each other', async () => {
  const { draft } = browser();
  await draft.saveMakeDraft(sample('account A', { ownerId: 'A' }));
  assert.equal((await draft.loadMakeDraft('B')).draft, null);
  await draft.saveMakeDraft(sample('account B', { ownerId: 'B' }));
  assert.equal((await draft.loadMakeDraft('A')).draft.text, 'account A');
  assert.equal((await draft.loadMakeDraft('B')).draft.text, 'account B');
  await draft.clearMakeDraft();
  assert.equal((await draft.loadMakeDraft('A')).draft, null);
  assert.equal((await draft.loadMakeDraft('B')).draft, null);
});

test('ordered saves and clear cancel stale pending work', async () => {
  const { draft } = browser();
  await Promise.all([draft.saveMakeDraft(sample('old')), draft.saveMakeDraft(sample('new'))]);
  assert.equal((await draft.loadMakeDraft()).draft.text, 'new');
  const pending = draft.saveMakeDraft(sample('stale')), cleared = draft.clearMakeDraft();
  assert.equal(await pending, 'failed');
  assert.equal(await cleared, true);
  assert.equal((await draft.loadMakeDraft()).draft, null);
});

test('block followed by resume cannot revive a queued old save', async () => {
  const { draft } = browser();
  const pending = draft.saveMakeDraft(sample('old'));
  draft.blockDraftWrites(); draft.resumeDraftWrites();
  assert.equal(await pending, 'failed');
  assert.equal((await draft.loadMakeDraft()).draft, null);
  assert.equal(await draft.saveMakeDraft(sample('new')), 'full');
});

test('rotation cannot assign a queued save to the next visitor', async () => {
  const { draft, shared } = browser();
  const pending = draft.saveMakeDraft(sample('previous visitor'));
  shared.rotateDraftTabSession();
  assert.equal(await pending, 'failed');
  assert.equal((await draft.loadMakeDraft()).draft, null);
});

test('expiry purge retains unexpired data from another tab', async () => {
  const database = new IDBFactory(), a = browser(database), b = browser(database);
  await a.draft.saveMakeDraft(sample('expired', { updatedAt: Date.now() - 48 * 3600000 }));
  await b.draft.saveMakeDraft(sample('current'));
  await a.draft.purgeExpiredMakeDraft();
  assert.equal((await a.draft.loadMakeDraft()).draft, null);
  assert.equal((await b.draft.loadMakeDraft()).draft.text, 'current');
});

test('legacy draft only migrates in its original tab', async () => {
  const database = new IDBFactory(), a = browser(database), b = browser(database);
  await databaseWrite(database, 'current', sample('legacy', { sessionId: a.shared.draftTabSession() }));
  assert.equal((await b.draft.loadMakeDraft()).draft, null);
  await b.draft.clearMakeDraft();
  assert.equal((await a.draft.loadMakeDraft()).draft.text, 'legacy');
  a.shared.markAuthDraftHandoff();
  assert.equal((await a.draft.loadMakeDraft('A')).draft.text, 'legacy');
  assert.equal((await a.draft.loadMakeDraft('A')).draft.text, 'legacy');
});

test('unbound legacy anonymous draft cannot be claimed', async () => {
  const database = new IDBFactory(), b = browser(database);
  await databaseWrite(database, 'current', sample('unbound'));
  b.shared.markAuthDraftHandoff();
  assert.equal((await b.draft.loadMakeDraft()).draft, null);
  assert.equal((await b.draft.loadMakeDraft('A')).draft, null);
});

test('fallback recovery omits attachments and preserves repeated login recovery', async () => {
  const b = browser(unavailable);
  assert.equal(await b.draft.saveMakeDraft(sample('fallback', { attachments: [photo(0)] })), 'partial');
  b.shared.markAuthDraftHandoff();
  for (let i = 0; i < 2; i += 1) {
    const result = await b.draft.loadMakeDraft('A');
    assert.equal(result.partial, true);
    assert.equal(result.draft.text, 'fallback');
    assert.equal(result.draft.attachments.length, 0);
  }
});

test('new fallback takes priority over old IndexedDB data', async () => {
  const database = new IDBFactory(), session = storage(), online = browser(database, session), at = Date.now();
  await online.draft.saveMakeDraft(sample('older', { updatedAt: at }));
  await browser(unavailable, session).draft.saveMakeDraft(sample('newer', { updatedAt: at + 1 }));
  const result = await online.draft.loadMakeDraft();
  assert.equal(result.draft.text, 'newer');
  assert.equal(result.partial, true);
});

test('malformed draft is ignored and can be purged', async () => {
  const database = new IDBFactory(), b = browser(database), sessionId = b.shared.draftTabSession();
  await databaseWrite(database, 'draft:' + JSON.stringify([sessionId, null]), sample('bad', { sessionId, attachments: [{}] }));
  assert.equal((await b.draft.loadMakeDraft()).draft, null);
  await b.draft.purgeExpiredMakeDraft();
  assert.equal((await b.draft.loadMakeDraft()).draft, null);
});

test('URL cannot disable an enabled shared device', () => {
  const b = browser();
  b.globals.window.location.search = '?shared=1';
  assert.equal(b.shared.sharedDeviceEnabled(), true);
  b.globals.window.location.search = '?shared=0';
  assert.equal(b.shared.sharedDeviceEnabled(), true);
});

test('shared device rotation prevents recovery by the next visitor', async () => {
  const b = browser();
  b.globals.window.location.search = '?shared=1'; b.shared.sharedDeviceEnabled();
  await b.draft.saveMakeDraft(sample('visitor A', { ownerId: 'A' }));
  b.shared.rotateDraftTabSession();
  assert.equal((await b.draft.loadMakeDraft('A')).draft, null);
});
