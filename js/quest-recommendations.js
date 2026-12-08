/* Step 04: explainable, read-only recommendations from canonical Quests. */
(function(root,factory){const api=factory(root.TidyQuestMemory,root.TidyQuestTime,root.TidyQuestLibrary,root.TidyModel);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.TidyQuestRecommendations=api;})(typeof globalThis!=='undefined'?globalThis:this,function(Memory,Time,Library,Model){'use strict';
const finite=(v,otherwise)=>Number.isFinite(Number(v))?Number(v):otherwise;
function eligible(t,room='',today='',board=null,now=null){
 if(!t||t.side||t.archived||t.littleOften||t.dailyGrind||t.careTask||t.scheduleMakerManaged||t.tidyScheduleV3)return false;
 if(t.showInSuggestions===false)return false;
 if(['care','laundry','little-often','pet','plant'].includes(t.taskType)||t.generatedFrom?.startsWith('clear-way-session:')&&t.done)return false;
 if(room&&t.room!==room)return false;
 if(t.paused&&(!t.pauseUntil||t.pauseUntil>today))return false;
 if(t.occasionKind==='occasional')return false;
 if(t.done){
  if(t.oneOff&&!Library?.linkedTemplate?.(board,t))return false;
  const memory=board&&Memory?.status?.(board,t,now||new Date(today+'T12:00:00'));
  const interval=Number(t.checkDays)||0;
  // Completed tasks become candidates once their user-set check interval or saved due date arrives.
  // An 'as needed' task with no interval remains available manually from the Quest Library.
  if(!memory?.lastDone)return false;
  if(Library?.attentionStatus){const reference=now||new Date(today+'T12:00:00Z'),last=Library.wholeTaskLast(board,t,reference);return !!last&&Library.attentionStatus(t,last,reference).eligible;}
  if(interval>0)return memory.daysSince!==null&&memory.daysSince>=interval;
  return memory.daysSince>0;
 }
 return true;
}
function rank(board,opts={}){
 const now=opts.now instanceof Date?opts.now:new Date(opts.now??Date.now()),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
 const room=opts.room||'',limit=Math.max(1,Math.min(100,finite(opts.limit,20))),maxMinutes=finite(opts.maxMinutes,0),maxTasks=finite(opts.maxTasks,0);
 const L=Library||globalThis.TidyQuestLibrary,M=Model||globalThis.TidyModel;
 const rows=(board.tasks||[]).filter(t=>eligible(t,room,today,board,now)).map(t=>{
  const memory=Memory.status(board,t,now),priority=Math.max(1,Math.min(5,finite(t.priority,3))),mess={none:0,tiny:.14,small:.5,normal:1,big:2}[t.messImpact]??1;
  const age=memory.daysSince===null?0:Math.min(memory.daysSince,365);
  // The editable per-task factors allow all scoring inputs to be tuned in Task Settings.
  const priorityFactor=Math.max(0,Math.min(10,finite(t.rankPriorityWeight,1)));
  const ageFactor=Math.max(0,Math.min(10,finite(t.rankRecencyWeight,1)));
  const messFactor=Math.max(0,Math.min(10,finite(t.rankMessWeight,1)));
  const dueCheck=memory.mode==='check'&&memory.due?10:0;
  const putAwayFirst=String(t.generatedFrom||'').startsWith('clear-way-session:')&&String(t.title||'').toLowerCase().includes('near their homes');
  const last=L?.wholeTaskLast?.(board,t,now)||'',definition=L?.linkedTemplate?.(board,t);
  const status=definition&&definition.room===t.room?L.savedAttention(board,{...definition,checkDays:t.checkDays,repeatDays:t.repeatDays,repeatMonths:t.repeatMonths,priority:t.priority,messImpact:t.messImpact,conditionMode:t.conditionMode},now):L?.attentionStatus?.(t,last,now);
  const context=L?.roomAttention?.(board,t,now)||{boost:0,label:''};
  const score=context.boost+(putAwayFirst?100000:0)+(6-priority)*10*priorityFactor+Math.min(age,90)/3*ageFactor+mess*8*messFactor+dueCheck+(status?.due?100+Math.min(status.ratio,20)*30:0);
  const estimated=Time?.suggested?.(board,t)||Number(t.estimate)||15;
  const reason=t.done&&memory.mode==='condition'?'Check condition · '+(status?.age??memory.daysSince)+' days since last completion':t.done&&memory.mode==='check'?'Ready to check · '+(status?.age??memory.daysSince)+' days since last completion':status?.label||memory.label;
  return {id:t.id,task:t,score,estimated,reason:context.label&&!reason.endsWith(context.label)?reason+context.label:reason,lastDone:memory.lastDone,daysSince:memory.daysSince};
 });
 if(opts.includeSaved&&L&&M){
  const hidden=new Set(board.features?.hiddenTemplates||[]);
  for(const t of board.features?.templates||[]){
   if(hidden.has(t.id)||t.side||t.archived||t.occasionKind||t.section==='Seasonal'||t.scheduleMakerManaged||t.tidyScheduleV3||t.littleOften||t.oneOff||t.showInSuggestions===false||['care','laundry','little-often','pet','plant'].includes(t.taskType)||room&&t.room!==room)continue;
   let plan;try{plan=L.savedActivationPlan(board,t.id,t.room,M);}catch{continue;}
   if(!['added','reopened'].includes(plan.status))continue;
   const status=L.savedAttention(board,t,now);if(!status.eligible)continue;
   // A linked completed occurrence already in this list is the same choice.
   if(plan.taskId&&rows.some(r=>r.id===plan.taskId))continue;
   rows.push({id:t.id,task:t,saved:true,score:status.score+(status.due?100:0),estimated:Time?.suggested?.(board,t)||Number(t.estimate)||15,reason:status.label,daysSince:status.age});
  }
 }
 rows.sort((a,b)=>b.score-a.score||(a.task.title||'').localeCompare(b.task.title||''));
 let minutes=0,count=0;return rows.filter(row=>{if(count>=limit||(maxTasks>0&&count>=maxTasks))return false;if(maxMinutes>0&&minutes+row.estimated>maxMinutes)return false;count++;minutes+=row.estimated;return true;});
}
return Object.freeze({eligible,rank});
});
