import {resolveScope,scopedRecords} from './client-scope.mjs';
// Fictional portfolio surveillance; counts observations, not predicted losses.
import {discover} from './discovery.mjs';
import {validObservation} from './experience-memory.mjs';
import {evidenceDigest} from './quality-control.mjs';

const spaces=['Demo Practice A','Demo Practice B'];
const stage=r=>/^demo-stage-[0-3]$/.test(r??'')?Number(r.at(-1)):-1;
const unique=items=>[...new Set(items)].sort();
const dayMs=86400000;
const daysTo=(date,day)=>date?(Date.parse(date+'T00:00:00Z')-Date.parse(day+'T00:00:00Z'))/dayMs:null;
const validDay=day=>/^\d{4}-\d{2}-\d{2}$/.test(day??'')&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day;
const qualification='Fictional observed risk indicators, not actual revenue leakage, forecast losses, payer rules or recovery estimates. Claim balances are deduplicated across signals; unmatched payments are separate. Proposed controls require authorized review and are never executed.';
const controls={
 rejection:['Billing reviewer','Compare exact rejection acknowledgements and affected fields; sample the upstream mapping or intake workflow.','Verify the same reason and field state on each record; confirm authorized correction on a small sample before broader change.'],
 denial:['Billing reviewer','Review the denial reason family and identify the upstream authorization or coverage check that may be missing.','Verify remittance, service and payer-policy scope; do not assume a shared cause or appeal success.'],
 documentation:['Authorized documentation owner','Review missing source fields before any release-to-bill decision.','Confirm required signed source evidence is present; never generate clinical content.'],
 filing:['Billing reviewer','Review imminent or passed source filing dates and submission receipts before routine follow-up.','Verify applicable filing rules and exact receipt history; no automatic claim submission.'],
 appeal:['Billing reviewer','Prioritize review of the recorded appeal deadline and denial evidence.','Verify the payer-specific review route and actual deadline, not the source date alone.'],
 authorization:['Authorized practice administrator','Review expiring authorizations and coordinate upcoming service continuity.','Confirm service, provider, dates and units; authorized staff decide any care or billing changes.'],
 coverage:['Authorized intake reviewer','Verify coverage, network and benefits before the recorded appointment.','Confirm service-date plan and benefit scope; do not promise payment or assign patient liability.'],
 aging:['AR reviewer','Review aging trend and last documented payer response before repeating follow-up.','Check receipt and next-action evidence; 45 days is a demonstration review threshold, not a payer rule.'],
 reconciliation:['Reconciliation reviewer','Compare unmatched references against authorized remittance and ledger evidence.','Verify reference, amount, date and duplicate candidates; no posting, refund or balance change.']
};
const severityIndex={critical:0,attention:1,watch:2};
function observedGroups(records,day){
 const groups=new Map();
 const add=(r,kind,reason,title,due=null)=>{
  const key=r.workspace+'|'+kind+'|'+reason;
  const g=groups.get(key)||{key,workspace:r.workspace,kind,reason,title,records:[],deadlines:[]};
  g.records.push(r);if(due)g.deadlines.push({recordId:r.id,date:due,days:daysTo(due,day)});groups.set(key,g);
 };
 for(const r of records){
  if(r.status==='rejected')add(r,'rejection',r.rejectionReason||'unconfirmed','Rejection reason: '+(r.rejectionReason||'unconfirmed').replaceAll('_',' '));
  if(r.status==='denied')add(r,'denial',r.denialReason||'unconfirmed','Denial reason: '+(r.denialReason||'unconfirmed').replaceAll('_',' '));
  if(r.status==='unsubmitted'&&(r.diagnosisPresent===false||r.signaturePresent===false))add(r,'documentation','missing_fields','Pre-submission documentation gaps');
  if(['unsubmitted','rejected'].includes(r.status)&&r.filingDeadline&&daysTo(r.filingDeadline,day)<=7)add(r,'filing','source_deadline','Filing dates approaching or passed',r.filingDeadline);
  if(r.status==='denied'&&r.appealDeadline&&daysTo(r.appealDeadline,day)<=7)add(r,'appeal','source_deadline','Appeal dates approaching or passed',r.appealDeadline);
  if(r.status==='expiring'&&r.authorizationEnd&&daysTo(r.authorizationEnd,day)<=7)add(r,'authorization','source_deadline','Authorization expiry review',r.authorizationEnd);
  if(r.status==='coverage_unverified'&&r.appointmentDate&&daysTo(r.appointmentDate,day)<=7)add(r,'coverage','upcoming_appointment','Unverified coverage for upcoming or past appointments',r.appointmentDate);
  if(r.status==='outstanding'&&r.ageDays>=45)add(r,'aging','age_45_days','Outstanding claims aged 45+ days');
  if(r.status==='unmatched')add(r,'reconciliation','unmatched_reference','Unmatched payment reference review');
 }
 return groups;
}
const blank=(state,day,workspace,reason)=>({status:'source_hold',asOf:day,revision:state.lastSourceRevision??null,workspace:workspace||'All demo practices',reason,baselineRevision:null,observedPriorRevisions:[],signals:[],noLongerFlagged:[],byWorkspace:[],totals:null,qualification,requiresReview:true,execution:'disabled'});
const summarizeRecords=(records,signals)=>{
 const ids=new Set(signals.flatMap(s=>s.recordIds));
 const flagged=records.filter(r=>ids.has(r.id));
 const claims=flagged.filter(r=>r.kind==='claim'),payments=flagged.filter(r=>r.kind==='payment');
 return {signals:signals.length,critical:signals.filter(s=>s.severity==='critical').length,flaggedRecords:flagged.length,claimRecords:claims.length,claimBalance:claims.reduce((sum,r)=>sum+r.balance,0),unmatchedPayments:payments.length,unmatchedPaymentAmount:payments.reduce((sum,r)=>sum+r.balance,0),appointmentRecords:flagged.filter(r=>r.kind==='appointment').length,authorizationRecords:flagged.filter(r=>r.kind==='authorization').length};
};
const sumTotals=rows=>Object.fromEntries(['signals','critical','flaggedRecords','claimRecords','claimBalance','unmatchedPayments','unmatchedPaymentAmount','appointmentRecords','authorizationRecords'].map(key=>[key,rows.reduce((n,r)=>n+r[key],0)]));
export function scopePrevention(report,workspace=''){
 if(!workspace)return report;
 if(!spaces.includes(workspace))throw Error('Invalid preventive workspace');
 const byWorkspace=(report.byWorkspace||[]).filter(r=>r.workspace===workspace);
 return {...report,workspace,signals:report.signals.filter(s=>s.workspace===workspace),noLongerFlagged:(report.noLongerFlagged||[]).filter(s=>s.workspace===workspace),byWorkspace,totals:report.totals?sumTotals(byWorkspace):null};
}
export function preventiveReport(state,day,{workspace='',sourceStale=false}={}){
 workspace=resolveScope(state.clientScope,workspace);
 if(workspace&&!spaces.includes(workspace))throw Error('Invalid preventive workspace');
 try{
  const revision=state.lastSourceRevision,observation=state.lastSourceObservation;
  if(!validDay(day)||sourceStale||state.active||stage(revision)<0||!validObservation(observation)||observation.revision!==revision||observation.at!==state.lastCompletedAt||observation.at.slice(0,10)>day)return blank(state,day,workspace,'A complete verified fictional source scan is required.');
  const current=scopedRecords(stage(revision),state.clientScope),canonical=discover(current);
  const tasks=state.work.tasks;
  if(tasks.length!==canonical.length||new Set(tasks.map(t=>t.id)).size!==tasks.length||canonical.some(t=>{const actual=tasks.find(x=>x.id===t.id);return !actual||actual.synthetic!==true||evidenceDigest(actual)!==evidenceDigest(t);}))return blank(state,day,workspace,'The current worklist does not agree with the verified fictional snapshot.');
  const prior=[...(state.experienceObservations||[])].filter(o=>validObservation(o)&&stage(o.revision)<stage(revision)&&o.at.slice(0,10)<=day&&Date.parse(o.at)<=Date.parse(observation.at)).sort((a,b)=>stage(a.revision)-stage(b.revision));
  const previous=prior.map(o=>({revision:o.revision,groups:observedGroups(scopedRecords(stage(o.revision),state.clientScope),o.at.slice(0,10))}));
  const latest=previous.at(-1);
  const currentGroups=observedGroups(current,day);
  const signals=[...currentGroups.values()].map(g=>{
   const recordIds=unique(g.records.map(r=>r.id));
   const baseIds=new Set(latest?.groups.get(g.key)?.records.map(r=>r.id)||[]);
   const allIds=new Set(previous.flatMap(p=>p.groups.get(g.key)?.records.map(r=>r.id)||[]));
   const observedBefore=recordIds.filter(id=>allIds.has(id)),newIds=recordIds.filter(id=>!allIds.has(id));
   const delta=latest?recordIds.length-baseIds.size:null;
   let pattern='first_observed_snapshot';
   if(latest){
    if(!allIds.size)pattern='new_observed_signal';
    else if(newIds.length)pattern='new_records_same_pattern';
    else if(!baseIds.size||recordIds.some(id=>!baseIds.has(id)))pattern='reappearing_signal';
    else if(delta<0)pattern='fewer_current_records';
    else pattern='persistent_observed_signal';
   }
   const minDays=g.deadlines.length?Math.min(...g.deadlines.map(d=>d.days)):null;
   const severity=minDays!==null&&minDays<=2?'critical':g.kind==='rejection'||g.kind==='denial'?recordIds.length>=2||allIds.size>0?'attention':'watch':'attention';
   const [owner,control,verify]=controls[g.kind];
   return {id:g.key,workspace:g.workspace,kind:g.kind,reason:g.reason,title:g.title,severity,recordIds,currentCount:recordIds.length,priorCount:latest?baseIds.size:null,delta,pattern,previousDistinctCount:allIds.size,observedBefore,newToObservedHistory:latest?newIds:[],deadlines:g.deadlines,claimBalance:g.records.filter(r=>r.kind==='claim').reduce((sum,r)=>sum+r.balance,0),unmatchedPaymentAmount:g.records.filter(r=>r.kind==='payment').reduce((sum,r)=>sum+r.balance,0),owner,control,verify,requiresReview:true,execution:'disabled'};
  }).sort((a,b)=>severityIndex[a.severity]-severityIndex[b.severity]||b.currentCount-a.currentCount||a.id.localeCompare(b.id));
  // Disappearance is a comparison signal, never credited as resolution.
  const currentById=new Map(current.map(r=>[r.workspace+'|'+r.id,r]));
  const noLongerFlagged=latest?[...latest.groups.values()].filter(g=>!currentGroups.has(g.key)).map(g=>({id:g.key,workspace:g.workspace,kind:g.kind,title:g.title,baselineRevision:latest.revision,previousRecordIds:unique(g.records.map(r=>r.id)),currentSource:g.records.map(r=>({recordId:r.id,status:currentById.get(r.workspace+'|'+r.id)?.status??'not_present'})),interpretation:'No longer flagged by this demonstration rule; not confirmed resolved or recovered.'})):[];
  const byWorkspace=spaces.filter(w=>!state.clientScope||w===state.clientScope).map(w=>({workspace:w,...summarizeRecords(current.filter(r=>r.workspace===w),signals.filter(s=>s.workspace===w))}));
  const result={status:'available',asOf:day,revision,observedAt:observation.at,workspace:'All demo practices',baselineRevision:latest?.revision??null,observedPriorRevisions:previous.map(p=>p.revision),signals,noLongerFlagged,byWorkspace,totals:sumTotals(byWorkspace),qualification,requiresReview:true,execution:'disabled'};
  return scopePrevention(result,workspace);
 }catch{return blank(state,day,workspace,'The fictional source or history could not be validated.');}
}
