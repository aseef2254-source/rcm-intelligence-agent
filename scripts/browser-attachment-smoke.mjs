// Actual second CDP connection to a manually signed-in, existing synthetic
// tab in a dedicated Chromium profile. No production browser or credentials.
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {SecurityGate} from '../src/security-gate.mjs';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {makeServer} from '../src/server.mjs';
import {launchAttachBrowser} from '../src/attached-browser.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const dir=await mkdtemp(join(tmpdir(),'rcm-attach-test-')),workspace='Demo Practice A';
const keys=Object.fromEntries(['supervisor','operator','viewer'].map(r=>[r,randomBytes(32).toString('hex')]));
const store=new RuntimeStore(join(dir,'state.json'),{workspace});
const security=await SecurityGate.open({path:join(dir,'security.json'),workspace,keys});
let controller,manual;
const attachment={status:()=>controller?.status()??{state:'waiting',readOnly:true},attach:authority=>controller.attach(authority),detach:()=>controller.detach(),adapter:guard=>controller.adapter(guard)};
const server=makeServer({store,security,attachment,transport:'attached-readonly',adapterFor:()=>attachment.adapter(),scenarioMode:true,portalLayout:'adaptive'});
try{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 controller=await launchAttachBrowser({chromium,origin,workspace,headlessTest:true});
 manual=await chromium.connectOverCDP(controller.testEndpoint);
 const page=manual.contexts()[0].pages()[0];
 const navigations=[];page.on('framenavigated',f=>{if(f===page.mainFrame())navigations.push(new URL(f.url()).pathname);});
 await page.getByRole('heading',{name:'Sign in'}).waitFor();
 const login=await fetch(origin+'/security/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({role:'supervisor',key:keys.supervisor})});
 assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
 const post=(path,data={})=>fetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)});
 const ok=async r=>{const res=await r,d=await res.json();assert.equal(res.status,200,JSON.stringify(d));return d;};
 await ok(post('/security/resume'));
 assert.equal((await post('/runtime/api/browser-attach')).status,409,'login screen must not be attached');
 // Simulated human signs in via UI (the agent never sees or fills this key).
 await page.locator('#role').selectOption('viewer');await page.locator('#access-key').fill(keys.viewer);await page.getByRole('button',{name:'Sign in'}).click();
 await page.getByRole('link',{name:'Open billing portal'}).click();
 await page.getByRole('heading',{name:'Billing worklist'}).waitFor();
 await ok(post('/runtime/api/browser-attach'));
 assert.equal(controller.status().state,'attached');
 assert.equal(controller.status().authorization,'supervisor-session-bound');
 for(const section of ['filing','claims','coverage','payments'])assert.ok(navigations.includes('/portal/worklist/'+section),'must click visible section '+section);
 assert.ok(navigations.includes('/portal/worklist/claims/all/page/2'),'must visit second page');
 const run=await ok(post('/runtime/api/workload',{workspace,strategy:'portfolio',limit:12}));
 assert.equal(run.kind,'workload_completed');assert.equal(run.queue.length,5);assert.ok(run.queue.every(q=>q.workspace===workspace&&!q.canExecute));assert.equal(run.executions.length,0);assert.equal(run.readiness.localPilot,'verified-read-only-rehearsal');assert.equal(run.readiness.externalAccessAllowed,false);
 assert.equal(run.replica.status,'ready');assert.equal(run.replica.items.length,5);assert.equal(run.replica.externalActions,0);assert.ok(run.replica.items.some(x=>x.workflow==='systemic_issue'&&x.messageDraft.includes('possible upstream issue')));
 assert.ok(run.workflowCycle.rows.every(r=>!r.actions.includes('approve_marker')));
 assert.equal((await post('/runtime/api/execute',{})).status,403);
 await ok(post('/runtime/api/scenario-advance',{stage:0}));
 const next=await ok(post('/runtime/api/scan'));assert.equal(next.scenario.stage,1);assert.equal(next.kind,'completed');assert.equal(next.replica.status,'unavailable');
 assert.equal((await store.read()).lastSourceRevision,'demo-stage-1');
 assert.ok(navigations.includes('/portal/worklist/claims/all'),'must reset known filter');
 assert.ok(navigations.includes('/portal/worklist/claims/all/page/3'),'must visit third revised-layout page');
 await ok(post('/runtime/api/scenario-advance',{stage:1}));
 const moved=await ok(post('/runtime/api/scan'));assert.equal(moved.kind,'completed');
 assert.equal((await store.read()).lastSourceRevision,'demo-stage-2');
 // The paid claim moves out of filing to claim follow-up and a new appointment appears.
 const adapter=controller.adapter();
 assert.equal((await adapter.readRecord('SIM-101')).status,'paid');
 assert.equal((await adapter.readRecord('SIM-114')).kind,'appointment');
 await ok(post('/runtime/api/scenario-advance',{stage:2}));
 const ids=await adapter.listIds();assert.ok(ids.includes('SIM-101')&&ids.includes('SIM-106'),'paid claims must not disappear behind default open filter');
 assert.equal((await adapter.readRecord('SIM-106')).status,'paid');
 // A locally altered, unfamiliar screen must fail closed. Explicit human return
 // and fresh supervisor attachment are required; no automatic guessing.
 await page.getByRole('heading',{level:1}).evaluate(el=>{el.textContent='Unknown screen';});
 await assert.rejects(adapter.readRevision(),/could not be verified/);
 assert.equal(controller.status().state,'blocked');
 await ok(post('/runtime/api/browser-detach'));
 await page.goto(origin+'/portal');
 await ok(post('/runtime/api/browser-attach'));
 assert.equal(controller.status().state,'attached');
 // Revoking the supervisor's arm generation invalidates the existing CDP lease,
 // even if the viewer remains signed in. Re-arm alone must not revive it.
 await ok(post('/security/stop'));assert.equal(controller.status().state,'blocked');
 await ok(post('/security/resume'));assert.equal(controller.status().state,'blocked');
 assert.equal((await post('/runtime/api/browser-attach')).status,409);
 await ok(post('/runtime/api/browser-detach'));await page.goto(origin+'/portal');
 await ok(post('/runtime/api/browser-attach'));assert.equal(controller.status().authorization,'supervisor-session-bound');
 // Revoke only the attached human session. No re-authentication or new page.
 for(const [id,s] of security.sessions)if(s.role==='viewer')security.sessions.delete(id);
 const expired=await ok(post('/runtime/api/scan'));assert.notEqual(expired.kind,'completed');assert.equal(controller.status().state,'blocked');
 assert.equal((await store.read()).lastSourceRevision,'demo-stage-2');
 await ok(post('/runtime/api/browser-detach'));assert.equal(controller.status().state,'waiting');
 console.log('PASS existing signed-in fictional Chromium attachment, all billing sections, paginated and filtered views, explicit recovery, supervisor revocation, write block, session expiry and detach');
}finally{await manual?.close().catch(()=>{});await controller?.close();await new Promise(ok=>server.close(ok));await rm(dir,{recursive:true,force:true});}
