// Semantic UI mappings for two ORIGINAL fictional portal layouts.
// Unknown labels/values/duplicates fail closed: never infer missing clinical data.
import {validateRecord} from './discovery.mjs';
const recordLabels={
 id:['Record ID','Claim reference'],workspace:['Practice','Account'],kind:['Record type','Category'],status:['Status','Current state'],balance:['Balance','Outstanding amount'],synthetic:['Fictional record','Training record'],filingDeadline:['Filing deadline','Filing target'],diagnosisPresent:['Diagnosis present','Diagnosis recorded'],signaturePresent:['Signature present','Signature recorded'],authorizationEnd:['Authorization end','Authorization expires'],rejectionReason:['Rejection reason','Rejection detail'],appealDeadline:['Appeal deadline','Review target'],denialReason:['Denial reason','Denial detail'],ageDays:['Age days','Age in days'],appointmentDate:['Appointment date','Scheduled service'],paymentReference:['Payment reference','Remittance reference']
};
const receiptLabels={synthetic:['Fictional receipt','Training receipt'],operationId:['Operation reference','Approved reference'],action:['Action','Operation'],recordId:['Record ID','Claim reference'],workspace:['Practice','Account'],sourceHash:['Source fingerprint','Evidence fingerprint'],recordedAt:['Recorded at','Recorded time'],result:['Result','Outcome']};
const required=new Set(['id','workspace','kind','status','balance','synthetic']);
const booleans=new Set(['synthetic','diagnosisPresent','signaturePresent']);
const states=new Set(['kind','status','rejectionReason','denialReason','action','result']);
const missing='Not recorded';
export function surfaceRows(record,{revised=false,receipt=false}={}){
 const labels=receipt?receiptLabels:recordLabels,keys=Object.keys(labels);
 return (revised?[...keys].reverse():keys).map(k=>{
  const v=record[k];let value=v===undefined?missing:booleans.has(k)?v?'Yes':'No':states.has(k)?String(v).replaceAll('_',' '):String(v);
  return [labels[k][revised?1:0],value];
 });
}
function decode(rows,labels,optional){
 if(!Array.isArray(rows)||rows.length!==Object.keys(labels).length)throw Error('Incomplete visible evidence fields');
 const data={},seen=new Set();
 for(const [label,value] of rows){
  const name=Object.keys(labels).find(k=>labels[k].includes(label));
  if(!name||seen.has(name)||typeof value!=='string'||!value||value!==value.trim())throw Error('Unknown or duplicate visible evidence field');
  seen.add(name);
  if(value===missing){if(!optional(name))throw Error('Missing required visible evidence');continue;}
  if(booleans.has(name)){if(!['Yes','No'].includes(value))throw Error('Unrecognized visible boolean');data[name]=value==='Yes';}
  else if(name==='balance'||name==='ageDays'){if(!/^(0|[1-9]\d*)(\.\d+)?$/.test(value))throw Error('Unrecognized visible number');data[name]=Number(value);}
  else data[name]=states.has(name)?value.replaceAll(' ','_'):value;
 }
 return data;
}
export const decodeVisibleRecord=rows=>validateRecord(decode(rows,recordLabels,k=>!required.has(k)));
export const decodeVisibleReceipt=rows=>decode(rows,receiptLabels,()=>false);
export async function uniqueVisible(locator,description){
 if(await locator.count()!==1||!await locator.isVisible())throw Error('Missing or ambiguous '+description);
 return locator;
}
export async function visibleRows(page,name){
 const table=await uniqueVisible(page.getByRole('table',{name}), 'evidence table');
 const rows=await table.getByRole('row').all();
 if(rows.length>32)throw Error('Unexpected evidence table size');
 const out=[];
 for(const row of rows){
  const label=await uniqueVisible(row.getByRole('rowheader'),'row label');
  const cell=await uniqueVisible(row.getByRole('cell'),'row value');
  out.push([(await label.innerText()).trim(),(await cell.innerText()).trim()]);
 }
 return out;
}
export async function visibleWorklist(page,origin){
 const list=await uniqueVisible(page.getByRole('region',{name:/^(Billing records|Account worklist)$/}),'worklist');
 const links=await list.getByRole('link',{name:/^SIM-[0-9]{3,6}$/}).all();
 if(links.length>1000||links.length===0)throw Error('Invalid visible worklist size');
 const result=[],seen=new Set();
 for(const link of links){
  if(!await link.isVisible())throw Error('Hidden record link');
  const id=(await link.innerText()).trim(),href=await link.getAttribute('href'),target=await link.getAttribute('target');
  if(!/^SIM-[0-9]{3,6}$/.test(id)||href!=='/portal/record/'+id||new URL(href,origin).origin!==origin||target&&target!=='_self'||seen.has(id))throw Error('Ambiguous or unexpected visible record link');
  seen.add(id);result.push({id,link});
 }
 return result;
}
