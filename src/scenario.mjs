import {PORTAL_RECORDS} from './portal-data.mjs';
// All events are scripted fictional source changes, NEVER agent billing actions.
export const SCENARIO_STAGES=Object.freeze([
 {date:'2027-01-01',title:'Initial worklist',events:['Unsubmitted claim with urgent deadline; repeated rejection; unverified appointment coverage.']},
 {date:'2027-01-02',title:'New source evidence',events:['SIM-110 signature appears in source.','SIM-106 balance changes after fictional payer response.','SIM-107 ages; SIM-113 new rejected claim appears in Practice B.']},
 {date:'2027-01-04',title:'Responses and resolution signals',events:['SIM-101 shows paid; SIM-109 is removed from the unmatched payment list.','SIM-103 rejection cleared to outstanding.','SIM-112 corrected to outstanding; SIM-113 remains rejected.','SIM-114 new unverified appointment appears.']},
 {date:'2027-01-08',title:'Later exception review',events:['SIM-106 moves to paid in the fictional source.','SIM-110 changes to rejected; SIM-115 new urgent unsubmitted claim.','SIM-113 removed by source; SIM-107 remains outstanding.']}
].map(x=>Object.freeze({...x,events:Object.freeze(x.events)})));
export const validStage=n=>Number.isSafeInteger(n)&&n>=0&&n<SCENARIO_STAGES.length;
export const revisionFor=stage=>'demo-stage-'+stage;
export function stageInfo(stage,workspace=''){
 if(!validStage(stage))throw Error('Invalid scenario stage');
 return {stage,total:SCENARIO_STAGES.length,revision:revisionFor(stage),...SCENARIO_STAGES[stage],...(workspace?{events:['Fictional source snapshot changed; scan this client instance to inspect its records.']}:{}),canAdvance:stage<SCENARIO_STAGES.length-1};
}
export function recordsForStage(stage){
 if(!validStage(stage))throw Error('Invalid scenario stage');
 let records=structuredClone(PORTAL_RECORDS);
 const patch=(id,fields)=>{records=records.map(r=>r.id===id?{...r,...fields}:r);};
 const add=(id,workspace,kind,status,balance,extra)=>records.push({id,workspace,kind,status,balance,synthetic:true,...extra});
 if(stage>=1){
  patch('SIM-110',{signaturePresent:true});patch('SIM-106',{balance:620});patch('SIM-107',{ageDays:43});
  add('SIM-113','Demo Practice B','claim','rejected',175,{rejectionReason:'provider_identifier_missing',diagnosisPresent:true,signaturePresent:true});
 }
 if(stage>=2){
  patch('SIM-101',{status:'paid',balance:0});records=records.filter(r=>r.id!=='SIM-109');patch('SIM-103',{status:'outstanding',ageDays:4,diagnosisPresent:true});patch('SIM-112',{status:'outstanding',ageDays:3,diagnosisPresent:true});patch('SIM-107',{ageDays:45});
  add('SIM-114','Demo Practice A','appointment','coverage_unverified',0,{appointmentDate:'2027-01-06'});
 }
 if(stage>=3){
  patch('SIM-106',{status:'paid',balance:0});patch('SIM-110',{status:'rejected',rejectionReason:'provider_identifier_missing'});patch('SIM-107',{ageDays:49});
  records=records.filter(r=>r.id!=='SIM-113');
  add('SIM-115','Demo Practice B','claim','unsubmitted',900,{filingDeadline:'2027-01-09',diagnosisPresent:true,signaturePresent:true});
 }
 return records;
}
// A scenario change is deliberate, sequential and requires a completed scan
// of the previous stage. Lock ordering is runtime then portal, as execution.
export async function advanceScenario({store,portalStore,expectedStage}){
 return store.exclusive(async()=>{
  const state=await store.read();
  if(state.active)throw Error('Complete the active scan before advancing scenario');
  return portalStore.exclusive(async()=>{
   const ledger=await portalStore.read(),stage=ledger.scenarioStage??0;
   if(stage!==expectedStage)throw Error('Stale scenario stage');
   if(!validStage(stage+1))throw Error('Final scenario stage reached');
   if(state.lastSourceRevision!==revisionFor(stage))throw Error('Scan the current scenario stage first');
   await portalStore.write({...ledger,scenarioStage:stage+1});
   return stageInfo(stage+1,store.workspace);
  });
 });
}
