import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
process.env.SUNSHINE_DB_FILE=join(mkdtempSync(join(tmpdir(),'sunshine-vouchers-')),'test.sqlite');
const {PersistentMap,database}=await import('../server/storage.js');
const {createOrder,getOrder,updateOrder,orderView}=await import('../server/orders.js');
const {issueCodes,listCodes,revokeCode,redeemCode}=await import('../server/creation-codes.js');
const users=new PersistentMap('users');
for(const id of ['a','b'])users.set(id,{id});
new PersistentMap('certificates').set('sample',{certificate:{certificateId:'sample',formulaFingerprint:'sample'},
  sealed:{ingredients:[{materialId:'test',percentage:100}],totalPercentage:100}});
function make(extra={}){
  return createOrder({kind:'FORMULA',userId:'a',amountCents:990,creationJobId:'job',voucherOpen:true,
    certificateId:'sample',formulaFingerprint:'sample',nameCandidates:['青禾'],...extra}).id;
}
const [code,revoked]=issueCodes(2);
assert(!JSON.stringify(listCodes()).includes(code));
const a=make(),b=make({userId:'b'});
assert(revokeCode(listCodes().find(c=>c.suffix===revoked.replaceAll('-','').slice(-6)).id));
assert(redeemCode('a',a,revoked).error);
assert(redeemCode('a',a,'wrong').error);
assert(redeemCode('b',a,code).error);
for(const extra of [{kind:'TOPUP'},{kind:'PERFUME'},{assetId:'market'},{teamCreation:true},{paymentResolution:'MANUAL_REVIEW'},{voucherOpen:false},{voucherOpen:undefined}])
  assert(redeemCode('a',make(extra),code).error);
const cancelled=make();
updateOrder(cancelled,{status:'CANCELLED'});
assert(redeemCode('a',cancelled,code).error);
assert.throws(()=>redeemCode('a',make({certificateId:'missing'}),code));
database.exec("CREATE TEMP TRIGGER fail_usage BEFORE UPDATE ON records WHEN NEW.namespace='creation-vouchers' BEGIN SELECT RAISE(ABORT,'test'); END");
assert.throws(()=>redeemCode('a',a,code),/test/);
assert.equal(getOrder(a).status,'PENDING');
assert.equal(getOrder(a).amountCents,990);
database.exec('DROP TRIGGER fail_usage');
const {order}=redeemCode('a',a,code.toLowerCase().replaceAll('-',''));
assert(order.assetId);
assert.equal(order.amountCents,0);
assert.equal(order.status,'CONFIRMED');
assert.equal(orderView(order).canRedeem,false);
assert.equal(redeemCode('a',a,code).order.assetId,order.assetId);
assert(redeemCode('b',b,code).error);
assert.equal(getOrder(b).amountCents,990);
assert.equal(listCodes().filter(c=>c.usedAt).length,1);
console.log('PASS: issue, revoke, ownership, exclusions, rollback, free delivery, replay and reuse');
