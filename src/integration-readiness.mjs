// Engineering status only; no setting or checklist entry can enable external access.
export const EXTERNAL_REQUIREMENTS=Object.freeze([
 {id:'vendor',label:'Vendor-approved access method and test environment',owner:'Vendor and practice',evidence:'Written permission for the specific integration and rate limits; designated synthetic-only test environment.'},
 {id:'practice',label:'Client authorization and restricted role',owner:'Practice owner',evidence:'Written scope, separate authorized identity, allowed operations, supervision and revocation process.'},
 {id:'privacy',label:'Privacy and contractual review',owner:'Privacy/security lead',evidence:'Applicable BAAs and subcontractor obligations, minimum necessary scope, and any applicable Part 2 review before use with real data.'},
 {id:'risk',label:'Independent security and deployment review',owner:'Security reviewer',evidence:'Risk analysis, MFA, managed secrets, device and network controls, encryption, tenancy isolation, incident response and remediation.'},
 {id:'verification',label:'Approved nonproduction workflow validation',owner:'Billing lead',evidence:'Vendor-approved test observations, source completeness, correct interpretation, negative cases, approval and reconciliation evidence.'},
 {id:'release',label:'Separate production release approval',owner:'Practice and engineering',evidence:'Documented acceptance, change control, rollback, monitoring, independent review and accountable operator.'}
].map(x=>Object.freeze(x)));
export function integrationReadiness({workspace,security,attachment,transport,schedulerEnabled,advisoryMode,sourceVerified}){
 const scoped=['Demo Practice A','Demo Practice B'].includes(workspace);
 const tests=[
  {label:'Dedicated fictional practice',pass:scoped},
  {label:'Secure local session',pass:!!security?.ledgerHealthy&&!!security?.role},
  {label:'Agent deliberately armed',pass:!!security&&!security.stopped&&security.ledgerHealthy},
  {label:'Read-only attached browser authorized',pass:transport==='attached-readonly'&&attachment?.state==='attached'&&attachment?.authorization==='supervisor-session-bound'},
  {label:'Unattended scheduling disabled',pass:schedulerEnabled===false},
  {label:'No paid/external model transport',pass:advisoryMode==='rehearsal'},
  {label:'Current fictional scan verified',pass:sourceVerified===true}
 ].map(x=>({...x,pass:x.pass===true}));
 return {externalAccessAllowed:false,productionReady:false,scope:'fictional-only',localPilot:tests.every(x=>x.pass)?'verified-read-only-rehearsal':'not-yet-verified',tests,externalRequirements:EXTERNAL_REQUIREMENTS.map(x=>({...x,status:'not-verified'}))};
}
