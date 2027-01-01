import {assessWorkflow} from './workflow-assessment.mjs';
import {PORTAL_RECORDS} from './portal-data.mjs';
import {fingerprint} from './execution-contract.mjs';
const context=id=>({workspace:'Demo Practice A',recordId:id,serviceDate:'2026-12-15',product:'DEMO-PLAN-A',service:'DEMO-SERVICE-A'});
const coverage={status:'active',effective:'2026-01-01',end:'2026-12-31',network:'in',benefit:'listed'};
const claim={diagnosis:true,signature:true,providerIdentifier:true};
const clearinghouse={status:'rejected',reason:'missing_diagnosis'};
const remittance={status:'denied',reason:'authorization_unverified',reference:'DEMO-EFT-01',amountCents:0};
const authorization={status:'present',start:'2026-12-01',end:'2026-12-31',serviceMatch:true};
const payment={status:'paid',reason:'none',reference:'DEMO-EFT-02',amountCents:36000};
const ledger={reference:'DEMO-EFT-02',amountCents:36000,posted:false};
const payer_status={status:'processing',nextCheck:'2027-01-05'};
const k=(n,workflow,title,rows)=>{const id='LAB-'+String(n).padStart(3,'0'),scope=context(id);return {title,input:{synthetic:true,id,workflow,context:scope,asOf:'2027-01-01',sources:rows.map(([kind,facts,override],i)=>({id:'EVD-'+id.slice(4)+'-'+String(i+1).padStart(2,'0'),kind,context:{...scope,...override},observedOn:'2026-12-31',facts:{...facts}}))}}};
export const WORKFLOW_CASES=[
 k(1,'eligibility','Active response with listed benefit',[['coverage',coverage]]),
 k(2,'eligibility','Coverage ended before service',[['coverage',{...coverage,end:'2026-12-01'}]]),
 k(3,'eligibility','Network not confirmed',[['coverage',{...coverage,network:'unknown'}]]),
 k(4,'eligibility','Wrong product response',[['coverage',coverage,{product:'DEMO-PLAN-B'}]]),
 k(5,'rejection','Missing diagnosis matches rejection',[['clearinghouse',clearinghouse],['claim',{...claim,diagnosis:false}]]),
 k(6,'rejection','Diagnosis present despite rejection',[['clearinghouse',clearinghouse],['claim',claim]]),
 k(7,'rejection','Clearinghouse accepted — payer receipt unknown',[['clearinghouse',{status:'accepted',reason:'none'}],['claim',claim]]),
 k(8,'rejection','Acknowledgement missing',[['claim',claim]]),
 k(9,'denial','Authorization evidence found despite denial',[['remittance',remittance],['authorization',authorization]]),
 k(10,'denial','Authorization service mismatch',[['remittance',remittance],['authorization',{...authorization,serviceMatch:false}]]),
 k(11,'denial','Remittance absent',[['authorization',authorization]]),
 k(12,'denial','Conflicting authorization responses',[['remittance',remittance],['authorization',authorization],['authorization',{...authorization,status:'absent'}]]),
 k(13,'ar_followup','Payer still processing, follow-up not due',[['payer_status',payer_status]]),
 k(14,'ar_followup','Follow-up due',[['payer_status',{...payer_status,nextCheck:'2027-01-01'}]]),
 k(15,'ar_followup','Payer cannot find claim',[['payer_status',{status:'not_found',nextCheck:null}]]),
 k(16,'ar_followup','Payer reports paid, posting unknown',[['payer_status',{status:'paid',nextCheck:null}]]),
 k(17,'documentation','Signature missing',[['claim',{...claim,signature:false}]]),
 k(18,'documentation','Diagnosis state unknown',[['claim',{...claim,diagnosis:null}]]),
 k(19,'documentation','Fields present, further validation required',[['claim',claim]]),
 k(20,'documentation','Evidence from a different practice',[['claim',claim,{workspace:'Demo Practice B'}]]),
 k(21,'reconciliation','Exact reference and amount candidate',[['remittance',payment],['ledger',ledger]]),
 k(22,'reconciliation','Exact reference but amount mismatch',[['remittance',payment],['ledger',{...ledger,amountCents:35000}]]),
 k(23,'reconciliation','Duplicate reference candidates',[['remittance',payment],['ledger',ledger],['ledger',{...ledger,posted:true}]]),
 k(24,'reconciliation','Reference not found',[['remittance',payment],['ledger',{...ledger,reference:'DEMO-EFT-03'}]])
];
// Linked examples are illustrative, not additional evidence for a real record.
// Only attach to exact original fixture fingerprints; never reuse after change.
const link={'SIM-108':3,'SIM-112':5,'SIM-106':10,'SIM-107':14,'SIM-110':17,'SIM-109':24};
export function linkedExample(task){
 if(task.evidence?.length!==1)return null;
 const e=task.evidence[0],record=PORTAL_RECORDS.find(r=>r.id===e.recordId);
 if(!record||!link[e.recordId]||fingerprint(record)!==fingerprint(e.fields))return null;
 const example=WORKFLOW_CASES[link[e.recordId]-1];
 return {title:example.title,input:example.input,assessment:assessWorkflow(example.input),qualification:'Separate fictional practice example; not extra evidence for this task.'};
}
export function labResults(){return WORKFLOW_CASES.map(c=>({title:c.title,input:c.input,assessment:assessWorkflow(c.input)}));}
