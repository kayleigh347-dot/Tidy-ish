/* Tidy-ish Stage 07: Task Data summaries and user-confirmed old-history archiving. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.TidyTaskData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const allowed = new Set(['7', '30', '90', 'all']);
  // Resolve on use: browser loads quest-time-core after task-data.js.
  const timing = () => typeof globalThis !== 'undefined' && globalThis.TidyQuestTime
    ? globalThis.TidyQuestTime : (typeof module === 'object' && module.exports ? require('./quest-time-core.js') : null);
  const learnedMs = row => timing()?.learningDuration(row) ?? null;
  const isLearned = row => timing()?.valid(row) === true;
  function validDay(day){
    if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
    const parsed=new Date(day+'T12:00:00.000Z');
    return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===day;
  }
  const ukDay=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'});
  function eventDay(value){
    if(validDay(value))return value;
    const at=Date.parse(value||'');if(!Number.isFinite(at))return '';
    const parts=Object.fromEntries(ukDay.formatToParts(new Date(at)).map(part=>[part.type,part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  function todayDay(value=Date.now()){
    const at=value instanceof Date?value.getTime():typeof value==='number'?value:Date.parse(value);
    return Number.isFinite(at)?eventDay(new Date(at).toISOString()):'';
  }
  function plusDay(day,amount){
    if(!validDay(day)||!Number.isInteger(Number(amount)))throw Error('Choose a valid Task Data date.');
    const date=new Date(`${day}T12:00:00.000Z`);date.setUTCDate(date.getUTCDate()+Number(amount));return date.toISOString().slice(0,10);
  }
  function plusMonths(day,amount){
    if(!validDay(day)||!Number.isInteger(Number(amount)))throw Error('Choose a valid Task Data date.');
    const date=new Date(`${day}T12:00:00.000Z`),dayOfMonth=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+Number(amount));
    const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0,12)).getUTCDate();date.setUTCDate(Math.min(dayOfMonth,last));return date.toISOString().slice(0,10);
  }
  function completionDay(win){
    if(validDay(win?._dailyLogCorrectedDate))return win._dailyLogCorrectedDate;
    const at=Date.parse(win?.at||'');
    if(!Number.isFinite(at))return '';
    const parts=Object.fromEntries(ukDay.formatToParts(new Date(at)).map(part=>[part.type,part.value]));
    return parts.year+'-'+parts.month+'-'+parts.day;
  }
  function descendants(root,start){const found=new Set([start]);for(let i=0;i<(root?.children||[]).length;i++)for(const c of root.children)if(found.has(c.parentId))found.add(c.id);return found;}
  function taskFamily(board,id){
    if(!id||id==='all')return null;
    const root=(board?.tasks||[]).find(task=>task.id===id||task.children?.some(child=>child.id===id));
    if(!root)return new Set([id]);
    if(root.id===id)return new Set([id,...(root.children||[]).map(child=>child.id),...(root.mergedTaskIds||[])]);
    return descendants(root,id);
  }
  // Presentation only. Group by explicit historical root identity and recorded
  // room, never by title. A heading does not create a completion or time credit.
  function familyRows(rows,describe){
    const groups=new Map();
    rows.forEach((row,index)=>{
      const d=describe(row),key=d?JSON.stringify([d.room,d.rootId]):'single:'+index;
      if(!groups.has(key))groups.set(key,{title:d?.title||'',room:d?.room||'',rows:[],hasChildren:false});
      const g=groups.get(key);g.hasChildren=g.hasChildren||!!d?.child;
      g.rows.push({row,index,child:!!d?.child});
    });
    return [...groups.values()].map(g=>({...g,rows:g.hasChildren?[...g.rows.filter(r=>!r.child),...g.rows.filter(r=>r.child)]:g.rows}));
  }
  function completionFamilies(board,rows,recordOf=row=>row){
    const roots=new Map(),children=new Map(),names=new Map();
    const index=(map,id,root)=>{if(!id)return;if(!map.has(id))map.set(id,new Set());map.get(id).add(root);};
    for(const root of board?.tasks||[]){
      index(roots,root.id,root);index(roots,root._sharedId,root);
      for(const child of root.children||[]){index(children,child.id,root);index(children,child._sharedId,root);}
    }
    const unique=set=>set?.size===1?[...set][0]:null;
    for(const win of board?.features?.wins||[]){
      if(!win.taskId||win.taskId!==win.rootId||!win.title)continue;
      const key=JSON.stringify([win.room||'general',win.rootId]),at=Date.parse(win.at||'')||0,prior=names.get(key);
      if(!prior||at>=prior.at)names.set(key,{title:win.title,at});
    }
    return familyRows(rows,row=>{
      const record=recordOf(row),id=record?.taskId;if(!id||row.groupMembers)return null;
      const room=record.room||row.room||'general';
      const explicit=record.rootId;
      // For saved timer attempts with no historical root, use only an
      // unambiguous current child ID. Never infer a completion's parent.
      const currentChild=!explicit&&row.attemptId?unique(children.get(id)):null;
      const rootId=explicit||currentChild?.id||id;
      const root=unique(roots.get(rootId));
      const child=id!==rootId&&id!==root?.id&&id!==root?._sharedId;
      if(explicit&&roots.has(rootId)&&!root)return null;
      return {rootId,room,child,title:root?.title||names.get(JSON.stringify([room,rootId]))?.title||(child?'Parent task (name unavailable)':record.title||row.title||'Task')};
    });
  }
  function taskTimeFamilies(entries){
    return familyRows(entries,e=>({rootId:e.root.id,room:e.root.room||'general',title:e.root.title,child:e.item.id!==e.root.id}));
  }
  function creditedPerson(win){return String(win?.person||'').trim()||String(win?._actor||'').trim()||'Unattributed';}
  function selectCompletionRows(board,{fromDay='',toDayExclusive='',roomId='all',memberId='all',taskId='all',includeUndated=false}={}){
    if(fromDay&&!validDay(fromDay)||toDayExclusive&&!validDay(toDayExclusive))throw Error('Choose a valid Task Data date range.');
    const family=taskFamily(board,taskId);
    return (board?.features?.wins||[]).filter(win=>{
      if(!win||typeof win!=='object')return false;
      if(roomId!=='all'&&(win.room||'general')!==roomId)return false;
      if(memberId!=='all'&&creditedPerson(win)!==memberId)return false;
      if(family&&!family.has(win.taskId)&&!(family.size&&family.has(win.rootId)))return false;
      const day=completionDay(win);
      if(!day)return includeUndated&&!fromDay&&!toDayExclusive;
      return (!fromDay||day>=fromDay)&&(!toDayExclusive||day<toDayExclusive);
    }).slice().sort((a,b)=>completionDay(b).localeCompare(completionDay(a))||(Date.parse(b.at||'')||0)-(Date.parse(a.at||'')||0));
  }
  // Monthly archives carry counts, not individual dates. Include only complete
  // months in a filtered total; never assign aggregate points to a guessed day.
  function completionArchiveView(board,{fromDay='',toDayExclusive='',roomId='all',memberId='all',taskId='all'}={}){
    if(fromDay&&!validDay(fromDay)||toDayExclusive&&!validDay(toDayExclusive)||fromDay&&toDayExclusive&&fromDay>=toDayExclusive)throw Error('Choose a valid Task Data date range.');
    const family=taskFamily(board,taskId),included=[],partial=[],undated=[],seen=new Set();
    for(const row of board?.features?.taskDataArchives||[]){
      if(row?.kind!=='completion'||!row.id||seen.has(row.id))continue;seen.add(row.id);
      if(roomId!=='all'&&(row.room||'general')!==roomId)continue;
      if(memberId!=='all'&&creditedPerson(row)!==memberId)continue;
      if(family&&!family.has(row.taskId)&&!family.has(row.rootId))continue;
      const first=String(row.period||'')+'-01';
      if(!validDay(first)){undated.push(row);continue;}
      const end=plusMonths(first,1);
      if((fromDay&&end<=fromDay)||(toDayExclusive&&first>=toDayExclusive))continue;
      if((fromDay&&first<fromDay)||(toDayExclusive&&end>toDayExclusive))partial.push(row);else included.push(row);
    }
    const sum=rows=>({count:rows.reduce((n,r)=>n+(Number(r.count)||0),0),points:rows.reduce((n,r)=>n+(Number(r.points)||0),0)});
    const groups=new Map();
    for(const r of included){const g=groups.get(r.period)||{period:r.period,count:0,points:0,rows:[]};g.count+=Number(r.count)||0;g.points+=Number(r.points)||0;g.rows.push(r);groups.set(r.period,g);}
    // Legacy totals without a month cannot be assigned to a period or a member.
    const legacy=roomId==='all'&&memberId==='all'&&taskId==='all'?(board?.features?.completionSummaries||[]).reduce((n,r)=>n+(Number(r.count)||0),0):null;
    return {included,partial,undated,totals:sum(included),partialTotals:sum(partial),undatedTotals:sum(undated),legacy,months:[...groups.values()].sort((a,b)=>b.period.localeCompare(a.period))};
  }
  function ownerAccount(owner){const key=String(owner||''),split=key.indexOf('|member:');return split<0?key:key.slice(0,split);}
  function sameOwner(recordOwner,owner){
    if(!recordOwner||!owner)return false;
    const account=ownerAccount(owner);
    return account==='local'?recordOwner===owner:ownerAccount(recordOwner)===account;
  }
  function isOwnerWin(win,owner){
    if(!owner)return false;
    const account=ownerAccount(owner);if(account!=='local')return win?._actor===account;
    const key=String(owner),member=key.includes('|member:')?key.slice(key.indexOf('|member:')+8):'';
    return !!member&&String(win?.person||'').trim()===member;
  }
  function selectTimeCredits(board,{fromDay='',toDayExclusive='',roomId='all',taskId='all',owner='',includeUndated=true}={}){
    if(fromDay&&!validDay(fromDay)||toDayExclusive&&!validDay(toDayExclusive))throw Error('Choose a valid Task Data date range.');
    if(!owner)return [];
    const family=taskFamily(board,taskId),wins=board?.features?.wins||[],timings=board?.features?.questTimings||[],linkedWins=new Set();
    for(const row of timings)if(sameOwner(row?.owner,owner))for(const id of Array.isArray(row?.completionWinIds)?row.completionWinIds:[])linkedWins.add(id);
    const inRange=day=>day?(!fromDay||day>=fromDay)&&(!toDayExclusive||day<toDayExclusive):includeUndated&&!fromDay&&!toDayExclusive;
    const inTask=id=>!family||family.has(id);
    const inRoom=(record,linked)=>roomId==='all'||(record.room||linked?.room||'general')===roomId;
    const credits=[];
    for(const row of timings){
      const duration=Number(row?.durationMs);if(!row?.id||!Number.isFinite(duration)||duration<=0||row.kind==='no-time'||!sameOwner(row.owner,owner)||!inTask(row.taskId))continue;
      const day=eventDay(row.at),linked=wins.find(win=>(row.completionWinIds||[]).includes(win.id));
      if(!inRange(day)||!inRoom(row,linked))continue;
      credits.push({id:`timing:${row.id}`,source:'attempt',taskId:row.taskId,day,durationMs:duration,minutes:duration/60000,measured:true,owner:row.owner||'',kind:row.kind||'valid',record:row});
    }
    for(const win of wins){
      const manual=win?.dailyManualTime,assigned=manual&&sameOwner(manual.owner,owner)&&Number.isSafeInteger(manual.durationMs)&&manual.durationMs>0&&manual.durationMs<=86400000,duration=assigned?manual.durationMs:Number(win?.minutes)*60000;if(!win?.id||linkedWins.has(win.id)||!Number.isFinite(duration)||duration<=0||!inTask(win.taskId)||!isOwnerWin(win,owner))continue;
      const day=completionDay(win);if(!inRange(day)||!inRoom(win,null))continue;
      credits.push({id:`completion:${win.id}`,source:'completion',taskId:win.taskId,day,durationMs:duration,minutes:duration/60000,measured:win.measured===true,owner:owner||'',kind:assigned?'manual':win.measured?'measured':'recorded',record:win});
    }
    return credits.sort((a,b)=>String(b.day).localeCompare(String(a.day))||a.id.localeCompare(b.id));
  }
  function periodOf(value,type='completion'){const day=type==='attempt'?eventDay(value?.at):completionDay(value);return day?day.slice(0,7):'Undated';}
  function ensurePeriod(map,period){if(!map.has(period))map.set(period,{period,count:0,points:0,validCount:0,excludedCount:0,notedCount:0,kinds:{}});return map.get(period);}
  function summarizePeriods(rows,archives,type){
    const groups=new Map();
    for(const row of rows){const g=ensurePeriod(groups,periodOf(row,type));g.count++;if(type==='completion')g.points+=Number.isFinite(Number(row.points))?Number(row.points):1;else{g.kinds[row.kind]=(g.kinds[row.kind]||0)+1;if(isLearned(row))g.validCount++;if(row.excludedFromLearning)g.excludedCount++;if(row.note)g.notedCount++;}}
    for(const row of archives){const period=row.period||'Undated',g=ensurePeriod(groups,period),count=Math.max(0,Number(row.count)||0);g.count+=count;if(type==='completion')g.points+=Number(row.points)||0;else{const kind=row.attemptKind||'unknown';g.kinds[kind]=(g.kinds[kind]||0)+count;g.validCount+=Number(row.validCount??(kind==='valid'&&!row.excludedFromLearning?count:0))||0;if(row.excludedFromLearning)g.excludedCount+=count;g.notedCount+=Number(row.noteCount)||0;}}
    return [...groups.values()].sort((a,b)=>b.period.localeCompare(a.period));
  }
  function summarize(board, opts={}) {
    const period = allowed.has(String(opts.period)) ? String(opts.period) : '30';
    const roomId = typeof opts.roomId === 'string' ? opts.roomId : 'all';
    const now = opts.now instanceof Date ? new Date(opts.now.getTime()) : new Date(opts.now === undefined ? Date.now() : opts.now);
    if (!Number.isFinite(now.getTime())) throw Error('Invalid Task Data reference date.');
    const today=todayDay(now),days=period==='all'?null:Number(period),fromDay=days===null?'':plusDay(today,-days+1),toDayExclusive=plusDay(today,1);
    const filtered=selectCompletionRows(board,{fromDay,toDayExclusive:period==='all'?'':toDayExclusive,roomId,includeUndated:period==='all'});
    const undated=period==='all'?filtered.filter(win=>!completionDay(win)).length:0;
    const archives=(Array.isArray(board?.features?.taskDataArchives)?board.features.taskDataArchives:[]).filter(x=>x?.kind==='completion'&&(roomId==='all'||(x.room||'general')===roomId));
    const byRoom=new Map();let points=0;
    for (const w of filtered) {const id=w.room||'general',row=byRoom.get(id)||{id,count:0};row.count++;byRoom.set(id,row);const p=Number(w.points);if(Number.isFinite(p)&&p>0)points+=p;}
    if(period==='all')for(const a of archives){const id=a.room||'general',row=byRoom.get(id)||{id,count:0};row.count+=Number(a.count)||0;byRoom.set(id,row);points+=Number(a.points)||0;}
    const minutes=opts.owner?selectTimeCredits(board,{fromDay,toDayExclusive:period==='all'?'':toDayExclusive,roomId,owner:opts.owner}).reduce((total,row)=>total+row.minutes,0):null;
    const entries=[...byRoom.values()].sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id));
    const sorted=filtered.slice().sort((a,b)=>(Date.parse(b.at||'')||0)-(Date.parse(a.at||'')||0));
    const lastSeven=Array.from({length:7},(_,i)=>({day:plusDay(today,i-6),count:0}));
    const daily=new Map(lastSeven.map(row=>[row.day,row]));for(const w of filtered){const day=completionDay(w),record=daily.get(day);if(record)record.count++;}
    let legacyArchive=0;for(const x of (Array.isArray(board?.features?.completionSummaries)?board.features.completionSummaries:[])){const count=Number(x?.count);if(Number.isFinite(count)&&count>0)legacyArchive+=count;}
    const archivedCount=archives.reduce((n,x)=>n+(Number(x.count)||0),0);
    return {period,roomId,count:filtered.length+(period==='all'?archivedCount:0),points,minutes,entries,wins:sorted,trend:lastSeven,undated,archiveCount:legacyArchive,archivedCount};
  }
  function summarizeDay(board,{day,roomId='all',owner=''}={}){
    if(!validDay(day))throw Error('Choose a valid Task Data date.');
    const wins=selectCompletionRows(board,{fromDay:day,toDayExclusive:plusDay(day,1),roomId});
    return {day,roomId,wins,count:wins.length,
      points:wins.reduce((n,w)=>n+Math.max(0,Number(w.points)||0),0),
      minutes:owner?selectTimeCredits(board,{fromDay:day,toDayExclusive:plusDay(day,1),roomId,owner}).reduce((n,row)=>n+row.minutes,0):null};
  }
  // Missing-task history can be corrected without reconstructing a task.
  // Do not infer a missing task's identity from its name, or treat a hidden
  // household task as deleted. Stateful workflows retain their own Undo rules.
  // Raw household rows include hidden and archived tasks, which the visible
  // board does not. Never infer absence merely from a local task list.
  function sharedHistoricalReferences(raw,w){
    if(!raw||!Array.isArray(raw.tasks)||!Array.isArray(raw.wins))return true;
    const ids=new Set([w.taskId,w.rootTaskId].filter(Boolean)),id=w.id;
    const targets=new Set([...ids,id]);
    function references(value){
      if(typeof value==='string')return targets.has(value);
      if(!value||typeof value!=='object')return false;
      return Object.values(value).some(references);
    }
    for(const key of ['tasks','side','homeless']){
      if(raw[key]!=null&&!Array.isArray(raw[key]))return true;
      for(const r of raw[key]||[]){
        if(!r||typeof r.id!=='string'||ids.has(r.id)||ids.has(r.parentId)||
           references(r.completionUndo)||references(r.htmlCompletionIds)||references(r.htmlUndoChildren)||
           references(r.androidTask))return true;
      }
    }
    if(raw.settings!=null&&!Array.isArray(raw.settings))return true;
    return (raw.settings||[]).filter(r=>r?.id==='tidy-seasonal-plans-v1').some(references);
  }
  function sharedHistoricalAward(raw,id){
    if(!raw||!Array.isArray(raw.wins))return null;
    const rows=raw.wins.filter(w=>w.id===id);
    if(rows.length!==1)return null;
    const w=rows[0];
    if(!['task','side'].includes(w.kind||'task')||w.aggregate||w.laundry||!w.taskId||!w.rootTaskId||
       !String(w.text||'').trim()||!Number.isFinite(Number(w.points??1))||Number(w.points??1)<=0||
       !eventDay(w.at)||[w.taskId,w.rootTaskId].some(k=>/^(?:occ-|seasonal[:_-]|tidy-care:|laundry[-:]|uniform[-:]|clear-way[-:]|sorting-followup:)/i.test(k)))return null;
    return sharedHistoricalReferences(raw,w)?null:w;
  }
  function historicalAwardContext(board,w){
    const f=board.features||{},tasks=board.tasks||[],id=w.id,taskId=String(w.taskId||''),rootId=String(w.rootId||'');
    if(!taskId||!rootId||!completionDay(w)||!String(w.title||'').trim()||
      !Number.isFinite(Number(w.points))||Number(w.points)<=0||w.clearTheWay||w._laundry||w._load||
      [taskId,rootId].some(k=>/^(?:occ-|seasonal[:_-]|tidy-care:|laundry[-:]|uniform[-:]|clear-way[-:]|sorting-followup:)/i.test(k)))return null;
    let shared=false;
    if(f.browserSync?.house||f.connectedHouse){
      const state=f.browserSync,base=state?.base,native=state?.native;
      // A local-only disappearance, unacknowledged edit or legacy connection
      // without an exact baseline cannot authorize shared history removal.
      if(!state?.account||!state.house||!native||state.initial)return null;
      const raw=sharedHistoricalAward(base,id),prior=(native.features?.wins||[]).filter(row=>row.id===id);
      if(!raw||prior.length!==1||JSON.stringify(prior[0])!==JSON.stringify(w)||
         raw.taskId!==taskId||raw.rootTaskId!==rootId||raw.text!==w.title||raw.at!==w.at||Number(raw.points??1)!==Number(w.points)||(raw.kind||'task')!==(w._kind||'task')||
         (native.tasks||[]).some(t=>[t,...(t.children||[])].some(r=>[taskId,rootId].includes(r.id)||[taskId,rootId].includes(r._sharedId))))return null;
      shared=true;
    }
    const identities=new Set([taskId,rootId]);
    if(tasks.some(t=>[t,...(t.children||[])].some(r=>identities.has(r.id)||identities.has(r._sharedId)||r._winId===id||r._completionUndo?.winId===id||(r._completionIds||[]).includes(id)||(r._finishState?.added||[]).includes(id)||(r._finishState?.before||[]).some(c=>c.winId===id||identities.has(c.id)))))return null;
    if(tasks.some(t=>t.generatedFromWinId===id))return null;
    // Seasonal history may still hold the original task link after removal.
    const linked=(f.occasionOccurrences||[]).some(o=>(o.taskLinks||[]).some(r=>identities.has(r.taskId)))||
      (f.occasionPlans?.occurrences||[]).some(({plan})=>['items','activated','history','final'].some(k=>Array.isArray(plan?.[k])&&plan[k].some(r=>identities.has(r.taskId)||(r.winIds||[]).includes(id)||(r.priorWinIds||[]).includes(id))));
    if(linked)return null;
    return {taskId,rootId,shared, ...(shared?{house:f.browserSync.house,account:f.browserSync.account,restoreEpoch:f.browserSync.restoreEpoch??0}:{} )};
  }
  // Every Undo path must name the exact recorded win. Stateful workflows
  // can only reverse the latest step for which their own undo snapshot exists.
  function completionUndoPlan(board,id){
    const f=board?.features||{},rows=(f.wins||[]).filter(w=>w.id===id),blocked=reason=>({allowed:false,reason});
    if(rows.length!==1)return blocked('Completion missing or ambiguous.');
    const w=rows[0],kind=w._kind||'task',taskId=String(w.taskId||'');
    const offer=(action,key,state)=>({allowed:true,action,key,signature:JSON.stringify([w,action,key,state])});
    if(!taskId||w.aggregate||Number(w.points)===0)return blocked('This is not an individual awarded completion.');
    if(kind==='care'&&taskId.startsWith('tidy-care:'))return offer('care',taskId.slice('tidy-care:'.length),null);
    if(kind==='little-often')return offer('quick',taskId,null);
    if(kind==='occasional'){
      const matches=(board.tasks||[]).filter(t=>t.id===taskId&&t.occasionKind==='occasional');
      if(matches.length===1&&matches[0]._occasionalUndo?.winId===id)return offer('occasional',taskId,matches[0]);
      return blocked('Only the latest occasional completion can restore its previous due date safely.');
    }
    if(w._laundry||kind==='laundry'||w.room==='laundry'||/^(laundry-|uniform-)/.test(taskId)){
      const custom=(f.customLaundryLoads||[]).filter(l=>l.undo?.winId===id&&l.step===l.undo.step+1&&taskId==='laundry-custom:'+l.id+':'+l.undo.step);
      const standard=(f.laundry||[]).filter(l=>l._undo?.win===id&&taskId.startsWith('laundry-'+l.slot+'-')&&l.revision===Number(l._undo.load?.revision||0)+1);
      const uniform=f._uniformUndo?.win===id&&taskId.startsWith('uniform-')&&(!f._uniformUndo.handoff||((f.laundry||[]).some(l=>l.slot===f._uniformUndo.handoff&&!l.revision)));
      if(custom.length+standard.length+Number(!!uniform)!==1)return blocked('This laundry step no longer has a safe matching Undo snapshot. Later steps are kept.');
      if(custom.length)return offer('custom-laundry',custom[0].id,custom[0]);
      if(standard.length)return offer('laundry',standard[0].slot,standard[0]);
      return offer('uniform','',f._uniformUndo);
    }
    const tasks=board.tasks||[],roots=tasks.filter(t=>t.id===taskId||(t.children||[]).some(c=>c.id===taskId));
    if(!['task','side'].includes(kind))return blocked('The original task or workflow cannot be identified safely.');
    // A removed subtask may have an intact historical award but no live
    // child. Its explicit parent identity must still resolve to one ordinary
    // unfinished task. Never guess from a title or recreate a missing task.
    if(roots.length===0&&w.rootId&&w.rootId!==taskId){
      const parents=tasks.filter(t=>t.id===w.rootId||t._sharedId===w.rootId);
      const p=parents.length===1?parents[0]:null;
      const aliases=tasks.some(t=>t._sharedId===taskId||(t.children||[]).some(c=>c._sharedId===taskId));
      const liveReference=tasks.some(t=>(t._completionIds||[]).includes(id)||(t._finishState?.added||[]).includes(id)||(t._finishState?.before||[]).some(c=>c.id===taskId||c.winId===id)||(t.children||[]).some(c=>c._winId===id));
      if(p&&!aliases&&!liveReference&&!p.done&&!p.archived&&!p.scheduleMakerManaged&&!p.tidyScheduleV3&&!p.occasionKind&&!p.occasionSourceId&&!p.baseScheduleKey&&!p.seasonMonth&&p.section!=='Seasonal'&&!p.littleOften&&!p.careTask&&!p.dailyGrind&&!p._cycle&&!p.generatedFrom&&!p.warningEnabled&&!!p.side===(kind==='side')&&String(p.room||'')===String(w.room||'')){
        return offer('historical-child',p.id,p);
      }
    }
    if(roots.length===0){
      const history=historicalAwardContext(board,w);
      if(history)return offer(history.shared?'shared-historical-award':'historical-award',taskId,history);
    }
    if(roots.length!==1)return blocked('The original task or workflow cannot be identified safely.');
    const root=roots[0],child=(root.children||[]).find(c=>c.id===taskId);
    if(root.householdDeleted)return blocked('This task was removed from the household. Restore it before undoing its workflow.');
    if(root.mergedInto)return blocked('This original task was consolidated. Its historical completion remains recorded; use the retained task for new work.');
    if(root.scheduleMakerManaged||root.tidyScheduleV3||root.section==='Seasonal'&&!(root.occasionKind==='occasional'&&root.taskType==='maintenance')||root.occasionKind&&!(root.occasionKind==='occasional'&&root.occasionalActive===true)||root.littleOften||root._cycle)return blocked('Use the original workflow to Undo this managed completion.');
    if(w.rootId&&w.rootId!==root.id&&w.rootId!==root._sharedId)return blocked('Completion belongs to a different task family.');
    if(!child&&root.done&&root._completionIds?.includes(id)&&root._canUndoFamily===false)return blocked('The original device is needed to restore this completion.');
    // If a completed legacy card has no identifiable current award, do not
    // remove its award while leaving the card falsely completed.
    if((child?.done&&!child._winId)||(!child&&root.done&&!root.children?.length&&!root._completionIds?.length))return blocked('This older completed card has no exact Undo identity.');
    return offer('ordinary',root.id,root);
  }
  function applyCompletionUndo(board,id,signature,{M,CARE,OCC,owner=''}={}){
    const p=completionUndoPlan(board,id);
    if(!p.allowed||p.signature!==signature)throw Error(p.allowed?'Completion changed. Reopen its Undo review.':p.reason);
    const before=(board.features.wins||[]).map(w=>w.id);
    switch(p.action){
      case 'care':if(!CARE?.undo(board,p.key,id))throw Error('Care completion unavailable.');break;
      case 'quick':if(!CARE?.littleUndo(board,p.key,id))throw Error('Quick completion unavailable.');break;
      case 'occasional':if(!OCC?.undo(board,p.key))throw Error('Occasional completion unavailable.');break;
      case 'custom-laundry':M.undoCustomStep(board,p.key,id);break;
      case 'laundry':M.undoLaundry(board,p.key);break;
      case 'uniform':M.undoUniform(board);break;
      case 'shared-historical-award':{
        // The acknowledged shared award is removed by ID. Saved timing
        // attempts, including their original provenance, remain untouched.
        // Merge rechecks the full latest household before accepting deletion.
        board.features.wins=board.features.wins.filter(row=>row.id!==id);
        break;
      }
      case 'historical-award':{
        // Deliberate record-only correction. Preserve every task, all saved
        // attempts, and the other member's private timing links.
        board.features.wins=board.features.wins.filter(row=>row.id!==id);
        board.features.questTimings=(board.features.questTimings||[]).map(row=>sameOwner(row.owner,owner)&&Array.isArray(row.completionWinIds)&&row.completionWinIds.includes(id)?{...row,completionWinIds:row.completionWinIds.filter(winId=>winId!==id)}:row);
        break;
      }
      case 'historical-child':
      case 'ordinary':if(!M.undoCompletion(board,id,owner).removed)throw Error('Completion unavailable.');break;
      default:throw Error('Unsupported completion.');
    }
    const after=board.features.wins.map(w=>w.id);
    if(JSON.stringify(after)!==JSON.stringify(before.filter(x=>x!==id)))throw Error('Undo would change other completion records. No changes saved.');
    return p.action;
  }
  function completionTitleSnapshot(board,id){
    const rows=(board?.features?.wins||[]).filter(w=>w?.id===id);
    if(rows.length!==1)throw Error('This completion is unavailable or ambiguous. No changes saved.');
    return {win:rows[0],signature:JSON.stringify(rows[0])};
  }
  function editCompletionTitle(board,id,value,signature){
    const {win,signature:current}=completionTitleSnapshot(board,id),title=String(value??'').trim();
    if(current!==signature)throw Error('This completion changed. Reopen the editor.');
    if(!title||title.length>140)throw Error('Enter a completed-task title of 1–140 characters.');
    if(win.title===title)return false;
    win.title=title;
    return true;
  }
  function editCompletion(board,id,{title,person,date}={},core){
    const wins=board?.features?.wins,win=Array.isArray(wins)?wins.find(w=>w?.id===id):null;
    if(!win)throw Error('This completion is unavailable or archived. No changes saved.');
    if(!core?.normalizeState||!core?.correctCompletionDate||!core?.completionDate||!core?.isDay)throw Error('Daily Log is unavailable. No changes saved.');
    title=String(title??'').trim();person=String(person??'').trim();
    if(!title||title.length>140)throw Error('Enter a completed-task title of 1–140 characters.');
    if(!person||person.length>100)throw Error('Enter a displayed person of 1–100 characters.');
    if(!core.isDay(date))throw Error('Choose a valid completion date.');
    const state=core.normalizeState({schemaVersion:1,records:board.features.dailyLogRecords||[],rewashes:board.features.dailyLogRewashes||[]});
    if(core.completionDate(state,win).conflict)throw Error('Resolve this completion date conflict in Daily Log before editing.');
    const corrected=core.correctCompletionDate(state,win,date);
    win.title=title;win.person=person;
    board.features.dailyLogRecords=corrected.records;
    board.features.dailyLogRewashes=corrected.rewashes;
    return win;
  }
  // Capture exact record identity and correction heads. Never use a title
  // or a displayed day as the identity of a completion.
  // Explicit retrospective logging creates normal one-off task identities.
  // Record the entry time honestly; effective date uses the existing date
  // correction mechanism. A batch is applied to a working copy, atomically.

  // Clock-out tasks are explicit untimed check-offs, not timer samples.
  // Validate the entire batch before changing even the clock.
  function clockOutRoomOrder(board,focus=null){
    const available=(board.rooms||[]).filter(r=>!r.archived),ids=new Set(available.map(r=>r.id));
    const defaults=['master','bathroom','living'];
    let first='';
    if(focus?.phase==='active'&&focus.scope==='room'&&ids.has(focus.room))first=focus.room;
    if(focus?.phase==='active'&&focus.scope==='doing'){
      const counts=new Map(),tasks=new Map((board.tasks||[]).map(t=>[t.id,t]));
      for(const id of new Set(focus.startedIds||[])){const t=tasks.get(id);if(t&&!t.archived&&!t.householdDeleted&&ids.has(t.room))counts.set(t.room,(counts.get(t.room)||0)+1);}
      first=[...defaults,...available.map(r=>r.id)].filter(id=>counts.has(id)).sort((a,b)=>counts.get(b)-counts.get(a))[0]||'';
    }
    const order=[...new Set([first,...defaults,...available.map(r=>r.id)])].filter(id=>ids.has(id));
    return order.map(id=>available.find(r=>r.id===id));
  }
  function finishClockOut(board,{sessionId,at,startedAt,entries=[]},M){
    const clock=M.cleaningActive(board);
    const effectiveStart=startedAt??clock?.startedAt;
    if(!clock||clock.id!==sessionId||!Number.isSafeInteger(at)||at<effectiveStart||at>=M.cleaningDeadline(clock))throw Error('Cleaning session changed or expired. No extra tasks recorded.');
    if(!Array.isArray(entries))throw Error('Choose the rooms you cleaned.');
    const seenRooms=new Set(),batch=[];
    for(const entry of entries){
      const roomId=entry.roomId;
      if(seenRooms.has(roomId)||!board.rooms.some(r=>r.id===roomId&&!r.archived))throw Error('A selected room is unavailable. Nothing saved.');
      seenRooms.add(roomId);
      const names=String(entry.titles??'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
      if(!names.length||names.some(x=>x.length>140))throw Error('Enter task names, one per line, up to 140 characters, or uncheck the empty room.');
      if(new Set(names.map(x=>x.normalize('NFKC').toLowerCase().replace(/\s+/g,' '))).size!==names.length)throw Error('A room contains the same task twice. Review the extra tasks before saving.');
      names.forEach(title=>batch.push({roomId,title}));
    }
    if(batch.length>50)throw Error('Enter at most 50 extra tasks per clock-out.');
    const next=M.clone(board),stamp=new Date(at).toISOString(),ids=[];
    if(startedAt!==undefined&&startedAt!==clock.startedAt)M.amendCleaningSession(next,sessionId,{startedAt});
    M.cleaningAction(next,'finish',at);
    for(const {roomId,title} of batch){
      const t=M.task({title,room:roomId,oneOff:true,estimate:0});
      M.add(next,t);M.finish(next,t.id,true);
      const w=next.features.wins.find(w=>w.id===t._completionIds?.[0]);
      if(!w)throw Error('Extra completion could not be recorded.');
      // This is the check-off at the clock-out tap, not a measured start/end.
      w.at=stamp;t.completedAt=stamp;
      ids.push(w.id);
    }
    Object.assign(board,next);return ids;
  }

  function addCalendarCompletions(board,{day,roomId,titles},M,core){
    if(!validDay(day)||day>todayDay())throw Error('Choose today or an earlier day.');
    if(!board.rooms.some(r=>r.id===roomId&&!r.archived))throw Error('Choose an available room.');
    const names=String(titles??'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    if(!names.length||names.length>50||names.some(s=>s.length>140))throw Error('Enter 1–50 task names, one per line, each up to 140 characters.');
    if(!core?.correctCompletionDate)throw Error('Daily Log is still loading. Try again.');
    const next=M.clone(board),ids=[];
    for(const title of names){
      const t=M.task({title,room:roomId,oneOff:true,estimate:0});
      M.add(next,t);M.finish(next,t.id,true);
      const w=next.features.wins.find(w=>w.id===t._completionIds?.[0]);
      if(!w)throw Error('Completion could not be recorded.');
      w.calendarAdded=true;
      editCompletion(next,w.id,{title,person:w.person||'Unattributed',date:day},core);
      ids.push(w.id);
    }
    Object.assign(board,next);return ids;
  }
  function completionDateSelection(board,ids,core){
    if(!core?.normalizeState||!core?.completionDate||!core?.correctCompletionDate)throw Error('Daily Log is unavailable. No changes saved.');
    const state=core.normalizeState({schemaVersion:1,records:board.features.dailyLogRecords||[],rewashes:board.features.dailyLogRewashes||[]});
    const selected=[...new Set(ids)].sort();
    if(!selected.length||selected.some(id=>typeof id!=='string'||!id))throw Error('Select recorded completions.');
    const rows=selected.map(id=>{
      const matches=(board.features.wins||[]).filter(w=>w.id===id);
      if(matches.length!==1)throw Error('A selected completion is unavailable or ambiguous. No changes saved.');
      const win=matches[0],effective=core.completionDate(state,win);
      if(effective.conflict)throw Error('A selected completion has conflicting dates. Resolve it in Daily Log first.');
      return {id,win,date:effective.date||completionDay(win),heads:(effective.heads||[]).map(h=>h.id).sort()};
    });
    return {state,rows,signature:JSON.stringify(rows.map(r=>[r.id,r.win,r.date,r.heads]))};
  }
  function bulkCompletionDate(board,ids,date,signature,core){
    if(!validDay(date)||!core?.isDay(date))throw Error('Choose a valid completion date.');
    const plan=completionDateSelection(board,ids,core);
    if(plan.signature!==signature)throw Error('Selected completions changed. Reopen the date review.');
    let state=plan.state,count=0;
    for(const r of plan.rows){
      if(r.date===date)continue;
      state=core.correctCompletionDate(state,r.win,date);
      count++;
    }
    // Only commit after every correction has validated. No original wins,
    // task identities, timer attempts or unrelated log records are rewritten.
    if(count){board.features.dailyLogRecords=state.records;board.features.dailyLogRewashes=state.rewashes;}
    return count;
  }
  // Resolve one family occurrence by stable record IDs. Current leaf links can
  // span days; historical records without cycle links require same-day review.
  function familyCompletionDatePlan(board,anchorId,core){
    const wins=board.features.wins||[],match=wins.filter(w=>w.id===anchorId);
    if(match.length!==1||!match[0].rootId)throw Error('Completion family is unavailable or ambiguous.');
    const anchor=match[0],rootId=anchor.rootId,room=anchor.room||'';
    const family=wins.filter(w=>w.rootId===rootId&&(w.room||'')===room);
    const roots=(board.tasks||[]).filter(t=>t.id===rootId||t._sharedId===rootId);
    if(roots.length>1)throw Error('Parent identity is ambiguous. Use Change multiple dates to review exact records.');
    const root=roots[0],current=new Set(),missing=[];
    if(root&&(root.room||'')===room){
      const children=root.children||[],leaves=children.filter(c=>!children.some(k=>k.parentId===c.id));
      for(const c of leaves.filter(c=>c.done)){
        const ids=c._winId?[c._winId]:(root._completionIds||[]).filter(id=>family.some(w=>w.id===id&&(w.taskId===c.id||w.taskId===c._sharedId)));
        if(ids.length!==1||family.filter(w=>w.id===ids[0]&&(w.taskId===c.id||w.taskId===c._sharedId)).length!==1)missing.push(c.id);
        else current.add(ids[0]);
      }
      for(const id of root._completionIds||[])if(family.some(w=>w.id===id&&w.taskId===rootId))current.add(id);
    }
    const originalDay=eventDay(anchor.at);
    if(!originalDay)throw Error('The original completion date is unavailable.');
    const linked=current.has(anchorId);
    if(linked&&missing.length)throw Error('Some current subtask records cannot be identified safely. Use Change multiple dates.');
    const selected=linked?family.filter(w=>current.has(w.id)):family.filter(w=>!current.has(w.id)&&eventDay(w.at)===originalDay);
    if(!selected.some(w=>w.id===anchorId)||!selected.some(w=>w.taskId!==rootId))throw Error('No linked subtask completion records are available.');
    if(new Set(selected.map(w=>w.taskId)).size!==selected.length)throw Error('Multiple completions of the same task share this day. Use Change multiple dates to select the correct records.');
    const plan=completionDateSelection(board,selected.map(w=>w.id),core);
    return {...plan,ids:plan.rows.map(r=>r.id),linked,title:root?.title||family.find(w=>w.taskId===rootId)?.title||'Parent task'};
  }
  function correctFamilyCompletionDate(board,anchorId,date,signature,core){
    const plan=familyCompletionDatePlan(board,anchorId,core);
    if(plan.signature!==signature)throw Error('The completion family changed. Reopen the date review.');
    return bulkCompletionDate(board,plan.ids,date,signature,core);
  }
  // Classify only by established identity, never by similar names.
  function taskDataCategory(root,item,linkedDefinition){
    if(item.id!==root.id&&item.oneOff)return 'oneoff';
    if(linkedDefinition)return 'saved';
    if(item.oneOff||root.oneOff)return 'oneoff';
    return 'unsaved';
  }
  // Six-month grouping is presentation only. A creation date is not evidence
  // of completion; a still-open one-off stays in the regular task list.
  function isOlderOneOff(board,item,category,cutoff){
    if(category!=='oneoff'||!item?.done||!validDay(cutoff))return false;
    const family=taskFamily(board,item.id);
    const matches=r=>family.has(r.taskId)||family.has(r.rootId);
    const wins=(board.features?.wins||[]).filter(matches),archives=(board.features?.taskDataArchives||[]).filter(r=>r.kind==='completion'&&matches(r));
    if(!wins.length&&!archives.length)return false;
    return wins.every(w=>{const day=completionDay(w);return day&&day<cutoff;})&&archives.every(r=>{const first=String(r.period||'')+'-01';return validDay(first)&&plusMonths(first,1)<=cutoff;});
  }
  // Take a union of exact identities, including retired merged aliases and
  // descendants. Counting each row once avoids parent/child double counting.
  function olderOneOffStats(board,ids,opts={}){
    const family=new Set();
    for(const id of new Set(ids||[])){if(typeof id==='string'&&id&&id!=='all')for(const member of taskFamily(board,id))family.add(member);}
    const matches=r=>family.has(r.taskId)||family.has(r.rootId);
    const unique=rows=>[...new Map(rows.filter(r=>typeof r.id==='string'&&r.id).map(r=>[r.id,r])).values()];
    const wins=unique(selectCompletionRows(board,opts).filter(matches));
    const archiveView=completionArchiveView(board,opts),archives=archiveView.included.filter(matches);
    const credits=unique(selectTimeCredits(board,opts).filter(r=>family.has(r.taskId)));
    const validAttempts=credits.filter(r=>r.source==='attempt'&&isLearned(r.record));
    const validTimeMs=validAttempts.reduce((n,r)=>n+learnedMs(r.record),0);
    const timeMs=credits.reduce((n,r)=>n+r.durationMs,0);
    return {completions:wins.length+archives.reduce((n,r)=>n+(Number(r.count)||0),0),points:[...wins,...archives].reduce((n,r)=>n+(Number(r.points)||0),0),timeMs,timeKnown:credits.length>0,validCount:validAttempts.length,averageMs:validAttempts.length?Math.round(validTimeMs/validAttempts.length):null,archivedCompletions:archives.reduce((n,r)=>n+(Number(r.count)||0),0),timeRecords:credits.length};
  }
  function sortTaskDataEntries(entries,mode='recent'){
    return [...entries].sort((a,b)=>{
      const recent=String(b.lastCompletedDay||'').localeCompare(String(a.lastCompletedDay||''));
      const count=(Number(b.detail?.count)||0)-(Number(a.detail?.count)||0);
      return (mode==='frequency'?count||recent:recent||count)||String(a.item.title||'').localeCompare(String(b.item.title||''),'en-GB')||String(a.item.id).localeCompare(String(b.item.id));
    });
  }
  function perQuest(board,id,owner=''){
    const task=(board.tasks||[]).find(t=>t.id===id||t.children?.some(c=>c.id===id));
    const rootId=task?.id||id;
    const isChild=!!task&&task.id!==id;
    const family=isChild?descendants(task,id):new Set(task?[task.id,...task.children.map(c=>c.id),...(task.mergedTaskIds||[])]:[id]);const exactIds=new Set([id,...(!isChild?task?.mergedTaskIds||[]:[])]);
    const wins=(board.features?.wins||[]).filter(w=>family.has(w.taskId)||(!isChild&&family.has(w.rootId))).sort((a,b)=>(Date.parse(b.at||'')||0)-(Date.parse(a.at||'')||0));
    // Each timer estimate belongs to the exact Task ID, never a sibling subtask.
    const attempts=(board.features?.questTimings||[]).filter(r=>exactIds.has(r.taskId)&&sameOwner(r.owner,owner)).sort((a,b)=>(Date.parse(b.at||'')||0)-(Date.parse(a.at||'')||0));
    const allArchives=(board.features?.taskDataArchives||[]).filter(a=>family.has(a.taskId)||(!isChild&&family.has(a.rootId)));
    const completionArchives=allArchives.filter(a=>a.kind==='completion');
    const attemptArchives=allArchives.filter(a=>a.kind==='attempt'&&exactIds.has(a.taskId)&&sameOwner(a.owner,owner));
    const archives=[...completionArchives,...attemptArchives];
    const valid=attempts.filter(isLearned);
    const mine=valid;
    const fastest=mine.length?Math.min(...mine.map(learnedMs)):null;
    const fastestRow=mine.find(r=>learnedMs(r)===fastest);
    const slowest=mine.length?Math.max(...mine.map(learnedMs)):null;
    const slowestRow=mine.find(r=>learnedMs(r)===slowest);
    const averageMs=timing()?.weightedAverageMs(mine)??null;
    const visible=new Set(attempts.slice(0,8));if(fastestRow)visible.add(fastestRow);if(slowestRow)visible.add(slowestRow);for(const r of attempts)if(r.note)visible.add(r);
    const visibleAttempts=attempts.filter(r=>visible.has(r));
    const olderAttempts=attempts.filter(r=>!visible.has(r));
    const olderWins=wins.slice(12);
    const olderWinPeriods=summarizePeriods(olderWins,completionArchives,'completion');
    const olderAttemptPeriods=summarizePeriods(olderAttempts,attemptArchives,'attempt');
    const archiveCompletionCount=completionArchives.reduce((n,a)=>n+(Number(a.count)||0),0);
    const archiveAttemptCount=attemptArchives.reduce((n,a)=>n+(Number(a.count)||0),0);
    const archivedValid=attemptArchives.reduce((n,a)=>n+(Number(a.validCount??(a.attemptKind==='valid'&&!a.excludedFromLearning?a.count:0))||0),0);
    const lastDone=wins[0]?.at||null;
    return {taskId:id,title:(isChild?task.children.find(c=>c.id===id)?.title:task?.title)||wins[0]?.title||attempts[0]?.taskTitle||'Unknown task',count:wins.length+archiveCompletionCount,points:wins.reduce((n,w)=>n+(Number(w.points)||0),0)+completionArchives.reduce((n,a)=>n+(Number(a.points)||0),0),lastDone,wins,attempts,visibleAttempts,olderWinPeriods,olderAttemptPeriods,archives,validCount:valid.length+archivedValid,attemptCount:attempts.length+archiveAttemptCount,fastestMs:fastest,slowestMs:slowest,averageMs};
  }
  function attemptTitle(board,record){
    const saved=String(record?.taskTitle||record?.title||'').trim();if(saved)return saved;
    const id=record?.taskId;
    for(const task of board?.tasks||[]){
      if(task?.id===id&&task.title)return String(task.title);
      const child=(task?.children||[]).find(item=>item?.id===id);if(child?.title)return String(child.title);
    }
    const linked=new Set(Array.isArray(record?.completionWinIds)?record.completionWinIds:[]);
    const win=(board?.features?.wins||[]).find(item=>linked.has(item?.id)||(id&&item?.taskId===id));
    return String(win?.title||'Unknown task');
  }
  function planArchive(board,id,beforeDate){
    const date=String(beforeDate||'');if(!validDay(date))throw Error('Choose a valid date before removing history.');
    const [y,m,d]=date.split('-').map(Number),cutoff=new Date(y,m-1,d).getTime();if(!Number.isFinite(cutoff))throw Error('Choose a valid date before removing history.');
    const task=(board.tasks||[]).find(t=>t.id===id||t.children?.some(c=>c.id===id));if(!task)throw Error('Task not found. No history was changed.');
    const isChild=task.id!==id;
    const family=new Set(task.id===id?[task.id,...task.children.map(c=>c.id)]:descendants(task,id));
    const wins=(board.features?.wins||[]),attempts=(board.features?.questTimings||[]);
    const latestTasks=new Set(),latestWinIds=new Set();for(const w of wins.filter(w=>family.has(w.taskId)||(!isChild&&w.rootId===task.id)).sort((a,b)=>(Date.parse(b.at||'')||0)-(Date.parse(a.at||'')||0))){if(!latestTasks.has(w.taskId)){latestTasks.add(w.taskId);latestWinIds.add(w.id);}}
    const attemptKeep=new Set();
    const groups=new Map();for(const r of attempts.filter(r=>family.has(r.taskId))){const key=String(r.taskId)+'\u0000'+String(r.owner||'');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
    for(const rows of groups.values()){
      const eligible=rows.filter(isLearned).sort((a,b)=>(Date.parse(b.at||'')||0)-(Date.parse(a.at||'')||0));
      eligible.slice(0,8).forEach(r=>attemptKeep.add(r));if(eligible.length){attemptKeep.add(eligible.reduce((best,r)=>learnedMs(r)<learnedMs(best)?r:best));attemptKeep.add(eligible.reduce((best,r)=>learnedMs(r)>learnedMs(best)?r:best));}
      rows.filter(r=>r.note).forEach(r=>attemptKeep.add(r));
    }
    const matchesWin=w=>family.has(w.taskId)||(!isChild&&w.rootId===task.id);
    const removedWins=wins.filter(matchesWin).filter(w=>{const at=Date.parse(w.at||'');return Number.isFinite(at)&&at<cutoff&&!latestWinIds.has(w.id);});
    const removedAttempts=attempts.filter(r=>family.has(r.taskId)).filter(r=>{const at=Date.parse(r.at||'');return Number.isFinite(at)&&at<cutoff&&!attemptKeep.has(r);});
    return {taskId:id,rootId:task.id,beforeDate:date,cutoff,removedWins,removedAttempts};
  }
  function applyArchive(board,plan){
    if(!plan?.taskId||!Array.isArray(plan.removedWins)||!Array.isArray(plan.removedAttempts))throw Error('History removal plan is invalid. No history was changed.');
    const current=planArchive(board,plan.taskId,plan.beforeDate),winIds=new Set(plan.removedWins.map(x=>x.id)),attemptIds=new Set(plan.removedAttempts.map(x=>x.id));
    const removedWins=current.removedWins.filter(x=>winIds.has(x.id)),removedAttempts=current.removedAttempts.filter(x=>attemptIds.has(x.id));
    if(!board.features.taskDataArchives)board.features.taskDataArchives=[];
    const groups=new Map(),put=(key,row)=>{if(!groups.has(key))groups.set(key,row);else{const g=groups.get(key);g.count++;g.points+=row.points||0;g.minutes+=row.minutes||0;g.validCount+=row.validCount||0;g.noteCount+=row.noteCount||0;}};
    for(const w of removedWins){const period=periodOf(w.at),key=['completion',w.taskId,w.rootId||plan.rootId,w.room||'',period,w.person||''].join('|');put(key,{kind:'completion',taskId:w.taskId,rootId:w.rootId||plan.rootId,title:w.title||'',room:w.room||'',person:w.person||'Unattributed',period,count:1,points:Number.isFinite(Number(w.points))?Number(w.points):1,minutes:Number(w.minutes)||0,validCount:0,noteCount:0});}
    for(const r of removedAttempts){const period=periodOf(r.at),excluded=!!r.excludedFromLearning,key=['attempt',r.taskId,plan.rootId,r.owner||'',period,r.kind||'unknown',excluded].join('|');put(key,{kind:'attempt',taskId:r.taskId,rootId:plan.rootId,title:'',room:'',owner:r.owner||'Unattributed',period,attemptKind:r.kind||'unknown',excludedFromLearning:excluded,count:1,points:0,minutes:0,validCount:isLearned(r)?1:0,noteCount:r.note?1:0});}
    for(const [key,row] of groups){const safe=key.replace(/[^a-z0-9_-]+/gi,'-').slice(0,56);board.features.taskDataArchives.push({id:'tda-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9)+'-'+safe,...row});}
    const removedWinSet=new Set(removedWins);const removedAttemptSet=new Set(removedAttempts);
    board.features.wins=board.features.wins.filter(w=>!removedWinSet.has(w));board.features.questTimings=board.features.questTimings.filter(r=>!removedAttemptSet.has(r));
    return {winsRemoved:removedWins.length,attemptsRemoved:removedAttempts.length,pointsPreserved:removedWins.reduce((n,w)=>n+(Number.isFinite(Number(w.points))?Number(w.points):1),0)};
  }

  // A combined duration belongs to the selected completion set, not to each task.
  // Store exactly one group on its deterministic anchor win. Never rewrite the
  // individual attempts or original completion evidence. Incomplete/overlapping
  // groups are not credited; users can review/reset them rather than lose data.
  const validDailyMs=n=>Number.isSafeInteger(n)&&n>=0&&n<=86400000;
  function dailyGroupShape(g,anchor){
    return !!g&&validDay(g.day)&&validDailyMs(g.durationMs)&&Array.isArray(g.winIds)&&g.winIds.length>=2&&g.winIds.length<=100&&g.winIds.every(id=>typeof id==='string'&&id)&&new Set(g.winIds).size===g.winIds.length&&g.winIds.slice().sort()[0]===anchor;
  }
  function groupableWin(w,linked){return !!w&&Number(w.points)!==0&&!w.calendarAdded&&!w.clearTheWay&&!w._laundry&&(!w._kind||['task','side'].includes(w._kind))&&w.measured!==true&&!w.dailyManualTime&&!linked.has(w.id);}
  function dailyGroupPlan(board,ids,day,core){
    const f=board.features,selected=[...new Set(ids)].sort();
    if(!validDay(day)||selected.length<2||selected.length>100)throw Error('Choose 2–100 recorded untimed tasks on the same day.');
    const linked=new Set((f.questTimings||[]).flatMap(a=>a.completionWinIds||[]));
    const datePlan=completionDateSelection(board,selected,core),rows=datePlan.rows;
    if(rows.some(r=>r.date!==day||!groupableWin(r.win,linked)))throw Error('Choose untimed ordinary completions on this day; saved timers and manually recorded work stay separate.');
    const actor=w=>w._actor?'account:'+w._actor:'name:'+creditedPerson(w);
    if(new Set(rows.map(r=>actor(r.win))).size!==1||rows.some(r=>creditedPerson(r.win)==='Unattributed'))throw Error('Choose completions belonging to the same recorded person.');
    if(f.wins.some(w=>w.dailyCombinedTime&&Array.isArray(w.dailyCombinedTime.winIds)&&w.dailyCombinedTime.winIds.some(id=>selected.includes(id))))throw Error('Clear the existing combined time before regrouping these tasks.');
    const state=f.browserSync||{},scope=[state.account||'',state.house||'',state.project||'',state.restoreEpoch??0,timing()?.ownerOf(board)||''];
    return {ids:selected,signature:JSON.stringify([scope,day,datePlan.signature,rows.map(r=>dailyTimeEditSnapshot(board,'win:'+r.id,core).signature)])};
  }
  function assignDailyGroup(board,ids,day,ms,signature,core){
    if(!validDailyMs(ms))throw Error('Enter a duration from 0 to 1440 minutes.');
    const plan=dailyGroupPlan(board,ids,day,core);
    if(plan.signature!==signature)throw Error('Selected completions changed. Reopen the combined time editor.');
    board.features.wins.find(w=>w.id===plan.ids[0]).dailyCombinedTime={day,durationMs:ms,winIds:plan.ids};
  }
  function clearDailyGroup(board,anchor,signature,core){
    const snap=dailyTimeEditSnapshot(board,'win:'+anchor,core);
    if(snap.signature!==signature||!snap.row.dailyCombinedTime)throw Error('Combined time changed. Reopen the editor.');
    delete snap.row.dailyCombinedTime;
  }
  function dailyGroupAvailable(board,id){
    const f=board.features||{},w=(f.wins||[]).find(x=>x.id===id),linked=new Set((f.questTimings||[]).flatMap(a=>a.completionWinIds||[]));
    return groupableWin(w,linked)&&!(f.wins||[]).some(x=>Array.isArray(x.dailyCombinedTime?.winIds)&&x.dailyCombinedTime.winIds.includes(id));
  }
  function manualTimePlan(board,id,core){
    const snap=dailyTimeEditSnapshot(board,'win:'+id,core),w=snap.row,f=board.features,owner=timing()?.ownerOf(board),account=ownerAccount(owner);
    const own=isOwnerWin(w,owner)||account!=='local'&&!w._actor&&w.person===String(owner).split('|member:')[1]&&!(f.browserSync?.base?.wins||[]).some(v=>v.id===id);
    const root=(board.tasks||[]).find(t=>t.id===w.taskId);
    const linked=new Set((f.questTimings||[]).flatMap(a=>a.completionWinIds||[]));
    if(!own||!root||root.archived||root.mergedInto||root.generatedFrom||root.occasionKind||root.littleOften||root.id.startsWith('tidy-care:')||!groupableWin({...w,dailyManualTime:undefined},linked)||f.wins.some(x=>Array.isArray(x.dailyCombinedTime?.winIds)&&x.dailyCombinedTime.winIds.includes(id)))throw Error('Actual time can only be assigned to your own untimed ordinary task completion, outside a combined group.');
    return {...snap,owner};
  }
  function assignManualDailyTime(board,id,ms,signature,core){
    const plan=manualTimePlan(board,id,core);
    if(plan.signature!==signature)throw Error('Completion changed. Reopen the actual time editor.');
    if(ms===null){delete plan.row.dailyManualTime;return;}
    if(!validDailyMs(ms)||ms===0)throw Error('Enter a positive duration up to 1440 minutes.');
    plan.row.dailyManualTime={durationMs:ms,owner:plan.owner};delete plan.row.dailyChartMs;
  }

  // Daily allocation is a separate presentation credit. Never rewrite elapsed attempts,
  // completion timestamps, points or the samples used by personal estimates.
  function dailyTime(board,{day,owner='',now=Date.now()}={}){
    if(!validDay(day))throw Error('Choose a valid Task Data date.');
    const f=board.features||{},wins=f.wins||[],timings=f.questTimings||[],byId=new Map(wins.map(w=>[w.id,w])),taskById=new Map((board.tasks||[]).flatMap(task=>[[task.id,task],...(task.children||[]).map(child=>[child.id,child])]));
    const rows=[],byWin=new Map(),linked=new Set(),windows=[];
    const validMs=x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=86400000;
    const ownWin=w=>isOwnerWin(w,owner)||!!(owner&&ownerAccount(owner)!=='local'&&!w._actor&&w.person===String(owner).split('|member:')[1]&&!(f.browserSync?.base?.wins||[]).some(v=>v.id===w.id));
    const addWindow=(at,ms)=>{if(Number.isFinite(at)&&ms>0)windows.push([at-ms,at]);};
    const actualAt=w=>w._dailyLogOriginalAt||w.at;
    for(const w of selectCompletionRows(board,{fromDay:day,toDayExclusive:plusDay(day,1)})){
      const row={id:'win:'+w.id,winId:w.id,taskId:w.taskId,title:w.title||'Completed task',person:creditedPerson(w),room:w.room||'general',durationMs:null,kind:'Unknown',at:w.at,record:w};
      rows.push(row);byWin.set(w.id,row);
    }
    for(const a of timings){
      if(!a?.id)continue;
      const ids=Array.isArray(a.completionWinIds)?a.completionWinIds:[];
      ids.forEach(id=>linked.add(id));
      const elapsed=Number(a.durationMs);
      if(!Number.isFinite(elapsed)||elapsed<=0||a.kind==='no-time')continue;
      const at=Date.parse(a.at||''),duration=Math.round(elapsed);
      if(sameOwner(a.owner,owner))addWindow(at,duration);
      if(eventDay(a.at)!==day)continue;
      const matches=ids.map(id=>byId.get(id)).filter(w=>w&&w.taskId===a.taskId&&completionDay(w)===day);
      const row=matches.length===1?byWin.get(matches[0].id):null;
      const ms=validMs(a.dailyChartMs)?a.dailyChartMs:duration;
      if(row){
        row.durationMs=(row.durationMs||0)+ms;
        row.kind=validMs(a.dailyChartMs)||row.kind==='Corrected'?'Corrected':'Recorded timer';
      }else{
        rows.push({id:'attempt:'+a.id,attemptId:a.id,taskId:a.taskId,title:attemptTitle(board,a),person:String(a.owner||'').split('|member:').pop()||'Unattributed',room:a.room||'general',durationMs:ms,kind:validMs(a.dailyChartMs)?'Corrected':'Recorded timer',at:a.at,record:a});
      }
    }
    for(const w of wins){
      if(linked.has(w.id)||w.measured!==true)continue;
      const ms=Math.round(Number(w.minutes)*60000);
      if(Number.isSafeInteger(ms)&&ms>0){if(ownWin(w))addWindow(Date.parse(actualAt(w)||''),ms);const row=byWin.get(w.id);if(row){row.durationMs=ms;row.kind='Recorded time';}}
    }
    const localMidnight=value=>{
      const utc=Date.parse(value+'T00:00:00Z');
      const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(utc));
      const offset=Number(parts.find(p=>p.type==='hour').value)*60+Number(parts.find(p=>p.type==='minute').value);
      return utc-offset*60000;
    };
    const start=localMidnight(day),end=localMidnight(plusDay(day,1));
    function mergeIntervals(intervals){
      const merged=[];
      for(const [a,b] of intervals.filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b)&&b>a).sort((x,y)=>x[0]-y[0])){
        const last=merged.at(-1);
        if(last&&a<=last[1])last[1]=Math.max(last[1],b);else merged.push([a,b]);
      }
      return merged;
    }
    const sessions=(f.cleaningSessions||[]).filter(s=>!s.finishKind||s.finishKind==='normal').map(s=>({id:s.id,startedAt:s.startedAt,finishedAt:s.finishedAt,state:s.state,start:Math.max(start,s.startedAt),intervals:mergeIntervals((s.intervals||[]).map(i=>[Math.max(start,i.start),Math.min(end,i.end??now)]))}));
    const active=mergeIntervals(sessions.flatMap(s=>s.intervals));
    const occupied=mergeIntervals(windows);
    const sessionAt=at=>sessions.find(s=>s.intervals.some(([a,b])=>at>=a&&at<=b));
    const overlap=(a,b,c,d)=>Math.max(0,Math.min(b,d)-Math.max(a,c));
    const free=(a,b)=>active.reduce((n,[c,d])=>{const x=Math.max(a,c),y=Math.min(b,d);return y<=x?n:n+y-x-occupied.reduce((v,[u,w])=>v+overlap(x,y,u,w),0);},0);
    // Only infer from the current member's real check-off timestamps while
    // this device was clocked in. Corrected dates and other members have no
    // reliable local clock anchor. Aggregate parent check-offs add no time.
    // Corrected dates use a synthetic display timestamp. Never use it as a
    // check-off or timer anchor. Original check-offs still delimit the real
    // day's gaps, even if that completion is now displayed on another day.
    const eligible=wins.filter(w=>w?.id&&!w.calendarAdded&&ownWin(w)&&eventDay(actualAt(w))===day&&Number(w.points)!==0&&Number.isFinite(Date.parse(actualAt(w)))).map(w=>({id:w.id,at:actualAt(w),record:w,row:byWin.get(w.id)})).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id));
    let previous=start;
    for(let i=0;i<eligible.length;){
      let j=i+1;
      const session=sessionAt(Date.parse(eligible[i].at));
      while(j<eligible.length&&sessionAt(Date.parse(eligible[j].at))===session&&Date.parse(eligible[j].at)-Date.parse(eligible[j-1].at)<60000)j++;
      const group=eligible.slice(i,j),last=Date.parse(group.at(-1).at);
      const untimed=group.filter(r=>!linked.has(r.id)&&!(r.record.measured===true&&Number(r.record.minutes)>0));
      if(untimed.length&&session){
        // Calculate original inferred shares, then apply manual overrides below.
        // Correcting one record must not silently redistribute other records.
        const available=Math.max(0,Math.floor(session?free(Math.max(previous,session.start),last):last-previous-occupied.reduce((n,[a,b])=>n+overlap(previous,last,a,b),0)));
        if(available>0){const each=Math.floor(available/untimed.length),extra=available%untimed.length;
          untimed.forEach((r,k)=>{if(r.row&&r.row.durationMs===null&&!r.record._dailyLogCorrectedDate){r.row.durationMs=each+(k<extra?1:0);r.row.kind='Estimated from cleaning clock';}});
        }
      }
      previous=last;i=j;
    }
    for(const r of rows){
      if(r.winId&&validMs(r.record.dailyChartMs)){r.durationMs=r.record.dailyChartMs;r.kind='Corrected';}
      else if(r.winId&&!linked.has(r.winId)&&validDailyMs(r.record.dailyManualTime?.durationMs)&&r.record.dailyManualTime.durationMs>0){r.durationMs=r.record.dailyManualTime.durationMs;r.kind='Manually recorded work';}
      else if(r.winId&&r.durationMs===null&&!linked.has(r.winId)&&Number(r.record.points)!==0){
        const savedEstimate=Number(r.record.minutes),currentEstimate=Number(taskById.get(r.taskId)?.estimate);
        const minutes=savedEstimate>0?savedEstimate:currentEstimate,ms=Math.round(minutes*60000);
        if(Number.isSafeInteger(ms)&&ms>0&&ms<=86400000){r.durationMs=ms;r.kind='Task estimate';}
      }
      if(r.winId&&r.durationMs===null&&linked.has(r.winId))r.kind='Time saved separately or no time recorded';
    }
    // Session views are a filter over the same daily credits, not another
    // allocation. Ambiguous/moved events remain in the whole-day view only.
    const uniqueSession=at=>{
      if(!Number.isFinite(at))return '';
      const candidates=sessions.filter(s=>s.id&&s.intervals.some(([a,b])=>at>=a&&at<=b));
      return candidates.length===1?candidates[0].id:'';
    };
    const winSession=w=>w&&!w.calendarAdded&&ownWin(w)&&!w._dailyLogCorrectedDate&&eventDay(actualAt(w))===day?uniqueSession(Date.parse(actualAt(w))):'';
    const attemptSession=a=>{
      if(!sameOwner(a?.owner,owner)||eventDay(a.at)!==day)return '';
      const id=uniqueSession(Date.parse(a.at));
      return id&&(a.completionWinIds||[]).every(wid=>winSession(byId.get(wid))===id)?id:'';
    };
    const attemptsByWin=new Map();
    for(const a of timings)for(const id of (a.completionWinIds||[])){if(!attemptsByWin.has(id))attemptsByWin.set(id,[]);attemptsByWin.get(id).push(a);}
    for(const r of rows){
      const id=r.winId?winSession(r.record):attemptSession(r.record);
      if(id&&(!r.winId||(attemptsByWin.get(r.winId)||[]).every(a=>attemptSession(a)===id)))r.sessionId=id;
    }
    const clockSessions=sessions.filter(s=>s.id&&s.intervals.length).map(s=>({id:s.id,startedAt:s.startedAt,finishedAt:s.finishedAt,state:s.state,from:s.intervals[0][0],to:s.intervals.at(-1)[1],activeMs:s.intervals.reduce((n,[a,b])=>n+b-a,0)})).sort((a,b)=>a.startedAt-b.startedAt||a.id.localeCompare(b.id));
    const groupWarnings=[],groups=wins.filter(w=>w.dailyCombinedTime),claims=new Map();
    for(const w of groups)for(const id of Array.isArray(w.dailyCombinedTime.winIds)?w.dailyCombinedTime.winIds:[]){claims.set(id,(claims.get(id)||0)+1);}
    for(const anchor of groups){
      const g=anchor.dailyCombinedTime;
      if(g.day!==day&&completionDay(anchor)!==day)continue;
      const members=dailyGroupShape(g,anchor.id)?g.winIds.map(id=>byWin.get(id)):[];
      const actor=w=>w._actor?'account:'+w._actor:'name:'+creditedPerson(w);
      if(g.day!==day||!members.length||members.some(r=>!r||!groupableWin(r.record,linked)||claims.get(r.winId)!==1)||new Set(members.map(r=>actor(r.record))).size!==1){
        groupWarnings.push({anchorId:anchor.id,title:anchor.title||'Combined time'});continue;
      }
      const sessionId=members[0].sessionId&&members.every(r=>r.sessionId===members[0].sessionId)?members[0].sessionId:'';
      for(const r of members){r.durationMs=null;r.kind='Included in combined time';r.groupAnchor=anchor.id;}
      rows.push({id:'group:'+anchor.id,groupAnchor:anchor.id,groupMembers:members.map(r=>({id:r.winId,title:r.title})),title:'Combined time · '+members.length+' tasks',person:members[0].person,room:'Multiple tasks',durationMs:g.durationMs,kind:'Manually assigned combined time',at:anchor.at,...(sessionId?{sessionId}:{})});
    }
    return {rows,clockSessions,groupWarnings,totalMs:rows.reduce((n,r)=>n+(r.durationMs||0),0),unknown:rows.filter(r=>r.durationMs===null&&!r.groupAnchor).length};
  }
  function dailySessionView(data,id=''){
    const session=(data.clockSessions||[]).find(s=>s.id===id)||null;
    if(!session)return {...data,session:null};
    const rows=data.rows.filter(r=>r.sessionId===session.id);
    return {...data,session,rows,totalMs:rows.reduce((n,r)=>n+(r.durationMs||0),0),unknown:rows.filter(r=>r.durationMs===null&&!r.groupAnchor).length};
  }
  function dailyTimeEditSnapshot(board,recordId,core){
    const parts=String(recordId).split(':'),type=parts.shift(),id=parts.join(':');
    const f=board.features||{},wins=f.wins||[],attempts=f.questTimings||[];
    const records=type==='win'?wins:type==='attempt'?attempts:[];
    const matches=records.filter(r=>r?.id===id);
    if(!id||matches.length!==1)throw Error('This time record is unavailable or ambiguous. Nothing changed.');
    const row=matches[0],linked=type==='win'?attempts.filter(a=>(a.completionWinIds||[]).includes(id)):[row];
    const winIds=type==='win'?[id]:[...new Set(row.completionWinIds||[])].filter(wid=>wins.some(w=>w.id===wid));
    const dates=winIds.length?completionDateSelection(board,winIds,core).signature:'';
    const state=f.browserSync||{};
    const scope=[state.account||'',state.house||'',state.project||'',state.restoreEpoch??0,f.connectedHouse||'',timing()?.ownerOf(board)||''];
    return {row,signature:JSON.stringify([scope,type,row,linked.slice().sort((a,b)=>String(a.id).localeCompare(String(b.id))),dates])};
  }
  function editDailyTime(board,recordId,ms,signature,core){
    const parts=String(recordId).split(':'),type=parts.shift(),id=parts.join(':');
    const records=type==='win'?board.features.wins:type==='attempt'?board.features.questTimings:null;
    const matches=(records||[]).filter(r=>r?.id===id);
    if(matches.length!==1)throw Error('This time record is unavailable or ambiguous. Nothing changed.');
    const row=matches[0];
    if(type==='win'&&board.features.wins.some(w=>Array.isArray(w.dailyCombinedTime?.winIds)&&w.dailyCombinedTime.winIds.includes(id)))throw Error('Clear the combined time before editing an individual time.');
    if(signature!==undefined&&dailyTimeEditSnapshot(board,recordId,core).signature!==signature)throw Error('This time record changed. Reopen the editor. Nothing changed.');
    if(ms===null){delete row.dailyChartMs;return;}
    if(typeof ms!=='number'||!Number.isSafeInteger(ms)||ms<0||ms>86400000)throw Error('Enter a duration from 0 to 1440 minutes.');
    row.dailyChartMs=ms;
  }
  function splitDailyTime(board,sourceRecordId,targetRecordId,firstMs,totalMs,signatureA,signatureB,core){
    if(!sourceRecordId||!targetRecordId||sourceRecordId===targetRecordId)throw Error('Choose two different tasks to split.');
    if(typeof totalMs!=='number'||!Number.isSafeInteger(totalMs)||totalMs<=1||totalMs>86400000)throw Error('Total time must be between 0 and 1440 minutes.');
    if(typeof firstMs!=='number'||!Number.isSafeInteger(firstMs)||firstMs<=0||firstMs>=totalMs)throw Error('Enter a time greater than 0 and less than the total time.');
    const secondMs=totalMs-firstMs;
    const findRow=rid=>{
      const parts=String(rid).split(':'),type=parts.shift(),id=parts.join(':');
      const records=type==='win'?board.features.wins:type==='attempt'?board.features.questTimings:null;
      const matches=(records||[]).filter(r=>r?.id===id);
      if(!id||matches.length!==1)throw Error('One of the selected time records is unavailable. Nothing changed.');
      if(type==='win'&&board.features.wins.some(w=>Array.isArray(w.dailyCombinedTime?.winIds)&&w.dailyCombinedTime.winIds.includes(id)))throw Error('Clear combined time before splitting an individual task.');
      return matches[0];
    };
    const rowA=findRow(sourceRecordId),rowB=findRow(targetRecordId);
    if(signatureA!==undefined&&dailyTimeEditSnapshot(board,sourceRecordId,core).signature!==signatureA)throw Error('The first task changed. Reopen Split time. Nothing changed.');
    if(signatureB!==undefined&&dailyTimeEditSnapshot(board,targetRecordId,core).signature!==signatureB)throw Error('The second task changed. Reopen Split time. Nothing changed.');
    rowA.dailyChartMs=firstMs;
    rowB.dailyChartMs=secondMs;
    return {firstMs,secondMs};
  }


  // Display-only room progress. Do not derive whole-task completions from
  // individual child events unless the current completed family proves them.
  function roomLastCleaning(board,roomId,now=Date.now()){
    const tasks=board.tasks||[],byId=new Map(tasks.map(t=>[t.id,t])),templates=new Map((board.features?.templates||[]).map(t=>[t.id,t]));
    const wins=board.features?.wins||[],byWin=new Map(wins.map(w=>[w.id,w])),candidates=[];
    const today=todayDay(now),atNow=now instanceof Date?now.getTime():Number(now);
    const eligible=t=>!!t&&!t.side&&!t.littleOften&&t.taskType==='cleaning'&&t.messImpact!=='none';
    const eligibleWin=w=>!!w&&w.room===roomId&&!w._laundry&&(!w._kind||w._kind==='task')&&Number(w.points??1)>0;
    function event(w,title){
      if(!eligibleWin(w)||w._dateConflict)return null;
      const day=validDay(w._effectiveDate)?w._effectiveDate:completionDay(w);
      if(!day||day>today)return null;
      const at=Date.parse(w.at||''),dateOnly=!!w._dailyLogCorrectedDate||day!==eventDay(w.at);
      if(!dateOnly&&(!Number.isFinite(at)||at>atNow))return null;
      return {title:String(title||w.title||'Cleaning task'),day,at:dateOnly?null:at};
    }
    const newest=(a,b)=>b.day.localeCompare(a.day)||(a.at===null?(b.at===null?0:-1):b.at===null?1:b.at-a.at)||a.title.localeCompare(b.title);
    for(const w of wins){
      if(!eligibleWin(w)||!w.taskId||w.rootId!==w.taskId)continue;
      const task=byId.get(w.taskId)||templates.get(w.templateId);
      if(!eligible(task))continue;
      const entry=event(w,w.title||task.title);if(entry)candidates.push(entry);
    }
    // Older families without explicit completion evidence are not guessed.
    for(const t of tasks){
      if(!eligible(t)||!t.done||!t.children?.length)continue;
      const leaves=t.children.filter(c=>!t.children.some(x=>x.parentId===c.id));
      if(!leaves.length||!t.children.every(c=>c.done))continue;
      const entries=leaves.map(c=>{const w=byWin.get(c._winId);return w?.taskId===c.id&&w.rootId===t.id?event(w,t.title):null;});
      if(entries.every(Boolean))candidates.push(entries.sort(newest)[0]);
    }
    if(!candidates.length)return null;
    const latest=candidates.sort(newest)[0];
    const days=Math.max(0,Math.round((Date.parse(today+'T12:00:00Z')-Date.parse(latest.day+'T12:00:00Z'))/86400000));
    const elapsedMs=latest.at===null?null:Math.max(0,atNow-latest.at);
    return {...latest,days,elapsedMs,progress:Math.min(100,Math.max(0,(elapsedMs===null?days:elapsedMs/86400000)*100/7))};
  }

  return Object.freeze({completionFamilies,taskTimeFamilies,roomLastCleaning,dailyTime,dailySessionView,dailyTimeEditSnapshot,editDailyTime,splitDailyTime,dailyGroupPlan,assignDailyGroup,clearDailyGroup,dailyGroupAvailable,manualTimePlan,assignManualDailyTime,summarize,summarizeDay,validDay,completionDay,eventDay,todayDay,plusDay,plusMonths,selectCompletionRows,completionArchiveView,selectTimeCredits,creditedPerson,ownerAccount,sameOwner,taskDataCategory,isOlderOneOff,olderOneOffStats,sortTaskDataEntries,editCompletion,clockOutRoomOrder,finishClockOut,addCalendarCompletions,completionUndoPlan,applyCompletionUndo,sharedHistoricalAward,sharedHistoricalReferences,completionTitleSnapshot,editCompletionTitle,completionDateSelection,bulkCompletionDate,familyCompletionDatePlan,correctFamilyCompletionDate,perQuest,attemptTitle,planArchive,applyArchive});
});
