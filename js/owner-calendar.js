/* Owner-controlled calendar dates. No automatic imports or modifications to task history. */
(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./schedule-core.js'):root.TidySchedule,typeof module==='object'&&module.exports?require('./occasional.js'):root.TidyOccasional,typeof module==='object'&&module.exports?require('./seasonal-workflow.js'):root.TidySeasonalWorkflow);
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.TidyOwnerCalendar=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(S,OCC,SW){
 'use strict';
 const units=new Set(['once','days','months']);
 const eligible=t=>!!t&&!t.side&&!t.archived&&!t.mergedInto&&!t.calendarExcluded&&t.taskType!=='laundry'&&!t.littleOften&&!OCC?.suppressedDefault(t)&&(OCC?.isOccasional(t)||OCC?.isSeasonal(t));
 const iso=t=>S.parseDay(t)?t:'';
 function settings(t){
  const s=t.calendarSchedule;
  if(s&&typeof s==='object'&&units.has(s.unit))return {firstDue:s.firstDue||'',unit:s.unit,every:s.unit==='once'?1:Number(s.every)||1};
  return {firstDue:iso(t.nextDue)||iso(t.dueDate),unit:Number(t.repeatMonths)>0?'months':Number(t.repeatDays)>0?'days':'once',every:Number(t.repeatMonths)>0?Number(t.repeatMonths):Number(t.repeatDays)>0?Number(t.repeatDays):1};
 }
 function selection(tasks,selected){
  if(!Array.isArray(tasks)||!Array.isArray(selected))throw Error('Invalid calendar choices. No changes saved.');
  const candidates=new Map(tasks.filter(eligible).map(t=>[t.id,t]));
  if(new Set(selected.map(x=>x.id)).size!==selected.length)throw Error('Duplicate calendar choice. No changes saved.');
  const checked=new Map();
  for(const row of selected){
   if(!candidates.has(row.id))throw Error('Unknown calendar task. No changes saved.');
   if(!units.has(row.unit))throw Error('Choose Once, Days or Months. No changes saved.');
   if(!iso(row.firstDue))throw Error('Choose a valid first due date for '+candidates.get(row.id).title+'. No changes saved.');
   const every=Number(row.every);
   if(row.unit!=='once'&&(!Number.isInteger(every)||every<1||every>3650))throw Error('Choose a repeat interval from 1 to 3650 for '+candidates.get(row.id).title+'. No changes saved.');
   checked.set(row.id,{firstDue:row.firstDue,unit:row.unit,every:row.unit==='once'?1:every});
  }
  return checked;
 }
 function apply(tasks,selected){
  const checked=selection(tasks,selected); // Validate everything before a single mutation.
  for(const task of tasks){if(!eligible(task)||!checked.has(task.id))continue;
   task.calendarEnabled=true;task.calendarExcluded=false;task.calendarSchedule=checked.get(task.id);
  }
  return checked.size;
 }
 function dates(t,from,days){
  const setting=settings(t);
  // Only the current suggested date exists for occasional maintenance.
  // Later dates depend on when the owner actually completes the job.
  if(OCC.reminder(t)){const due=OCC.reminderDate(t);return due&&due>=from&&due<=S.addDays(from,days-1)?[due]:[];}
  if(!iso(setting.firstDue))return [];
  if(setting.unit==='once')return setting.firstDue>=from&&setting.firstDue<=S.addDays(from,days-1)&&!(t.skippedDates||[]).includes(setting.firstDue)?[setting.firstDue]:[];
  const proxy={...t,nextDue:setting.firstDue,dueDate:'',repeatDays:setting.unit==='days'?setting.every:0,repeatMonths:setting.unit==='months'?setting.every:0,repeatWeekdays:[],repeatRestDays:[]};
  return S.occurrenceDates(proxy,from,days);
 }
 function preview(board,from,days){
  if(!iso(from)||!Number.isInteger(days)||days<1||days>366)throw Error('Invalid calendar month.');
  const by=new Map(),counted=new Set();
  const tasks=new Map((board.tasks||[]).map(t=>[t.id,t])),linked=new Set(),planned=new Set();
  const put=(t,due,seasonalPlan=false)=>{
   const key=JSON.stringify([t.id,due]);if(planned.has(key))return;planned.add(key);
   const item={taskId:t.id,title:t.title,room:t.room,due,date:due,priority:Number(t.priority)||3,minutes:Number(t.estimate)>0?Number(t.estimate):null,moved:false,seasonalPlan,paused:!!t.paused};
   if(!by.has(due))by.set(due,{date:due,items:[],minutes:0});
   const row=by.get(due);row.items.push(item);row.minutes+=item.minutes||0;
  };
  // Seasonal workflow dates are already stored per occurrence. Do not make
  // a separate schedule, guess dates or duplicate an underlying task.
  const plans=new Map((board.features?.occasionPlans?.occurrences||[]).map(x=>[x.id,x.plan]));
  for(const o of board.features?.occasionOccurrences||[]){
   const plan=plans.get(o.id)||o.workflow;
   if(!plan)continue;
   for(const r of plan.items||[])if(r.taskId&&OCC?.isSeasonal(tasks.get(r.taskId)))linked.add(r.taskId);
   if(plan.closed||plan.settings?.tasksEnabled===false||!iso(o.eventDate))continue;
   for(const r of plan.items||[]){
    const t=tasks.get(r.taskId);if(!r.selected||!eligible(t)||!OCC?.isSeasonal(t)||!Number.isInteger(r.offset))continue;
    const due=S.addDays(o.eventDate,r.offset);
    if(!iso(due)||due<from||due>S.addDays(from,days-1)||due<o.preparationStartDate||due>o.endDate||(t.skippedDates||[]).includes(due))continue;
    put(t,due,true);counted.add(t.id);
   }
  }
  for(const t of board.tasks||[]){if(!eligible(t)||linked.has(t.id))continue;counted.add(t.id);
   for(const due of dates(t,from,days))put(t,due);
  }
  return {days:[...by.values()].sort((a,b)=>a.date.localeCompare(b.date)),sourceTaskCount:counted.size,from,through:S.addDays(from,days-1)};
 }
 // Bulk moves deliberately operate on offered occurrences, not arbitrary task
 // names. A seasonal change applies to one occasion only.
 function seasonalRefs(b,id){
  const plans=new Map((b.features?.occasionPlans?.occurrences||[]).map(x=>[x.id,x.plan]));
  return (b.features?.occasionOccurrences||[]).flatMap(o=>{
   const plan=plans.get(o.id)||o.workflow;
   return (plan?.items||[]).filter(r=>r.taskId===id&&r.selected&&!plan.closed&&plan.settings?.tasksEnabled!==false).map(r=>({o,plan,r}));
  });
 }
 function moveChoices(b,source){
  if(!iso(source))throw Error('Choose a valid source date.');
  const rows=preview(b,source,1).days[0]?.items||[];
  return rows.map(row=>{
   const t=(b.tasks||[]).find(t=>t.id===row.taskId);
   const refs=seasonalRefs(b,t.id).filter(({o,r})=>S.addDays(o.eventDate,r.offset)===source);
   let reason='',ref=null;
   if(t.startedAt||t.children?.some(c=>c.startedAt)||t.doing&&!t.done||OCC.added(t)&&!t.done||t.scheduleMakerManaged||t.tidyScheduleV3||t._cycle)reason='Task already in progress or managed separately';
   else if(row.seasonalPlan){
    if(refs.length!==1||!SW?.shareReady(b))reason='Seasonal link needs separate review';
    else{ref=refs[0];if((ref.plan.activated||[]).some(a=>a.definitionId===ref.r.definitionId))reason='Seasonal task already started';}
   }else if(!OCC.reminder(t)&&(settings(t).unit!=='once'||settings(t).firstDue!==source))reason='Recurring series: use its schedule editor';
   else if(OCC.reminder(t)&&OCC.reminderDate(t)!==source)reason='Reminder date changed';
   return {id:t.id,title:t.title,room:t.room,reason,seasonal:!!ref,signature:JSON.stringify([t,ref?.o||null,ref?.plan||null])};
  });
 }
 function movePlanned(b,source,destination,selected,today){
  if(!iso(source)||!iso(destination)||!iso(today)||destination<today||destination===source)throw Error('Choose a different date, today or later.');
  if(!Array.isArray(selected)||!selected.length||new Set(selected.map(r=>r.id)).size!==selected.length)throw Error('Select at least one planned task.');
  const available=new Map(moveChoices(b,source).map(r=>[r.id,r]));
  const updates=[];
  for(const row of selected){
   const current=available.get(row.id);
   if(!current||current.reason||current.signature!==row.signature)throw Error('A selected calendar task changed. Reopen the date. No changes saved.');
   const t=b.tasks.find(t=>t.id===row.id);
   if(t.skippedDates?.includes(destination))throw Error(t.title+': that date was previously skipped. Choose another date.');
   if(current.seasonal){
    const ref=seasonalRefs(b,t.id).find(({o,r})=>S.addDays(o.eventDate,r.offset)===source);
    const {o,plan,r}=ref;
    if(destination<o.preparationStartDate||destination>o.endDate)throw Error(t.title+': choose a date within the occasion window.');
    if(seasonalRefs(b,t.id).some(({o:other,r:rr})=>other.id!==o.id&&S.addDays(other.eventDate,rr.offset)===destination))throw Error(t.title+': another occasion already uses that date.');
    const offset=Math.round((S.parseDay(destination)-S.parseDay(o.eventDate))/86400000);
    updates.push(()=>{
     if(r.reminderOffset===r.offset&&!plan.reminded?.includes(r.definitionId))r.reminderOffset=offset;
     r.offset=offset;plan.override=true;
     b.features.seasonalEditedAt=new Date().toISOString();
     if(b.features.browserSync)b.features.seasonalSharedHouse=b.features.browserSync.house;
    });
   }else{
    updates.push(()=>{t.nextDue=destination;if(t.calendarSchedule)t.calendarSchedule.firstDue=destination;if(t.dueDate===source)t.dueDate=destination;});
   }
  }
  // Every selection and destination is validated before any write.
  for(const update of updates)update();
  return updates.length;
 }
 return Object.freeze({eligible,settings,selection,apply,dates,preview,moveChoices,movePlanned});
});
