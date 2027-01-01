import test from 'node:test';
import assert from 'node:assert/strict';
import {BILLING_SECTIONS,classifyBillingScreen,decodeNavigationContext,reconcileSections,sectionForRecord,sectionPath,isBillingPath} from '../src/billing-navigation.mjs';
import {scopedRecords} from '../src/client-scope.mjs';
const workspace='Demo Practice A',revision='demo-stage-0';
test('screen identification requires expected route and exactly one known heading in both layouts',()=>{
 for(const section of BILLING_SECTIONS)for(const heading of section.headings)assert.equal(classifyBillingScreen(sectionPath(section.id),[heading]),section.id);
 assert.equal(classifyBillingScreen('/portal',['Account worklist']),'home');
 assert.equal(classifyBillingScreen('/portal/record/SIM-101',['SIM-101']),'record');
 for(const [path,heading] of [['/portal',['Sign in']],['/portal',['Billing worklist','Billing worklist']],['/portal/worklist/claims',['Payment review']],['/portal/record/SIM-101',['SIM-102']],['/portal/worklist/unknown',['Claim follow-up']],['/portal',[]]])assert.throws(()=>classifyBillingScreen(path,heading));
 assert.equal(isBillingPath('/portal/worklist/claims'),true);
 for(const path of ['/portal/worklist/claims?other=1','/portal/worklist/claims/','/portal/api/worklist','/portal/worklist/unknown','/portal/record/SIM-101/marker'])assert.equal(isBillingPath(path),false);
});
test('context checks exact practice, revision, count and refuses ambiguous or missing evidence',()=>{
 const rows=[['Source revision',revision],['Practice',workspace],['Visible record count','7']];
 assert.deepEqual(decodeNavigationContext(rows,workspace),{revision,count:7});
 assert.deepEqual(decodeNavigationContext([['Account',workspace],['Record total','0'],['Snapshot version',revision]],workspace),{revision,count:0});
 for(const bad of [[...rows.slice(0,2),['Record total','-1']],[...rows.slice(0,1),['Account','Demo Practice B'],rows[2]],[['Source revision',revision],['Snapshot version',revision],rows[2]],rows.slice(1),[['Source revision','other'],...rows.slice(1)]])assert.throws(()=>decodeNavigationContext(bad,workspace));
});
test('all scoped snapshots partition into exact unique section records, including empty and moved claims',()=>{
 for(const ws of [workspace,'Demo Practice B'])for(let stage=0;stage<4;stage++){
  const records=scopedRecords(stage,ws),revision='demo-stage-'+stage;
  const sections=BILLING_SECTIONS.map(s=>{const ids=records.filter(r=>sectionForRecord(r)===s.id).map(r=>r.id);return {screen:s.id,revision,count:ids.length,ids};});
  const map=reconcileSections({revision,count:records.length},sections);
  assert.equal(map.size,records.length);for(const r of records)assert.equal(map.get(r.id),sectionForRecord(r));
 }
 assert.equal(sectionForRecord({kind:'claim',status:'unsubmitted'}),'filing');
 assert.equal(sectionForRecord({kind:'claim',status:'paid'}),'claims');
 assert.throws(()=>sectionForRecord({kind:'unknown'}));
});
test('reconciliation blocks duplicate records, mixed revisions, missing sections and inaccurate totals',()=>{
 const sections=BILLING_SECTIONS.map((s,i)=>({screen:s.id,revision,count:i===0?1:0,ids:i===0?['SIM-101']:[]}));
 const home={revision,count:1};
 assert.equal(reconcileSections(home,sections).size,1);
 for(const bad of [sections.slice(1),[sections[0],sections[0],...sections.slice(2)],[...sections.slice(0,3),{...sections[3],revision:'demo-stage-1'}],[...sections.slice(0,3),{...sections[3],count:1,ids:['SIM-101']}],[...sections.slice(0,3),{...sections[3],count:1}]])assert.throws(()=>reconcileSections(home,bad));
 assert.throws(()=>reconcileSections({...home,count:2},sections));
});
