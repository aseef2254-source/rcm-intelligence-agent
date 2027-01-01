import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,rank,prioritize,propose,review,scan} from '../src/engine.mjs';
import {TASKS,TODAY} from '../src/fixtures.mjs';
test('urgent deadlines outrank routine work even when high-dollar routine item exists',()=>{
  const r=rank([...TASKS,{...TASKS[4],id:'BIG',exposure:100000}],TODAY);
  assert.equal(r[0].priority,'P0'); assert.equal(r[1].priority,'P0');
  assert.equal(r.find(t=>t.id==='DEMO-003').priority,'P1');
});
test('priority recalculates as date changes',()=>assert.equal(prioritize(TASKS[3],'2027-01-07').priority,'P0'));
test('workspace filter isolates visible queue',()=>assert.ok(rank(TASKS,TODAY,'Demo Practice B').every(t=>t.workspace==='Demo Practice B')));
test('scan creates proposals, skips blocked task, and is idempotent',()=>{
  const s=scan(createState(TASKS),TODAY);
  assert.equal(s.audit.length,7); assert.equal(s.tasks.find(t=>t.id==='DEMO-008').status,'open');
  assert.deepEqual(scan(s,TODAY),s);
});
test('review requires pre-existing proposal and rationale; no duplicate approval',()=>{
  const s=createState(TASKS); assert.throws(()=>review(s,'DEMO-001','Reviewer','approve','ok'));
  const p=propose(s,'DEMO-001',TODAY); assert.throws(()=>review(p,'DEMO-001','Reviewer','approve',''));
  const done=review(p,'DEMO-001','Reviewer','approve','Synthetic recommendation reviewed.');
  assert.equal(done.audit.length,2);assert.equal(done.tasks[0].status,'reviewed');assert.throws(()=>review(done,'DEMO-001','Reviewer','approve','again'));
  assert.equal(rank(done.tasks,TODAY).some(t=>t.id==='DEMO-001'),false);
});
test('returned work can be reproposed',()=>{
  const p=propose(createState(TASKS),'DEMO-001',TODAY);
  const s=review(p,'DEMO-001','Reviewer','return','Verify the simulated source.');
  assert.equal(s.tasks[0].status,'open');assert.equal(propose(s,'DEMO-001',TODAY).audit.length,3);
});
test('reject malformed and non-synthetic records',()=>{
  assert.throws(()=>createState([{...TASKS[0],synthetic:false}]));
  assert.throws(()=>prioritize({...TASKS[0],deadline:'2027-02-30'},TODAY));
  assert.throws(()=>createState([TASKS[0],TASKS[0]]));
});
test('unknown deadline is explicit and no invented payer policy',()=>{
  const p=prioritize(TASKS[4],TODAY);assert.equal(p.days,null);assert.match(p.evidenceStatus,/unverified/);
});
