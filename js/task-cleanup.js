/* Explicit, non-destructive same-room consolidation. Source IDs remain in
   archived families; completion and timing records are never rewritten. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./model.js'):root.TidyModel,typeof module==='object'&&module.exports?require('./occasional.js'):root.TidyOccasional);if(typeof module==='object'&&module.exports)module.exports=api;else root.TidyTaskCleanup=api;})(globalThis,function(M,O){
'use strict';
const titleKey=t=>String(t.title||'').normalize('NFKC').toLocaleLowerCase('en-GB').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// Only the definite article is ignored in automatic matches. Never strip
// quantities, object names, locations or qualifiers such as "inside"/"outside".
const exactTitle=t=>titleKey(t).split(' ').filter(w=>w!=='the').join(' ');
const scope=t=>[t.room,!!t.side,t.taskType||'',t.side?t.sideKind||'':''];
const key=t=>JSON.stringify([...scope(t),exactTitle(t)]);
// Deliberately small, cleaning-specific vocabulary. These are suggestions,
// not proof that the tasks are the same.
const suggestedTitle=t=>exactTitle(t)
 .replace(/^(hoover|vacuum)(?= |$)/,'vacuum')
 .replace(/^wipe down(?= |$)/,'wipe')
 .replace(/^organize(?= |$)/,'organise')
 .replace(/^(clean|wash)(?= |$)/,'clean');
function oneEdit(a,b){
 if(a===b||a.length<5||b.length<5||!/^\p{L}+$/u.test(a)||!/^\p{L}+$/u.test(b)||Math.abs(a.length-b.length)>1)return false;
 const x=a.length<=b.length?a:b,y=a.length<=b.length?b:a;
 let i=0;while(i<x.length&&x[i]===y[i])i++;
 if(x.length!==y.length)return x.slice(i)===y.slice(i+1);
 return x.slice(i+1)===y.slice(i+1)||(x[i]===y[i+1]&&x[i+1]===y[i]&&x.slice(i+2)===y.slice(i+2));
}
function nearTitles(a,b){
 const x=suggestedTitle(a).split(' '),y=suggestedTitle(b).split(' ');
 if(x.length!==y.length||x.length<2||x[0]!==y[0])return false;
 const different=x.map((w,i)=>w===y[i]?null:i).filter(i=>i!==null);
 return different.length===1&&oneEdit(x[different[0]],y[different[0]]);
}

const ids=t=>[...new Set([t.id,...(t.mergedTaskIds||[])])];
const protectedTask=t=>t.id.startsWith('tidy-care:')||t.dailyGrind||t.littleOften||t.careTask||t.generatedFrom||t.generatedFromWinId||t.clearWayQuestId||t.scheduleMakerManaged||t.tidyScheduleV3||t._cycle||O.isSeasonal(t)||t.taskType==='laundry';
const progress=t=>!t.done&&(t.startedAt||t.elapsed||t.paused||(t.children||[]).some(c=>c.done||c.startedAt||c.elapsed));
const shape=t=>JSON.stringify([t.occasionKind||'',t.repeatDays||0,t.repeatMonths||0,t.repeatWeekdays||[],t.calendarSchedule||null,t.nextDue||'',t.dueDate||'',t.warningEnabled||false,t.openingReminder||false,t.assignedUserId||'',t.assigned||'',t.followupTitle||'',t.sideKind||'',t.taskType||'']);
const ref=(value,targets)=>typeof value==='string'?targets.has(value):!!value&&typeof value==='object'&&Object.values(value).some(v=>ref(v,targets));
function buildGroup(b,rows,suggested=false,keepId){

  // Keep an actual active task first, otherwise preserve the richest existing
  // subtask tree. Old unchosen defaults never outrank an owner-created task.
  const ordered=rows.slice().sort((a,z)=>Number(O.suppressedDefault(a))-Number(O.suppressedDefault(z))||Number(a.done)-Number(z.done)||z.children.length-a.children.length||Number(!!z.templateId)-Number(!!a.templateId)||M.taskCompletionTime(b,z)-M.taskCompletionTime(b,a)||a.id.localeCompare(z.id));
  const keep=keepId?ordered.find(t=>t.id===keepId):ordered[0];
  if(!keep)throw Error('Selected task no longer belongs to this group.');
  const others=ordered.filter(t=>t.id!==keep.id),losers=new Set(others.flatMap(t=>[...ids(t),...t.children.map(c=>c.id)]));
  let reason='';
  if(rows.some(t=>t._sharedId&&t._sharedId!==t.id))reason='Shared identity needs review';
  else if(rows.some(protectedTask))reason='Protected workflow';
  else if(others.some(t=>t.children.length))reason='Different subtask trees';
  else if(keep.done&&others.some(t=>!t.done&&!O.suppressedDefault(t)))reason='Keep the active task';
  else if(O.suppressedDefault(keep)&&others.some(t=>!O.suppressedDefault(t)))reason='Keep the existing user task';
  else if(!keep.image&&others.some(t=>t.image))reason='Keep the task with its image';
  else if(others.some(progress)||(!keep.done&&others.some(t=>!t.done&&t.children.length)))reason='Unfinished timer or progress';
  else if(others.some(t=>!t.done&&!O.suppressedDefault(t)&&shape(t)!==shape(keep)))reason='Different active settings';
  else if(others.some(t=>t.occasionKind&&!O.suppressedDefault(t)&&shape(t)!==shape(keep)))reason='Different maintenance dates';
  else if(new Set(rows.map(t=>t.templateId).filter(Boolean)).size>1)reason='Different saved definitions';
  else if(others.some(t=>t.image)||ref(b.features?.focusSessions,losers))reason='Private task image';
  else if(ref(b.features?.occasionPlans,losers)||ref(b.features?.occasionOccurrences,losers))reason='Linked occasion';
  else if((b.tasks||[]).some(t=>!losers.has(t.id)&&[t.generatedFrom,t.clearWayQuestId,t._cycle?.next].some(id=>losers.has(id))))reason='Linked task';
  const family=new Set(rows.flatMap(t=>[...ids(t),...t.children.map(c=>c.id)])),wins=(b.features.wins||[]).filter(w=>family.has(w.taskId)||family.has(w.rootId));
  return {key:suggested?JSON.stringify(['suggested',...rows.map(t=>t.id).sort()]):key(keep),keep,others,reason,suggested,count:wins.length,signature:JSON.stringify(rows.slice().sort((a,z)=>a.id.localeCompare(z.id)))};
}
function groups(b){
 const exact=new Map(),byScope=new Map(),out=[];
 for(const t of b.tasks||[])if(t.room&&!t.archived&&!t.mergedInto&&exactTitle(t)){
  const k=key(t);if(!exact.has(k))exact.set(k,[]);exact.get(k).push(t);
 }
 for(const rows of exact.values()){
  const k=JSON.stringify(scope(rows[0]));if(!byScope.has(k))byScope.set(k,[]);byScope.get(k).push(rows);
 }
 for(const buckets of byScope.values()){
  const remaining=new Set(buckets),synonyms=new Map();
  for(const rows of buckets){const k=suggestedTitle(rows[0]);if(!synonyms.has(k))synonyms.set(k,[]);synonyms.get(k).push(rows);}
  for(const sets of synonyms.values())if(sets.length>1){
   const g=buildGroup(b,sets.flat(),true);
   // Do not block an otherwise safe exact merge with an unsafe broad match.
   if(!g.reason){out.push(g);for(const r of sets)remaining.delete(r);}
  }
  // Only isolated, mutually unique spelling candidates are proposed. Never
  // form transitive fuzzy clusters (e.g. A~B~C does not imply A~C).
  const rest=[...remaining],matches=new Map(rest.map(r=>[r,rest.filter(s=>s!==r&&nearTitles(r[0],s[0]))]));
  for(const r of rest)if(remaining.has(r)&&matches.get(r).length===1){
   const s=matches.get(r)[0];if(!remaining.has(s)||matches.get(s).length!==1)continue;
   const g=buildGroup(b,[...r,...s],true);
   if(!g.reason){out.push(g);remaining.delete(r);remaining.delete(s);}
  }
  for(const r of remaining)if(r.length>1)out.push(buildGroup(b,r));
 }
 return out.sort((a,z)=>Number(a.suggested)-Number(z.suggested)||a.keep.room.localeCompare(z.keep.room)||a.keep.title.localeCompare(z.keep.title));
}
// A different retained identity is offered only if it passes the same
// safety checks as the recommended task. No arbitrary cross-room merges.
function keepChoices(b,g){
 if(!g||g.reason)return [];
 const rows=[g.keep,...g.others];
 return rows.filter(t=>!buildGroup(b,rows,g.suggested,t.id).reason);
}
function manualPlan(b,keepId,sourceId){
 if(!keepId||!sourceId||keepId===sourceId)throw Error('Choose two different tasks.');
 const tasks=b.tasks||[],find=id=>{const matches=tasks.filter(t=>t.id===id);return matches.length===1?matches[0]:null;};
 const keep=find(keepId),source=find(sourceId);
 if(!keep||!source||[keep,source].some(t=>t.archived||t.mergedInto||!t.room))throw Error('Choose two available room tasks.');
 if(JSON.stringify(scope(keep))!==JSON.stringify(scope(source)))throw Error('Tasks must belong to the same room and task type.');
 const g=buildGroup(b,[keep,source],true,keepId);
 const state=b.features?.browserSync||{};
 const signature=JSON.stringify([state.account||'',state.house||'',state.project||'',state.restoreEpoch??0,b.features?.connectedHouse||'',g.signature]);
 const reason=g.reason||([keep,source].some(t=>t.occasionKind||t.calendarSchedule||t.repeatDays||t.repeatMonths||t.repeatWeekdays?.length||t.warningEnabled||t.openingReminder||t.startedAt||t.children.some(c=>c.startedAt))?'Scheduled or running tasks need separate review':'')||
  (Boolean(keep.oneOff)!==Boolean(source.oneOff)||(keep.templateId||'')!==(source.templateId||'')?'Different saved or one-off task types':'')||
  (ids(keep).some(id=>ids(source).includes(id))?'Overlapping task identities':'')||
  (state.house&&(state.initial||!state.base)?'Finish connecting the household first':'');
 return {...g,signature,reason};
}
function manualChoices(b,keepId){
 const keep=(b.tasks||[]).find(t=>t.id===keepId);
 if(!keep||keep.archived||keep.mergedInto||!keep.room)return [];
 const rows=[];
 for(const t of b.tasks||[])if(t.id!==keepId&&!t.archived&&!t.mergedInto&&JSON.stringify(scope(t))===JSON.stringify(scope(keep))){
  const plan=manualPlan(b,keepId,t.id);if(!plan.reason)rows.push(plan);
 }
 return rows.sort((a,z)=>a.others[0].title.localeCompare(z.others[0].title));
}
function applyManual(b,keepId,sourceId,signature){
 const next=M.clone(b),plan=manualPlan(next,keepId,sourceId);
 if(plan.reason||plan.signature!==signature)throw Error((plan.reason||'Task group or household changed')+'. Nothing merged.');
 applyPlans(next,[plan]);Object.assign(b,next);return 1;
}
function apply(b,selected){
 if(new Set(selected.map(g=>g.key)).size!==selected.length)throw Error('Duplicate cleanup selection.');
 const next=M.clone(b),current=new Map(groups(next).map(g=>[g.key,g]));
 const plans=[];
 for(const row of selected){
  const g=current.get(row.key);if(!g||g.reason||g.signature!==row.signature||g.suggested&&row.approved!==true)throw Error('Task group changed or needs explicit approval. Nothing merged.');
  const chosen=row.keepId?buildGroup(next,[g.keep,...g.others],g.suggested,row.keepId):g;
  if(chosen.reason)throw Error(chosen.reason+'. Nothing merged.');
  plans.push(chosen);
 }
 applyPlans(next,plans);Object.assign(b,next);return selected.length;
}
function applyPlans(next,plans){
 for(const {keep,others} of plans){
  keep.mergedTaskIds=[...new Set([...ids(keep).filter(id=>id!==keep.id),...others.flatMap(ids)])];
  keep.doing=keep.doing||others.some(t=>!O.suppressedDefault(t)&&t.doing);
  keep.needsDone=keep.needsDone||others.some(t=>!O.suppressedDefault(t)&&t.needsDone);
  if(!keep.templateId){const linked=[...new Set(others.map(t=>t.templateId).filter(Boolean))];if(linked.length===1)keep.templateId=linked[0];}
  keep.notes=[...new Set([keep.notes,...others.map(t=>t.notes)].filter(Boolean))].join('\n');
  keep.tools=[...new Set([keep.tools,...others.map(t=>t.tools)].flatMap(t=>String(t||'').split('\n')).filter(Boolean))].join('\n');
  const remove=new Set(others.map(t=>t.id));for(const t of others){t.archived=true;t.mergedInto=keep.id;t.doing=false;t.needsDone=false;}
  next.doingOrder=next.doingOrder.filter(id=>!remove.has(id));if(keep.doing&&!next.doingOrder.includes(keep.id))next.doingOrder.push(keep.id);
 }
}
return Object.freeze({groups,keepChoices,apply,manualPlan,manualChoices,applyManual,ids});
});
