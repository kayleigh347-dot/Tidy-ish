/* Optional task warning indicators. Keep these independent from ordinary check/suggestion intervals. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TidyCustomWarnings=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
const ORDER=Object.freeze({green:0,blue:1,orange:2,red:3,flashing:4});
const ICONS=Object.freeze({cat:'🐈',fish:'🐟',plant:'🪴',pet:'🐾',laundry:'🧺',default:'🔔'});
function validDay(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return false;const d=new Date(value+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;}
function addDays(day,count){if(!validDay(day)||!Number.isInteger(Number(count)))throw Error('Invalid warning date or interval.');const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+Number(count));return d.toISOString().slice(0,10);}
function dayDelta(today,due){if(!validDay(today)||!validDay(due))return null;return Math.round((Date.parse(today+'T00:00:00Z')-Date.parse(due+'T00:00:00Z'))/86400000);}
function status(task,today){if(!task?.warningEnabled)return null;const due=task.warningNextDue||task.warningFirstDue;if(!due||!validDay(due)||task.warningLastCompletedAt&&!task.warningNextDue)return {state:'green',label:task.warningLastCompletedAt?'Completed':'Not scheduled',days:null,due:''};const elapsed=dayDelta(today,due);if(elapsed===null)return {state:'green',label:'Not scheduled',days:null,due:''};if(elapsed<0)return {state:'green',label:'Not due',days:elapsed,due};if(elapsed===0)return {state:'blue',label:'Due now',days:0,due};const amber=Math.max(1,Number(task.warningAmberDays)||1),red=Math.max(amber+1,Number(task.warningRedDays)||2),flashing=Math.max(red+1,Number(task.warningFlashingDays)||3);const state=elapsed>=flashing?'flashing':elapsed>=red?'red':elapsed>=amber?'orange':'blue',label={blue:'Due now',orange:'Overdue',red:'Seriously overdue',flashing:'Highest urgency'}[state];return {state,label,days:elapsed,due};}
function shouldReactivate(task,today){if(!task?.warningEnabled||!task.done)return false;const due=task.warningNextDue||(!task.warningLastCompletedAt?task.warningFirstDue:'');return Number(task.warningRepeatDays)>0&&validDay(due)&&due<=today;}
function taskIcon(task){const text=((task?.title||'')+' '+(task?.taskType||'')).toLowerCase();if(/cat|kitten|litter/.test(text))return ICONS.cat;if(/fish|tank|aquatic/.test(text))return ICONS.fish;if(/plant|flower|water/.test(text))return ICONS.plant;if(/pet|dog|animal|feed/.test(text))return ICONS.pet;if(/laundry|wash|dryer/.test(text))return ICONS.laundry;return ICONS.default;}
function list(board,today){return (board?.tasks||[]).filter(task=>task.warningEnabled&&!task.archived).map(task=>({task,state:status(task,today),icon:taskIcon(task)})).sort((a,b)=>(ORDER[b.state?.state]||0)-(ORDER[a.state?.state]||0)||String(a.task.title||'').localeCompare(String(b.task.title||'')));}
// Explicit opt-in reminders; delivery is device-local.
function openingTasks(board,today){return (board?.tasks||[]).filter(t=>t.openingReminder===true&&!t.done&&!t.archived&&!(t.paused&&(!t.pauseUntil||t.pauseUntil>today))&&!t.littleOften&&!t.careTask&&!t.dailyGrind&&!t.scheduleMakerManaged&&!t.tidyScheduleV3&&t.section!=='Seasonal'&&!t.occasionKind);}
function openingKey(board,key){const f=board.features||{},sync=f.browserSync;return key+'-opening-reminder-v1:'+encodeURIComponent(String(sync?.house||'local')+'|'+String(sync?.account||f.displayName||'Me'));}
function claimOpening(storage,key,now){
 if(!Number.isSafeInteger(now)||now<=0)return false;
 try{const last=Number(storage.getItem(key)||0);if(Number.isFinite(last)&&last>0&&now-last<1800000)return false;storage.setItem(key,String(now));return true;}catch{return false;}
}
return Object.freeze({ORDER,ICONS,validDay,addDays,dayDelta,status,shouldReactivate,taskIcon,list,openingTasks,openingKey,claimOpening});
});
