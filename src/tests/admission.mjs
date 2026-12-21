import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root = mkdtempSync(join(tmpdir(), 'sunshine-limits-'));
process.env.SUNSHINE_DB_FILE = join(root, 'test.sqlite');
process.env.SUNSHINE_CREATION_JOB_FILE = join(root, 'empty.json');
process.env.SUNSHINE_PREVIEW_PER_15_MIN = '5';
process.env.SUNSHINE_CREATION_PER_15_MIN = '1';
process.env.SUNSHINE_MODEL_PER_15_MIN = '8';
const {database} = await import('../server/storage.js');
const {previewLimit} = await import('../server/creation/admission.js');
const {submitCreation} = await import('../server/creation/jobs.js');
function preview(userId) {
  let result;
  const res = {locals:{userId}, setHeader(){}, status(n){assert.equal(n,429);return this}, json(v){result=v.code}};
  previewLimit({ip:'127.0.0.1'},res,()=>{result='ok'});
  return result;
}
for(let i=0;i<5;i++) assert.equal(preview('a'),'ok');
assert.equal(preview('a'),'PREVIEW_RATE_LIMITED');
assert.equal(preview('b'),'ok');
const job=submitCreation('a','a',{},'request1');
assert.equal(submitCreation('a','a',{},'request1').id,job.id);
assert.throws(()=>submitCreation('a','b',{},'request1'),/IDEMPOTENCY_CONFLICT/);
assert.throws(()=>submitCreation('a','b',{},'request2'),e=>e.code==='CREATION_RATE_LIMITED' && e.seconds>0);
submitCreation('b','b',{},'request3');
assert.throws(()=>submitCreation('c','c',{},'request4'),e=>e.code==='MODEL_BUSY');
assert.equal(database.prepare("SELECT count FROM rate_buckets WHERE key='creation:user:c'").get(),undefined);
database.prepare("UPDATE rate_buckets SET expires_at=0").run();
assert.equal(preview('a'),'ok');
database.close();
console.log('OK: isolated preview, creation, accounts, retry, conflict, capacity, rollback and expiry');

