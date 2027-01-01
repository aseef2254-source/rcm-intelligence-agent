import {createState,rank,scan} from './engine.mjs';

const ID=/^SIM-[0-9]{3,6}$/;
const WORKSPACES=['Demo Practice A','Demo Practice B'];
const TYPES={claim:['unsubmitted','rejected','denied','outstanding','paid'],authorization:['expiring'],appointment:['coverage_unverified'],payment:['unmatched']};
const ALLOWED=new Set(['id','workspace','kind','status','balance','synthetic','filingDeadline','diagnosisPresent','signaturePresent','authorizationEnd','rejectionReason','appealDeadline','denialReason','ageDays','appointmentDate','paymentReference']);
const REASONS=new Set(['diagnosis_missing','provider_identifier_missing']);
const DENIALS=new Set(['authorization_unverified','coverage_unverified','other_unknown']);
const validateDate=s=>{
 if(s===undefined)return;
 const d=new Date(s+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==s)throw Error('Invalid simulated deadline');
};
export function validateRecord(r){
 if(!r||typeof r!=='object'||Object.keys(r).some(k=>!ALLOWED.has(k))||r.synthetic!==true||!ID.test(r.id)||!WORKSPACES.includes(r.workspace)||!TYPES[r.kind]?.includes(r.status)||!Number.isFinite(r.balance)||r.balance<0||r.balance>1000000)throw Error('Unexpected or non-synthetic portal record');
 for(const k of ['filingDeadline','authorizationEnd','appealDeadline','appointmentDate'])validateDate(r[k]);
 for(const k of ['signaturePresent','diagnosisPresent'])if(r[k]!==undefined&&typeof r[k]!=='boolean')throw Error('Invalid documentation flag');
 if(r.rejectionReason!==undefined&&!REASONS.has(r.rejectionReason))throw Error('Unknown simulated rejection reason');
 if(r.denialReason!==undefined&&!DENIALS.has(r.denialReason))throw Error('Unknown simulated denial reason');
 if(r.ageDays!==undefined&&(!Number.isInteger(r.ageDays)||r.ageDays<0||r.ageDays>3650))throw Error('Invalid age');
 if(r.paymentReference!==undefined&&!/^DEMO-EFT-[0-9]{2,6}$/.test(r.paymentReference))throw Error('Invalid synthetic payment reference');
 return r;
}

export function discover(records){
 const ids=new Set(),tasks=[],groups=new Map();
 for(const raw of records){
  const r=validateRecord(raw);
  if(ids.has(r.id))throw Error('Duplicate source record: '+r.id);ids.add(r.id);
  if(r.status==='paid')continue;
  const base={id:'TASK-'+r.id,workspace:r.workspace,synthetic:true,status:'open',exposure:r.balance,affected:1,evidence:[{recordId:r.id,kind:r.kind,status:r.status,fields:{...r}}]};
  const add=(type,title,deadline,blocked=false)=>tasks.push({...base,type,title,deadline,blocked});
  if(r.status==='expiring')add('authorization','Authorization approaching expiry',r.authorizationEnd);
  else if(r.status==='coverage_unverified')add('eligibility','Verify upcoming appointment coverage',r.appointmentDate);
  else if(r.status==='unmatched')add('reconciliation','Investigate unmatched payment reference');
  else if(r.status==='denied')add('denial','Investigate simulated denial',r.appealDeadline);
  else if(r.status==='outstanding')add('ar_followup','Review outstanding claim');
  else if(r.status==='unsubmitted'){
   if(r.filingDeadline)add('timely_filing','Unsubmitted claim: verify filing deadline',r.filingDeadline,r.signaturePresent===false||r.diagnosisPresent===false);
   else if(r.signaturePresent===false||r.diagnosisPresent===false)add('missing_documentation','Await required documentation',undefined,true);
   else add('ar_followup','Verify readiness of unsubmitted claim');
  }else if(r.status==='rejected'){
   // Combine only explicitly matching reasons within the same workspace.
   // Unknown causes are separate; never invent a shared cause.
   const key=r.rejectionReason? r.workspace+'|'+r.rejectionReason : r.workspace+'|'+r.id;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push({...base,type:'rejection',title:'Investigate rejected claim',deadline:r.filingDeadline});
  }
 }
 for(const [key,items] of groups){
  if(items.length===1){tasks.push(items[0]);continue;}
  const source=items.flatMap(x=>x.evidence).sort((a,b)=>a.recordId.localeCompare(b.recordId));
  const deadlines=items.map(x=>x.deadline).filter(Boolean).sort();
  tasks.push({id:'GROUP-'+key.replace(/[^a-zA-Z0-9]+/g,'-'),workspace:items[0].workspace,synthetic:true,status:'open',type:'systemic_issue',title:'Repeated rejection — investigate a possible common root cause',exposure:items.reduce((s,t)=>s+t.exposure,0),affected:items.length,deadline:deadlines[0],evidence:source,blocked:false});
 }
 return tasks;
}
export function discoverAndScan(records,today,workspace){
 const tasks=discover(records);
 const state=scan(createState(tasks),today,workspace);
 return {state,queue:rank(state.tasks,today,workspace)};
}
