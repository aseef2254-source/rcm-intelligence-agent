import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSectionView,pagePath,allPath,decodePageContext,verifyPageSequence,reconcilePageIds} from '../src/billing-pagination.mjs';
import {allowedAttachedRequest} from '../src/attached-browser.mjs';
import {classifyBillingScreen} from '../src/billing-navigation.mjs';
const base='/portal/worklist/claims',origin='http://127.0.0.1:5544';
const rows=({filter='All records',page=1,pages=3,size=2,matching=5,shown=2}={})=>[['View filter',filter],['Current page',String(page)],['Page count',String(pages)],['Page size',String(size)],['Matching records',String(matching)],['Records on page',String(shown)]];
test('pagination path allowlist is bounded and exact; no arbitrary cursor, query, API or writes',()=>{
 for(const path of [base,allPath('claims'),pagePath('claims',2),pagePath('claims',500)]){
  assert.ok(parseSectionView(path));assert.equal(allowedAttachedRequest(origin,origin+path,'GET',origin+path,true),true);
  assert.equal(allowedAttachedRequest(origin,origin+path,'POST',origin+path,true),false);
  assert.equal(classifyBillingScreen(path,['Claim status review']),'claims');
 }
 for(const path of [base+'/all/page/1',base+'/all/page/501',base+'/all/page/02',base+'/all/page/-1',base+'/all/page/2?filter=x',base+'/all/page/2/',base+'/other',base+'/all/page/2#foo','/portal/worklist/unknown/all']){
  assert.equal(parseSectionView(path),null);assert.equal(allowedAttachedRequest(origin,origin+path,'GET',origin+path,true),false);
 }
});
test('known filters and pagination arithmetic, including empty and last partial page',()=>{
 assert.deepEqual(decodePageContext(rows(),base,5),{filter:'All records',page:1,pages:3,size:2,matching:5,shown:2});
 assert.equal(decodePageContext(rows({filter:'Open records only',matching:4,pages:2}),base,5).matching,4);
 assert.equal(decodePageContext(rows({page:3,shown:1}),pagePath('claims',3),5).shown,1);
 assert.equal(decodePageContext(rows({matching:0,pages:1,shown:0}),base,0).shown,0);
 assert.equal(decodePageContext([['Record filter','All records'],['Page number','1'],['Total pages','3'],['Rows per page','2'],['Filtered total','5'],['Displayed records','2']],allPath('claims'),5).pages,3);
});
test('unexpected filters, page gaps, missing or inconsistent counts refuse scan',()=>{
 for(const bad of [rows({filter:'Unrecognized'}),rows({matching:4,pages:2}),rows({page:2}),rows({pages:2}),rows({shown:1}),rows({size:0}),rows({matching:6}),rows({page:0}),rows().slice(1),[...rows().slice(0,5),['Page count','3']]])assert.throws(()=>decodePageContext(bad,base,5));
 assert.throws(()=>decodePageContext(rows({filter:'Open records only'}),allPath('claims'),5));
 assert.throws(()=>decodePageContext(rows({filter:'Open records only'}),'/portal/worklist/coverage',5));
});
test('changing pages or duplicate/missing records cannot produce a complete section',()=>{
 const first=decodePageContext(rows(),base,5),second=decodePageContext(rows({page:2}),pagePath('claims',2),5);
 verifyPageSequence(first,second,2);
 for(const changed of [{...second,page:1},{...second,pages:2},{...second,size:3},{...second,matching:4},{...second,filter:'Open records only'}])assert.throws(()=>verifyPageSequence(first,changed,2));
 assert.deepEqual(reconcilePageIds([['SIM-101','SIM-102'],['SIM-103']],3),['SIM-101','SIM-102','SIM-103']);
 assert.throws(()=>reconcilePageIds([['SIM-101'],['SIM-101']],2));
 assert.throws(()=>reconcilePageIds([['SIM-101']],2));
});
