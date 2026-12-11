/* Explicit, non-destructive same-room consolidation. Source IDs remain in
   archived families; completion and timing records are never rewritten. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./model.js'):root.TidyModel,typeof module==='object'&&module.exports?require('./occasional.js'):root.TidyOccasional);if(typeof module==='object'&&module.exports)module.exports=api;else root.TidyTaskCleanup=api;})(globalThis,function(M,O){
'use strict';
const titleKey=t=>String(t.title||'').normalize('NFKC').toLocaleLowerCase('en-GB').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const key=t=>JSON.stringify([t.room,!!t.side,titleKey(t)]);
const ids=t=>[...new Set([t.id,...(t.mergedTaskIds||[])])];
const protectedTask=t=>t.id.startsWith('tidy-care:')||t.dailyGrind||t.littleOften||t.careTask||t.generatedFrom||t.generatedFromWinId||t.clearWayQuestId||t.scheduleMakerManaged||t.tidyScheduleV3||t._cycle||O.isSeasonal(t)||t.taskType==='laundry';
const progress=t=>!t.done&&(t.startedAt||t.elapsed||t.paused||(t.children||[]).some(c=>c.done||c.startedAt||c.elapsed));
const shape=t=>JSON.stringify([t.occasionKind||'',t.repeatDays||0,t.repeatMonths||0,t.repeatWeekdays||[],t.calendarSchedule||null,t.nextDue||'',t.dueDate||'',t.warningEnabled||false,t.openingReminder||false,t.assignedUserId||'',t.assigned||'',t.followupTitle||'',t.sideKind||'',t.taskType||'']);
const ref=(value,targets)=>typeof value==='string'?targets.has(value):!!value&&typeof value==='object'&&Object.values(value).some(v=>ref(v,targets));
function groups(b){
 const map=new Map();
 for(const t of b.tasks||[])if(t.room&&!t.archived&&!t.mergedInto&&titleKey(t)){const k=key(t);if(!map.has(k))map.set(k,[]);map.get(k).push(t);}
 return [...map.values()].filter(rows=>rows.length>1).map(rows=>{
  // Keep an actual active task first, otherwise preserve the richest existing
  // subtask tree. Old unchosen defaults never outrank an owner-created task.
  const ordered=rows.slice().sort((a,z)=>Number(O.suppressedDefault(a))-Number(O.suppressedDefault(z))||Number(a.done)-Number(z.done)||z.children.length-a.children.length||Number(!!z.templateId)-Number(!!a.templateId)||M.taskCompletionTime(b,z)-M.taskCompletionTime(b,a)||a.id.localeCompare(z.id));
  const keep=ordered[0],others=ordered.slice(1),losers=new Set(others.flatMap(t=>[...ids(t),...t.children.map(c=>c.id)]));
  let reason='';
  if(rows.some(t=>t._sharedId&&t._sharedId!==t.id))reason='Shared identity needs review';
  else if(rows.some(protectedTask))reason='Protected workflow';
  else if(others.some(t=>t.children.length))reason='Different subtask trees';
  else if(others.some(progress)||(!keep.done&&others.some(t=>!t.done&&t.children.length)))reason='Unfinished timer or progress';
  else if(others.some(t=>!t.done&&!O.suppressedDefault(t)&&shape(t)!==shape(keep)))reason='Different active settings';
  else if(others.some(t=>t.occasionKind&&!O.suppressedDefault(t)&&shape(t)!==shape(keep)))reason='Different maintenance dates';
  else if(new Set(rows.map(t=>t.templateId).filter(Boolean)).size>1)reason='Different saved definitions';
  else if(others.some(t=>t.image)||ref(b.features?.focusSessions,losers))reason='Private task image';
  else if(ref(b.features?.occasionPlans,losers)||ref(b.features?.occasionOccurrences,losers))reason='Linked occasion';
  else if((b.tasks||[]).some(t=>!losers.has(t.id)&&[t.generatedFrom,t.clearWayQuestId,t._cycle?.next].some(id=>losers.has(id))))reason='Linked task';
  const family=new Set(rows.flatMap(t=>[...ids(t),...t.children.map(c=>c.id)])),wins=(b.features.wins||[]).filter(w=>family.has(w.taskId)||family.has(w.rootId));
  return {key:key(keep),keep,others,reason,count:wins.length,signature:JSON.stringify(rows.map(t=>t).sort((a,z)=>a.id.localeCompare(z.id)))};
 }).sort((a,z)=>a.keep.room.localeCompare(z.keep.room)||a.keep.title.localeCompare(z.keep.title));
}
function apply(b,selected){
 if(new Set(selected.map(g=>g.key)).size!==selected.length)throw Error('Duplicate cleanup selection.');
 const next=M.clone(b),current=new Map(groups(next).map(g=>[g.key,g]));
 for(const row of selected){const g=current.get(row.key);if(!g||g.reason||g.signature!==row.signature)throw Error('Task group changed or needs review. Nothing merged.');}
 for(const row of selected){const {keep,others}=current.get(row.key);
  keep.mergedTaskIds=[...new Set([...ids(keep).filter(id=>id!==keep.id),...others.flatMap(ids)])];
  keep.doing=keep.doing||others.some(t=>!O.suppressedDefault(t)&&t.doing);
  keep.needsDone=keep.needsDone||others.some(t=>!O.suppressedDefault(t)&&t.needsDone);
  if(!keep.templateId){const linked=[...new Set(others.map(t=>t.templateId).filter(Boolean))];if(linked.length===1)keep.templateId=linked[0];}
  keep.notes=[...new Set([keep.notes,...others.map(t=>t.notes)].filter(Boolean))].join('\n');
  keep.tools=[...new Set([keep.tools,...others.map(t=>t.tools)].flatMap(t=>String(t||'').split('\n')).filter(Boolean))].join('\n');
  const remove=new Set(others.map(t=>t.id));for(const t of others){t.archived=true;t.mergedInto=keep.id;t.doing=false;t.needsDone=false;}
  next.doingOrder=next.doingOrder.filter(id=>!remove.has(id));if(keep.doing&&!next.doingOrder.includes(keep.id))next.doingOrder.push(keep.id);
 }
 Object.assign(b,next);return selected.length;
}
return Object.freeze({groups,apply,ids});
});
