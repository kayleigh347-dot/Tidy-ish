/* Tidy-ish Quest Timer learning core. Pure, deterministic calculations; no global storage writes. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TidyQuestTime=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
 const BUFFER_MS=5*60000, REPEAT_MS=60000, SNOOZE_MS=5*60000, RECENT_LIMIT=8, DECAY=.78;
 // Raw elapsed time is never overwritten. A quantified interruption contributes only worked time.
 function distraction(elapsedMs, rawMinutes){
  const elapsed=Number(elapsedMs);
  if(!Number.isFinite(elapsed)||elapsed<0)throw Error('Invalid recorded time. No changes saved.');
  if(rawMinutes===null||rawMinutes===undefined||String(rawMinutes).trim()==='')return {distractionMinutes:null,workDurationMs:null};
  const raw=String(rawMinutes).trim();
  if(!/^\d+(?:\.\d+)?$/.test(raw))throw Error('Enter a valid number of distraction minutes.');
  const minutes=Number(raw),deducted=Math.round(minutes*60000);
  if(!Number.isFinite(minutes)||!Number.isFinite(deducted)||deducted>elapsed)throw Error('Distraction cannot exceed elapsed time. No changes saved.');
  return {distractionMinutes:minutes,workDurationMs:Math.max(0,elapsed-deducted)};
 }
 function elapsedMinutesToMs(raw){
  const value=String(raw??'').trim();if(!value)return 0;
  if(!/^\d+(?:\.\d+)?$/.test(value))throw Error('Enter elapsed time in minutes as a non-negative number.');
  const minutes=Number(value),milliseconds=Math.round(minutes*60000);
  if(!Number.isFinite(minutes)||!Number.isSafeInteger(milliseconds))throw Error('Enter elapsed time in minutes as a non-negative number.');
  return milliseconds;
 }
 function learningDuration(r){
  if(!r||r.excludedFromLearning)return null;
  const elapsed=Number(r.durationMs);
  if(!Number.isFinite(elapsed)||elapsed<=0)return null;
  if(r.kind==='valid')return elapsed;
  if(r.kind!=='distracted'||typeof r.distractionMinutes!=='number'||!Number.isFinite(r.distractionMinutes)||r.distractionMinutes<0)return null;
  const deducted=Math.round(r.distractionMinutes*60000);
  if(!Number.isFinite(deducted)||deducted>elapsed)return null;
  const worked=elapsed-deducted;
  return worked>0?worked:null;
 }
 function valid(r){return learningDuration(r)!==null&&Number.isFinite(Date.parse(r.at||''));}
 function weightedAverageMs(records){
  const rows=(Array.isArray(records)?records:[]).filter(valid).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||String(a.id||'').localeCompare(String(b.id||''))).slice(0,RECENT_LIMIT);
  if(!rows.length)return null;
  let weighted=0,weights=0;rows.forEach((r,i)=>{const w=DECAY**i;weighted+=learningDuration(r)*w;weights+=w;});
  return Math.round(weighted/weights);
 }
 function asEstimate(ms){return ms===null?null:Math.max(1,Math.round(ms/60000*10)/10);}
 function average(records,id,owner){
  return asEstimate(weightedAverageMs((Array.isArray(records)?records:[]).filter(r=>r.taskId===id&&r.owner===owner)));
 }
 // Reuse only explicit saved-definition identity. A similarly named task,
 // a child of a reusable task, or an overlapping source is not equivalent.
 function learningTemplateId(board,item){
  const root=(board?.tasks||[]).find(t=>t.id===item?.id);
  if(!root||root.generatedFrom||root.occasionKind||root.scheduleMakerManaged||root.tidyScheduleV3||root.littleOften||['care','laundry','little-often','pet','plant'].includes(root.taskType))return '';
  const definitions=(board?.features?.templates||[]).filter(t=>t.id&&(t.id===root.templateId||t.sourceTaskId&&(t.sourceTaskId===root.id||t.sourceTaskId===root._sharedId)));
  if(definitions.length!==1||root.templateId&&root.templateId!==definitions[0].id||!!root.side!==!!definitions[0].side)return '';
  return definitions[0].id;
 }
 function oneOffSampleEligible(board,r){
  const root=(board?.tasks||[]).find(t=>t.id===r.taskId||(t.children||[]).some(c=>c.id===r.taskId));
  const item=root&&(root.id===r.taskId?root:root.children.find(c=>c.id===r.taskId));
  if(!root||!item||!(root.oneOff||item.oneOff))return true;
  // A child flagged one-off is not a reusable root, even in a saved family.
  if(root.id!==item.id)return false;
  const template=learningTemplateId(board,root),definition=(board.features?.templates||[]).find(t=>t.id===template);
  if(!definition||definition.libraryCreationUnknown)return false;
  const saved=Date.parse(definition.createdAt||''),at=Date.parse(r.at||'');
  return Number.isFinite(saved)&&Number.isFinite(at)&&saved<=at+14*86400000;
 }
 function manualSamples(board,owner){
  const f=board?.features||{},linked=new Set((f.questTimings||[]).flatMap(r=>r.completionWinIds||[]));
  return (f.wins||[]).flatMap(w=>{
   const m=w.dailyManualTime;
   if(!m||m.owner!==owner||!Number.isSafeInteger(m.durationMs)||m.durationMs<=0||m.durationMs>86400000||!w.id||!w.taskId||linked.has(w.id)||w.measured===true||Number(w.points)===0)return [];
   const root=(board.tasks||[]).find(t=>t.id===w.taskId),template=root?learningTemplateId(board,root):'';
   // The saved definition must be attributable to the original occurrence.
   // Never invent a date or a reusable match for an unsaved one-off.
   const d=(f.templates||[]).find(t=>t.id===template),at=Date.parse(w.at||''),saved=Date.parse(d?.createdAt||'');
   if(!root||!d||d.libraryCreationUnknown||!Number.isFinite(at)||!Number.isFinite(saved)||saved>at+14*86400000)return [];
   return [{id:'manual-work:'+w.id,taskId:w.taskId,taskTitle:w.title,owner,kind:'valid',durationMs:m.durationMs,at:w.at,room:w.room,manualAssigned:true,measured:false,learningTemplateId:template}];
  });
 }
 function learningSamples(board,item){
  const owner=ownerOf(board),records=[...(board?.features?.questTimings||[]),...manualSamples(board,owner)].filter(r=>oneOffSampleEligible(board,r)),id=item?.id,template=learningTemplateId(board,item);
  if(!id)return [];
  const exactIds=new Set([id,...(item.mergedTaskIds||[])]);
  if(!template)return records.filter(r=>exactIds.has(r.taskId)&&r.owner===owner);
  const definition=board.features.templates.find(t=>t.id===template);
  const roots=new Set((board.tasks||[]).filter(t=>t.templateId===template||definition.sourceTaskId&&(definition.sourceTaskId===t.id||definition.sourceTaskId===t._sharedId)).filter(t=>learningTemplateId(board,t)===template).map(t=>t.id));
  const childIds=new Set((board.tasks||[]).flatMap(t=>(t.children||[]).map(c=>c.id)));
  // A recorded whole-task win can identify a deleted historical root.
  // Reject conflicting template claims and never infer from child wins.
  const claims=new Map();
  for(const w of board.features?.wins||[]){
   if(!w.taskId||w.taskId!==w.rootId||!w.templateId||w._laundry||w.clearTheWay||w._kind&&!['task','side'].includes(w._kind))continue;
   if(!claims.has(w.taskId))claims.set(w.taskId,new Set());
   claims.get(w.taskId).add(w.templateId);
  }
  const liveIds=new Set((board.tasks||[]).map(t=>t.id));
  return records.filter(r=>{
   if(r.owner!==owner)return false;
   if(exactIds.has(r.taskId))return true;
   if(childIds.has(r.taskId))return false;
   if(r.learningTemplateId)return r.learningTemplateId===template&&(!liveIds.has(r.taskId)||roots.has(r.taskId));
   if(roots.has(r.taskId))return true;
   const historical=claims.get(r.taskId);
   return !liveIds.has(r.taskId)&&historical?.size===1&&historical.has(template);
  });
 }
 function learnedFor(board,item){return asEstimate(weightedAverageMs(learningSamples(board,item)));}
 function ownerOf(board){const f=board?.features||{};return String(f.browserSync?.account||'local')+'|member:'+String(f.displayName||'Me');}
 function suggested(board,item){const learned=learnedFor(board,item);const starting=Number(item?.estimate);return learned??(Number.isFinite(starting)&&starting>0?starting:15);}
 function hasAttempt(item){return !!item?.startedAt||Number(item?.elapsed)>0;}
 function focusQuestCompletionId(before,after,route,session){
  if(!['focus','doing-focus'].includes(route)||session?.phase!=='active')return '';
  for(const id of session.startedIds||[]){const prior=before?.tasks?.find(t=>t.id===id),current=after?.tasks?.find(t=>t.id===id);if(prior&&!prior.done&&current?.done)return id;}
  return '';
 }
 function focusQuestCompleted(before,after,route,session){return !!focusQuestCompletionId(before,after,route,session);}
 function status(elapsedMs,estimateMs,alarmNextAtMs=0,alarmDismissed=false){
  const elapsed=Math.max(0,Number(elapsedMs)||0),budget=Math.max(0,Number(estimateMs)||0);
  const remaining=budget-elapsed,threshold=Math.max(budget+BUFFER_MS,Number(alarmNextAtMs)||0);
  return {phase:remaining>0?'countdown':'overtime',shownMs:Math.abs(remaining),overdue:remaining<=0,alarmDue:remaining<=0&&!alarmDismissed&&elapsed>=threshold};
 }
 function durationMinutes(hours,minutes,max=Number.MAX_SAFE_INTEGER/60000){
  const h=String(hours??'').trim(),m=String(minutes??'').trim();
  if(!h&&!m)return null;
  if(h&&!/^\d+$/.test(h)||m&&!/^\d+(?:\.\d+)?$/.test(m))throw Error('Enter valid non-negative elapsed time in hours and minutes.');
  const n=Number(h||0)*60+Number(m||0);
  if(!Number.isFinite(n)||n>max||!Number.isSafeInteger(Math.round(n*60000)))throw Error('Elapsed time exceeds the allowed duration.');
  return n;
 }
 // An estimate is not elapsed time and must never become a learning sample.
 function estimateInputMs(field,fallback){
  if(!field)return fallback;
  const raw=String(field.value??'').trim();
  if(field.validity?.badInput||!/^\d+(?:\.\d+)?$/.test(raw))throw Error('Enter a positive estimated time in minutes.');
  const n=Number(raw),ms=Math.round(n*60000);
  if(!Number.isFinite(n)||n<0.1||n>100000||!Number.isSafeInteger(ms))throw Error('Estimate must be between 0.1 and 100,000 minutes.');
  return ms;
 }
 function formatMinutes(minutes){
  const n=Math.max(0,Math.round(Number(minutes)||0)),h=Math.floor(n/60),m=n%60;
  return h?h+'h '+m+'m':m+' min';
 }
 function format(ms){const seconds=Math.floor(Math.max(0,Number(ms)||0)/1000),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds/60)%60;return (hours?String(hours)+':':'')+String(minutes).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');}
 return Object.freeze({BUFFER_MS,REPEAT_MS,SNOOZE_MS,RECENT_LIMIT,DECAY,average,weightedAverageMs,learningTemplateId,learningSamples,oneOffSampleEligible,learnedFor,ownerOf,suggested,hasAttempt,focusQuestCompleted,focusQuestCompletionId,status,format,formatMinutes,durationMinutes,estimateInputMs,valid,distraction,elapsedMinutesToMs,learningDuration});
});
