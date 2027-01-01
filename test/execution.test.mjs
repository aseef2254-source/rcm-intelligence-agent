import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {makeServer} from '../src/server.mjs';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {HttpPortalAdapter} from '../src/portal-adapter.mjs';
import {executeApproved,recoverExecution} from '../src/execution.mjs';
import {ACTION,commandOf,fingerprint} from '../src/execution-contract.mjs';
import {PORTAL_RECORDS} from '../src/portal-data.mjs';
import {reviewPersisted,tick} from '../src/runtime.mjs';
const NOW='2027-01-01T08:00:00.000Z';
async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'rcm-execution-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'state.json')),portalStore=new RuntimeStore(join(dir,'portal.json'));
 const server=makeServer({store,portalStore,now:()=>NOW});await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 t.after(()=>new Promise(ok=>server.close(ok)));
 const origin='http://127.0.0.1:'+server.address().port,adapter=new HttpPortalAdapter(origin);
 const post=async(path,body)=>fetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 await post('/runtime/api/scan',{});
 const state=await store.read(),task=state.work.tasks.find(t=>t.id==='TASK-SIM-101'),token=state.work.audit.findLast(e=>e.taskId===task.id&&e.event==='proposal_created').id;
 const input={store,adapter,id:task.id,token,note:'Demo review',now:NOW};
 return {store,portalStore,adapter,post,origin,task,token,input};
}
test('approved single-record marker is written and independently verified; no claim changes or duplicate writes',async t=>{
 const {store,portalStore,adapter,post,origin,task,token}=await setup(t);
 const r=await post('/runtime/api/execute',{id:task.id,reviewToken:token,note:'Demo approval'});assert.equal(r.status,200);assert.equal((await r.json()).kind,'execution_verified');
 const state=await store.read(),j=state.executions[0];assert.equal(j.status,'verified');assert.equal(j.reviewApplied,true);
 assert.equal(state.work.tasks.find(t=>t.id===task.id).status,'reviewed');assert.deepEqual(await adapter.readRecord('SIM-101'),PORTAL_RECORDS[0]);
 assert.equal((await portalStore.read()).portalReceipts.length,1);
 await adapter.recordMarker(commandOf(j));assert.equal((await portalStore.read()).portalReceipts.length,1);
 assert.equal((await post('/runtime/api/execute',{id:task.id,reviewToken:token,note:'Repeat'})).status,409);
 const html=await (await fetch(origin+'/portal/record/SIM-101')).text();assert.match(html,/data-marker-count>1/);
});
test('unauthorized direct command, arbitrary write, stale review and group are rejected',async t=>{
 const {store,portalStore,adapter,post,task,token,input}=await setup(t);
 await assert.rejects(adapter.recordMarker({operationId:randomUUID(),action:ACTION,recordId:'SIM-101',workspace:'Demo Practice A',sourceHash:fingerprint(PORTAL_RECORDS[0])}));
 assert.equal((await post('/runtime/api/execute',{id:task.id,reviewToken:token,note:'Demo',action:'submit_claim'})).status,400);
 await assert.rejects(executeApproved({...input,token:token+1}),/Stale/);
 const state=await store.read(),group=state.work.tasks.find(t=>t.type==='systemic_issue');
 await assert.rejects(executeApproved({...input,id:group.id,token:state.work.audit.findLast(e=>e.taskId===group.id&&e.event==='proposal_created').id}),/unsupported/);
 assert.equal((await portalStore.read()).portalReceipts,undefined);
});
test('lost mutation response is uncertain; restart verifies existing receipt without repeating mutation',async t=>{
 const {store,portalStore,adapter,input}=await setup(t);let writes=0;
 const flaky={readRecord:id=>adapter.readRecord(id),readReceipt:id=>adapter.readReceipt(id),recordMarker:async c=>{writes++;await adapter.recordMarker(c);throw Error('lost response')}};
 const r=await executeApproved({...input,adapter:flaky});assert.equal(r.kind,'execution_uncertain');assert.equal(writes,1);
 const j=r.state.executions[0];await assert.rejects(reviewPersisted(store,input.id,'Demo','approve','Bypass',NOW),/Pending execution/);
 const recovered=await recoverExecution({store:new RuntimeStore(store.path),adapter:{readReceipt:id=>adapter.readReceipt(id)},operationId:j.operationId,mode:'verify',now:NOW});
 assert.equal(recovered.kind,'execution_verified');assert.equal((await portalStore.read()).portalReceipts.length,1);
});
test('failure before mutation does not count as success; explicit retry uses same operation ID',async t=>{
 const {store,portalStore,adapter,input}=await setup(t);
 const fail={readRecord:id=>adapter.readRecord(id),readReceipt:id=>adapter.readReceipt(id),recordMarker:async()=>{throw Error('not sent')}};
 const r=await executeApproved({...input,adapter:fail});assert.equal(r.kind,'execution_uncertain');const j=r.state.executions[0];
 assert.equal((await recoverExecution({store,adapter,operationId:j.operationId,mode:'verify',now:NOW})).kind,'execution_uncertain');
 assert.equal((await portalStore.read()).portalReceipts,undefined);
 const retry=await recoverExecution({store,adapter,operationId:j.operationId,mode:'retry',now:NOW});assert.equal(retry.kind,'execution_verified');assert.equal(retry.state.executions.length,1);assert.equal((await portalStore.read()).portalReceipts[0].operationId,j.operationId);
});
test('stale source preflight creates no intent; mismatching receipt is never accepted',async t=>{
 const {store,adapter,input}=await setup(t);
 await assert.rejects(executeApproved({...input,adapter:{readRecord:async()=>({...PORTAL_RECORDS[0],balance:0}),readReceipt:async()=>null,recordMarker:async()=>{}}}),/Stale source/);
 assert.equal((await store.read()).executions,undefined);
 const wrong={readRecord:id=>adapter.readRecord(id),readReceipt:async()=>({synthetic:true,result:'marker_recorded',recordId:'SIM-112'}),recordMarker:async()=>{throw Error('must not write')}};
 const r=await executeApproved({...input,adapter:wrong});assert.equal(r.kind,'execution_uncertain');assert.equal(r.state.work.tasks.find(t=>t.id===input.id).status,'proposed');
});
test('after evidence changes, historical receipt verification never approves the newer task',async t=>{
 const {store,adapter,input}=await setup(t);
 const lost={readRecord:id=>adapter.readRecord(id),readReceipt:id=>adapter.readReceipt(id),recordMarker:async c=>{await adapter.recordMarker(c);throw Error('lost response')}};
 const r=await executeApproved({...input,adapter:lost});const j=r.state.executions[0];
 const records=PORTAL_RECORDS.map(x=>x.id===j.recordId?{...x,balance:x.balance+1}:x);
 await tick({store,adapter:{listIds:async()=>records.map(x=>x.id),readRecord:async id=>records.find(x=>x.id===id)},force:true,now:NOW});
 const recovered=await recoverExecution({store,adapter,operationId:j.operationId,mode:'verify',now:NOW});
 assert.equal(recovered.state.executions[0].reviewApplied,false);assert.equal(recovered.state.work.tasks.find(x=>x.id===input.id).status,'proposed');
});
