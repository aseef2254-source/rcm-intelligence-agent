// Read-only view controls in the fictional portal; no arbitrary query or cursor.
import {uniqueVisible,visibleRows} from './browser-semantics.mjs';
export const MAX_PAGES=500,MAX_RECORDS=1000;
export const pagePath=(section,page)=>'/portal/worklist/'+section+'/all/page/'+page;
export const allPath=section=>'/portal/worklist/'+section+'/all';
export function parseSectionView(path){
 const m=/^\/portal\/worklist\/(filing|claims|coverage|payments)(?:\/all(?:\/page\/([1-9][0-9]{0,2}))?)?$/.exec(path);
 if(!m)return null;
 const page=m[2]?Number(m[2]):1;
 if(page>MAX_PAGES||m[2]&&page===1)return null;
 return {section:m[1],explicitAll:path.includes('/all'),page};
}
const labels={
 filter:['View filter','Record filter'],page:['Current page','Page number'],pages:['Page count','Total pages'],size:['Page size','Rows per page'],matching:['Matching records','Filtered total'],shown:['Records on page','Displayed records']
};
const integer=(v,max,min=0)=>{
 if(typeof v!=='string'||!/^(0|[1-9]\d{0,3})$/.test(v)||Number(v)<min||Number(v)>max)throw Error('Invalid pagination value');
 return Number(v);
};
export function decodePageContext(rows,path,total){
 const view=parseSectionView(path);
 if(!view||!Number.isInteger(total)||total<0||total>MAX_RECORDS||!Array.isArray(rows)||rows.length!==6)throw Error('Incomplete pagination context');
 const values=new Map();
 for(const [label,value] of rows){
  const key=Object.keys(labels).find(k=>labels[k].includes(label));
  if(!key||values.has(key))throw Error('Unknown or duplicate pagination field');
  values.set(key,value);
 }
 const filter=values.get('filter'),page=integer(values.get('page'),MAX_PAGES,1),pages=integer(values.get('pages'),MAX_PAGES,1),size=integer(values.get('size'),MAX_RECORDS,1),matching=integer(values.get('matching'),total),shown=integer(values.get('shown'),size);
 if(!['All records','Open records only'].includes(filter)||filter==='Open records only'&&(view.section!=='claims'||view.explicitAll)||page!==view.page||page>pages||pages!==Math.max(1,Math.ceil(matching/size))||shown!==Math.min(size,Math.max(0,matching-(page-1)*size))||filter==='All records'&&matching!==total||page>1&&!view.explicitAll)throw Error('Inconsistent billing pagination or filter');
 return {filter,page,pages,size,matching,shown};
}
export async function readPageContext(page,path,total){
 return decodePageContext(await visibleRows(page,'Worklist view context'),path,total);
}
export async function viewControls(page,section,context,checkedLink){
 const nav=await uniqueVisible(page.getByRole('navigation',{name:'Worklist view controls',exact:true}),'worklist view controls');
 const expected=[];
 if(context.filter==='Open records only')expected.push(['Show all records',allPath(section),'reset']);
 else if(context.page<context.pages)expected.push(['Next page',pagePath(section,context.page+1),'next']);
 if(await nav.getByRole('link').count()!==expected.length)throw Error('Unexpected pagination controls');
 const result={};
 for(const [label,path,key] of expected)result[key]={path,link:await checkedLink(nav.getByRole('link',{name:label,exact:true}),path)};
 return result;
}
export function verifyPageSequence(first,current,expectedPage){
 if(first.filter!=='All records'||current.filter!=='All records'||current.page!==expectedPage||first.pages!==current.pages||first.size!==current.size||first.matching!==current.matching)throw Error('Pagination changed during scan');
}
export function reconcilePageIds(pages,expected){
 const ids=new Set();
 for(const page of pages)for(const id of page){
  if(ids.has(id))throw Error('Duplicate record across pages');ids.add(id);
 }
 if(ids.size!==expected)throw Error('Incomplete paginated section');
 return [...ids];
}
