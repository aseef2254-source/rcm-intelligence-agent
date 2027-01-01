import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {surfaceRows,decodeVisibleRecord,decodeVisibleReceipt} from '../src/browser-semantics.mjs';
import {matchesBrowserPermit} from '../src/browser-execution-adapter.mjs';
import {recordsForStage} from '../src/scenario.mjs';
import {fingerprint} from '../src/execution-contract.mjs';
test('visible label parsing round-trips all source fields in both layouts across each fictional day',()=>{
 for(let stage=0;stage<4;stage++)for(const r of recordsForStage(stage))for(const revised of [false,true])assert.deepEqual(decodeVisibleRecord(surfaceRows(r,{revised})),r);
});
test('unknown or duplicate labels, omitted optional fields and invalid values fail closed',()=>{
 const rows=surfaceRows(recordsForStage(0)[0],{revised:true});
 const copy=()=>structuredClone(rows);
 let bad=copy();bad[0][0]='Unknown label';assert.throws(()=>decodeVisibleRecord(bad),/Unknown or duplicate/);
 bad=copy();bad[0][0]=bad[1][0];assert.throws(()=>decodeVisibleRecord(bad),/Unknown or duplicate/);
 assert.throws(()=>decodeVisibleRecord(rows.slice(1)),/Incomplete/);
 bad=copy();bad.find(r=>r[0]==='Outstanding amount')[1]='USD 123';assert.throws(()=>decodeVisibleRecord(bad),/Unrecognized/);
 bad=copy();bad.find(r=>r[0]==='Training record')[1]='No';assert.throws(()=>decodeVisibleRecord(bad),/non-synthetic/);
 bad=copy();bad.find(r=>r[0]==='Claim reference')[1]='Not recorded';assert.throws(()=>decodeVisibleRecord(bad),/Missing required/);
});
test('visible receipt decoding retains precise identity and fingerprint',()=>{
 const record=recordsForStage(0)[0],receipt={synthetic:true,operationId:randomUUID(),action:'record_investigation_marker',recordId:record.id,workspace:record.workspace,sourceHash:fingerprint(record),recordedAt:'2027-01-01T08:00:00Z',result:'marker_recorded'};
 for(const revised of [false,true])assert.deepEqual(decodeVisibleReceipt(surfaceRows(receipt,{receipt:true,revised})),receipt);
});
test('browser permit binds exact approved body and path and rejects replay',()=>{
 const origin='http://127.0.0.1:4173',permit={recordId:'SIM-101',operationId:randomUUID(),used:false},url=origin+'/portal/record/SIM-101/marker',body='operationId='+permit.operationId;
 assert.equal(matchesBrowserPermit(origin,url,body,permit),true);
 for(const [u,b,p] of [[url,body,null],[url,body,{...permit,used:true}],[url.replace('101','102'),body,permit],[url,body+'&extra=x',permit],[url,body+'&'+body,permit],[url,'operationId='+randomUUID(),permit],[url,body,{...permit,recordId:'invalid'}]])assert.equal(matchesBrowserPermit(origin,u,b,p),false);
});
