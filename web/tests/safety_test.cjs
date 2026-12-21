'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { IDBFactory } = require('fake-indexeddb');
const ts = require('typescript');
const { zip } = require('./zip_fixture.cjs');

function storage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key) };
}
function load(name, extra = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/lib', name + '.ts'), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(source, { exports, crypto: { randomUUID }, sessionStorage: storage(), TextDecoder, Uint8Array, ArrayBuffer, Blob, DecompressionStream, ...extra });
  return exports;
}
function array(buffer) { return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength); }

test('request reservation is atomic across two independent tabs', async () => {
  const database = new IDBFactory(), a = load('make-request', { indexedDB: database }), b = load('make-request', { indexedDB: database });
  const result = await Promise.all([a.reserveMakeRequest('A'), b.reserveMakeRequest('A')]);
  assert.equal(result.filter((item) => item.created).length, 1);
  assert.equal(result[0].pending.requestId, result[1].pending.requestId);
  assert.equal((await load('make-request', { indexedDB: database }).readPendingMake('A')).requestId, result[0].pending.requestId);
});
test('account request records are isolated and unresolved records never expire automatically', async () => {
  const lib = load('make-request', { indexedDB: new IDBFactory() });
  const a = await lib.reserveMakeRequest('A'), b = await lib.reserveMakeRequest('B');
  assert.notEqual(a.pending.requestId, b.pending.requestId);
  await lib.finishMakeRequest('A', 'wrong-request');
  assert.equal((await lib.readPendingMake('A')).requestId, a.pending.requestId);
  await lib.finishMakeRequest('A', a.pending.requestId);
  assert.equal(await lib.readPendingMake('A'), null);
  assert.equal((await lib.readPendingMake('B')).requestId, b.pending.requestId);
});
test('legacy uncertainty marker is migrated and survives a fresh tab', async () => {
  const database = new IDBFactory(), session = storage();
  session.setItem('sunshine-make-uncertain-order-v1', JSON.stringify({ userId: 'A', requestId: 'legacy', at: Date.now() }));
  const lib = load('make-request', { indexedDB: database, sessionStorage: session });
  assert.equal((await lib.reserveMakeRequest('A')).created, false);
  assert.equal((await load('make-request', { indexedDB: database }).readPendingMake('A')).requestId, 'legacy');
});
test('storage failure refuses request reservation', async () => {
  const lib = load('make-request', { indexedDB: { open() { throw new Error('quota'); } } });
  await assert.rejects(lib.reserveMakeRequest('A'), /quota/);
});

test('valid stored Word and compressed Excel text are extracted', async () => {
  const lib = load('office-zip');
  assert.equal(await lib.extractOfficeBuffer(array(zip('word/document.xml', '<w:document><w:p>hello</w:p></w:document>', { stored: true })), 'docx'), 'hello');
  assert.equal(await lib.extractOfficeBuffer(array(zip('xl/sharedStrings.xml', '<sst><si><t>world</t></si></sst>')), 'xlsx'), 'world');
});
test('declared decompression bomb is rejected before inflation', async () => {
  const lib = load('office-zip');
  await assert.rejects(lib.extractOfficeBuffer(array(zip('word/document.xml', 'A'.repeat(2 * 1024 * 1024))), 'docx'), /超限/);
});
test('lying uncompressed length cannot bypass the streaming byte cap', async () => {
  const lib = load('office-zip');
  await assert.rejects(lib.extractOfficeBuffer(array(zip('word/document.xml', 'A'.repeat(2 * 1024 * 1024), { declaredSize: 32 })), 'docx'), /体积超限/);
});
test('corrupt CRC and invalid local offsets are rejected', async () => {
  const lib = load('office-zip');
  await assert.rejects(lib.extractOfficeBuffer(array(zip('word/document.xml', 'hello', { badCrc: true })), 'docx'), /校验失败/);
  await assert.rejects(lib.extractOfficeBuffer(array(zip('word/document.xml', 'hello', { badOffset: true })), 'docx'), /本地头损坏/);
});
test('directory count, archive bytes and XML entities are bounded', async () => {
  const lib = load('office-zip');
  await assert.rejects(lib.extractOfficeBuffer(array(zip('word/document.xml', 'hello', { count: 600 })), 'docx'), /目录/);
  await assert.rejects(lib.extractOfficeBuffer(new ArrayBuffer(8 * 1024 * 1024 + 1), 'docx'), /8MB/);
  await assert.rejects(lib.extractOfficeBuffer(array(zip('word/document.xml', '<!DOCTYPE x><w:p>hello</w:p>')), 'docx'), /外部实体/);
});
