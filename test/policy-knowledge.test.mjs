import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore,emptyRuntime} from '../src/runtime-store.mjs';
import {policyCases,investigatePolicy,acknowledgePolicyReview,validPolicyReviews,policyResearchGuidance} from '../src/policy-knowledge.mjs';
import {makeServer} from '../src/server.mjs';
const at='2027-01-01T08:00:00Z';
const check=id=>investigatePolicy('POL-'+id);
async function setup(t){const dir=await mkdtemp(join(tmpdir(),'policy-lab-'));t.after(()=>rm(dir,{recursive:true,force:true}));return new RuntimeStore(join(dir,'state.json'));}
test('all thirteen cases stay synthetic, unverified and non-executable',()=>{
 assert.equal(policyCases().length,13);
 for(const c of policyCases()){const r=investigatePolicy(c.id);assert.equal(r.synthetic,true);assert.equal(r.execution,'disabled');assert.equal(r.policyStatus,'unverified');assert.ok(r.sourceTrace.every(d=>/^[a-f0-9]{64}$/.test(d.hash)));}
});
test('explicit new version applies only during its effective interval; history preserved',()=>{
 const current=check('001'),historic=check('002');
 assert.deepEqual(current.candidates.map(d=>d.id),['DEMO-DOC-02']);
 assert.equal(current.sourceTrace.find(d=>d.id==='DEMO-DOC-01').disposition,'superseded');
 assert.deepEqual(historic.candidates.map(d=>d.id),['DEMO-DOC-01']);
 assert.equal(historic.sourceTrace.find(d=>d.id==='DEMO-DOC-02').disposition,'outside_effective_dates');
 assert.notEqual(current.reviewToken,historic.reviewToken);
});
test('exact product/topic and primary authority are required; unknown scope stays held',()=>{
 assert.deepEqual(check('003').candidates.map(d=>d.id),['DEMO-DOC-03']);
 assert.equal(check('004').status,'needs_primary_source');assert.equal(check('004').sourceTrace.find(d=>d.id==='DEMO-DOC-04').disposition,'secondary_only');
 assert.equal(check('009').status,'needs_scope');assert.deepEqual(check('009').missingScope,['providerType']);
 assert.deepEqual(check('010').candidates.map(d=>d.id),['DEMO-DOC-10']);assert.equal(check('011').status,'needs_primary_source');
});
test('conflicts, stale, future and expired source copies cannot be acknowledged',()=>{
 assert.equal(check('005').status,'conflicting_evidence');assert.equal(check('005').candidates.length,2);
 assert.equal(check('006').status,'refresh_required');assert.equal(check('007').sourceTrace.find(d=>d.id==='DEMO-DOC-08').disposition,'not_available_as_of');
 assert.equal(check('008').sourceTrace.find(d=>d.id==='DEMO-DOC-09').disposition,'outside_effective_dates');
 assert.equal(check('012').status,'refresh_required');assert.equal(check('012').sourceTrace.find(d=>d.id==='DEMO-DOC-11').disposition,'superseded');
 assert.equal(check('013').status,'refresh_required');assert.equal(check('013').candidates.length,1);
 for(const id of ['005','006','007','008','012','013'])assert.equal(check(id).reviewToken,null);
});
test('acknowledgment is token-bound, durable, idempotent and never establishes policy',async t=>{
 const store=await setup(t),token=check('001').reviewToken;
 await assert.rejects(acknowledgePolicyReview(store,'POL-005',token,at),/ineligible/);
 await assert.rejects(acknowledgePolicyReview(store,'POL-002',token,at),/ineligible/);
 const r=await acknowledgePolicyReview(store,'POL-001',token,at);assert.equal(r.status,'review_acknowledged');assert.equal(r.policyStatus,'unverified');
 const next=new RuntimeStore(store.path);assert.equal(investigatePolicy('POL-001',(await next.read()).policyReviews).status,'review_acknowledged');
 await acknowledgePolicyReview(next,'POL-001',token,at);assert.equal((await next.read()).policyReviews.length,1);
 assert.equal((await next.read()).work.tasks.length,0);
 assert.equal(validPolicyReviews([{...r.review,extra:'unexpected'}]),false);
 await assert.rejects(next.write({...emptyRuntime(),policyReviews:[{...r.review,synthetic:false}]}),/Invalid fictional policy/);
});
test('current task guidance cannot acquire real payer rules from fictional research',()=>{
 const r=policyResearchGuidance({type:'denial'});assert.equal(r.status,'needs_scope');assert.ok(r.missingScope.includes('product'));assert.equal(r.policyStatus,'unverified');assert.deepEqual(r.sources,[]);
});
test('local research API permits only case IDs; acknowledgment requires same-origin exact token',async t=>{
 const store=await setup(t),server=makeServer({store,now:()=>at});await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>server.close(ok)));
 const origin='http://127.0.0.1:'+server.address().port,base=origin+'/runtime/api/';
 assert.equal((await(await fetch(base+'policy-cases')).json()).cases.length,13);
 for(const q of ['id=unknown','id=POL-001&id=POL-002','id=POL-001&url=example.com'])assert.equal((await fetch(base+'policy-case?'+q)).status,400);
 const r=await(await fetch(base+'policy-case?id=POL-001')).json();
 const post=(payload,source=origin)=>fetch(base+'policy-review',{method:'POST',headers:{origin:source,'content-type':'application/json'},body:JSON.stringify(payload)});
 assert.equal((await post({id:r.id,token:r.reviewToken},'https://example.com')).status,403);
 assert.equal((await post({id:'POL-005',token:r.reviewToken})).status,409);
 assert.equal((await post({id:r.id,token:r.reviewToken,finding:'fake'})).status,400);
 const saved=await(await post({id:r.id,token:r.reviewToken})).json();assert.equal(saved.status,'review_acknowledged');
 assert.equal((await(await fetch(base+'policy-case?id=POL-001')).json()).status,'review_acknowledged');
});
