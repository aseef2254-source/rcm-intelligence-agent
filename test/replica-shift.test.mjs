import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {scopedRecords} from '../src/client-scope.mjs';
import {runDailyWork} from '../src/daily-workload.mjs';
import {replicaShift} from '../src/replica-shift.mjs';
import {reviewPersisted} from '../src/runtime.mjs';
const day='2027-01-01',now=day+'T08:00:00.000Z';
async function setup(t,workspace,limit=12){
 const dir=await mkdtemp(join(tmpdir(),'rcm-replica-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'state.json'),{workspace}),records=scopedRecords(0,workspace);
 const adapter={readRevision:async()=>'demo-stage-0',listIds:async()=>records.map(r=>r.id),readRecord:async id=>structuredClone(records.find(r=>r.id===id)),recordMarker:()=>assert.fail('no write')};
 const r=await runDailyWork({store,adapter,workspace,now,strategy:'portfolio',limit});
 return {store,state:r.state,opts:{workspace,transport:'attached-readonly',armed:true}};
}
test('replica handoff follows priorities and uses only scoped source evidence, drafts never sent',async t=>{
 const {state,opts}=await setup(t,'Demo Practice A');
 const report=replicaShift(state,day,opts);assert.equal(report.status,'ready');assert.equal(report.items.length,5);assert.equal(report.urgent,2);assert.equal(report.externalActions,0);
 assert.deepEqual(report.items.map(x=>x.priority),report.items.map(x=>x.priority).sort());
 const group=report.items.find(x=>x.workflow==='systemic_issue');
 assert.deepEqual(group.recordIds,['SIM-103','SIM-104','SIM-105']);
 assert.match(group.messageDraft,/possible upstream issue/);
 assert.ok(report.items.every(x=>x.note.includes('No external action taken.')&&x.recordIds.every(id=>/^SIM-10[1-7]$/.test(id))));
 assert.equal(state.executions?.length??0,0);
});
test('documentation and reconciliation handoffs are distinct, missing clinical fields never invented',async t=>{
 const {state,opts}=await setup(t,'Demo Practice B');
 const report=replicaShift(state,day,opts);assert.equal(report.status,'ready');
 const doc=report.items.find(x=>x.workflow==='missing_documentation');
 assert.equal(doc.owner,'Authorized documentation owner');assert.match(doc.messageDraft,/Keep billing on hold/);assert.ok(doc.sourceFacts.some(x=>x.includes('signature present = no')));
 const payment=report.items.find(x=>x.workflow==='reconciliation');assert.match(payment.messageDraft,/duplicates, reversals/);assert.match(payment.sourceFacts[0],/DEMO-EFT-01/);
});
test('stale, partial, wrong-scope or non-browser workdays suppress all drafts',async t=>{
 const {state,opts}=await setup(t,'Demo Practice A',1);
 for(const change of [{sourceStale:true},{armed:false},{transport:'local-api'},{workspace:'Demo Practice B'}])assert.equal(replicaShift(state,day,{...opts,...change}).status,'unavailable');
 assert.equal(replicaShift(state,'2027-01-02',opts).items.length,0);
 const broken=structuredClone(state);broken.workloadRuns.at(-1).status='partial';assert.equal(replicaShift(broken,day,opts).items.length,0);
 const wrong=structuredClone(state);wrong.workloadRuns.at(-1).rows[0].workspace='Demo Practice B';assert.equal(replicaShift(wrong,day,opts).items.length,0);
 assert.ok(replicaShift(state,day,opts).items.filter(x=>x.workPerformed==='deferred_limit').every(x=>x.messageDraft===null));
});
test('returning a case to follow-up suppresses repeated outbound draft',async t=>{
 const {store,state,opts}=await setup(t,'Demo Practice A');
 const task=state.work.tasks.find(r=>r.status==='proposed'&&r.type==='ar_followup');
 await reviewPersisted(store,task.id,'Demo supervisor','return','Wait for new evidence',now);
 const report=replicaShift(await store.read(),day,opts),item=report.items.find(x=>x.taskId===task.id);
 assert.equal(report.status,'ready');assert.equal(item.messageDraft,null);assert.equal(item.hold,true);
});
