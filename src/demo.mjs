import { TASKS,TODAY } from './fixtures.mjs';
import { createState,rank,scan } from './engine.mjs';
const state=scan(createState(TASKS),TODAY);
console.log('SYNTHETIC DEMO — no patient information, no live actions');
console.table(rank(state.tasks,TODAY).map(({id,workspace,title,priority,score,status})=>({id,workspace,title,priority,score,status})));
console.log('Proposals created:',state.audit.length);
