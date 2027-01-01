import test from 'node:test';
import assert from 'node:assert/strict';
import {PORTAL_RECORDS} from '../src/portal-data.mjs';
import {discover,discoverAndScan,validateRecord} from '../src/discovery.mjs';
import {HttpPortalAdapter,BrowserPortalAdapter,readWorklist,simulatorOrigin} from '../src/portal-adapter.mjs';
import {makeServer} from '../src/server.mjs';
import {prioritize,propose,createState} from '../src/engine.mjs';

test('raw portal records generate work; paid record skipped; grouping never crosses workspaces',()=>{
 const tasks=discover(PORTAL_RECORDS);
 assert.equal(tasks.length,9);
 const group=tasks.find(t=>t.type==='systemic_issue');
 assert.equal(group.affected,3);assert.equal(group.exposure,950);assert.equal(group.workspace,'Demo Practice A');
 assert.ok(group.evidence.every(e=>e.fields.workspace==='Demo Practice A'));
 assert.ok(tasks.some(t=>t.evidence[0].recordId==='SIM-112'&&t.workspace==='Demo Practice B'));
 assert.ok(!tasks.some(t=>t.evidence.some(e=>e.recordId==='SIM-111')));
 assert.equal(tasks.reduce((s,t)=>s+t.exposure,0),PORTAL_RECORDS.reduce((s,r)=>s+r.balance,0));
});
test('discover and scan prioritize actual source deadlines and preserve blocked work',()=>{
 const {state,queue}=discoverAndScan(PORTAL_RECORDS,'2027-01-01');
 assert.equal(queue[0].priority,'P0');assert.equal(queue[1].priority,'P0');
 const blocked=state.tasks.find(t=>t.type==='missing_documentation');assert.equal(blocked.status,'open');
 assert.equal(state.audit.length,8);assert.equal(queue.find(t=>t.type==='systemic_issue').priority,'P1');assert.throws(()=>propose(state,blocked.id,'2027-01-01'));
});
test('urgent grouped rejection remains critical and preserves earliest source deadline',()=>{
 const records=PORTAL_RECORDS.filter(r=>['SIM-103','SIM-104'].includes(r.id)).map((r,i)=>({...r,filingDeadline:i?'2027-01-02':'2027-01-08'}));
 const group=discover(records)[0];assert.equal(group.deadline,'2027-01-02');assert.equal(prioritize(group,'2027-01-01').priority,'P0');
});
test('reject non-synthetic, unexpected fields, invalid dates and duplicate source records',()=>{
 assert.throws(()=>validateRecord({...PORTAL_RECORDS[0],synthetic:false}));
 assert.throws(()=>validateRecord({...PORTAL_RECORDS[0],patientName:'x'}));
 assert.throws(()=>validateRecord({...PORTAL_RECORDS[0],filingDeadline:'2027-02-30'}));
 assert.throws(()=>discover([PORTAL_RECORDS[0],PORTAL_RECORDS[0]]));
});
test('adapter rejects any non-loopback origin, credentials, path, or HTTPS',()=>{
 for(const url of ['https://example.com','http://localhost:4173','http://127.0.0.1:4173/admin','http://x@y.invalid:4173','https://127.0.0.1:4173'])assert.throws(()=>simulatorOrigin(url));
 assert.equal(simulatorOrigin('http://127.0.0.1:4173'),'http://127.0.0.1:4173');
});
test('HTTP integration: worklist, record details, read-only methods, and HTML source links',async()=>{
 const server=makeServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 try{
  const origin='http://127.0.0.1:'+server.address().port;
  const adapter=new HttpPortalAdapter(origin);
  const records=await readWorklist(adapter);
  assert.deepEqual(records,PORTAL_RECORDS);
  const portal=await fetch(origin+'/portal');assert.equal(portal.status,200);assert.match(await portal.text(),/data-record-id/);
  const detail=await fetch(origin+'/portal/record/SIM-101');assert.match(await detail.text(),/data-synthetic-record/);
  const write=await fetch(origin+'/portal/api/records/SIM-101',{method:'POST'});assert.equal(write.status,405);
  assert.equal((await fetch(origin+'/portal/api/records/SIM-999')).status,404);
  const page=await fetch(origin+'/');assert.match(await page.text(),/Discover &amp; scan/);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test('browser adapter contract: follows worklist links and reads matching visible record panel',async()=>{
 let current='';
 const page={goto:async url=>{current=url},url:()=>current,
  getByText:()=>({count:async()=>1}),
  locator:s=>s==='a[data-record-id]'?{allTextContents:async()=>['SIM-101']}:{textContent:async()=>JSON.stringify(PORTAL_RECORDS[0])}};
 const adapter=new BrowserPortalAdapter('http://127.0.0.1:4173',page);
 assert.deepEqual(await readWorklist(adapter),[PORTAL_RECORDS[0]]);
 assert.equal(current,'http://127.0.0.1:4173/portal/record/SIM-101');
});
test('browser adapter rejects navigation away from approved simulator',async()=>{
 const page={goto:async()=>{},url:()=> 'https://example.com'};
 await assert.rejects(new BrowserPortalAdapter('http://127.0.0.1:4173',page).listIds(),/Unexpected navigation/);
});
test('readWorklist rejects wrong or duplicate identity',async()=>{
 await assert.rejects(readWorklist({listIds:async()=>['SIM-101','SIM-101']}),/Duplicate/);
 await assert.rejects(readWorklist({listIds:async()=>['SIM-101'],readRecord:async()=>PORTAL_RECORDS[1]}),/identity mismatch/);
});
