/* Tidy-ish Focus and Clear the Way data rules. Pure calculations; no storage or network access. */
(function(root,factory){const api=factory(root.TidyQuestTime);if(typeof module==='object'&&module.exports)module.exports=api;else root.TidyQuestFocus=api;})(typeof globalThis!=='undefined'?globalThis:this,function(Time){'use strict';
const standardSteps=[
 'Grab a bin bag and 3 boxes/bags for 2.Important items, 2.Stuff from other rooms 3.Everything else',
 'Pick up important items in a bag and hang on the door handle.',
 'Pick up obvious rubbish and keep the bag in the room.',
 'Bag up dirty laundry, leave at door.',
 'Box items that don\'t belong; leave box near the door. -Do not leave the room.',
 'Place items with clear categories near their home. -No micro-sorting.',
 'Bag or box everything else. Do not sort.'
];
const praise=['That made some breathing room!','One little victory at a time.','The room is already feeling lighter.','Task cleared. On to the good stuff!','You made space for the next adventure.','That is plenty of progress to celebrate.'];
const ids=a=>[...new Set((Array.isArray(a)?a:[]).filter(x=>typeof x==='string'&&x.trim()))];
const cleanSteps=a=>ids((Array.isArray(a)?a:[]).map(s=>String(s).trim()).filter(s=>s&&s.length<=150)).slice(0,40);
function roomExists(board,room){return Array.isArray(board?.rooms)&&board.rooms.some(r=>r.id===room&&!r.archived);}
function laundryRoom(board,room){const r=board?.rooms?.find(x=>x.id===room);return /bedroom|bathroom/i.test(`${room} ${r?.name||''}`);}
function standard(room){return {id:'standard:'+room,room,name:'Clear the Way',scope:'shared',steps:standardSteps.slice(),followups:{}};}
function standardSelection(board,room){return standardSteps.filter((_,i)=>i!==3||laundryRoom(board,room));}
function routines(board,room,personal=[]){if(!roomExists(board,room))throw Error('Choose an existing room.');const shared=[standard(room),...(board.features?.routines||[]).filter(r=>r&&r.room===room&&!r.hidden&&r.scope!=='personal').map(r=>({...r,scope:'shared'}))];const mine=personal.filter(r=>r&&r.room===room&&r.scope==='personal');return [...shared,...mine].map(r=>({...r,steps:cleanSteps(r.steps)}));}
function personalVariation(source,steps,owner,makeId,name){if(!source?.room||!source.id||!owner||typeof makeId!=='function')throw Error('Choose a valid routine and member.');const clean=cleanSteps(steps);if(clean.length<1||clean.length>40||clean.some(s=>s.length>150))throw Error('Choose 1–40 valid Clear the Way Tasks.');return {id:makeId(),room:source.room,name:String(name||source.name+' · My version').trim(),scope:'personal',owner,baseRoutineId:source.id,steps:clean,followups:{...(source.followups||{})}};}
const recurring=t=>Number(t?.repeatDays)>0||Number(t?.repeatMonths)>0||!!t?.repeatWeekdays?.length;
const active=(t,today='')=>!t?.done&&!t?.archived&&!(t?.paused&&(!t.pauseUntil||!today||t.pauseUntil>today));
function eligible(board,room,today){if(!roomExists(board,room)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(today))throw Error('Select a room and valid date.');const groups={collected:[],mine:[],main:[],bonus:[],optional:[],future:[],side:[]},links=linkedTargets(board);for(const t of board.tasks||[]){if(t.room!==room||!active(t,today)||t.occasionKind==='occasional'&&!t.calendarExcluded&&!t.occasionalActive&&!t.doing&&!t.startedAt&&!(t.children||[]).some(c=>c.done||c.startedAt||c.elapsed))continue;if(t.side){groups.side.push(t);continue;}if(String(t.generatedFrom||'').startsWith('clear-way-session:')||links.has(t.id)){groups.collected.push(t);continue;}if(!recurring(t)){groups.mine.push(t);continue;}const due=t.occasionKind==='occasional'&&!t.calendarExcluded||t.scheduleMakerManaged||t.tidyScheduleV3?t.nextDue||t.dueDate||'':'';if(due&&due>today){groups.future.push(t);continue;}const level=Math.max(1,Math.min(5,Number(t.priority)||3));groups[level<=2?'main':level===3?'bonus':'optional'].push(t);}
 const order=(a,b)=>(Number(a.priority)||3)-(Number(b.priority)||3)||(a.nextDue||a.dueDate||'').localeCompare(b.nextDue||b.dueDate||'')||a.title.localeCompare(b.title);Object.values(groups).forEach(list=>list.sort(order));groups.collected.sort(collectedOrder);return groups;}
function doingEligible(board,today){const date=today||new Date().toISOString().slice(0,10);return (board.tasks||[]).filter(t=>t.doing&&active(t,date)).sort((a,b)=>(a.room||'').localeCompare(b.room||'')||(Number(a.priority)||3)-(Number(b.priority)||3)||a.title.localeCompare(b.title));}
function candidates(board,room,today,scope='room',tab='main'){if(scope==='doing')return doingEligible(board,today);const c=eligible(board,room,today);if(tab==='side')return c.side;const near=c.collected.filter(t=>/near their homes/i.test(t.title)),other=c.collected.filter(t=>!/near their homes/i.test(t.title));return [...near,...c.main,...[...c.mine,...other].sort((a,b)=>(Number(a.priority)||3)-(Number(b.priority)||3)||(a.nextDue||a.dueDate||'').localeCompare(b.nextDue||b.dueDate||'')||a.title.localeCompare(b.title)),...c.bonus,...c.optional,...c.future];}
function estimateInfo(task,board){const learned=Time?.learnedFor?.(board,task);const personal=Number(learned);if(Number.isFinite(personal)&&personal>0)return {minutes:personal,source:'learned'};const starting=Number(task?.estimate);if(Number.isFinite(starting)&&starting>0)return {minutes:starting,source:'task'};return {minutes:15,source:'starter'};}
function estimate(task,board){const value=estimateInfo(task,board).minutes;return Number.isFinite(value)&&value>0?Math.ceil(value):null;}
function metrics(board,selected){const lookup=new Map((board.tasks||[]).map(t=>[t.id,t])),list=ids(selected).map(i=>lookup.get(i)).filter(Boolean);return {count:list.length,minutes:list.reduce((n,t)=>n+(estimate(t,board)||0),0),unknown:list.filter(t=>estimate(t,board)===null).length};}
function recommend(board,room,today,{count=null,minutes=null,scope='room',tab='main'}={}){if(count!==null&&(!Number.isInteger(count)||count<1||count>100))throw Error('Choose 1–100 Tasks or no limit.');if(minutes!==null&&(!Number.isInteger(minutes)||minutes<1||minutes>1440))throw Error('Task time must be 1–1440 minutes or unlimited.');const chosen=[];let time=0;for(const task of candidates(board,room,today,scope,tab)){if(count!==null&&chosen.length>=count)break;const m=estimate(task,board);if(minutes!==null&&(m===null||time+m>minutes))continue;chosen.push(task.id);time+=m||0;}return chosen;}
function session(room,source=standard(room),scope='room'){return {version:2,room,scope:scope==='doing'?'doing':'room',phase:'pick',clearSkipped:false,addMethod:'manual',routineId:source.id,routineSourceId:source.id,steps:[],clearQuests:[],skippedClearIds:[],questIds:[],startedIds:[],replaceStarted:false,limitMinutes:null,limitCount:null,questTab:'main',praiseIndex:0};}
function inScope(task,room,scope){return !!task&&(scope==='doing'||task.room===room);}
function sanitize(input,board,room){if(!input||input.version!==2||input.room!==room||!roomExists(board,room))return null;const scope=input.scope==='doing'?'doing':'room',result=session(room,{id:String(input.routineId||'standard:'+room)},scope);result.clearSkipped=input.clearSkipped===true;result.addMethod=['amount','time','manual'].includes(input.addMethod)?input.addMethod:'manual';result.phase=['clear-choose','clear-active','clear-finished','pick','plan','active'].includes(input.phase)?input.phase:'clear-choose';result.routineSourceId=String(input.routineSourceId||result.routineId);result.steps=cleanSteps(input.steps);result.clearQuests=(Array.isArray(input.clearQuests)?input.clearQuests:[]).filter(e=>e&&typeof e.id==='string'&&typeof e.title==='string'&&e.title.trim()&&e.title.length<=150).slice(0,40).map(e=>({id:e.id,title:e.title,followup:typeof e.followup==='string'?e.followup:''}));if(new Set(result.clearQuests.map(e=>e.id)).size!==result.clearQuests.length)result.clearQuests=[];result.skippedClearIds=ids(input.skippedClearIds).filter(id=>result.clearQuests.some(e=>e.id===id));const lookup=new Map((board.tasks||[]).map(t=>[t.id,t]));result.questIds=ids(input.questIds).filter(id=>{const t=lookup.get(id);return inScope(t,room,scope)&&!t.done;});result.startedIds=ids(input.startedIds).filter(id=>inScope(lookup.get(id),room,scope));result.replaceStarted=input.replaceStarted===true&&result.startedIds.length>0;result.limitCount=Number.isInteger(input.limitCount)&&input.limitCount>=1&&input.limitCount<=100?input.limitCount:null;result.limitMinutes=Number.isInteger(input.limitMinutes)&&input.limitMinutes>=1&&input.limitMinutes<=1440?input.limitMinutes:null;result.questTab=input.questTab==='side'?'side':'main';result.praiseIndex=Number.isInteger(input.praiseIndex)?Math.abs(input.praiseIndex)%praise.length:0;return result;}
function clearWins(board,entry){return (board?.features?.wins||[]).filter(w=>w.taskId===entry.id);}
function collectedOrder(a,b){return Number(/near their homes/i.test(b.title))-Number(/near their homes/i.test(a.title))||(a.room||'').localeCompare(b.room||'')||a.title.localeCompare(b.title);}
const stableId=t=>String(t?._sharedId||t?.id||'');
function categoryBox(entry){return /clear categor|category box|categor(?:y|ies) near|box.*categor/i.test(String(entry?.title||''));}
function followupCandidates(board,room,entry){
 const title=followupTitle(entry);if(!title)return [];
 const normal=x=>String(x||'').trim().toLowerCase().replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' ');
 return (board.tasks||[]).filter(t=>t.room===room&&active(t)&&!t.archived&&!t.mergedInto&&!t.householdDeleted&&!t.occasionKind&&!t.littleOften&&!t.scheduleMakerManaged&&!t.tidyScheduleV3&&t.section!=='Seasonal'&&!String(t.id).startsWith('tidy-care:')&&!String(t.generatedFrom||'').startsWith('clear-way-session:')&&
 (normal(t.title)===normal(title)||categoryBox(entry)&&/\b(sort|organis[ez]\w*|put away|tidy|categor\w*)\b/i.test(t.title)))
 .sort((a,b)=>Number(normal(b.title)===normal(title))-Number(normal(a.title)===normal(title))||a.title.localeCompare(b.title));
}
function linkedTargets(board){
 const targets=new Set();
 for(const w of board.features?.wins||[]){
  const ref=w.clearWayTarget;if(!ref?.id)continue;
  const matches=(board.tasks||[]).filter(t=>stableId(t)===ref.id&&t.room===w.room);
  const same=matches.filter(t=>!!t.side===ref.side);
  const t=same.length===1?same[0]:matches.length===1?matches[0]:null;
  // A later recurring occurrence has its own identity, so completing the
  // linked occurrence never creates another box on the next cleaning day.
  if(t&&!t.done&&!t.archived&&!t.mergedInto&&!t.householdDeleted)targets.add(t.id);
 }
 return targets;
}
function collectedTasks(board,room,allRooms=false){
 const links=linkedTargets(board);
 return (board?.tasks||[]).filter(t=>(allRooms||t.room===room)&&!t.done&&!t.archived&&(String(t.generatedFrom||'').startsWith('clear-way-session:')||links.has(t.id)))
 .map(t=>links.has(t.id)?{...t,_clearWayExisting:true}:t).sort(collectedOrder);
}
function clearState(board,current){
 const quests=current?.clearQuests||[],skipped=new Set(current?.skippedClearIds||[]);
 const completed=quests.filter(e=>clearWins(board,e).length>0),unfinished=quests.filter(e=>!clearWins(board,e).length);
 // A real completion always wins over a local skip flag, including sync/Undo.
 return {total:quests.length,completed:completed.length,skipped:unfinished.filter(e=>skipped.has(e.id)).length,remaining:unfinished.filter(e=>!skipped.has(e.id))};
}
function recordClearWin(board,{room,entry,now,id,person,targetId=''}){if(!roomExists(board,room)||!entry?.id||!entry?.title||!Array.isArray(board.features?.wins))throw Error('Clear the Way Task could not be saved.');if(clearWins(board,entry).length)return false;if(board.features.wins.some(w=>w.id===id))throw Error('Completion record already exists.');const target=targetId?followupCandidates(board,room,entry).find(t=>t.id===targetId):null;
 if(targetId&&!target)throw Error('The linked task is no longer available. Choose again.');
 board.features.wins.push({id,taskId:entry.id,rootId:'',title:entry.title,room,at:now,minutes:0,measured:false,points:1,person:String(person||''),templateId:'',clearTheWay:true,...(target?{clearWayTarget:{id:stableId(target),side:!!target.side}}:{})});return true;}
function followupTitle(entry){
 if(typeof entry?.followup==='string'&&entry.followup.trim())return entry.followup.trim().slice(0,180);
 const title=String(entry?.title||'').toLowerCase();
 if(/^grab a bin bag\b/.test(title))return '';
 if(title.includes('important items'))return 'Put away the important items from the door-handle bag';
 if(title.includes("don't belong")||title.includes('other rooms'))return 'Return items from other rooms to their homes';
 if(categoryBox(entry))return 'Put away items placed near their homes';
 if(title.includes('everything else')||title.includes('bag or box'))return 'Sort and put away collected bags or boxes';
 return '';
}
function addFollowup(board,room,entry,makeTask,{makeChild,groupId=entry.id,names=[]}={}){
 if(!entry?.followup||!entry.id||clearWins(board,entry).some(w=>w.clearWayTarget))return false;
 const marker='clear-way-session:'+entry.id;
 if(board.tasks.some(t=>t.generatedFrom===marker))return false;
 if(categoryBox(entry)&&typeof makeChild==='function'){
  const prefix='clear-way-category:'+encodeURIComponent(entry.id)+':';
  if(board.tasks.some(t=>(t.children||[]).some(c=>c.id.startsWith(prefix))))return false;
  const titles=ids(names.map(n=>String(n).trim().slice(0,120))).slice(0,40).map(n=>'Put away: '+n);
  const children=(titles.length?titles:['Put away collected category items']).map((title,i)=>makeChild({id:prefix+i,title}));
  let root=board.tasks.find(t=>t.id==='clear-way-category-group:'+encodeURIComponent(groupId)&&t.room===room&&!t.side&&String(t.generatedFrom||'').startsWith('clear-way-session:')&&!t.done&&!t.archived&&!t.paused&&!t.startedAt&&!t.elapsed&&!(t.children||[]).some(c=>c.done||c.startedAt||c.elapsed));
  if(root){root.children.push(...children);root.wasParent=true;return true;}
  const rootId='clear-way-category-group:'+encodeURIComponent(board.tasks.some(t=>t.id==='clear-way-category-group:'+encodeURIComponent(groupId))?entry.id:groupId);
  if(board.tasks.some(t=>t.id===rootId||(t.children||[]).some(c=>c.id===rootId)))throw Error('Category sorting identity already exists. Nothing changed.');
  board.tasks.push(makeTask({id:rootId,room,title:'Put away items placed near their homes',priority:4,doing:false,side:false,generatedFrom:marker,children,wasParent:true}));return true;
 }
 const t=makeTask({id:'clear-way-followup:'+encodeURIComponent(entry.id),room,title:entry.followup,priority:entry.title.toLowerCase().includes('important')?1:4,doing:false,side:false,generatedFrom:marker});
 if(board.tasks.some(x=>x.id===t.id))throw Error('Collected-item identity already exists. Nothing changed.');
 board.tasks.push(t);return true;
}
return Object.freeze({standardSteps,praise,standard,standardSelection,laundryRoom,routines,personalVariation,eligible,doingEligible,candidates,estimate,estimateInfo,metrics,recommend,session,sanitize,uniqueIds:ids,cleanSteps,collectedTasks,linkedTargets,categoryBox,followupCandidates,clearState,clearWins,recordClearWin,followupTitle,addFollowup});
});
