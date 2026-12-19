/* Shared-household adapter. Existing web fields outside this stage are retained verbatim. */
(function(root){'use strict';
const M=root.TidyModel||(typeof require==='function'?require('./model.js'):null), C=M.clone;
const collections=['tasks','side','rooms','wins','settings','homeless','sideTabs'];
const equal=(a,b)=>stable(a)===stable(b);
function stable(x){if(x===undefined)return '<absent>';if(x===null||typeof x!=='object')return JSON.stringify(x);if(Array.isArray(x))return '['+x.map(stable).join(',')+']';return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';}
const rid=id=>String(id||'').replace(/^room-/,'').replace(/^craft$/,'storage');
const sid=(id,side,raw)=>side&&(raw.tasks||[]).some(t=>t.id===id)?'web-side:'+id:id;
const originalId=t=>t._sharedId||t.id;
// Keep attachment bytes separate from androidTask metadata so independent
// task edits cannot overwrite the photo. Missing means legacy/local-only;
// an explicit empty string is a shared removal, not a missing field.
const PHOTO='htmlTaskImage',PHOTO_LIMIT=4*Math.ceil(2*1024*1024/3)+32;
function validTaskImage(value){return typeof value==='string'&&(value===''||value.length<=PHOTO_LIMIT&&/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(value));}
function projectTaskImage(task,prior,row){
 const image=task.image||'';
 if(task.imageShared===true){
  if(!validTaskImage(image))throw Error('Unsupported shared task photo. Replace or remove it; your original is preserved.');
  row[PHOTO]=image;
 }else if(prior&&Object.hasOwn(prior,PHOTO)){
  if(image&&image!==prior[PHOTO])throw Error('A local task photo differs from the shared photo. Save a backup and review the attachment before syncing.');
  row[PHOTO]=prior[PHOTO];
 }else if(image&&validTaskImage(image))row[PHOTO]=image;
}
function assertTaskPhotoMerge(base,local,remote){
 for(const collection of ['tasks','side']){
  const maps=[base,local,remote].map(doc=>new Map((doc[collection]||[]).map(r=>[r.id,r])));
  const [b,l,r]=maps;
  for(const id of new Set([...b.keys(),...l.keys(),...r.keys()])){
   const before=b.get(id)?.[PHOTO],mine=l.get(id)?.[PHOTO],theirs=r.get(id)?.[PHOTO];
   if(mine!==theirs&&mine!==before&&theirs!==before&&!(validTaskImage(mine)&&validTaskImage(theirs)&&editedAt(l.get(id))>editedAt(b.get(id))&&editedAt(r.get(id))>editedAt(b.get(id))))throw Error('Task photo changed on both devices. Both saved copies are preserved. Review the photos before syncing.');
  }
 }
}

const SEASONAL_ROW='tidy-seasonal-plans-v1',CHRISTMAS_STAGE_PREFIX='tidy-christmas-stages:';
const SEASONAL_CONTENT={seasonalNotes:'tidy-seasonal-note:',seasonalGiftHistory:'tidy-seasonal-gift-history:'};
const seasonalKeys=['occasionTemplates','occasionOccurrences','occasionPlans','updatedAt'];
const ORGANISER_PREFIX='tidy-organiser:';
const CUSTOM_LAUNDRY_PREFIX='tidy-custom-laundry-load:';
const isCustomLaundryRow=row=>typeof row?.id==='string'&&row.id.startsWith(CUSTOM_LAUNDRY_PREFIX);
function customLaundryComparable(row){if(!isCustomLaundryRow(row))return row;const copy=C(row);if(copy.data?.load){delete copy.data.load.lastReminderAt;if(copy.data.load.undo)delete copy.data.load.undo.lastReminderAt;}return copy;}
const sameCustomLaundry=(a,b)=>equal(customLaundryComparable(a),customLaundryComparable(b));
function readCustomLaundryLoad(row){
 const id=row.id.slice(CUSTOM_LAUNDRY_PREFIX.length),load=row.data?.load;
 if(row.data?.schemaVersion!==1||!load||typeof load!=='object'||Array.isArray(load)||load.id!==id)throw Error('Invalid shared custom laundry load; both saved copies are preserved.');
 const saved=C(load);if(saved.lastReminderAt===undefined)saved.lastReminderAt=0;if(saved.undo&&saved.undo.lastReminderAt===undefined)saved.undo.lastReminderAt=0;const probe=M.board();probe.features.customLaundryLoads=[saved];M.normalize(probe);
 return C(probe.features.customLaundryLoads[0]);
}
function mergeCustomLaundryRows(base,local,remote){
 const collect=doc=>new Map((doc?.settings||[]).filter(isCustomLaundryRow).map(row=>[row.id,row]));
 const before=collect(base),mine=collect(local),theirs=collect(remote),merged=new Map([...theirs].map(([id,row])=>[id,C(row)])),conflicts=[];
 for(const id of new Set([...before.keys(),...mine.keys(),...theirs.keys()])){
  const b=before.get(id),l=mine.get(id),r=theirs.get(id),localChanged=!sameCustomLaundry(l,b),remoteChanged=!sameCustomLaundry(r,b);
  if(b&&((!l&&r&&remoteChanged)||(!r&&l&&localChanged))){conflicts.push({type:'custom-laundry-load',id});continue;}
  if(localChanged&&remoteChanged&&!sameCustomLaundry(l,r)){conflicts.push({type:'custom-laundry-load',id});continue;}
  if(localChanged){if(l)merged.set(id,C(l));else merged.delete(id);}
 }
 return {rows:[...merged.values()],conflicts};
}
const seasonalRow=raw=>(raw?.settings||[]).find(r=>r.id===SEASONAL_ROW);
function seasonalData(f){const data={occasionTemplates:C(f.occasionTemplates||[]),occasionOccurrences:C(f.occasionOccurrences||[])};if(f.occasionPlans!==undefined)data.occasionPlans=C(f.occasionPlans);if(f.seasonalEditedAt)data.updatedAt=f.seasonalEditedAt;return data;}
function installSeasonal(features,row){
 if(!row||!row.data||!Array.isArray(row.data.occasionTemplates)||!Array.isArray(row.data.occasionOccurrences)||Object.keys(row.data).some(k=>!seasonalKeys.includes(k)))throw Error('Invalid shared Seasonal records. Both copies are preserved.');
 const probe=M.board();Object.assign(probe.features,C(row.data));M.normalize(probe);
 for(const key of seasonalKeys){const destination=key==='updatedAt'?'seasonalEditedAt':key;if(Object.hasOwn(row.data,key))features[destination]=C(row.data[key]);else delete features[destination];}
}
// Compare the linked records as one unit when two members change Seasonal
// concurrently. A normal field-by-field merge could pair a new receipt with
// stale completion data or keep orphaned tasks from two occasion creations.
function seasonalScope(raw,reference=[]){
 const taskIds=new Set(),giftIds=new Set(),peopleIds=new Set();
 for(const doc of [raw,...reference]){const data=seasonalRow(doc)?.data;if(!data)continue;
  for(const o of data.occasionOccurrences||[]){for(const l of o.taskLinks||[])taskIds.add(l.taskId);for(const id of o.giftIds||[])giftIds.add(id);for(const id of o.recipientIds||[])peopleIds.add(id);}
  for(const plan of [...(data.occasionPlans?.templates||[]),...(data.occasionPlans?.occurrences||[])]){for(const r of [...(plan.plan?.items||[]),...(plan.plan?.activated||[]),...(plan.plan?.history||[])])if(r.taskId)taskIds.add(r.taskId);}
 }
 for(const doc of [raw,...reference]){const rows=doc?.tasks||[];for(let i=0;i<rows.length;i++)for(const t of rows)if(taskIds.has(t.parentId))taskIds.add(t.id);}
 const sort=rows=>rows.slice().sort((a,b)=>a.id.localeCompare(b.id));
 // Global list movement and device-local edit timestamps are not changes to
 // Seasonal content. They must not turn an otherwise identical activation
 // on two members into an irreconcilable conflict.
 const content=t=>{const row=C(t);delete row.order;delete row.doingNowOrder;delete row.scheduled;delete row.syncUpdatedAt;if(row.androidTask)delete row.androidTask.syncUpdatedAt;return row;};
 return {plan:seasonalRow(raw)?.data||null,tasks:sort((raw?.tasks||[]).filter(t=>taskIds.has(t.id)).map(content)),wins:sort((raw?.wins||[]).filter(w=>taskIds.has(w.taskId)||taskIds.has(w.rootTaskId))),gifts:sort((raw?.settings||[]).filter(r=>r.id.startsWith('tidy-gift:')&&giftIds.has(r.id.slice(10))||r.id.startsWith('tidy-gift-person:')&&peopleIds.has(r.id.slice(17))))};
}
// The configuration is an indivisible seasonal unit. For genuinely divergent
// edits use the latest saved occasion edit, with the already-synced household
// version winning ties or records predating timestamp support. Other shared
// rows (ordinary tasks, gifts and historical wins) still merge independently.
function editedAt(row){return Date.parse(row?.data?.updatedAt||row?.updatedAt||row?.gift?.updatedAt||row?.person?.updatedAt||row?.androidTask?.syncUpdatedAt||row?.syncUpdatedAt||'')||0;}
function seasonalDecision(base,local,remote){
 const b=seasonalRow(base)?.data||null,l=seasonalRow(local)?.data||null,r=seasonalRow(remote)?.data||null;
 const contents=x=>{if(!x)return null;const v=C(x);delete v.updatedAt;return v;};
 if(equal(contents(l),contents(b))||equal(contents(r),contents(b))||equal(contents(l),contents(r)))return null;
 const winner=editedAt(seasonalRow(local))>editedAt(seasonalRow(remote))?'local':'shared';
 const linked=x=>{const ids=new Set();for(const o of x?.occasionOccurrences||[])for(const link of o.taskLinks||[])if(link.taskId)ids.add(link.taskId);for(const o of x?.occasionPlans?.occurrences||[])for(const row of [...(o.plan?.items||[]),...(o.plan?.activated||[])])if(row.taskId)ids.add(row.taskId);return ids;};
 const ours=linked(winner==='local'?l:r),losers=linked(winner==='local'?r:l),old=linked(b);
 return {winner,winningPlan:winner==='local'?l:r,discardedTaskIds:new Set([...losers].filter(id=>!ours.has(id)&&!old.has(id)))};
}
// Retained for callers that rebase edits made while a network request is in
// flight. Rebase never blocks on an expected competing Seasonal edit.
function assertSeasonalMerge(base,local,remote){validateRaw(remote);return seasonalDecision(base,local,remote);}


function validateRaw(raw){if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Array.isArray(raw.tasks))throw Error('The household board format is not supported. No saved work changed.');for(const key of collections){const rows=raw[key]||[];if(!Array.isArray(rows))throw Error('Invalid household collection: '+key);const ids=new Set();for(const row of rows){if(!row||typeof row.id!=='string'||ids.has(row.id))throw Error('Invalid or duplicate household identity in '+key);ids.add(row.id);if((key==='tasks'||key==='side')&&Object.hasOwn(row,PHOTO)&&(!validTaskImage(row[PHOTO])||row.parentId))throw Error('Invalid shared task photo. Saved copies are preserved.');}}return raw;}
function importRaw(raw){validateRaw(raw);const b=M.board(),defaults=b.rooms;b.rooms=(raw.rooms||[]).sort((a,b)=>(a.order||0)-(b.order||0)).map(r=>({...defaults.find(d=>d.id===rid(r.id))||{id:rid(r.id),art:'hall-background.png',header:null,mess:0,capacity:14,calibration:''},id:rid(r.id),name:r.name||r.id,archived:!!r.archived,_sharedId:r.id}));if(!b.rooms.length)b.rooms=defaults;
 function family(collection,side){const rows=(raw[collection]||[]).filter(r=>!r.archived).sort((a,b)=>(a.order||0)-(b.order||0)),map=new Map(rows.map(r=>[r.id,r]));for(const row of rows){let p=row,seen=new Set();while(p?.parentId){if(seen.has(p.id))throw Error('A household subtask has a parent cycle.');seen.add(p.id);p=map.get(p.parentId);if(!p)throw Error('A household subtask is missing its parent.');}}
 return rows.filter(r=>!r.parentId).map(r=>{const rec=r.recurrence||{},meta=r.androidTask||{},id=sid(r.id,side,raw);let children=rows.filter(c=>{let p=c.parentId;while(p&&p!==r.id)p=map.get(p)?.parentId;return p===r.id}).map(c=>M.child({...(c.androidTask||{}),id:sid(c.id,side,raw),_sharedId:c.id,parentId:c.parentId===r.id?'':sid(c.parentId,side,raw),title:c.text||'',done:!!c.done,tools:Array.isArray(c.tools)?c.tools.join('\n'):c.tools||'',notes:c.notes||'',estimate:c.estimatedMinutes||0,elapsed:c.elapsedMs||0,_winId:c.completionUndo?.winId}));const months=rec.kind==='months'?rec.every:0,days=months?months*30:rec.kind==='weeks'?rec.every*7:rec.kind==='weekdays'?1:rec.kind==='fixed-weekday'?7:rec.kind==='days'?rec.every:0;
 const t=M.task({...meta,...(Object.hasOwn(r,PHOTO)?{image:r[PHOTO],imageShared:true}:{image:'',imageShared:undefined}),id,_sharedId:r.id,room:rid(r.roomId),title:r.text||'',children,done:!!r.done,doing:!!r.doingNow,side,attention:r.priority==='high',needsDone:meta.needsDone===true,tools:Array.isArray(r.tools)?r.tools.join('\n'):r.tools||'',notes:r.notes||'',estimate:r.estimatedMinutes||0,priority:meta.priority||({high:1,low:5}[r.priority]||3),sideKind:r.type||r.category||'organisation',assigned:r.assignedToName||'',assignedUserId:r.assignedTo||'',templateId:r.sourceTemplateId||'',messImpact:r.messImpact||'normal',effort:r.effort||'',dueDate:r.dueDate?.slice(0,10)||'',createdAt:r.created||r.createdAt||new Date().toISOString(),paused:!!r.pausedAt,elapsed:r.elapsedMs||0,repeatDays:r.done&&!meta.occasionKind?0:days,repeatMonths:r.done&&!meta.occasionKind?0:months,repeatWeekdays:rec.kind==='weekdays'?rec.days.map(n=>n||7):rec.kind==='fixed-weekday'?[rec.day||7]:[],repeatRestDays:(rec.restDays||[]).map(n=>n||7),skippedDates:rec.skipDates||[],nextDue:r.nextDue?.slice(0,10)||'',scheduleSpec:r.androidScheduleSpec||'',_completionIds:Array.isArray(r.htmlCompletionIds)&&r.htmlCompletionIds.includes(r.completionUndo?.winId)?r.htmlCompletionIds:(r.completionUndo?.winId?[r.completionUndo.winId]:[]),undoChildren:Array.isArray(r.htmlUndoChildren)?r.htmlUndoChildren:[],_canUndoFamily:!r.done||!children.length||Array.isArray(r.htmlCompletionIds)&&r.htmlCompletionIds.includes(r.completionUndo?.winId),_webRecurrence:r.recurrence||null,_completionUndo:r.completionUndo||null,_occasionalUndo:meta.occasionalUndo||undefined});if(meta.section==='Seasonal'&&r.done)t.completedAt=r.completedAt||'';if(r.done&&r.completionUndo?.nextTaskId)t._cycle={next:sid(r.completionUndo.nextTaskId,side,raw),original:{repeatDays:days,repeatMonths:months,repeatWeekdays:t.repeatWeekdays,repeatRestDays:t.repeatRestDays,nextDue:r.completionUndo.previous?.nextDue?.slice(0,10)||'',scheduleSpec:t.scheduleSpec},at:r.completedAt};return t;});}
 b.tasks=family('tasks',false).concat(family('side',true));b.doingOrder=b.tasks.filter(t=>t.doing).sort((a,z)=>{const rows=raw[a.side?'side':'tasks']||[];return (rows.find(r=>r.id===originalId(a))?.doingNowOrder||0)-(rows.find(r=>r.id===originalId(z))?.doingNowOrder||0)}).map(t=>t.id);
 b.features.wins=(raw.wins||[]).map(w=>({id:w.id,taskId:sid(w.taskId,w.kind==='side',raw),rootId:sid(w.rootTaskId,w.kind==='side',raw),title:w.text||'',room:rid(w.roomId),at:w.at,minutes:w.measuredMinutes||0,measured:w.measuredMinutes!=null,points:w.aggregate?0:w.points??1,person:w.completedByName||raw.householdPeople?.find(p=>p.id===w.completedBy)?.name||'Unattributed',templateId:w.sourceTemplateId||'',_actor:w.completedBy||'',_kind:w.kind||'task',...(w.htmlCalendarAdded===true?{calendarAdded:true}:{}),...(w.htmlDailyCombinedTime&&typeof w.htmlDailyCombinedTime==='object'?{dailyCombinedTime:C(w.htmlDailyCombinedTime)}:{}),...(w.htmlDailyManualTime&&typeof w.htmlDailyManualTime==='object'?{dailyManualTime:C(w.htmlDailyManualTime)}:{}),...(typeof w.htmlClearWayTarget?.id==='string'&&typeof w.htmlClearWayTarget.side==='boolean'?{clearWayTarget:{id:w.htmlClearWayTarget.id,side:w.htmlClearWayTarget.side},clearTheWay:true}:{}),...(Number.isSafeInteger(w.htmlDailyChartMs)&&w.htmlDailyChartMs>=0&&w.htmlDailyChartMs<=86400000?{dailyChartMs:w.htmlDailyChartMs}:{}),...(w.laundry?{_laundry:true}:{}),...(w.laundryLoad?{_load:w.laundryLoad,_sequence:w.laundrySequence,_route:w.laundryRoute,_nextStep:w.laundryNextStepId}:{})}));b.features.completionSummaries=C(raw.completionArchive||[]);
 const settings=raw.settings||[],definition=settings.find(r=>r.id==='laundry-load-cycle-definition'),steps=definition?.steps;if(steps&&(steps.length!==3||steps.map(s=>s.kind).join(',')!=='wash,route,finish'))throw Error('This household has a custom laundry cycle beyond this stage. Its saved data was preserved.');if(steps)Object.assign(b.features,{wash:steps[0].text,railTransfer:steps[1].text,dryerTransfer:steps[1].dryerText,railFinish:steps[2].text,dryerFinish:steps[2].dryerText});
 const customLoads=settings.filter(isCustomLaundryRow).map(readCustomLaundryLoad);
 const customProbe=M.board();customProbe.features.customLaundryLoads=C(customLoads);M.normalize(customProbe);
 for(const load of customLoads)if(load.undo&&(load.undo.skipped===true?b.features.wins.some(w=>w.id===load.undo.winId):!b.features.wins.some(w=>w.id===load.undo.winId&&w.taskId==='laundry-custom:'+load.id+':'+load.undo.step)))throw Error('Shared custom laundry Undo reference is missing; both copies are preserved.');
 b.features.customLaundryLoads=customLoads;
 b.features.organiser=settings.filter(r=>r.id.startsWith(ORGANISER_PREFIX)).map(r=>{
  const row={...C(r),id:r.id.slice(ORGANISER_PREFIX.length)};
  return row;
 });
 M.validateOrganiser(b.features.organiser);
 const householdName=settings.find(r=>r.id==='tidy-html-household-name')?.text;if(typeof householdName==='string')b.features.householdName=householdName.trim().slice(0,60);
 const placeTabs=settings.filter(r=>r.id?.startsWith('tidy-location-tab:')).map(r=>({id:r.id.slice(18),name:r.name,order:Number(r.order)||0}));if(placeTabs.length){if(!placeTabs.some(t=>t.id==='household'))placeTabs.unshift({id:'household',name:'Household',order:0});b.features.locationTabs=placeTabs;}
 b.features.locationAreas=settings.filter(r=>r.id?.startsWith('tidy-location-area:')).map(r=>({id:r.id.slice(19),roomId:rid(r.roomId),name:r.name,order:Number(r.order)||0}));
 b.features.locationEntries=settings.filter(r=>r.id?.startsWith('tidy-location-item:')).map(r=>({id:r.id.slice(19),name:r.name,tabId:r.tabId,areaId:r.areaId,lastMoveId:r.lastMoveId||'',order:Number(r.order)||0}));
 b.features.locationMoves=settings.filter(r=>r.id?.startsWith('tidy-location-move:')).map(r=>({id:r.id.slice(19),entryId:r.entryId,fromAreaId:r.fromAreaId,fromRoomName:r.fromRoomName,fromAreaName:r.fromAreaName,toAreaId:r.toAreaId,toRoomName:r.toRoomName,toAreaName:r.toAreaName,at:r.at}));
 b.features.locationTrash=settings.filter(r=>r.id?.startsWith('tidy-location-trash:')).map(r=>({id:r.id.slice(20),item:C(r.item),deletedAt:r.deletedAt,expiresAt:r.expiresAt,fromRoomName:r.fromRoomName,fromAreaName:r.fromAreaName}));
 const loads=settings.filter(r=>/^laundry-load-\d+$/.test(r.id)).map(r=>{const slot=Number(r.id.split('-').at(-1)),latest=(raw.wins||[]).filter(w=>w.laundryLoad===slot).sort((a,z)=>(z.laundrySequence||0)-(a.laundrySequence||0))[0],seq=Math.max(r.completedSteps||0,latest?.laundrySequence||0),useLatest=(latest?.laundrySequence||0)>(r.completedSteps||0),current=useLatest?latest.laundryNextStepId:r.currentStepId,found=(steps||[{id:'wash'},{id:'transfer'},{id:'put-away'}]).findIndex(s=>s.id===current),route=useLatest?latest.laundryRoute:r.route,startedAt=Date.parse(r.reminderStartedAt)||0,pause=Number.isSafeInteger(r.reminderPauseCycleStartedAt)&&r.reminderPauseCycleStartedAt===startedAt&&startedAt>0&&Number.isSafeInteger(r.reminderPauseUntil)&&r.reminderPauseUntil>0&&Number.isInteger(r.reminderPauseStep)?{pauseUntil:r.reminderPauseUntil,pauseStep:r.reminderPauseStep,pauseCycleStartedAt:r.reminderPauseCycleStartedAt}:{};return {slot,step:found>=0?found:seq%3,route:route||(found===0?'':'rail'),selected:!!r.doingNow,startedAt,...pause,revision:seq,_baseSequence:seq,uniformWeek:r.androidUniformWeek||'',manual:!!r.manualLoad,complete:!!r.completed}});if(loads.length){const untouched=(l,slot,route)=>l&&l.slot===slot&&l.route===route&&l.step===0&&!l.selected&&!l.manual&&!l.startedAt&&!l.revision&&!l.uniformWeek,rail=loads.find(l=>l.slot===1),dryer=loads.find(l=>l.slot===2);if(untouched(rail,1,'rail')&&untouched(dryer,2,'dryer')&&!(raw.wins||[]).some(w=>w.laundryLoad===2))b.features.laundry=loads.filter(l=>l.slot!==2).map(l=>l.slot===1?{...l,route:''}:l);else b.features.laundry=loads;}
 b.features.items=(raw.homeless||[]).map(i=>({id:i.id,kind:'homeless',text:i.text,location:rid(i.roomId),done:!!i.done})).concat(settings.filter(r=>r.laundryTask&&!r.parentId&&!r.laundryUniform&&!r.archived).map(r=>({id:r.id,kind:'laundry',text:r.text,done:!!r.done,_shared:true})));
 b.features.questTimings=settings.filter(r=>r.id?.startsWith('tidy-timing:')&&r.timing&&r.timing.id===r.id.slice(12)).map(r=>C(r.timing));
 b.features.taskDataArchives=settings.filter(r=>r.id?.startsWith('tidy-taskdata-archive:')&&r.archive&&r.archive.id===r.id.slice(22)).map(r=>C(r.archive));
 b.features.dailyLogRecords=settings.filter(r=>r.id?.startsWith('tidy-daily-log-record:')&&r.dailyLogRecord&&r.dailyLogRecord.id===r.id.slice('tidy-daily-log-record:'.length)).map(r=>C(r.dailyLogRecord));
 b.features.dailyLogRewashes=settings.filter(r=>r.id?.startsWith('tidy-daily-log-rewash:')&&r.dailyLogRewash&&r.dailyLogRewash.id===r.id.slice('tidy-daily-log-rewash:'.length)).map(r=>C(r.dailyLogRewash));
 const dailyLogCore=globalThis.TidyDailyLogCore;if(dailyLogCore?.normalizeState){const log=dailyLogCore.normalizeState({schemaVersion:1,records:b.features.dailyLogRecords,rewashes:b.features.dailyLogRewashes});b.features.dailyLogRecords=log.records;b.features.dailyLogRewashes=log.rewashes;}
 b.features.gifts=settings.filter(r=>r.id?.startsWith('tidy-gift:')&&r.gift&&r.gift.id===r.id.slice(10)).map(r=>C(r.gift));b.features.giftPeople=settings.filter(r=>r.id?.startsWith('tidy-gift-person:')&&r.person&&r.person.id===r.id.slice(17)).map(r=>C(r.person));
 const seasonal=seasonalRow(raw);if(seasonal){installSeasonal(b.features,seasonal);const stageRows=settings.filter(r=>r.id?.startsWith(CHRISTMAS_STAGE_PREFIX));if(stageRows.length){if(stageRows.some(r=>!r.data||r.data.templateId!==r.id.slice(CHRISTMAS_STAGE_PREFIX.length)))throw Error('Invalid shared Christmas gift stages. Both copies are preserved.');const rows=stageRows.filter(r=>b.features.occasionTemplates.some(t=>t.id===r.data.templateId)).map(r=>C(r.data));if(rows.length){const probe=M.clone(b);probe.features.christmasGiftStages=rows;M.normalize(probe);b.features.christmasGiftStages=rows;}}}
 for(const [key,prefix] of Object.entries(SEASONAL_CONTENT)){
  const rows=settings.filter(r=>r.id?.startsWith(prefix));if(!rows.length)continue;
  if(!seasonal||rows.some(r=>!r.data||r.data.id!==r.id.slice(prefix.length)))throw Error('Invalid shared Seasonal content. Both copies are preserved.');
  b.features[key]=rows.map(r=>C(r.data));
 }
 const diary=settings.find(r=>r.id==='tidy-html-activity-diary');if(diary?.data)b.features.activityDiary=C(diary.data);
 const definitions=settings.find(r=>r.id==='tidy-html-quest-definitions-v1')?.data;
 if(definitions){
  for(const key of ['templates','hiddenTemplates','tools','routines']){
   if(!Array.isArray(definitions[key]))throw Error('Invalid shared Task definitions: '+key);
   b.features[key]=C(definitions[key]);
  }
  b.features.occasionalDefaultsInitialised=definitions.occasionalDefaultsInitialised===true;
  b.features.occasionalScheduleDefaultsVersion=Number(definitions.occasionalScheduleDefaultsVersion)||0;
 }
 b.features.sideTabs=C(raw.sideTabs||[]);const uniform=settings.find(r=>r.id==='tidy-html-uniform-state');if(uniform?.state)Object.assign(b.features,C(uniform.state));if(Object.keys(SEASONAL_CONTENT).some(k=>b.features[k]!==undefined))M.normalize(b);return b;
}
function snapshot(b){const copy=C(b);delete copy.features.browserSync;delete copy.features.householdSync;delete copy.features.importSources;delete copy.features.cleaningSessions;copy.tasks.forEach(t=>{if(!validTaskImage(t.image))t.image='';t.startedAt=0;t.children.forEach(c=>c.startedAt=0)});return copy;}
function completionState(prior,wins,ids,existingUndo,nextDue,doingNow,fallbackAt){
 const currentWins=(ids?.length?(wins||[]).filter(w=>ids.includes(w.id)):(wins||[]).slice(-1)),latest=currentWins.at(-1),isNew=!!latest&&latest.id!==prior?.completionUndo?.winId;
 if(isNew)return {completedAt:latest.at||fallbackAt,completionUndo:{winId:latest.id,previous:{nextDue:nextDue||null,doingNow:!!doingNow}}};
 return {completedAt:prior?.completedAt||latest?.at||fallbackAt,completionUndo:existingUndo||prior?.completionUndo||{winId:latest?.id||'',previous:{nextDue:nextDue||null,doingNow:!!doingNow}}};
}
function staleUndo(before,mine,theirs){const previous=before?.completionUndo?.winId,current=theirs?.completionUndo?.winId;return !!(before?.done&&mine&&!mine.done&&theirs?.done&&previous&&current&&previous!==current);}
const completionFields=new Set(['done','completedAt','completionUndo','lastDone','nextDue','elapsedMs','htmlCompletionIds','htmlUndoChildren']);
function applyPendingUndos(base,remote,pendingUndos){
 if(!pendingUndos?.length)return remote;
 const out=C(remote),remoteRows=[...(remote.tasks||[]),...(remote.side||[])],rowById=new Map(remoteRows.map(row=>[row.id,row]));
 for(const undo of pendingUndos){
  const winIds=new Set(undo.winIds||[]),taskIds=new Set(undo.taskIds||[]);
  if(!winIds.size||!taskIds.size)continue;
  const familyWins=(remote.wins||[]).filter(row=>taskIds.has(row.taskId)||taskIds.has(row.rootTaskId));
  const targetWins=familyWins.filter(row=>winIds.has(row.id));if(!targetWins.length)continue;
  const undoRows=new Map((undo.rows||[]).map(row=>[row.id,row])),restoreIds=new Set();
  for(const win of targetWins){
   // A newer completion of this same leaf wins over a stale Undo. Sibling
   // completions do not: the undone leaf and its ancestors still revert.
   const direct=rowById.get(win.taskId),identities=[direct?.completionUndo?.winId,...(direct?.htmlCompletionIds||[])].filter(Boolean);
   if(!identities.includes(win.id))continue;
   let id=win.taskId,seen=new Set();
   while(id&&!seen.has(id)){seen.add(id);if(taskIds.has(id))restoreIds.add(id);id=rowById.get(id)?.parentId;}
   if(taskIds.has(win.rootTaskId))restoreIds.add(win.rootTaskId);
  }
  for(const collection of ['tasks','side'])for(const row of out[collection]||[]){
   if(!restoreIds.has(row.id))continue;
   const prior=undoRows.get(row.id);if(!prior)continue;
   for(const field of completionFields){if(Object.hasOwn(prior,field))row[field]=C(prior[field]);else delete row[field];}
  }
  out.wins=(out.wins||[]).filter(row=>!winIds.has(row.id));
  const removedSettings=new Set(undo.settingIds||[]);
  out.settings=(out.settings||[]).filter(row=>!removedSettings.has(row.id));
 }
 return out;
}
// A forgotten unfinished attempt is device-local. Keep the shared
// elapsed field unchanged until a real completion is recorded.
function projectedElapsed(item,prior){return !item.done&&item._localTimerDiscarded?prior?.elapsedMs||0:item.elapsed||0;}
function keepDiscardedTimerLocal(old,next){
 if(!old)return;
 if(!old._localTimerDiscarded){
  if(!old.done&&!next.done)for(const k of ['timerEstimateMs','alarmNextAtMs','alarmDismissed'])if(k in old)next[k]=C(old[k]);
  return;
 }
 if(next.done){next.startedAt=0;return;}
 for(const k of ['startedAt','elapsed','timerEstimateMs','alarmNextAtMs','alarmDismissed','_localTimerDiscarded'])if(k in old)next[k]=C(old[k]);
}
function project(b,raw,account){const out={tasks:[],side:[],rooms:[],wins:[],settings:[],homeless:[],sideTabs:C(b.features.sideTabs||[])};const roomRaw=id=>b.rooms.find(r=>r.id===id)?._sharedId||(id?'room-'+id:'');
 for(const r of b.rooms)out.rooms.push({id:roomRaw(r.id),name:r.name,archived:!!r.archived,order:b.rooms.indexOf(r)});
 for(const t of b.tasks){const collection=t.side?'side':'tasks',prior=(raw[collection]||[]).find(r=>r.id===originalId(t)),meta={};for(const key of ['priority','needsDone','mergedTaskIds','mergedInto','householdDeleted','createdByAccount','createdByName','calendarExcluded','followupTitle','generatedFrom','generatedFromWinId','clearWayQuestId','touched','wasParent','presetDays','presetMonths','presetMinutes','pauseUntil','calendarMoves','calendarEnabled','calendarSchedule','taskType','tags','checkDays','conditionMode','showInSuggestions','oneOff','rankPriorityWeight','rankRecencyWeight','rankMessWeight','littleOften','occasionKind','occasionSourceId','baseScheduleChosen','occasionalActive','occasionalPreviousDue','seasonMonth','seasonDay','openingReminder','warningEnabled','warningFirstDue','warningRepeatDays','warningAmberDays','warningRedDays','warningFlashingDays','warningNextDue','warningLastCompletedAt','warningUndo','syncUpdatedAt'])meta[key]=t[key]??null;if(t.littleOften&&(typeof t.quickColour==='string'||Object.hasOwn(prior?.androidTask||{},'quickColour')))meta.quickColour=t.quickColour||null;meta.openingReminder=!t.archived&&t.openingReminder===true;meta.occasionalUndo=t._occasionalUndo??null;if(t.section==='Seasonal')meta.section='Seasonal';
 let recurrence=t._webRecurrence||null;if(M.repeat(t))recurrence={...(prior?.recurrence||{}),kind:t.repeatMonths?'months':t.repeatWeekdays?.length?'weekdays':'days',...(t.repeatWeekdays?.length?{days:t.repeatWeekdays.map(n=>n===7?0:n)}:{every:t.repeatMonths||t.repeatDays}),anchor:prior?.recurrence?.anchor||t.nextDue||M.date(),skipDates:t.skippedDates||[],restDays:(t.repeatRestDays||[]).map(n=>n===7?0:n)};
 const row={id:originalId(t),text:t.title,roomId:roomRaw(t.room),area:b.rooms.find(r=>r.id===t.room)?.name||'General',parentId:null,bucket:'now',done:!!t.done,doingNow:!!t.doing,doingNowOrder:Math.max(0,b.doingOrder.indexOf(t.id)),order:b.tasks.indexOf(t)*1000,notes:t.notes,tools:t.tools.split('\n').filter(Boolean),estimatedMinutes:t.estimate,priority:t.attention||t.priority===1?'high':'mid',type:t.sideKind,assignedTo:t.assignedUserId||null,assignedToName:t.assigned||null,sourceTemplateId:t.templateId||null,messImpact:t.messImpact,effort:t.effort,dueDate:t.dueDate||null,created:t.createdAt,elapsedMs:projectedElapsed(t,prior),pausedAt:t.paused?(prior?.pausedAt||t.createdAt):null,nextDue:t.nextDue||null,scheduled:!t.done&&t.nextDue>M.date()&&(t.occasionKind==='occasional'||t.section==='Seasonal'||t.scheduleMakerManaged||t.tidyScheduleV3),recurrence,androidTask:meta};
 if(t.scheduleSpec){row.scheduleMaker=true;row.androidScheduleSpec=t.scheduleSpec;row.scheduleKey=prior?.scheduleKey||'html-'+t.id;}
 const wins=b.features.wins.filter(w=>w.taskId===t.id||w.rootId===t.id);if(t.done){if(t._canUndoFamily!==false&&t._completionIds?.length){row.htmlCompletionIds=C(t._completionIds);row.htmlUndoChildren=C(t.undoChildren||[]);}Object.assign(row,completionState(prior,wins,t._completionIds,t._completionUndo,t._finishState?.nextDue??t._undoNextDue,t.doing,t.createdAt));if(t.section==='Seasonal'&&t._completionIds?.length){const ids=new Set(t._completionIds),newWins=wins.filter(w=>ids.has(w.id));if(newWins.length&&!ids.has(row.completionUndo?.winId)){row.completedAt=t.completedAt||newWins.at(-1).at;row.completionUndo={winId:newWins.at(-1).id,previous:{nextDue:t._finishState?.nextDue??t._undoNextDue??null,doingNow:t.doing}};}}if(t._cycle)row.completionUndo={...row.completionUndo,nextTaskId:t._cycle.next};}else if(prior?.done){row.completedAt=null;row.completionUndo=null;row.lastDone=prior.completionUndo?.previous?.lastDone||null;}
 projectTaskImage(t,prior,row);if(t.archived)row.archived=true;out[collection].push(row);for(const c of t.children){const old=(raw[collection]||[]).find(r=>r.id===originalId(c)),childWin=b.features.wins.find(w=>w.id===c._winId),cr={id:originalId(c),text:c.title,parentId:c.parentId?originalId(t.children.find(x=>x.id===c.parentId)||{id:c.parentId}):row.id,roomId:row.roomId,area:row.area,order:b.tasks.indexOf(t)*1000+t.children.indexOf(c)+1,done:!!c.done,tools:c.tools.split('\n').filter(Boolean),notes:c.notes,estimatedMinutes:c.estimate,elapsedMs:projectedElapsed(c,old),assignedTo:row.assignedTo,assignedToName:row.assignedToName,androidTask:{followupTitle:c.followupTitle||'',wasParent:!!c.wasParent,oneOff:!!c.oneOff,...(c.syncUpdatedAt?{syncUpdatedAt:c.syncUpdatedAt}:{})}};if(c.done){const isNew=!!childWin&&childWin.id!==old?.completionUndo?.winId;cr.completedAt=isNew?childWin.at||row.completedAt:old?.completedAt||childWin?.at||row.completedAt;cr.completionUndo=isNew?{winId:c._winId}:old?.completionUndo||{winId:c._winId||''};if(t.section==='Seasonal'&&c._winId&&cr.completionUndo.winId!==c._winId){cr.completionUndo={winId:c._winId};cr.completedAt=childWin?.at||row.completedAt;}}else if(old?.done){cr.completedAt=null;cr.completionUndo=null;}if(t.archived)cr.archived=true;out[collection].push(cr);}}
 for(const w of b.features.wins){const t=b.tasks.find(t=>t.id===w.taskId||t.children.some(c=>c.id===w.taskId));const child=t?.children.find(c=>c.id===w.taskId);out.wins.push({id:w.id,taskId:originalId(child||t||{id:w.taskId}),rootTaskId:w._kind==='care'&&w.taskId==='tidy-care:cat'?(w.rootId||''):t?originalId(t):w.rootId||'',text:w.title,roomId:roomRaw(w.room),area:b.rooms.find(r=>r.id===w.room)?.name||'Laundry',at:w.at,measuredMinutes:w.measured?w.minutes:null,points:w.points??1,aggregate:w.points===0,completedBy:w._actor||account,completedByName:w.person,kind:t?.side?'side':w._kind||'task',sourceTemplateId:w.templateId||'',...(w.calendarAdded===true?{htmlCalendarAdded:true}:{}),...(w.dailyCombinedTime&&typeof w.dailyCombinedTime==='object'?{htmlDailyCombinedTime:C(w.dailyCombinedTime)}:{}),...(w.dailyManualTime&&typeof w.dailyManualTime==='object'?{htmlDailyManualTime:C(w.dailyManualTime)}:{}),...(typeof w.clearWayTarget?.id==='string'&&typeof w.clearWayTarget.side==='boolean'?{htmlClearWayTarget:{id:w.clearWayTarget.id,side:w.clearWayTarget.side}}:{}),...(Number.isSafeInteger(w.dailyChartMs)&&w.dailyChartMs>=0&&w.dailyChartMs<=86400000?{htmlDailyChartMs:w.dailyChartMs}:{}),...(w._laundry?{laundry:true}:{}),...(w._load?{laundry:true,laundryLoad:w._load,laundrySequence:w._sequence,laundryRoute:w._route,laundryNextStepId:w._nextStep}:{})});}
 const steps=(raw.settings||[]).find(r=>r.id==='laundry-load-cycle-definition')?.steps||[{id:'wash'},{id:'transfer'},{id:'put-away'}];for(const l of b.features.laundry){out.settings.push({id:'laundry-load-'+l.slot,completedSteps:l.revision??l.step,currentStepId:steps[l.step]?.id||['wash','transfer','put-away'][l.step],route:l.route,doingNow:!!l.selected,androidUniformWeek:l.uniformWeek||'',manualLoad:!!l.manual,completed:!!(l.complete||l.manual&&l.step===0&&Number(l.revision)>=3),reminderStartedAt:l.step===1&&l.startedAt?new Date(l.startedAt).toISOString():null,...(l.pauseUntil?{reminderPauseUntil:l.pauseUntil,reminderPauseStep:l.pauseStep,reminderPauseCycleStartedAt:l.pauseCycleStartedAt}:{})});}
 for(const l of b.features.customLaundryLoads||[]){const load=C(l);delete load.lastReminderAt;if(load.undo)delete load.undo.lastReminderAt;out.settings.push({id:CUSTOM_LAUNDRY_PREFIX+l.id,data:{schemaVersion:1,load}});}
 out.settings.push({id:'laundry-load-cycle-definition',steps:[{...steps[0],id:steps[0].id,kind:'wash',text:b.features.wash,autoDoingNow:false},{...steps[1],id:steps[1].id,kind:'route',text:b.features.railTransfer,dryerText:b.features.dryerTransfer,autoDoingNow:true},{...steps[2],id:steps[2].id,kind:'finish',text:b.features.railFinish,dryerText:b.features.dryerFinish,autoDoingNow:false}]});
 const uniform={};for(const key of ['uniformSteps','uniformIndex','uniformWeek','uniformPaused','uniformPauseUntil','uniformStartedAt'])uniform[key]=b.features[key]??null;out.settings.push({id:'tidy-html-uniform-state',state:uniform});
 if(typeof b.features.householdName==='string'&&b.features.householdName.trim())out.settings.push({id:'tidy-html-household-name',text:b.features.householdName.trim().slice(0,60)});
 M.validateOrganiser(b.features.organiser||[]);for(const row of b.features.organiser||[])out.settings.push({...C(row),id:ORGANISER_PREFIX+row.id});
 for(const tab of b.features.locationTabs||[])out.settings.push({id:'tidy-location-tab:'+tab.id,name:tab.name,order:tab.order||0});
 for(const a of b.features.locationAreas||[])out.settings.push({id:'tidy-location-area:'+a.id,roomId:roomRaw(a.roomId),name:a.name,order:a.order||0});
 for(const item of b.features.locationEntries||[])out.settings.push({id:'tidy-location-item:'+item.id,name:item.name,tabId:item.tabId,areaId:item.areaId,lastMoveId:item.lastMoveId||'',order:item.order||0});
 for(const move of b.features.locationMoves||[])out.settings.push({id:'tidy-location-move:'+move.id,entryId:move.entryId,fromAreaId:move.fromAreaId,fromRoomName:move.fromRoomName,fromAreaName:move.fromAreaName,toAreaId:move.toAreaId,toRoomName:move.toRoomName,toAreaName:move.toAreaName,at:move.at});
 for(const row of b.features.locationTrash||[])out.settings.push({id:'tidy-location-trash:'+row.id,item:C(row.item),deletedAt:row.deletedAt,expiresAt:row.expiresAt,fromRoomName:row.fromRoomName,fromAreaName:row.fromAreaName});
 for(const timing of b.features.questTimings||[]){if(timing?.id)out.settings.push({id:'tidy-timing:'+timing.id,timing:C(timing)});}
 for(const archive of b.features.taskDataArchives||[]){if(archive?.id)out.settings.push({id:'tidy-taskdata-archive:'+archive.id,archive:C(archive)});}
 for(const record of b.features.dailyLogRecords||[]){if(record?.id)out.settings.push({id:'tidy-daily-log-record:'+record.id,dailyLogRecord:C(record)});}
 for(const record of b.features.dailyLogRewashes||[]){if(record?.id)out.settings.push({id:'tidy-daily-log-rewash:'+record.id,dailyLogRewash:C(record)});}
 out.settings.push({id:'tidy-html-activity-diary',data:C(b.features.activityDiary||{annotations:{},earned:[]})});
 if(b.features.seasonalSharedHouse&&(b.features.browserSync?b.features.browserSync.house===b.features.seasonalSharedHouse:!!seasonalRow(raw))){out.settings.push({id:SEASONAL_ROW,data:seasonalData(b.features),updatedAt:b.features.seasonalEditedAt||''});for(const row of b.features.christmasGiftStages||[])out.settings.push({id:CHRISTMAS_STAGE_PREFIX+row.templateId,data:C(row),updatedAt:row.updatedAt});for(const [key,prefix] of Object.entries(SEASONAL_CONTENT))for(const row of b.features[key]||[])out.settings.push({id:prefix+row.id,data:C(row),updatedAt:row.updatedAt});}
 for(const gift of b.features.gifts||[])out.settings.push({id:'tidy-gift:'+gift.id,gift:C(gift)});for(const person of b.features.giftPeople||[])out.settings.push({id:'tidy-gift-person:'+person.id,person:C(person)});
 out.settings.push({id:'tidy-html-quest-definitions-v1',data:{
  templates:C(b.features.templates||[]),hiddenTemplates:C(b.features.hiddenTemplates||[]),
  tools:C(b.features.tools||[]),routines:C(b.features.routines||[]),
  occasionalDefaultsInitialised:b.features.occasionalDefaultsInitialised===true,
  occasionalScheduleDefaultsVersion:Number(b.features.occasionalScheduleDefaultsVersion)||0
 }});
 for(const i of b.features.items){if(i.kind==='homeless')out.homeless.push({id:i.id,text:i.text,roomId:roomRaw(i.location),done:!!i.done});if(i.kind==='laundry')out.settings.push({id:i.id,text:i.text,laundryTask:true,done:!!i.done});}return out;}
function outgoing(b,state){const raw=state.base,before=project(state.native,raw,state.account),after=project(b,raw,state.account),customLoadIds=new Set((after.settings||[]).filter(isCustomLaundryRow).map(row=>row.id.slice(CUSTOM_LAUNDRY_PREFIX.length))),out=C(raw);for(const key of collections){const old=new Map(before[key].map(x=>[x.id,x])),now=new Map(after[key].map(x=>[x.id,x])),result=new Map((out[key]||[]).map(x=>[x.id,x]));for(const [id,l]of now){const prev=old.get(id);if(!result.has(id)&&((key==='settings'&&isCustomLaundryRow(l))||(key==='wins'&&[...customLoadIds].some(loadId=>l.taskId?.startsWith('laundry-custom:'+loadId+':'))))){result.set(id,C(l));continue;}if(equal(prev,l))continue;if(!result.has(id)){result.set(id,C(l));continue;}const r=result.get(id);for(const field of new Set([...Object.keys(prev||{}),...Object.keys(l)])){if(equal(prev?.[field],l[field]))continue;if(field in l)r[field]=C(l[field]);else delete r[field];}result.set(id,r);}for(const [id,prev]of old)if(!now.has(id)){if(key==='settings'&&id.startsWith(CUSTOM_LAUNDRY_PREFIX))continue;if(['tasks','side'].includes(key)){// Ordinary deletion is a member-local hide.
 const retired=state.retired||[];if(retired.includes(key+'/'+id))result.delete(id);
 }else result.delete(id);}if(result.size||raw[key]||after[key].length)out[key]=[...result.values()];}for(const row of [...(out.tasks||[]),...(out.side||[])])if(row.roomId&&!out.rooms?.some(r=>r.id===row.roomId)){const r=after.rooms.find(r=>r.id===row.roomId);if(r)(out.rooms||=[]).push(C(r));}return out;}
function completionBranches(base,local,remote,choices){const mine=C(local),theirs=C(remote),conflicts=[];const fields=['done','completedAt','completionUndo','lastDone','nextDue','elapsedMs'];for(const key of ['tasks','side'])for(const original of base[key]||[]){const l=mine[key]?.find(r=>r.id===original.id),r=theirs[key]?.find(r=>r.id===original.id);if(original.done||!l?.done||!r?.done||equal(l.completionUndo,r.completionUndo))continue;const family=new Set([original.id]);for(let i=0;i<(base[key]||[]).length;i++)(base[key]||[]).forEach(row=>{if(family.has(row.parentId))family.add(row.id)});function branch(doc,row){const ids=new Set(row.completionUndo?.nextTaskId?[row.completionUndo.nextTaskId]:[]);for(let i=0;i<(doc[key]||[]).length;i++)(doc[key]||[]).forEach(x=>{if(ids.has(x.parentId))ids.add(x.id)});return {fields:Object.fromEntries(fields.map(f=>[f,row[f]??null])),future:(doc[key]||[]).filter(x=>ids.has(x.id)),wins:(doc.wins||[]).filter(w=>!(base.wins||[]).some(b=>b.id===w.id)&&(family.has(w.taskId)||family.has(w.rootTaskId)))};}
 const lb=branch(mine,l),rb=branch(theirs,r),stamp=row=>Date.parse(row?.androidTask?.syncUpdatedAt||row?.syncUpdatedAt||'')||0,pick=stamp(l)>stamp(r)?'local':'shared';const losingDoc=pick==='local'?theirs:mine,losing=pick==='local'?rb:lb,winning=pick==='local'?l:r;if(losing.future.some(x=>x.done||x.doingNow||x.elapsedMs>0))throw Error('The next occurrence has progressed. Both completions are kept for review.');const futureIds=new Set(losing.future.map(x=>x.id)),winIds=new Set(losing.wins.map(x=>x.id));losingDoc[key]=losingDoc[key].filter(x=>!futureIds.has(x.id));losingDoc.wins=(losingDoc.wins||[]).filter(x=>!winIds.has(x.id));const target=losingDoc[key].find(x=>x.id===original.id);for(const f of fields){if(f in winning)target[f]=C(winning[f]);else delete target[f];}}
 return {mine,theirs,conflicts};}
// A library definition is an identity, not the entire settings array.
// Keep merge/Undo lineage atomic: a retired definition must never be
// recreated by a stale edit or a simultaneous merge into another survivor.
const SAVED_DEFINITIONS='tidy-html-quest-definitions-v1';
const savedLineageFields=['mergedSavedDefinitions','mergedSavedSourceIds','savedMergeUndo'];
const savedLinks=t=>savedLineageFields.map(k=>t?.[k]??null);
function savedRows(rows){
 const map=new Map();for(const t of rows||[]){if(!t?.id||map.has(t.id))throw Error('Invalid saved task identities. Original records are preserved.');map.set(t.id,t);}return map;
}
function savedMergeConflict(before,mine,theirs){
 const maps=[before,mine,theirs].map(savedRows),[b,l,r]=maps;
 const affected=new Set();
 for(const rows of [l,r])for(const id of new Set([...b.keys(),...rows.keys()])){
  const old=b.get(id),next=rows.get(id);
  if(equal(savedLinks(old),savedLinks(next)))continue;
  affected.add(id);
  for(const t of [...(old?.mergedSavedDefinitions||[]),...(next?.mergedSavedDefinitions||[])])affected.add(t.id);
 }
 for(const id of affected){
  const old=b.get(id),a=l.get(id),z=r.get(id);
  if(!equal(a,z)&&!equal(old,a)&&!equal(old,z))return true;
 }
 return false;
}
// Saved merges remove active definitions but retain their complete retired
// identities. A timestamped competing merge/edit chooses one coherent
// definition group; never manufacture an alias or discard its history.
function savedStructuralDecisions(before,mine,theirs){
 const lists=[before,mine,theirs],active=lists.map(savedRows),holders=[],adj=new Map();
 const node=id=>{if(!adj.has(id))adj.set(id,new Set());return adj.get(id);};
 for(const rows of active){
  const map=new Map();holders.push(map);
  for(const t of rows.values()){
   for(const alias of [t,...(t.mergedSavedDefinitions||[])]){
    if(!alias?.id||map.has(alias.id)||alias.room!==t.room||!!alias.side!==!!t.side||alias.taskType!==t.taskType)throw Error('Saved task merge conflicts with another device edit. Original records are preserved.');
    map.set(alias.id,{root:t,definition:alias});node(alias.id);node(t.id).add(alias.id);node(alias.id).add(t.id);
   }
  }
 }
 const [b,l,r]=holders,resolved=new Set(),rows=[];
 const content=t=>{if(!t)return t;const copy=C(t);delete copy.syncUpdatedAt;return copy;};
 const seen=new Set();
 for(const id of adj.keys()){
  if(seen.has(id))continue;
  const ids=[id];seen.add(id);
  for(let i=0;i<ids.length;i++)for(const x of adj.get(ids[i])||[])if(!seen.has(x)){ids.push(x);seen.add(x);}
  const members=lists.map(arr=>arr.filter(t=>ids.includes(t.id)));
  if(!savedMergeConflict(...members))continue;
  const fail=()=>{throw Error('Saved task merge conflicts with another device edit. Original records are preserved.');};
  if(ids.some(x=>holders.some(map=>!map.has(x))))fail();
  const stamp=map=>{
   let latest=0;
   for(const x of ids){
    const old=b.get(x),next=map.get(x);
    if(old.root.id===next.root.id&&equal(content(old.root),content(next.root)))continue;
    const at=editedAt(next.root);
    if(!at||at<=editedAt(old.root))return 0;
    latest=Math.max(latest,at);
   }
   return latest;
  };
  const at=stamp(l),zt=stamp(r);if(!at||!zt)fail();
  for(const x of ids)resolved.add(x);
  rows.push(...C(at>zt?members[1]:members[2]));
 }
 return {resolved,rows};
}
function mergeSavedRows(before=[],mine=[],theirs=[]){
 if(equal(before,mine)||equal(mine,theirs))return C(theirs);
 const structuralResolution=savedMergeConflict(before,mine,theirs)?savedStructuralDecisions(before,mine,theirs):{resolved:new Set(),rows:[]};
 const [b,l,r]=[before,mine,theirs].map(savedRows),out=new Map(theirs.map(t=>[t.id,C(t)]));
 for(const id of structuralResolution.resolved)out.delete(id);
 for(const t of structuralResolution.rows)out.set(t.id,t);
 for(const id of new Set([...b.keys(),...l.keys(),...r.keys()])){
  if(structuralResolution.resolved.has(id))continue;
  const old=b.get(id),a=l.get(id),z=r.get(id);
  if(equal(old,a)||equal(a,z))continue;
  if(equal(old,z)){if(a)out.set(id,C(a));else out.delete(id);continue;}
  // Untimestamped removal and concurrent edit must not silently drop a
  // saved definition, its schedule, or the only copy of a historical alias.
  if(!a||!z||!old)throw Error('Saved task identity changed on both devices. Original records are preserved.');
  const target=C(z);
  const structural=['room','side','taskType','sideKind','sourceTaskId','repeatDays','repeatMonths','repeatWeekdays','repeatRestDays','calendarEnabled','calendarSchedule','warningEnabled','warningFirstDue','warningRepeatDays','warningAmberDays','warningRedDays','warningFlashingDays','warningNextDue','openingReminder','seasonMonth','seasonDay','occasionKind','occasionSourceId'];
  const shape=t=>structural.map(k=>t[k]??null);
  const coherent=!equal(shape(old),shape(a))&&!equal(shape(old),shape(z))&&!equal(shape(a),shape(z));
  if(coherent){
   if(editedAt(a)<=editedAt(old)||editedAt(z)<=editedAt(old))throw Error('Saved task schedules or identity changed on both devices. Original records are preserved.');
   const winner=editedAt(a)>editedAt(z)?a:z;
   for(const key of structural){if(Object.hasOwn(winner,key))target[key]=C(winner[key]);else delete target[key];}
  }
  for(const key of new Set([...Object.keys(old),...Object.keys(a)])){
   if(coherent&&structural.includes(key)||equal(old[key],a[key])||equal(a[key],z[key]))continue;
   const conflict=!equal(old[key],z[key]);
   if(conflict&&savedLineageFields.includes(key))throw Error('Saved task merge conflicts with another device edit. Original records are preserved.');
   if(conflict&&key==='children'&&(editedAt(a)<=editedAt(old)||editedAt(z)<=editedAt(old)))throw Error('Saved subtasks changed on both devices. Original records are preserved.');
   if(conflict&&(!editedAt(a)||!editedAt(z)))throw Error('Saved task edit order is unknown. Original records are preserved.');
   if(conflict&&editedAt(a)<=editedAt(z))continue;
   if(Object.hasOwn(a,key))target[key]=C(a[key]);else delete target[key];
  }
  out.set(id,target);
 }
 // Reject any active definition whose identity is also retired elsewhere.
 const retired=new Set();
 for(const t of out.values())for(const alias of t.mergedSavedDefinitions||[]){
  if(out.has(alias.id)||retired.has(alias.id))throw Error('Saved task merge conflicts with another device edit. Original records are preserved.');
  retired.add(alias.id);
 }
 return [...out.values()];
}
function mergeSavedSet(old=[],mine=[],theirs=[]){
 const removed=new Set(old.filter(x=>!mine.includes(x)));
 return [...new Set([...theirs.filter(x=>!removed.has(x)),...mine.filter(x=>!old.includes(x))])];
}
function mergeSavedSettings(before,mine,theirs){
 if(!before?.data||!mine?.data||!theirs?.data)return null;
 const old=before.data,a=mine.data,z=theirs.data,out=C(theirs);
 out.data.templates=mergeSavedRows(old.templates,a.templates,z.templates);
 for(const key of new Set([...Object.keys(old),...Object.keys(a)])){
  if(key==='templates'||equal(old[key],a[key]))continue;
  if(key==='hiddenTemplates'||key==='tools'){
   out.data[key]=mergeSavedSet(old[key],a[key],z[key]);continue;
  }
  if(!equal(old[key],z[key])&&!equal(a[key],z[key]))throw Error('Other library settings changed on both devices. Original records are preserved.');
  if(Object.hasOwn(a,key))out.data[key]=C(a[key]);else delete out.data[key];
 }
 return out;
}
// Historical record-only Undo uses the existing baseline deletion merge.
 // Recheck raw references before every revision-CAS attempt; never remove an
 // award whose task has reappeared or whose recorded details changed.
 function skippedHistoricalUndos(base,local,remote){
  const TD=root.TidyTaskData||(typeof require==='function'?require('./task-data.js'):null);
  if(!TD)return [];
  const localIds=new Set((local.wins||[]).map(w=>w.id)),skipped=[];
  for(const before of base.wins||[]){
   if(localIds.has(before.id)||!TD.sharedHistoricalAward(base,before.id))continue;
   const current=(remote.wins||[]).find(w=>w.id===before.id);
   if(!current)continue;
   if(!equal(before,current)||TD.sharedHistoricalReferences(remote,current)||TD.sharedHistoricalReferences(local,before))skipped.push(before.id);
  }
  return skipped;
 }
 function removalFamily(map,id){
 const ids=new Set([id]);for(let i=0;i<map.size;i++)for(const row of map.values())if(ids.has(row.parentId))ids.add(row.id);
 return [...ids].sort().map(key=>{const row=map.get(key);if(!row)return null;const copy=C(row);delete copy.order;delete copy.doingNowOrder;delete copy.scheduled;delete copy.syncUpdatedAt;if(copy.androidTask)delete copy.androidTask.syncUpdatedAt;return copy;});
}
function sameAcknowledgedRemoval(state,payload,t){
 const collection=t.side?'side':'tasks',id=originalId(t),before=new Map((state.base[collection]||[]).map(r=>[r.id,r])),after=new Map((payload[collection]||[]).map(r=>[r.id,r]));
 if(after.get(id)?.androidTask?.householdDeleted!==t.householdDeleted)return false;
 if(before.get(id)?.androidTask?.householdDeleted!==t.householdDeleted)return true;
 return equal(removalFamily(before,id),removalFamily(after,id));
}
// A deletion is a change to an entire family, not an independent archive
// flag on each row. Resolve only comparable, timestamped ordinary conflicts.
function taskRemovalDecisions(base,local,remote){
 const decisions={tasks:new Map(),side:new Map()};
 for(const collection of ['tasks','side']){
  const [b,l,r]=[base,local,remote].map(doc=>new Map((doc[collection]||[]).map(row=>[row.id,row])));
  const marker=row=>row?.androidTask?.householdDeleted||'';
  const fail=()=>{throw Error('Shared deletion overlaps a task edit. Original records are preserved.');};
  const family=(map,id)=>removalFamily(map,id).filter(Boolean).map(row=>map.get(row.id));
  const stamp=row=>editedAt(row);
  // The deletion itself changes only visibility, Doing Now, and reminders.
  function deletionTime(old,rows,id){
   const root=rows.find(t=>t.id===id),prior=old.find(t=>t.id===id),time=stamp(root);
   if(!root||!prior||prior.archived||!marker(root)||!time||time<=Math.max(...old.map(stamp)))return 0;
   if(!rows.every(t=>t.archived))return 0;
   for(const row of rows){
    const previous=old.find(t=>t.id===row.id);if(!previous)return 0;
    const x=consolidationContent(row),y=consolidationContent(previous);
    delete x.archived;delete y.archived;
    if(row.id===id){
     x.doingNow=y.doingNow;
     for(const k of ['householdDeleted','needsDone','openingReminder']){if(Object.hasOwn(y.androidTask||{},k))x.androidTask[k]=y.androidTask[k];else delete x.androidTask[k];}
    }
    if(!equal(x,y))return 0;
   }
   return time;
  }
  function ordinaryTime(old,rows){
   let latest=0;
   for(const row of rows){
    const previous=old.find(t=>t.id===row.id);
    if(!previous||row.archived||!ordinaryConcurrentEdit(previous,row))return 0;
    if(!equal(consolidationContent(previous),consolidationContent(row)))latest=Math.max(latest,stamp(row));
   }
   return latest;
  }
  for(const id of new Set([...b.keys(),...l.keys(),...r.keys()])){
   const before=marker(b.get(id)),mine=marker(l.get(id)),theirs=marker(r.get(id));
   if(before===mine&&before===theirs)continue;
   const old=removalFamily(b,id),a=removalFamily(l,id),z=removalFamily(r,id);
   if(equal(a,z)||equal(a,old)||equal(z,old))continue;
   // Never infer Undo, a change to an already archived family, or a
   // category/parent membership move from conflicting records.
   if(before||!b.get(id)||b.get(id).parentId||(!mine&&!theirs))fail();
   const prior=family(b,id),ours=family(l,id),theirsRows=family(r,id);
   const ids=rows=>rows.map(t=>t.id).sort();
   if(!equal(ids(prior),ids(ours))||!equal(ids(prior),ids(theirsRows)))fail();
   const at=mine?deletionTime(prior,ours,id):ordinaryTime(prior,ours);
   const zt=theirs?deletionTime(prior,theirsRows,id):ordinaryTime(prior,theirsRows);
   if(!at||!zt)fail();
   // If a newer edit beats an unacknowledged deletion, keep the original
   // identity active. On equal timestamps, the existing household wins.
   for(const row of at>zt?ours:theirsRows)decisions[collection].set(row.id,C(row));
  }
 }
 return decisions;
}
// Ordering and save stamps alone are not edits to a consolidation.
const consolidationLink=r=>[r?.androidTask?.mergedInto||'',r?.androidTask?.mergedTaskIds||[]];
const cosmeticTaskFields=new Set(['text','notes','tools','estimatedMinutes','priority','messImpact','effort']);
const cosmeticMetaFields=new Set(['priority','tags','showInSuggestions','rankPriorityWeight','rankRecencyWeight','rankMessWeight','syncUpdatedAt']);
function consolidationContent(row){
 if(!row)return row;
 const v=C(row);for(const k of ['order','doingNowOrder','scheduled','syncUpdatedAt'])delete v[k];
 if(v.androidTask)delete v.androidTask.syncUpdatedAt;return v;
}
function ordinaryConcurrentEdit(before,after){
 if(!before||!after)return false;
 const b=consolidationContent(before),a=consolidationContent(after);
 if(equal(b,a))return true;
 // Require a real edit stamp for legacy clients with no reliable chronology.
 if(!editedAt(after)||editedAt(after)<=editedAt(before))return false;
 for(const key of cosmeticTaskFields){delete b[key];delete a[key];}
 for(const row of [b,a])if(row.androidTask)for(const key of cosmeticMetaFields)delete row.androidTask[key];
 return equal(b,a);
}
// Resolve two complete, competing consolidations as one operation.
// An isolated overlap selects the newest explicit group, never their union.
// Unrelated edits, connected groups and existing lineage remain protected.
function competingConsolidations(base,local,remote){
 const decisions={tasks:new Map(),side:new Map()};
 for(const collection of ['tasks','side']){
  const [b,l,r]=[base,local,remote].map(doc=>new Map((doc[collection]||[]).map(t=>[t.id,t])));
  const lineage=t=>t?.androidTask?.mergedTaskIds||[];
  const clean=t=>{const x=consolidationContent(t);delete x.archived;delete x.doingNow;delete x.notes;delete x.tools;delete x.sourceTemplateId;for(const k of ['mergedTaskIds','mergedInto','needsDone'])delete x.androidTask[k];return x;};
  function group(rows,keep){
   const sources=lineage(keep),ids=[keep.id,...sources].sort();
   if(!sources.length||new Set(ids).size!==ids.length)return null;
   const before=ids.map(id=>b.get(id)),after=ids.map(id=>rows.get(id));
   if(before.some(t=>!t||t.archived||t.parentId||!t.androidTask||t.androidTask.mergedInto||lineage(t).length||t.androidTask.householdDeleted||t.androidTask.occasionKind||t.androidTask.section||t.androidTask.openingReminder||t[PHOTO])||after.some(t=>!t||!t.androidTask||t.parentId||t.androidTask.householdDeleted))return null;
   if([b,rows].some(map=>[...map.values()].some(t=>ids.includes(t.parentId))))return null;
   if(before.some(t=>t.roomId!==before[0].roomId||t.androidTask.taskType!==before[0].androidTask.taskType||t.type!==before[0].type))return null;
   if(after.some(t=>t.id===keep.id?!!t.archived||!!t.androidTask.mergedInto:!t.archived||t.androidTask.mergedInto!==keep.id||lineage(t).length))return null;
   const stamp=editedAt(keep);
   if(!stamp||before.some(t=>editedAt(t)>=stamp)||after.some(t=>editedAt(t)!==stamp))return null;
   if(after.some((t,i)=>!equal(clean(t),clean(before[i]))))return null;
   // All original notes and tools must remain in the chosen survivor;
   // losing rows are retained verbatim apart from archive/doing metadata.
   const ordered=[b.get(keep.id),...sources.map(id=>b.get(id))],distinct=x=>[...new Set(x.filter(Boolean))];
   const expectedNotes=distinct(ordered.map(t=>t.notes)).join('\n');
   const expectedTools=distinct(ordered.flatMap(t=>t.tools||[]));
   const expectedTemplate=ordered[0].sourceTemplateId||distinct(ordered.slice(1).map(t=>t.sourceTemplateId))[0]||null;
   if(new Set(ordered.map(t=>t.sourceTemplateId).filter(Boolean)).size>1||
     keep.notes!==expectedNotes||!equal(keep.tools,expectedTools)||keep.sourceTemplateId!==expectedTemplate||
     !!keep.doingNow!==ordered.some(t=>t.doingNow)||!!keep.androidTask.needsDone!==ordered.some(t=>t.androidTask.needsDone))return null;
   if(after.some((t,i)=>t.id!==keep.id&&(t.notes!==before[i].notes||!equal(t.tools,before[i].tools)||t.sourceTemplateId!==before[i].sourceTemplateId||t.doingNow||t.androidTask.needsDone)))return null;
   return {ids,stamp,after};
  }
  const groups=rows=>[...rows.values()].filter(t=>lineage(t).length).map(t=>{const g=group(rows,t);return g?{...g,keep:t.id}:null;}).filter(Boolean);
  const localGroups=groups(l),remoteGroups=groups(r);
  const intersects=(a,z)=>a.ids.some(id=>z.ids.includes(id));
  const candidates=[...localGroups.map(g=>({...g,branch:'local'})),...remoteGroups.map(g=>({...g,branch:'shared'}))];
  const visited=new Set();
  for(const first of candidates){
   if(visited.has(first))continue;
   const component=[first];visited.add(first);
   for(let i=0;i<component.length;i++)for(const g of candidates)if(!visited.has(g)&&intersects(g,component[i])){component.push(g);visited.add(g);}
   if(new Set(component.map(g=>g.branch)).size!==2)continue;
   const set=new Set(component.flatMap(g=>g.ids));
   const complete=(rows,branch)=>{
    const expected=new Map(component.filter(g=>g.branch===branch).flatMap(g=>g.after.map(t=>[t.id,t])));
    return [...set].every(id=>equal(consolidationContent(rows.get(id)),consolidationContent(expected.get(id)||b.get(id))));
   };
   if(!complete(l,'local')||!complete(r,'shared'))continue;
   if([l,r].some(rows=>[...rows.values()].some(x=>!set.has(x.id)&&(set.has(x.androidTask?.mergedInto)||lineage(x).some(id=>set.has(id))))))continue;
   const picked=[],used=new Set();
   for(const g of component.slice().sort((a,z)=>z.stamp-a.stamp||Number(z.branch==='shared')-Number(a.branch==='shared')||a.keep.localeCompare(z.keep))){
    if(g.ids.some(id=>used.has(id)))continue;
    picked.push(g);for(const id of g.ids)used.add(id);
   }
   const chosen=new Map(picked.flatMap(g=>g.after.map(row=>[row.id,row])));
   for(const id of set)decisions[collection].set(id,C(chosen.get(id)||b.get(id)));
  }
 }
 return decisions;
}
function assertTaskConsolidation(base,local,remote,decisions){

 for(const collection of ['tasks','side']){
  const [prior,mine,theirs]=[base,local,remote].map(doc=>new Map((doc[collection]||[]).map(r=>[r.id,r])));
  const changed=(rows,id)=>!equal(consolidationLink(rows.get(id)),consolidationLink(prior.get(id)));
  const affected=new Set();
  for(const rows of [mine,theirs])for(const [id,row] of rows)if(changed(rows,id)){
   affected.add(id);for(const source of row.androidTask?.mergedTaskIds||[])affected.add(source);
   if(row.androidTask?.mergedInto)affected.add(row.androidTask.mergedInto);
  }
  for(const id of affected){
   if(decisions[collection].has(id))continue;
   const b=prior.get(id),l=mine.get(id),r=theirs.get(id);
   const lc=changed(mine,id),rc=changed(theirs,id);
   if(lc&&rc&&!equal(consolidationLink(l),consolidationLink(r)))throw Error('Different task merge destinations need review. Original records are preserved.');
   // A merge and a routine note/title/estimate edit are independent changes.
   // Preserve the merge's archive links, and resolve same-field edits normally.
   if(!equal(consolidationContent(l),consolidationContent(r))&&!equal(consolidationContent(l),consolidationContent(b))&&!equal(consolidationContent(r),consolidationContent(b))&&
    !(lc&&!rc&&ordinaryConcurrentEdit(b,r)||rc&&!lc&&ordinaryConcurrentEdit(b,l)))throw Error('Task cleanup overlaps changes on another device. Both copies are preserved.');
   // Completion, child membership and other structural edits still need care.
   for(const row of [...mine.values(),...theirs.values()])if(row.parentId===id&&(lc||rc)){
    const old=prior.get(row.id),a=mine.get(row.id),z=theirs.get(row.id);
    if(!equal(consolidationContent(a),consolidationContent(z))&&!equal(consolidationContent(a),consolidationContent(old))&&!equal(consolidationContent(z),consolidationContent(old)))throw Error('Subtasks changed during cleanup. Both copies are preserved.');
    if(lc&&!ordinaryConcurrentEdit(old,z)&&!equal(consolidationContent(old),consolidationContent(z))||rc&&!ordinaryConcurrentEdit(old,a)&&!equal(consolidationContent(old),consolidationContent(a)))throw Error('Subtasks changed during cleanup. Both copies are preserved.');
   }
  }
 }
}
// A structural operation may touch several roots and their descendants.
// Compare coherent connected families only when the narrower, lossless
// three-way rules cannot combine the operations.
function structuralTaskDecisions(base,local,remote){
 const decisions=competingConsolidations(base,local,remote);
 for(const key of ['tasks','side']){
  const docs=[base,local,remote],maps=docs.map(d=>new Map((d[key]||[]).map(t=>[t.id,t]))),[b,l,r]=maps;
  const adj=new Map();
  const node=id=>{if(!adj.has(id))adj.set(id,new Set());return adj.get(id);};
  for(const rows of maps)for(const t of rows.values()){
   node(t.id);
   for(const id of [t.parentId,t.androidTask?.mergedInto,...(t.androidTask?.mergedTaskIds||[])].filter(Boolean)){node(t.id).add(id);node(id).add(t.id);}
  }
  const structural=t=>[consolidationLink(t),t?.androidTask?.householdDeleted||''];
  const changed=t=>consolidationContent(t);
  const protectedRoot=t=>t?.androidTask?.section==='Seasonal'||t?.androidTask?.occasionKind||t?.androidTask?.generatedFrom||t?.androidTask?.generatedFromWinId||t?.scheduleMaker||t?.androidTask?.littleOften||t?.androidTask?.clearWayQuestId||t?.id?.startsWith('tidy-care:');
  function rootOf(rows,t){
   const seen=new Set();
   while(t?.parentId){if(seen.has(t.id))return null;seen.add(t.id);t=rows.get(t.parentId);}
   return t||null;
  }
  function survivorOf(rows,t){
   const seen=new Set();
   while(t?.androidTask?.mergedInto){
    if(seen.has(t.id)||!t.archived||t.parentId||t.androidTask.householdDeleted)return null;
    seen.add(t.id);t=rows.get(t.androidTask.mergedInto);
   }
   return t&&!t.parentId&&!t.archived?t:null;
  }
  function valid(rows,ids){
   for(const id of ids){
    const t=rows.get(id);if(!t)continue;
    const root=rootOf(rows,t);if(!root||protectedRoot(root))return false;
    if(b.get(id)?.done&&!t.done&&(t.completionUndo?.winId||t.completedAt))return false;
    if(!t.archived&&(root.archived||t.parentId&&rows.get(t.parentId)?.archived))return false;
    if(t.parentId&&(t.androidTask?.mergedInto||t.androidTask?.mergedTaskIds?.length||t.androidTask?.householdDeleted))return false;
    if(t.androidTask?.householdDeleted&&(!t.archived||t.androidTask.mergedInto))return false;
    if(!t.parentId&&t.androidTask?.mergedInto){
     const keep=survivorOf(rows,t);
     if(!keep||keep.roomId!==t.roomId||keep.androidTask?.taskType!==t.androidTask?.taskType||keep.type!==t.type||!keep.androidTask?.mergedTaskIds?.includes(id))return false;
    }
    const aliases=t.androidTask?.mergedTaskIds||[];
    if(!Array.isArray(aliases)||new Set(aliases).size!==aliases.length||aliases.includes(id))return false;
    if(aliases.length){
     const keep=survivorOf(rows,t);if(!keep)return false;
     for(const alias of aliases){const row=rows.get(alias);if(!row?.archived||row.parentId||survivorOf(rows,row)?.id!==keep.id)return false;}
    }
   }
   return true;
  }
  function stamp(rows,ids){
   let latest=0;
   for(const id of ids){
    const old=b.get(id),t=rows.get(id);
    if(equal(changed(old),changed(t)))continue;
    // Existing roots are never hard-deleted by this resolver. Child
    // visibility and room/assignment are inherited from the stamped root.
    if(!t&&!old?.parentId||t&&!old&&!t.parentId)return 0;
    const oldRoot=old&&rootOf(b,old),root=t?rootOf(rows,t):rows.get(oldRoot?.id);
    let at=editedAt(t);
    if((t||old)?.parentId&&at<=editedAt(old)){
     if(!old||!root||editedAt(root)<=editedAt(oldRoot))return 0;
     const inherited=x=>{if(!x)return x;const v=changed(x);for(const k of ['archived','roomId','area','assignedTo','assignedToName'])delete v[k];return v;};
     if(t&&old&&!equal(inherited(t),inherited(old)))return 0;
     at=editedAt(root);
    }
    if(!at||at<=editedAt(old))return 0;
    latest=Math.max(latest,at);
   }
   return latest;
  }
  const seen=new Set();
  for(const id of adj.keys()){
   if(seen.has(id))continue;
   const ids=[id];seen.add(id);
   for(let i=0;i<ids.length;i++)for(const x of adj.get(ids[i])||[])if(!seen.has(x)){seen.add(x);ids.push(x);}
   if(!ids.some(x=>!equal(structural(b.get(x)),structural(l.get(x)))||!equal(structural(b.get(x)),structural(r.get(x)))))continue;
   const scoped=docs.map(d=>({...d,tasks:key==='tasks'?(d.tasks||[]).filter(t=>ids.includes(t.id)):[],side:key==='side'?(d.side||[]).filter(t=>ids.includes(t.id)):[]}));
   try{
    const removal=taskRemovalDecisions(...scoped);
    assertTaskConsolidation(...scoped,decisions);
    for(const [id,row] of removal[key])decisions[key].set(id,row);
    continue;
   }catch(error){
    // No fallback for malformed lineage, unknown chronology, category
    // moves, or an already acknowledged deletion whose exact Undo changed.
    const other=key==='tasks'?'side':'tasks';
    if(ids.some(x=>docs.some(d=>(d[other]||[]).some(t=>t.id===x)))||
       ids.some(x=>b.get(x)?.androidTask?.householdDeleted&&(!equal(structural(b.get(x)),structural(l.get(x)))||!equal(structural(b.get(x)),structural(r.get(x)))))||
       !maps.every(rows=>valid(rows,ids)))throw error;
    const at=stamp(l,ids),zt=stamp(r,ids);
    if(!at||!zt)throw error;
    // Don't bypass the existing recurring-completion identity rules.
    if(ids.some(x=>{const old=b.get(x),a=l.get(x),z=r.get(x);return old&&!old.done&&a?.done&&z?.done&&!equal(a.completionUndo,z.completionUndo);}))throw error;
    const winner=at>zt?l:r,loser=winner===l?r:l;
    const chosen=new Map();
    for(const x of ids){
     let row=winner.get(x);
     const old=b.get(x),otherRow=loser.get(x);
     if(!row){
      if(!otherRow?.parentId)throw error;
      row={...C(otherRow),archived:true};
     }else if(equal(changed(old),changed(row))&&ordinaryConcurrentEdit(old,otherRow))row=otherRow;
     chosen.set(x,C(row));
    }
    if(!valid(chosen,ids))throw error;
    for(const [x,row] of chosen)decisions[key].set(x,row);
   }
  }
 }
 return decisions;
}
// androidTask contains both archive links and ordinary editable properties.
// Merge individual keys rather than allowing a newer priority or note edit
// to overwrite the whole metadata object and resurrect an archived identity.
function mergeTaskMeta(before,mine,theirs,preferLocal){
 const out=C(theirs||{});
 for(const key of new Set([...Object.keys(before||{}),...Object.keys(mine||{})])){
  if(equal(before?.[key],mine?.[key]))continue;
  if(!equal(theirs?.[key],before?.[key])&&!equal(theirs?.[key],mine?.[key])&&!preferLocal)continue;
  if(Object.hasOwn(mine||{},key))out[key]=C(mine[key]);else delete out[key];
 }
 return out;
}
function merge(base,local,remote,choices={},initial=false,pendingUndos=[]){validateRaw(remote);assertTaskPhotoMerge(base,local,remote);const consolidationDecisions=structuralTaskDecisions(base,local,remote);const skippedHistoricalUndoIds=skippedHistoricalUndos(base,local,remote),skippedHistoricalUndoSet=new Set(skippedHistoricalUndoIds);assertSeasonalMerge(base,local,remote);remote=applyPendingUndos(base,remote,pendingUndos);const seasonalBefore=seasonalScope(base,[local,remote]),seasonalChoice=seasonalDecision(base,local,remote);const customRows=mergeCustomLaundryRows(base,local,remote);if(customRows.conflicts.length)return {payload:C(remote),conflicts:customRows.conflicts};const branches=completionBranches(base,local,remote,choices);if(branches.conflicts.length)return {payload:C(remote),conflicts:branches.conflicts};local=branches.mine;remote=branches.theirs;base={...base,settings:(base.settings||[]).filter(row=>!isCustomLaundryRow(row))};local={...local,settings:(local.settings||[]).filter(row=>!isCustomLaundryRow(row))};remote={...remote,settings:(remote.settings||[]).filter(row=>!isCustomLaundryRow(row))};const out=C(remote),conflicts=[];for(const key of collections){const b=new Map((base[key]||[]).map(x=>[x.id,x])),l=new Map((local[key]||[]).map(x=>[x.id,x])),r=new Map((remote[key]||[]).map(x=>[x.id,x])),result=new Map((remote[key]||[]).map(x=>[x.id,C(x)]));for(const id of new Set([...b.keys(),...l.keys(),...r.keys()])){const before=b.get(id),mine=l.get(id),theirs=r.get(id);function choose(field,a,z){const path=key+'/'+id+'/'+field; // Legacy manual choices are ignored; the most recent edit is authoritative.
 if(field==='record'){// A deleted record has no own timestamp: keep a newer saved remote edit; otherwise honour the explicit deletion.
 return !mine?'shared':(editedAt(mine)>editedAt(theirs)?'local':'shared');}
 return editedAt(mine)>editedAt(theirs)?'local':'shared';}
 if(before&&!mine){if(key==='wins'&&skippedHistoricalUndoSet.has(id))continue;if(!theirs||equal(before,theirs))result.delete(id);else if(choose('record',undefined,theirs)==='local')result.delete(id);continue;}if(!mine)continue;if(before&&!theirs){if(equal(before,mine)&&(key==='wins'&&seasonalBefore.wins.some(w=>w.id===id)||key==='settings'&&seasonalBefore.gifts.some(g=>g.id===id)))continue;if(choose('record',mine,undefined)==='local')result.set(id,C(mine));continue;}if(!before&&!theirs){result.set(id,C(mine));continue;}if(key==='settings'&&id===SAVED_DEFINITIONS&&before&&mine&&theirs){const combined=mergeSavedSettings(before,mine,theirs);if(combined){result.set(id,combined);continue;}}const target=result.get(id)||{id},ignoreStaleUndo=(key==='tasks'||key==='side')&&staleUndo(before,mine,theirs);for(const field of new Set([...Object.keys(before||{}),...Object.keys(mine)])){if(ignoreStaleUndo&&completionFields.has(field))continue;if(equal(mine[field],before?.[field]))continue;if(field==='androidTask'&&['tasks','side'].includes(key)&&before&&mine[field]&&theirs?.[field]&&(ordinaryConcurrentEdit(before,mine)||ordinaryConcurrentEdit(before,theirs))){target[field]=mergeTaskMeta(before[field],mine[field],theirs[field],editedAt(mine)>editedAt(theirs));continue;}const conflict=!equal(mine[field],theirs?.[field])&&(!equal(theirs?.[field],before?.[field])||initial&&before);if(field==='done'&&before&&!before.done){target.done=!!(mine.done||theirs?.done);continue;}if(!conflict||choose(field,mine[field],theirs?.[field])==='local'){if(field in mine)target[field]=C(mine[field]);else delete target[field];}}if(before&&!before.done&&(mine.done||theirs?.done)){const completed=mine.done?mine:theirs;for(const field of ['completedAt','completionUndo','lastDone','nextDue','elapsedMs','htmlCompletionIds','htmlUndoChildren'])if(completed&&field in completed)target[field]=C(completed[field]);target.done=true;}result.set(id,target);}out[key]=[...result.values()];}
 // Apply the chosen family atomically. Wins and timing records continue
 // through the independent event merge above, with their original identities.
 for(const key of ['tasks','side']){
  const rows=new Map((out[key]||[]).map(row=>[row.id,row]));
  for(const [id,row] of consolidationDecisions[key]){
   const resolved=C(row),events=rows.get(id);
   if(events)for(const field of completionFields){if(Object.hasOwn(events,field))resolved[field]=C(events[field]);else delete resolved[field];}
   rows.set(id,resolved);
  }
  out[key]=[...rows.values()];
 }
 out.settings=[...(out.settings||[]),...customRows.rows];
 if(seasonalChoice){
  // Pick one coherent occasion definition, not a mix of two independent
  // Christmas creations. Remove only newly generated losing task identities;
  // historic tasks and awards stay in the household record.
  out.settings=(out.settings||[]).filter(r=>r.id!==SEASONAL_ROW);
  const winningRow=seasonalChoice.winner==='local'?seasonalRow(local):seasonalRow(remote);
  if(winningRow)out.settings.push(C(winningRow));
  if(seasonalChoice.discardedTaskIds.size){
   const usedByWins=new Set((out.wins||[]).flatMap(w=>[w.taskId,w.rootTaskId]));
   const dropped=seasonalChoice.discardedTaskIds;
   const targetIds=new Set(dropped);
   for(let i=0;i<(out.tasks||[]).length;i++)for(const row of out.tasks||[])if(targetIds.has(row.parentId))targetIds.add(row.id);
   out.tasks=(out.tasks||[]).filter(row=>{
    if(!targetIds.has(row.id))return true;
    if(usedByWins.has(row.id)){row.archived=true;return true;}
    return false;
   });
  }
 }
 return {payload:out,conflicts,skippedHistoricalUndoIds};}
function accept(current,payload,state){const incoming=importRaw(payload),next=C(current),hidden=new Set(state.hidden||[]),beforeIds=new Set(state.native.tasks.flatMap(t=>[t.id,...t.children.map(c=>c.id)])),currentIds=new Set(current.tasks.flatMap(t=>[t.id,...t.children.map(c=>c.id)]));for(const id of beforeIds)if(!currentIds.has(id))hidden.add(id);for(const id of currentIds)hidden.delete(id);next.tasks=incoming.tasks.filter(t=>!hidden.has(t.id)).map(t=>{t.children=t.children.filter(c=>!hidden.has(c.id));const old=current.tasks.find(x=>x.id===t.id);if(old){for(const k of ['area','startedAt'])if(k in old)t[k]=C(old[k]);
 if(t.imageShared!==true){t.image=old.image||'';if(old.imageShared===true)t.imageShared=true;}
 else if(old.image&&old.image!==t.image){
  const prior=(state.base?.[t.side?'side':'tasks']||[]).find(r=>r.id===originalId(t));
  if(!validTaskImage(old.image)||old.imageShared!==true&&prior?.[PHOTO]!==old.image)throw Error('A local attachment differs from the shared photo. Save a backup and review the attachment before syncing.');
 }
keepDiscardedTimerLocal(old,t);if(t.done&&old.done&&old._cycle?.next===t._cycle?.next&&old._cycle)t._cycle=C(old._cycle);if(t.done&&old.done&&equal(old._completionIds,t._completionIds))t.undoChildren=C(old.undoChildren||t.undoChildren);t.children.forEach(c=>{const prev=old.children.find(x=>x.id===c.id);if(prev){c.startedAt=prev.startedAt;keepDiscardedTimerLocal(prev,c);if(t.section!=='Seasonal'&&c.done&&prev.done&&(!c._winId||c._winId===prev._winId))c._winId=prev._winId||c._winId;}});}return t;});
 // Archived tasks are intentionally omitted by the normal active-row importer.
 // If this device still has the exact archived family, retain it locally.
 for(const old of current.tasks){if(next.tasks.some(t=>t.id===old.id)||hidden.has(old.id))continue;const rows=payload[old.side?'side':'tasks']||[],stored=rows.find(r=>r.id===originalId(old)&&r.archived);if(!stored)continue;if(stored.androidTask?.mergedInto)next.tasks.push({...C(old),archived:true,mergedInto:stored.androidTask.mergedInto,mergedTaskIds:C(stored.androidTask.mergedTaskIds||[]),doing:false,needsDone:false});else if(old.archived&&(!old.householdDeleted||sameAcknowledgedRemoval(state,payload,old)))next.tasks.push(C(old));}
 next.rooms=incoming.rooms.map(r=>{const old=current.rooms.find(x=>x.id===r.id);return old?{...old,name:r.name,archived:r.archived,_sharedId:r._sharedId}:r});next.doingOrder=incoming.doingOrder.filter(id=>next.tasks.some(t=>t.id===id));next.features.wins=incoming.features.wins;next.features.questTimings=incoming.features.questTimings;next.features.taskDataArchives=incoming.features.taskDataArchives;next.features.dailyLogRecords=incoming.features.dailyLogRecords;next.features.dailyLogRewashes=incoming.features.dailyLogRewashes;next.features.activityDiary=incoming.features.activityDiary;
 if((payload.settings||[]).some(r=>r.id==='tidy-html-quest-definitions-v1')){
  for(const key of ['templates','hiddenTemplates','tools','routines','occasionalDefaultsInitialised','occasionalScheduleDefaultsVersion'])next.features[key]=C(incoming.features[key]);
 }
 const sharedSeasonal=seasonalRow(payload),localSeasonal=seasonalData(current.features);
 if(sharedSeasonal){
  if(current.features.seasonalSharedHouse!==state.house&&(localSeasonal.occasionTemplates.length||localSeasonal.occasionOccurrences.length)&&(!equal(localSeasonal,sharedSeasonal.data)||Object.keys(SEASONAL_CONTENT).some(k=>!equal(current.features[k]||[],incoming.features[k]||[]))))throw Error('Local-only Seasonal plans differ from this household. Both copies are preserved; review them before sharing.');
  next.features.seasonalSharedHouse=state.house;installSeasonal(next.features,sharedSeasonal);if(incoming.features.christmasGiftStages)next.features.christmasGiftStages=C(incoming.features.christmasGiftStages);else delete next.features.christmasGiftStages;for(const key of Object.keys(SEASONAL_CONTENT)){if(incoming.features[key])next.features[key]=C(incoming.features[key]);else delete next.features[key];}
 }else if(current.features.seasonalSharedHouse===state.house&&(localSeasonal.occasionTemplates.length||localSeasonal.occasionOccurrences.length))throw Error('Shared Seasonal plans are missing from the response. Saved work is preserved.');
 next.features.customLaundryLoads=(incoming.features.customLaundryLoads||[]).map(load=>{const old=current.features.customLaundryLoads.find(x=>x.id===load.id),sameLoad=old&&old.step===load.step,sameWash=old&&load.embeddedStandard===true&&old.embeddedStandard===true&&old.startedAt>0&&old.startedAt===load.startedAt,sameUndo=sameLoad&&old.undo?.winId===load.undo?.winId;return {...load,lastReminderAt:sameLoad||sameWash?Number(old.lastReminderAt)||0:0,...(load.undo?{undo:{...load.undo,lastReminderAt:sameUndo?Number(old.undo.lastReminderAt)||0:0}}:{})};});next.features.laundry=incoming.features.laundry.map(l=>{const old=current.features.laundry.find(x=>x.slot===l.slot);return old?{...l,...(old.step===l.step&&old.route===l.route&&old.revision===l.revision?{_undo:old._undo}:{}),...(old.startedAt===l.startedAt?{lastReminderAt:old.lastReminderAt}:{})}:l;});if(['uniformIndex','uniformWeek','uniformStartedAt','uniformSteps'].some(k=>!equal(current.features[k],incoming.features[k])))delete next.features._uniformUndo;for(const k of ['wash','railTransfer','dryerTransfer','railFinish','dryerFinish','uniformSteps','uniformIndex','uniformWeek','uniformPaused','uniformPauseUntil','uniformStartedAt','sideTabs','householdName','locationTabs','locationAreas','locationEntries','locationMoves','locationTrash','gifts','giftPeople','organiser'])next.features[k]=incoming.features[k];next.features.items=current.features.items.filter(i=>!['laundry','homeless'].includes(i.kind)).concat(incoming.features.items);next.features.browserSync={...state,base:C(payload),native:snapshot(next),hidden:[...hidden],initial:false,choices:{},conflicts:[],retired:[],pendingUndos:[]};if(sharedSeasonal)delete next.features.browserSync.seasonalAdoptionPending;return next;}
function transition(before,next){const state=next.features.browserSync;if(!state)return;
 const baselineWins=new Set((state.base?.wins||[]).map(row=>row.id));
 const nextWins=new Set((next.features.wins||[]).map(row=>row.id));
 for(const old of before.tasks){
  const current=next.tasks.find(row=>row.id===old.id);
  if(!current)continue;
  const references=new Set([...(old._completionIds||[]),...(old.children||[]).map(child=>child._winId).filter(Boolean)]);
  if(!references.size)continue;
  const winIds=(before.features.wins||[]).filter(row=>references.has(row.id)&&!nextWins.has(row.id)&&!baselineWins.has(row.id)).map(row=>row.id);if(!winIds.length)continue;
  const taskIds=[old,...(old.children||[])].map(originalId),taskIdSet=new Set(taskIds),projected=project(next,state.base,state.account);
  const rows=[...projected.tasks,...projected.side].filter(row=>taskIdSet.has(row.id));
  const settingIds=(before.features.questTimings||[]).filter(row=>!(next.features.questTimings||[]).some(item=>item.id===row.id)&&(row.completionWinIds||[]).some(id=>winIds.includes(id))).map(row=>'tidy-timing:'+row.id);
  const key=JSON.stringify(winIds.slice().sort());
  if(!(state.pendingUndos||[]).some(undo=>JSON.stringify((undo.winIds||[]).slice().sort())===key))state.pendingUndos=[...(state.pendingUndos||[]),{winIds,taskIds,rows,settingIds}];
 }
 for(const old of before.tasks){
  if((old.occasionKind==='occasional'||old.generatedFromWinId&&before.features.wins.some(w=>w.id===old.generatedFromWinId)&&!nextWins.has(old.generatedFromWinId))&&!next.tasks.some(t=>t.id===old.id)){
   const ids=[old,...(old.children||[])].map(t=>(old.side?'side/':'tasks/')+originalId(t));
   state.retired=[...new Set([...(state.retired||[]),...ids])];
  }
 }
 for(const old of before.tasks){const t=next.tasks.find(t=>t.id===old.id);if(!t)continue;if(old.side!==t.side){const from=old.side?'side':'tasks',ids=[old,...(old.children||[])].map(child=>from+'/'+originalId(child));state.retired=[...new Set([...(state.retired||[]),...ids])];}if(!old.done&&t.done&&M.repeat(old)&&!t._cycle&&(old.scheduleMakerManaged||old.tidyScheduleV3||old.section==='Seasonal'&&old.occasionKind!=='occasional')){const future=M.templateCopy(t,t.room,false);future.id='occ-html-'+M.uid();future.templateId=t.templateId;future.repeatDays=old.repeatDays;future.repeatMonths=old.repeatMonths;future._webRecurrence=C(old._webRecurrence);future.nextDue=t.nextDue||M.next(old,M.date());future.dueDate=future.nextDue;delete future._sharedId;delete future._cycle;delete future._completionUndo;delete future._completionIds;future.children.forEach(c=>delete c._sharedId);t._cycle={next:future.id,original:{repeatDays:old.repeatDays,repeatMonths:old.repeatMonths,repeatWeekdays:old.repeatWeekdays,repeatRestDays:old.repeatRestDays,nextDue:old.nextDue,scheduleSpec:old.scheduleSpec},at:new Date().toISOString(),future:snapshot({rooms:[],tasks:[future],doingOrder:[],features:M.features()}).tasks[0]};t.repeatDays=0;t.repeatMonths=0;t.nextDue=old.nextDue;t._webRecurrence=project(before,state.base,state.account)[old.side?'side':'tasks'].find(r=>r.id===originalId(old))?.recurrence;next.tasks.push(future);}else if(old.done&&!t.done&&old._cycle){const c=old._cycle,future=next.tasks.find(x=>x.id===c.next);if(future&&(future.done||future.doing||M.time(future)>0||future.children.some(x=>x.done||M.time(x)>0)||future.touched||c.future&&['title','notes','tools','estimate','room','priority','assigned','assignedUserId','dueDate','sideKind','nextDue'].some(k=>!equal(future[k],c.future[k]))||c.future&&future.children.some(x=>{const old=c.future.children.find(c=>c.id===x.id);return !old||['title','notes','tools','estimate','parentId','followupTitle'].some(k=>!equal(x[k],old[k]));})||c.future&&future.children.length!==c.future.children.length))throw Error('The next occurrence has progressed. Keep its work and review before undoing this completion.');next.tasks=next.tasks.filter(x=>x.id!==c.next);Object.assign(t,c.original);delete t._cycle;delete t._completionUndo;for(const id of [c.next,...future?.children.map(x=>originalId(x))||[]])state.retired=[...new Set([...(state.retired||[]),(old.side?'side/':'tasks/')+id])];}}
 for(const l of next.features.laundry){const old=before.features.laundry.find(x=>x.slot===l.slot);if(!old||l.revision===old.revision)continue;const record=next.features.wins.find(w=>!before.features.wins.some(p=>p.id===w.id)&&w.taskId.startsWith('laundry-'+l.slot+'-'));if(record)Object.assign(record,{_laundry:true,_load:l.slot,_sequence:l.revision,_route:l.step===0?null:l.route,_nextStep:['wash','transfer','put-away'][l.step]});}}

// Rebase Seasonal content atomically by record during an in-flight save. A
// deletion tombstone must never be combined with fields from a concurrent edit.
function rebaseSeasonalContent(base,current,incoming){
 const old=new Map((base||[]).map(r=>[r.id,r])),ours=new Map((current||[]).map(r=>[r.id,r])),theirs=new Map((incoming||[]).map(r=>[r.id,C(r)]));
 for(const [id,row] of ours){const prior=old.get(id),remote=theirs.get(id);if(equal(prior,row))continue;if(!remote||equal(prior,remote)||editedAt(row)>editedAt(remote))theirs.set(id,C(row));}
 return [...theirs.values()];
}
const COMPLETION_STATE_FIELDS=new Set(['done','completedAt','_completionIds','_completionUndo','_finishState','undoChildren','_canUndoFamily','_winId','nextDue','scheduleActive','warningNextDue','warningLastCompletedAt','warningUndo','_cycle']);
function completionIdentity(record){const ids=Array.isArray(record?._completionIds)?record._completionIds.map(item=>typeof item==='string'?item:item?.id).filter(Boolean).sort():[];if(ids.length)return `family:${ids.join('\u0000')}`;const id=record?._winId||record?._completionUndo?.winId;return id?`win:${id}`:null;}
function isStaleUndoAgainstNewerCompletion(base,current,incoming){const before=completionIdentity(base),after=completionIdentity(incoming);return base?.done===true&&current?.done===false&&incoming?.done===true&&!!after&&after!==before;}
function reconcile(base,current,incoming){
 if(Array.isArray(base?.tasks)&&Array.isArray(current?.tasks)&&Array.isArray(incoming?.tasks)){
  const prior=new Map(base.tasks.map(t=>[t.id,t])),mine=new Map(current.tasks.map(t=>[t.id,t])),theirs=new Map(incoming.tasks.map(t=>[t.id,t]));
  const remoteRows=[...(incoming.features?.browserSync?.base?.tasks||[]),...(incoming.features?.browserSync?.base?.side||[])];
  for(const [id,old] of prior){
   const a=mine.get(id),z=theirs.get(id),remote=remoteRows.find(t=>t.id===originalId(old));
   const lineage=t=>[t?.mergedInto||'',t?.mergedTaskIds||[]];
   if(a&&z&&!equal(lineage(a),lineage(old))&&!equal(lineage(z),lineage(old))&&!equal(lineage(a),lineage(z)))throw Error('Different task merge destinations changed while syncing. Original records are preserved.');

   if(a&&z&&a.image!==z.image&&a.image!==old.image&&z.image!==old.image&&!(a.imageShared===true&&z.imageShared===true&&validTaskImage(a.image)&&validTaskImage(z.image)&&editedAt(a)>editedAt(old)&&editedAt(z)>editedAt(old)))throw Error('Task photo changed while syncing. Both saved copies are preserved.');
   const deletion=old.householdDeleted||a?.householdDeleted||z?.householdDeleted||remote?.androidTask?.householdDeleted;
   if(deletion&&!equal(a,old)&&!equal(z,old)&&!equal(a,z))throw Error('Shared deletion changed while syncing. Both copies are preserved.');
  }
 }

 if(equal(base,current))return C(incoming);
 if(base&&current&&incoming&&typeof base==='object'&&typeof current==='object'&&typeof incoming==='object'&&!Array.isArray(base)&&!Array.isArray(current)&&!Array.isArray(incoming)){
  const out=C(incoming),preserveCompletion=isStaleUndoAgainstNewerCompletion(base,current,incoming);
  for(const key of new Set([...Object.keys(base),...Object.keys(current)])){
   if(equal(base[key],current[key]))continue;
   if(preserveCompletion&&COMPLETION_STATE_FIELDS.has(key))continue;
   const ordinaryNative=['title','notes','tools','estimate','priority','messImpact','effort','tags','showInSuggestions','rankPriorityWeight','rankRecencyWeight','rankMessWeight','syncUpdatedAt','image'];
   if(base.id&&base.id===current.id&&base.id===incoming.id&&typeof base.title==='string'&&typeof base.done==='boolean'&&ordinaryNative.includes(key)&&!equal(base[key],incoming[key])&&editedAt(incoming)>0&&editedAt(incoming)>=editedAt(current))continue;

   if(key==='templates'&&[base[key],current[key],incoming[key]].every(Array.isArray)){out[key]=mergeSavedRows(base[key],current[key],incoming[key]);continue;}
   if(Array.isArray(base.templates)&&Array.isArray(current.templates)&&Array.isArray(incoming.templates)&&['hiddenTemplates','tools'].includes(key)&&[base[key],current[key],incoming[key]].every(a=>Array.isArray(a)&&a.every(x=>typeof x==='string'))){out[key]=mergeSavedSet(base[key],current[key],incoming[key]);continue;}
   if(!(key in current))delete out[key];
   else if(Object.hasOwn(SEASONAL_CONTENT,key)&&Array.isArray(current[key])&&(!incoming[key]||Array.isArray(incoming[key])))out[key]=rebaseSeasonalContent(base[key],current[key],incoming[key]);
   else out[key]=reconcile(base[key],current[key],incoming[key]);
  }
  if(out.features&&Array.isArray(out.tasks)&&Object.keys(SEASONAL_CONTENT).some(k=>out.features[k]!==undefined))M.normalize(out);
  return out;
 }
 if([base,current,incoming].every(a=>Array.isArray(a)&&a.every(x=>x&&typeof x==='object'&&x.id))){
  const b=new Map(base.map(x=>[x.id,x])),c=new Map(current.map(x=>[x.id,x])),r=new Map(incoming.map(x=>[x.id,x]));
  for(const id of b.keys())if(!c.has(id))r.delete(id);
  for(const [id,value]of c)if(!equal(b.get(id),value))r.set(id,reconcile(b.get(id),value,r.get(id)));
  return [...new Set([...c.keys(),...r.keys()])].map(id=>r.get(id)).filter(Boolean);
 }
 return C(current);
}
async function synchronize(snapshot,load,save,check=()=>{}){const state=snapshot.features.browserSync;if(!state)throw Error('Choose a household first.');const outgoingPayload=outgoing(snapshot,state);for(let attempt=0;attempt<3;attempt++){const remote=await load(state.house);if(remote.account!==state.account||remote.house!==state.house)throw Error('Account or household changed. Saved work was preserved.');if((state.restoreEpoch??0)!==(remote.restoreEpoch??0))throw Error('Household restored on another device. Your local work is preserved. Open the latest household explicitly before syncing.');if(state.seasonalAdoptionPending){
 const seasonalSettings=raw=>(raw.settings||[]).filter(r=>r.id===SEASONAL_ROW||r.id.startsWith(CHRISTMAS_STAGE_PREFIX)||Object.values(SEASONAL_CONTENT).some(prefix=>r.id.startsWith(prefix))).sort((a,b)=>a.id.localeCompare(b.id));
 const incoming=seasonalSettings(remote.payload);
 // An identical readback is safe after a lost acknowledgement; any different
 // remote plans remain untouched rather than entering last-writer-wins merge.
 if(incoming.length&&!equal(incoming,seasonalSettings(outgoingPayload)))throw Error('The household now has different Seasonal plans. Both copies are preserved; review before syncing.');
 }
 const combined=merge(state.base,outgoingPayload,remote.payload,state.choices||{},state.initial,state.pendingUndos||[]);if(combined.conflicts.length)return {conflicts:combined.conflicts};const accepted=accept(snapshot,combined.payload,state);await check();if(equal(combined.payload,remote.payload)||await save(remote,combined.payload,state.account))return {accepted,payload:combined.payload,conflicts:[],skippedHistoricalUndoIds:combined.skippedHistoricalUndoIds};}throw Error('Another device is updating this house. Changes remain saved in this browser; syncing did not complete.');}

// The outgoing projection is a delta over a saved raw base. Equality with
// that base alone does not prove the device actually contains the records.
function missingSharedRecords(current,accepted){
 const missing=(before,after)=>{if(!Array.isArray(after))return false;const ids=new Set((Array.isArray(before)?before:[]).map(r=>r?.id).filter(Boolean));return after.some(r=>r?.id&&!ids.has(r.id));};
 const tasks=b=>b.tasks.flatMap(t=>[t,...(t.children||[])]);
 if(missing(tasks(current),tasks(accepted))||missing(current.rooms,accepted.rooms))return true;
 for(const k of ['wins','templates','questTimings','taskDataArchives','dailyLogRecords','dailyLogRewashes','activityDiary','customLaundryLoads','occasionTemplates','occasionOccurrences','gifts','giftPeople','locationEntries','locationMoves']){
  if(missing(current.features[k],accepted.features[k]))return true;
 }
 return false;
}
const api={validTaskImage,assertTaskPhotoMerge,assertSeasonalMerge,reconcile,synchronize,equal,stable,validateRaw,importRaw,snapshot,project,outgoing,merge,accept,transition,collections,missingSharedRecords};root.TidySharedModel=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
