import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore,emptyRuntime} from '../src/runtime-store.mjs';
import {reconcileWork,tick,reviewPersisted,reschedulePersisted} from '../src/runtime.mjs';
import {PORTAL_RECORDS} from '../src/portal-data.mjs';
import {summarize} from '../src/monitor.mjs';
import {followupWindow,ensureFollowups,rescheduleFollowup,taskMemory} from '../src/followup.mjs';
import {dailyReport} from '../src/operations-report.mjs';
const NOW='2027-01-01T08:00:00.000Z', LATER='2027-01-04T08:00:00.000Z';
const initial=()=>reconcileWork(emptyRuntime().work,PORTAL_RECORDS,NOW.slice(0,10),NOW);
const adapter=records=>({listIds:async()=>records.map(r=>r.id),readRecord:async id=>records.find(r=>r.id===id)});
async function setup(t){const dir=await mkdtemp(join(tmpdir(),'rcm-followup-'));t.after(()=>rm(dir,{recursive:true,force:true}));return new RuntimeStore(join(dir,'state.json'));}
test('blocked source receives exactly one durable reminder; repeat scans never reset its date',()=>{
 let work=initial();const blocked=work.tasks.find(t=>t.blocked);
 assert.equal(blocked.followup.reason,'blocked_source');assert.equal(blocked.followup.due,'2027-01-03');
 for(let i=0;i<3;i++)work=reconcileWork(work,PORTAL_RECORDS,LATER.slice(0,10),LATER);
 assert.equal(work.tasks.find(t=>t.id===blocked.id).followup.due,blocked.followup.due);
 assert.equal(work.audit.filter(e=>e.event==='followup_scheduled'&&e.taskId===blocked.id).length,1);
});
test('due reminders raise operational priority without proposing blocked work or changing source deadline',()=>{
 const work=initial(),state={...emptyRuntime(),work};const blocked=work.tasks.find(t=>t.blocked);
 const s=summarize(state,LATER);
 const task=s.queue.find(t=>t.id===blocked.id);
 assert.equal(task.memory.followup.state,'overdue');assert.equal(task.priority,'P1');assert.equal(task.deadline,blocked.deadline);assert.notEqual(task.status,'proposed');
 assert.ok(s.alerts.some(a=>a.id==='followup:'+task.id));assert.equal(s.stats.followupsDue,1);
 assert.equal(dailyReport(state,'2027-01-04',LATER).currentBacklog.followupsDue,1);
});
test('internal reminder date cannot exceed source deadline; expired deadlines cannot be deferred',()=>{
 assert.deepEqual(followupWindow({deadline:'2027-01-02'},'2027-01-01'),{min:'2027-01-01',max:'2027-01-02',defaultDate:'2027-01-02'});
 assert.equal(followupWindow({deadline:'2026-12-31'},'2027-01-01').max,'2027-01-01');
 assert.equal(followupWindow({},'2027-01-01').max,'2027-01-31');
});
test('returned work survives restart with history, reschedule token, and no duplicate proposal',async t=>{
 const store=await setup(t);
 await tick({store,adapter:adapter(PORTAL_RECORDS),force:true,now:NOW});
 const id='TASK-SIM-101';
 await reviewPersisted(store,id,'Demo supervisor','return','Await fictional response.',NOW);
 const reopened=new RuntimeStore(store.path);
 let state=await reopened.read(),task=state.work.tasks.find(t=>t.id===id);
 assert.equal(task.followup.reason,'review_returned');assert.equal(taskMemory(task,state.work.audit,'2027-01-01').lastReview.note,'Await fictional response.');
 const token=task.followup.token;
 // The example may be deadline-constrained: move to today, never past the source deadline.
 await reschedulePersisted(reopened,id,'2027-01-01','Earlier internal review.',token,NOW);
 await assert.rejects(reschedulePersisted(reopened,id,'2027-01-02','Stale change.',token,NOW),/Stale follow-up/);
 await tick({store:reopened,adapter:adapter(PORTAL_RECORDS),force:true,now:LATER});
 state=await reopened.read();task=state.work.tasks.find(t=>t.id===id);
 assert.equal(task.followup.due,'2027-01-01');assert.equal(task.status,'awaiting_followup');assert.equal(taskMemory(task,state.work.audit,'2027-01-04').proposalCount,1);
});
test('changed source closes old reminder; historical review marked as prior evidence',async t=>{
 const store=await setup(t);await tick({store,adapter:adapter(PORTAL_RECORDS),force:true,now:NOW});
 await reviewPersisted(store,'TASK-SIM-101','Demo supervisor','return','Old evidence.',NOW);
 const changed=PORTAL_RECORDS.map(r=>r.id==='SIM-101'?{...r,balance:r.balance+1}:r);
 await tick({store,adapter:adapter(changed),force:true,now:LATER});
 const state=await store.read(),task=state.work.tasks.find(t=>t.id==='TASK-SIM-101');
 assert.equal(task.status,'proposed');assert.equal(task.followup,undefined);
 assert.ok(state.work.audit.some(e=>e.taskId===task.id&&e.event==='followup_closed'&&e.reason==='source evidence changed'));
 assert.equal(taskMemory(task,state.work.audit,'2027-01-04').lastReview.priorEvidence,true);
});
test('retired blocked source closes reminder but retains history',()=>{
 const work=initial();const blocked=work.tasks.find(t=>t.blocked);const ids=blocked.evidence.map(e=>e.recordId);
 const next=reconcileWork(work,PORTAL_RECORDS.filter(r=>!ids.includes(r.id)),LATER.slice(0,10),LATER);
 assert.ok(!next.tasks.some(t=>t.id===blocked.id));assert.ok(next.audit.some(e=>e.taskId===blocked.id&&e.event==='followup_closed'&&e.reason==='source retired'));
});
test('legacy snapshot gets missing reminder once; invalid dates and no-op updates rejected',()=>{
 const original=initial();const blocked=original.tasks.find(t=>t.blocked);const old={...original,tasks:original.tasks.map(t=>{const {followup,...rest}=t;return rest;}),audit:original.audit.filter(e=>e.event!=='followup_scheduled').map((e,i)=>({...e,id:i+1}))};
 const upgraded=ensureFollowups(old,NOW);const task=upgraded.tasks.find(t=>t.id===blocked.id);
 assert.equal(ensureFollowups(upgraded,NOW).audit.length,upgraded.audit.length);
 for(const date of ['2027-02-30','2026-12-31','2027-03-01',task.followup.due])assert.throws(()=>rescheduleFollowup(upgraded,task.id,date,'Synthetic reason',task.followup.token,NOW),/Invalid follow-up date/);
});
test('corrupt reminder token cannot silently load from disk',async t=>{
 const store=await setup(t);const work=initial();const task=work.tasks.find(t=>t.followup);task.followup.token=999999;
 await assert.rejects(store.write({...emptyRuntime(),work}),/Invalid follow-up snapshot/);
});
