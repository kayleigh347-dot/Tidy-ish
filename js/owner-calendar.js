/* Owner-controlled calendar dates. No automatic imports or modifications to task history. */
(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./schedule-core.js'):root.TidySchedule,typeof module==='object'&&module.exports?require('./occasional.js'):root.TidyOccasional);
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.TidyOwnerCalendar=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(S,OCC){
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
 return Object.freeze({eligible,settings,selection,apply,dates,preview});
});
