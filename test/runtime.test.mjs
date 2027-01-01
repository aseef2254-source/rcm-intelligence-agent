import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {configureSchedule,tick,retryFailed,reviewPersisted} from '../src/runtime.mjs';
import {PORTAL_RECORDS} from '../src/portal-data.mjs';
const NOW='2027-01-01T08:00:00Z', LATER='2027-01-01T08:05:00Z';
const fixtureAdapter=(records=PORTAL_RECORDS)=>{
 const reads=[];
 return {reads,listIds:async()=>records.map(r=>r.id),readRecord:async id=>{reads.push(id);return structuredClone(records.find(r=>r.id===id))}};
};
async function setup(t){const dir=await mkdtemp(join(tmpdir(),'rcm-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));return new RuntimeStore(join(dir,'state.json'));}
test('checkpoint resumes from disk in a new store instance without repeating completed record reads',async t=>{
 const store=await setup(t),adapter=fixtureAdapter();
 const first=await tick({store,adapter,force:true,now:NOW,maxReads:4});
 assert.equal(first.kind,'checkpointed');assert.equal(first.read,4);assert.equal(first.state.work.tasks.length,0);
 const reloaded=new RuntimeStore(store.path),second=await tick({store:reloaded,adapter,now:LATER});
 assert.equal(second.kind,'completed');assert.equal(second.run.id,first.runId);
 assert.equal(second.state.work.tasks.length,9);assert.equal(adapter.reads.length,12);assert.equal(new Set(adapter.reads).size,12);
 assert.equal((await reloaded.read()).active,null);
});
test('schedule persists, runs once when due, then prevents back-to-back duplicate scans',async t=>{
 const store=await setup(t),adapter=fixtureAdapter();
 await store.write(configureSchedule(await store.read(),300000,NOW));
 assert.equal((await tick({store,adapter,now:NOW})).kind,'completed');
 assert.equal((await tick({store,adapter,now:'2027-01-01T08:01:00Z'})).kind,'not_due');
 assert.equal((await tick({store,adapter,now:LATER})).kind,'completed');
 const state=await store.read();assert.equal(state.runs.length,2);assert.equal(state.schedule.nextRunAt,'2027-01-01T08:10:00.000Z');
 assert.equal(state.work.audit.filter(x=>x.event==='proposal_created').length,8);
});
test('reviewed tasks are preserved across scans; changed source evidence reopens exactly the changed task',async t=>{
 const store=await setup(t);
 await tick({store,adapter:fixtureAdapter(),force:true,now:NOW});
 await reviewPersisted(store,'TASK-SIM-101','Demo supervisor','approve','Reviewed fictional evidence.',NOW);
 await tick({store,adapter:fixtureAdapter(),force:true,now:LATER});
 let state=await store.read();assert.equal(state.work.tasks.find(t=>t.id==='TASK-SIM-101').status,'reviewed');
 assert.equal(state.work.audit.filter(a=>a.taskId==='TASK-SIM-101'&&a.event==='proposal_created').length,1);
 const updated=PORTAL_RECORDS.map(r=>r.id==='SIM-101'?{...r,balance:1700}:r);
 await tick({store,adapter:fixtureAdapter(updated),force:true,now:LATER});
 state=await store.read();assert.equal(state.work.tasks.find(t=>t.id==='TASK-SIM-101').status,'proposed');
 assert.equal(state.work.audit.filter(a=>a.taskId==='TASK-SIM-101'&&a.event==='source_changed').length,1);
 assert.equal(state.work.audit.filter(a=>a.taskId==='TASK-SIM-101'&&a.event==='proposal_created').length,2);
});
test('returned recommendation waits for new evidence rather than repeated automated rework',async t=>{
 const store=await setup(t);
 await tick({store,adapter:fixtureAdapter(),force:true,now:NOW});
 await reviewPersisted(store,'TASK-SIM-101','Demo supervisor','return','Need new synthetic evidence.',NOW);
 await tick({store,adapter:fixtureAdapter(),force:true,now:LATER});
 const state=await store.read();
 assert.equal(state.work.tasks.find(t=>t.id==='TASK-SIM-101').status,'awaiting_followup');
 assert.equal(state.work.audit.filter(a=>a.taskId==='TASK-SIM-101'&&a.event==='proposal_created').length,1);
});
test('transient read failure preserves previous completed work and partial progress; retry waits for its deadline',async t=>{
 const store=await setup(t);await tick({store,adapter:fixtureAdapter(),force:true,now:NOW});
 const good=fixtureAdapter();let fail=true;
 const unstable={...good,readRecord:async id=>{if(id==='SIM-104'&&fail)throw Error('temporary');return good.readRecord(id)}};
 const r=await tick({store,adapter:unstable,force:true,now:LATER});
 assert.equal(r.kind,'retry_wait');assert.equal(r.read,3);
 assert.equal(r.state.work.tasks.length,9);assert.equal(r.state.active.records.length,3);
 assert.equal((await tick({store,adapter:unstable,now:'2027-01-01T08:05:30Z'})).kind,'waiting_retry');
 fail=false;assert.equal((await tick({store,adapter:unstable,now:'2027-01-01T08:06:00Z'})).kind,'completed');
 assert.equal(good.reads.length,12);
});
test('retries are bounded; failed run requires explicit reset and starts a fresh snapshot',async t=>{
 const store=await setup(t),broken={listIds:async()=>{throw Error('unavailable')}};
 assert.equal((await tick({store,adapter:broken,now:NOW,force:true,maxAttempts:2})).kind,'retry_wait');
 const failed=await tick({store,adapter:broken,now:LATER,force:true,maxAttempts:2});
 assert.equal(failed.kind,'failed');
 assert.equal((await tick({store,adapter:fixtureAdapter(),now:LATER,force:true})).kind,'failed');
 const reset=await retryFailed(store,LATER);assert.notEqual(reset.active.id,failed.runId);assert.equal(reset.runs.at(-1).status,'abandoned');
 assert.equal((await tick({store,adapter:fixtureAdapter(),now:LATER})).kind,'completed');
});
test('source worklist changed during collection: reject inconsistent snapshot and restart',async t=>{
 const store=await setup(t),adapter=fixtureAdapter();let calls=0;
 const moving={...adapter,listIds:async()=>{calls++;return calls===2?PORTAL_RECORDS.slice(1).map(r=>r.id):PORTAL_RECORDS.map(r=>r.id)}};
 const r=await tick({store,adapter:moving,now:NOW,force:true});
 assert.equal(r.kind,'retry_wait');assert.equal(r.state.work.tasks.length,0);
 assert.equal(r.state.active.phase,'list');assert.equal(r.state.active.records.length,0);
 assert.equal((await tick({store,adapter,now:LATER})).kind,'completed');
});
test('retire missing records only after full successful source scan, preserve audit evidence',async t=>{
 const store=await setup(t);await tick({store,adapter:fixtureAdapter(),now:NOW,force:true});
 const r=await tick({store,adapter:fixtureAdapter(PORTAL_RECORDS.filter(r=>r.id!=='SIM-107')),now:LATER,force:true});
 assert.ok(!r.state.work.tasks.some(t=>t.id==='TASK-SIM-107'));assert.ok(r.state.work.audit.some(a=>a.event==='source_retired'&&a.taskId==='TASK-SIM-107'));
});
test('concurrent worker is locked out; live process lock cannot be evicted',async t=>{
 const store=await setup(t);
 await store.exclusive(async()=>{
  await assert.rejects(tick({store,adapter:fixtureAdapter(),force:true,now:NOW}),/locked/);
  await assert.rejects(store.recoverLock(),/still active/);
 });
 assert.equal(await store.recoverLock(),false);
});
test('invalid runtime snapshot fails closed instead of silently losing recorded data',async t=>{
 const store=await setup(t);await writeFile(store.path,'{broken JSON');
 await assert.rejects(store.read());await assert.rejects(tick({store,adapter:fixtureAdapter(),force:true,now:NOW}));
});
test('abrupt process exit leaves recoverable lock and resumes from persisted progress', {timeout:10000}, async t=>{
 const {spawn}=await import('node:child_process');
 const {once}=await import('node:events');
 const store=await setup(t);
 const childCode=`
   import {RuntimeStore} from './src/runtime-store.mjs';
   import {tick} from './src/runtime.mjs';
   import {PORTAL_RECORDS} from './src/portal-data.mjs';
   const store=new RuntimeStore(process.argv[1]);
   let count=0;
   await tick({store,force:true,now:'2027-01-01T08:00:00Z',adapter:{
    listIds:async()=>PORTAL_RECORDS.map(r=>r.id),
    readRecord:async id=>{count++; if(count===5){console.log('checkpoint-ready');await new Promise(resolve=>setTimeout(resolve,60000));}return PORTAL_RECORDS.find(r=>r.id===id);}
   }});
 `;
 const child=spawn(process.execPath,['--input-type=module','-e',childCode,store.path],{cwd:new URL('..',import.meta.url),stdio:['ignore','pipe','pipe']});
 t.after(()=>{if(child.exitCode===null)child.kill('SIGKILL');});
 const closed=once(child,'exit');
 await new Promise((resolve,reject)=>{
  let out='',err='';
  child.stdout.on('data',b=>{out+=b;if(out.includes('checkpoint-ready'))resolve();});
  child.stderr.on('data',b=>{err+=b});
  child.once('error',reject);child.once('exit',code=>reject(Error('Child exited early: '+code+' '+err)));
 });
 child.kill('SIGKILL');await closed;
 assert.equal((await store.read()).active.records.length,4);
 assert.equal(await store.recoverLock(),true);
 const adapter=fixtureAdapter();
 const resumed=await tick({store,adapter,now:LATER});assert.equal(resumed.kind,'completed');assert.equal(adapter.reads.length,8);
});
