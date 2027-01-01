import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {allowedBrowserRequest,BrowserExecutionAdapter} from '../src/browser-execution-adapter.mjs';
import {makeServer} from '../src/server.mjs';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {HttpPortalAdapter} from '../src/portal-adapter.mjs';
import {executeApproved,recoverExecution} from '../src/execution.mjs';
import {PORTAL_RECORDS} from '../src/portal-data.mjs';
const NOW='2027-01-01T08:00:00Z';
test('browser route restricts origin, method, query, credentials and actual portal paths',()=>{
 const o='http://127.0.0.1:4173';
 for(const p of ['/portal','/style.css','/portal/record/SIM-101','/portal/receipt/'+randomUUID()])assert.ok(allowedBrowserRequest(o,o+p,'GET'));
 assert.ok(allowedBrowserRequest(o,o+'/portal/record/SIM-101/marker','POST'));
 for(const [url,method] of [['https://example.com','GET'],[o+'/runtime/api/status','GET'],[o+'/portal/api/markers','POST'],[o+'/portal/record/SIM-101/marker','GET'],[o+'/portal?x=1','GET'],[o+'/portal/receipt/'+'0'.repeat(36),'GET'],[o+'/portal','POST'],['http://user@127.0.0.1:4173/portal','GET']])assert.equal(allowedBrowserRequest(o,url,method),false,url);
 assert.throws(()=>new BrowserExecutionAdapter('https://example.org',{}));
});
async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'rcm-form-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'state.json')),portalStore=new RuntimeStore(join(dir,'portal.json'));
 const server=makeServer({store,portalStore,now:()=>NOW});await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 t.after(()=>new Promise(ok=>server.close(ok)));
 const origin='http://127.0.0.1:'+server.address().port,adapter=new HttpPortalAdapter(origin);
 const form=(id,body,headers={})=>fetch(origin+'/portal/record/'+id+'/marker',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded',...headers},body,redirect:'manual'});
 await fetch(origin+'/runtime/api/scan',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'});
 const state=await store.read(),task=state.work.tasks.find(x=>x.id==='TASK-SIM-101'),token=state.work.audit.findLast(e=>e.taskId===task.id&&e.event==='proposal_created').id;
 return {store,portalStore,adapter,form,origin,task,token};
}
test('native form rejects unapproved, duplicate fields, wrong origin and wrong content type',async t=>{
 const s=await setup(t),ref=randomUUID(),body='operationId='+ref;
 assert.equal((await s.form('SIM-101',body)).status,409);assert.equal((await s.form('SIM-101',body+'&operationId='+ref)).status,409);
 assert.equal((await s.form('SIM-101',body,{Origin:'https://example.com'})).status,403);
 assert.equal((await s.form('SIM-101',body,{'Content-Type':'application/json'})).status,415);
 assert.equal((await s.portalStore.read()).portalReceipts,undefined);
 const missing=await fetch(s.origin+'/portal/receipt/'+ref);assert.match(await missing.text(),/data-receipt-state>not_found/);
});
test('form handles only approved intent for correct record, independently verified with unchanged source and idempotent receipt',async t=>{
 const s=await setup(t),adapter={readRecord:id=>s.adapter.readRecord(id),readReceipt:id=>s.adapter.readReceipt(id),recordMarker:async c=>{
  const body='operationId='+c.operationId;
  assert.equal((await s.form('SIM-102',body)).status,409);
  const r=await s.form(c.recordId,body);assert.equal(r.status,303);assert.equal(r.headers.get('location'),'/portal/receipt/'+c.operationId);return r;
 }};
 const out=await executeApproved({store:s.store,adapter,id:s.task.id,token:s.token,note:'Approved fictional investigation',now:NOW});
 assert.equal(out.kind,'execution_verified');const j=out.state.executions[0];
 assert.equal((await s.form(j.recordId,'operationId='+j.operationId)).status,303);
 assert.equal((await s.portalStore.read()).portalReceipts.length,1);assert.deepEqual(await s.adapter.readRecord('SIM-101'),PORTAL_RECORDS[0]);
 const html=await (await fetch(s.origin+'/portal/receipt/'+j.operationId)).text();assert.match(html,/data-receipt-state>recorded/);assert.match(html,new RegExp(j.operationId));
});
