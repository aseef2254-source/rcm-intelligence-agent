import test from 'node:test';
import assert from 'node:assert/strict';
import {createPracticePortal,runPracticeShift} from '../src/practice-shift.mjs';
import {discoverAndScan} from '../src/discovery.mjs';
import {stageInfo} from '../src/scenario.mjs';
const setup=(stage=0)=>{const portal=createPracticePortal(stage),before=portal.snapshot(),work=discoverAndScan(before,stageInfo(stage).date).state;return {portal,work,stage,before}};
test('shift ranks work, reopens evidence, records verified internal markers, keeps all claims unchanged and clinical decisions pending',()=>{
 const s=setup(),before=structuredClone(s.work),r=runPracticeShift(s);
 assert.equal(r.processed,9);assert.equal(r.items[0].taskId,'TASK-SIM-101');assert.equal(r.items[0].priority,'P0');assert.equal(r.items[0].status,'marker_verified');assert.ok(r.items.some(i=>i.status==='blocked'));assert.ok(r.items.some(i=>i.taskId.startsWith('GROUP-')&&i.status==='review_required'));assert.equal(s.portal.markers().length,7);assert.deepEqual(s.portal.snapshot(),s.before);assert.deepEqual(s.work,before);
});
test('repeat is idempotent, workspaces isolated and max task limit enforced',()=>{
 const s=setup(),r=runPracticeShift({...s,workspace:'Demo Practice B',limit:2});assert.equal(r.processed,2);assert.ok(r.items.every(i=>i.workspace==='Demo Practice B'));
 const receipts=s.portal.markers();const again=runPracticeShift({...s,workspace:'Demo Practice B',limit:2});assert.ok(again.items.every(i=>['already_verified','blocked','review_required'].includes(i.status)));assert.deepEqual(s.portal.markers(),receipts);assert.throws(()=>runPracticeShift({...s,limit:13}));assert.throws(()=>runPracticeShift({...s,workspace:'real practice'}));
});
test('source change, cross-workspace evidence and direct arbitrary marker fail closed',()=>{
 const s=setup();const stale={...s.portal,readRecord:id=>({...s.portal.readRecord(id),balance:999})};const r=runPracticeShift({...s,portal:stale});assert.equal(r.stopped,true);assert.equal(r.items[0].status,'source_mismatch');assert.equal(s.portal.markers().length,0);assert.throws(()=>s.portal.writeMarker({...s.work.tasks[0],workspace:'Demo Practice B'},'fake'));
 s.portal.advance(1);assert.throws(()=>runPracticeShift(s));
});
test('missing or wrong receipt stops, no repeated writes; independent ledger recovery is safe',()=>{
 const s=setup();let writes=0;const flaky={...s.portal,writeMarker:(...args)=>{writes++;return s.portal.writeMarker(...args)},readReceipt:()=>null};const r=runPracticeShift({...s,portal:flaky});assert.equal(r.stopped,true);assert.equal(r.items[0].status,'uncertain');assert.equal(writes,1);const retry=runPracticeShift({...s,portal:flaky});assert.equal(retry.items[0].status,'uncertain');assert.equal(writes,1);const recovered=runPracticeShift(s);assert.equal(recovered.items[0].status,'already_verified');assert.equal(s.portal.markers().filter(x=>x.taskId==='TASK-SIM-101').length,1);
});
test('new evidence is reconsidered; unchanged record retains one marker across workdays',()=>{
 const s=setup();runPracticeShift(s);s.portal.advance(1);const work=discoverAndScan(s.portal.snapshot(),stageInfo(1).date).state;const next=runPracticeShift({portal:s.portal,work,stage:1});assert.equal(next.items.find(x=>x.taskId==='TASK-SIM-101').status,'already_verified');assert.ok(next.items.some(x=>x.taskId==='TASK-SIM-113'&&x.status==='marker_verified'));assert.equal(s.portal.markers().filter(m=>m.taskId==='TASK-SIM-101').length,1);
});
