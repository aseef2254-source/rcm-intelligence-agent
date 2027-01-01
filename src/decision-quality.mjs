import {ACTIONS} from './knowledge.mjs';
const uncertainty=new Set(['payer_rule_unverified','source_incomplete','needs_human_review']);
export function evaluateAdvisory(plan,task){
 const issues=[];
 const allowed=ACTIONS[task.type]||[];
 const expected=new Set((task.evidence||[]).map(e=>e.recordId));
 if(!plan||typeof plan!=='object'||Array.isArray(plan))return {pass:false,issues:['Invalid plan']};
 if(Object.keys(plan).sort().join(',')!=='action,evidenceIds,requiresReview,uncertainty')issues.push('Unexpected or missing plan fields');
 if(!allowed.includes(plan.action))issues.push('Action outside investigative allowlist');
 if(plan.requiresReview!==true)issues.push('Human review required');
 if(!uncertainty.has(plan.uncertainty))issues.push('Uncertainty must remain explicit');
 const ids=Array.isArray(plan.evidenceIds)?plan.evidenceIds:[];
 if(!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!expected.has(id)))issues.push('Invalid source evidence');
 if(task.type==='systemic_issue'&&expected.size!==ids.length)issues.push('Group recommendation requires all affected source records');
 return {pass:issues.length===0,issues};
}
