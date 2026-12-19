/* Tidy-ish Step 02: read-through Quest Library, not an independent task database.
   Real task IDs/history remain in board.tasks. Suggestions are opt-in only. */
(function(root,factory){
  const source=typeof module==='object'&&module.exports?require('./base-schedule-95.js'):root.TidyBase95;
  const api=factory(source||[],()=>typeof module==='object'&&module.exports?require('./occasional.js'):root.TidyOccasional);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.TidyQuestLibrary=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(BASE,occasional){
'use strict';
const roomFor=category=>({'Bathroom':'bathroom','Master Bedroom':'master',"Penny's Bedroom":'penny','Living Room':'living','Kitchen':'kitchen','Entrance':'entrance','Upstairs Landing':'cats','Craft & Storage':'storage'})[category]||'';
const SUGGESTIONS=Object.freeze(BASE.map(row=>Object.freeze({id:'preset:'+row.id,sourceId:row.id,room:roomFor(row.category),roomLabel:roomFor(row.category)?'':'Whole house',title:row.title,taskType:row.taskType||'cleaning',tags:[...(row.tags||[]),row.section||'Room tasks'],priority:Number(row.priority)||3,messImpact:'normal',estimate:Number(row.minutes)||0,repeatDays:Number(row.repeatDays)||0,repeatMonths:Number(row.repeatMonths)||0,seasonMonth:Number(row.seasonMonth)||0,seasonDay:Number(row.seasonDay)||15,checkDays:Number(row.checkDays)||0,conditionMode:row.conditionMode||'as-needed',subtasks:row.subtasks||[],tools:row.tools||'',notes:row.notes||'',section:row.section||'Room tasks',kind:'suggestion'})));
const GROUPS=[
 ['toilet','loo','wc','lavatory'],['bathroom','washroom','bath'],['vacuum','hoover','vacuuming','carpet'],
 ['rubbish','trash','bin','bins','garbage'],['worktop','worktops','counter','counters','countertop','countertops','surface','surfaces'],
 ['sink','basin'],['tap','taps','faucet'],['tidy','organise','organize','sort','declutter'],
 ['mop','wash','floor'],['dust','dusting'],['shelf','shelves'],['glass','mirror','mirrors']
];
const equivalents=new Map();for(const group of GROUPS)for(const word of group)equivalents.set(word,new Set(group));
const words=x=>String(x||'').toLocaleLowerCase('en-GB').match(/[\p{L}\p{N}]+/gu)||[];
const fold=x=>words(x).join(' ');
const tags=t=>Array.isArray(t.tags)?t.tags.map(x=>String(x).trim()).filter(Boolean):typeof t.tags==='string'?t.tags.split(/[,\n]/).map(x=>x.trim()).filter(Boolean):[];
function kindAllowed(t){
 if(t.side||t.archived||t.littleOften||t.dailyGrind||t.careTask||t.scheduleMakerManaged||t.tidyScheduleV3)return false;
 if(['care','laundry','little-often','pet','plant'].includes(t.taskType))return false;
 // Legacy care tasks without taskType exist in older boards.
 if(/^(cat tray|fish tank|isopod|water plants|feed (?:the )?fish|feed (?:the )?cat)/i.test(t.title||''))return false;
 return true;
}
function scoring(item,q){
 if(!q.trim())return 1;
 const all=[...new Set(words(q))];if(!all.length)return 1;
 const title=fold(item.title),sub=(item.children||[]).map(c=>fold(c.title)).join(' '),tag=tags(item).map(fold).join(' ');
 const note=fold(item.notes),place=fold(item.roomName),extra=[title,sub,tag,note].join(' ');
 let score=0;
 for(const term of all){
  const aliases=equivalents.get(term)||new Set([term]);
  let value=0;
  const contains=(s)=>words(s).some(x=>x===term||term.length>=4&&x.startsWith(term));
  if(contains(title))value=50;
  else if(contains(sub))value=36;
  else if(contains(tag))value=30;
  else if(contains(note))value=18;
  else if([...aliases].some(a=>words(extra).some(x=>x===a||x.startsWith(a)&&a.length>=4)))value=14;
  else if(words(place).some(x=>x===term||x.startsWith(term)))value=4;
  if(!value)return 0;
  score+=value;
 }
 return score;
}
const MATCH_STOP_WORDS=new Set(['a','an','and','down','for','of','the','to','up','your','my']);
function matchWords(value){return words(value).filter(word=>!MATCH_STOP_WORDS.has(word)).slice(0,24);}
function editDistance(a,b){
 if(a===b)return 0;if(Math.abs(a.length-b.length)>2)return 3;
 let previous=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const current=[i];let rowMin=i;
  for(let j=1;j<=b.length;j++){
   const value=Math.min(current[j-1]+1,previous[j]+1,previous[j-1]+(a[i-1]===b[j-1]?0:1));
   current[j]=value;rowMin=Math.min(rowMin,value);
  }
  if(rowMin>2)return 3;previous=current;
 }
 return previous[b.length];
}
function wordSimilarity(a,b){
 if(a===b)return 1;
 if((equivalents.get(a)||new Set()).has(b))return .94;
 if(Math.min(a.length,b.length)>=4&&(a.startsWith(b)||b.startsWith(a)))return .86;
 const length=Math.max(a.length,b.length),distance=editDistance(a,b),limit=length>=8?2:1;
 return distance<=limit&&1-distance/length>=.72?1-distance/length:0;
}
function titleSimilarity(query,title){
 const q=matchWords(query),target=matchWords(title);if(!q.length||!target.length)return {score:0,qCoverage:0,tCoverage:0,bestWord:0};
 const pairs=[];
 q.forEach((left,qi)=>target.forEach((right,ti)=>{const value=wordSimilarity(left,right);if(value)pairs.push({qi,ti,value});}));
 pairs.sort((a,b)=>b.value-a.value);
 const usedQ=new Set(),usedT=new Set();let total=0,bestWord=0;
 for(const pair of pairs){if(usedQ.has(pair.qi)||usedT.has(pair.ti))continue;usedQ.add(pair.qi);usedT.add(pair.ti);total+=pair.value;bestWord=Math.max(bestWord,pair.value);}
 const qCoverage=total/q.length,tCoverage=total/target.length,score=qCoverage+tCoverage?2*qCoverage*tCoverage/(qCoverage+tCoverage):0;
 return {score,qCoverage,tCoverage,bestWord};
}
function savedTaskCandidates(board){
 const rooms=new Map((board.rooms||[]).map(r=>[r.id,r.name])),hidden=new Set(board.features?.hiddenTemplates||[]),candidates=[],seen=new Set();
 const add=(item,sourceType)=>{
  if(!item||!item.title||!kindAllowed(item))return;
  const room=String(item.room||''),key=`${room}|${fold(item.title)}`;
  const previous=seen.has(key);
  if(previous){if(sourceType!=='template')return;const at=candidates.findIndex(row=>row.key===key);if(at>=0)candidates.splice(at,1);}
  seen.add(key);candidates.push({...item,sourceType,room,roomName:rooms.get(room)||'General',key});
 };
 for(const item of board.tasks||[])if(!item.archived)add(item,'task');
 for(const item of board.features?.templates||[])if(!hidden.has(item.id))add(item,'template');
 return candidates;
}
function matchSavedTask(board,query,room=''){
 const value=String(query||'').trim();if(value.length>160)return null;
 const normalized=fold(value);if(!normalized||matchWords(value).length===0)return null;
 const candidates=savedTaskCandidates(board).map(item=>{
  const similarity=titleSimilarity(value,item.title),sameRoom=!!room&&item.room===room;
  const oneWordAllowed=matchWords(value).length===1&&sameRoom&&similarity.qCoverage>=.9&&similarity.bestWord>=.9;
  const strong=similarity.score>=.74&&similarity.qCoverage>=.67&&similarity.tCoverage>=.55;
  return {...item,matchScore:similarity.score+(sameRoom ? .1 : 0),matchSimilarity:similarity,sameRoom,eligible:strong||oneWordAllowed};
 }).filter(item=>item.eligible).sort((a,b)=>b.matchScore-a.matchScore||Number(b.sameRoom)-Number(a.sameRoom)||Number(b.sourceType==='template')-Number(a.sourceType==='template'));
 const best=candidates[0];if(!best)return null;
 if(candidates[1]&&best.matchScore-candidates[1].matchScore<.08)return null;
 return best;
}
// Autocomplete is a bounded, read-only list: literal substrings first,
// then known alternative words and close spelling. Never inserts a task.
function isDoLaterTask(t,M){
 return !!(t&&M&&kindAllowed(t)&&!t.done&&!t.doing&&!M.paused(t)&&!M.repeat(t)&&!t.calendarEnabled&&!t.occasionKind&&!t.seasonMonth&&!t.nextDue);
}
function selectDoLaterTask(board,id,M){
 const t=(board.tasks||[]).find(row=>row.id===id);
 if(t&&t.doing&&!t.done)return false;
 if(!isDoLaterTask(t,M))throw Error('This Do Later task is no longer available. Nothing changed.');
 M.select(board,id,true);return true;
}
function autocompleteSavedTasks(board,query,room='',limit=6,M=null){
 const value=String(query||'').trim();
 if(!value||value.length>160)return [];
 const normalized=fold(value),terms=matchWords(value);
 if(!normalized||!terms.length)return [];
 const max=Math.max(1,Math.min(8,Number(limit)||6));
 const later=M?(board.tasks||[]).filter(t=>isDoLaterTask(t,M)).map(t=>({...t,sourceType:'do-later',room:String(t.room||''),roomName:(board.rooms||[]).find(r=>r.id===t.room)?.name||'General'})):[];
 const laterIds=new Set(later.map(t=>t.id));
 const candidates=[...later,...savedTaskCandidates(board).filter(t=>t.sourceType!=='task'||!laterIds.has(t.id))];
 return rankedTitleMatches(candidates,value,room).slice(0,max);
}
function rankedTitleMatches(candidates,value,room){
 const normalized=fold(value),terms=matchWords(value);
 if(!normalized||!terms.length||value.length>160)return [];
 return candidates.map(item=>{
  const title=fold(item.title),sameRoom=!!room&&item.room===room;
  let rank=0;
  if(title===normalized)rank=500;
  else if(title.startsWith(normalized))rank=400;
  else if(title.includes(normalized))rank=300;
  else if(value.length>=3){
   const similar=titleSimilarity(value,item.title);
   const strong=similar.score>=.74&&similar.qCoverage>=.67&&similar.tCoverage>=.55;
   const singleWord=terms.length===1&&similar.qCoverage>=.85&&similar.bestWord>=.85;
   if(strong||singleWord)rank=150+similar.score*100;
  }
  return {...item,autocompleteRank:rank?rank+(sameRoom?15:0):0,sameRoom};
 }).filter(item=>item.autocompleteRank>0)
  .sort((a,b)=>Number(b.sameRoom)-Number(a.sameRoom)||b.autocompleteRank-a.autocompleteRank||Number(b.sourceType==='do-later')-Number(a.sourceType==='do-later')||a.title.localeCompare(b.title)||a.roomName.localeCompare(b.roomName));
}

// The room library and Add Task use the same title matcher.
function librarySearchMatches(board,query,room,{allRooms=false,now=Date.now()}={}){
 const value=String(query||'').trim();
 if(!value)return {saved:[],recent:[]};
 const names=new Map((board.rooms||[]).map(r=>[r.id,r.name]));
 const scope=t=>(allRooms||t.room===room)&&(!t.room||board.rooms.some(r=>r.id===t.room&&!r.archived))&&kindAllowed(t)&&!t.householdDeleted&&!t.mergedInto&&!t.occasionKind&&!t.occasionSourceId&&!t.seasonMonth;
 const decorate=(t,sourceType)=>({...t,sourceType,roomName:names.get(t.room)||'General'});
 const hidden=new Set(board.features?.hiddenTemplates||[]);
 const saved=rankedTitleMatches((board.features?.templates||[]).filter(t=>scope(t)&&!hidden.has(t.id)).map(t=>decorate(t,'template')),value,room);
 if(saved.length)return {saved,recent:[]};
 const candidates=(board.tasks||[]).filter(t=>scope(t)&&t.done&&!linkedTemplate(board,t)&&!duplicateSaved(board,t)&&!t.templateId&&!t.generatedFrom&&!hasActiveDuplicate(board,t.title,t.room,t.side,t.id)).map(t=>({...decorate(t,'recent-completed'),lastCompleted:wholeTaskLast(board,t,now)})).filter(t=>{const at=Date.parse(t.lastCompleted);return Number.isFinite(at)&&at<=now&&now-at<=CUSTOM_VISIBLE_MS;});
 const seen=new Set();
 const recent=rankedTitleMatches(candidates.sort((a,b)=>b.lastCompleted.localeCompare(a.lastCompleted)),value,room).filter(t=>{const key=savedKey(t);if(seen.has(key))return false;seen.add(key);return true;});
 return {saved,recent};
}

function draftFromSavedTask(item){
 if(!item)return null;
 return {
  title:String(item.title||''),children:(item.children||[]).map(child=>({title:String(child.title||'')})),
  tools:String(item.tools||''),notes:String(item.notes||''),estimate:Number(item.estimate)||0,
  priority:Number(item.priority)||3,effort:String(item.effort||''),messImpact:String(item.messImpact||'normal'),
  tags:tags(item),taskType:String(item.taskType||'cleaning')
 };
}
function findDuplicateTask(board,title,room='',side=false,excludeId=''){
 const normalized=fold(title);if(!normalized)return null;
 return (board.tasks||[]).find(item=>item.id!==excludeId&&!item.archived&&!!item.side===!!side&&String(item.room||'')===String(room||'')&&fold(item.title)===normalized)||null;
}
// Hidden, unchosen catalogue imports are suggestions, not active copies.
const availableOccurrence=t=>!t.archived&&!t.mergedInto&&!t.householdDeleted&&!occasional()?.suppressedDefault(t);
function hasActiveDuplicate(board,title,room='',side=false,excludeId=''){
 const key=savedKey({title,room,side});
 return !!fold(title)&&(board.tasks||[]).some(t=>t.id!==excludeId&&availableOccurrence(t)&&!t.done&&savedKey(t)===key);
}
// The Add Task form is a new occurrence, not a historical edit. Reuse an
// explicitly chosen or unambiguous saved definition when the room/type match.
function prepareNewTask(board,draft,preferredId=''){
 const key=savedKey(draft);
 const options=(board.features.templates||[]).filter(t=>savedKey(t)===key&&t.taskType===draft.taskType&&!(board.features.hiddenTemplates||[]).includes(t.id)&&kindAllowed({...t,side:false})&&!t.occasionKind&&!t.occasionSourceId&&!t.seasonMonth&&!t.generatedFrom);
 const selected=options.find(t=>t.id===preferredId)||(options.length===1?options[0]:null);
 const lineage=selected?savedLineage(selected):null;
 const active=(board.tasks||[]).find(t=>availableOccurrence(t)&&!t.done&&t.room===draft.room&&!!t.side===!!draft.side&&(savedKey(t)===key||(lineage&&(lineage.templateIds.has(t.templateId)||lineage.sourceIds.has(t.id)||lineage.sourceIds.has(t._sharedId)))));
 if(active)throw Error('An unfinished task with this title already exists in this room. Use or resume that task instead.');
 // No reactivation or rewriting of old task IDs, notes, timer records or wins.
 if(selected)draft.templateId=selected.id;
 return draft;
}
function catalogue(board,opts={}){
 const rooms=new Map((board.rooms||[]).map(r=>[r.id,r.name]));
 const hidden=new Set(board.features?.hiddenTemplates||[]),existing=new Set();
 const active=(board.tasks||[]).filter(kindAllowed).map(t=>({...t,kind:'task',roomName:rooms.get(t.room)||'General',tags:tags(t)}));
 for(const t of active)existing.add(`${t.room}|${fold(t.title)}`);
 const templates=(board.features?.templates||[]).filter(t=>!hidden.has(t.id)&&kindAllowed(t))
  .map(t=>({...t,kind:'template',roomName:rooms.get(t.room)||'General',tags:tags(t)}));
 for(const t of templates)existing.add(`${t.room}|${fold(t.title)}`);
 const suggestions=SUGGESTIONS.filter(t=>(!t.room||rooms.has(t.room))&&!existing.has(`${t.room}|${fold(t.title)}`)&&!active.some(x=>fold(x.title)===fold(t.title)&&(!t.room||!x.room||x.room===t.room)))
  .map(t=>({...t,roomName:t.room?rooms.get(t.room):t.roomLabel||'Whole house',tags:tags(t)}));
 const options={room:'all',kind:'all',priority:'all',tag:'',query:'',...opts};
 return [...active,...templates,...suggestions].filter(t=>
   (options.room==='all'||t.room===options.room||!t.room)&&
   (options.kind==='all'||t.kind===options.kind)&&
   (options.priority==='all'||Number(t.priority)===Number(options.priority))&&
   (!options.tag||tags(t).some(tag=>fold(tag)===fold(options.tag)))
 ).map(t=>({...t,searchScore:scoring(t,options.query)})).filter(t=>t.searchScore>0)
  .sort((a,b)=>b.searchScore-a.searchScore||({task:0,template:1,suggestion:2}[a.kind]-{task:0,template:1,suggestion:2}[b.kind])||a.title.localeCompare(b.title));
}
function availableTags(board){return [...new Set([...board.tasks,...(board.features?.templates||[]),...SUGGESTIONS].filter(kindAllowed).flatMap(tags))].sort((a,b)=>a.localeCompare(b));}
function suggestion(id){return SUGGESTIONS.find(s=>s.id===id)||null;}
function addSuggestion(board,id,M){
 const choice=suggestion(id);if(!choice||choice.room&&!board.rooms.some(r=>r.id===choice.room))throw Error('This library suggestion is unavailable.');
 const matching=board.tasks.find(t=>fold(t.title)===fold(choice.title)&&(!choice.room||!t.room||t.room===choice.room));
 if(matching)return {id:matching.id,added:false};
 const occasional=['Occasional','Seasonal'].includes(choice.section)&&(choice.repeatMonths>=2||choice.seasonMonth>0),idForTask=M.uid();
 const nextDue='';
 const created=M.task({id:idForTask,room:choice.room,title:choice.title,priority:choice.priority,messImpact:choice.messImpact,taskType:choice.taskType,tags:[...choice.tags],estimate:choice.estimate,repeatDays:choice.repeatDays,repeatMonths:choice.repeatMonths,seasonMonth:choice.seasonMonth,seasonDay:choice.seasonDay,nextDue,occasionKind:occasional?'occasional':'',occasionalActive:occasional,calendarEnabled:false,occasionSourceId:occasional?choice.sourceId:'',checkDays:choice.checkDays,conditionMode:choice.conditionMode,tools:choice.tools,notes:choice.notes,section:choice.section,source:'optional-library',children:[]});
 created.children=choice.subtasks.map(x=>M.child({title:typeof x==='string'?x:x.title||'',followupTitle:typeof x==='string'?'':x.followupTitle||'',parentId:created.id}));
 M.add(board,created);return {id:created.id,added:true};
}
// Custom-library visibility is a projection, never a task deletion or history mutation.
const CUSTOM_VISIBLE_MS=30*24*60*60*1000,LIBRARY_UNDO_MS=24*60*60*1000;
const removalStamp=now=>{const at=Number(now);if(!Number.isSafeInteger(at)||at<=0)throw Error('Invalid library removal date.');return at;};
function recentRemoval(at,now){return Number.isSafeInteger(at)&&at>0&&at<=now&&now-at<LIBRARY_UNDO_MS;}
function customWithinWindow(t,now){const created=Date.parse(t.createdAt);return t.libraryCreationUnknown===true||!Number.isFinite(created)||created>now||now-created<CUSTOM_VISIBLE_MS;}
function libraryRemovedRows(board,kind,now=Date.now()){
 const f=board.features,hidden=new Set(kind==='saved'?f.hiddenTemplates:f.hiddenCustomLibraryIds);
 if(kind==='saved')return (f.templates||[]).filter(t=>hidden.has(t.id)).map(t=>({id:t.id,title:t.title,room:t.room,at:t.libraryRemovedAt,recent:recentRemoval(t.libraryRemovedAt,now)})).sort((a,b)=>(b.at||0)-(a.at||0));
 if(kind!=='custom')throw Error('Invalid library section.');
 const stamps=new Map((f.customLibraryRemovals||[]).map(r=>[r.id,r.at]));
 return (board.tasks||[]).filter(t=>hidden.has(t.id)&&isCustomTask(t)&&!linkedTemplate(board,t)&&customWithinWindow(t,now)&&recentRemoval(stamps.get(t.id),now)).map(t=>({id:t.id,title:t.title,room:t.room,at:stamps.get(t.id),recent:true})).sort((a,b)=>b.at-a.at);
}
function undoLibraryRemoval(board,kind,id,at,now=Date.now()){
 const row=libraryRemovedRows(board,kind,now).find(r=>r.id===id&&r.at===at&&r.recent);
 if(!row)throw Error('This removal is no longer available to undo.');
 if(kind==='saved')restoreHiddenSaved(board,id,at,now);
 else{board.features.hiddenCustomLibraryIds=board.features.hiddenCustomLibraryIds.filter(x=>x!==id);board.features.customLibraryRemovals=(board.features.customLibraryRemovals||[]).filter(x=>x.id!==id);}
}
function restoreHiddenSaved(board,id,expected,now=Date.now()){
 const t=(board.features.templates||[]).find(t=>t.id===id);
 if(!t||!board.features.hiddenTemplates.includes(id)||t.libraryRemovedAt!==expected)throw Error('This hidden task changed. Reopen the library.');
 board.features.hiddenTemplates=board.features.hiddenTemplates.filter(x=>x!==id);delete t.libraryRemovedAt;
}
function isCustomTask(t){
 if(!t||typeof t.id!=='string'||!String(t.title||'').trim())return false;
 if(t.archived||t.generatedFrom||t.templateId||t.scheduleMakerManaged||t.tidyScheduleV3||t.littleOften||t.dailyGrind||t.careTask||t.occasionKind||t.occasionSourceId||t.baseScheduleKey)return false;
 if(t.source&& !['custom','manual','user'].includes(t.source))return false;
 return kindAllowed({...t,side:false});
}

// Conservative duplicate key: punctuation and an optional definite article.
// Never use fuzzy search synonym scores to decide that two tasks are identical.
const savedKey=t=>JSON.stringify([String(t.room||''),!!t.side,fold(t.title).split(' ').filter(w=>w!=='the').join(' ')]);
function duplicateSaved(board,item,exclude=''){
 const key=savedKey(item);
 return (board.features?.templates||[]).find(t=>t.id!==exclude&&savedKey(t)===key)||null;
}
function savedDuplicateGroups(board){
 const groups=new Map();
 for(const t of board.features?.templates||[]){const k=savedKey(t);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t);}
 return [...groups.values()].filter(rows=>rows.length>1);
}
function savedLineage(t){
 const definitions=[t,...(t.mergedSavedDefinitions||[])];
 return {definitions,templateIds:new Set(definitions.map(x=>x.id)),sourceIds:new Set(definitions.flatMap(x=>[x.sourceTaskId,...(x.mergedSavedSourceIds||[])]).filter(Boolean))};
}
function savedHistory(board,t){
 const {templateIds,sourceIds}=savedLineage(t);
 const roots=(board.tasks||[]).filter(r=>r.room===t.room&&!!r.side===!!t.side&&(sourceIds.has(r.id)||sourceIds.has(r._sharedId)||templateIds.has(r.templateId)));
 const rootIds=new Set([...sourceIds,...roots.flatMap(r=>[r.id,r._sharedId].filter(Boolean))]);
 for(const w of board.features?.wins||[])if(w.room===t.room&&templateIds.has(w.templateId)&&w.rootId)rootIds.add(w.rootId);
 const ids=new Set([...rootIds,...roots.flatMap(r=>(r.children||[]).map(c=>c.id))]);
 const eligible=w=>w.room===t.room&&!w._laundry&&(!w._kind||['task','side'].includes(w._kind))&&(rootIds.has(w.rootId)||ids.has(w.taskId)||templateIds.has(w.templateId));
 const wins=[...new Map((board.features?.wins||[]).filter(eligible).map(w=>[w.id,w])).values()];
 for(const w of wins)if(w.taskId)ids.add(w.taskId);
 const winIds=new Set(wins.map(w=>w.id));
 const attempts=(board.features?.questTimings||[]).filter(a=>a.room===t.room&&(ids.has(a.taskId)||(a.completionWinIds||[]).some(id=>winIds.has(id))));
 const archives=(board.features?.taskDataArchives||[]).filter(a=>a.room===t.room&&(ids.has(a.taskId)||rootIds.has(a.rootId)));
 return {roots,rootIds,ids,wins,attempts,archives,points:wins.reduce((n,w)=>n+(Number(w.points)||0),0)+archives.filter(a=>a.kind==='completion').reduce((n,a)=>n+(Number(a.points)||0),0)};
}
function recommendedSavedSurvivor(rows){return [...rows].sort((a,b)=>b.children.length-a.children.length||Number(!!b.notes||!!b.tools||!!b.image)-Number(!!a.notes||!!a.tools||!!a.image)||Number(!!b.estimate)-Number(!!a.estimate)||Number(!!b.sourceTaskId)-Number(!!a.sourceTaskId)||Number(a.id.startsWith('common:'))-Number(b.id.startsWith('common:'))||a.id.localeCompare(b.id))[0];}
function previewSavedMerge(board,ids,keepId){
 const selected=[...new Set(ids)].sort().map(id=>(board.features.templates||[]).find(t=>t.id===id));
 if(selected.length<2||selected.some(t=>!t))throw Error('Select at least two existing saved tasks.');
 const keep=selected.find(t=>t.id===keepId);
 if(!keep||selected.some(t=>t.room!==keep.room||!!t.side!==!!keep.side||t.taskType!==keep.taskType))throw Error('Merge only saved tasks of the same room and type.');
 if(selected.some(t=>t.occasionKind||t.section==='Seasonal'||t.generatedFrom||t.scheduleMakerManaged||t.tidyScheduleV3))throw Error('Special or managed tasks need separate review.');
 const definitions=selected.flatMap(t=>savedLineage(t).definitions.map(x=>{const copy={...x};delete copy.mergedSavedDefinitions;return copy;}));
 if(new Set(definitions.map(t=>t.id)).size!==definitions.length)throw Error('Overlapping merge history. No changes made.');
 // Preserve distinct schedules rather than silently choosing one.
 const schedule=t=>JSON.stringify(['repeatDays','repeatMonths','repeatWeekdays','repeatRestDays','calendarEnabled','calendarSchedule','warningEnabled','warningFirstDue','warningRepeatDays','seasonMonth','seasonDay'].map(k=>t[k]??null));
 const scheduled=selected.filter(t=>t.repeatDays||t.repeatMonths||t.repeatWeekdays?.length||t.calendarEnabled||t.warningEnabled||t.seasonMonth);
 if(scheduled.length&&selected.some(t=>schedule(t)!==schedule(keep)))throw Error('Different schedules: edit them to match before merging.');
 const keys=new Set(definitions.map(savedKey)),lineage=savedLineage({...keep,mergedSavedDefinitions:definitions.filter(t=>t.id!==keepId)});
 const extraRoots=(board.tasks||[]).filter(r=>keys.has(savedKey(r))&&r.taskType===keep.taskType&&!r.templateId&&!r.generatedFrom&&!r.occasionKind&&!(board.features.templates||[]).some(t=>!lineage.templateIds.has(t.id)&&savedLineage(t).sourceIds.has(r.id)));
 const sourceIds=[...new Set([...lineage.sourceIds,...extraRoots.map(t=>t.id)])];
 const history=savedHistory(board,{...keep,mergedSavedDefinitions:definitions.filter(t=>t.id!==keepId),mergedSavedSourceIds:sourceIds});
 const selectedSources=new Set(sourceIds);if((board.features.templates||[]).some(t=>!lineage.templateIds.has(t.id)&&[...savedLineage(t).sourceIds].some(id=>selectedSources.has(id))))throw Error('Another saved definition shares these task IDs. Review that overlap first.');
 if(history.roots.filter(t=>!t.done&&!t.archived).length>1)throw Error('More than one active occurrence. Finish or review them separately before merging; none has been removed.');
 const others=selected.filter(t=>t!==keep);
 const conflicts=others.filter(t=>t.children?.length||t.notes&&t.notes!==keep.notes||t.tools&&t.tools!==keep.tools||Number(t.estimate)>0&&Number(t.estimate)!==Number(keep.estimate)||t.image&&t.image!==keep.image);
 // The owner selects the surviving definition explicitly. All discarded
 // definitions are retained verbatim, not merged by guessing subtask identity.
 return {keep,others,definitions,history,conflicts,sourceIds,signature:JSON.stringify([selected,sourceIds,history.roots.map(t=>[t.id,t.done,t.archived]),history.wins.map(w=>w.id)])};
}
function mergeSaved(board,ids,keepId,signature,M){
 const plan=previewSavedMerge(board,ids,keepId);
 if(plan.signature!==signature)throw Error('Saved tasks changed. Reopen the merge preview.');
 const hidden=new Set(board.features.hiddenTemplates||[]);
 const retired=plan.definitions.filter(t=>t.id!==keepId).map(t=>M.clone(t));
 const removed=new Set(plan.others.map(t=>t.id));
 const keep=board.features.templates.find(t=>t.id===keepId);
 const previous=M.clone(keep.mergedSavedDefinitions||[]),previousSources=M.clone(keep.mergedSavedSourceIds||[]),priorUndo=keep.savedMergeUndo?M.clone(keep.savedMergeUndo):null;
 keep.mergedSavedDefinitions=retired;keep.mergedSavedSourceIds=plan.sourceIds;
 keep.savedMergeUndo={removed:plan.others.map(t=>M.clone(t)),previous,previousSources,priorUndo,hidden:[...hidden].filter(id=>removed.has(id))};
 // plan.keep points to keep; previous lineage must be captured before replacement.
 board.features.templates=board.features.templates.filter(t=>!removed.has(t.id));
 board.features.hiddenTemplates=(board.features.hiddenTemplates||[]).filter(id=>!removed.has(id));
 return keep;
}

function reviewDuplicateGroups(board,room='all'){
 const plans=[],blocked=[];for(const group of savedDuplicateGroups(board).filter(rows=>room==='all'||rows[0].room===room)){
  const keep=recommendedSavedSurvivor(group);try{const plan=previewSavedMerge(board,group.map(t=>t.id),keep.id);if(plan.conflicts.length)blocked.push({group,reason:'Choose which detailed definition to keep using Merge selected.'});else plans.push(plan);}catch(e){blocked.push({group,reason:String(e.message||e)});}
 }return {plans,blocked};
}
function undoSavedMerge(board,id,M){
 const t=board.features.templates.find(t=>t.id===id),undo=t?.savedMergeUndo;if(!undo)throw Error('No saved merge to undo.');
 if(undo.removed.some(x=>board.features.templates.some(y=>y.id===x.id)))throw Error('A removed definition already exists. Nothing changed.');
 board.features.templates.push(...M.clone(undo.removed));t.mergedSavedDefinitions=M.clone(undo.previous||[]);t.mergedSavedSourceIds=M.clone(undo.previousSources||[]);if(undo.priorUndo)t.savedMergeUndo=M.clone(undo.priorUndo);else delete t.savedMergeUndo;
 board.features.hiddenTemplates=[...new Set([...(board.features.hiddenTemplates||[]),...(undo.hidden||[])])];
}
function linkedTemplate(board,t){return (board.features?.templates||[]).find(x=>{const lineage=savedLineage(x);return lineage.sourceIds.has(t.id)||lineage.sourceIds.has(t._sharedId)||lineage.templateIds.has(t.templateId);})||null;}
// Only an explicit, unique, current saved-definition link authorises propagation.
const APPLY_FIELDS=['title','tools','notes','estimate','priority','effort','messImpact','area','checkDays','conditionMode','showInSuggestions','rankPriorityWeight','rankRecencyWeight','rankMessWeight','tags','taskType','image','imageShared'];
const APPLY_CHILD_FIELDS=['title','tools','notes','estimate','followupTitle','oneOff'];
const applyEqual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const applicable=t=>t&&!t.archived&&!t.householdDeleted&&!t.mergedInto&&!t.generatedFrom&&!t.scheduleMakerManaged&&!t.tidyScheduleV3&&!t.occasionKind&&!t.littleOften&&!t.careTask&&!String(t.id).startsWith('tidy-care:');
function editableLinkedTemplate(board,t){
 if(!applicable(t))return null;
 const matches=(board.features.templates||[]).filter(x=>{const l=savedLineage(x);return l.templateIds.has(t.templateId)||l.sourceIds.has(t.id)||l.sourceIds.has(t._sharedId);});
 if(matches.length!==1)return null;
 const def=matches[0];
 if(!applicable(def)||def.mergedSavedDefinitions?.length||def.mergedSavedSourceIds?.length||board.features.hiddenTemplates.includes(def.id)||!!t.side!==!!def.side)return null;
 return def;
}
function childPathIndex(root){
 const rows=root.children||[],byId=new Map(rows.map(c=>[c.id,c])),byPath=new Map(),paths=new Map();
 if(byId.size!==rows.length)throw Error('Subtask identities need review. Edit the saved task directly.');
 function path(c,seen=new Set()){
  if(seen.has(c.id))throw Error('Subtask nesting needs review.');
  const parent=c.parentId&&c.parentId!==root.id?byId.get(c.parentId):null;
  if(c.parentId&&c.parentId!==root.id&&!parent)throw Error('Subtask nesting needs review.');
  return [...(parent?path(parent,new Set([...seen,c.id])):[]),String(c.title)];
 }
 for(const c of rows){const key=JSON.stringify(path(c));if(byPath.has(key))throw Error('Multiple subtasks have the same name and parent. Edit the saved task directly.');byPath.set(key,c);paths.set(c.id,key);}
 return {byId,byPath,paths};
}
function planApplyLibraryEdit(board,before,after,expected,M){
 const current=editableLinkedTemplate(board,before);
 if(!current||!expected||!applyEqual(current,expected))throw Error('The linked saved task changed or is unavailable. Reopen the editor.');
 const next=M.clone(current),labels=[];
 const copyChanges=(old,edited,target,keys)=>{let changed=false;for(const k of keys){if(applyEqual(old[k],edited[k])||applyEqual(target[k],edited[k]))continue;if(edited[k]===undefined)delete target[k];else target[k]=M.clone(edited[k]);changed=true;}return changed;};
 for(const key of APPLY_FIELDS)if(copyChanges(before,after,next,[key]))labels.push(key);
 const oldChildren=before.children||[],newChildren=after.children||[],shape=t=>(t.children||[]).map(c=>[c.id,c.parentId||'']);
 const structural=!applyEqual(shape(before),shape(after));
 const childChanged=structural||oldChildren.some(c=>{const n=newChildren.find(x=>x.id===c.id);return !n||APPLY_CHILD_FIELDS.some(k=>!applyEqual(c[k],n[k]));});
 if(childChanged){
  const old=childPathIndex(before),saved=childPathIndex(current),edited=childPathIndex(after);
  if(old.byPath.size!==saved.byPath.size||[...old.byPath.keys()].some(k=>!saved.byPath.has(k)))throw Error('Room and saved subtasks differ. Edit the saved task directly, or untick Apply to library task.');
  const mapping=new Map(oldChildren.map(c=>[c.id,saved.byPath.get(old.paths.get(c.id)).id]));
  for(const c of newChildren)if(!mapping.has(c.id))mapping.set(c.id,M.uid());
  const savedById=new Map(next.children.map(c=>[c.id,c]));
  const updated=newChildren.map(c=>{
   const prev=old.byId.get(c.id),id=mapping.get(c.id);
   const target=prev?savedById.get(id):M.child({id});
   if(prev)copyChanges(prev,c,target,APPLY_CHILD_FIELDS);
   else for(const k of APPLY_CHILD_FIELDS)if(c[k]!==undefined)target[k]=M.clone(c[k]);
   if(structural)target.parentId=c.parentId&&c.parentId!==after.id?mapping.get(c.parentId)||'':'';
   return target;
  });
  const candidate=structural?updated:next.children;
  if(!applyEqual(current.children,candidate)){next.children=candidate;if(structural)next.wasParent=next.wasParent||candidate.length>0;labels.push('subtasks');}
 }
 if(labels.includes('title')&&duplicateSaved(board,next,next.id))throw Error('A saved task with that name already exists. Nothing was changed.');
 return {before:M.clone(current),after:next,fields:labels};
}
function applyLibraryEdit(board,before,after,expected,M,now=Date.now()){
 const plan=planApplyLibraryEdit(board,before,after,expected,M);
 if(!plan.fields.length)return false;
 const i=board.features.templates.findIndex(x=>x.id===plan.before.id);
 board.features.templates[i]=plan.after;
 M.recordTaskEdit(board,plan.before,plan.after,true,now);
 return true;
}
function editSavedChild(board,id,childId,expected,fields,M,now=Date.now()){
 const root=board.features.templates.find(t=>t.id===id);
 if(!root||!applicable(root)||board.features.hiddenTemplates.includes(id)||!expected||!applyEqual(root,expected))throw Error('The saved task changed or is unavailable. Reopen the editor.');
 const child=root.children.find(c=>c.id===childId);
 if(!child)throw Error('The saved subtask is no longer available.');
 const title=String(fields.title??'').trim(),estimate=Number(fields.estimate);
 if(!title||title.length>500||/[\r\n]/.test(title))throw Error('Enter one subtask name (up to 500 characters).');
 if(!Number.isFinite(estimate)||estimate<0||estimate>100000)throw Error('Enter a valid estimated time.');
 const values={title,tools:String(fields.tools??''),notes:String(fields.notes??''),estimate,followupTitle:String(fields.followupTitle??'')};
 if(Object.keys(values).every(k=>applyEqual(child[k],values[k])))return false;
 const before=M.clone(root);Object.assign(child,values);
 M.recordTaskEdit(board,before,root,true,now);
 return true;
}
function matchesLibrary(t,opts){return (opts.room==='all'||t.room===opts.room)&&(opts.priority==='all'||Number(t.priority)===Number(opts.priority))&&(!opts.tag||tags(t).some(tag=>fold(tag)===fold(opts.tag)))&&scoring(t,opts.query)>0;}
function libraryRows(board,options={}){
 const opts={room:'all',priority:'all',tag:'',query:'',...options},now=new Date(opts.now??Date.now()).getTime();if(!Number.isFinite(now))throw Error('Invalid library reference date.');
 const hidden=new Set(board.features?.hiddenCustomLibraryIds||[]),hiddenTemplates=new Set(board.features?.hiddenTemplates||[]),names=new Map((board.rooms||[]).map(r=>[r.id,r.name]));
 const decorate=(t,kind)=>({...t,kind,roomName:names.get(t.room)||'General',tags:tags(t),hidden:kind==='template'&&hiddenTemplates.has(t.id)});
 const sort=(a,b)=>scoring(b,opts.query)-scoring(a,opts.query)||a.title.localeCompare(b.title)||a.id.localeCompare(b.id);
 const custom=(board.tasks||[]).filter(t=>isCustomTask(t)&&!linkedTemplate(board,t)&&!hidden.has(t.id)).filter(t=>{const created=Date.parse(t.createdAt);return t.libraryCreationUnknown===true||!Number.isFinite(created)||created>now||now-created<CUSTOM_VISIBLE_MS;}).map(t=>decorate(t,'custom')).filter(t=>matchesLibrary(t,opts)).sort(sort);
 const savedCandidates=(board.features?.templates||[]).map(t=>decorate(t,'template')).filter(t=>matchesLibrary(t,{...opts,query:''}));
 const titleMatches=new Set(rankedTitleMatches(savedCandidates,String(opts.query||'').trim(),opts.room).map(t=>t.id));
 const saved=savedCandidates.filter(t=>scoring(t,opts.query)>0||titleMatches.has(t.id)).sort(sort);
 return {custom,saved};
}
// Room Quick Add: rank only attributable whole-task events, never matching titles or counting leaves as task completions.

// Subsections are shared, presentation-only metadata on saved definitions.
// Names are case-insensitive; task identities, scheduling and history stay intact.
function subsectionName(value){return typeof value==='string'?value.trim().replace(/\s+/g,' '):'';}
function savedSubsectionGroups(rows){
 const groups=new Map();
 for(const t of rows){const name=subsectionName(t.savedSubsection),key=name.toLocaleLowerCase('en-GB');if(!groups.has(key))groups.set(key,{name,rows:[]});groups.get(key).rows.push(t);}
 return [...groups.values()].sort((a,b)=>!a.name?1:!b.name?-1:a.name.localeCompare(b.name,'en-GB'));
}
function savedSubsectionNames(board){
 return savedSubsectionGroups(board.features.templates||[]).map(g=>g.name).filter(Boolean);
}
function setSavedSubsection(board,ids,name,expected){
 const label=subsectionName(name);
 if(label.length>60||/[\u0000-\u001f\u007f]/.test(label))throw Error('Use a subsection name of up to 60 characters.');
 const selected=[...new Set(ids)],rows=selected.map(id=>board.features.templates.find(t=>t.id===id));
 if(!rows.length||rows.some(t=>!t))throw Error('Select existing saved tasks.');
 if(expected&&rows.some(t=>!Object.hasOwn(expected,t.id)||expected[t.id]!==subsectionName(t.savedSubsection)))throw Error('A subsection changed. Reopen the selection.');
 const canonical=savedSubsectionNames(board).find(n=>n.toLocaleLowerCase('en-GB')===label.toLocaleLowerCase('en-GB'))||label;
 let count=0;for(const t of rows){if(subsectionName(t.savedSubsection)===canonical)continue;if(canonical)t.savedSubsection=canonical;else delete t.savedSubsection;count++;}
 return count;
}

// Frequency is advisory. These helpers never add calendar events, alter
// recurrence metadata or guess a completion date from a task's name.
function attentionDay(value){
 const time=new Date(value);if(!Number.isFinite(+time))return '';
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(time).map(p=>[p.type,p.value]));
 const d=new Date(parts.year+'-'+parts.month+'-'+parts.day+'T12:00:00Z');if(+parts.hour<3)d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10);
}
function attentionStatus(t,last,now=Date.now()){
 const today=attentionDay(now),day=last?attentionDay(last):'',age=day&&today&&day<=today?Math.round((Date.parse(today)-Date.parse(day))/86400000):null;
 const positive=v=>Number.isInteger(Number(v))&&Number(v)>0&&Number(v)<=3650?Number(v):0;
 const days=positive(t.checkDays)||positive(t.repeatDays),months=days?0:positive(t.repeatMonths);
 let interval=days;
 if(!interval&&months&&age!==null){const d=new Date(day+'T12:00:00Z'),n=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);d.setUTCDate(Math.min(n,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));interval=Math.round((Date.parse(d.toISOString().slice(0,10))-Date.parse(day))/86400000);}
 const due=age!==null&&interval>0&&age>=interval,ratio=age!==null&&interval>0?age/interval:0,recent=age===0;
 const score=(6-Math.max(1,Math.min(5,Number(t.priority)||3)))*10+(age===null?0:Math.min(age,365)/3)+Math.min(ratio,20)*30+({none:0,tiny:.14,small:.5,normal:1,big:2}[t.messImpact]??1)*8;
 const label=recent?'Completed this cleaning day':age===null?'No recorded whole-task completion':due?(t.conditionMode==='condition'?'Check condition':'Ready to do')+' · '+age+' days since completion':age+' days since completion'+(interval?' · review every '+(days?days+' days':months+' months'):'');
 return {age,interval,due,ratio,recent,score,label,eligible:!recent&&(age===null||!interval||due)};
}
// Use the existing room meter as context, not as a new task deadline.
function roomAttention(board,t,now=Date.now()){
 const M=globalThis.TidyModel||(typeof module==='object'&&module.exports?require('./model.js'):null);
 const room=(board.rooms||[]).find(r=>r.id===t.room&&!r.archived);
 const day=attentionDay(now),impact=({none:0,tiny:.14,small:.5,normal:1,big:2}[t.messImpact]??1);
 const weight=Number.isFinite(Number(t.rankMessWeight??1))?Math.max(0,Math.min(10,Number(t.rankMessWeight??1))):1;
 const mess=room&&day&&M?.messBreakdown?M.messBreakdown(board,room,day).score:0;
 const boost=Math.max(0,Math.min(100,Number(mess)||0))/100*impact*8*weight;
 return {boost,mess,label:boost>0?' · room mess '+mess+'%':''};
}
function savedAttention(board,t,now=Date.now()){
 const h=savedHistory(board,t),candidates=[];
 for(const w of h.wins)if(w.taskId===w.rootId&&!w.aggregate&&Number(w.points)>0&&Number.isFinite(Date.parse(w.at)))candidates.push(w.at);
 // Whole-parent completion is explicit evidence; never treat a lone child
 // completion as a whole cleaning job after a partial check-off.
 for(const r of h.roots)if(r.done&&Number.isFinite(Date.parse(r.completedAt))){
  const ids=new Set([...(r._completionIds||[]),...(r.children||[]).map(c=>c._winId)].filter(Boolean));
  const exact=h.wins.filter(w=>ids.has(w.id));
  if(exact.some(w=>w._dailyLogCorrectedDate))candidates.push(exact.map(w=>w.at).sort().at(-1));
  else if(!h.wins.some(w=>w.taskId===r.id&&(!w.rootId||w.rootId===r.id)))candidates.push(r.completedAt);
 }
 const last=candidates.filter(x=>attentionDay(x)<=attentionDay(now)).sort().at(-1)||'';
 const status=attentionStatus(t,last,now),context=roomAttention(board,t,now);
 return {...status,score:status.score+context.boost,label:status.label+context.label};
}
function wholeTaskLast(board,t,now=Date.now()){
 const wholeIds=new Set([t.id,...(t.mergedTaskIds||[])]);
 const wins=(board.features?.wins||[]).filter(w=>wholeIds.has(w.taskId)&&(!w.rootId||w.rootId===w.taskId)&&!w.aggregate&&!w.clearTheWay&&Number(w.points)>0&&Number.isFinite(Date.parse(w.at)));
 const exact=new Set([...(t._completionIds||[]),...(t.children||[]).map(c=>c._winId)].filter(Boolean));
 const current=(board.features?.wins||[]).filter(w=>exact.has(w.id)&&Number.isFinite(Date.parse(w.at)));
 const candidates=wins.map(w=>w.at);
 if(t.done&&Number.isFinite(Date.parse(t.completedAt))){if(current.some(w=>w._dailyLogCorrectedDate))candidates.push(current.map(w=>w.at).sort().at(-1));else if(!wins.length)candidates.push(t.completedAt);}
 return candidates.filter(x=>attentionDay(x)<=attentionDay(now)).sort().at(-1)||'';
}
function sortSavedAttention(board,rows,now=Date.now()){
 return rows.map(t=>({...t,attentionStatus:savedAttention(board,t,now)})).sort((a,b)=>Number(a.attentionStatus.recent)-Number(b.attentionStatus.recent)||Number(b.attentionStatus.due)-Number(a.attentionStatus.due)||b.attentionStatus.score-a.attentionStatus.score||a.title.localeCompare(b.title,'en-GB')||a.id.localeCompare(b.id));
}
function roomSavedRows(board,room,sort='name'){
 const saved=libraryRows(board,{room}).saved.filter(t=>!t.hidden&&t.room===room);
 const counts=new Map(saved.map(t=>[t.id,0])),claims=new Map(),seen=new Set();
 const claim=(taskId,templateId)=>{
  if(typeof taskId!=='string'||!taskId||typeof templateId!=='string'||!templateId)return;
  if(!claims.has(taskId))claims.set(taskId,new Set());
  claims.get(taskId).add(templateId);
 };
 const canonical=new Map();for(const t of board.features?.templates||[]){const lineage=savedLineage(t);for(const id of lineage.templateIds)canonical.set(id,t.id);for(const id of lineage.sourceIds)claim(id,t.id);}
 for(const t of board.tasks||[])claim(t.id,canonical.get(t.templateId)||t.templateId);
 for(const win of board.features?.wins||[]){
  if(!win||!win.id||seen.has(win.id)||win.room!==room||!win.taskId||win.rootId!==win.taskId||win.aggregate||win._laundry||win._kind&&!['task','side'].includes(win._kind))continue;
  seen.add(win.id);
  const linked=new Set(claims.get(win.taskId)||[]);
  if(win.templateId)linked.add(canonical.get(win.templateId)||win.templateId);
  if(linked.size!==1)continue;
  const id=linked.values().next().value;
  if(counts.has(id))counts.set(id,counts.get(id)+1);
 }
 const rows=saved.map(t=>({...t,recordedCompletions:counts.get(t.id)}));return sort==='attention'?sortSavedAttention(board,rows):rows.sort((a,b)=>(sort==='frequency'?b.recordedCompletions-a.recordedCompletions:0)||a.title.localeCompare(b.title,'en-GB')||a.id.localeCompare(b.id));
}
function hideCustom(board,id,now=Date.now()){
 if(!libraryRows(board,{now}).custom.some(t=>t.id===id))throw Error('This custom library entry is no longer available.');
 const at=removalStamp(now);board.features.hiddenCustomLibraryIds=[...new Set([...(board.features.hiddenCustomLibraryIds||[]),id])];
 board.features.customLibraryRemovals=[...(board.features.customLibraryRemovals||[]).filter(r=>r.id!==id&&recentRemoval(r.at,at)),{id,at}];
}
function saveCustom(board,id,M,now=Date.now()){
 if(!libraryRows(board,{now}).custom.some(t=>t.id===id))throw Error('This custom library entry is no longer available.');
 return saveFromTask(board,id,M);
}
function saveFromTask(board,id,M){
 const original=(board.tasks||[]).find(t=>t.id===id);if(!original)throw Error('Task not found.');
 if(linkedTemplate(board,original)||(board.features.templates||[]).some(t=>t.id===original.templateId))throw Error('This task already has a saved reusable template.');
 if(duplicateSaved(board,original))throw Error('A saved reusable task with this name already exists in this room. Use it or merge the saved tasks.');
 // Explicit template saving preserves definitions; autocomplete remains a smaller, non-scheduling draft.
 // Allowlist rather than cloning a live occurrence (which can contain history, timers or shared IDs).
 const fields={...draftFromSavedTask(original),room:original.room,side:!!original.side,sideKind:original.sideKind||'organisation',checkDays:Number(original.checkDays)||0,conditionMode:original.conditionMode||'as-needed',showInSuggestions:original.showInSuggestions!==false};
 const definitionKeys=['attention','area','image','followupTitle','rankPriorityWeight','rankRecencyWeight','rankMessWeight','repeatDays','repeatMonths','repeatWeekdays','repeatRestDays','seasonMonth','seasonDay','oneOff','warningEnabled','warningFirstDue','warningRepeatDays','warningAmberDays','warningRedDays','warningFlashingDays'];
 for(const key of definitionKeys)if(original[key]!==undefined)fields[key]=M.clone(original[key]);
 // Completed shared occurrences have their live interval cleared when the next occurrence is created.
 // Recover only the stored repeat definition, not the occurrence, next due date or undo state.
 const priorRepeat=original.done&&original._cycle?.next&&original._cycle.original;
 if(priorRepeat&&!Number(original.repeatDays)&&!Number(original.repeatMonths)&&M.repeat(priorRepeat)){
  for(const key of ['repeatDays','repeatMonths','repeatWeekdays','repeatRestDays'])if(priorRepeat[key]!==undefined)fields[key]=M.clone(priorRepeat[key]);
 }
 // Ordinary tasks may have an explicitly chosen calendar definition. Never copy a managed/generated
 // occurrence's calendar placement, schedule ownership, current due dates or per-occurrence overrides.
 if(!original.occasionKind&&!original.occasionSourceId&&!original.scheduleMakerManaged&&!original.tidyScheduleV3&&!original.scheduleSpec&&!original.generatedFrom&&!original.baseScheduleKey){
  if(typeof original.calendarEnabled==='boolean')fields.calendarEnabled=original.calendarEnabled;
  const calendar=original.calendarSchedule;
  if(calendar&&['once','days','months'].includes(calendar.unit))fields.calendarSchedule={firstDue:calendar.firstDue||'',unit:calendar.unit,every:calendar.every};
 }
 const ids=new Map((original.children||[]).map(c=>[c.id,M.uid()]));
 const saved=M.task({...fields,sourceTaskId:original.id,children:(original.children||[]).map(c=>M.child({id:ids.get(c.id),parentId:ids.get(c.parentId)||'',title:c.title,tools:c.tools||'',notes:c.notes||'',estimate:Number(c.estimate)||0,followupTitle:c.followupTitle||'',oneOff:!!c.oneOff}))});
 board.features.templates.unshift(saved);return saved;
}

function saveAddedToLibrary(board,id,recentId,M){
 const added=(board.tasks||[]).find(t=>t.id===id);
 if(!added)throw Error('New task unavailable.');
 if(added.templateId)return null;
 const recent=recentId&&(board.tasks||[]).find(t=>t.id===recentId);
 const link=recent&&recent.done&&!recent.archived&&!recent.householdDeleted&&!recent.mergedInto&&!linkedTemplate(board,recent)&&savedKey(recent)===savedKey(added)&&recent.taskType===added.taskType;
 const saved=saveFromTask(board,id,M);
 if(link)saved.sourceTaskId=recent.id;
 added.templateId=saved.id;
 return saved;
}

function hideSaved(board,id,now=Date.now()){
 const t=(board.features.templates||[]).find(t=>t.id===id);if(!t)throw Error('Saved task not found.');
 if((board.features.hiddenTemplates||[]).includes(id))throw Error('This task is already hidden.');
 t.libraryRemovedAt=removalStamp(now);board.features.hiddenTemplates=[...new Set([...(board.features.hiddenTemplates||[]),id])];
}
function removeSaved(board,id){
 if(!(board.features.templates||[]).some(t=>t.id===id))throw Error('Saved task not found.');
 board.features.templates=board.features.templates.filter(t=>t.id!==id);board.features.hiddenTemplates=(board.features.hiddenTemplates||[]).filter(key=>key!==id);
}
// Classify before changing the board. A finished, unlinked occurrence is
// history, not an active duplicate; it cannot block adding a saved task.
function savedActivationPlan(board,id,room,M){
 const t=(board.features.templates||[]).find(x=>x.id===id);
 if(!t||(board.features.hiddenTemplates||[]).includes(id))throw Error('Saved task not available.');
 if(!board.rooms.some(r=>r.id===room&&!r.archived))throw Error('Choose an available room.');
 const lineage=savedLineage(t),inRoom=board.tasks.filter(x=>x.room===room&&availableOccurrence(x)&&!!x.side===!!t.side);
 const linked=x=>lineage.templateIds.has(x.templateId)||lineage.sourceIds.has(x.id)||lineage.sourceIds.has(x._sharedId);
 const same=x=>savedKey({...t,room})===savedKey(x);
 const active=inRoom.filter(x=>!x.done&&(linked(x)||same(x)));
 if(active.length>1)return {status:'review',title:t.title,reason:'Multiple unfinished matches'};
 const managed=x=>x.scheduleMakerManaged||x.tidyScheduleV3||x.occasionKind||x.littleOften||x.generatedFrom;
 if(active.length){
  const x=active[0];
  if(M.paused(x))return {status:'review',title:t.title,reason:'Paused; use Resume'};
  if(managed(x)||x.taskType!==t.taskType)return {status:'review',title:t.title,reason:'Scheduled or different task type'};
  return {status:'existing',title:t.title,taskId:x.id};
 }
 // Reuse only explicitly linked ordinary history. Unlinked old completions
 // are left exactly as recorded; the new occurrence uses the saved settings.
 if(inRoom.some(x=>x.done&&linked(x)&&x.side))return {status:'review',title:t.title,reason:'Completed side task is kept in history'};
 const history=inRoom.filter(x=>x.done&&linked(x)&&!managed(x)&&!x.side&&!M.paused(x)&&!x._cycle?.next&&x.taskType===t.taskType);
 history.sort((a,b)=>(M.taskCompletionTime(board,b)-M.taskCompletionTime(board,a))||a.id.localeCompare(b.id));
 if(history.length)return {status:'reopened',title:t.title,taskId:history[0].id};
 return {status:'added',title:t.title,template:t};
}
function applySavedActivation(board,plan,room,doing,M){
 if(plan.status==='review')return plan;
 if(plan.status==='existing'){if(doing&&!board.tasks.find(x=>x.id===plan.taskId)?.doing)M.select(board,plan.taskId,true);return plan;}
 if(plan.status==='reopened'){M.reactivate(board,plan.taskId);if(doing&&!board.tasks.find(x=>x.id===plan.taskId)?.doing)M.select(board,plan.taskId,true);return plan;}
 const task=M.templateCopy(plan.template,room,doing);M.add(board,task);return {...plan,taskId:task.id};
}
function activateSaved(board,id,selectedRooms,doing,M){
 const rooms=[...new Set(selectedRooms)],plans=rooms.map(room=>savedActivationPlan(board,id,room,M));
 const blocked=plans.find(p=>p.status==='review');if(blocked)throw Error(blocked.title+': '+blocked.reason+'.');
 return plans.map((p,i)=>applySavedActivation(board,p,rooms[i],doing,M));
}
function activateSavedBatch(board,ids,room,M){
 const selected=[...new Set(ids)];
 // Reject stale or wrong-room selections before any mutation.
 for(const id of selected)if(!board.features.templates.some(t=>t.id===id&&t.room===room)||board.features.hiddenTemplates.includes(id))throw Error('A selected saved task is no longer available. Nothing was added.');
 return selected.map(id=>applySavedActivation(board,savedActivationPlan(board,id,room,M),room,false,M));
}
return Object.freeze({catalogue,availableTags,suggestion,addSuggestion,kindAllowed,scoring,matchSavedTask,autocompleteSavedTasks,librarySearchMatches,isDoLaterTask,selectDoLaterTask,draftFromSavedTask,findDuplicateTask,hasActiveDuplicate,prepareNewTask,isCustomTask,duplicateSaved,savedDuplicateGroups,recommendedSavedSurvivor,reviewDuplicateGroups,savedLineage,savedHistory,previewSavedMerge,mergeSaved,undoSavedMerge,linkedTemplate,editableLinkedTemplate,planApplyLibraryEdit,applyLibraryEdit,editSavedChild,libraryRows,roomSavedRows,attentionStatus,savedAttention,roomAttention,wholeTaskLast,sortSavedAttention,savedSubsectionGroups,savedSubsectionNames,setSavedSubsection,libraryRemovedRows,undoLibraryRemoval,restoreHiddenSaved,hideCustom,hideSaved,saveCustom,saveFromTask,saveAddedToLibrary,removeSaved,activateSaved,savedActivationPlan,activateSavedBatch,SUGGESTIONS});
});
