import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RuntimeStore} from '../src/runtime-store.mjs';
import {recordsForStage,stageInfo,revisionFor} from '../src/scenario.mjs';
import {tick,reviewPersisted} from '../src/runtime.mjs';
import {preventiveReport,scopePrevention} from '../src/preventive-intelligence.mjs';
import {runDailyWork} from '../src/daily-workload.mjs';
import {dailyReport} from '../src/operations-report.mjs';
import {makeServer} from '../src/server.mjs';
const at=n=>stageInfo(n).date+'T08:00:00.000Z';
const report=(s,n,options)=>preventiveReport(s,stageInfo(n).date,options);
async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'rcm-prevention-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new RuntimeStore(join(dir,'state.json'));let stage=0,modify=r=>r;
 const adapter={readRevision:async()=>revisionFor(stage),listIds:async()=>recordsForStage(stage).map(r=>r.id),readRecord:async id=>modify(structuredClone(recordsForStage(stage).find(r=>r.id===id))),recordMarker:async()=>assert.fail('unexpected write')};
 const scan=async n=>{stage=n;return (await tick({store,adapter,now:at(n),force:true})).state;};
 return {store,adapter,scan,modify:f=>modify=f};
}
const signal=(p,workspace,kind,reason)=>p.signals.find(s=>s.workspace===workspace&&s.kind===kind&&(!reason||s.reason===reason));
const A='Demo Practice A',B='Demo Practice B';
test('first snapshot detects 9 signals, deduplicates overlapping claim balance and separates unmatched payments',async t=>{
 const s=await setup(t),p=report(await s.scan(0),0);
 assert.equal(p.status,'available');assert.equal(p.baselineRevision,null);assert.equal(p.signals.length,9);assert.equal(p.totals.critical,2);
 assert.equal(p.totals.claimBalance,3790);assert.equal(p.totals.unmatchedPaymentAmount,360);assert.equal(p.totals.claimRecords,7);
 assert.equal(p.totals.flaggedRecords,10);
 assert.equal(signal(p,A,'denial').claimBalance,740);assert.equal(signal(p,A,'appeal').claimBalance,740);
 assert.equal(signal(p,A,'authorization').severity,'critical');assert.equal(signal(p,A,'authorization').claimBalance,0);
 assert.ok(p.signals.every(x=>x.control&&x.verify&&x.owner&&x.requiresReview&&x.execution==='disabled'&&x.priorCount===null));
 assert.match(p.qualification,/not actual revenue leakage/);
});
test('repeated scans do not count new incidents; observed patterns detect a new reason and new record even with flat count',async t=>{
 const s=await setup(t);await s.scan(0);const repeat=report(await s.scan(0),0);assert.equal(repeat.baselineRevision,null);
 const first=report(await s.scan(1),1);assert.equal(signal(first,A,'rejection').pattern,'persistent_observed_signal');assert.deepEqual(signal(first,A,'rejection').newToObservedHistory,[]);
 const emerging=signal(first,B,'rejection','provider_identifier_missing');assert.equal(emerging.pattern,'new_observed_signal');assert.equal(emerging.delta,1);
 const next=report(await s.scan(2),2);assert.equal(signal(next,A,'rejection').pattern,'fewer_current_records');assert.equal(signal(next,A,'rejection').delta,-1);assert.equal(signal(next,A,'aging').pattern,'new_observed_signal');
 const final=report(await s.scan(3),3),sameFamily=signal(final,B,'rejection','provider_identifier_missing');
 assert.equal(sameFamily.delta,0);assert.equal(sameFamily.pattern,'new_records_same_pattern');assert.deepEqual(sameFamily.newToObservedHistory,['SIM-110']);assert.equal(sameFamily.previousDistinctCount,1);
 assert.ok(next.noLongerFlagged.some(x=>x.kind==='reconciliation'&&x.currentSource[0].status==='not_present'&&x.interpretation.includes('not confirmed')));
});
test('skipped observations do not fabricate a baseline; practice isolation applies to signals and totals',async t=>{
 const s=await setup(t);await s.scan(0);const state=await s.scan(3),p=report(state,3,{workspace:B});
 assert.deepEqual(p.observedPriorRevisions,['demo-stage-0']);assert.equal(p.baselineRevision,'demo-stage-0');assert.equal(signal(p,B,'rejection','provider_identifier_missing').pattern,'new_observed_signal');
 assert.ok(p.signals.every(x=>x.workspace===B));assert.ok(p.noLongerFlagged.every(x=>x.workspace===B));assert.ok(p.byWorkspace.every(x=>x.workspace===B));assert.equal(p.totals.claimBalance,1055);
 assert.throws(()=>scopePrevention(p,'real client'),/Invalid preventive workspace/);
});
test('reviewed status does not make source risks disappear; expired date and aging threshold are illustrative',async t=>{
 const s=await setup(t),state=await s.scan(0),task=state.work.tasks.find(x=>x.id==='TASK-SIM-101');
 const token=state.work.audit.findLast(e=>e.taskId===task.id&&e.event==='proposal_created').id;
 const reviewed=await reviewPersisted(s.store,task.id,'Demo supervisor','approve','Reviewed fictional source',at(0),token);
 assert.ok(signal(report(reviewed,0),A,'filing').recordIds.includes('SIM-101'));
 const later=preventiveReport(reviewed,'2027-01-05');assert.equal(signal(later,A,'filing').deadlines[0].days,-3);assert.equal(signal(later,A,'filing').severity,'critical');
 assert.equal(signal(later,A,'aging'),undefined,'elapsed clock alone cannot invent updated source age');
});
test('incomplete, stale, legacy and same-revision noncanonical source hold preventive surveillance',async t=>{
 const s=await setup(t),state=await s.scan(0);
 for(const candidate of [{...state,lastSourceObservation:undefined},{...state,active:{status:'running'}},{...state,work:{...state.work,tasks:state.work.tasks.slice(1)}}])assert.equal(report(candidate,0).status,'source_hold');
 assert.equal(report(state,0,{sourceStale:true}).totals,null);
 s.modify(r=>r.id==='SIM-111'?{...r,balance:123}:r);
 const drift=await s.scan(0);assert.equal(drift.lastSourceObservation,null);assert.equal(report(drift,0).status,'source_hold','changed paid record is not in task queue, so verify whole scan');
 assert.equal(drift.experienceObservations.length,1,'old exact observation persists only as history');
 s.modify(r=>r);const restored=await s.scan(0);assert.equal(report(restored,0).status,'available');
});
test('scoped workload preserves preventive handoff and export filters historical and current signals',async t=>{
 const s=await setup(t);await s.scan(0);const run=await runDailyWork({store:s.store,adapter:s.adapter,now:at(0)});
 assert.equal(run.kind,'workload_completed');assert.equal(run.report.prevention.status,'available');assert.equal(run.report.prevention.totals.claimBalance,3790);
 const scoped=dailyReport(run.state,stageInfo(0).date,at(0),B);assert.equal(scoped.currentPrevention.workspace,B);assert.equal(scoped.workloadHandoffs[0].prevention.workspace,B);
 assert.ok(scoped.workloadHandoffs[0].prevention.signals.every(x=>x.workspace===B));assert.equal(scoped.currentPrevention.totals.claimBalance,300);assert.equal(scoped.currentPrevention.totals.unmatchedPaymentAmount,360);
 assert.equal(dailyReport(run.state,stageInfo(0).date,at(0),A,{sourceRevision:'demo-stage-1'}).currentPrevention.status,'source_hold');
});
test('runtime status hides previous preventive report after scenario advances until verified scan',async t=>{
 const s=await setup(t);await s.scan(0);const server=makeServer({store:s.store,scenarioMode:true});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>server.close(ok)));
 const o='http://127.0.0.1:'+server.address().port,post=(path,data)=>fetch(o+'/runtime/api/'+path,{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body:JSON.stringify(data)});
 const r=await (await post('scenario-advance',{stage:0})).json();assert.equal(r.prevention.status,'source_hold');assert.deepEqual(r.prevention.signals,[]);
 const fresh=await (await post('scan',{})).json();assert.equal(fresh.prevention.status,'available');assert.equal(fresh.prevention.baselineRevision,'demo-stage-0');
});
