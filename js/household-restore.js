/* Explicit existing-household import. Pure preview; no network or storage writes.
 * Only the shared representation is uploaded. Device-local data stays in recovery.
 */
(function(root){'use strict';
 const M=root.TidyModel||(typeof require==='function'?require('./model.js'):null);
 const S=root.TidySharedModel||(typeof require==='function'?require('./sharing-model.js'):null);
 const B=root.TidyBackup||(typeof require==='function'?require('./backup-tools.js'):null);
 const copy=M.clone, nameId='tidy-html-household-name', seasonalId='tidy-seasonal-plans-v1', definitionsId='tidy-html-quest-definitions-v1';
 const blank=()=>Object.fromEntries(S.collections.map(k=>[k,[]]));
 const rowId=t=>t._sharedId||t.id;
 const seasonal=p=>(p.settings||[]).some(r=>r.id===seasonalId);
 const hasPlans=f=>!!(f.occasionTemplates?.length||f.occasionOccurrences?.length);
 const read=p=>M.normalize(S.importRaw(copy(p)));
 function preserveName(payload,current){
  payload.settings=(payload.settings||[]).filter(r=>r.id!==nameId);
  const name=(current.settings||[]).find(r=>r.id===nameId);
  if(name)payload.settings.push(copy(name));
  return payload;
 }
 function counts(p){const roots=[...(p.tasks||[]),...(p.side||[])],wins=p.wins||[],arch=p.completionArchive||[];
  return {tasks:roots.filter(r=>!r.parentId).length,subtasks:roots.filter(r=>r.parentId).length,rooms:(p.rooms||[]).length,completions:wins.length,points:wins.reduce((n,w)=>n+(w.aggregate?0:Number(w.points??1)),0)+arch.reduce((n,w)=>n+(Number(w.count)||0),0)+(p.settings||[]).filter(r=>r.id.startsWith('tidy-taskdata-archive:')&&r.archive?.kind==='completion').reduce((n,r)=>n+(Number(r.archive.points)||0),0),summaries:arch.length,timings:(p.settings||[]).filter(r=>r.id.startsWith('tidy-timing:')).length,templates:(p.settings||[]).find(r=>r.id===definitionsId)?.data?.templates?.length||0,organiser:(p.settings||[]).filter(r=>r.id.startsWith('tidy-organiser:')).length};
 }
 function assertEpoch(state,remote){const a=state.restoreEpoch??0,b=remote.restoreEpoch??0;
  if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a!==b)throw Error('Household restored on another device. Your local work is preserved. Open the latest household explicitly before syncing.');
 }
 function validateResult(payload){
  S.validateRaw(payload);
  const taskIds=new Set();for(const r of [...(payload.tasks||[]),...(payload.side||[])]){if(taskIds.has(r.id))throw Error('Task identities overlap between task types. Review the backup first.');taskIds.add(r.id);}
  const result=read(payload),wins=new Map(result.features.wins.map(w=>[w.id,w]));
  for(const w of payload.wins||[])if(!wins.has(w.id)||wins.get(w.id).points!==(w.aggregate?0:w.points??1))throw Error('A completion or point failed validation. Nothing sent.');
  return result;
 }
 function projectBackup(source,account,house){
  const b=copy(source);if(hasPlans(b.features))b.features.seasonalSharedHouse=house;
  const p=S.project(b,blank(),account);
  if(b.features.completionSummaries?.length)p.completionArchive=copy(b.features.completionSummaries);
  // Do not falsely attribute old records to the current account.
  const wins=new Map(b.features.wins.map(w=>[w.id,w]));for(const w of p.wins){const old=wins.get(w.id);w.completedBy=old._actor||null;w.completedByName=old.person||'Unattributed';}
  for(const t of b.tasks){if(!t.archived)continue;for(const r of p[t.side?'side':'tasks'])if(r.id===rowId(t)||t.children.some(c=>rowId(c)===r.id))r.archived=true;}
  const expected=b.tasks.flatMap(t=>[t,...t.children]).map(rowId).sort(),actual=[...p.tasks,...p.side].map(r=>r.id).sort();
  if(!S.equal(expected,actual)||!S.equal([...wins.keys()].sort(),p.wins.map(w=>w.id).sort()))throw Error('A task or completion identity was lost during conversion. Nothing sent.');
  const checked=validateResult(p);
  for(const k of ['questTimings','taskDataArchives','completionSummaries'])if(!S.equal(b.features[k]||[],checked.features[k]||[]))throw Error('Historical records failed conversion: '+k);
  return p;
 }
 const titleKey=t=>String(t||'').normalize('NFKC').toLocaleLowerCase('en-GB').replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(/\s+/).filter(x=>x!=='the').join(' ');
 function collision(before,after,key,kind){
  const old=new Map();for(const r of before){const k=key(r);if(!old.has(k))old.set(k,new Set());old.get(k).add(r.id);}
  const next=new Map();for(const r of after){const k=key(r);if(!next.has(k))next.set(k,[]);next.get(k).push(r);}
  for(const [k,rows] of next){if(rows.length>1&&rows.some(r=>!old.get(k)?.has(r.id)))throw Error('Possible duplicate '+kind+': '+String(rows[0].text||rows[0].title||rows[0].id)+'. Merge stopped; review the distinct records first.');}
 }
 function preventDuplicates(before,after){
  for(const k of ['tasks','side'])collision((before[k]||[]).filter(r=>!r.parentId&&!r.done&&!r.archived),(after[k]||[]).filter(r=>!r.parentId&&!r.done&&!r.archived),r=>JSON.stringify([r.roomId,titleKey(r.text)]),'active task');
  const templates=p=>(p.settings||[]).find(r=>r.id===definitionsId)?.data?.templates||[];
  collision(templates(before),templates(after),t=>JSON.stringify([t.room,!!t.side,titleKey(t.title)]),'saved task');
  // Exact same time, title, room and person is ambiguous even with different IDs.
  // Never infer that similar events should be deleted or award points twice.
  collision(before.wins||[],after.wins||[],w=>JSON.stringify([w.at,w.roomId,titleKey(w.text),w.completedByName||w.completedBy||'',w.kind||'task',w.points??1]),'completion');
  const archives=p=>(p.settings||[]).filter(r=>r.id.startsWith('tidy-taskdata-archive:')&&r.archive?.kind==='completion').map(r=>r.archive);
  const existingArchiveIds=new Set(archives(before).map(r=>r.id)),existingWinIds=new Set((before.wins||[]).map(r=>r.id));
  const incomingArchives=archives(after).filter(r=>!existingArchiveIds.has(r.id)),incomingWins=(after.wins||[]).filter(r=>!existingWinIds.has(r.id));
  const samePeriod=(r,w)=>[w.taskId,w.rootTaskId].includes(r.taskId)&&(!/^\d{4}-\d{2}$/.test(r.period)||String(w.at||'').slice(0,7)===r.period);
  if(incomingArchives.some(r=>(before.wins||[]).some(w=>samePeriod(r,w)))||archives(before).some(r=>incomingWins.some(w=>samePeriod(r,w))))throw Error('Archived and individual completions may overlap. Merge stopped to protect points.');
  collision(archives(before),archives(after),r=>JSON.stringify([r.taskId,r.period]),'archived completion period');
  const legacyBefore=before.completionArchive||[],legacyAfter=after.completionArchive||[],legacyIds=new Set(legacyBefore.map(r=>r.id));
  const newLegacy=legacyAfter.filter(r=>!legacyIds.has(r.id));
  if((newLegacy.length&&((before.wins||[]).length||archives(before).length||legacyBefore.length))||(legacyBefore.length&&(incomingWins.length||incomingArchives.length)))throw Error('Older aggregate points cannot be matched to individual completions safely. Review the backup or use Replace.');

 }
 function mergePayload(current,source,account,house){
  const base=read(current);
  if(seasonal(current))base.features.seasonalSharedHouse=house;
  const incoming=copy(source);
  // Existing raw identities may be archived and absent from the native model.
  // Never reactivate such a family or overwrite a matching child.
  const oldIds=new Set([...(current.tasks||[]),...(current.side||[])].map(r=>r.id));
  incoming.tasks=incoming.tasks.filter(t=>!oldIds.has(rowId(t))&&!t.children.some(c=>oldIds.has(rowId(c))));
  const merged=M.merge(base,incoming,{backupGifts:true});
  if(seasonal(current)||hasPlans(merged.features))merged.features.seasonalSharedHouse=house;
  const payload=S.outgoing(merged,{base:copy(current),native:S.snapshot(base),account,retired:[]});
  // Keep all existing records byte-equivalent except the explicitly merged
  // collection settings. Never use the imported projection as a full replacement.
  for(const k of S.collections){
   const old=new Map((current[k]||[]).map(r=>[r.id,r])),now=new Map((payload[k]||[]).map(r=>[r.id,r]));
   for(const [id,r] of old){if(k==='settings'&&[definitionsId,seasonalId].includes(id)&&now.has(id))continue;now.set(id,copy(r));}
   if(now.size||current[k]||payload[k])payload[k]=[...now.values()];
  }
  for(const t of incoming.tasks){if(!t.archived)continue;for(const r of payload[t.side?'side':'tasks']||[])if(r.id===rowId(t)||t.children.some(c=>rowId(c)===r.id))r.archived=true;}
  const archived=new Map((current.completionArchive||[]).map(r=>[r.id,copy(r)]));for(const r of source.features.completionSummaries||[])if(!archived.has(r.id))archived.set(r.id,copy(r));
  if(archived.size||current.completionArchive)payload.completionArchive=[...archived.values()];
  const sourceWins=new Map(source.features.wins.map(w=>[w.id,w])),oldWins=new Set((current.wins||[]).map(w=>w.id));
  for(const w of payload.wins||[])if(!oldWins.has(w.id)&&sourceWins.has(w.id)){const old=sourceWins.get(w.id);w.completedBy=old._actor||null;w.completedByName=old.person||'Unattributed';}
  preserveName(payload,current);preventDuplicates(current,payload);validateResult(payload);return payload;
 }
 function prepare(current,text,mode,account,house){
  if(!account||!house||!['merge','replace'].includes(mode))throw Error('Choose a household and restore mode.');
  validateResult(current);const source=B.fromText(text,M);
  const projected=projectBackup(source,account,house);
  const payload=mode==='replace'?preserveName(projected,current):mergePayload(current,source,account,house);
  validateResult(payload);
  return {payload,mode,before:counts(current),after:counts(payload)};
 }
 function prepareSource(current,source,account,house){
  if(!account||!house)throw Error('Choose the household first.');
  const board=M.normalize(copy(source));delete board.features.browserSync;delete board.features.connectedHouse;
  const payload=preserveName(projectBackup(board,account,house),current);
  validateResult(payload);return {payload,source:board,before:counts(current),after:counts(payload)};
 }
 function installOwner(source,remote,project){
  const next=M.normalize(copy(source));delete next.features.browserSync;
  // Keep the authoritative device board intact; the cloud is its shared projection.
  const incoming=validateResult(remote.payload);
  next.features.householdName=incoming.features.householdName;
  if(seasonal(remote.payload))next.features.seasonalSharedHouse=remote.house;else delete next.features.seasonalSharedHouse;
  next.features.connectedHouse=remote.house;
  next.features.browserSync={account:remote.account,house:remote.house,kind:'v2',project,restoreEpoch:remote.restoreEpoch??0,base:copy(remote.payload),native:S.snapshot(next),initial:false,hidden:[],choices:{},conflicts:[],retired:[],pendingUndos:[]};
  return next;
 }
 function previous(current,payload){const next=preserveName(copy(payload),current);validateResult(next);return {payload:next,mode:'previous',before:counts(current),after:counts(next)};}
 function install(current,remote,project){
  const incoming=validateResult(remote.payload),seed=copy(current);
  // Reset prior shared task state rather than treating it as an offline edit.
  // The complete previous device board is saved by the caller before installing.
  seed.tasks=[];seed.doingOrder=[];
  for(const k of ['templates','hiddenTemplates','tools','routines','occasionalDefaultsInitialised','occasionalScheduleDefaultsVersion','completionSummaries','laundry','customLaundryLoads','uniformIndex','uniformWeek','uniformStartedAt','uniformSteps'])seed.features[k]=copy(incoming.features[k]);
  delete seed.features._uniformUndo;
  if(seasonal(remote.payload)||seed.features.seasonalSharedHouse){
   for(const k of ['occasionTemplates','occasionOccurrences','occasionPlans','seasonalEditedAt','christmasGiftStages','seasonalNotes','seasonalIdeas','seasonalPhotos','seasonalGiftHistory']){if(incoming.features[k]===undefined)delete seed.features[k];else seed.features[k]=copy(incoming.features[k]);}
   seed.features.occasionTemplates=seed.features.occasionTemplates||[];seed.features.occasionOccurrences=seed.features.occasionOccurrences||[];
   if(seasonal(remote.payload))seed.features.seasonalSharedHouse=remote.house;else delete seed.features.seasonalSharedHouse;
  }
  const state={account:remote.account,house:remote.house,kind:'v2',...(project?{project}:{}),restoreEpoch:remote.restoreEpoch??0,base:copy(remote.payload),native:S.snapshot(seed),initial:false,hidden:[],choices:{},conflicts:[],retired:[],pendingUndos:[]};
  const next=S.accept(seed,copy(remote.payload),state);next.features.connectedHouse=remote.house;
  next.features.browserSync.native=S.snapshot(next);
  return M.normalize(next);
 }
 const api={prepare,prepareSource,installOwner,previous,counts,assertEpoch,install,preventDuplicates};
 root.TidyHouseholdRestore=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
