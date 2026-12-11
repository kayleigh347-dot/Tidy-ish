/* Step 11: default long-interval jobs from the owner's Base Schedule, no weekly wizard. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./base-schedule-95.js'):root.TidyBase95);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TidyOccasional=api;})(typeof globalThis!=='undefined'?globalThis:this,function(base){'use strict';
function effectiveMonths(row){
 const text=String(row?.sourceFrequency||'').trim().toLowerCase();
 // The owner's source has a handful of mistyped 6-monthly/2-monthly labels
 // which were previously converted to repeatMonths:1. Preserve the source,
 // repair only these explicit longer intervals in the occasional importer.
 const match=text.match(/^(\d+)\s*[- ]?\s*(?:monthly|onthly|montly)$/);
 if(match&&Number(match[1])>=2&&Number(match[1])<=120)return Number(match[1]);
 return Number(row?.repeatMonths)||0;
}
const BASE_ROWS=Array.isArray(base)?base:[],baseById=new Map(BASE_ROWS.map(row=>[row.id,row]));
const occasionalSection=row=>['Occasional','Seasonal'].includes(row?.section);
const OWNER_ROWS=BASE_ROWS.filter(occasionalSection).map(row=>({...row,repeatMonths:effectiveMonths(row)})).filter(x=>Number(x.repeatMonths)>=2||Number(x.seasonMonth)>=1);
// Existing misclassified imports remain untouched in the all-jobs manager.
// Their stable provenance, not a title or recurrence guess, determines display eligibility.
function isOccasional(t){
 if(t?.occasionKind!=='occasional')return false;
 const source=baseById.get(t.occasionSourceId)||baseById.get(String(t.id||'').replace(/^tidy-occasional:/,''));
 return !source||occasionalSection(source);
}
// Seasonal is a read-only projection of saved tasks, never a new schedule or migration.
// Explicit Base Schedule provenance takes precedence over names and intervals.
function seasonalSource(t){return baseById.get(t?.occasionSourceId)||baseById.get(String(t?.id||'').replace(/^tidy-occasional:/,''))||null;}
function isSeasonal(t){
 if(!t||typeof t.id!=='string')return false;
 const source=seasonalSource(t);
 if(source)return source.section==='Seasonal';
 // A seasonal month on an occasional job is maintenance timing, not a
 // celebration. Known source rows take precedence over legacy saved labels.
 return t.section==='Seasonal'&&!(t.occasionKind==='occasional'&&t.taskType==='maintenance');
}
// Old default imports were not individually chosen. Keep their data intact,
 // but never present them as obligations unless explicitly selected or worked on.
function suppressedDefault(t){
 return !!t&&t.occasionKind==='occasional'&&String(t.id||'').startsWith('tidy-occasional:')&&t.baseScheduleChosen!==true&&t.source!=='optional-library'&&!t.calendarSchedule&&!added(t);
}
function seasonalDate(t){return [t?.nextDue,t?.calendarSchedule?.firstDue,t?.dueDate].find(validDay)||'';}
const SEASONAL_GROUPS=Object.freeze([
 {id:'christmas',label:'🎄 Christmas',titles:['Christmas is coming','Pack away Christmas decorations','Christmas present planning']},
 {id:'halloween',label:'🎃 Halloween',titles:['Halloween planning']},
 {id:'valentines',label:'💝 Valentine’s Day',titles:["Valentine's Day planning"]},
 {id:'birthdays',label:'🎂 Birthdays',titles:['Birthday planning (set a date for each person)']},
 {id:'seasonal',label:'🌿 Other seasonal',titles:[]}
]);
function seasonalGroups(board,now=new Date()){
 if(!Number.isFinite(now.getTime()))throw Error('Invalid seasonal reference date.');
 const groups=new Map(SEASONAL_GROUPS.map(g=>[g.id,[]]));
 for(const task of board?.tasks||[]){
  if(task.archived||task.mergedInto||!isSeasonal(task)||suppressedDefault(task))continue;
  const label=seasonalSource(task)?.title||task.title;
  const event=SEASONAL_GROUPS.find(g=>g.id!=='seasonal'&&g.titles.includes(label)&& (g.id!=='birthdays'||!!seasonalDate(task)));
  groups.get(event?.id||'seasonal').push(task);
 }
 for(const rows of groups.values())rows.sort((a,b)=>{const da=seasonalDate(a)||'9999-12-31',db=seasonalDate(b)||'9999-12-31';return da.localeCompare(db)||String(a.title||'').localeCompare(String(b.title||''))||a.id.localeCompare(b.id);});
 return SEASONAL_GROUPS.filter(g=>groups.get(g.id).length).map(g=>({id:g.id,label:g.label,tasks:groups.get(g.id)}));
}
function validDay(day){if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;const d=new Date(day+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===day;}
function reminder(t){return isOccasional(t)&&!isSeasonal(t)&&!suppressedDefault(t)&&!t.archived&&!t.calendarExcluded&&!t.side&&!t.littleOften&&t.taskType!=='laundry';}
function added(t){return t.occasionalActive===true||!!t.doing||!!t.startedAt||Number(t.elapsed)>0&&!t.done||(!t.done&&(t.children||[]).some(c=>c.done||c.startedAt||Number(c.elapsed)>0));}
function reminderDate(t){if(!t)return '';return t.calendarSchedule?validDay(t.calendarSchedule.firstDue)?t.calendarSchedule.firstDue:'':[t.nextDue,t.dueDate].find(validDay)||'';}
function reminders(board){return (board.tasks||[]).filter(reminder).sort((a,b)=>(reminderDate(a)||'9999-12-31').localeCompare(reminderDate(b)||'9999-12-31')||a.title.localeCompare(b.title)||a.id.localeCompare(b.id));}
function ready(board,t,now=new Date()){const day=dayKey(now),date=reminderDate(t);return reminder(t)&&!t.scheduleMakerManaged&&!t.tidyScheduleV3&&!t._cycle&&(!added(t)||t.done)&&!(t.paused&&(!t.pauseUntil||t.pauseUntil>day))&&!!date&&date<=day;}
function activate(board,id,Model,now=new Date()){
 const t=board.tasks.find(x=>x.id===id);
 if(!t||!ready(board,t,now)||t.scheduleMakerManaged||t.tidyScheduleV3||t._cycle)throw Error('This occasional reminder is not available to add.');
 if(t.done)Model.reactivate(board,id);
 t.occasionalActive=true;delete t._occasionalUndo;
 // Use the existing task and child identities. No completion or new date.
 return t;
}
function dueTasks(board,now=new Date()){
 if(!Number.isFinite(now.getTime()))throw Error('Invalid check date.');
 return reminders(board).filter(t=>ready(board,t,now));
}
const dayKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
function seasonNext(month,from=new Date(),seasonDay=15){
 const m=Number(month),wanted=Number(seasonDay);if(!Number.isInteger(m)||m<1||m>12||!Number.isInteger(wanted)||wanted<1||wanted>31)throw Error('Choose a valid UK seasonal date.');
 const dayIn=(year)=>Math.min(wanted,new Date(year,m,0).getDate()),today=dayKey(from),candidate=year=>dayKey(new Date(year,m-1,dayIn(year)));
 const year=from.getFullYear();return candidate(year)>today?candidate(year):candidate(year+1);
}
function tasks(board){return (board.tasks||[]).filter(t=>t.occasionKind==='occasional').sort((a,b)=>(a.nextDue||'').localeCompare(b.nextDue||'')||a.title.localeCompare(b.title));}
function complete(board,id,Model,now=new Date()){
 const t=board.tasks.find(x=>x.id===id&&x.occasionKind==='occasional');if(!t)throw Error('Occasional task not found.');if(t.occasionalActive&&!t.done)throw Error('Complete the active task and its subtasks from the task list.');
 const at=now.toISOString(),old=t.nextDue||'',win={id:Model.uid(),taskId:t.id,rootId:t.id,title:t.title,room:t.room,at,minutes:0,measured:false,points:1,person:board.features.displayName||'Me',_kind:'occasional'};
 board.features.wins.push(win);t._occasionalUndo={winId:win.id,nextDue:old,calendarFirstDue:t.calendarSchedule?.firstDue||null};t.nextDue=t.seasonMonth?seasonNext(t.seasonMonth,now,t.seasonDay):Model.months(dayKey(now),Math.max(1,Number(t.repeatMonths)||1));if(t.calendarSchedule?.unit!=='once'&&t.calendarSchedule)t.calendarSchedule.firstDue=t.nextDue;t.completedAt=at;t.done=false;return win;
}
function undo(board,id){const t=board.tasks.find(x=>x.id===id&&x.occasionKind==='occasional');if(!t?._occasionalUndo)return false;const {winId,nextDue}=t._occasionalUndo;if(!board.features.wins.some(w=>w.id===winId))throw Error('Previous completion missing; history unchanged.');board.features.wins=board.features.wins.filter(w=>w.id!==winId);t.nextDue=nextDue;if(t.calendarSchedule&&t._occasionalUndo.calendarFirstDue!==null&&t._occasionalUndo.calendarFirstDue!==undefined)t.calendarSchedule.firstDue=t._occasionalUndo.calendarFirstDue;const previous=board.features.wins.filter(w=>w.taskId===id).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];t.completedAt=previous?.at||'';delete t._occasionalUndo;return true;}
function validate(input){const months=Number(input.repeatMonths),season=Number(input.seasonMonth)||0;if(!Number.isInteger(months)||months<1||months>120)throw Error('Occasional tasks repeat every 1 to 120 months.');if(!Number.isInteger(season)||season<0||season>12)throw Error('Seasonal month must be January–December, or none.');if(!input.title?.trim())throw Error('Enter a task name.');if(input.nextDue&&!/^\d{4}-\d{2}-\d{2}$/.test(input.nextDue))throw Error('Choose a valid date.');return {months,season};}
function staleChecks(board,now=new Date()){
 const today=dayKey(now);if(!Number.isFinite(now.getTime()))throw Error('Invalid check date.');
 const elapsed=at=>{if(typeof at!=='string'||!at.trim())return null;const d=new Date(at);if(!Number.isFinite(d.getTime())||d>now)return null;return Math.floor((Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())-Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()))/86400000);};
 return (board.tasks||[]).filter(t=>!t.occasionKind&&!t.archived&&!t.side&&!t.littleOften&&!t.dailyGrind&&!t.careTask&&!t.scheduleMakerManaged&&!t.tidyScheduleV3&&!t.oneOff&&t.showInSuggestions!==false&&!['care','laundry','little-often','pet','plant'].includes(t.taskType)&&!(t.paused&&(!t.pauseUntil||t.pauseUntil>today))&&Number.isFinite(Number(t.checkDays))&&Number(t.checkDays)>0).map(t=>{
  // A root win or the explicit whole-task completedAt is evidence of completion.
  // Child-only history after a reset cannot establish a full completion.
  const wins=(board.features?.wins||[]).filter(w=>w.taskId===t.id&&(!w.rootId||w.rootId===t.id));const candidates=[t.completedAt,...wins.map(w=>w.at)].filter(a=>elapsed(a)!==null).sort((a,b)=>Date.parse(b)-Date.parse(a));
  const lastDone=candidates[0],days=lastDone?elapsed(lastDone):null;return {task:t,days,lastDone};
 }).filter(x=>x.days!==null&&x.days>=Number(x.task.checkDays)).sort((a,b)=>b.days-a.days||a.task.title.localeCompare(b.task.title));
}
return Object.freeze({reminder,suppressedDefault,added,reminderDate,reminders,ready,activate,dueTasks,staleChecks,OWNER_ROWS,tasks,complete,undo,validate,seasonNext,dayKey,isOccasional,isSeasonal,seasonalDate,seasonalGroups});
});
