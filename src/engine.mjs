import {reminder} from './followup.mjs';
// Synthetic workflow engine: deterministic priority, evidence, approval and audit.
const DAY = 86400000;
export const TYPES = Object.freeze({
  authorization: { base: 75, action: 'Verify authorization status and applicable payer requirements. Escalate for continuity of care.' },
  timely_filing: { base: 70, action: 'Verify filing deadline, submission history and proof of receipt. Prepare next action for review.' },
  rejection: { base: 65, action: 'Investigate rejection, validate required fields and prepare a correction for review.' },
  denial: { base: 55, action: 'Review remittance, payer policy and documentation; propose appeal or correction for review.' },
  missing_documentation: { base: 60, action: 'Confirm missing documentation and prepare a provider follow-up.' },
  systemic_issue: { base: 85, action: 'Investigate shared root cause and propose a preventive configuration change.' },
  eligibility: { base: 45, action: 'Verify coverage and benefits before the appointment; flag uncertainties.' },
  reconciliation: { base: 40, action: 'Compare simulated payment references and flag discrepancies; do not post.' },
  ar_followup: { base: 30, action: 'Review simulated claim history and identify the next payer follow-up.' }
});
const dateOnly = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s ?? '')) throw new Error('Expected YYYY-MM-DD date');
  const n = Date.parse(s + 'T00:00:00Z');
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0,10) !== s) throw new Error('Invalid date');
  return n;
};
export function prioritize(task, today) {
  const now = dateOnly(today);
  const type = TYPES[task.type];
  if (!type) throw new Error('Unsupported task type');
  if (!task.id || !task.workspace || !task.title || task.synthetic !== true) throw new Error('Only labeled synthetic tasks are accepted');
  const amount = Number(task.exposure ?? 0);
  const affected = Number(task.affected ?? 1);
  if (!Number.isFinite(amount) || amount < 0 || !Number.isInteger(affected) || affected < 1) throw new Error('Invalid exposure or affected count');
  let score = type.base;
  const reasons = ['Workflow: ' + task.type.replaceAll('_', ' ')];
  let days = null;
  if (task.deadline) {
    days = (dateOnly(task.deadline) - now) / DAY;
    if (days <= 2) { score += 45; reasons.push(days < 0 ? 'Deadline passed — verify recovery options' : 'Deadline within 2 days'); }
    else if (days <= 7) { score += 25; reasons.push('Deadline within 7 days'); }
    else if (days <= 14) { score += 10; reasons.push('Deadline within 14 days'); }
  } else { reasons.push('Deadline unknown — verify payer-specific requirements'); }
  score += Math.min(20, Math.floor(amount / 250));
  if (amount) reasons.push('Illustrative exposure: $' + amount.toLocaleString('en-US'));
  if (affected > 1) { score += Math.min(25, affected * 2); reasons.push(affected + ' affected items; investigate common cause'); }
  if (task.blocked) reasons.push('Dependency unresolved; escalate or obtain missing evidence');
  const critical = days !== null && days <= 2 && ['authorization','timely_filing','eligibility','denial','rejection','systemic_issue','missing_documentation'].includes(task.type);
  const followup=reminder(task,today);
  if(followup&&followup.state!=='upcoming'){score=Math.max(score,90)+(followup.state==='overdue'?15:5);reasons.push('Internal follow-up '+followup.state+' — check for new evidence; do not repeat unchanged work');}
  const priority = critical ? 'P0' : score >= 90 ? 'P1' : score >= 60 ? 'P2' : 'P3';
  return { ...task, exposure: amount, affected, score, priority, days, reasons, recommendation: type.action,
    requiresApproval: true, evidenceStatus: 'synthetic only — payer rule unverified' };
}
export const rank = (tasks, today, workspace) => tasks
  .filter(t => t.status !== 'reviewed' && (!workspace || t.workspace === workspace))
  .map(t => prioritize(t,today))
  .sort((a,b) => a.priority.localeCompare(b.priority) || b.score-a.score || a.id.localeCompare(b.id));
export function createState(tasks) {
  const seen = new Set();
  for (const t of tasks) {
    if (t.synthetic !== true || !t.id || seen.has(t.id)) throw new Error('Only unique synthetic records allowed');
    seen.add(t.id);
  }
  return { tasks: structuredClone(tasks), audit: [] };
}
function record(state, event, task, actor, note, at) {
  if (!actor?.trim()) throw new Error('Actor required');
  return { ...state, audit: [...state.audit, { id: state.audit.length+1, event, taskId: task.id, workspace: task.workspace, actor, note, at }] };
}
export function propose(state, id, today, at = new Date().toISOString()) {
  const task = state.tasks.find(t=>t.id===id);
  if (!task || task.blocked || task.status === 'reviewed' || task.status === 'proposed' || task.status === 'awaiting_followup') throw new Error('Task unavailable, blocked, or already proposed');
  const p = prioritize(task,today);
  const next = { ...state, tasks: state.tasks.map(t=>t.id===id?{...t,status:'proposed',proposal:p.recommendation}:t) };
  return record(next, 'proposal_created', task, 'rule-engine', p.recommendation, at);
}
// Deliberately no external write path: review only marks the synthetic task reviewed.
export function review(state, id, actor, decision, note, at = new Date().toISOString()) {
  const task = state.tasks.find(t=>t.id===id);
  if (!task || task.status !== 'proposed') throw new Error('A pending proposal is required');
  if (!['approve','return'].includes(decision) || !note?.trim() || !actor?.trim()) throw new Error('Reviewer, decision and rationale required');
  const next = { ...state, tasks: state.tasks.map(t=>t.id===id?{...t,status:decision==='approve'?'reviewed':'open',reviewNote:note}:t) };
  return record(next, 'review_'+decision, task, actor, note, at);
}
export function scan(state,today,workspace,at = new Date().toISOString()) {
  let next=state;
  for (const t of rank(state.tasks,today,workspace)) if(t.status!=='proposed' && t.status!=='awaiting_followup' && !t.blocked) next=propose(next,t.id,today,at);
  return next;
}
