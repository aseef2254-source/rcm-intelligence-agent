import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {runDailyWork} from '../src/daily-workload.mjs';
import {recordsForStage,revisionFor} from '../src/scenario.mjs';
import {workflowCycle,applyWorkflowDecision,scopeWorkflowCycle} from '../src/workflow-cycle.mjs';
import {recoverExecution} from '../src/execution.mjs';
import {dailyReport} from '../src/operations-report.mjs';
import {tick} from '../src/runtime.mjs';
import {makeServer} from '../src/server.mjs';
const NOW='2027-01-01T08:00:00.000Z',DAY=NOW.slice(0,10);
async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'guided-cycle-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'state.json'));let stage=0,writes=0;const receipts=new Map();
 const adapter={readRevision:async()=>revisionFor(stage),listIds:async()=>recordsForStage(stage).map(r=>r.id),readRecord:async id=>structuredClone(recordsForStage(stage).find(r=>r.id===id)),readReceipt:async id=>receipts.get(id)||null,recordMarker:async command=>{writes++;const receipt={...command,synthetic:true,result:'marker_recorded',recordedAt:NOW};receipts.set(command.operationId,receipt);return receipt;}};
 return {store,adapter,receipts,setStage:v=>stage=v,writes:()=>writes};
}
const prepare=s=>runDailyWork({...s,now:NOW,strategy:'portfolio'});
const find=(state,id,day=DAY)=>workflowCycle(state,day).rows.find(r=>r.taskId===id);
const choose=(state,decision)=>workflowCycle(state,DAY).rows.find(r=>r.actions.includes(decision));
const act=(s,p,decision,now=NOW)=>applyWorkflowDecision({...s,id:p.taskId,token:p.token,decision,note:'Approved fictional investigation only',now});
test('managed shift prepares cases without external writes, guided marker remains under monitoring after verified receipt',async t=>{
 const s=await setup(t);const scan=await tick({...s,now:NOW,force:true});assert.equal(find(scan.state,'TASK-SIM-101').lane,'investigation_pending');
 const prepared=await prepare(s),p=find(prepared.state,'TASK-SIM-101');assert.equal(p.lane,'review_ready');assert.ok(p.actions.includes('approve_marker'));assert.equal(s.writes(),0);
 const done=await act(s,p,'approve_marker');assert.equal(done.kind,'execution_verified');assert.equal(s.writes(),1);
 const reopenedStore=new RuntimeStore(s.store.path),packet=find(await reopenedStore.read(),p.taskId);
 assert.equal(packet.lane,'marker_verified');assert.ok(packet.monitoring.due);assert.equal(packet.policyStatus,'unverified');assert.deepEqual(packet.actions,[]);
 await assert.rejects(act(s,p,'approve_marker'),/Stale or ineligible/);assert.equal(s.writes(),1);
 assert.deepEqual(await s.adapter.readRecord('SIM-101'),recordsForStage(0)[0]);
});
test('multi-record guided review cannot write marker; returned work receives real internal reminder',async t=>{
 const s=await setup(t),r=await prepare(s);
 const group=workflowCycle(r.state,DAY).rows.find(x=>x.type==='systemic_issue'&&x.lane==='review_ready');assert.ok(group);assert.ok(!group.actions.includes('approve_marker'));
 await assert.rejects(act(s,group,'approve_marker'),/ineligible/);
 const approved=await act(s,group,'approve_review');assert.equal(find(approved.state,group.taskId).lane,'reviewed_only');
 const other=find(approved.state,'TASK-SIM-106');assert.ok(other.actions.includes('return'));
 const returned=await act(s,other,'return');const caseRow=find(returned.state,other.taskId);
 assert.equal(caseRow.lane,'wait_for_evidence');assert.ok(caseRow.followup.due);assert.equal(s.writes(),0);
 s.setStage(1);const fresh=await runDailyWork({...s,now:'2027-01-02T08:00:00Z',strategy:'portfolio'});
 const changed=find(fresh.state,other.taskId,'2027-01-02');assert.equal(changed.reopened,true);assert.notEqual(changed.generation,caseRow.generation);assert.equal(changed.followup,null);
});
test('stale revision, altered evidence, unsupported decision and changed day reject before intent',async t=>{
 const s=await setup(t),r=await prepare(s),p=choose(r.state,'approve_marker');
 await assert.rejects(act(s,p,'approve_marker','2027-01-02T08:00:00Z'),/Stale/);
 const original=s.adapter.readRecord;s.adapter.readRecord=async id=>({...await original(id),balance:999999});
 await assert.rejects(act(s,p,'approve_marker'),/Stale workflow source evidence/);s.adapter.readRecord=original;
 s.setStage(1);await assert.rejects(act(s,p,'approve_marker'),/Stale workflow source revision/);
 assert.equal(s.writes(),0);assert.equal((await s.store.read()).executions,undefined);
});
test('uncertain result holds case; exact receipt recovery does not repeat work',async t=>{
 const s=await setup(t),r=await prepare(s),p=choose(r.state,'approve_marker'),original=s.adapter.recordMarker;
 s.adapter.recordMarker=async c=>{await original(c);throw Error('lost response');};
 const result=await act(s,p,'approve_marker');assert.equal(result.kind,'execution_uncertain');const held=find(result.state,p.taskId);assert.equal(held.lane,'receipt_review');assert.deepEqual(held.actions,[]);
 await assert.rejects(act(s,p,'approve_marker'),/Stale/);
 const recovered=await recoverExecution({...s,operationId:held.operationId,mode:'verify',now:NOW});assert.equal(find(recovered.state,p.taskId).lane,'marker_verified');assert.equal(s.writes(),1);
});
test('scoped reporting retains retired history without representing payment or recovery',async t=>{
 const s=await setup(t),r=await prepare(s);await act(s,find(r.state,'TASK-SIM-101'),'approve_marker');
 s.setStage(2);const next=await runDailyWork({...s,now:'2027-01-04T08:00:00Z',strategy:'portfolio'});
 const cycle=workflowCycle(next.state,'2027-01-04');const retired=cycle.rows.find(x=>x.taskId==='TASK-SIM-101');assert.equal(retired.lane,'source_retired');assert.match(retired.reason,/does not establish/);
 const b=scopeWorkflowCycle(cycle,'Demo Practice B');assert.ok(b.rows.every(x=>x.workspace==='Demo Practice B'));
 const report=dailyReport(next.state,'2027-01-04','2027-01-04T08:00:00Z','Demo Practice B');assert.deepEqual(report.currentWorkflowCycle,b);
 assert.equal(workflowCycle(next.state,'2027-01-04',{sourceStale:true}).rows.filter(x=>x.actions.length).length,0);
});
test('guided action API rejects arbitrary writes and requires correct token',async t=>{
 const s=await setup(t);const server=makeServer({store:s.store,adapterFor:()=>s.adapter,now:()=>NOW});await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>server.close(ok)));
 const o='http://127.0.0.1:'+server.address().port,post=(path,data,origin=o)=>fetch(o+'/runtime/api/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)});
 const ready=await(await post('workload',{strategy:'portfolio'})).json(),p=ready.workflowCycle.rows.find(x=>x.actions.includes('approve_marker'));
 const data={id:p.taskId,token:p.token,decision:'approve_marker',note:'Fictional review'};
 assert.equal((await post('workflow-decision',data,'https://example.com')).status,403);
 assert.equal((await post('workflow-decision',{...data,decision:'submit_claim'})).status,400);
 assert.equal((await post('workflow-decision',{...data,token:'0'.repeat(64)})).status,409);
 const good=await(await post('workflow-decision',data)).json();assert.equal(good.kind,'execution_verified');assert.equal(s.writes(),1);
 assert.equal((await post('workflow-decision',data)).status,409);
});
