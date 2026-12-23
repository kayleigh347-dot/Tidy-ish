/* Step 10: separate care events and little-often counters using the existing shared wins. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TidyCare=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
const RULES=Object.freeze([
 {id:'cat',title:'Cat Tray',group:'cat',warning:'',type:'daily'},
 {id:'fish-topup',title:'Top up fish tank water',group:'fish',warning:'Aquatic life needs water.',type:'weekly'},
 {id:'fish-outside',title:'Clean fish tank glass (outside)',group:'fish',warning:'',type:'every-two'},
 {id:'fish-inside',title:'Clean fish tank glass (inside)',group:'fish',warning:'',type:'monthly'},
 {id:'isopods',title:'Feed and water isopods',group:'isopods',warning:'The isopods are hungry.',type:'monthly'},
 {id:'plants',title:'Water plants',group:'plants',warning:'',type:'plants'}
]);
// Definitions are browser-local; completion records use the existing shared win format.
const GROUPS=Object.freeze([['cat','Cat Tray'],['fish','Fish'],['isopods','Isopods'],['plants','Plants'],['custom','Other care']]);
const validGroup=g=>g==='aquatic'||GROUPS.some(([id])=>id===g);
function rules(board){
 const saved=board?.features?.careDefinitions||[],overrides=new Map(saved.map(r=>[r.id,r]));
 return RULES.map(r=>{const old=overrides.get(r.id);return {...r,...old,id:r.id,group:old?.group&&old.group!=='aquatic'?old.group:r.group,...(r.id==='cat'&&catTask(board)?{title:catTask(board).title}:{})};}).concat(saved.filter(r=>!RULES.some(x=>x.id===r.id)&&validGroup(r.group)).map(r=>({...r,group:r.group==='aquatic'?'custom':r.group})));
}
function inGroup(r,group){return group==='care'||r.group===group||group==='aquatic'&&r.group!=='cat';}
const rule=(id,board)=>rules(board).find(x=>x.id===id);
function saveRule(board,id,values,makeId){
 const old=id?rule(id,board):null;if(id&&!old)throw Error('Care task no longer exists.');
 const title=String(values.title??'').trim(),warning=String(values.warning??'').trim(),type=String(values.type),intervalDays=Number(values.intervalDays),escalationDays=Number(values.escalationDays??old?.escalationDays??1),group=String(values.group??old?.group??'custom');
 if(!title||title.length>140||warning.length>200||!['daily','weekly','every-two','monthly','plants','interval'].includes(type)||!validGroup(group)||type==='interval'&&(!Number.isInteger(intervalDays)||intervalDays<1||intervalDays>365||!Number.isInteger(escalationDays)||escalationDays<1||escalationDays>365))throw Error('Enter a care task name, category and valid reminder days (1–365).');
 const def={id:old?.id||'custom:'+makeId(),group,title,warning,type,...(type==='interval'?{intervalDays,escalationDays}:{})};
 const saved=board.features.careDefinitions,existing=saved.findIndex(x=>x.id===def.id);if(existing>=0)saved[existing]=def;else saved.push(def);if(def.id==='cat'&&catTask(board))catTask(board).title=def.title;return def;
}
function removeRule(board,id){if(RULES.some(r=>r.id===id))throw Error('Built-in care tasks cannot be removed.');if(!board.features.careDefinitions.some(r=>r.id===id))throw Error('Care task no longer exists.');selectDoing(board,id,false);board.features.careDefinitions=board.features.careDefinitions.filter(r=>r.id!==id);}
const QUICK_COLOURS=Object.freeze([['purple','Deep purple','#431149'],['teal','Teal','#06474C'],['indigo','Indigo','#2F2563'],['berry','Burgundy','#4F1236'],['navy','Navy','#031A42'],['green','Forest','#28533b']]);
function quickColour(t,index=0){return (QUICK_COLOURS.find(([id])=>id===t.quickColour)||QUICK_COLOURS[index%QUICK_COLOURS.length])[2];}
function archiveQuick(board,id){const t=board.tasks.find(t=>t.id===id&&t.littleOften&&!t.side&&!t.archived);if(!t)throw Error('Quick task no longer available.');t.archived=true;t.doing=false;t.needsDone=false;board.doingOrder=board.doingOrder.filter(x=>x!==id);}
const CARE_ID=id=>'tidy-care:'+id;
const CAT_TASK_ID=CARE_ID('cat');
function catTask(board){return (board?.tasks||[]).find(t=>t.id===CAT_TASK_ID||t._sharedId===CAT_TASK_ID);}
function legacyCatPending(board){const selected=board?.features?.catTrayDoingNow;return typeof selected==='string'&&!wins(board,'cat').some(w=>w.id===selected);}
function prepareCatTask(board,M,{select=false,reopen=false}={}){
 let t=catTask(board);
 if(t&&(t.archived||t.side||t.room!=='cats'||t.children.length||t.scheduleMakerManaged||t.occasionKind||t.littleOften))throw Error('The Cat Tray task must remain a single care task in Upstairs Landing. Review its saved task before continuing.');
 if(!t){
  if(!board.rooms.some(r=>r.id==='cats'&&!r.archived))throw Error('Upstairs Landing is not available.');
  t=M.task({id:CAT_TASK_ID,room:'cats',title:rule('cat',board).title,messImpact:'none'});
  M.add(board,t);
 }
 const wasSelected=legacyCatPending(board);
 if(t.done&&reopen)M.reactivate(board,t.id);
 if(!t.done&&(select||wasSelected))M.select(board,t.id,true);
 delete board.features.catTrayDoingNow;
 return t;
}
function assertCatTaskTransition(before,after){
 const old=catTask(before),t=catTask(after);
 if(!t){if(old)throw Error('Cat Tray is an existing care task. Use Not on it to remove it from Doing Now.');return;}
 const structural=x=>x&&JSON.stringify([x.room,!!x.side,!!x.archived,x.children?.length||0,!!x.scheduleMakerManaged,!!x.tidyScheduleV3,!!x.occasionKind,!!x.littleOften,x.section||'',!!x.repeatDays,!!x.repeatMonths,!!x.repeatWeekdays?.length,!!x.warningEnabled,!!x.calendarSchedule]);
 if(structural(old)===structural(t))return;
 if(t.room!=='cats'||t.side||t.archived||t.children?.length||t.scheduleMakerManaged||t.tidyScheduleV3||t.occasionKind||t.littleOften||t.section==='Seasonal'||t.repeatDays||t.repeatMonths||t.repeatWeekdays?.length||t.warningEnabled||t.calendarSchedule)throw Error('Cat Tray uses one care task and its existing reminder. Add separate tasks for subtasks or other schedules.');
}

const colour={green:'Not due',blue:'Due now',orange:'Overdue',red:'Seriously overdue',flashing:'Highest urgency'};
const midnight=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());
function addMonths(date,months){const d=new Date(date.getFullYear(),date.getMonth(),1),last=new Date(d.getFullYear(),d.getMonth()+months+1,0).getDate();return new Date(d.getFullYear(),d.getMonth()+months,Math.min(date.getDate(),last));}
function history(board,id=''){
 const known=new Set(rules(board).map(r=>CARE_ID(r.id)));
 return (board?.features?.wins||[]).filter(w=>typeof w.taskId==='string'&&w.taskId.startsWith('tidy-care:')&&(known.has(w.taskId)||w._kind==='care')&&(!id||w.taskId===CARE_ID(id))).slice().sort((a,b)=>(Date.parse(effectiveAt(b))||0)-(Date.parse(effectiveAt(a))||0));
}
function effectiveAt(w){const day=/^\d{4}-\d{2}-\d{2}$/.test(w?._dailyLogCorrectedDate)?w._dailyLogCorrectedDate:/^\d{4}-\d{2}-\d{2}$/.test(w?._effectiveDate)?w._effectiveDate:'';return day?day+'T12:00:00.000Z':w?.at;}
function wins(board,id){return (board?.features?.wins||[]).filter(w=>w.taskId===CARE_ID(id)).reverse().sort((a,b)=>Date.parse(effectiveAt(b))-Date.parse(effectiveAt(a)));}
function status(board,id,now=new Date()){
 const r=rule(id,board);if(!r)throw Error('Unknown care task');const last=wins(board,id)[0];
 if(!last)return {state:'blue',label:'Not yet recorded',days:null,last:null,warning:r.warning};
 const lastAt=effectiveAt(last),d=new Date(lastAt),days=Math.max(0,Math.floor((midnight(now)-midnight(d))/86400000));
 let state='green',escalation=0;
 if(r.type==='daily')state=days>=4?'flashing':days>=3?'red':days>=2?'orange':days>=1?'blue':'green';
 else if(r.type==='plants')state=days>=11?'flashing':days>=9?'red':days>=7?'orange':days>=6?'blue':'green';
 else if(r.type==='interval'){const lag=days-r.intervalDays,step=r.escalationDays??1;if(lag>=0){escalation=Math.min(3,Math.floor(lag/step));state=['blue','orange','red','flashing'][escalation];}}
 else if(r.type==='weekly'){
  if(days>=10){state='flashing';escalation=3;}else if(days>=9){state='red';escalation=2;}else if(days>=8){state='orange';escalation=1;}else if(days>=7)state='blue';
 }
 else if(r.type==='every-two'){
  if(days>=13){state='flashing';escalation=3+Math.floor((days-13)/2);}else if(days>=11){state='red';escalation=2;}else if(days>=9){state='orange';escalation=1;}else if(days>=7)state='blue';
 }
 else {const due=addMonths(d,1),lag=Math.floor((midnight(now)-midnight(due))/86400000);if(r.id==='isopods'){if(lag>=21){state='flashing';escalation=3+Math.floor((lag-21)/7);}else if(lag>=14){state='red';escalation=2;}else if(lag>=7){state='orange';escalation=1;}else if(lag>=0)state='blue';}else if(lag>=21){state='flashing';escalation=3+Math.floor((lag-21)/7);}else if(lag>=14){state='red';escalation=2;}else if(lag>=7){state='orange';escalation=1;}else if(lag>=0)state='blue';}
 const label=escalation?`${colour[state]} · stage ${escalation}`:colour[state];
 return {state,label,days,last:lastAt,warning:r.warning,escalation};
}
function complete(board,id,makeId,now=new Date()){
 const r=rule(id,board);if(!r||!Array.isArray(board?.features?.wins))throw Error('Care record unavailable.');const record={id:makeId(),taskId:CARE_ID(id),rootId:'',title:r.title,room:id==='cat'?'cats':'',at:now.toISOString(),minutes:0,measured:false,points:1,person:board.features.displayName||'Me',_kind:'care'};
 board.features.wins.push(record);return record;
}
function undo(board,id,completionId){const records=wins(board,id),target=completionId===undefined?records[0]:records.find(w=>w.id===completionId);if(!target)return false;board.features.wins=board.features.wins.filter(w=>w.id!==target.id);return true;}
// Care definitions are browser-local, as is their Doing Now selection.
 // The real shared completion record remains the single source of points/history.
function doingScope(board){const f=board.features;return JSON.stringify([f.browserSync?.account||'',f.browserSync?.house||f.connectedHouse||'']);}
function doingSelections(board){const state=board.features.careDoingNow;return state?.scope===doingScope(board)&&Array.isArray(state.rows)?state.rows:[];}
function doingWin(board,id){const row=doingSelections(board).find(x=>x.id===id);if(!row)return null;return wins(board,id).filter(w=>Date.parse(w.at)>=row.at&&!row.existing.includes(w.id)).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))[0]||null;}
function doingSelected(board,id){return doingSelections(board).some(x=>x.id===id)&&!doingWin(board,id);}
function selectDoing(board,id,on,now=Date.now()){
 if(id==='cat'||!rule(id,board))throw Error('Care task no longer available.');
 const rows=doingSelections(board).filter(x=>x.id!==id);
 if(on){if(doingSelected(board,id))return;rows.push({id,at:now,existing:wins(board,id).filter(w=>Date.parse(w.at)>=now).map(w=>w.id)});}
 board.features.careDoingNow={scope:doingScope(board),rows};
}
function littleOften(board,id,makeId,now=new Date()){
 const t=board.tasks.find(t=>t.id===id&&t.littleOften&&!t.side&&!t.archived);if(!t)throw Error('Quick task not found.');
 const record={id:makeId(),taskId:t.id,rootId:t.id,title:t.title,room:t.room||'',at:now.toISOString(),minutes:0,measured:false,points:1,person:board.features.displayName||'Me',_kind:'little-often'};board.features.wins.push(record);return record;
}
function littleWins(board,id){return (board.features.wins||[]).filter(w=>w.taskId===id&&w._kind==='little-often').reverse().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));}
function littleUndo(board,id,completionId){const records=littleWins(board,id),target=completionId===undefined?records[0]:records.find(w=>w.id===completionId);if(!target)return false;board.features.wins=board.features.wins.filter(w=>w.id!==target.id);return true;}
return Object.freeze({RULES,GROUPS,rules,inGroup,rule,saveRule,removeRule,QUICK_COLOURS,quickColour,archiveQuick,wins,history,status,complete,undo,littleOften,littleWins,littleUndo,colour,addMonths,CAT_TASK_ID,catTask,legacyCatPending,prepareCatTask,assertCatTaskTransition,doingSelections,doingWin,doingSelected,selectDoing});
});
