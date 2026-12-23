/* Tidy-ish 0.23 HTML: shared renderers for Home, room tasks, Doing Now and laundry. */
window.TidyBoardReady=(async function(){
'use strict';
const SW=window.TidySeasonalWorkflow, TIMER_ALARM_AUDIO=window.TidyTimerAlarmAudio, FOCUS_BREAK_TIMER=window.TidyFocusBreakTimer;
const M=window.TidyModel, S=window.TidySchedule, OCAL=window.TidyOwnerCalendar, B=window.TidyBackup, D=window.TidyDrag, Q=window.TidyQuestUI, CQ=window.TidyQuestFocus, TIME=window.TidyQuestTime, FTOOLS=window.TidyFocusTools, L=window.TidyQuestLibrary, MEM=window.TidyQuestMemory, REC=window.TidyQuestRecommendations, CARE=window.TidyCare, CW=window.TidyCustomWarnings, OCC=window.TidyOccasional, LOC=window.TidyLocationBook, TSC=window.TidyStorageCodec, KEY='tidyish-html-v023-board-v1'+(new URLSearchParams(location.search).get('qa')==='1'?'-qa':''), $=s=>document.querySelector(s), esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Green feedback is a transient presentation state, never the undo record itself.
const quickFeedback=new Map();let lastCustomLaundryAttention='';
let grindSection='cat',calendarOffset=0,dataPeriod='30',dataRoom='all',dataVisible=12,dataView='overview',dataDay=window.TidyTaskData?.todayDay()||M.date(),dataTaskId='',giftView='christmas',giftPersonTab='all',giftStatusTab='needs-wrap';
let dataRange='month',dataRangeStart='',dataRangeEnd='',dataMember='all',dataTaskFilter='all',dataChartMode='activity',dataChartSelection=null,dataTaskSearch='',dataReturnScroll=0,dataSearchFrame=0,dataHistoryReturnContext=null,dataFiltersOpen=typeof window.matchMedia==='function'?window.matchMedia('(min-width: 601px)').matches:true,dataOrphanVisible=12,dataOrphanDetailsOpen=false,dataOneoffDetailsOpen=false,dataTaskSort='recent';
let christmasGiftId='',christmasPerson='all';
let activityLoadPromise=null,activityLoadAttempted=false,activityLoadError='';
let libraryQuery='',libraryRoom='all',libraryKind='all',libraryPriority='all',libraryTag='',libraryTab='saved',roomSavedSort='attention';
let roomSavedSelection=new Set(),roomSavedSelectionRoom='';
let dataMeterView='clean',daybookDate='',dailyLogViewState=null,dailyLogPageInstance=null,dailyLogLaundryInstances=[];
const dailyLogSnapshotListeners=new WeakMap();
function activityReady(){return !!(window.TidyActivityData&&window.TidyActivityHost);}
function ensureActivity(){
 if(activityReady()||activityLoadPromise||activityLoadAttempted)return;
 activityLoadAttempted=true;
 activityLoadPromise=(async()=>{
  for(const [globalName,path] of [['TidyActivityData','activity-calendar-data.js'],['TidyActivityHost','activity-calendar-host.js']]){
   if(window[globalName])continue;
   await new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.async=false;
    script.src='js/'+path+'?v=20261211-unifiedcalendar1';
    script.onload=()=>window[globalName]?resolve():reject(Error(path+' did not initialise'));
    script.onerror=()=>reject(Error('Could not load '+path+' from your local site'));
    document.head.appendChild(script);
   });
  }
  if(!activityReady())throw Error('The diary scripts did not initialise.');
  activityLoadError='';

  render();
 })().catch(error=>{activityLoadError=String(error.message||error);render();}).finally(()=>{activityLoadPromise=null;});
}

// Stage 10A: preview settings live only in memory. No board writes or storage changes.
let board,storageError='',storageWarning='',lastSaved='',route='home',roomId='kitchen',tab='tasks',doingTab='doing',sideTab='all',search='',locationSearch='',detailed=false,deleted=null,openTasks=new Set(),collapsed=new Set(),sideCollapsed=new Set(),doingCollapsed=new Set(),dialogDirty=false,dialogSave=null,dialogCleanup=null,pendingExternal=null,pendingExternalRaw='',noticeTimer,music=null,christmasJingle=null,christmasJinglePending=false,laundryReminderAudioJobs=new Map(),lastLaundryAttention='',lastCareAttention='',lastCustomAttention='',locationTabId='household',soundVolume=.12;
let taskTitleSuggestionState=null,taskTitleSuggestionTimer=null;
const SOUND_VOLUME_KEY=KEY+'-focus-volume',TIMER_ALARM_TONE_KEY=KEY+'-timer-alarm-tone',TIMER_ALARM_CACHE_VERSION='20261208-acoustic-alarm1',CHRISTMAS_JINGLE_CACHE_VERSION='20261208-completion-sounds1';
let timerAlarmTone='upbeat-rise';
try{soundVolume=TIMER_ALARM_AUDIO.storedVolume(localStorage.getItem(SOUND_VOLUME_KEY),soundVolume);}catch{}
try{const savedTone=localStorage.getItem(TIMER_ALARM_TONE_KEY);if(TIMER_ALARM_AUDIO?.TONES.some(t=>t.id===savedTone))timerAlarmTone=savedTone;}catch{}
const timerAlarmAudio=TIMER_ALARM_AUDIO?.create({AudioCtor:window.Audio,AudioContextCtor:window.AudioContext||window.webkitAudioContext,urlForTone:file=>asset('audio/'+file)+'?v='+TIMER_ALARM_CACHE_VERSION,onError:error=>notice(error?.name==='NotAllowedError'?'The browser blocked timer audio. Preview a tune in Settings and check Sounds is enabled.':'Timer audio could not play. Check Sounds and your browser volume.')});
if(timerAlarmAudio){timerAlarmAudio.setTone(timerAlarmTone);timerAlarmAudio.setVolume(soundVolume);}
// Doing Now is a personal display preference, not a household task or sync mutation.
const DOING_VIEW_KEY=KEY+'-doing-view';
let doingDetailed=false,nextCompletionExpiry=0;
try{doingDetailed=localStorage.getItem(DOING_VIEW_KEY)==='detailed'}catch{}
const app=$('#app'),editor=$('#editor');
const seasonalTheme=window.TidySeasonalTheme;
let seasonalDisplay={decorations:true,animation:true},seasonalThemeSignature='',lastSeasonalDisplayDate='';
try{if(seasonalTheme)seasonalDisplay=seasonalTheme.preferences(localStorage,KEY);}catch{}
function applySeasonalTheme(){
 lastSeasonalDisplayDate=M.date();
 const theme=seasonalTheme?.resolve(board,M.date(),seasonalDisplay);
 if(theme)document.body.dataset.seasonalTheme=theme.key;else delete document.body.dataset.seasonalTheme;
 const motion=seasonalDisplay.animation&&!F().reduceMotion,signature=JSON.stringify([theme?.key||'',motion,route==='home']);
 if(signature!==seasonalThemeSignature){const layer=$('#seasonal-snow-layer');if(layer)layer.innerHTML=seasonalTheme?.particles(theme,motion,route==='home')||'';seasonalThemeSignature=signature;}
 document.body.classList.toggle('seasonal-page-hidden',document.hidden);
}
document.addEventListener('visibilitychange',()=>{document.body.classList.toggle('seasonal-page-hidden',document.hidden);if(!document.hidden){updateClocks();requestOpeningReminders();}});
window.addEventListener('storage',e=>{if(e.key===KEY+'-seasonal-display-v1'&&seasonalTheme){seasonalDisplay=seasonalTheme.preferences(localStorage,KEY);if(!editor.open)render();}});
const boardStore=window.TidyBoardStorage?.create({storage:localStorage,db:window.indexedDB,codec:TSC,recovery:window.TidyTransferRecovery,key:KEY,uuid:()=>crypto.randomUUID()});
if(boardStore)try{const raw=localStorage.getItem(KEY);if(boardStore.isPointer(raw)){await boardStore.load(raw);if(localStorage.getItem(KEY)!==raw)throw Error('Board changed while opening. Reload without clearing storage.');}}catch(e){storageError=e.message;}
try{const stored=localStorage.getItem(KEY);lastSaved=stored??'';const original=stored===null?null:typeof boardStore!=='undefined'&&boardStore?.isPointer(stored)?boardStore.decode(stored):TSC.decode(stored);board=stored===null?M.board():M.normalize(original);if(!lastSaved)board.features.tools=['Magic Erasers','Microfibre cloths'];board.features.occasionalScheduleDefaultsVersion=1;M.refresh(board);if(!storageError&&(!lastSaved||Number(original?.features?.occasionalScheduleDefaultsVersion)!==1||Number(original?.features?.laundryCycleVersion)!==1||original.rooms?.some(r=>r.id==='upstairs'||r.id==='cats'&&r.name==='Cat Tray Area'))){const migrated=typeof boardStore!=='undefined'&&boardStore?boardStore.encode(board,lastSaved):TSC.encode(board);if(migrated!==lastSaved)try{localStorage.setItem(KEY,migrated);lastSaved=migrated;}catch(e){storageWarning='Your saved board is still intact, but browser storage is full. Keep your backup; do not delete Task Data.';}}}catch(e){storageError=e.message;board=M.board();}
const focusBreakTimer=FOCUS_BREAK_TIMER?.create(localStorage,KEY+'-focus-break-v1-'+encodeURIComponent(TIME.ownerOf(board)));
let maintenanceDate=M.date();
const room=id=>board.rooms.find(r=>r.id===id),task=id=>board.tasks.find(t=>t.id===id),rooms=()=>board.rooms.filter(r=>!r.archived),F=()=>board.features;
// Runtime artwork stays under assets/; local music and timer audio live under sounds/.
const asset=p=>{
 const x=String(p||'');
 if(x.startsWith('audio/'))return 'sounds/'+x.slice(6).split('/').map(encodeURIComponent).join('/');
 const routed=x.startsWith('room-art/')?'rooms/'+x.slice(9):
  x.startsWith('app-icons/')?'icons/'+x.slice(10):
  ['laundry-rail.svg','laundry-dryer.svg'].includes(x)?'laundry/'+x:
  /^(?:house(?:-map-plaques)?\.png|room-[^/]+\.(?:png|jpe?g))$/i.test(x)?'rooms/'+x:
  /(?:-background\.png$|-spotless\.(?:png|jpg)$)/i.test(x)?'backgrounds/'+x:x;
 const optimized=routed.replace(/\.(?:png|jpe?g)$/i,'.webp');
 return 'assets/'+optimized.split('/').map(encodeURIComponent).join('/');
};
const button=(text,action,id='',cls='',extra='')=>`<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}" ${extra}>${text}</button>`;
const field=(label,name,value='',type='text',extra='')=>{if(type==='number'&&['estimate','minutes','alreadySpentMinutes','elapsedMinutes','distractionMinutes'].includes(name)){const numeric=Number(value),blank=String(value??'').trim()===''||(Number.isFinite(numeric)&&numeric===0),total=Math.max(0,Number(value)||0),hours=Math.floor(total/60),mins=Number((total-hours*60).toFixed(8)),max=extra.match(/max="(\d+)"/)?.[1],attrs=extra.replace(/\bmin="[^"]*"/g,'').replace(/\brequired\b/g,'');return `<fieldset class="duration-fields"><legend>${esc(label)}</legend><div class="columns"><label class="field">Hours<input name="${name}Hours" type="number" inputmode="numeric" min="0" ${max?'max="'+Math.floor(Number(max)/60)+'"':''} step="1" value="${blank?'':hours}"></label><label class="field">Minutes<input type="number" name="${name}" value="${blank?'':mins}" min="0" ${attrs}></label></div></fieldset>`;}const displayValue=type==='number'&&Number.isFinite(Number(value))&&String(value??'').trim()!==''&&Number(value)===0?'':value;return `<label class="field">${esc(label)}<input type="${type}" name="${name}" value="${esc(displayValue)}" ${extra}></label>`;};
const area=(label,name,value='')=>`<label class="field">${esc(label)}<textarea name="${name}">${esc(value)}</textarea></label>`;
const check=(label,name,on=false,extra='')=>`<label class="check"><input type="checkbox" name="${name}" ${on?'checked':''} ${extra}>${esc(label)}</label>`;
const select=(label,name,values,value)=>`<label class="field">${esc(label)}<select name="${name}">${values.map(([id,label])=>`<option value="${esc(id)}" ${String(id)===String(value)?'selected':''}>${esc(label)}</option>`).join('')}</select></label>`;
const detail=(title,body,open=false)=>`<details ${open?'open':''}><summary>${esc(title)}</summary>${body}</details>`;
const card=(body,cls='')=>`<section class="card ${cls}">${body}</section>`;
const stopwatch=`<svg class="stopwatch" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="14" r="7.5"/><path d="M9 2h6m-3 0v4M5 7 3 5m16 2 2-2m-9 5v4l4 1"/></svg>`;
const phoneClock=`<svg class="phone-clock" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 8v5l3 2M5 2 2 5m14-3 3 3"/></svg>`;
const addSubtaskArtwork='<svg class="add-subtask-art" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="3" width="14" height="18" rx="3" fill="#394c6d" stroke="#b9dbe1" stroke-width="1.5"/><path d="M6 8h8M6 12h5M6 16h4" stroke="#e5f2f4" stroke-width="1.5" stroke-linecap="round"/><circle cx="17.5" cy="16.5" r="5.5" fill="#34836c" stroke="#a6e3c3" stroke-width="1.25"/><path d="M17.5 13.5v6m-3-3h6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>';
function notice(text){$('#notice').textContent=text;$('#notice').style.display='block';clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#notice').style.display='none',6500);}
function persist(next){if(storageError)throw Error('Browser storage is unavailable. The original saved data has been preserved. '+storageError);const current=localStorage.getItem(KEY)||'';if(current!==lastSaved)throw Error('This board changed in another tab. Close this form and reload before saving. Your form is still open.');const serialized=boardStore?boardStore.encode(next,current):TSC.encode(next);try{localStorage.setItem(KEY,serialized);}catch(e){if(e?.name==='QuotaExceededError'||e?.code===22||e?.code===1014)throw Error('This edit exceeds available browser storage. Your current saved board is intact; the edit was not saved. Keep your backup and reopen the app.');throw e;}lastSaved=serialized;board=next;cancelStaleLaundryReminderAudio();scheduleBoardCompaction();}
// A transfer/sync snapshot is saved and read back before the small journal
// reference replaces the current board. Ordinary edits remain synchronous.
let boardCompactTimer=null;
async function prepareConnectedStorage(next){
 assertReadableBoard();
 if(!boardStore||!window.indexedDB)return null;
 const expected=lastSaved,staged=await boardStore.prepare(next);
 if((localStorage.getItem(KEY)||'')!==expected||lastSaved!==expected)throw Error('Saved board changed during storage preparation. No replacement made.');
 try{window.TidyTransferRecovery.checkCapacity(localStorage,KEY,staged.pointer,KEY+'-snapshot-capacity');}catch(e){if(!/not enough browser space/.test(e.message))throw e;await window.TidyTransferRecovery.relocate(localStorage,window.indexedDB,KEY);if((localStorage.getItem(KEY)||'')!==expected||lastSaved!==expected)throw Error('Saved board changed during storage preparation. No replacement made.');window.TidyTransferRecovery.checkCapacity(localStorage,KEY,staged.pointer,KEY+'-snapshot-capacity');}
 return staged;
}
async function persistLargeBoard(next){
 if(!boardStore||!window.indexedDB){persist(next);return;}
 assertReadableBoard();const expected=lastSaved;
 const staged=await prepareConnectedStorage(next);
 if(lastSaved!==expected)throw Error('Saved board changed during storage preparation. No replacement made.');
 lastSaved=boardStore.commit(staged,expected);board=next;cancelStaleLaundryReminderAudio();
}
function scheduleBoardCompaction(){
 if(!boardStore||!window.indexedDB||!boardStore.isPointer(lastSaved)||lastSaved.length<96000||boardCompactTimer!==null)return;
 boardCompactTimer=setTimeout(async()=>{
  boardCompactTimer=null;if(editor.open||storageError||pendingExternal)return;
  const expected=lastSaved,current=board;
  try{const staged=await boardStore.prepare(M.clone(current));if(lastSaved!==expected||board!==current||editor.open)return;lastSaved=boardStore.commit(staged,expected);}
  catch{/* Original journal remains durable; retry after a subsequent edit. */}
 },400);
}
function stampTaskEdits(next){const previous=new Map((board?.tasks||[]).map(t=>[t.id,t])),now=new Date().toISOString();for(const t of next.tasks){const old=previous.get(t.id);if(!old&&!t._sharedId){const account=next.features.browserSync?.account;if(account){t.createdByAccount=account;t.createdByName=next.features.displayName||'';}else{delete t.createdByAccount;t.createdByName=next.features.displayName||'';}}const clean=x=>{const v=M.clone(x);delete v.syncUpdatedAt;for(const c of v.children||[])delete c.syncUpdatedAt;return JSON.stringify(v);};if(!old||clean(t)!==clean(old)){if(old&&t.generatedFromWinId)t.touched=true;t.syncUpdatedAt=now;const oldChildren=new Map((old?.children||[]).map(c=>[c.id,c]));for(const c of t.children){const before=oldChildren.get(c.id),cc=M.clone(c);delete cc.syncUpdatedAt;const bc=before&&M.clone(before);if(bc)delete bc.syncUpdatedAt;if(!before||JSON.stringify(cc)!==JSON.stringify(bc))c.syncUpdatedAt=now;}}}const savedBefore=new Map((board?.features?.templates||[]).map(t=>[t.id,t]));for(const t of next.features?.templates||[]){const old=savedBefore.get(t.id),clean=x=>{const v=M.clone(x);delete v.syncUpdatedAt;return JSON.stringify(v);};if(!old||clean(old)!==clean(t))t.syncUpdatedAt=now;}}
function isChristmasActive(){return !!(SW&&board&&(board.features.occasionOccurrences||[]).some(o=>{const context=SW.christmasContext(board,o.id,M.date());return !!context?.active&&!context.readOnly&&M.date()<=o.eventDate.slice(0,4)+'-12-30';}));}
function playChristmasJingle(completion=false){const christmas=isChristmasActive();if(!F().sound||(!completion&&!christmas)||document.hidden||christmasJinglePending||christmasJingle&&!christmasJingle.paused)return false;let audio;const finish=()=>{if(christmasJingle===audio){christmasJingle=null;christmasJinglePending=false;}};try{audio=new Audio(asset(christmas?'audio/christmas-completion.wav':'audio/normal-completion.wav')+'?v='+CHRISTMAS_JINGLE_CACHE_VERSION);audio.preload='auto';audio.volume=soundVolume;christmasJingle=audio;christmasJinglePending=true;audio.addEventListener('ended',finish,{once:true});audio.addEventListener('error',finish,{once:true});const playing=audio.play();if(playing?.then)playing.then(()=>{if(christmasJingle===audio)christmasJinglePending=false;},finish);else christmasJinglePending=false;return true;}catch{finish();return false;}}
function stopChristmasJingle(){const audio=christmasJingle;christmasJingle=null;christmasJinglePending=false;if(audio){try{audio.pause();audio.currentTime=0;}catch{}}}
function christmasCompletionAnimation(){
 if(!seasonalDisplay.decorations||!seasonalDisplay.animation||F().reduceMotion||document.hidden||window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)return;
 const engine=window.TidySeasonalTheme,theme=engine?.completionTheme(board,M.date(),seasonalDisplay);
 if(!theme)return;
 const cls=theme.key+'-completion-pop';
 for(const old of engine.completionClasses)document.body.classList.remove(old);
 // A previous timeout must not remove a more recent celebration of the same theme.
 const token={};christmasCompletionAnimation.token=token;
 void document.body.offsetWidth;document.body.classList.add(cls);
 setTimeout(()=>{if(christmasCompletionAnimation.token===token)document.body.classList.remove(cls);},1300);
}
function change(edit,{redraw=true,sync=true}={}){try{const next=M.clone(board),beforeWins=new Set((board?.features?.wins||[]).map(w=>w.id));edit(next);if(typeof CARE!=='undefined')CARE?.assertCatTaskTransition?.(board,next);const focusCompleted=TIME.focusQuestCompleted(board,next,route,Q?.get?.()),focusTaskId=focusCompleted?TIME.focusQuestCompletionId(board,next,route,Q?.get?.()):'';const recordedCompletion=(next?.features?.wins||[]).some(w=>!beforeWins.has(w.id))&&(typeof route!=='string'||!['backup','data','settings','calendar'].includes(route));stampTaskEdits(next);if(window.TidySharing?.transition)window.TidySharing.transition(board,next);persist(next);focusBreakTimer?.cancelIfTaskUndone(next);if(focusTaskId)focusBreakTimer?.start(Date.now(),focusTaskId);if(redraw)render();if(recordedCompletion&&typeof SW!=='undefined'&&typeof playChristmasJingle==='function'){playChristmasJingle(true);christmasCompletionAnimation();}if(sync)window.TidySharing?.queue();return true;}catch(e){showDialogSaveError(e?.message||'Could not save.');notice(e?.message||'Could not save.');return false;}}
function cancelFocusBreakTimer(){focusBreakTimer?.cancel();document.querySelector('[data-focus-break]')?.remove();}
function dailyLogState(){const core=window.TidyDailyLogCore;if(!core)throw Error('The Daily Log is still loading.');return core.normalizeState({schemaVersion:1,records:M.clone(F().dailyLogRecords||[]),rewashes:M.clone(F().dailyLogRewashes||[])});}
function saveDailyLogState(value){const core=window.TidyDailyLogCore;if(!core)throw Error('The Daily Log is still loading.');const state=core.normalizeState(value),records=M.clone(state.records),rewashes=M.clone(state.rewashes);if(!change(b=>{b.features.dailyLogRecords=records;b.features.dailyLogRewashes=rewashes;},{redraw:false}))throw Error('The Daily Log could not be saved. Your existing records are unchanged.');}

function dailyLogHistoryBoard() {
  const core = window.TidyDailyLogCore;
  if (!core?.projectCompletionDates) return board;
  try { return core.projectCompletionDates(board, dailyLogState()); }
  catch (error) {
    console.warn('Daily Log date projection unavailable; stored wins are unchanged.', error);
    return board;
  }
}
function dailyLogCompletionLabel(win) {
  if (win?._dailyLogCorrectedDate) {
    return new Date(win._dailyLogCorrectedDate + 'T12:00:00.000Z').toLocaleDateString('en-GB', {
      timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric'
    }) + ' (corrected)';
  }
  return win?.at && Number.isFinite(Date.parse(win.at)) ? dateLabel(win.at) : 'Date not recorded';
}

function dailyLogCompletionIds(taskRow){if(!taskRow)return [];const children=Array.isArray(taskRow.children)?taskRow.children:[],parentIds=new Set(children.map(child=>child.parentId).filter(Boolean)),leaves=children.filter(child=>!parentIds.has(child.id));return leaves.length?leaves.map(child=>child.id):[taskRow.id];}
function dailyLogBoardSnapshot(date) {
  const completions = (F().wins || []).map(win => {
    const roomRow = room(win.room || win.roomId);
    return {
      id: String(win.id || ''), title: String(win.title || win.taskTitle || 'Completed task'), at: win.at || '',
      taskId: String(win.taskId || ''), rootId: String(win.rootId || ''), roomId: String(win.room || win.roomId || ''),
      roomName: roomRow?.name || win.room || win.roomId || 'General', completedBy: String(win.person || win.completedBy || ''),
      minutes: Number.isInteger(win.minutes) && win.minutes > 0 && win.minutes <= 1440 ? win.minutes : null
    };
  }).filter(row => row.id);
  const calendarRows = [];
  try {
    const day = OCAL?.preview(board, date, 1)?.days?.find(item => item.date === date);
    for (const item of day?.items || []) {
      const taskRow = board.tasks.find(task => task.id === item.taskId);
      const estimate = Number(item.minutes ?? taskRow?.estimate);
      const minutes = Number.isInteger(estimate) && estimate > 0 && estimate <= 1440 ? estimate : null;
      calendarRows.push({
        date, taskId: String(item.taskId || ''), title: String(item.title || taskRow?.title || 'Planned task'),
        roomId: String(item.room || taskRow?.room || ''), room: room(item.room || taskRow?.room)?.name || 'General',
        source: 'Calendar', completionTaskIds: dailyLogCompletionIds(taskRow), minutes
      });
    }
  } catch (error) { console.warn('Calendar plan could not be read for Daily Snapshot.', error); }
  const today = window.TidyActivityData?.today() || M.date();
  const doingRows = date === today ? M.doing(board).filter(task => !task.archived && !task.side).map(task => {
    const estimate = Number(task.estimate);
    return {
      date, taskId: task.id, title: task.title, roomId: task.room || '', room: room(task.room)?.name || 'General',
      source: 'Doing Now', completionTaskIds: dailyLogCompletionIds(task),
      minutes: Number.isInteger(estimate) && estimate > 0 && estimate <= 1440 ? estimate : null
    };
  }) : [];
  const core = window.TidyDailyLogCore;
  const planned = core?.combinePlannedTasks ? core.combinePlannedTasks(date, calendarRows, doingRows, today) : calendarRows;
  return { completions, planned, rooms: board.rooms.map(item => ({ id: item.id, name: item.name })) };
}
function renderCalendarDailyLogSnapshot(root,date){if(!root)return;const core=window.TidyDailyLogCore,mount=window.TidyDailyLogMount;if(!core||!mount){root.textContent=window.TidyDailyLogError?'Daily Log is unavailable. Your saved data was not changed.':'Loading Daily Log…';return;}try{mount.renderDailySnapshot(root,dailyLogState(),date,dailyLogBoardSnapshot(date));if(!dailyLogSnapshotListeners.has(root)){const onClick=event=>{const button=event.target.closest('[data-action="resolve"]');if(!button||!root.contains(button))return;event.preventDefault();event.stopPropagation();try{saveDailyLogState(core.resolveRecord(dailyLogState(),button.dataset.recordId,button.dataset.revisionId));renderCalendarDailyLogSnapshot(root,date);}catch(error){notice(error.message);}};root.addEventListener('click',onClick);dailyLogSnapshotListeners.set(root,onClick);}}catch(error){root.textContent='Daily Log is unavailable. Your saved data was not changed.';}}
function unmountDailyLogViews(){if(dailyLogPageInstance){dailyLogViewState=dailyLogPageInstance.getViewState();daybookDate=dailyLogViewState.selectedDate||daybookDate;dailyLogPageInstance.unmount();dailyLogPageInstance=null;}for(const instance of dailyLogLaundryInstances)instance.unmount();dailyLogLaundryInstances=[];}
function mountDailyLogViews(){const mount=window.TidyDailyLogMount,logRoot=$('#tidyish-daily-log');if(logRoot){if(!mount){if(window.TidyDailyLogError)logRoot.textContent='Daily Log could not be loaded. Your saved data is unchanged.';return;}try{dailyLogPageInstance=mount.mountTaskDataAddon(logRoot,{getBoardSnapshot:date=>dailyLogBoardSnapshot(date),loadState:dailyLogState,saveState:saveDailyLogState,initialDate:daybookDate,viewState:dailyLogViewState||undefined});}catch(error){logRoot.textContent='Daily Log could not be opened. Your saved data was not changed.';}}
 if((route==='laundry'||route==='doing'&&doingTab==='laundry')&&mount){for(const host of app.querySelectorAll('[data-daily-log-rewash]')){const slot=Number(host.dataset.dailyLogRewash),load=F().laundry.find(item=>item.slot===slot);if(!load||slot<1)continue;try{dailyLogLaundryInstances.push(mount.mountLaundryRewashButton(host,slot,{label:host.dataset.label||`Load ${slot}`,loadId:host.dataset.loadId||`${slot}:${load.startedAt||load.revision||0}`,loadState:dailyLogState,saveState:saveDailyLogState}));}catch{host.textContent='Re-wash record unavailable.';}}}}
/* TIDYISH-BACK-NAV-V1: browser history and in-app Back navigation */
let helpTopic='home';
const backRouteNames=new Set(['home','room','doing','all-active','calendar','data','side','more','settings','help','backup','manage','schedule','laundry','laundry-settings','focus-hub','focus','clearway','doing-focus','grind','library','locations','gifts','christmas-gifts','christmas-wrap','christmas-room','seasonal','organiser']);
const settingsTabs=[['backup','Backup'],['household','Household & profile'],['preferences','Preferences'],['rooms','Rooms & tools'],['schedule','Schedule'],['about','About']];
let settingsTab='backup';
let allActiveTab='tasks',allActiveSort='attention';
const allActiveCollapsed=new Set();
const validSettingsTab=id=>settingsTabs.some(([key])=>key===id);
function backState(depth,roomTabChild=false){return {route,roomId,tab,...(route==='help'?{helpTopic}:{}),...(roomTabChild?{roomTabChild:true}:{}),doingTab,sideTab,grindSection,libraryTab,settingsTab,allActiveTab,...(['christmas-gifts','christmas-wrap','christmas-room'].includes(route)?{christmasGiftId,christmasPerson}:{}),dataView:typeof dataView==='string'?dataView:undefined,depth};}
function rememberBackState(){
 try{
  const saved=window.history.state||{},depth=Number.isInteger(saved.tidyishBack?.depth)?Math.max(0,saved.tidyishBack.depth):0;
  const child=saved.tidyishBack?.roomTabChild===true&&route==='room'&&tab!=='tasks'&&saved.tidyishBack.roomId===roomId;
  window.history.replaceState({...saved,tidyishBack:backState(depth,child)},'',window.location.href);
  return depth;
 }catch{return 0;}
}
function navigate(next,id,view){
 if(next==='manage')next='settings';
 if(next==='backup'){next='settings';view='backup';}
 if(editor.open||!backRouteNames.has(next))return;
 const nextSettings=next==='settings'?(validSettingsTab(view)?view:'backup'):null;
 const christmasRoute=['christmas-gifts','christmas-wrap','christmas-room'].includes(next);
 if(route===next&&(!id||id===(christmasRoute?christmasGiftId:roomId))&&(christmasRoute?(!view||view===christmasPerson):nextSettings?nextSettings===settingsTab:!view||view===libraryTab))return;
 if(route==='focus'&&next!=='focus'||route==='doing-focus'&&next!=='doing-focus')cancelFocusBreakTimer();
 clearRoomSavedSelection();
 const depth=rememberBackState();
 if(nextSettings)settingsTab=nextSettings;
 if(next==='library'&&['saved','custom','occasional','seasonal'].includes(view))libraryTab=view;
 route=next;if(next==='help')helpTopic='home';if(christmasRoute){if(id&&id!==christmasGiftId)christmasPerson='all';christmasGiftId=id||christmasGiftId;if(next==='christmas-gifts'&&view)christmasPerson=view;}else if(id)roomId=id;search='';tab='tasks';openTasks.clear();
 try{window.history.pushState({tidyishBack:backState(depth+1)},'',window.location.href);}catch{}
 render();window.scrollTo(0,0);if(['seasonal','christmas-gifts','christmas-wrap','christmas-room'].includes(route))playChristmasJingle();
}
function selectRoomTab(id){
 if(route!=='room'||editor.open||!['tasks','side','homeless','saved'].includes(id)||id===tab)return;
 const state=window.history.state?.tidyishBack;
 const child=state?.roomTabChild===true&&state.roomId===roomId&&state.depth>0;
 if(id==='tasks'&&child){window.history.back();return;}
 const fromMain=tab==='tasks';
 const depth=rememberBackState();
 clearRoomSavedSelection();tab=id;search='';openTasks.clear();
 if(fromMain&&id!=='tasks'){
  try{window.history.pushState({tidyishBack:backState(depth+1,true)},'',window.location.href);}catch{rememberBackState();}
 }else rememberBackState();
 render();window.scrollTo(0,0);
}
function back(){
 if(editor.open){closeDialog();return;}
 if(route==='room'&&tab!=='tasks'){selectRoomTab('tasks');return;}
 const depth=window.history.state?.tidyishBack?.depth;
 if(Number.isInteger(depth)&&depth>0){window.history.back();return;}
 if(route!=='home')navigate('home');
}
window.addEventListener('popstate',event=>{
 const previous=event.state?.tidyishBack;
 if(!previous||!backRouteNames.has(previous.route))return;
 if(editor.open&&!closeDialog()){
  // Keep the unsaved dialog open, restoring the current history entry.
  try{window.history.pushState({tidyishBack:backState((previous.depth||0)+1,route==='room'&&tab!=='tasks'&&previous.route==='room'&&previous.roomId===roomId&&previous.tab==='tasks')},'',window.location.href);}catch{}
  return;
 }
 clearRoomSavedSelection();
 const destinationRoute=['manage','backup'].includes(previous.route)?'settings':previous.route;if(destinationRoute!=='help'&&(route==='focus'&&destinationRoute!=='focus'||route==='doing-focus'&&destinationRoute!=='doing-focus'))cancelFocusBreakTimer();route=destinationRoute;roomId=previous.roomId||roomId;if(route==='help')helpTopic=window.TidyHelp.resolve(previous.helpTopic);
 if(['christmas-gifts','christmas-wrap','christmas-room'].includes(route)){christmasGiftId=previous.christmasGiftId||'';christmasPerson=previous.christmasPerson||'all';}
 settingsTab=previous.route==='backup'?'backup':validSettingsTab(previous.settingsTab)?previous.settingsTab:'backup';
 allActiveTab=['tasks','side','library'].includes(previous.allActiveTab)?previous.allActiveTab:'tasks';tab=previous.tab||'tasks';doingTab=previous.doingTab||'doing';sideTab=previous.sideTab||'all';grindSection=previous.grindSection||'cat';if(['saved','custom','occasional','seasonal'].includes(previous.libraryTab))libraryTab=previous.libraryTab;
 if(typeof dataView==='string'&&['day','overview','history','task-times','daybook'].includes(previous.dataView))dataView=previous.dataView;
 search='';openTasks.clear();render();window.scrollTo(0,0);
});
const savedBack=window.history.state?.tidyishBack;
if(savedBack&&backRouteNames.has(savedBack.route)){
 route=['manage','backup'].includes(savedBack.route)?'settings':savedBack.route;roomId=savedBack.roomId||roomId;if(route==='help')helpTopic=window.TidyHelp.resolve(savedBack.helpTopic);
 if(['christmas-gifts','christmas-wrap','christmas-room'].includes(route)){christmasGiftId=savedBack.christmasGiftId||'';christmasPerson=savedBack.christmasPerson||'all';}
 settingsTab=savedBack.route==='backup'?'backup':validSettingsTab(savedBack.settingsTab)?savedBack.settingsTab:'backup';
 allActiveTab=['tasks','side','library'].includes(savedBack.allActiveTab)?savedBack.allActiveTab:'tasks';tab=savedBack.tab||tab;doingTab=savedBack.doingTab||doingTab;sideTab=savedBack.sideTab||sideTab;grindSection=savedBack.grindSection||'cat';if(['saved','custom','occasional','seasonal'].includes(savedBack.libraryTab))libraryTab=savedBack.libraryTab;
 if(typeof dataView==='string'&&['day','overview','history','task-times','daybook'].includes(savedBack.dataView))dataView=savedBack.dataView;
}
// Upgrade old history entries that stored a room subtab in place of Tasks.
if(route==='room'&&tab!=='tasks'&&!savedBack?.roomTabChild){
 const restoredTab=tab;tab='tasks';const depth=rememberBackState();tab=restoredTab;
 try{window.history.pushState({tidyishBack:backState(depth+1,true)},'',window.location.href);}catch{rememberBackState();}
}else rememberBackState();
function tabs(entries,chosen,action,cls=''){return `<div class="tabs ${cls}" role="tablist">${entries.map(([id,label])=>button(esc(label),action,id,id===chosen?'active':'',`role="tab" aria-selected="${id===chosen}"`)).join('')}</div>`;}
const CARE_TASK_ICON=Object.freeze({cat:'🐈','fish-topup':'🐟','fish-outside':'🧽','fish-inside':'🐠',isopods:'🪲',plants:'🪴'}),CARE_STATE_ICON=Object.freeze({green:'✓',blue:'●',orange:'▲',red:'!',flashing:'‼'}),CARE_STATE_ORDER={green:0,blue:1,orange:2,red:3,flashing:4};
function careWarnings(){const h=dailyLogHistoryBoard();return (CARE?.rules(board)||[]).map(rule=>({rule,state:CARE.status(h,rule.id)})).filter(item=>item.state.state!=='green').sort((a,b)=>(CARE_STATE_ORDER[b.state.state]||0)-(CARE_STATE_ORDER[a.state.state]||0));}
function customWarnings(){return CW?.list(board,M.date())||[];}
function careAttentionSignature(){return careWarnings().map(({rule,state})=>`${rule.id}:${state.state}:${state.label}`).join('|');}
let openingReminderPending=false;
function showOpeningReminders(){
 if(!openingReminderPending||document.hidden||editor.open||storageError||!CW)return;
 openingReminderPending=false;
 const rows=CW.openingTasks(board,M.date()),organiser=M.organiserOpening?.(board,M.date())||[];
 if(!rows.length&&!organiser.length||!CW.claimOpening(localStorage,CW.openingKey(board,KEY),Date.now()))return;
 dialog('Task reminders', '<p class="small">Tasks you asked to be reminded about.</p>'+rows.map(t=>'<div class="row spread"><div><strong>'+esc(t.title)+'</strong><div class="small">'+esc(room(t.room)?.name||'General')+'</div></div>'+button('Open','opening-reminder-task',t.id,'ghost')+'</div>').join('')+organiser.map(r=>'<div class="row spread"><div><strong>'+esc(r.title)+'</strong><div class="small">'+esc(organiserLabels[r.kind])+'</div></div>'+button('Open','opening-reminder-organiser',r.id,'ghost')+'</div>').join(''));
}
function requestOpeningReminders(){openingReminderPending=true;showOpeningReminders();}
function customAttentionSignature(){return customWarnings().filter(item=>item.state.state!=='green').map(({task,state})=>`${task.id}:${state.state}:${state.label}`).join('|');}
function carePill(state){return `<span class="tidy-care-pill ${esc(state.state)}"><span aria-hidden="true">${CARE_STATE_ICON[state.state]||'•'}</span> ${esc(state.label)}</span>`;}
function globals(home=false){const care=careWarnings().filter(({rule})=>rule.id==='cat'||rule.id==='plants'||!CARE.RULES.some(base=>base.id===rule.id)).map(({rule,state})=>button(`<span class="warning-task-icon" aria-hidden="true">${CARE_TASK_ICON[rule.id]||'●'}</span><span class="warning-urgency-mark ${esc(state.state)}" aria-hidden="true">${CARE_STATE_ICON[state.state]||'•'}</span>`,'open-grind',rule.group,`warning-task ${esc(state.state)}`,`aria-label="${esc(rule.title)}: ${esc(state.label)}" title="${esc(rule.title)}: ${esc(state.label)}"`)).join(''),custom=customWarnings().filter(item=>item.state.state!=='green'&&['🐈','🪴'].includes(item.icon)).map(({task,state,icon})=>button(`<span class="warning-task-icon" aria-hidden="true">${icon}</span><span class="warning-urgency-mark ${esc(state.state)}" aria-hidden="true">${CARE_STATE_ICON[state.state]||'•'}</span>`,'open-warning-task',task.id,`warning-task ${esc(state.state)}`,`aria-label="${esc(task.title)}: ${esc(state.label)}" title="${esc(task.title)}: ${esc(state.label)}"`)).join(''),laundry=(F().laundry?.some(l=>M.laundryNeedsAttention(l))||F().customLaundryLoads.some(l=>M.customLaundryNeedsAttention(l)))?button(`<img src="${asset('activity-calendar/laundry.svg')}" alt=""><span class="warning-urgency-mark flashing" aria-hidden="true">!</span>`,'navigate','laundry','laundry-ready-alert warning-task','aria-label="Laundry ready for transfer" title="Laundry ready for transfer"'):'';const uniformPending=(!F().uniformPaused&&Number.isInteger(F().uniformIndex)&&F().uniformIndex>=0)||F().laundry.some(l=>l.uniformWeek&&l.step>0&&!l.complete),uniform=uniformPending?button('<img src="'+asset('laundry/uniform.webp')+'" alt=""><span class="warning-urgency-mark orange" aria-hidden="true">!</span>','navigate','laundry','uniform-warning warning-task orange','aria-label="School uniform needs attention" title="School uniform needs attention"'):'';const warnings=uniform||laundry||care||custom?`<div class="global-warning-strip" role="group" aria-label="Tasks needing attention">${uniform}${laundry}${care}${custom}</div>`:'';return `<div class="global ${home?'home-global':''}">${warnings}${button('⚙︎','navigate','settings','','aria-label="Settings"')}${button('?','context-help','','','aria-label="Help for this page" title="Help for this page"')}</div>`;}
// The six real controls sit over the user-approved navigation artwork.
const destinations=[['home','Home'],['doing','Doing Now'],['focus-hub','Focus'],['calendar','Calendar'],['data','Data'],['more','More']];
function footer(){
 const focusRoutes=['focus-hub','focus','clearway','doing-focus'],moreRoutes=['all-active','side','settings','help','backup','laundry','laundry-settings','manage','schedule','library','locations','gifts','christmas-gifts','christmas-wrap','christmas-room','grind','seasonal'];
 const activeFor=id=>id==='home'?route==='home'||route==='room':id==='focus-hub'?focusRoutes.includes(route):id==='more'?route==='more'||moreRoutes.includes(route):id===route;
 const image=asset('navigation/navigation-six-tabs-focus.webp');
 return `<nav class="footer illustrated-nav" aria-label="Main navigation"><img class="nav-illustration" src="${image}" alt="" decoding="async" onerror="this.closest('nav').classList.add('nav-image-missing')"><div class="nav-hotspots">${destinations.map(([id,label])=>button(`<span class="nav-fallback-label">${esc(label)}</span>`,'navigate',id,activeFor(id)?'active':'',`aria-label="${esc(label)}" ${activeFor(id)?'aria-current="page"':''}`)).join('')}</div></nav>`;
}
function meter(r){const m=M.mess(board,r),clean=M.cleanPercent(m),state=clean>=90?'clean':clean>=60?'lived':clean>=20?'messy':'chaos';return `<div class="fancy-meter ${state}" role="meter" aria-label="${esc(r.name)} cleanliness" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${clean}"><span class="meter-fill" style="width:${clean}%"></span><span class="meter-phrase">${esc(M.phrase(m))}</span><span class="meter-leaf" aria-hidden="true">✦</span></div>`;}

const positions={storage:[5,17.3,33,13.4],cats:[40,15.3,21,15.4],print:[63,17.3,32,13.4],penny:[5,32.4,32,17.1],hall:[40,32.4,25,17.1],bathroom:[67,32.4,29,17.1],master:[5,51,49,17.1],living:[56,51,40,17.1],kitchen:[5,69.1,48,14.2],entrance:[56,69.1,40,14.2]};
function houseKey(r){return /(?:room-)?penny-/.test(r.art)?'penny':/(?:room-)?master-/.test(r.art)?'master':r.id.replace(/^room-/,'');}
function whatDoIReadOnly(roomFilter=''){
 return button('What should I do?','what-next-open',roomFilter,'ghost what-next-trigger');
}
function openWhatNext(roomFilter=''){
 const items=REC?.rank(dailyLogHistoryBoard(),{room:roomFilter,limit:8,includeSaved:true})||[];
 const rows=items.map(row=>`<div class="new-next-row"><div class="grow"><strong>${esc(row.task.title)}</strong><div class="small">${esc(room(row.task.room)?.name||'General')} · ${esc(row.reason)} · about ${TIME.formatMinutes(row.estimated)}</div></div>${row.saved?button('Choose saved task','activate-template',row.id,'ghost'):button('Focus','recommend-focus',row.id,'ghost')+button('Doing Now','recommend-doing',row.id,'ghost')}</div>`).join('');
 dialog('What should I do?',`${button('Choose time / amount','recommend-options',roomFilter,'ghost')}${rows||'<p class="small">No suggestions available right now.</p>'}`);
}

function homeSorting(){
 const collected=CQ?.collectedTasks(board,'',true)||board.tasks.filter(t=>!t.done&&!t.archived&&String(t.generatedFrom||'').startsWith('clear-way-session:'));
 const sortRows=collected.map(t=>`<div class="tidy-utility-row"><div class="grow"><strong>${esc(t.title)}</strong><p class="small">${esc(room(t.room)?.name||'General')}</p></div>${!t._clearWayExisting&&t.title.toLowerCase().includes('near their homes')?button('Name categories','clear-categories',t.id,'ghost'):''}${t._clearWayExisting||t.children?.length?button('Open task','clear-open-task',t.id,'ghost'):button('Done','clear-finish-return',t.id,'complete')}</div>`).join('');
 return `<section class="tidy-utility-tile"><h2>Collected items to sort</h2><div class="tidy-utility-scroll">${sortRows||'<p class="small">No collected items are waiting to be put away.</p>'}</div></section>`;
}
function careHomeRows(group){const h=dailyLogHistoryBoard();return (CARE?.rules(board)||[]).filter(rule=>CARE.inGroup(rule,group)).map(rule=>{const state=CARE.status(h,rule.id);return `<span class="care-home-row"><span class="care-home-task"><span aria-hidden="true">${CARE_TASK_ICON[rule.id]||'●'}</span><span>${esc(rule.title)}</span></span>${carePill(state)}</span>`;}).join('');}
function customWarningHomeIcons(){const items=customWarnings();if(!items.length)return '';return `<section class="custom-warning-home" aria-label="Custom task warnings"><div class="custom-warning-home-list">${items.map(({task,state,icon})=>button(`<span class="custom-warning-home-icon" aria-hidden="true">${icon}</span><strong>${esc(task.title)}</strong>${carePill(state)}`,'open-warning-task',task.id,`custom-warning-home-item ${esc(state.state)}`,`aria-label="${esc(task.title)}: ${esc(state.label)}" title="${esc(task.title)}: ${esc(state.label)}"`)).join('')}</div></section>`;}
function dailyGrindTiles(){return `<section class="tidy-daily-grind"><div class="new-grind-grid">${[['laundry','Laundry','<small>Laundry cycles</small>'],['cat','Cat Tray',`<span class="care-home-status-list">${careHomeRows('cat')}</span>`],['aquatic','Fish · Isopods · Plants',`<span class="care-home-status-list">${careHomeRows('aquatic')}</span>`],['often','Little & Often','<small>Quick repeat counters</small>']].map(([key,name,content])=>button(`<strong>${esc(name)}</strong>${content}`,key==='laundry'?'navigate':'open-grind',key,'new-grind-tile new-grind-'+key)).join('')}</div></section>`;}
function quickFeedbackFor(t){const feedback=quickFeedback.get(t.id);return feedback&&feedback.until>Date.now()&&CARE.littleWins(board,t.id).some(w=>w.id===feedback.winId)?feedback:null;}
function quickGrid(){const items=board.tasks.filter(t=>t.littleOften&&!t.side&&!t.archived);return `<div class="little-often-grid">${items.map((t,index)=>{const all=CARE.littleWins(board,t.id),feedback=quickFeedbackFor(t);return `<article class="little-often-cell" style="--quick-colour:${CARE.quickColour(t,index)}">${button(`<strong>${esc(t.title)}</strong>`,'quick-tile',t.id,`little-often-tile ${feedback?'recorded':''}`,`data-completion-id="${esc(feedback?.winId||'')}" aria-label="${esc(t.title)}: ${feedback?'undo recorded completion':'record a completion'}"`)}<div class="little-often-options">${button('ⓘ','quick-info',t.id,'ghost',`aria-label="History for ${esc(t.title)}" title="History" data-completion-id="${esc(all[0]?.id||'')}"`)}${button('🔧','quick-options',t.id,'ghost',`aria-label="Options for ${esc(t.title)}" title="Options"`)}</div></article>`;}).join('')||'<p>Make your first quick task below.</p>'}</div>`;}
function quickTile(el){const id=el.dataset.id,undoId=el.dataset.completionId;if(undoId){if(change(b=>{if(!CARE.littleUndo(b,id,undoId))throw Error('That completion is no longer available. No other completion was removed.');},{redraw:false})){if(quickFeedback.get(id)?.winId===undoId)quickFeedback.delete(id);render();}return;}
 let recorded;if(!change(b=>{recorded=CARE.littleOften(b,id,M.uid);},{redraw:false}))return;const entry={winId:recorded.id,until:Date.now()+1800};quickFeedback.set(id,entry);render();setTimeout(()=>{if(quickFeedback.get(id)!==entry)return;quickFeedback.delete(id);if(route==='grind'&&grindSection==='often'){const tile=[...app.querySelectorAll('[data-action="quick-tile"]')].find(b=>b.dataset.id===id&&b.dataset.completionId===entry.winId);if(tile){tile.dataset.completionId='';tile.classList.remove('recorded');tile.setAttribute('aria-label',`${task(id)?.title||'Task'}: record a completion`);}}},1800);}
function careEditor(id=''){
 const r=id?CARE.rule(id,board):null;if(id&&!r)throw Error('Care task no longer exists.');
 const category=CARE.GROUPS.some(([key])=>key===grindSection)?grindSection:'custom',categoryField=select('Category','group',CARE.GROUPS,r?.group||category);
 const customMode=!r||r.type==='interval';
 const options=[['daily','Daily'],['weekly','Weekly'],['every-two','Weekly · overdue stages every 2 days'],['monthly','Monthly'],['plants','Plants · every 6 days'],['interval','Custom reminder (days)']];
 const due=r?.intervalDays??({daily:1,weekly:7,'every-two':7,monthly:30,plants:6}[r?.type]||7),step=r?.escalationDays??({monthly:7,'every-two':2}[r?.type]||1);
 dialog(r?'Edit care task':'Add custom care task','<p class="small">Care definitions and reminder preferences are stored in this browser. Completion history can sync with your household.</p>'+field('Task name','title',r?.title||'','text','required maxlength="140"')+categoryField+select('Reminder interval','type',options,r?.type||'interval')+ '<fieldset data-care-custom-days'+(customMode?'':' hidden disabled')+'><legend>Custom reminder days</legend>'+field('First due after (days)','intervalDays',due,'number','min="1" max="365" step="1" required')+field('Days between urgency levels','escalationDays',step,'number','min="1" max="365" step="1" required')+'<p class="small">Due now (blue), then orange, red and highest urgency at each interval.</p></fieldset>'+field('Optional reminder message','warning',r?.warning||'','text','maxlength="200"'),fd=>{const values=Object.fromEntries(fd);if(change(b=>CARE.saveRule(b,id,values,M.uid),{sync:id==='cat'&&!!CARE.catTask(board)}))closeDialog(true);},{saveLabel:r?'Save changes':'Add care task'});
}

function quickHistory(id){
 const t=task(id);if(!t?.littleOften)return;const records=CARE.littleWins(board,id);
 dialog(t.title+' · history',`<p><strong>${records.length} completion${records.length===1?'':'s'}</strong></p>`+records.map(w=>'<div class="row spread quick-history-row"><span>'+esc(Number.isFinite(Date.parse(w.at))?new Date(w.at).toLocaleString('en-GB'):'Date not recorded')+(w.person?' · '+esc(w.person):'')+'</span>'+button('Undo','quick-history-undo',id,'ghost','data-completion-id="'+esc(w.id)+'" aria-label="Undo this completion"')+'</div>').join('')+(records.length?'':'<p>No completions recorded.</p>'));
}
function quickEditor(id=''){
 const t=id?task(id):null;if(id&&(!t?.littleOften||t.archived))throw Error('Quick task no longer available.');
 const options=[['','Automatic'],...CARE.QUICK_COLOURS.map(([key,name])=>[key,name])];
 dialog(t?'Edit Little & Often':'Add Little & Often',field('Task name','title',t?.title||'','text','required maxlength="150"')+select('Room','room',[['','General'],...rooms().map(r=>[r.id,r.name])],t?.room||'')+select('Colour','colour',options,t?.quickColour||''),fd=>{
  const title=String(fd.get('title')||'').trim(),targetRoom=String(fd.get('room')||''),colour=String(fd.get('colour')||'');
  if(!title||title.length>150||targetRoom&&!rooms().some(r=>r.id===targetRoom)||!options.some(([key])=>key===colour))throw Error('Check the name, room and colour.');
  if(pendingExternal)throw Error('Tasks changed. Reopen the editor.');
  if(change(b=>{if(id){const x=b.tasks.find(x=>x.id===id&&x.littleOften&&!x.archived);if(!x)throw Error('Quick task no longer available.');x.title=title;x.room=targetRoom;if(colour)x.quickColour=colour;else delete x.quickColour;}else M.add(b,M.task({title,room:targetRoom,littleOften:true,taskType:'little-often',messImpact:'none',...(colour?{quickColour:colour}:{})}));}))closeDialog(true);
 },{saveLabel:t?'Save changes':'Add quick task'});
}
function quickOptions(id){const t=task(id);if(!t?.littleOften||t.archived)return;dialog(t.title,button('Edit','quick-edit',id,'wide')+button('History','quick-info',id,'wide ghost')+button('Delete','quick-delete',id,'wide ghost'));}
function removeCareDefinition(id){const t=CARE.rule(id,board);if(!t||CARE.RULES.some(r=>r.id===id))return;confirmDialog('Delete custom care task?',`Remove “${t.title}” from this device's care list? All recorded completions and points are kept.`,()=>change(b=>CARE.removeRule(b,id),{sync:false}),'Delete');}

function careHistoryRows(id=''){
 const records=CARE.history(dailyLogHistoryBoard(),id);
 return records.length?records.map(w=>'<div class="row spread"><strong>'+esc(w.title||'Care task')+'</strong><span class="small">'+esc((w._dailyLogCorrectedDate||w._effectiveDate)?dateLabel(w._dailyLogCorrectedDate||w._effectiveDate)+' (edited)':Number.isFinite(Date.parse(w.at))?new Date(w.at).toLocaleString('en-GB'):'Date not recorded')+(w.person?' · '+esc(w.person):'')+'</span></div>').join(''):'<p class="small">No completions recorded.</p>';
}
function careLibrarySection(){
 const rows=CARE.rules(board).filter(r=>!CARE.RULES.some(base=>base.id===r.id));
 return card('<h3>Custom care tasks</h3>'+rows.map(r=>'<div class="management-row"><div class="management-copy"><strong>'+esc(r.title)+'</strong><p class="small">'+esc(CARE.GROUPS.find(([id])=>id===r.group)?.[1]||'Other care')+'</p></div><div class="management-actions">'+button('Edit','care-edit',r.id,'ghost')+button('Delete','care-delete',r.id,'ghost')+'</div>'+detail('Completion history',careHistoryRows(r.id))+'</div>').join('')+(rows.length?'':'<p class="small">No custom care tasks yet.</p>')+button('＋ Add custom care task','care-add','','wide ghost'));
}
function dailyGrindPage(){
 const nav=tabs([['care','All'],...(grindSection==='aquatic'?[['aquatic','Other pets & plants']]:[]),...CARE.GROUPS,['history','Care history'],['often','Little & Often']],grindSection,'open-grind','care-category-tabs');
 if(grindSection==='often')return `<section class="new-grind-page little-often-page"><h2>Little & Often</h2>${nav}${quickGrid()}${button('＋ Add Little & Often','quick-add','','primary')}${button('Back to home','navigate','home','ghost')}</section>`;
 if(grindSection==='history')return '<section class="new-grind-page"><h2>Care history</h2>'+nav+card(careHistoryRows())+button('Back to home','navigate','home','ghost')+'</section>';
 const h=dailyLogHistoryBoard(),rows=(CARE?.rules(board)||[]).filter(r=>CARE.inGroup(r,grindSection));
 return `<section class="new-grind-page"><h2>${grindSection==='aquatic'?'Fish · Isopods · Plants':CARE.GROUPS.find(([id])=>id===grindSection)?.[1]||'Pet & plant care'}</h2>${nav}<div class="tidy-care-list compact-care-list">${rows.map(r=>{const state=CARE.status(h,r.id),previous=CARE.wins(h,r.id);
 const catTask=r.id==='cat'?CARE.catTask(board):null,selected=r.id==='cat'?(catTask?catTask.doing&&!catTask.done:CARE.legacyCatPending(board)):CARE.doingSelected(board,r.id);
 return `<article class="tidy-care-card compact-care-card"><div class="row spread"><strong>${esc(r.title)}</strong>${carePill(state)}</div><div class="small">${state.days===null?'No completion recorded':state.days+' day'+(state.days===1?'':'s')+' since last done'} · ${previous.length} completion${previous.length===1?'':'s'}</div>${state.warning&&state.state!=='green'?`<p>${esc(state.warning)}</p>`:''}<div class="row">${catTask?.done?button('Do again','cat-tray-reopen','cat','ghost'):button('I did a thing!','care-done',r.id,'complete')}${previous.length?button('Undo last','care-undo',r.id,'ghost',`data-completion-id="${esc(previous[0].id)}"`):''}${button('Edit','care-edit',r.id,'ghost')}${CARE.RULES.some(base=>base.id===r.id)?'':button('Delete','care-delete',r.id,'ghost')}${r.id==='cat'?button(selected?'Not on it':'Add to Doing Now','cat-tray-select',r.id,'ghost',`aria-pressed="${selected}" aria-label="${selected?'Remove from':'Add to'} Doing Now: ${esc(r.title)}"`)+button('Timer','cat-tray-timer','cat','ghost')+button('Add to Focus','cat-tray-focus','cat','ghost')+(catTask?button('Task Data','data-open-task',catTask.id,'ghost'):''):button(selected?'Not on it':'Add to Doing Now','care-doing-select',r.id,'ghost',`aria-pressed="${selected}"`)}</div>${detail('Completion history',careHistoryRows(r.id))}</article>`;}).join('')}</div>${button('＋ Add custom care task','care-add','','primary')}${button('Back to home','navigate','home','ghost')}</section>`;
}
function voiceCapture(){const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 dialog('Speak a side task',`<p class="small">${Recognition?'Tap Start listening and speak naturally.':'Speech recognition is unavailable in this browser. You can type instead.'} Review the words before saving.</p><div class="row">${Recognition?button('🎙 Start listening','voice-listen','','primary'):''}<span id="voice-status" role="status" aria-live="polite"></span></div>${field('Side task or homeless item','voiceTitle','','text','required maxlength="180" placeholder="Find a home for spare cables"')}${select('Save as','voiceType',[['side','Side task'],['homeless','Homeless item']],'side')}`,fd=>{
 const title=String(fd.get('voiceTitle')||'').trim().replace(/^add (?:a )?(?:sidequest|side task)\s*[:,-]?\s*/i,'').replace(/^these?\s+/i,'');if(!title)throw Error('Say or type what you want to capture.');const isHomeless=fd.get('voiceType')==='homeless';
 if(change(b=>{if(isHomeless)b.features.items.unshift({id:M.uid(),kind:'homeless',text:title,location:route==='room'?roomId:''});else M.add(b,M.task({room:route==='room'?roomId:'',title,side:true,sideKind:'organisation',doing:false}));})){closeDialog(true);notice('Saved '+(isHomeless?'homeless item':'Side task')+'. You can carry on cleaning.');}
 },{saveLabel:'Save and return'});
}
function beginVoiceListening(){const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Recognition){notice('Speech recognition is unavailable. Type the Side task instead.');return;}try{const rec=new Recognition();rec.lang='en-GB';rec.interimResults=false;rec.maxAlternatives=1;const label=editor.querySelector('#voice-status');if(label)label.textContent='Listening…';rec.onresult=e=>{const value=String(e.results[0][0].transcript||'');const input=editor.querySelector('[name="voiceTitle"]');if(input){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}if(label)label.textContent='Heard. Check the words before saving.';};rec.onerror=e=>{if(label)label.textContent='Microphone: '+e.error+'. Try typing.';};rec.onend=()=>{if(label&&label.textContent==='Listening…')label.textContent='Stopped listening.';};rec.start();dialogCleanup=()=>rec.abort();}catch(e){notice('Microphone is not available: '+e.message);}}
function home(){const catSelection=F().catTrayDoingNow;
const activeCatTray=!CARE.catTask(board)&&typeof catSelection==='string'&&!CARE.wins(board,'cat').some(w=>w.id===catSelection);
const body=`<div class="house"><div class="house-canvas"><img src="${asset('house.png')}" alt="Tidy-ish illustrated house with named rooms" fetchpriority="high">${rooms().map(r=>{const p=positions[houseKey(r)];if(!p)return '';const m=M.mess(board,r);return button(`<span class="home-meter"><span class="home-meter-fill" style="width:${M.cleanPercent(m)}%"></span><span class="phrase">${esc(M.phrase(m))}</span></span>`,'room',r.id,'house-hit',`style="left:${p[0]}%;top:${p[1]}%;width:${p[2]}%;height:${p[3]}%" aria-label="Open ${esc(r.name)}. Cleanliness ${Math.round(M.cleanPercent(m))} percent"`)}).join('')}</div></div>`;
return body+`<div class="padded"><div class="meter-label">${esc(M.phrase(M.householdMess(board)))}</div><div class="home-links">${button('Extra rooms','extra')}${button('All rooms','all-rooms')}</div>${cleaningClockPanel()}${seasonalHomeSection()}${homeOccasionalReminders()}${whatDoIReadOnly()}${dailyGrindTiles()}${customWarningHomeIcons()}${homeSorting()}${button(`Doing Now · ${M.doing(board).filter(t=>!t.done).length+Number(activeCatTray)}`,'navigate','doing','wide')}${card(`${totalPoints()} points · ${F().wins.length+(F().taskDataArchives||[]).filter(a=>a.kind==='completion').reduce((n,a)=>n+(Number(a.count)||0),0)} completed`,'small')}</div>`;}
function cleaningClockState(){const row=M.cleaningActive(board);return row?row.id+':'+row.state:'idle';}
function cleaningClockPanel(){
 const row=M.cleaningActive(board),state=row?.state||'idle';
 const controls=state==='idle'?button('Clock in','cleaning-start','','primary'):button(state==='running'?'Pause':'Resume',state==='running'?'cleaning-pause':'cleaning-resume','','ghost')+button('Clock out','cleaning-finish','','primary');
 return card(`<h2>Cleaning timer</h2><p data-cleaning-state="${esc(cleaningClockState())}">${state==='idle'?'Ready to clock in':state==='paused'?'Paused':'Clocked in'} · <strong data-cleaning-clock>${TIME.format(M.cleaningElapsed(row,Date.now()))}</strong></p><div class="row">${controls}</div>`,'cleaning-clock');
}
function cleaningClockTop(){
 const row=M.cleaningActive(board);if(!row)return '';const paused=row.state==='paused';
 return `<div class="cleaning-clock-top" data-cleaning-top data-cleaning-state="${esc(cleaningClockState())}" role="group" aria-label="Overall cleaning timer"><div class="cleaning-clock-readout"><span>Cleaning${paused?' · Paused':''}</span><strong data-cleaning-clock>${TIME.format(M.cleaningElapsed(row,Date.now()))}</strong></div><div class="cleaning-clock-actions">${button(paused?'Resume':'Pause',paused?'cleaning-resume':'cleaning-pause','','ghost','aria-label="'+(paused?'Resume':'Pause')+' cleaning timer"')}${button('Clock out','cleaning-finish','','primary','aria-label="Clock out of cleaning timer"')}</div></div>`;
}
// Both rendered controls are projections of the same saved cleaning session.
function reconcileCleaningDisplays(){
 const state=cleaningClockState(),row=M.cleaningActive(board);
 const panel=$('.card.cleaning-clock'),top=$('[data-cleaning-top]'),homeTop=$('[data-cleaning-home-top]');
 if(panel&&panel.querySelector('[data-cleaning-state]')?.dataset.cleaningState!==state)panel.outerHTML=cleaningClockPanel();
 if(!row){if(homeTop)homeTop.outerHTML=globals(true);else top?.remove();return;}
 if(top){if(top.dataset.cleaningState!==state)top.outerHTML=cleaningClockTop();return;}
 // Repair a missing strip without replacing an open form or room content.
 if(route==='home'){
  const globalsNode=homeTop||$('.home-global');
  if(globalsNode)globalsNode.outerHTML='<header class="top cleaning-home-top" data-cleaning-home-top>'+globals(true)+cleaningClockTop()+'</header>';
 }else{const header=$('header.top');if(header)header.insertAdjacentHTML('beforeend',cleaningClockTop());}
}
let cleaningFailedExpiry='';
function expireCleaningClock(now){
 const row=M.cleaningActive(board);if(!row||now<M.cleaningDeadline(row)||cleaningFailedExpiry===row.id)return false;
 try{const next=M.clone(board);if(!M.cleaningExpire(next,now))return false;persist(next);cleaningFailedExpiry='';notice('Forgotten cleaning session saved.');return true;}
 catch(error){cleaningFailedExpiry=row.id;notice(error.message||'Could not save cleaning time. Reload to retry.');return false;}
}
function startCleaningClock(){
 dialog('Clock in',`<p>Enter any cleaning time already spent since the start of this cleaning day (03:00 UK). It will be included in this cleaning clock.</p><p class="small">Task timers still record task time for personal estimates and Task Data. Time from an overlapping task timer is not added again to cleaning time.</p>${field('Time already spent','alreadySpentMinutes','0','number','id="cleaning-elapsed-minutes" inputmode="decimal" min="0" step="0.1"')}`,fd=>{
  if(editor.querySelector('#cleaning-elapsed-minutes')?.validity?.badInput)throw Error('Enter elapsed time in minutes as a non-negative number.');
  const alreadySpentMs=Math.round((TIME.durationMinutes(fd.get('alreadySpentMinutesHours'),fd.get('alreadySpentMinutes'))??0)*60000);
  actCleaningClock('start',alreadySpentMs);closeDialog(true);
 },{saveLabel:'Clock in'});
}

// Remember the most recently used active Focus within this clock session.
// Keep only one small, account/household-scoped device-local preference.
let clockOutFocusMemory=null;
function clockOutScope(){const state=F().browserSync||{};return JSON.stringify([state.project||'',state.house||'',TIME.ownerOf(board)]);}
function rememberClockOutFocus(){
 const active=M.cleaningActive(board),focus=Q?.get?.();
 if(!active||!['focus','doing-focus'].includes(route)||focus?.phase!=='active')return;
 const value={id:active.id,scope:clockOutScope(),focus:{phase:'active',scope:focus.scope,room:focus.room,startedIds:[...new Set(focus.startedIds||[])]}};
 const serialized=JSON.stringify(value);
 if(JSON.stringify(clockOutFocusMemory)===serialized)return;
 clockOutFocusMemory=value;
 try{localStorage.setItem(KEY+'-clock-out-focus',serialized);}catch{}
}
function clockOutFocus(){
 const active=M.cleaningActive(board);if(!active)return null;
 rememberClockOutFocus();
 let saved=clockOutFocusMemory;
 if(!saved||saved.id!==active.id||saved.scope!==clockOutScope())try{saved=JSON.parse(localStorage.getItem(KEY+'-clock-out-focus')||'null');}catch{saved=null;}
 return saved?.id===active.id&&saved.scope===clockOutScope()?saved.focus:null;
}
function ukTimeInput(ms){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms);
 return (parts.find(p=>p.type==='hour')?.value||'00')+':'+(parts.find(p=>p.type==='minute')?.value||'00');
}
function parseUkSessionTime(hhmm,sessionStartMs){
 const m=/^(\d{2}):(\d{2})$/.exec(String(hhmm||'').trim());
 if(!m)throw Error('Enter a valid time (HH:MM).');
 const h=Number(m[1]),min=Number(m[2]);
 if(h>23||min>59)throw Error('Enter a valid time (HH:MM).');
 const start=M.cleaningWindowStart(sessionStartMs),end=M.cleaningDeadline({startedAt:sessionStartMs});
 const base=new Date(start);
 const candidate=Date.UTC(base.getUTCFullYear(),base.getUTCMonth(),base.getUTCDate()+(h<3?1:0),h,min,0,0);
 // Adjust for Europe/London offset (BST/GMT) by matching formatted UK time
 for(const offset of [-3600000,0,3600000]){
  const t=candidate+offset;
  if(t>=start&&t<end&&ukTimeInput(t)===`${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')}`)return t;
 }
 throw Error('Time must be within the same cleaning day (03:00–02:59 UK).');
}
function ukTimeSelects(prefix,label,ms){
 const [hh,mm]=ukTimeInput(ms).split(':');
 const opts=(max,sel)=>Array.from({length:max},(_,i)=>{const v=String(i).padStart(2,'0');return `<option value="${v}"${v===sel?' selected':''}>${v}</option>`;}).join('');
 return `<fieldset class="clock-time-group"><legend>${esc(label)}</legend><div class="clock-time-selects"><select name="${prefix}Hour" aria-label="${esc(label)} hour">${opts(24,hh)}</select><span aria-hidden="true">:</span><select name="${prefix}Min" aria-label="${esc(label)} minute">${opts(60,mm)}</select></div></fieldset>`;
}
function readUkTimeSelects(fd,prefix,sessionStartMs){
 return parseUkSessionTime(`${fd.get(prefix+'Hour')}:${fd.get(prefix+'Min')}`,sessionStartMs);
}
function startCleaningClockOut(){
 const row=M.cleaningActive(board),at=Date.now(),TD=window.TidyTaskData;
 if(!row)return;
 if(at>=M.cleaningDeadline(row)){actCleaningClock('finish');return;}
 if(!TD?.finishClockOut){notice('Task Data is unavailable. Reload before clocking out.');return;}
 const signature=JSON.stringify(row),binding=clockOutScope(),ordered=TD.clockOutRoomOrder(board,clockOutFocus());
 const fields=ordered.map((r,i)=>`<div class="clock-out-room"><label class="check"><input type="checkbox" name="clockOutRoom" value="${esc(r.id)}" data-clock-out-room="${i}"> ${esc(r.name)}</label><label class="field" data-clock-out-lines="${i}" hidden>Extra tasks in ${esc(r.name)} (one per line)<textarea name="clockOutTitles${i}" rows="3" maxlength="7500" disabled></textarea></label></div>`).join('');
 dialog('Clock out',`<p><strong>${esc(TIME.format(M.cleaningElapsed(row,at)))}</strong> cleaning time</p><div class="clock-out-times">${ukTimeSelects('clockIn','Clock in',row.startedAt)}${ukTimeSelects('clockOut','Clock out',at)}</div><h3>Add extra tasks completed not on the list</h3><p class="small">Optional. Tick the rooms cleaned, then enter one task per line. Each is recorded once, without a measured timer sample.</p><div class="clock-out-rooms">${fields}</div><p class="small">Clock out and save to confirm. Cancel keeps the clock as it was.</p>`,fd=>{
  if(pendingExternal||clockOutScope()!==binding||JSON.stringify(M.cleaningActive(board))!==signature||Date.now()>=M.cleaningDeadline(row))throw Error('Cleaning session or household changed. Reopen Clock out. Nothing saved.');
  const startedAt=readUkTimeSelects(fd,'clockIn',row.startedAt),clockOutAt=readUkTimeSelects(fd,'clockOut',row.startedAt);
  if(clockOutAt<startedAt)throw Error('Clock out time must be after clock in time.');
  const chosen=new Set(fd.getAll('clockOutRoom')),entries=ordered.flatMap((r,i)=>chosen.has(r.id)?[{roomId:r.id,titles:fd.get('clockOutTitles'+i)}]:[]);
  if(chosen.size!==entries.length)throw Error('Room selection changed. Reopen Clock out.');
  let count=0;
  if(change(b=>{count=TD.finishClockOut(b,{sessionId:row.id,at:clockOutAt,startedAt,entries},M).length;})){
   cleaningFailedExpiry='';closeDialog(true);reconcileCleaningDisplays();notice(count?'Clocked out · '+count+' extra tasks recorded.':'Clocked out.');
  }
 },{saveLabel:'Clock out and save'});
 for(const input of editor.querySelectorAll('[data-clock-out-room]'))input.addEventListener('change',()=>{
  const label=editor.querySelector('[data-clock-out-lines="'+input.dataset.clockOutRoom+'"]');
  if(label){label.hidden=!input.checked;label.querySelector('textarea').disabled=!input.checked;}
 });
}

function actCleaningClock(action,alreadySpentMs=0){
 const now=Date.now(),row=M.cleaningActive(board);
 if(row&&now>=M.cleaningDeadline(row)){cleaningFailedExpiry='';if(expireCleaningClock(now))render();return;}
 const next=M.clone(board);M.cleaningAction(next,action,now,{alreadySpentMs});persist(next);cleaningFailedExpiry='';reconcileCleaningDisplays();render();
}
function totalPoints(){return F().wins.reduce((n,w)=>n+(w.points??1),0)+F().completionSummaries.reduce((n,w)=>n+w.count,0)+(F().taskDataArchives||[]).filter(a=>a.kind==='completion').reduce((n,a)=>n+(Number(a.points)||0),0);}
function roomScene(r,showProgress=false){const m=M.mess(board,r),state=m>=100?3:m>=5/14*100?2:m>0?1:0,key=houseKey(r)==='storage'?'craft':houseKey(r),suffix=['spotless','clean','messy','disaster'][state];const known=['craft','cats','print','penny','hall','bathroom','master','living','kitchen','entrance'].includes(key);const catArt={spotless:'tidyish-catroom-spotless-open-trays.png',clean:'tidyish-catroom-clean-open-trays.png',messy:'tidyish-catroom-messy-open-trays.png',disaster:'tidyish-catroom-disaster-open-trays.png'};const file=key==='cats'?`room-art/${catArt[suffix]}`:known?`room-art/room-${key==='hall'?'main-landing':key}-${suffix}.${key==='penny'&&state===0?'jpg':'png'}`:r.art;const staticLiving=key==='living',guardianArt=staticLiving?asset(`sprites/living-room/still-${suffix}.webp`):asset(`sprites/${key}-states.webp`),christmas=typeof seasonalTheme!=='undefined'&&seasonalTheme?.resolve(board,M.date(),seasonalDisplay)?.key==='christmas',tree=christmas&&['living','master','penny','bathroom'].includes(key)?`<img class="seasonal-room-tree seasonal-room-tree-${key}" src="${asset('seasonal/christmas/tree.webp')}" alt="" aria-hidden="true" loading="lazy">`:'';return `<div class="room-scene"><img src="${asset(file)}" alt="${esc(r.name)} · ${esc(M.phrase(m))}" loading="lazy">${tree}${known?button('<span class="guardian-speech" aria-hidden="true"></span>','creature-react',r.id,`guardian guardian-tap${staticLiving?' guardian-static':''}${christmas?' christmas-costume':''}`,`data-state="${state}" style="background-image:url('${guardianArt}')" aria-label="Tap ${esc(r.name)} creature for a reaction to the room's mess level"`):''}</div>${showProgress?roomProgressMeter(r):meter(r)}`;}

function pausedTaskRows(forRoute=route,forRoom=roomId,forTab=tab){
 const seasonal=forRoute==='doing'&&['doing','seasonal'].includes(doingTab)?new Set((SW?.activeGroups(board,M.date(),{includePaused:true})||[]).flatMap(g=>g.tasks.map(t=>t.id))):null;
 return board.tasks.filter(t=>!t.archived&&!OCC?.suppressedDefault?.(t)&&M.paused(t)&&(!isRoomScheduled(t)||OCC.added(t)||seasonal?.has(t.id))&&(
  forRoute==='doing'?(doingTab==='attention'?t.needsDone===true:t.doing&&(doingTab==='seasonal'?seasonal?.has(t.id):!seasonal?.has(t.id))):
  forRoute==='room'?t.room===forRoom&&(forTab==='side'?t.side&&(sideTab==='all'||t.sideKind===sideTab):forTab==='tasks'&&!t.side):
  forRoute==='side'&&t.side&&(sideTab==='all'||t.sideKind===sideTab)));
}
function pausedTaskSection(forRoute=route,forRoom=roomId,forTab=tab){
 const rows=pausedTaskRows(forRoute,forRoom,forTab);
 if(!rows.length)return '';
 return '<section class="paused-task-section">'+detail('Paused tasks ('+rows.length+')',rows.map(t=>`<article class="task paused-task-row"><div class="paused-task-info"><strong>${esc(t.title)}</strong><span class="small">${esc(t.pauseUntil?'Paused until '+t.pauseUntil:'Paused until resumed')}${t.doing?' · Kept in Doing Now':''}</span></div>${button('Resume','resume-paused-task',t.id,'ghost','aria-label="Resume '+esc(t.title)+'"')}</article>`).join(''))+'</section>';
}
function resumePausedTask(id){
 if(typeof pendingExternal!=='undefined'&&pendingExternal)throw Error('Tasks changed on another device. Close and reopen this list.');
 const t=task(id);if(!t||!M.paused(t))return false;
 const ok=change(b=>{const current=b.tasks.find(x=>x.id===id);if(!current||!M.paused(current))throw Error('This task is no longer paused.');current.paused=false;current.pauseUntil='';});
 if(ok){if(editor.open)closeDialog(true);notice('Task resumed.');}return ok;
}
function chooseDoingTasks(){
 const choices=board.tasks.filter(t=>!t.done&&!OCC?.suppressedDefault?.(t)&&!M.paused(t)&&(!isRoomScheduled(t)||OCC.added(t))),offered=new Map(choices.map(t=>[t.id,!!t.doing]));
 dialog('Choose tasks',choices.map(t=>check(t.title,'task',t.doing,`value="${esc(t.id)}"`)).join('')||'<p>Add a task in a room or Doing Now first.</p>',fd=>{
  const ids=new Set(fd.getAll('task'));
  if(typeof pendingExternal!=='undefined'&&pendingExternal)throw Error('Tasks changed on another device. Close and reopen this list.');
  const edits=board.tasks.filter(t=>offered.has(t.id)&&!t.done&&!M.paused(t)&&ids.has(t.id)!==offered.get(t.id)&&ids.has(t.id)!==!!t.doing);
  if(!edits.length){closeDialog(true);return;}
  if(change(b=>{for(const t of edits){const current=b.tasks.find(x=>x.id===t.id);if(current&&!current.done&&!M.paused(current)&&!!current.doing!==ids.has(t.id))M.select(b,current.id,ids.has(t.id));}}))closeDialog(true);
 },{saveLabel:'Done'});
}

function chooseDoingTasksAndCare(){
 const eligible=t=>!t.archived&&!t.householdDeleted&&!t.mergedInto&&!t.littleOften&&!t.done&&!OCC?.suppressedDefault?.(t)&&!M.paused(t)&&(!isRoomScheduled(t)||OCC.added(t))&&t!==CARE.catTask(board);
 const choices=board.tasks.filter(eligible),offered=new Map(choices.map(t=>[t.id,!!t.doing]));
 const care=CARE.rules(board),careOffered=new Map(care.map(r=>[r.id,r.id==='cat'?(CARE.catTask(board)?!!CARE.catTask(board).doing&&!CARE.catTask(board).done:CARE.legacyCatPending(board)):CARE.doingSelected(board,r.id)]));
 const label=t=>t.title+' · '+(room(t.room)?.name||'Homeless');
 dialog('Choose tasks',choices.map(t=>check(label(t),'task',t.doing,`value="${esc(t.id)}"`)).join('')+'<h3>Pet & plant care</h3>'+care.map(r=>check(r.title,'care',careOffered.get(r.id),`value="${esc(r.id)}"`)).join(''),fd=>{
  if(typeof pendingExternal!=='undefined'&&pendingExternal)throw Error('Tasks changed on another device. Close and reopen this list.');
  const ids=new Set(fd.getAll('task')),careIds=new Set(fd.getAll('care'));
  const edits=board.tasks.filter(t=>eligible(t)&&offered.has(t.id)&&ids.has(t.id)!==offered.get(t.id)&&ids.has(t.id)!==!!t.doing);
  const careEdits=CARE.rules(board).filter(r=>careOffered.has(r.id)&&careIds.has(r.id)!==careOffered.get(r.id));
  if(!edits.length&&!careEdits.length){closeDialog(true);return;}
  if(change(b=>{for(const t of edits){const current=b.tasks.find(x=>x.id===t.id);if(current&&!current.done&&!M.paused(current)&&!!current.doing!==ids.has(t.id))M.select(b,current.id,ids.has(t.id));}
   for(const r of careEdits){const on=careIds.has(r.id);if(r.id==='cat'){if(on)CARE.prepareCatTask(b,M,{select:true,reopen:true});else{const t=CARE.catTask(b);if(t)M.select(b,t.id,false);delete b.features.catTrayDoingNow;}}else CARE.selectDoing(b,r.id,on);}
  }))closeDialog(true);
 },{saveLabel:'Done'});
}

function needsDoneChoices(){
 const eligible=t=>!t.archived&&!t.done&&!OCC?.suppressedDefault?.(t)&&(!isRoomScheduled(t)||OCC.added(t));
 const choices=board.tasks.filter(eligible),offered=new Map(choices.map(t=>[t.id,t.needsDone===true]));
 const label=t=>t.title+' · '+(room(t.room)?.name||'No room');
 dialog('Choose Needs Done tasks',choices.map(t=>check(label(t),'task',t.needsDone===true,`value="${esc(t.id)}"`)).join('')||'<p>No active tasks to choose.</p>',fd=>{
  if(pendingExternal)throw Error('Tasks changed on another device. Reopen this list.');
  const selected=new Set(fd.getAll('task'));
  const edits=board.tasks.filter(t=>eligible(t)&&offered.has(t.id)&&selected.has(t.id)!==offered.get(t.id)&&selected.has(t.id)!==(t.needsDone===true));
  if(!edits.length){closeDialog(true);return;}
  if(change(b=>{for(const t of edits){const current=b.tasks.find(x=>x.id===t.id);if(current&&eligible(current))current.needsDone=selected.has(t.id);}}))closeDialog(true);
 },{saveLabel:'Done'});
}
function reviewTaskCleanup(dataOnly=false){
 const C=window.TidyTaskCleanup;if(!C)return notice('Task cleanup is unavailable.');
 const groups=C.groups(board),safe=groups.filter(g=>!g.reason);
 const keepField=g=>'keepTask-'+safe.indexOf(g);
 const scheduled=dataOnly?[]:board.tasks.filter(t=>OCAL.eligible(t)&&!OCC.isSeasonal(t)&&OCC.reminderDate(t));
 // Legacy condition-based sources are already excluded by OCAL.eligible.
 // Do not infer additional owner calendar choices from their names.
 const calendarRows=scheduled.map(t=>check(t.title+' · '+(room(t.room)?.name||'General')+' · '+OCC.reminderDate(t),'excludeCalendar',false,`value="${esc(t.id)}"`)).join('');
 const calendarSignature=JSON.stringify(scheduled);

 const renderGroup=g=>{
  const choices=C.keepChoices(board,g),choice=choices.length>1?select('Keep this task',keepField(g),choices.map(t=>[t.id,t.title+(t.done?' · completed':' · active')]),g.keep.id):'<strong>Keep: '+esc(g.keep.title)+'</strong>';
  return '<section class="card">'+choice+'<p class="small">'+esc(room(g.keep.room)?.name||'General')+' · '+(g.others.length+1)+' copies · '+g.count+' completion records</p><ul>'+[g.keep,...g.others].map(t=>'<li>'+esc(t.title)+'</li>').join('')+'</ul>'+(g.reason?'<p>'+esc(g.reason)+'</p>':check(g.suggested?'Yes, these are the same task':'Merge into one task','mergeGroup',!dataOnly&&!g.suggested,`value="${esc(g.key)}"`))+'</section>';
 };
 const exact=groups.filter(g=>!g.suggested),suggested=groups.filter(g=>g.suggested);
 const rows=(exact.length?'<h2>Matching tasks</h2>'+exact.map(renderGroup).join(''):'')+(suggested.length?'<h2>Possible matches</h2><p class="small">Different wording or spelling. Tick only groups that really are the same job.</p>'+suggested.map(renderGroup).join(''):'');
 dialog(dataOnly?'Review duplicate tasks':'Review task cleanup','<p class="small">Matches are checked across all rooms, but only tasks in the same room can merge. Original completions, times and points are kept. Choose the task to retain, then tick the group.</p>'+(rows||'<p>No same-room duplicates found.</p>')+(dataOnly?'':'<h2>Remove from Calendar</h2>'+(calendarRows||'<p>No eligible maintenance dates.</p>')),fd=>{
  if(pendingExternal)throw Error('Tasks changed. Reopen cleanup.');
  const chosen=new Set(fd.getAll('mergeGroup')),selected=safe.filter(g=>chosen.has(g.key)).map(g=>({key:g.key,signature:g.signature,approved:g.suggested===true,keepId:String(fd.get(keepField(g))||g.keep.id)}));
  const excluded=new Set(dataOnly?[]:fd.getAll('excludeCalendar'));
  if(!selected.length&&!excluded.size){closeDialog(true);return;}
  if(change(b=>{
   if(!dataOnly&&JSON.stringify(b.tasks.filter(t=>OCAL.eligible(t)&&!OCC.isSeasonal(t)&&OCC.reminderDate(t)))!==calendarSignature)throw Error('Calendar changed. Reopen cleanup.');
   C.apply(b,selected);
   for(const t of b.tasks)if(excluded.has(t.id)){
    const target=t.mergedInto?b.tasks.find(x=>x.id===t.mergedInto):t;
    if(target&&!target.archived)target.calendarExcluded=true;
   }
  })){closeDialog(true);notice(selected.length+' task groups merged'+(dataOnly?'':'; '+excluded.size+' calendar selections removed')+'. History retained.');}
 },{saveLabel:'Apply cleanup'});
}
function taskToolbar(){return `<div class="toolbar">${button(detailed?'Detailed view ✓':'Compact view ✓','view')}${button('⌕','search','','search-icon','aria-label="Search tasks"')}${button('＋ Add task','add-task')}${button('▧ Photo list','photo-task-import','','ghost photo-task-import','aria-label="Add tasks from a photo"')}${button('Task Library','library-room',route==='room'?roomId:'all','ghost')}${route==='doing'?button('Choose tasks','choose'):''}${route==='doing'?button('Tools','tools'):''}${deleted&&deleted.page===pageKey()?button('Undo deleted','undo-delete'):''}</div>${search!==null&&uiSearch?`<label class="field">Search ${route==='room'?'this room':'tasks'}<input id="task-search" value="${esc(search)}" placeholder="Search tasks"></label>`:''}`;}
let uiSearch=false;
function visibleTasks(forRoute=route,forRoom=typeof roomId==='undefined'?'':roomId,forTab=typeof tab==='undefined'?'tasks':tab){const today=M.date(),upcomingOccasional=t=>isRoomScheduled(t)&&!OCC.added(t);let list=forRoute==='doing'?(doingTab==='attention'?board.tasks.filter(t=>t.needsDone===true&&!t.archived&&!M.paused(t)):M.doing(board)):forRoute==='room'?board.tasks.filter(t=>t.room===forRoom&&!M.paused(t)&&(forTab==='side'?t.side:forTab==='homeless'?false:!t.side)):board.tasks.filter(t=>t.side&&!M.paused(t)&&(sideTab==='all'||t.sideKind===sideTab));
list=list.filter(t=>!t.mergedInto&&!OCC?.suppressedDefault?.(t));if(forRoute==='room'&&forTab==='tasks')list=list.filter(t=>!upcomingOccasional(t)&&!(OCC?.isSeasonal(t)&&t.nextDue&&t.nextDue>today)&&(!(t.tidyScheduleV3||t.scheduleMakerManaged)||t.scheduleActive));if(forRoute==='doing'){const seasonal=new Set((SW?.activeGroups(board,today)||[]).flatMap(g=>g.tasks.map(t=>t.id)));list=list.filter(t=>!upcomingOccasional(t)||seasonal.has(t.id));}if(forRoute==='room'&&forTab==='side'&&sideTab!=='all')list=list.filter(t=>t.sideKind===sideTab);if(search)list=list.filter(t=>(t.title+' '+t.notes+' '+t.children.map(c=>c.title).join(' ')).toLowerCase().includes(search.toLowerCase()));return M.orderTaskList(board,list,Date.now());}
// Presentation only: show dated work, including upcoming/inactive occurrences,
// without reopening a completed occurrence or creating new scheduling records.
function roomScheduledDate(t){
 if(OCC?.reminder(t))return OCC.reminderDate(t);
 const valid=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
 return [t.calendarSchedule?.firstDue,t.nextDue,t.dueDate].find(valid)||'';
}
function isRoomScheduled(t){
 return !t.side&&!t.archived&&!t.calendarExcluded&&t.taskType!=='laundry'&&!t.littleOften&&t.occasionKind==='occasional'&&OCC?.isOccasional(t)&&!OCC?.isSeasonal(t);
}
function roomScheduledGroups(b,roomKey,visible,query='',today=M.date(),now=Date.now()){
 const ordinary=visible.filter(t=>!OCC?.suppressedDefault?.(t)&&(!isRoomScheduled(t)||OCC.added(t)));
 const rows=OCC.reminders(b).filter(t=>t.room===roomKey&&OCC.ready(b,t,new Date(today+'T12:00:00'))&&(!query||(t.title+' '+t.notes+' '+t.children.map(c=>c.title).join(' ')).toLowerCase().includes(query.toLowerCase()))).map(t=>({task:t,date:OCC.reminderDate(t)}));
 return {ordinary,rows};
}
function occasionalReminderRow(t){
 const date=OCC.reminderDate(t);
 return '<article class="task room-scheduled-summary"><strong>'+esc(t.title)+'</strong><p class="small">Ready to do'+(date?' · '+esc(date.split('-').reverse().join('/')):'')+'</p><div class="row">'+button('Add to task list','occasional-activate',t.id,'primary')+button('Edit','occasional-edit',t.id,'ghost')+'</div></article>';
}
// The care shortcut is not an active task. Only a deliberate action creates
// or reopens the existing Cat Tray identity, including old local selections.
function catTrayRoomEntry(r){
 if(r.id!=='cats')return '';
 const t=CARE.catTask(board);
 if(t&&!t.done)return '';
 const title=CARE.rule('cat',board).title;
 if(search&&!title.toLowerCase().includes(search.toLowerCase()))return '';
 const legacy=CARE.legacyCatPending(board);
 return `<section class="tidy-care-card compact-care-card" aria-label="Cat Tray care"><div class="row spread"><strong>${esc(title)}</strong>${carePill(CARE.status(dailyLogHistoryBoard(),'cat'))}</div><div class="row">${button(t?.done?'Do again':legacy?'Open selected task':'Add to room tasks','cat-tray-open-task','cat','ghost')}${t?.done?'':button('Timer','cat-tray-timer','cat','ghost')}${button('Care history','open-grind','cat','ghost')}</div></section>`;
}
function roomScheduledTasks(r){
 const {ordinary,rows}=roomScheduledGroups(board,r.id,visibleTasks('room',r.id,'tasks'),search);
 return catTrayRoomEntry(r)+taskList(ordinary.filter(t=>!t.done))+pausedTaskSection('room',r.id,'tasks')+(rows.length?'<details class="room-scheduled-section"><summary><strong>Occasional tasks ('+rows.length+')</strong></summary>'+rows.map(({task:t})=>occasionalReminderRow(t)).join('')+'</details>':'')+completedDoingList(ordinary);
}
function homeOccasionalReminders(){
 const rows=OCC?.dueTasks(board)||[];
 return '<details class="card room-scheduled-section"><summary><strong>Occasional tasks due now ('+rows.length+')</strong></summary>'+(rows.length?rows.map(t=>'<div class="small">'+esc(room(t.room)?.name||'Whole house')+'</div>'+occasionalReminderRow(t)).join(''):'<p class="small">Nothing needs attention right now.</p>')+'</details>';
}
function taskList(list,offset=0){if(!list.length)return '<p class="empty">No tasks to show</p>';return list.map((t,i)=>taskCard(t,offset+i)).join('');}
function taskCard(t,pos=0,scheduled=false){if(route==='doing')return doingTaskCard(t,pos);const expanded=openTasks.has(t.id);return `<article class="task compact-task-card position-colour-${D.palette(pos)} ${t.children.length?'has-subtasks':''} ${t.done?'done':''}" data-task-id="${esc(t.id)}"><div class="row room-task-main">${button(t.doing?'Not on it':"I’m on it!",'select-task',t.id,'select-task',`aria-pressed="${t.doing}" aria-label="${t.doing?'Remove from':'Add to'} Doing Now: ${esc(t.title)}"`)}<div class="compact-task-center">${button(`${esc(t.title)}${t.children.length?` <span class="small room-subtask-count">${t.children.filter(c=>c.done).length}/${t.children.length}</span> <span class="room-expand-indicator" aria-hidden="true">${expanded?'▾':'▸'}</span>`:''}`,'expand',t.id,'ghost grow task-title',`aria-expanded="${expanded}"`)}<div class="actions compact-task-actions ${t.done?'compact-three-actions':''}">${t.id==='tidy-care:cat'?'':button(addSubtaskArtwork,'add-child',t.id,'ghost add-subtask','aria-label="Add subtask to '+esc(t.title)+'"')}${!t.done&&!scheduled?button('First','first',t.id,'first')+button('Last','last',t.id,'last'):''}${seasonalGiftButton(t,'icon-button')||button(stopwatch,'timer',t.id,'icon-button',`aria-label="Stopwatch for ${esc(t.title)}"`)}${button('🔧','task-menu',t.id,'room-task-menu',`aria-label="Edit and actions for ${esc(t.title)}"`)}</div></div>${button(t.done?'Undo':t.children.length?'Done em all':'✓ I did a thing!','complete',t.id,'complete room-complete')}</div>${detailed?`<div class="task-meta">${esc(room(t.room)?.name||'Homeless')} · Priority ${t.priority}${t.estimate?' · '+TIME.formatMinutes(t.estimate):''}${t.assigned?' · '+esc(t.assigned):''}${(t.occasionKind||t.section==='Seasonal')&&t.dueDate?' · '+esc(t.dueDate):''}</div>`:''}${expanded?childrenHtml(t):''}</article>`;}
function focusTaskCard(t,pos=0){const expanded=openTasks.has(t.id),count=t.children.filter(c=>c.done).length;return `<article class="task focus-active-card compact-task-card position-colour-${D.palette(pos)} ${t.children.length?'has-subtasks':''} ${t.done?'done':''}" data-focus-task-id="${esc(t.id)}"><div class="row room-task-main ${t.done?'compact-focus-done':''}">${t.done?'':`<button type="button" class="quest-focus-grip" data-focus-reorder="${esc(t.id)}" aria-label="Drag to reorder ${esc(t.title)}; hold and use Alt plus arrow keys">⠿</button>`}<div class="compact-task-center">${button(`${esc(t.title)}${t.children.length?` <span class="small room-subtask-count">${count}/${t.children.length}</span> <span class="room-expand-indicator" aria-hidden="true">${expanded?'▾':'▸'}</span>`:''}`,'expand',t.id,'ghost grow task-title',`aria-expanded="${expanded}"`)}<div class="actions compact-task-actions">${t.id==='tidy-care:cat'?'':button(addSubtaskArtwork,'add-child',t.id,'ghost add-subtask','aria-label="Add subtask to '+esc(t.title)+'"')}${seasonalGiftButton(t,'icon-button')||button(stopwatch,'timer',t.id,'icon-button',`aria-label="Stopwatch for ${esc(t.title)}"`)}${button('🔧','task-menu',t.id,'room-task-menu',`aria-label="Edit and actions for ${esc(t.title)}"`)}${button('Remove','quest-remove-focus',t.id,'ghost focus-remove',`aria-label="Remove ${esc(t.title)} from Focus"`)}</div></div>${button(t.done?'Undo':t.children.length?'Done em all':'✓ I did a thing!','complete',t.id,'complete room-complete')}</div>${detailed?`<div class="task-meta">${esc(room(t.room)?.name||'Homeless')} · Priority ${t.priority}${t.estimate?' · '+TIME.formatMinutes(t.estimate):''}${t.assigned?' · '+esc(t.assigned):''}${(t.occasionKind||t.section==='Seasonal')&&t.dueDate?' · '+esc(t.dueDate):''}</div>`:''}${expanded?childrenHtml(t,'',0,true):''}</article>`;}
function safeImage(src){return /^(data:image\/(png|jpeg|webp|gif);base64,|blob:)/.test(src)?esc(src):'';}
function giftRecipientChildButton(t,c){
 const match=typeof SW!=='undefined'&&SW?.buyGiftChildPerson?.(board,t,c);
 return match&&match.person.tracker!==false?button('🎁','christmas-child-tracker',t.id,'icon-button christmas-child-tracker','data-child="'+esc(c.id)+'" aria-label="Open Gift Tracker for '+esc(match.person.name)+'"'):'';
}
function giftRecipientChildOrder(t,rows){return typeof SW!=='undefined'&&SW?.buyGiftChildOrder?SW.buyGiftChildOrder(board,t,rows):rows;}
function openChristmasChildTracker(el){
 const t=task(el.dataset.id),c=t?.children.find(c=>c.id===el.dataset.child),match=c&&SW.buyGiftChildPerson(board,t,c);
 if(!match||match.person.tracker===false){notice('This Gift Tracker is no longer available.');return;}
 navigate('christmas-gifts',match.occurrenceId,match.person.id);
}
function childrenHtml(t,parent='',depth=0,compactFocus=false){
 return giftRecipientChildOrder(t,M.orderChildList(board,t,parent,Date.now())).map(c=>{
  const hasChildren=t.children.some(x=>x.parentId===c.id);
  const actions=compactFocus
   ?button('⋯','child-menu',t.id,'icon-button',`data-child="${esc(c.id)}" aria-label="More actions for ${esc(c.title)}"`)
   :detail('Options',`<div class="row">${button('First','child-first',t.id,'ghost',`data-child="${esc(c.id)}"`)}${button('Last','child-last',t.id,'ghost',`data-child="${esc(c.id)}"`)}${button('Task Data','data-open-task',t.id,'ghost',`data-child="${esc(c.id)}"`)}${button('Edit','edit-child',t.id,'ghost',`data-child="${esc(c.id)}"`)}${button('+ Subtask','add-child',t.id,'ghost',`data-child="${esc(c.id)}"`)}</div>`);
  return `<div class="child room-child ${depth?'nested-child':''}" data-child-id="${esc(c.id)}" data-root-id="${esc(t.id)}" data-parent-id="${esc(parent)}"><div class="row"><button type="button" class="child-grip" aria-label="Drag ${esc(c.title)} out or reorder" title="Drag out to main tasks or rearrange subtasks; Alt + arrow keys to reorder">⠿</button><span class="grow ${c.done?'muted':''}">${c.done?'✓ ':''}${esc(c.title)}</span>${giftRecipientChildButton(t,c)}${button(stopwatch,'timer',t.id,'icon-button subtask-timer',`data-child="${esc(c.id)}" aria-label="Stopwatch for ${esc(c.title)}"`)}${button(c.done?'Undo':hasChildren?'Done em all':'Done it!','child-complete',t.id,'ghost',`data-child="${esc(c.id)}"`)}${actions}</div>${childrenHtml(t,c.id,depth+1,compactFocus)}</div>`;
 }).join('');
}
let roomLibraryRedrawDeferred=false,roomLibraryBlurTimer;
function currentRoomLibrarySearch(){
 if(route!=='room'||tab!=='saved')return null;
 const input=app.querySelector('#room-library-search');
 return input?.closest('[data-room-library-room]')?.dataset.roomLibraryRoom===roomId?input:null;
}
function refreshRoomLibraryResults(){
 const input=currentRoomLibrarySearch(),r=room(roomId);
 if(!input||!r)return false;
 const next=document.createElement('template');next.innerHTML=roomSavedTasks(r);
 for(const selector of ['[data-room-library-results]','[data-room-library-occasional]']){
  const existing=app.querySelector(selector),replacement=next.content.querySelector(selector);
  if(!existing||!replacement)return false;
  existing.innerHTML=replacement.innerHTML;
 }
 return true;
}
function roomSavedTasks(r){
 if(roomSavedSelectionRoom!==r.id){roomSavedSelection.clear();roomSavedSelectionRoom=r.id;}
 if(!L?.roomSavedRows)return '<p class="empty">Saved tasks are unavailable. Your existing tasks are unchanged.</p>';
 const allRows=L.roomSavedRows(dailyLogHistoryBoard(),r.id,roomSavedSort),query=String(search||'').trim(),matches=query?L.librarySearchMatches(board,query,r.id):null,matchedIds=new Set(matches?.saved.map(t=>t.id)||[]),rows=matches?allRows.filter(t=>matchedIds.has(t.id)):allRows,groups=new Map();
 const visibleIds=new Set(allRows.map(t=>t.id));for(const id of roomSavedSelection)if(!visibleIds.has(id))roomSavedSelection.delete(id);
 for(const t of rows){
  const type=String(t.taskType||'other');
  if(!groups.has(type))groups.set(type,[]);
  groups.get(type).push(t);
 }
 const typeLabels={cleaning:'Cleaning',organising:'Organising',maintenance:'Maintenance',other:'Other'};
 let pos=0;
 const sortedGroups=[...groups].sort(([a],[b])=>a==='other'?1:b==='other'?-1:a.localeCompare(b,'en-GB'));
 const row=t=>{
  const selected=roomSavedSelection.has(t.id);
  return '<div class="room-saved-row room-saved-colour-'+D.palette(pos++)+'">'+button(selected?'✓':'□','room-saved-select',t.id,'ghost room-saved-select','aria-pressed="'+selected+'" aria-label="'+(selected?'Deselect ':'Select ')+esc(t.title)+'"')+button('<span>'+esc(t.title)+'</span>'+(query?'<small class="saved-attention-label">In library</small>':'')+(t.attentionStatus?'<small class="saved-attention-label">'+esc(t.attentionStatus.label)+'</small>':''),'activate-template',t.id,'room-saved-title','aria-label="Choose '+esc(t.title)+'"')+button('🔧','edit-template',t.id,'ghost room-saved-edit','aria-label="Edit reusable task '+esc(t.title)+'"')+(t.mergedSavedDefinitions?.length?button('History','saved-merge-history',t.id,'ghost'):'')+'</div>';
 };
 const contents=sortedGroups.map(([type,items])=>'<section class="room-saved-group"><h3>'+esc(typeLabels[type]||type.charAt(0).toUpperCase()+type.slice(1))+'</h3>'+L.savedSubsectionGroups(items).map(g=>g.name?'<section class="saved-subsection"><h4>'+esc(g.name)+' <small>'+g.rows.length+'</small></h4>'+g.rows.map(row).join('')+'</section>':(items.some(t=>t.savedSubsection)?'<section class="saved-subsection"><h4>Ungrouped</h4>'+g.rows.map(row).join('')+'</section>':g.rows.map(row).join(''))).join('')+'</section>').join('');
 const sortBar='<div class="room-saved-sort" role="group" aria-label="Sort saved tasks">'+[['attention','Needs attention'],['name','Name'],['frequency','Most completed']].map(([id,label])=>button(label,'room-saved-sort',id,roomSavedSort===id?'active':'ghost','aria-pressed="'+(roomSavedSort===id)+'"')).join('')+'</div>';

 const recent=matches?.recent||[];
 const fallback=recent.length?'<h3>Recently completed · not in library</h3>'+recent.map(t=>'<div class="room-saved-row"><span class="room-saved-title">'+esc(t.title)+'</span>'+button('Add','room-library-use-recent',t.id,'ghost','aria-label="Add '+esc(t.title)+'"')+'</div>').join(''):'';
 return '<section class="room-saved-view" data-room-library-room="'+esc(r.id)+'" aria-label="Task Library for '+esc(r.name)+'"><h2>Task Library</h2><label class="field">Search Task Library<input id="room-library-search" type="search" maxlength="160" autocomplete="off" value="'+esc(search||'')+'" placeholder="Search saved tasks"></label>'+sortBar+button('Review duplicates','saved-review-duplicates','','ghost')+'<div data-room-library-results>'+(rows.length?contents:query?'<p class="empty">No matching saved tasks.</p>'+fallback:'<p class="empty">No saved tasks for this room yet.</p>')+'</div></section><div data-room-library-occasional>'+(!query?occasionalLibraryContent(r.id):'')+'</div>';
}


// Reuse the already sticky page header; the selected rows remain in place.
function roomSavedBulkToolbar(){
 const ids=selectedRoomSavedIds(),r=room(roomId);if(!ids.length||!r)return '';
 const n=ids.length;
 return '<div class="room-saved-bulk-actions" role="group" aria-label="'+n+' saved tasks selected">'+button('Add '+n,'room-saved-add-selected','','primary','aria-label="Add '+n+' selected tasks to '+esc(r.name)+'" title="Add to tasks"')+button('Mess','room-saved-edit-mess-impact','','ghost','aria-label="Edit mess impact for '+n+' selected tasks" title="Edit mess impact"')+button('Merge','room-saved-merge','','ghost','aria-label="Merge selected saved tasks" title="Merge selected tasks"'+(n<2?' disabled':''))+button('Group','room-saved-subsection','','ghost','aria-label="Move selected tasks to subsection" title="Move to subsection"')+'</div>';
}

function editSavedSubsections(ids=null){
 const available=ids?ids.map(id=>F().templates.find(t=>t.id===id)).filter(Boolean):L.libraryRows(board,{query:libraryQuery,room:libraryRoom,priority:libraryPriority,tag:libraryTag}).saved.filter(t=>!t.hidden);
 if(!available.length||ids&&available.length!==ids.length){notice('No saved tasks selected.');return;}
 const expected=Object.fromEntries(available.map(t=>[t.id,typeof t.savedSubsection==='string'?t.savedSubsection.trim().replace(/\s+/g,' '):'']));
 const allowed=new Set(available.map(t=>t.id));
 const names=L.savedSubsectionNames(board);
 const common=ids&&new Set(Object.values(expected)).size===1?Object.values(expected)[0]:'';
 const options=[['','Ungrouped'],...names.map(n=>[n,n])];
 const chooser=ids?'<p><strong>'+available.length+' selected</strong></p>':'<div class="saved-subsection-picker">'+available.map(t=>check((t.roomName||room(t.room)?.name||'General')+' · '+t.title+(t.savedSubsection?' ('+t.savedSubsection+')':''),'savedSubsectionTask',false,`value="${esc(t.id)}"`)).join('')+'</div>';
 dialog('Move saved tasks to subsection',chooser+select('Existing subsection','savedSubsectionExisting',options,common||'')+field('Or create a new subsection','savedSubsectionNew','','text','maxlength="60" placeholder="e.g. Deep clean"')+'<p class="small">Leave the new name blank to use the selection above. This only groups saved tasks in both views.</p>',fd=>{
  if(typeof pendingExternal!=='undefined'&&pendingExternal)throw Error('Saved tasks changed on another device. Reopen this list.');
  const selected=ids||fd.getAll('savedSubsectionTask');
  if(!selected.length||selected.some(id=>!allowed.has(id)))throw Error('Select at least one saved task.');
  const name=String(fd.get('savedSubsectionNew')||'').trim()||String(fd.get('savedSubsectionExisting')||'');
  const count=L.setSavedSubsection(M.clone(board),selected,name,expected);
  if(!count){closeDialog(true);return;}
  if(change(b=>L.setSavedSubsection(b,selected,name,expected),{redraw:false})){
   if(route==='room')clearRoomSavedSelection();closeDialog(true);render();notice('Updated subsection for '+count+' saved task'+(count===1?'':'s')+'.');
  }
 },{saveLabel:'Move selected'});
}

function reviewSavedTaskMerge(ids){
 const selected=ids.map(id=>F().templates.find(t=>t.id===id));
 if(selected.length<2||selected.some(t=>!t)){notice('Select at least two saved tasks.');return;}
 const recommended=L.recommendedSavedSurvivor(selected);
 const signature=JSON.stringify(selected);
 dialog('Choose the saved task to keep','<p>Choose which name and settings to keep. All original completion records and points stay intact.</p>'+selected.map(t=>`<label class="field"><span><input type="radio" name="keep" value="${esc(t.id)}" ${t.id===recommended.id?'checked':''}> ${esc(t.title)}</span><span class="small">${t.children.length} subtasks · ${TIME.formatMinutes(t.estimate)} estimate${t.tools?' · Tools saved':''}${t.notes?' · Notes saved':''}</span></label>`).join(''),fd=>{
  if(JSON.stringify(ids.map(id=>F().templates.find(t=>t.id===id)))!==signature)throw Error('Saved tasks changed. Reopen this review.');
  const keep=String(fd.get('keep')||''),plan=L.previewSavedMerge(board,ids,keep);
  const history=plan.history;
  const prior=plan.others.map(t=>`<li>${esc(t.title)} · ${t.children.length} subtasks</li>`).join('');
  const warning=plan.conflicts.length?'<p class="small">Other definitions have details that will not be used by the surviving template. They remain stored and can be restored with Undo merge.</p>':'';
  dialog('Review merge: '+plan.keep.title,`<p>Keep one saved task. Combine history from ${history.roots.length} linked or matching task records.</p><ul>${prior}</ul><p><strong>${history.points} points · ${history.wins.length} completion records · ${history.attempts.length} timer records</strong></p>${warning}<p class="small">Existing task occurrences and completion IDs are not deleted or rewritten. Separate genuine completions keep their original points.</p>`,()=>{
   if(typeof pendingExternal!=='undefined'&&pendingExternal)throw Error('Tasks changed on another device. Reopen the review.');
   if(change(b=>L.mergeSaved(b,ids,keep,plan.signature,M))){clearRoomSavedSelection();closeDialog(true);render();notice('Saved tasks merged. All original points kept.');}
  },{saveLabel:'Merge saved tasks'});
 },{saveLabel:'Review merge'});
}
function reviewAllSavedDuplicates(){
 const scope=route==='room'?roomId:'all',review=L.reviewDuplicateGroups(board,scope);
 const blocked=review.blocked.map(x=>'<li>'+esc(x.group.map(t=>t.title).join(' / '))+' · '+esc(x.reason)+'</li>').join('');
 const rows=review.plans.map(p=>`<li><strong>${esc(room(p.keep.room)?.name||'General')} · ${esc(p.keep.title)}</strong><br><span class="small">Keep 1 of ${p.others.length+1} saved tasks · ${p.history.points} linked points</span></li>`).join('');
 const body='<p>Review punctuation and “the” variants in the same room. Different jobs are not guessed from similar wording.</p>'+(rows?'<ul>'+rows+'</ul>':'<p>No safe automatic merges found.</p>')+(blocked?'<h3>Review separately</h3><ul>'+blocked+'</ul>':'')+'<p class="small">All existing completions, timings and points stay unchanged. Original saved definitions can be restored from their merged history.</p>';
 dialog('Review duplicate saved tasks',body,review.plans.length?()=>{
  if(typeof pendingExternal!=='undefined'&&pendingExternal)throw Error('Tasks changed on another device. Reopen this review.');
  if(change(b=>{for(const p of review.plans)L.mergeSaved(b,[p.keep.id,...p.others.map(t=>t.id)],p.keep.id,p.signature,M);})) {clearRoomSavedSelection();closeDialog(true);render();notice('Merged '+review.plans.length+' groups. All original points kept.');}
 }:null,{saveLabel:'Merge reviewed groups'});
}
function savedTaskHistory(id){
 const t=F().templates.find(t=>t.id===id);if(!t)return;
 const h=L.savedHistory(dailyLogHistoryBoard(),t),TD=window.TidyTaskData;
 const dated=h.wins.slice().sort((a,b)=>String(b.at||'').localeCompare(String(a.at||'')));
 const personal=h.attempts.filter(a=>a.owner===TIME.ownerOf(board));
 const timed=personal.filter(a=>TIME.valid(a)),average=timed.length?Math.round(timed.reduce((n,a)=>n+(TIME.learningDuration(a)||0),0)/timed.length):null;
 dialog('Task Data · '+t.title,`<div class="data-metrics">${card('<strong>'+h.points+'</strong><span>Points</span>')}${card('<strong>'+h.wins.length+'</strong><span>Completion records</span>')}${card('<strong>'+personal.length+'</strong><span>Your timer records</span>')}${card('<strong>'+esc(average===null?'Unknown':TIME.format(average))+'</strong><span>Your average valid time</span>')}</div><p class="small">Original completion records, including subtasks, are preserved. No points are awarded for merging.</p>${dated.map(w=>dataCompletionRowRebuild(w,true)).join('')||'<p>No linked completion records.</p>'}${t.savedMergeUndo?button('Undo saved-task merge','undo-saved-merge',id,'wide ghost'):''}`);
}

function clearRoomSavedSelection(){roomSavedSelection.clear();roomSavedSelectionRoom='';}
function selectedRoomSavedIds(){return route==='room'&&tab==='saved'&&roomSavedSelectionRoom===roomId?[...roomSavedSelection]:[];}
function toggleRoomSavedSelection(id){
 if(route!=='room'||tab!=='saved')return;
 if(roomSavedSelectionRoom!==roomId){clearRoomSavedSelection();roomSavedSelectionRoom=roomId;}
 const t=F().templates.find(x=>x.id===id&&x.room===roomId&&!F().hiddenTemplates.includes(x.id));
 if(!t)return;
 if(roomSavedSelection.has(id))roomSavedSelection.delete(id);else roomSavedSelection.add(id);
 render();
}
function addSelectedRoomSavedTasks(){
 const ids=selectedRoomSavedIds(),target=room(roomId);if(!ids.length||!target)return;
 if(typeof pendingExternal!=='undefined'&&pendingExternal){notice('Tasks changed on another device. Reopen Saved tasks.');return;}
 // Plan on a detached copy so an all-existing selection makes no storage or sync write.
 let results;try{results=L.activateSavedBatch(M.clone(board),ids,roomId,M);}catch(error){notice(error.message);return;}
 const changed=results.some(r=>['added','reopened'].includes(r.status));
 if(changed&&!change(b=>{results=L.activateSavedBatch(b,ids,roomId,M);},{redraw:false}))return;
 clearRoomSavedSelection();render();
 const added=results.filter(r=>['added','reopened'].includes(r.status)),existing=results.filter(r=>r.status==='existing'),review=results.filter(r=>r.status==='review');
 const summary=added.length+' added · '+existing.length+' already in tasks · '+review.length+' need review';
 if(existing.length||review.length){
  const list=rows=>'<ul>'+rows.map(r=>'<li>'+esc(r.title)+(r.reason?' · '+esc(r.reason):'')+'</li>').join('')+'</ul>';
  dialog('Add to '+target.name,'<p><strong>'+esc(summary)+'</strong></p>'+(added.length?'<h3>Added or reopened</h3>'+list(added):'')+(existing.length?'<h3>Already in tasks</h3>'+list(existing):'')+(review.length?'<h3>Needs review</h3>'+list(review):'')+'<p class="small">Previous completions and points are unchanged.</p>');
 }else notice(added.length+' saved task'+(added.length===1?'':'s')+' added to '+target.name+'.');
}
function editSelectedRoomSavedMessImpact(){
 const ids=selectedRoomSavedIds();if(!ids.length)return;
 const count=ids.length,choices=['none','tiny','small','normal','big'];
 const selected=new Set(ids),current=F().templates.filter(t=>selected.has(t.id)&&t.room===roomId&&!F().hiddenTemplates.includes(t.id)),values=new Set(current.map(t=>t.messImpact).filter(x=>choices.includes(x))),initial=current.length===ids.length&&values.size===1?[...values][0]:'';
 const signature=JSON.stringify(current),targetRoom=roomId;
 const options=[['','Choose mess impact'],...choices.map(x=>[x,x])];
 dialog('Edit mess impact · '+count+' saved task'+(count===1?'':'s'),'<p>Choose one value for all selected tasks. This changes saved definitions only; existing tasks, timing, completion history and points stay unchanged.</p>'+select('Mess impact','messImpact',options,initial),fd=>{
  const value=String(fd.get('messImpact')||'');if(!choices.includes(value))throw Error('Choose a mess impact to apply.');
  if(pendingExternal||route!=='room'||tab!=='saved'||roomId!==targetRoom||JSON.stringify(F().templates.filter(t=>selected.has(t.id)&&t.room===targetRoom&&!F().hiddenTemplates.includes(t.id)))!==signature)throw Error('Saved tasks changed. Reopen the selection.');
  if(!change(b=>{
   const selected=new Set(ids),hidden=new Set(b.features.hiddenTemplates||[]),templates=(b.features.templates||[]).filter(t=>selected.has(t.id)&&t.room===roomId&&!hidden.has(t.id));
   if(templates.length!==ids.length)throw Error('A selected saved task is no longer available. Nothing was changed.');
   for(const t of templates)t.messImpact=value;
  },{redraw:false}))return;
  clearRoomSavedSelection();closeDialog(true);render();notice('Updated mess impact for '+count+' saved task'+(count===1?'':'s')+'.');
 },{saveLabel:'Update mess impact'});
}

const ROOM_METER_DEFAULTS=new Set(['living','master','bathroom']);
function roomMeterPreference(r){
 const fallback=ROOM_METER_DEFAULTS.has(r.id)?'elapsed':'off';
 try{const saved=JSON.parse(localStorage.getItem(KEY+'-room-meter-views')||'{}');return ['off','clean','elapsed'].includes(saved[r.id])?saved[r.id]:fallback;}catch{return fallback;}
}
function changeRoomMeter(r,mode){
 if(!r||!['off','clean','elapsed'].includes(mode))return;
 try{let saved;try{saved=JSON.parse(localStorage.getItem(KEY+'-room-meter-views')||'{}');}catch{saved={};}
 if(!saved||typeof saved!=='object'||Array.isArray(saved))saved={};
 localStorage.setItem(KEY+'-room-meter-views',JSON.stringify({...saved,[r.id]:mode}));render();
 }catch(error){notice('Could not save the room display preference. Your tasks are unchanged.');}
}
function roomElapsedText(info){
 if(info.elapsedMs===null)return info.days===0?'Today · date only':info.days+' day'+(info.days===1?'':'s')+' ago · date only';
 const minutes=Math.floor(info.elapsedMs/60000),hours=Math.floor(minutes/60),days=Math.floor(hours/24);
 return days?days+'d '+(hours%24)+'h':hours?hours+'h '+(minutes%60)+'m':minutes?minutes+' min':'Just now';
}
function emptyRoomElapsedDay(info){return info?.day?`data-room-elapsed-day="${esc(info.day)}"`:'';}
function updateRoomElapsedMeter(now){
 const panel=$('.room-elapsed-meter[data-room-elapsed-at],.room-elapsed-meter[data-room-elapsed-day]');if(!panel)return;
 const TD=window.TidyTaskData,at=panel.dataset.roomElapsedAt,elapsedMs=at===undefined?null:Math.max(0,now-Number(at));
 const days=elapsedMs===null?Math.max(0,Math.round((Date.parse(TD.todayDay(now)+'T12:00:00Z')-Date.parse(panel.dataset.roomElapsedDay+'T12:00:00Z'))/86400000)):0;
 const value=roomElapsedText({elapsedMs,days}),face=panel.querySelector('[data-room-elapsed-value]'),track=panel.querySelector('.room-elapsed-track');
 if(face?.textContent!==value&&track){face.textContent=value;const progress=Math.min(100,(elapsedMs===null?days:elapsedMs/86400000)*100/7);track.setAttribute('aria-valuenow',String(Math.round(progress)));track.setAttribute('aria-valuetext',value);track.firstElementChild.style.width=progress+'%';}
}
function roomProgressMeter(r){
 const mode=roomMeterPreference(r);
 if(mode==='off')return meter(r);
 const switcher=button(mode==='elapsed'?'Show Clean Meter':'Show elapsed meter','room-meter-switch',r.id,'ghost room-meter-switch');
 if(mode==='clean')return meter(r)+switcher;
 const core=window.TidyDailyLogCore,TD=window.TidyTaskData;
 let info=null,unavailable=false;
 try{
  if(!core?.revisionGroups&&(F().dailyLogRecords||[]).length)unavailable=true;
  else if(TD?.roomLastCleaning){
   const corrections=core?.revisionGroups?new Map(core.revisionGroups(dailyLogState(),'completion-date').map(g=>[g.recordId,g])):new Map();
   const history=corrections.size?{...board,features:{...F(),wins:(F().wins||[]).map(w=>{const group=corrections.get('completion-date:'+w.id);return group?.conflict?{...w,_dateConflict:true}:group?.current?{...w,_effectiveDate:group.current.date}:w;})}}:board;
   info=TD.roomLastCleaning(history,r.id);
  }
 }catch{unavailable=true;}
 const value=unavailable?'Completion dates unavailable':info?roomElapsedText(info):'Not yet recorded';
 return `<section class="room-elapsed-meter" aria-label="Time since last cleaning task" ${info?.at!=null?`data-room-elapsed-at="${info.at}"`:emptyRoomElapsedDay(info)}><span class="small">Since last cleaning task</span><strong data-room-elapsed-value>${esc(value)}</strong>${info?`<span class="room-meter-last">Last: ${esc(info.title)}</span><div class="room-elapsed-track" role="meter" aria-label="Elapsed time, seven-day scale" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(info.progress)}" aria-valuetext="${esc(value)}"><span style="width:${info.progress}%"></span></div>`:''}${switcher}</section>`;
}

function roomExtraTasksDialog(id){
 const r=room(id);if(!r)return;
 dialog('Did task not on list · '+r.name,`<p class="small">Record extra tasks completed in ${esc(r.name)}.</p>${field('How many done? (if leaving names blank)','count','1','number','min="1" max="50" step="1"')}${area('Task names — optional, one per line','titles','')}<p class="small">If you type names, each line is recorded once. Leave blank to record the count above.</p>`,fd=>{
  const names=String(fd.get('titles')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const count=names.length?names.length:Number(fd.get('count')||1);
  if(!Number.isInteger(count)||count<1||count>50)throw Error('Enter a count from 1 to 50.');
  if(names.some(x=>x.length>140))throw Error('Task names must be 140 characters or fewer.');
  const list=names.length?names:Array.from({length:count},()=>'Extra task (not on list)');
  if(change(b=>{for(const title of list){const t=M.task({title,room:id,oneOff:true,estimate:0});M.add(b,t);M.finish(b,t.id,true);}})){
   closeDialog(true);notice(list.length+' extra task'+(list.length===1?'':'s')+' recorded in '+r.name+'.');
  }
 },{saveLabel:'Save completed'});
}
function roomPage(){const r=room(roomId);if(!r)return '<p class="empty">Choose a room from House.</p>';return `${r.id==='bathroom'?'<section class="room-preview-bathroom">':''}<div class="row spread"><h1>${esc(r.name)}</h1>${button('◎ Focus!','focus',r.id)}</div>${roomScene(r,true)}${whatDoIReadOnly(r.id)}<div class="row">${button('Clear the Way','clearway',r.id,'ghost clear-way-entry')}${button('Did task not on list','room-extra-tasks',r.id,'ghost')}</div>${tabs([['tasks','Tasks'],['side','Side tasks'],['homeless','Homeless'],['saved','Task Library']],tab,'room-tab','nested room-saved-tabs')}${tab==='side'?tabs(sideChoices(),sideTab,'side-tab','nested'):''}${tab==='homeless'?homelessPage(r):tab==='saved'?roomSavedTasks(r):`${taskToolbar()}${tab==='tasks'?roomScheduledTasks(r):taskList(visibleTasks().filter(t=>!t.done))+pausedTaskSection('room',r.id,tab)+completedDoingList(visibleTasks())}`}${detail('Room options',button('Adjust mess level','calibrate',r.id)+button(roomMeterPreference(r)==='off'?'Enable elapsed meter':'Disable elapsed meter','room-meter-enable',r.id,'ghost')+button('Occasional Essentials','library-occasional','','ghost'))}${r.id==='bathroom'?'</section>':''}`;}
// Saved choices are read-only until the member explicitly confirms an addition.
function focusSavedChoices(id){
 const history=dailyLogHistoryBoard(),rows=L.sortSavedAttention(history,L.libraryRows(history,{room:id}).saved.filter(t=>!t.hidden));
 return rows.map(t=>{
  if(!L.kindAllowed({...t,side:false})||t.occasionKind||t.section==='Seasonal'||t.seasonMonth||t.generatedFrom)return {...t,focusPlan:{status:'review',reason:'Use its own workflow'}};
  try{return {...t,focusPlan:L.savedActivationPlan(board,t.id,id,M)};}catch(e){return {...t,focusPlan:{status:'review',reason:e.message}};}
 });
}
function focusAttention(t){
 const history=dailyLogHistoryBoard(),now=new Date(),saved=L.linkedTemplate(history,t);
 const status=saved&&saved.room===t.room?L.savedAttention(history,{...saved,checkDays:t.checkDays,repeatDays:t.repeatDays,repeatMonths:t.repeatMonths,conditionMode:t.conditionMode},now):L.attentionStatus(t,L.wholeTaskLast(history,t,now),now);
 return {dueCheck:status.due&&(Number(t.checkDays)>0||t.conditionMode==='condition'),label:status.label};
}
function activateFocusSaved(id,targetRoom,accept,review){
 const row=focusSavedChoices(targetRoom).find(t=>t.id===id);
 if(!row||row.focusPlan.status==='review'){notice(row?.focusPlan.reason||'Saved task no longer available.');return;}
 const session=Q.get(),signature=JSON.stringify(row.focusPlan),source=JSON.stringify(F().templates.find(t=>t.id===id));
 const note=row.focusPlan.status==='existing'?'Select the existing unfinished task.':row.focusPlan.status==='reopened'?'Add this saved task again and preserve its past completion history.':'Add a new room task from this saved definition.';
 confirmDialog('Choose '+row.title,note+(review?' '+review:''),()=>{
  if(pendingExternal||route!=='focus'||roomId!==targetRoom||Q.get()!==session){notice('Focus or tasks changed. Choose again.');return false;}
  let taskId='';
  if(!change(b=>{
   if(JSON.stringify(b.features.templates.find(t=>t.id===id))!==source||JSON.stringify(L.savedActivationPlan(b,id,targetRoom,M))!==signature)throw Error('Saved task changed. Choose again.');
   taskId=L.activateSaved(b,id,[targetRoom],false,M)[0].taskId;
  },{redraw:false}))return false;
  if(!accept(taskId)){render();notice('Task is available in the room; select it again to add it to Focus.');}
  return true;
 },'Add to Focus');
}
function focusRoomOverview(id,scope='room'){
 if(scope==='doing'){
  const list=CQ?.doingEligible(board,M.date())||M.doing(board),groups=[...new Set(list.map(t=>t.room||''))];
  return `<section class="room-focus-overview"><h2>Doing Now · all rooms</h2>${groups.map(roomId=>{const r=room(roomId),tasks=list.filter(t=>(t.room||'')===roomId);return `<section class="room-focus-overview-group">${r?roomScene(r):''}<h3>${esc(r?.name||'Other tasks')}</h3>${taskList(tasks)}</section>`;}).join('')||'<p class="empty">No active Doing Now tasks across your rooms.</p>'}</section>`;
 }
 const r=room(id);if(!r)return '<p class="empty">This room is no longer available.</p>';const list=visibleTasks('room',r.id,'tasks');return `<section class="room-focus-overview"><h2>${esc(r.name)}</h2>${roomScene(r)}${whatDoIReadOnly(r.id)}<h3>Room tasks</h3>${taskList(list.filter(t=>!t.done))}${completedDoingList(list)}</section>`;
}
function sideChoices(){return [['all','All'],...M.sideTabs.map(t=>[t.id,t.name]),...F().sideTabs.map(t=>[t.id,t.name])];}
function dateLabel(value){const d=new Date(value);return Number.isFinite(d.getTime())?d.toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'Not recorded';}
function creatorLabel(t){const from=t.createdByName||t.addedByName||t.creatorName||t.createdBy?.name||t.createdBy||t.androidTask?.createdByName||t.androidTask?.addedByName;return typeof from==='string'&&from.trim()?from:'Not recorded';}
// Position colours: preserve the first six approved muted tones, then generate
// distinct muted hues for additional Tasks. Colours follow list position.
function doingPositionStyle(pos){
 if(pos<6)return '';
 const hue=Math.round((pos*137.50776405003785+22)%360),sat=26+(pos%3)*3,light=27+(pos%4)*2;
 return ` style="--pos-card-bg:hsl(${hue} ${sat}% ${light}%);--pos-card-border:hsl(${hue} ${Math.min(65,sat+23)}% ${Math.min(70,light+32)}%)"`;
}
function doingTaskCard(t,pos=0){
 const expanded=openTasks.has(t.id),count=t.children.filter(c=>c.done).length;
 return `<article class="task doing-task position-colour-${D.palette(pos)} ${t.children.length?'has-subtasks':''}"${doingPositionStyle(pos)} data-task-id="${esc(t.id)}">
 <div class="doing-task-main ${t.children.length?'has-subtasks':''}">
 ${button(t.doing?'Not on it':"I'm on it!",'select-task',t.id,'select-task doing-select',`aria-pressed="${t.doing}" aria-label="${t.doing?'Remove from':'Add to'} Doing Now: ${esc(t.title)}"`)}
 <div class="doing-task-center">
 <div class="doing-task-title-row">
 ${button(esc(t.title)+(t.children.length?` <span class="expand-indicator" aria-hidden="true">${expanded?'▾':'▸'}</span>`:''),'expand',t.id,'ghost doing-task-title',`aria-expanded="${expanded}"`)}
 ${t.children.length?`<span class="doing-subtask-count" aria-label="${count} of ${t.children.length} subtasks complete">${count}/${t.children.length}</span>`:''}
 </div>
 <div class="doing-task-actions">
 ${t.id==='tidy-care:cat'?'':button(addSubtaskArtwork,'add-child',t.id,'ghost add-subtask','aria-label="Add subtask to '+esc(t.title)+'"')}
 ${button('First','first',t.id,'first doing-order')}${button('Last','last',t.id,'last doing-order')}
 ${button('🔧','task-menu',t.id,'doing-more',`aria-label="Edit and actions for ${esc(t.title)}"`)}
 ${seasonalGiftButton(t,'doing-timer')||button(t.id===CARE.CAT_TASK_ID?'Timer':phoneClock,'timer',t.id,'doing-timer',`aria-label="Set phone alarm timer for ${esc(t.title)}"`)}
 </div>
 </div>
 ${button(t.children.length?'Done em all':'✓ I did a thing!','complete',t.id,'complete doing-complete')}
 </div>
 ${doingDetailed?`<div class="doing-meta"><span>Added: ${esc(dateLabel(t.createdAt))}</span><span>By: ${esc(creatorLabel(t))}</span><span>Assigned: ${esc(t.assigned||'Anyone')}</span></div>`:''}
 ${expanded?doingChildren(t):''}
 </article>`;
}
function doingChildren(t,parent='',depth=0){
 return giftRecipientChildOrder(t,M.orderChildList(board,t,parent,Date.now())).map(c=>`
 <div class="child doing-child ${c.done?'child-finished':''} ${depth?'nested-child':''}" data-child-id="${esc(c.id)}" data-root-id="${esc(t.id)}" data-parent-id="${esc(parent)}">
 <button type="button" class="child-grip" draggable="false" aria-label="Drag to reorder ${esc(c.title)}" title="Drag to reorder; Alt + arrow keys also work">⠿</button>
 <span class="doing-child-title ${c.done?'muted':''}">${c.done?'✓ ':''}${esc(c.title)}</span>
 ${giftRecipientChildButton(t,c)}${button(stopwatch,'timer',t.id,'icon-button subtask-timer',`data-child="${esc(c.id)}" aria-label="Stopwatch for ${esc(c.title)}"`)}
 ${button(c.done?'Undo':t.children.some(x=>x.parentId===c.id)?'Done em all':'✓ Done it!','child-complete',t.id,c.done?'child-undo':'child-done',`data-child="${esc(c.id)}"`)}
 </div>${doingChildren(t,c.id,depth+1)}`).join('');
}
function catTrayDoingCard(item,pos){
 return `<article class="task doing-task position-colour-${D.palette(pos)}"${doingPositionStyle(pos)} data-care-id="cat">
 <div class="doing-task-main">
 ${button('Not on it','cat-tray-select','cat','select-task doing-select',`aria-pressed="true" aria-label="Remove from Doing Now: ${esc(item.title)}"`)}
 <div class="doing-task-center"><strong class="doing-task-title">${esc(item.title)}</strong><div class="doing-task-actions">${button('Timer','cat-tray-timer','cat','doing-timer','aria-label="Cat Tray timer"')}${button('Focus','cat-tray-focus','cat','ghost')}</div></div>
 ${button('✓ I did a thing!','care-done','cat','complete doing-complete','data-doing-now="true"')}
 </div></article>`;
}
// One display-only completion list for the ordinary task views. Retention,
 // corrected completion dates and history remain governed by the model.
function completedDoingList(tasks,catWin=null,careWins=[]){
 const rows=M.orderTaskList(board,tasks.filter(t=>t.done),Date.now()).map(t=>({at:M.taskCompletionTime(board,t),html:`<div class="doing-finished-row"><span>✓ ${esc(t.title)}</span>${button('Undo','complete',t.id,'doing-undo',`aria-label="Undo ${esc(t.title)}"`)}</div>`}));
 if(catWin)rows.push({at:Date.parse(catWin.at)||0,html:`<div class="doing-finished-row"><span>✓ ${esc(catWin.title)}</span>${button('Undo','care-undo','cat','doing-undo',`data-completion-id="${esc(catWin.id)}" aria-label="Undo ${esc(catWin.title)}"`)}</div>`});
 for(const {rule,win} of careWins)rows.push({at:Date.parse(win.at)||0,html:`<div class="doing-finished-row"><span>✓ ${esc(rule.title)}</span>${button('Undo','care-undo',rule.id,'doing-undo',`data-completion-id="${esc(win.id)}" aria-label="Undo ${esc(rule.title)}"`)}</div>`});
 if(!rows.length)return '';
 return `<section class="doing-finished" aria-label="Recently completed tasks"><h2>Completed</h2><div class="doing-finished-rows">${rows.sort((a,z)=>z.at-a.at).map(r=>r.html).join('')}</div></section>`;
}
function doingPage(){
 const nav=tabs([['doing','Doing Now'],['laundry','Laundry'],['attention','Needs Done'],['seasonal','Seasonal']],doingTab,'doing-tab','nested doing-tabs');
 if(doingTab==='laundry')return `<div class="doing-board">${nav}${laundryPage(false)}</div>`;
 const needsTab=doingTab==='attention',seasonalTab=doingTab==='seasonal',seasonal=['doing','seasonal'].includes(doingTab)?(SW?.activeGroups(board,M.date())||[]):[],seasonalIds=new Set(seasonal.flatMap(g=>g.tasks.map(t=>t.id)));
 const list=visibleTasks().filter(t=>seasonalTab?seasonalIds.has(t.id):!seasonalIds.has(t.id)),active=list.filter(t=>!t.done),now=Date.now();
 const ordinary=seasonalTab?[]:active;
 const seasonalHtml=seasonalTab?seasonal.map(g=>{const tasks=active.filter(t=>g.tasks.some(x=>x.id===t.id)),key=`seasonal:${g.id}`,isClosed=doingCollapsed.has(key);return tasks.length?`<section class="seasonal-doing-section room-task-section"><div class="room-heading">${button(`${isClosed?'▸':'▾'} ${esc(g.name)}`,'doing-collapse-seasonal',g.id,'wide ghost',`aria-expanded="${!isClosed}"`)}</div>${isClosed?'':taskList(tasks)}</section>`:'';}).join(''):'';

 const catSelection=doingTab==='doing'&&!CARE.catTask(board)?board.features?.catTrayDoingNow:undefined;
 const catWin=typeof catSelection==='string'&&catSelection?CARE.wins(board,'cat').find(w=>w.id===catSelection):null;
 const cat=typeof catSelection==='string'&&!catWin?{room:'cats',title:CARE.rule('cat',board).title}:null;
 if(cat)ordinary.push(cat);
 const renderGroup=cat?(rows,offset)=>rows.map((t,i)=>t===cat?catTrayDoingCard(t,offset+i):doingTaskCard(t,offset+i)).join(''):taskList;
 const careRules=doingTab==='doing'?(CARE.rules?.(board)||[]).filter(r=>r.id!=='cat'&&(!search||r.title.toLowerCase().includes(search.toLowerCase()))):[];
 const careActive=careRules.filter(r=>CARE.doingSelected(board,r.id)),careWins=careRules.map(rule=>({rule,win:CARE.doingWin(board,rule.id)})).filter(({win})=>win&&M.isTaskCompletionVisible(null,{id:win.id,done:true,completedAt:win.at},now));
 const careHtml=careActive.length?`<section class="room-task-section"><div class="room-heading"><strong>Pet &amp; plant care</strong></div>${careActive.map((r,i)=>`<article class="task doing-task position-colour-${D.palette(ordinary.length+i)}"${doingPositionStyle(ordinary.length+i)} data-care-id="${esc(r.id)}"><div class="doing-task-main">${button('Not on it','care-doing-select',r.id,'select-task doing-select','aria-pressed="true"')}<div class="doing-task-center"><strong class="doing-task-title">${esc(r.title)}</strong></div>${button('✓ I did a thing!','care-done',r.id,'complete doing-complete','data-doing-now="true"')}</div></article>`).join('')}</section>`:'';
 const recent=list.filter(t=>t.done&&M.isTaskCompletionVisible(board,t,now)).sort((a,z)=>M.taskCompletionTime(board,z)-M.taskCompletionTime(board,a));
 const view=`<div class="doing-view" role="group" aria-label="Task view">${button('Compact','set-doing-view','compact',doingDetailed?'':'selected',`aria-pressed="${!doingDetailed}"`)}${button('Detailed','set-doing-view','detailed',doingDetailed?'selected':'',`aria-pressed="${doingDetailed}"`)}</div>`;
 return `<div class="doing-board">${nav}<div class="doing-toolbar">${view}${seasonalTab?button('Manage occasions','navigate','seasonal','ghost'):`${button('＋ Add a task','add-task','','add-task-button')}${button('▧ Photo list','photo-task-import','','ghost photo-task-import','aria-label="Add tasks from a photo"')} ${needsTab?button('Choose tasks','choose-needs-done','','ghost'):button('Doing Now Focus','doing-focus','','doing-focus-entry')}`}</div>${seasonalHtml}${ordinary.length?groupedTasks(ordinary,renderGroup):!seasonalHtml&&!careHtml?`<p class="empty">${seasonalTab?'No active seasonal tasks':needsTab?'No tasks selected. Add a task or choose existing tasks.':'No active tasks to show'}</p>`:''}${careHtml}${pausedTaskSection('doing')}${completedDoingList(recent,catWin&&M.isTaskCompletionVisible(null,{id:catWin.id,done:true,completedAt:catWin.at},now)?catWin:null,careWins)}${deleted&&deleted.page===pageKey()?button('Undo deleted','undo-delete','','ghost'):''}</div>`;
}
function guardianThumb(id){
 const r=room(id);if(!r)return '';
 // Use the same full-image room portrait as Activity Calendar.
 const art=window.TidyActivityData?.artForRoom?.(r.id);
 return art?`<span class="guardian-thumb guardian-thumb-calendar" style="background-image:url('${asset(`activity-calendar/${art}`)}')" role="img" aria-label="${esc(r.name)} character"></span>`:'<span class="guardian-thumb simple-room" aria-hidden="true">⌂</span>';
}
function groupedTasks(list,renderGroup=taskList){if(!list.length)return '<p class="empty">No tasks to show</p>';const side=route==='side',doing=route==='doing',groups=[...new Set(list.map(t=>t.room??''))],state=side?sideCollapsed:doing?doingCollapsed:collapsed;return groups.map(id=>{const key=side?JSON.stringify([sideTab,id]):doing?`room:${id}`:id,isClosed=state.has(key);const group=list.filter(t=>(t.room??'')===id);const offset=groups.slice(0,groups.indexOf(id)).reduce((sum,prev)=>sum+list.filter(t=>(t.room??'')===prev).length,0);return `<section class="room-task-section room-tone-${Math.max(0,rooms().findIndex(r=>r.id===id))%12}"><div class="room-heading"><div class="room-heading-identity">${guardianThumb(id)}${button(`${isClosed?'▸':'▾'} ${esc(room(id)?.name||'Homeless')}`,'collapse',id,'ghost grow room-name',`aria-expanded="${!isClosed}"`)}</div>${side?'':`<div class="room-heading-controls">${doing?button('＋','doing-add-room-task',id,'ghost room-add-task',`aria-label="Add task to ${esc(room(id)?.name||'Homeless')}"`):''}${room(id)?button('Focus','focus',id,'room-focus'):''}${button('Tools','tools',id,'room-tools')}</div>`}</div>${isClosed?'':renderGroup(group,offset)}</section>`;}).join('');}

function sidePage(){const list=visibleTasks();return `${tabs(sideChoices(),sideTab,'side-tab','nested')}${button('＋ New tab','new-side-tab','', 'ghost')}${taskToolbar()}<div class="side-task-board">${groupedTasks(list.filter(t=>!t.done))}</div>${pausedTaskSection('side')}${completedDoingList(list)}`;}
function laundryRewashHost(load){
 const slot=Number(load?.slot),eligible=slot>0&&(Number(load.step)>0||!!load.complete||!!load.manual&&Number(load.revision)>=3);
 if(!eligible)return '';
 const label=load.uniformWeek?'Uniform · load '+slot:'Load '+slot,loadId=slot+':'+(Number(load.startedAt)||Number(load.revision)||0);
 return '<span class="tidyish-daily-log-snapshot" data-daily-log-rewash="'+slot+'" data-load-id="'+esc(loadId)+'" data-label="'+esc(label)+'"></span>';
}
function laundryLoad(l,compact){const ready=M.laundryNeedsAttention(l),paused=M.laundryReminderPaused(l),title=l.uniformWeek?'Uniform · put away':l.step===0?'Washing load':l.step===1?'Ready to dry':l.route==='dryer'?'Washing & dryer':'Washing & rail',art=l.step<=1?'activity-calendar/laundry.svg':l.route==='dryer'?'laundry-dryer.svg':'laundry-rail.svg',alt=l.step===0?'Washing machine':l.step===1?'Load ready to dry':l.route==='dryer'?'Tumble dryer':'Clothes hanging on a rail',progress=`<div class="laundry-progress" role="img" aria-label="Step ${l.step+1} of 3">${[0,1,2].map(i=>`<span class="${i<l.step?'complete':i===l.step?'current':''}"></span>`).join('')}<small>${l.uniformWeek?'Uniform · ':`Load ${l.slot} · `}Step ${l.step+1} of 3</small></div>`;return `<section class="${compact?'':'card'}"><div class="laundry-card"><img src="${asset(art)}" alt="${alt}"><div class="grow"><h3>${title}</h3>${progress}${l.step===1?'<p class="small">Choose where to dry this load.</p>':l.step===2?`<p class="small">${esc(M.laundryText(F(),l))}</p>`:''}${ready?'<p class="gold small">Washing is ready to dry.</p>'+(paused?button('Resume reminders','laundry-resume',l.slot,'ghost'):button('Pause reminders','laundry-pause',l.slot,'ghost')):''}<div class="row">${l.step===1?button('Put out on rail','laundry-step',l.slot,'','data-route="rail"')+button('Put in dryer','laundry-step',l.slot,'','data-route="dryer"'):button(l.step===0?esc(F().wash):'Done it!','laundry-step',l.slot)}${l.step===2?button('Skip this time','laundry-skip',l.slot,'ghost'):''}${laundryRewashHost(l)}${l._undo?button(l._undo.skipped?'Undo skip':'Undo last step','laundry-undo',l.slot,'ghost'):''}</div></div></div></section>`;}
function uniformContent(compact){const f=F();if(f.uniformIndex<0||f.uniformPaused)return '';const text=f.uniformSteps[f.uniformIndex]||'Uniform',first=f.uniformIndex===1&&f.uniformSteps.length===7;return `<section class="${compact?'':'card'}"><div class="row spread"><h3>Wash uniform · Saturday</h3>${button('Pause uniform','uniform-pause','','ghost')}</div><div class="laundry-card"><img src="${asset('laundry/uniform.png')}" alt="School uniform"><div class="grow"><div class="small">Step ${f.uniformIndex+1} of ${f.uniformSteps.length}</div><p>${first?'Choose the first wash':esc(text)}</p>${f.uniformStartedAt&&Date.now()-f.uniformStartedAt>=7200000?'<p class="gold small">Washing is ready to dry.</p>':''}<div class="row">${first?button('Wash darks','uniform-step','darks')+button('Wash whites','uniform-step','whites'):button('Done it!','uniform-step')}${f._uniformUndo?button('Undo uniform step','uniform-undo','','ghost'):''}</div>${/Hang/i.test(text)?'<p class="small">Remember to stretch out on the rail.</p>':''}</div></div></section>`;}
function finishedExtraLoad(l){return !!l.manual&&(!!l.complete||l.step===0&&Number(l.revision)>=3);}
function displayLoads(){const all=F().laundry,loads=all.filter(l=>!finishedExtraLoad(l)&&(!l.uniformWeek||l.step!==0)),active=loads.filter(l=>l.step!==0),extras=loads.filter(l=>l.step===0&&l.manual),list=[...active,...extras],primary=loads.find(l=>l.step===0&&!l.manual&&!l.uniformWeek),hasDefault=loads.some(l=>!l.manual&&!l.uniformWeek);if(primary&&!list.includes(primary))list.push(primary);if(!hasDefault)list.push({slot:0,route:'',step:0,selected:false});return list.sort((a,b)=>(a.step===1?0:1)-(b.step===1?0:1)||(a.step===1?a.startedAt-b.startedAt:0)||a.slot-b.slot);}
function editCustomCycle(id=''){
 const existing=id?F().customLaundryCycles.find(x=>x.id===id):null;if(id&&!existing)throw Error('Cycle no longer exists.');
 dialog(existing?'Edit custom cycle':'Add custom cycle',field('Cycle name','name',existing?.name||'','text','required maxlength="80"')+check('Include standard wash, dryer/rail choice and finish','embeddedStandard',existing?.embeddedStandard===true)+area('Steps in order — one per line','steps',existing?.steps.join('\n')||'')+button('Insert standard steps','custom-cycle-insert-standard','','ghost wide')+'<p class="small">Put extra steps (optional emoji) before, between or after the three standard steps.</p>'+check('Two-hour wash reminder','reminder',existing?.reminderAfterFirst??true)+check('Show beside standard laundry cycles','showMain',existing?.showMain===true),fd=>{
 if(change(b=>M.saveCustomCycle(b,id,{name:fd.get('name'),steps:String(fd.get('steps')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),embeddedStandard:fd.has('embeddedStandard'),showMain:fd.has('showMain'),reminderAfterFirst:fd.has('reminder')}),{sync:false}))closeDialog(true);
 },{saveLabel:existing?'Save cycle':'Add cycle'});
}
function pauseLaundryReminderDialog(kind,id){
 const custom=kind==='custom',load=custom?F().customLaundryLoads.find(x=>x.id===id):F().laundry.find(x=>x.slot===Number(id));if(!load)return;
 const identity=[load.step,load.startedAt];
 dialog('Pause this load’s reminders','<p class="small">Only this load is paused. Time since washing still counts.</p>'+select('Pause for','mode',[['30','30 minutes'],['hours','Set hours'],['until','Until I resume']],'30')+field('Hours (for Set hours)','hours',1,'number','min="1" max="8760" step="1"'),fd=>{
 const mode=String(fd.get('mode')),hours=Number(fd.get('hours')),minutes=mode==='until'?'until':mode==='30'?30:mode==='hours'&&Number.isInteger(hours)&&hours>=1&&hours<=8760?hours*60:NaN;
 if(change(b=>{const target=custom?b.features.customLaundryLoads.find(x=>x.id===id):b.features.laundry.find(x=>x.slot===Number(id));if(pendingExternal||!target||target.step!==identity[0]||target.startedAt!==identity[1])throw Error('This load changed. Reopen it.');M.pauseLaundryReminder(target,minutes);}))closeDialog(true);
 },{saveLabel:'Pause reminders'});
}
function resumeLaundryReminder(kind,id){return change(b=>{const target=kind==='custom'?b.features.customLaundryLoads.find(x=>x.id===id):b.features.laundry.find(x=>x.slot===Number(id));if(pendingExternal)throw Error('This load changed. Reopen it.');M.resumeLaundryReminder(target);});}
function customCycleSettings(){return card(`<h2>Custom cycles</h2><p class="small">Saved on this browser. Editing or removing a definition does not change loads already started.</p>${F().customLaundryCycles.map(c=>`<div class="row spread custom-cycle-definition"><div class="grow"><strong>${esc(c.name)}</strong><small class="small"> · ${c.steps.length} steps</small></div>${button('Edit','custom-cycle-edit',c.id,'ghost')}${button('Remove','custom-cycle-remove',c.id,'ghost')}</div>`).join('')||'<p class="small">No custom cycles yet.</p>'}${button('＋ Add custom cycle','custom-cycle-add','','primary')}`);}
function skipFinalLaundry(kind,id){
 const custom=kind==='custom',find=b=>custom?b.features.customLaundryLoads.find(l=>l.id===id):b.features.laundry.find(l=>l.slot===id),load=find(board);
 if(!load)return;const snapshot=JSON.stringify(load);
 confirmDialog('Skip this laundry step?','Advance this load without recording a completion or awarding a point.',()=>change(b=>{
  if(pendingExternal||JSON.stringify(find(b))!==snapshot)throw Error('This load changed. Reopen it before skipping.');
  if(custom)M.completeCustomStep(b,id,Date.now(),true);else M.laundry(b,id,true);
 }),'Skip');
}
function customLaundryLoad(l,compact){
 const complete=l.step>=l.steps.length,ready=M.customLaundryNeedsAttention(l),paused=M.laundryReminderPaused(l),scope=F().browserSync?.house?'Shared with household':'On this device',kind=complete?'custom':M.customLaundryStepKind(l),art=kind==='wash'||kind==='dry'||l.embeddedStandard!==true?'activity-calendar/laundry.svg':kind==='finish'?(l.route==='dryer'?'laundry-dryer.svg':'laundry-rail.svg'):'',label=M.customLaundryStepTitle(l);
 const action=complete?'':kind==='dry'?button(esc(l.standardLabels.railTransfer),'custom-load-step',l.id,'complete','data-route="rail"')+button(esc(l.standardLabels.dryerTransfer),'custom-load-step',l.id,'complete','data-route="dryer"'):button(esc(label),'custom-load-step',l.id,'complete');
 return `<section class="${compact?'custom-laundry-load':'card custom-laundry-load'}"><div class="laundry-card">${art?`<img src="${asset(art)}" alt="">`:''}<div class="grow"><h3>${esc(l.name)}</h3><div class="laundry-progress"><small>${complete?'Finished':`Step ${l.step+1} of ${l.steps.length}`} · ${scope}</small></div>${ready?'<p class="gold small">Washing is ready to dry.</p>'+(paused?button('Resume reminders','custom-load-resume',l.id,'ghost'):button('Pause reminders','custom-load-pause',l.id,'ghost')):''}<div class="row">${action}${M.customLaundryCanSkip(l)?button('Skip this time','custom-load-skip',l.id,'ghost'):''}${l.undo&&(l.undo.skipped||F().wins.some(w=>w.id===l.undo.winId))?button(l.undo.skipped?'Undo skip':'Undo last step','custom-load-undo',l.id,'ghost',`data-completion-id="${esc(l.undo.winId)}"`):''}</div></div></div></section>`;
}
function customLaundryContent(compact){const loads=F().customLaundryLoads,active=loads.filter(l=>l.step<l.steps.length),done=loads.filter(l=>l.step>=l.steps.length&&l.undo&&(l.undo.skipped||F().wins.some(w=>w.id===l.undo.winId))),defs=F().customLaundryCycles,main=defs.filter(c=>c.showMain===true),other=defs.filter(c=>!c.showMain),start=c=>button(esc(c.name),'custom-load-start',c.id,'ghost wide');return active.map(l=>customLaundryLoad(l,compact)).join('')+main.map(start).join('')+(done.length?detail('Finished custom loads',done.map(l=>customLaundryLoad(l,compact)).join('')):'')+(other.length?detail('Start a custom cycle',other.map(start).join('')):'');}
function laundryContent(compact){return uniformContent(compact)+displayLoads().map(l=>laundryLoad(l,compact)).join('')+customLaundryContent(compact);}
function oneOffLaundrySection(){
 const items=F().items.filter(i=>i.kind==='laundry'),active=items.filter(i=>!i.done),done=items.filter(i=>i.done);
 const row=i=>check(i.text,'',i.done,`data-action="laundry-oneoff" data-id="${esc(i.id)}"`);
 return card('<h3>One-off laundry tasks</h3><form id="oneoff-form">'+field('Laundry task','title','','text','required')+'<button>Add task</button></form>'+active.map(row).join('')+(done.length?detail('Completed ('+done.length+')',done.map(row).join('')):''));
}
function laundryPage(configure=false){if(configure){return `<form id="laundry-config">${card(field('Washing step','wash',F().wash)+field('Hanging rail transfer','railTransfer',F().railTransfer)+field('Dryer transfer','dryerTransfer',F().dryerTransfer)+field('Hanging rail finish','railFinish',F().railFinish)+field('Dryer finish','dryerFinish',F().dryerFinish)+detail('Uniform cycle',area('Uniform steps — one per line','uniformSteps',F().uniformSteps.join('\n')))+`<button type="submit">Save cycle</button>`)}</form>${customCycleSettings()}`;}
const finishedLoads=F().laundry.filter(l=>finishedExtraLoad(l)).sort((a,b)=>b.slot-a.slot),finishedRows=finishedLoads.map(load=>'<div class="row spread"><strong>Load '+esc(load.slot)+'</strong>'+laundryRewashHost(load)+'</div>').join('');const finished=[...F().laundry].filter(l=>(finishedExtraLoad(l)||l.uniformWeek&&l.step===0&&l._undo?.skipped)&&l._undo).sort((a,b)=>b.slot-a.slot)[0];return `<div class="laundry-compact-page">${button('＋ Add custom cycle','custom-cycle-add','','primary wide')}${laundryContent(true)}${finishedRows?detail('Finished loads',finishedRows):''}<div class="row laundry-tools">${F().uniformPaused||F().uniformIndex<0?button(F().uniformPaused?'Resume uniform':'Pause uniform',F().uniformPaused?'uniform-resume':'uniform-pause'):''}${button('Laundry setup & editing','navigate','laundry-settings','ghost')}${button('Add another load','new-load','', 'ghost')}${finished?button(finished._undo.skipped?'Undo skipped load':'Undo finished load','laundry-undo',finished.slot,'ghost'):''}</div>${F().uniformIndex<0&&!F().uniformPaused?'<p class="small">Uniform returns next Saturday</p>':''}${F()._uniformUndo&&F().uniformIndex<0?button('Undo uniform step','uniform-undo','','ghost'):''}${oneOffLaundrySection()}${detail('Laundry reminders',`<p class="small">Browser reminders may stop when the page is closed. Avoid duplicate alerts if using Android Automate.</p>${button('Enable browser reminders','notifications')}`)}</div>`;}
function homelessPage(r){const list=M.orderTaskList(board,board.tasks.filter(t=>!t.room),Date.now());return `<form id="homeless-form">${field('Item without a home','title','','text','required')}<button>Add item</button></form>${F().items.filter(i=>i.kind==='homeless'&&i.location===r.id).map(i=>card(`<div class="row"><span class="grow">${esc(i.text)}</span>${button('Remove','homeless-remove',i.id,'ghost')}</div>`)).join('')}${taskList(list.filter(t=>!t.done))}${completedDoingList(list)}`;}
function locationBookPage(){
 const f=F(),tabs=[...f.locationTabs].sort((a,b)=>(a.order||0)-(b.order||0));
 if(!tabs.some(t=>t.id===locationTabId))locationTabId=tabs[0]?.id||'household';
 const current=tabs.find(t=>t.id===locationTabId)||tabs[0],entries=f.locationEntries.filter(x=>x.tabId===current.id);
 const areasByRoom=id=>f.locationAreas.filter(a=>a.roomId===id).sort((a,b)=>(a.order||0)-(b.order||0));
 const areaLabel=id=>{const a=f.locationAreas.find(x=>x.id===id),r=a&&board.rooms.find(x=>x.id===a.roomId);return a?`${r?.name||'Room'} · ${a.name}`:'Unknown area'};
 const itemCard=item=>{const prev=LOC.previous(f,item),moves=LOC.history(f,item.id);return `<article class="place-item" data-place-entry="${esc(item.id)}"><div class="row place-item-title"><button type="button" class="place-drag" data-place-drag aria-label="Drag ${esc(item.name)} to another area" title="Drag to move; use Edit to choose a location">⠿</button><strong>${esc(item.name)}</strong></div>${prev?`<small class="place-previous">Previously: ${esc(prev.fromRoomName)} · ${esc(prev.fromAreaName)}</small><details class="place-history"><summary>Location history · ${moves.length}</summary>${moves.slice().reverse().map(m=>`<p>${esc(m.fromRoomName)} · ${esc(m.fromAreaName)} → ${esc(m.toRoomName)} · ${esc(m.toAreaName)} <small>${esc(new Date(m.at).toLocaleDateString('en-GB'))}</small></p>`).join('')}</details>`:''}<div class="row place-item-actions">${button('Edit','place-edit-item',item.id,'ghost')}${button('Bin','place-delete-item',item.id,'ghost')}</div></article>`;};
 const roomRows=board.rooms.map(r=>{const areas=areasByRoom(r.id),count=entries.filter(e=>areas.some(a=>a.id===e.areaId)).length,open=count>0||!areas.length;return `<details class="place-room" ${open?'open':''}><summary><span>${esc(r.name)}${r.archived?' · Archived':''}</span><small>${count}</small></summary><div class="place-room-content"><div class="row place-room-actions">${button('+ Area','place-add-area',r.id,'ghost')}</div>${areas.length?areas.map(a=>{const rows=entries.filter(e=>e.areaId===a.id).sort((x,y)=>(x.order||0)-(y.order||0));return `<section class="place-area" data-place-drop="${esc(a.id)}" aria-label="Drop items in ${esc(r.name)} · ${esc(a.name)}"><div class="row place-area-heading"><strong>${esc(a.name)}</strong>${button('Options','place-area-menu',a.id,'ghost')}</div><div class="place-area-items">${rows.map(itemCard).join('')||'<small class="place-drop-hint">Drop an item here</small>'}</div></section>`;}).join(''):'<p class="small place-no-area">Add a named area to record locations in this room.</p>'}</div></details>`;}).join('');
 const tabButtons=tabs.map(t=>button(esc(t.name),'place-tab-select',t.id,t.id===current.id?'active':'')).join('');
 const binCount=f.locationTrash.filter(x=>Date.parse(x.expiresAt)>Date.now()).length;
 const query=locationSearch.trim().toLocaleLowerCase();
 const currentPlace=item=>areaLabel(item.areaId);
 const searchResults=query?f.locationEntries.filter(item=>{
  const moves=LOC.history(f,item.id),tabName=tabs.find(t=>t.id===item.tabId)?.name||'';
  return [item.name,tabName,currentPlace(item),...moves.flatMap(m=>[m.fromRoomName,m.fromAreaName,m.toRoomName,m.toAreaName])].some(value=>String(value||'').toLocaleLowerCase().includes(query));
 }).sort((a,b)=>a.name.localeCompare(b.name)):[];
 const resultRows=searchResults.map(item=>`<div class="place-search-result"><small class="place-search-location">${esc(tabs.find(t=>t.id===item.tabId)?.name||'Tab')} · ${esc(currentPlace(item))}</small>${itemCard(item)}</div>`).join('');
 return `<section class="place-page"><div class="row place-tabs">${tabButtons}${button('+ Tab','place-add-tab','','ghost')}${button('Tab options','place-tab-menu',current.id,'ghost')}</div><label class="place-search-label" for="place-search">Find an item</label><input id="place-search" class="place-search" type="search" value="${esc(locationSearch)}" placeholder="Item, tab, room or area" autocomplete="off"><div class="row place-top-actions">${button('+ Item','place-add-item','','primary')}${button(`Bin${binCount?' · '+binCount:''}`,'place-open-bin','','ghost')}${query?`<small>${searchResults.length} result${searchResults.length===1?'':'s'}</small>`:entries.length?`<small>${entries.length} item${entries.length===1?'':'s'}</small>`:''}</div>${query?(resultRows||'<p class="small place-empty">No matching locations.</p>'):(entries.length?'':`<p class="small place-empty">No items in ${esc(current.name)} yet.</p>`)}${query?'':roomRows||'<p>No rooms are available.</p>'}</section>`;
}
function roomSettings(){return detail('Rooms & task areas',`${card(`<form id="add-room">${field('New room name','name','','text','required')}<button>Add room</button></form>`)}${rooms().map(r=>card(`<h2>${esc(r.name)}</h2><div class="row">${button('Open','room',r.id)}${button('Rename','rename-room',r.id,'ghost')}${button('First','room-first',r.id,'ghost')}${button('Archive','archive-room',r.id,'ghost')}${button('Areas','areas',r.id,'ghost')}</div>`)).join('')}${detail('Archived rooms',board.rooms.filter(r=>r.archived).map(r=>card(`${esc(r.name)} ${button('Restore','archive-room',r.id)}`)).join(''))}`)+`${detail('Common tools',`<form id="tools-form">${area('Tools — one per line','tools',F().tools.join('\n'))}<button>Save tools</button></form>`)}`; }
function settingsPage(){
 let body;
 switch(settingsTab){
  case 'household':body=`${window.TidySharing?.panel()||''}${card(`<form id="name-form">${field('Display name','name',F().displayName,'text','required')}<button>Save name</button></form>`)}`;break;
  case 'preferences':body=card(check('Sounds','sound',F().sound,'data-action="setting" data-id="sound"')+check('Reduce character motion','reduceMotion',F().reduceMotion,'data-action="setting" data-id="reduceMotion"')+check('Pause wandering','pauseWandering',F().pauseWandering,'data-action="setting" data-id="pauseWandering"'))+card(`<h2>Task timer alarm</h2>${select('Timer alarm tune','timerAlarmTone',TIMER_ALARM_AUDIO.TONES.map(t=>[t.id,t.label]),timerAlarmTone)}${button('Preview timer alarm','settings-alarm-preview','','ghost')}`)+(typeof seasonalTheme!=='undefined'&&seasonalTheme?card('<h2>Seasonal decorations</h2>'+check('Show Seasonal decorations','seasonalDecorations',seasonalDisplay.decorations,'data-action="seasonal-display" data-id="decorations"')+check('Animate Seasonal decorations','seasonalAnimation',seasonalDisplay.animation,'data-action="seasonal-display" data-id="animation"')+''):'');break;
  case 'rooms':body=card(button('Review task cleanup','review-task-cleanup','','wide ghost'))+roomSettings();break;
  case 'schedule':body=card(button('Occasional & seasonal schedule','navigate','schedule','ghost wide'));break;
  case 'about':body=card(button('About Tidy-ish','context-help','','wide ghost'));break;
  default:body=backupPage();break;
 }
 const tabButtons=settingsTabs.map(([id,label])=>button(esc(label),'settings-tab',id,id===settingsTab?'active':'',`id="settings-tab-${id}" role="tab" aria-selected="${id===settingsTab}" aria-controls="settings-panel" tabindex="${id===settingsTab?0:-1}"`)).join('');
 return `<section class="settings-page"><div class="tabs settings-tabs" role="tablist" aria-label="Settings sections">${tabButtons}</div><section id="settings-panel" class="settings-panel" role="tabpanel" aria-labelledby="settings-tab-${settingsTab}" tabindex="0">${body}</section></section>`;
}
function selectSettingsTab(id){if(route!=='settings'||editor.open||!validSettingsTab(id))return;settingsTab=id;rememberBackState();render();$('#settings-tab-'+id)?.focus();}
function settingsTabKey(event){const target=event.target.closest?.('[data-action="settings-tab"]');if(route!=='settings'||!target||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;const ids=settingsTabs.map(([id])=>id),index=ids.indexOf(target.dataset.id);if(index<0)return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?ids.length-1:(index+(event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:1)+ids.length)%ids.length;selectSettingsTab(ids[next]);}
function helpPage(){
 const H=window.TidyHelp,topic=H.resolve(helpTopic),entry=H.topics[topic];
 return `<section class="help-page" aria-label="Help"><section class="card help-current" data-help-topic="${esc(topic)}"><h2>${esc(entry[0])}</h2>${entry.slice(1).map(text=>'<p>'+esc(text)+'</p>').join('')}</section><details class="card help-index"><summary>All help topics</summary><div class="help-links">${Object.entries(H.topics).map(([id,entry])=>button(esc(entry[0]),'help-topic',id,'wide ghost',id===topic?'aria-current="page"':'')).join('')}</div></details></section>`;
}
function openContextHelp(){
 if(editor.open)return;
 if(route==='help'){const index=app.querySelector('.help-index');if(index){index.open=true;index.scrollIntoView?.({block:'nearest'});}return;}
 const topic=window.TidyHelp.topicFor({route,tab,doingTab,libraryTab,settingsTab,dataView,organiserTab,grindSection,dataTaskId});
 const depth=rememberBackState();helpTopic=topic;route='help';
 try{window.history.pushState({tidyishBack:backState(depth+1)},'',window.location.href);}catch{}
 render();window.scrollTo(0,0);
}

function assertReadableBoard(){
 if(storageError)throw Error('Saved data could not be opened. No backup or household transfer was created. Download the original recovery file instead.');
 let raw;try{raw=localStorage.getItem(KEY);}catch{throw Error('Browser storage cannot be read. No backup or household transfer was created.');}
 if((raw??'')!==lastSaved||raw===''&&lastSaved==='')throw Error('Saved data changed outside this page. Reload before exporting or transferring.');
 return board;
}
function exportRawRecovery(){
 let raw;try{raw=localStorage.getItem(KEY);}catch{notice('Browser storage cannot be read. A recovery file cannot be downloaded.');return false;}
 if(raw===null){notice('No saved board was found. No recovery file was created.');return false;}
 download('Tidy-ish-original-recovery-'+M.date()+'.txt',raw,'text/plain');
 notice('Original stored data downloaded, not a validated backup. Keep it private.');
 return true;
}
function backupPage(){if(storageError)return card('<h2>Saved data recovery</h2><p>Your saved board could not be opened. Normal backups, edits and household transfers are blocked.</p><p>Keep this browser data. Do not clear storage or replace your good backups. Save the original recovery file for repair, then reload to retry.</p>'+button('Download original recovery file','export-raw-recovery','','wide ghost'));return `${card(`<h2>Board backup</h2>${button('Download backup','export')}<label class="field">Preview Tidyish v1 backup (older formats need review)<input id="backup-file" type="file" accept="application/json,.json"></label><p class="small">Choose merge to add missing records, or full restore to replace this browser’s local board after a second confirmation. Restore does not write to a live household. To upload to an existing household, use Household &amp; profile → Restore backup to existing household. Local restore still disconnects this device. Authentication is never exported.</p>`)}${card(`<h2>Custom tasks</h2>${button('Download CSV template','csv-template')}<label class="field">Preview CSV upload<input id="csv-file" type="file" accept="text/csv,.csv"></label>`)}`;}
function reviewBackup(text){
 if(!B)throw Error('Backup safety checker unavailable. Nothing was imported.');
 assertReadableBoard();const merge=B.prepare(board,text,M),restore=B.prepareRestore(board,text,M);
 const choices=`<p>${esc(B.describe(merge.summary))}</p><fieldset class="backup-mode"><legend>Choose what to do</legend><label class="check"><input type="radio" name="backupMode" value="merge" checked> Merge missing records and keep current matching data</label><label class="check"><input type="radio" name="backupMode" value="restore"> Full restore and replace this browser’s local board</label></fieldset>`;
 dialog('Preview backup',choices,fd=>{
  if(fd.get('backupMode')==='restore'){
   confirmDialog('Replace this local board?',B.describeRestore(restore.summary),async()=>{
    const current=localStorage.getItem(KEY)||'';if(current!==lastSaved)throw Error('This board changed since the preview. Choose the backup again; nothing was replaced.');
    if(storageError)throw Error('Browser storage is unavailable. The current board has been kept. '+storageError);
    const next=B.applyRestore(board,restore,M);await persistLargeBoard(next);board=next;route='settings';settingsTab='household';roomId=board.rooms[0]?.id||'kitchen';tab='tasks';window.TidySharing?.localBoardRestored?.();render();notice('Backup restored locally. Create a household from saved data to share it.');return true;
   },'Replace local board');
  }else confirmDialog('Confirm backup merge',B.describe(merge.summary),()=>change(b=>Object.assign(b,B.apply(b,merge,M))),'Import and merge');
 },{saveLabel:'Continue'});
}


// Read-only calendar and scheduling pages: the user's current saved tasks are the ONLY source.
// No generated agent presets, automatic board edits or hidden task imports.
function dayHeading(iso){return new Date(iso+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});}
function plannedMonth(){
 const now=new Date(),month=new Date(now.getFullYear(),now.getMonth()+calendarOffset,1),from=[month.getFullYear(),String(month.getMonth()+1).padStart(2,'0'),'01'].join('-');
 const days=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
 const plan=OCAL.preview(board,from,days);
 return {month,from,days,plan};
}
function calendarToday(){return window.TidyActivityData?.today()||new Date().toLocaleDateString('sv-SE');}
function calendarPage(){
  if(!S)return card('Scheduling module unavailable. Current saved tasks are unchanged.');
  if(!activityReady())ensureActivity();
  const {month,from,days,plan}=plannedMonth(),lookup=new Map(plan.days.map(d=>[d.date,d])),birthdayGifts=(board.features.gifts||[]).filter(g=>g.occasion==='birthday'&&/^\d{4}-\d{2}-\d{2}$/.test(g.eventDate||''));
  const today=calendarToday(),history=activityReady()?window.TidyActivityHost.monthSummary(dailyLogHistoryBoard(),from.slice(0,7)):{};
  const leading=(new Date(from+'T12:00:00').getDay()+6)%7;
  const cells=Array.from({length:leading},()=>'<span class="calendar-spacer" aria-hidden="true"></span>').join('')+
  Array.from({length:days},(_,i)=>{
   const day=S.addDays(from,i),past=day<today,activity=history[day]||null;
   const entry=lookup.get(day),total=past?0:(entry?.items.length||0),kinds=new Set((entry?.items||[]).map(row=>{const task=board.tasks.find(t=>t.id===row.taskId);return !task?'':row.seasonalPlan||OCC?.isSeasonal(task)?'seasonal':OCC?.isOccasional(task)?'occasional':'';}));
   const birthdays=[...birthdayGifts.filter(g=>g.eventDate.slice(5)===day.slice(5)),...(SW?.birthdayMarks(board)||[]).filter(g=>g.date===day).map(g=>({recipient:g.name}))],birthdaySymbol=birthdays.length?`<span class="calendar-kind-symbol birthday" aria-label="Birthday: ${esc(birthdays.map(g=>g.recipient).join(', '))}" title="Birthday: ${esc(birthdays.map(g=>g.recipient).join(', '))}">🎂</span>`:'';
   const appointments=M.organiserRows(board,'appointments').filter(r=>r.date===day);
   const taskSymbols=`${kinds.has('occasional')?'<span class="calendar-kind-symbol" aria-label="Occasional task" title="Occasional task">✦</span>':''}${kinds.has('seasonal')?'<span class="calendar-kind-symbol seasonal" aria-label="Seasonal task" title="Seasonal task">🍂</span>':''}${birthdaySymbol}${appointments.length&&activity?.symbol!=='▣'?'<span class="calendar-kind-symbol organiser-appointment-symbol" aria-label="'+appointments.length+' appointments" title="Appointments">▣</span>':''}`;
   const symbol=activity?.symbol&&!(day>today&&!F().activityDiary?.annotations?.[day])?`<span class="calendar-activity-symbol" aria-hidden="true">${esc(activity.symbol)}</span>`:'';
   const art=activity?.count?`<span class="calendar-activity-portrait ring-${esc(activity.ring)}"><img src="${asset('activity-calendar/'+activity.art)}" alt="" loading="lazy"></span>`:'';
   const mark=past&&!activity?.marked?'<span class="calendar-empty-mark" aria-hidden="true">＋</span>':'';
   const description=(day===today?'Today':past?(activity?.count?`${activity.count} completed tasks`:(activity?.occasion||'Blank day; choose a personal symbol')):`${total} selected calendar tasks`)+(activity?.occasion?'; '+activity.occasion:'')+(birthdays.length?`; birthday: ${birthdays.map(g=>g.recipient).join(', ')}`:'')+(appointments.length?'; '+appointments.length+' appointments':'');
   return button(`<strong>${i+1}</strong>${symbol}${art||(!symbol?mark:'')}${taskSymbols}${activity?.count?`<span class="activity-count">${activity.count} done</span>`:''}${total?`<span class="count">${total} planned</span>`:''}`,'calendar-day',day,'calendar-day'+(day===today?' today':'')+(past?' calendar-past':''),`aria-label="${esc(dayHeading(day))}: ${esc(description)}"`);
  }).join('');
  const message=activityLoadError?`<p class="error">Activity portraits couldn't load: ${esc(activityLoadError)} ${button('Try again','activity-retry','','ghost')}</p>`:!activityReady()?'<p class="calendar-footnote">Loading past activity symbols…</p>':'';
  // Show the next year of due dates, grouped into compact month accordions.
  const upcomingPlan=OCAL.preview(board,today,366),monthGroups=new Map();
  for(const day of upcomingPlan.days)for(const row of day.items){
   const t=board.tasks.find(t=>t.id===row.taskId);if(!t)continue;
   const due=day.date,month=due.slice(0,7);if(!monthGroups.has(month))monthGroups.set(month,[]);monthGroups.get(month).push({task:t,due});
  }
  const undated=(board.tasks||[]).filter(t=>OCAL.eligible(t)&&!roomScheduledDate(t)&&t.occasionKind==='occasional');
  const orderedMonths=[...monthGroups.entries()].sort(([a],[b])=>a.localeCompare(b));
  const monthList=orderedMonths.map(([key,rows],index)=>`<details class="calendar-occasion-month" ${index===0?'open':''}><summary>${esc(new Date(`${key}-15T12:00:00`).toLocaleDateString('en-GB',{month:'long',year:'numeric'}))}<span class="small">${rows.length}</span></summary>${rows.sort((a,b)=>a.due.localeCompare(b.due)||a.task.title.localeCompare(b.task.title)).map(({task:t,due})=>`<div class="calendar-occasion-row"><time datetime="${esc(due)}">${esc(new Date(`${due}T12:00:00`).toLocaleDateString('en-GB',{day:'numeric',weekday:'short'}))}</time><strong>${esc(t.title)}</strong><span class="small">${esc(room(t.room)?.name||'Whole house')}${OCC?.isSeasonal(t)?' · Seasonal':t.seasonMonth?' · Seasonal maintenance':''}${t.paused?' · Paused':''}</span></div>`).join('')}</details>`).join('');
  const upcoming=card(`<div class="row spread"><h3>Occasional &amp; seasonal (${upcomingPlan.sourceTaskCount})</h3><div class="row">${button('View / edit all','navigate','schedule','ghost')}</div></div>${monthList||'<p class="small">No dated occasional or seasonal tasks in the next year.</p>'}${undated.length?'<h4>Date not set</h4>'+undated.map(t=>'<p>'+esc(t.title)+' '+button('Set date','occasional-edit',t.id,'ghost')+'</p>').join(''):''}`);
  const a=activityReady()?window.TidyActivityHost.analysis(dailyLogHistoryBoard()):null;
  const coverage=a?window.TidyActivityData.monthInfo(a,from.slice(0,7)):null,momentum=a?window.TidyActivityData.streak(a):null,legacy=activityReady()?window.TidyActivityHost.legacyNotes(board):null;
  const diagnostics=a&&(a.undated||a.missingIds||a.future)?detail('Calendar record warnings','<p>'+a.undated+' invalid or undated · '+a.missingIds+' missing IDs · '+a.future+' future records. Original history is kept.</p>'):'';
  const summary=coverage?`<div class="row spread calendar-summary"><span>${coverage.covered} / ${coverage.total} days marked${coverage.star?' ✦':''}</span><span>${momentum.count} day momentum</span></div>`:'';
  return `<section class="calendar-view"><div class="calendar-month-head">${button('‹','calendar-month-prev','','ghost','aria-label="Previous month"')}<h2>${esc(month.toLocaleDateString('en-GB',{month:'long',year:'numeric'}))}</h2>${button('›','calendar-month-next','','ghost','aria-label="Next month"')}</div>${summary}<div class="calendar-grid">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(s=>`<strong class="calendar-heading">${s}</strong>`).join('')}${cells}</div><p class="calendar-footnote"><span>✦ Occasional</span> · <span>🍂 Seasonal</span> · <span>🎂 Birthday</span> · <span>▣ Appointment</span></p>${message}${diagnostics}${legacy?.issue?'<p class="error">'+esc(legacy.issue)+'</p>':''}${legacy?.count?button('Review local diary import ('+legacy.count+')','calendar-import-diary','','ghost wide'):''}${upcoming}${button('🎁 Gift tracker','navigate','gifts','ghost wide')}</section>`;
}
function calendarChoose(){occasionalEditor();}
function calendarOpenDate(iso){
 const d=S.parseDay(iso),now=new Date();if(!d)return;
 calendarOffset=(d.getUTCFullYear()-now.getFullYear())*12+d.getUTCMonth()-now.getMonth();render();calendarDay(iso);
}
function calendarCompletionCards(A,day){
 return A.completionGroups(board,day.wins).map((g,i)=>{
  const compact=g.rows.length===1&&!g.rows[0].subtask&&g.title===g.rows[0].title;
  const edit=w=>button('Edit','data-edit-completion',w.id,'ghost calendar-completion-edit',`aria-label="Edit recorded completion: ${esc(w.title)}"`);
  return `<article class="calendar-completion-group cal-group-${i%5}"><div class="calendar-completion-head"><div><strong>${esc(g.title)}</strong><small>${esc(room(g.room)?.name||A.roomName(g.room))} · ${g.rows.length} recorded · ${g.points} pt</small></div>${compact?edit(g.rows[0]):''}</div>${compact?'':g.rows.map(w=>`<div class="calendar-completion-item ${w.subtask?'calendar-completion-child':''}"><span>${w.subtask?'↳ ':''}${esc([...w.path,w.title].join(' › '))}</span>${edit(w)}</div>`).join('')}</article>`;
 }).join('');
}
function calendarDay(iso){
 const A=window.TidyActivityData,H=window.TidyActivityHost;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso)||A&&!A.validDay(iso))return;
 const today=calendarToday(),past=iso<today,entry=OCAL.preview(board,iso,1).days[0];
 const d=activityReady()?A.dayInfo(H.analysis(dailyLogHistoryBoard()),iso):null;
 const rows=past?(OCC?.dueTasks(board)||[]).filter(t=>OCAL.eligible(t)&&OCC.reminderDate(t)===iso).map(occasionalReminderRow).join(''):(entry?.items||[]).map(t=>`<div class="calendar-detail-row"><div class="grow"><strong>${esc(t.title)}</strong><div class="small">${esc(room(t.room)?.name||'General')}${t.minutes!=null?' · '+esc(TIME.formatMinutes(t.minutes)):''}${t.paused?' · Paused':''}</div></div>${t.seasonalPlan||OCC.isSeasonal(task(t.taskId))?button('View Seasonal','navigate','seasonal','ghost'):OCC.ready(board,task(t.taskId))?button('Add to task list','occasional-activate',t.taskId,'primary'):button('Edit reminder','occasional-edit',t.taskId,'ghost')}${!t.seasonalPlan&&!OCC.isSeasonal(task(t.taskId))?button('Remove from Calendar','calendar-exclude-task',t.taskId,'ghost'):''}</div>`).join('');
 const history=d&&iso<=today?`<section class="calendar-day-history"><h3>Completed tasks (${d.count}) · ${d.points} points</h3>${calendarCompletionCards(A,d)}${d.wins.length?button('Move completed tasks','calendar-move-completed',iso,'wide ghost'):''}${button('＋ Add completed tasks','calendar-add-completions',iso,'wide ghost')}</section>`:'';
 const symbol=d?.occasion?`<p>${esc(d.occasion.symbol)} ${esc(d.occasion.description)}</p>`:'';
 dialog(dayHeading(iso),organiserAppointments(iso)+(rows?`<section><h3>Planned tasks</h3>${rows}${button('Move planned tasks','calendar-move-planned',iso,'wide ghost')}</section>`:'')+symbol+(activityReady()?button(F().activityDiary?.annotations?.[iso]?'Edit day symbol':'＋ Day symbol','calendar-day-symbol',iso,'wide ghost'):'')+history+`<details class="calendar-daybook"><summary>Daily Log details</summary><div data-daily-log-calendar-snapshot data-date="${esc(iso)}"></div></details><div class="row">${button('Open Daily Log','daily-log-open',iso,'ghost')}</div>`);
 renderCalendarDailyLogSnapshot(editor.querySelector('[data-daily-log-calendar-snapshot]'),iso);
}
function calendarMovePlanned(iso){
 const today=calendarToday(),past=iso<today,offered=OCAL.moveChoices(board,iso).filter(r=>!past||OCC.ready(board,task(r.id)));
 if(!offered.length){notice('No planned tasks are available to move.');return;}
 const eligible=offered.filter(r=>!r.reason),rows=offered.map(r=>r.reason?'<p class="small">'+esc(r.title)+' · '+esc(r.reason)+'</p>':check(r.title+' · '+(room(r.room)?.name||'Whole house'),'movePlannedId',false,`value="${esc(r.id)}"`)).join('');
 dialog('Move planned tasks · '+dayHeading(iso),'<p class="small">Choose tasks to move. Their completion history and repeat intervals stay unchanged. Seasonal changes apply to this occasion only.</p><div class="data-bulk-date-picker">'+rows+'</div>'+(eligible.length?field('New date','movePlannedDate',iso<today?today:iso,'date',`required min="${esc(today)}"`):''),eligible.length?fd=>{
  if(pendingExternal)throw Error('Calendar changed. Reopen this date.');
  const ids=[...new Set(fd.getAll('movePlannedId'))],destination=String(fd.get('movePlannedDate')||''),selected=ids.map(id=>eligible.find(r=>r.id===id));
  if(!ids.length||selected.some(r=>!r))throw Error('Select at least one offered task.');
  // Validate on a disposable board before showing the final confirmation.
  OCAL.movePlanned(M.clone(board),iso,destination,selected,calendarToday());
  dialog('Confirm date change','<p>Move '+selected.length+' planned task'+(selected.length===1?'':'s')+' to '+esc(dayHeading(destination))+'?</p><ul>'+selected.map(r=>'<li>'+esc(r.title)+'</li>').join('')+'</ul>',()=>{
   if(pendingExternal)throw Error('Calendar changed. Reopen this date.');
   if(change(b=>OCAL.movePlanned(b,iso,destination,selected,calendarToday()),{redraw:false})){closeDialog(true);calendarOpenDate(destination);notice(selected.length+' planned tasks moved.');}
  },{saveLabel:'Move tasks'});
 }:null,{saveLabel:'Review move'});
}
function calendarMoveCompleted(iso){
 const A=window.TidyActivityData,H=window.TidyActivityHost;if(!activityReady()||iso>calendarToday())return;
 const day=A.dayInfo(H.analysis(dailyLogHistoryBoard()),iso);
 bulkDateDialog(day.wins.map(w=>w.id),iso);
}
function calendarSymbolEditor(iso){
 const A=window.TidyActivityData,H=window.TidyActivityHost;if(!activityReady()||!A.validDay(iso))return;
 const old=F().activityDiary?.annotations?.[iso],d=A.dayInfo(H.analysis(dailyLogHistoryBoard()),iso);
 const options=Object.entries(A.OCCASIONS).filter(([key])=>iso>calendarToday()?key==='appointment'||key===old?.type:!d.count||!['rest','outing','holiday'].includes(key)||key===old?.type);
 dialog('Day symbol · '+dayHeading(iso),select('Symbol','type',[['','None'],...options.map(([key,a])=>[key,a.symbol+' '+a.description])],old?.type||'')+field('Custom symbol (if selected)','symbol',old?.type==='custom'?old.symbol:'✦','text','maxlength="24"')+field('Note (optional)','description',old?.description||'','text','maxlength="80"'),fd=>{
  if(pendingExternal)throw Error('Calendar changed. Reopen this day.');
  const type=String(fd.get('type')||'');
  if(change(b=>{const history=window.TidyDailyLogCore?.projectCompletionDates(b,{schemaVersion:1,records:b.features.dailyLogRecords,rewashes:b.features.dailyLogRewashes})||b;b.features.activityDiary=H.saveDay(history,iso,type?{type,symbol:fd.get('symbol'),description:fd.get('description')}:null);})){closeDialog(true);calendarDay(iso);}
 },{saveLabel:'Save symbol'});
}
function calendarAddCompletions(iso){
 if(iso>calendarToday())return;
 dialog('Add completed tasks · '+dayHeading(iso),select('Room','room',rooms().filter(r=>!r.archived).map(r=>[r.id,r.name]),roomId)+'<label class="field">Tasks (one per line)<textarea name="titles" rows="6" required maxlength="7500"></textarea></label>',fd=>{
  if(pendingExternal)throw Error('Tasks changed. Reopen this day.');
  if(change(b=>{window.TidyTaskData.addCalendarCompletions(b,{day:iso,roomId:String(fd.get('room')),titles:fd.get('titles')},M,window.TidyDailyLogCore);if(activityReady()){const A=window.TidyActivityData,history=window.TidyDailyLogCore.projectCompletionDates(b,{schemaVersion:1,records:b.features.dailyLogRecords,rewashes:b.features.dailyLogRewashes}),d=window.TidyActivityHost.analysis(history);b.features.activityDiary.earned=A.earnedMonths(d);}})){closeDialog(true);calendarDay(iso);}
 },{saveLabel:'Record completed tasks'});
}
// Stage 10C · Draft-only guided Schedule Maker, recovered from the earlier calendar reference.
function managementRoomGroups(items,renderItem,roomIdOf=t=>t.room,renderRows=rows=>rows.map(renderItem).join('')){
 const groups=new Map();for(const item of items){const id=roomIdOf(item)||'';if(!groups.has(id))groups.set(id,[]);groups.get(id).push(item);}
 return [...groups].map(([id,rows])=>`<details open class="room-task-section management-room-group" data-library-room-key="${esc(id)}"><summary><span class="management-room-heading">${guardianThumb(id)}<strong>${esc(room(id)?.name||(id?'Unknown room':'General'))}</strong><small>${rows.length}</small></span></summary><div class="management-room-rows">${renderRows(rows)}</div></details>`).join('');
}
function schedulePage(){return '<section class="management-page">'+occasionalLibraryContent()+'</section>';}

function occasionalEditor(existing=null,defaultRoom=''){
 const t=existing||M.task({title:'',room:defaultRoom,repeatMonths:3,seasonMonth:0,nextDue:'',occasionKind:'occasional'});
 dialog(existing?'Edit occasional job':'Add occasional job',field('Job','title',t.title,'text','required maxlength="300"')+select('Room','room',[['','Whole house'],...rooms().map(r=>[r.id,r.name])],t.room)+field('Repeat every (months)','repeatMonths',t.repeatMonths||3,'number','min="1" max="120" step="1"')+select('Seasonal UK month (optional)','seasonMonth',[['0','Nonseasonal'],...Array.from({length:12},(_,i)=>[String(i+1),new Date(2026,i,15).toLocaleString('en-GB',{month:'long'})])],t.seasonMonth||0)+field('Next suggested date','nextDue',OCC.reminderDate(t),'date',existing?'':'required')+field('Estimated time','estimate',t.estimate||0,'number','min="0" max="10000" step="any"')+field('Priority (1 highest)','priority',t.priority||3,'number','min="1" max="5"')+area('Tools','tools',t.tools||'')+area('Subtasks — one per line','children',t.children.map(c=>c.title).join('\n')),fd=>{
  const details={title:String(fd.get('title')||'').trim(),room:String(fd.get('room')||''),repeatMonths:Number(fd.get('repeatMonths')),seasonMonth:Number(fd.get('seasonMonth')),nextDue:String(fd.get('nextDue')||''),estimate:(TIME.durationMinutes(fd.get('estimateHours'),fd.get('estimate'),10000)??0),priority:Number(fd.get('priority')||3),tools:String(fd.get('tools')||'')};OCC.validate(details);
  if(change(b=>{if(existing){const task=b.tasks.find(x=>x.id===existing.id);const changedDue=OCC.reminderDate(task)!==details.nextDue||Number(task.repeatMonths)!==details.repeatMonths;Object.assign(task,details,{calendarExcluded:false});if(fd.has('children'))task.children=M.reconcileChildren(task.children,String(fd.get('children')).split('\n'));if(changedDue&&task.calendarSchedule){task.calendarSchedule={firstDue:details.nextDue,unit:'months',every:details.repeatMonths};}}else M.add(b,M.task({...details,occasionKind:'occasional',calendarEnabled:true,messImpact:'none',children:String(fd.get('children')||'').split('\n').map(x=>x.trim()).filter(Boolean).map(title=>M.child({title}))}));}))closeDialog(true);
 },{saveLabel:existing?'Save changes':'Add job'});
}
// Bulk date correction uses the records currently offered by the visible
// Daily or History view. The confirmation carries the exact selected IDs.
function bulkDateDialog(ids,calendarSource=null){
 const TD=window.TidyTaskData,core=window.TidyDailyLogCore;
 const offered=[...new Set(ids)],available=(F().wins||[]).filter(w=>offered.includes(w.id));
 if(!available.length||!core){notice('No recorded completions available.');return;}
 const snapshot=new Map(),rows=[];
 for(const win of available){
  try{
   const p=TD.completionDateSelection(board,[win.id],core),r=p.rows[0];snapshot.set(win.id,p.signature);
   rows.push(check(win.title+' · '+taskDataDayLabel(r.date)+' · '+TD.creditedPerson(win),'bulkDateId',false,'value="'+esc(win.id)+'"'));
  }catch(e){rows.push('<p class="small">'+esc(win.title)+' · Needs separate date review</p>');}
 }
 if(!snapshot.size){notice('Resolve the completion-date conflicts before editing.');return;}
 dialog('Change completion dates','<p class="small">Select the recorded completions to move. Original points, timestamps and timer attempts stay unchanged.</p><div class="data-bulk-date-picker">'+rows.join('')+'</div>'+field('Move to date','bulkDate',calendarSource||(dataView==='day'?dataDay:TD.todayDay()),'date',calendarSource?`required max="${esc(calendarToday())}"`:'required'),fd=>{
  const selected=[...new Set(fd.getAll('bulkDateId'))],date=String(fd.get('bulkDate')||'');
  if(!selected.length||selected.some(id=>!snapshot.has(id)))throw Error('Select at least one offered completion.');
  if(!TD.validDay(date)||calendarSource&&date>calendarToday())throw Error('Choose a valid completion date, not in the future.');
  if(pendingExternal)throw Error('Data changed on another device. Reopen the review.');
  for(const id of selected)if(TD.completionDateSelection(board,[id],core).signature!==snapshot.get(id))throw Error('A selected completion changed. Reopen the review.');
  const plan=TD.completionDateSelection(board,selected,core),count=plan.rows.filter(r=>r.date!==date).length;
  if(!count){closeDialog(true);notice('These completions already have that date.');return;}
  dialog('Review date correction','<p>Move <strong>'+count+'</strong> completion'+(count===1?'':'s')+' to <strong>'+esc(taskDataDayLabel(date))+'</strong>?</p><ul>'+plan.rows.map(r=>'<li>'+esc(r.win.title)+' · '+esc(taskDataDayLabel(r.date))+'</li>').join('')+'</ul><p class="small">Completion counts, points and Activity Calendar follow the corrected day. Saved timer time stays on its original date.</p>',()=>{
   if(pendingExternal)throw Error('Data changed on another device. Reopen the review.');
   if(change(b=>TD.bulkCompletionDate(b,selected,date,plan.signature,core),{redraw:false})){
    closeDialog(true);if(calendarSource)calendarOpenDate(date);else{if(dataView==='day')dataDay=date;render();}notice(count+' completion'+(count===1?'':'s')+' corrected. Original records kept.');
   }
  },{saveLabel:'Move completions'});
 },{saveLabel:'Review dates'});
}
function openBulkDateCorrection(){
 const TD=window.TidyTaskData;
 if(dataView==='day'){bulkDateDialog(dailyTaskData(TD).rows.map(r=>r.winId).filter(Boolean));return;}
 if(dataView==='history'){
  const range=taskDataEnsureRange(TD),history=TD.selectCompletionRows(dailyLogHistoryBoard(),{fromDay:range.fromDay,toDayExclusive:range.toDayExclusive,roomId:dataRoom,memberId:dataMember,taskId:dataTaskFilter,...(dataChartSelection||{})});
  bulkDateDialog(history.slice(0,dataVisible).map(w=>w.id));
 }
}

function editDataCompletion(id){
 const win=F().wins.find(w=>w.id===id);if(!win){notice('Completion unavailable.');return;}
 dialog('Edit completed task','<p><strong>'+esc(win.title||'Completed task')+'</strong></p><p class="small">Choose what to correct in this historical record. The original Task and timer are kept.</p>'+button('Edit name only','data-rename-completion',id,'wide')+button('Edit date or credited person','data-date-person-completion',id,'wide ghost')+(win._kind==='little-often'?button('Remove this completion','data-remove-quick-completion',win.id,'ghost',`aria-label="Remove completion: ${esc(win.title)}"`):''));
}
function renameDataCompletion(id){
 const TD=window.TidyTaskData,snapshot=TD.completionTitleSnapshot(board,id);
 dialog('Edit completed task name','<p class="small">Only this completion name changes. Date, credited person, saved Task, points and timer records stay unchanged.</p>'+field('Completed task title','title',snapshot.win.title||'','text','required maxlength="140"'),fd=>{
  if(pendingExternal)throw Error('Data changed on another device. Reopen the editor.');
  const value=fd.get('title');
  if(!TD.editCompletionTitle(M.clone(board),id,value,snapshot.signature)){closeDialog(true);return;}
  if(change(b=>TD.editCompletionTitle(b,id,value,snapshot.signature),{redraw:false})){closeDialog(true);render();notice('Completion name corrected.');}
 },{saveLabel:'Save name'});
}
function editDataCompletionDatePerson(id){
 const win=(F().wins||[]).find(w=>w?.id===id),core=window.TidyDailyLogCore,TD=window.TidyTaskData;
 if(!win||!core?.completionDate||!TD?.editCompletion){notice('Completion editing is unavailable. No changes were saved.');return;}
 let effective;
 try{effective=core.completionDate(dailyLogState(),win);}catch(error){notice(error.message);return;}
 if(effective.conflict){notice('Resolve this completion date conflict in Daily Log before editing.');return;}
 const day=effective.date||TD.completionDay(win);
 if(!day){notice('This completion has no valid date to correct.');return;}
 const signature=TD.completionDateSelection(board,[id],core).signature;
 const content=`<p><strong>${esc(win.title||'Completed task')}</strong></p><p class="small">This changes the credited person or completion date only. Original time, points and timers stay unchanged.</p>`+field('Completed by (display name)','person',win.person||'Unattributed','text','required maxlength="100"')+field('Completion date','date',day,'date','required');
 dialog('Edit date or credited person',content,fd=>{
  if(pendingExternal||TD.completionDateSelection(board,[id],core).signature!==signature)throw Error('This completion changed. Reopen the editor.');
  const values={title:win.title,person:fd.get('person'),date:fd.get('date')};
  if(change(b=>TD.editCompletion(b,id,values,core))){
   closeDialog(true);
   if(route==='data'&&dataView==='day'&&dataDay!==String(values.date)){dataDay=String(values.date);render();}
   notice('Completion corrected. Original time, points and timers were kept.');
  }
 },{saveLabel:'Save correction'});
}
function taskDataRangeFor(range,TD,anchor=TD.todayDay()){
 if(range==='day')return {fromDay:anchor,toDayExclusive:TD.plusDay(anchor,1)};
 if(range==='week')return {fromDay:TD.plusDay(anchor,-6),toDayExclusive:TD.plusDay(anchor,1)};
 const month=anchor.slice(0,7)+'-01';
 if(range==='year')return {fromDay:TD.plusMonths(month,-11),toDayExclusive:TD.plusMonths(month,1)};
 return {fromDay:month,toDayExclusive:TD.plusMonths(month,1)};
}
function taskDataEnsureRange(TD){
 if(!TD.validDay(dataRangeStart)||!TD.validDay(dataRangeEnd)||dataRangeStart>dataRangeEnd){const range=taskDataRangeFor(dataRange==='custom'?'month':dataRange,TD);dataRangeStart=range.fromDay;dataRangeEnd=TD.plusDay(range.toDayExclusive,-1);}
 return {fromDay:dataRangeStart,toDayExclusive:TD.plusDay(dataRangeEnd,1)};
}
function taskDataPriorRange(range,TD){
 const days=Math.max(1,Math.round((Date.parse(range.toDayExclusive+'T12:00:00Z')-Date.parse(range.fromDay+'T12:00:00Z'))/86400000));
 return {fromDay:TD.plusDay(range.fromDay,-days),toDayExclusive:range.fromDay,days};
}
function taskDataDayLabel(day,monthOnly=false){
 const date=new Date(`${day}T12:00:00.000Z`);return Number.isFinite(date.getTime())?date.toLocaleDateString('en-GB',{timeZone:'Europe/London',...(monthOnly?{month:'short',year:'numeric'}:{day:'numeric',month:'short'})}):'Date unavailable';
}
function taskDataBuckets(rows,range,TD){
 const end=TD.plusDay(range.toDayExclusive,-1),startMs=Date.parse(`${range.fromDay}T12:00:00Z`),endMs=Date.parse(`${range.toDayExclusive}T12:00:00Z`),days=Math.max(1,Math.round((endMs-startMs)/86400000)),monthly=dataRange==='year'||days>62,buckets=[];
 let cursor=monthly?range.fromDay.slice(0,7)+'-01':range.fromDay;
 while(cursor<range.toDayExclusive){
  const next=monthly?TD.plusMonths(cursor,1):TD.plusDay(cursor,1),fromDay=cursor<range.fromDay?range.fromDay:cursor,toDayExclusive=next>range.toDayExclusive?range.toDayExclusive:next;
  const count=rows.filter(row=>{const day=TD.completionDay(row);return day>=fromDay&&day<toDayExclusive;}).length;
  buckets.push({fromDay,toDayExclusive,count,label:taskDataDayLabel(fromDay,monthly)});cursor=next;
 }
 return buckets;
}
function taskDataActivityChart(rows,range,TD){
 const buckets=taskDataBuckets(rows,range,TD),max=Math.max(1,...buckets.map(bucket=>bucket.count));
 return `<div class="data-chart-scroll" role="group" aria-label="Completion activity chart">${buckets.map(bucket=>`<button type="button" class="data-chart-point" data-action="data-chart-select-day" data-from="${bucket.fromDay}" data-to="${bucket.toDayExclusive}" aria-label="${bucket.count} completion${bucket.count===1?'':'s'} on ${esc(bucket.label)}. Open matching History records"><span class="data-chart-bar-track"><span class="data-chart-bar-fill" style="height:${bucket.count?Math.max(7,Math.round(bucket.count/max*100)):2}%"></span></span><strong>${bucket.count}</strong><span>${esc(bucket.label)}</span></button>`).join('')}</div>`;
}
function taskDataRoomChart(entries,total){
 const colors=['#8271d8','#29a38d','#e4a94e','#dd6b89','#4e9bd1','#a267a1','#7da45a','#db8759'];let offset=0;const circumference=2*Math.PI*42;
 const rings=entries.map((entry,index)=>{const length=circumference*(entry.count/total),dash=`${length} ${circumference-length}`,shift=-offset,color=colors[index%colors.length],label=`${esc(entry.name)} · ${entry.count} completions`,ring=`<circle class="data-donut-segment" cx="60" cy="60" r="42" fill="none" stroke="${color}" stroke-width="18" stroke-dasharray="${dash}" stroke-dashoffset="${shift}" aria-hidden="true"/><circle class="data-donut-slice" role="button" tabindex="0" data-action="data-chart-select-room" data-id="${esc(entry.id)}" aria-label="Open ${esc(entry.name)} completion records, ${entry.count} recorded" cx="60" cy="60" r="42" fill="none" stroke="transparent" stroke-width="40" stroke-dasharray="${dash}" stroke-dashoffset="${shift}" pointer-events="stroke"><title>${label}</title></circle>`;offset+=length;return ring;}).join('');
 return `<div class="data-donut-layout"><svg class="data-donut" viewBox="0 0 120 120" role="group" aria-label="Room completion chart. Select a slice to open its completion records"><g transform="rotate(-90 60 60)">${rings}</g><text x="60" y="57" text-anchor="middle">${total}</text><text x="60" y="73" text-anchor="middle">tasks</text></svg><div class="data-chart-legend">${entries.map((entry,index)=>`<button type="button" data-action="data-chart-select-room" data-id="${esc(entry.id)}" aria-label="Open ${esc(entry.name)} completions"><span class="data-legend-dot" style="--legend:${colors[index%colors.length]}"></span><span>${esc(entry.name)}</span><strong>${entry.count}</strong></button>`).join('')}</div></div>`;
}
function taskDataMemberChart(entries,max){
 return `<div class="data-member-chart" role="group" aria-label="Recorded member completion comparison">${entries.map(entry=>`<button type="button" class="data-member-bar-row" data-action="data-chart-select-member" data-id="${esc(entry.id)}" aria-label="Open ${esc(entry.id)} completion records, ${entry.count} recorded"><span>${esc(entry.id)}</span><span class="data-member-track"><span style="width:${Math.round(entry.count/max*100)}%"></span></span><strong>${entry.count}</strong></button>`).join('')}</div>`;
}
function taskDataPeriodCompareChart(current,previous,action,label){
 const prior=new Map(previous.map(entry=>[entry.id,entry.count])),all=[...new Map([...current,...previous].map(entry=>[entry.id,entry])).values()].map(entry=>({id:entry.id,name:entry.name||entry.id,count:current.find(row=>row.id===entry.id)?.count||0,previous:prior.get(entry.id)||0})).sort((a,b)=>Math.max(b.count,b.previous)-Math.max(a.count,a.previous)||a.name.localeCompare(b.name)).slice(0,8),max=Math.max(1,...all.flatMap(entry=>[entry.count,entry.previous]));
 if(!all.length)return '<p class="small">No recorded data in either period.</p>';
 return '<p class="small">Selected period / previous period</p><div class="data-member-chart" role="group" aria-label="'+esc(label)+' comparison with previous period">'+all.map(entry=>{const row='<span>'+esc(entry.name)+'</span><span style="display:grid;gap:3px"><span class="data-member-track"><span style="width:'+Math.round(entry.count/max*100)+'%"></span></span><span class="data-member-track"><span style="width:'+Math.round(entry.previous/max*100)+'%;background:#7865a8"></span></span></span><strong>'+entry.count+' / '+entry.previous+'</strong>';return entry.count?'<button type="button" class="data-member-bar-row" data-action="'+action+'" data-id="'+esc(entry.id)+'" aria-label="Open selected period '+esc(entry.name)+' records, '+entry.count+'; previous period '+entry.previous+'">'+row+'</button>':'<div class="data-member-bar-row" aria-label="'+esc(entry.name)+': none selected, '+entry.previous+' previous">'+row+'</div>';}).join('')+'</div>';
}
function taskDataTimeChart(entries){
 const rows=entries.filter(entry=>entry.timeMs>0||entry.previousTimeMs>0).sort((a,b)=>Math.max(b.timeMs,b.previousTimeMs)-Math.max(a.timeMs,a.previousTimeMs)||a.item.title.localeCompare(b.item.title)).slice(0,6),max=Math.max(1,...rows.flatMap(entry=>[entry.timeMs,entry.previousTimeMs]));
 if(!rows.length)return '<p>No recorded task time in either period.</p>';
 return '<p class="small">Selected period / previous period · recorded time</p><div class="data-member-chart" role="group" aria-label="Recorded task time comparison with previous period">'+rows.map(entry=>{const label=entry.item.title,current=entry.timeMs?TIME.format(entry.timeMs):'None',previous=entry.previousTimeMs?TIME.format(entry.previousTimeMs):'None';return '<button type="button" class="data-member-bar-row" data-action="data-open-task" data-id="'+esc(entry.root.id)+'" '+(entry.item.id!==entry.root.id?'data-child="'+esc(entry.item.id)+'"':'')+' aria-label="Open '+esc(label)+' task details; selected period '+current+'; previous period '+previous+'"><span>'+esc(label)+'</span><span style="display:grid;gap:3px"><span class="data-member-track"><span style="width:'+Math.round(entry.timeMs/max*100)+'%"></span></span><span class="data-member-track"><span style="width:'+Math.round(entry.previousTimeMs/max*100)+'%;background:#7865a8"></span></span></span><strong>'+current+' / '+previous+'</strong></button>';}).join('')+'</div>';
}
function taskDataUndoAllowed(win){return !!window.TidyTaskData?.completionUndoPlan(board,win?.id).allowed;}
function undoDataRecord(id){
 const TD=window.TidyTaskData,win=F().wins.find(w=>w.id===id),plan=TD.completionUndoPlan(board,id);
 if(!win||!plan.allowed){notice(plan.reason||'Completion unavailable.');return;}
 const detail=['laundry','custom-laundry','uniform'].includes(plan.action)?' Its latest laundry step is restored.':plan.action==='occasional'?' Its previous due date is restored.':plan.action==='historical-child'?' This subtask is no longer in the task list. No task will be restarted.':plan.action==='shared-historical-award'?' The original task is absent from the last saved household. Only this award will be removed if the shared record is still unchanged; no task will be recreated.':plan.action==='historical-award'?' The original task is no longer in this local board. Only this historical award will be removed; no task will be recreated or restarted.':' Its other completion history is retained.';
 confirmDialog(['historical-award','shared-historical-award'].includes(plan.action)?'Remove historical completion?':'Undo this completion?', 'Remove only “'+(win.title||'this completion')+'” and its awarded points.'+detail+' Other completion records and saved time are kept.',()=>{
  if(pendingExternal){notice('Data changed on another device. Reopen the review.');return false;}
  if(!change(b=>TD.applyCompletionUndo(b,id,plan.signature,{M,CARE,OCC,owner:TIME.ownerOf(b)})))return false;
  if(quickFeedback.get(win.taskId)?.winId===id)quickFeedback.delete(win.taskId);
  notice(plan.action==='shared-historical-award'?'Historical Undo saved locally; household sync will check the latest record.':'One completion undone.');return true;
 },'Undo completion');
}
function taskDataOpenHistory(selection){
 const entering=dataView!=='history';
 if(selection!==undefined)dataChartSelection=selection;
 if(entering)dataHistoryReturnContext={view:dataView,scroll:window.scrollY||0,selection:dataChartSelection?{...dataChartSelection}:null,range:dataRange,rangeStart:dataRangeStart,rangeEnd:dataRangeEnd,member:dataMember,room:dataRoom,task:dataTaskFilter,filtersOpen:dataFiltersOpen};
 dataTaskId='';dataView='history';dataVisible=12;render();window.scrollTo(0,0);
}
function taskDataBackFromHistory(){
 const prior=dataHistoryReturnContext,next=['day','overview','task-times','daybook'].includes(prior?.view)?prior.view:'overview',scroll=Number(prior?.scroll)||0;
 if(prior){dataChartSelection=prior.selection?{...prior.selection}:null;dataRange=prior.range;dataRangeStart=prior.rangeStart;dataRangeEnd=prior.rangeEnd;dataMember=prior.member;dataRoom=prior.room;dataTaskFilter=prior.task;dataFiltersOpen=prior.filtersOpen;}
 dataHistoryReturnContext=null;
 dataTaskId='';dataView=next;render();requestAnimationFrame(()=>window.scrollTo(0,scroll));
}
function taskDataOrphanAttempts(historyBoard,owner){
 const TD=window.TidyTaskData;if(!TD)return[];
 const activeIds=new Set((historyBoard.tasks||[]).flatMap(root=>[root.id,...(root.mergedTaskIds||[]),...(root.children||[]).map(child=>child.id)]));
 return (historyBoard.features?.questTimings||[]).filter(row=>row?.taskId&&!activeIds.has(row.taskId)&&TD.sameOwner(row.owner,owner)).map(row=>({...row,taskTitle:TD.attemptTitle(historyBoard,row)}));
}
function dataCompletionRowRebuild(win,withPoints=true){
 const title=String(win.title||'Completed task'),date=window.TidyTaskData?.completionDay(win)||'Date not recorded',details=`${taskDataDayLabel(date)} · ${String(win.person||'Unattributed')}${withPoints?` · ${Number(win.points)||0} point${Number(win.points)===1?'':'s'}`:''}`;
 const undo=taskDataUndoAllowed(win)?button('Undo','data-undo-completion',win.id,'ghost data-completion-undo',`aria-label="Undo only this completion: ${esc(title)}"`):button('Undo info','data-undo-completion',win.id,'ghost',`aria-label="Why Undo is unavailable: ${esc(title)}"`);
 return `<article class="data-completion data-completion-record"><div class="data-completion-line"><strong>${esc(title)}</strong><span class="data-completion-meta">${esc(details)}</span></div><div class="data-record-actions">${button('Edit','data-edit-completion',win.id,'ghost data-completion-edit',`aria-label="Edit completion: ${esc(title)}"`)}${undo}</div></article>`;
}
function renderDataFamilies(groups,renderRow,recordIdOf=null){
 return groups.map(g=>{
  if(!g.hasChildren)return g.rows.map(x=>renderRow(x.row,x.index)).join('');
  const parents=g.rows.filter(x=>!x.child),children=g.rows.filter(x=>x.child);
  const ids=recordIdOf?[...new Set(g.rows.map(x=>recordIdOf(x.row)).filter(Boolean))]:[];
  const dateAction=ids.length?button('Change family date','data-family-date','','ghost','data-family-ids="'+esc(JSON.stringify(ids))+'" aria-label="Change completion date for '+esc(g.title)+' and subtasks"'):'';
  return '<section class="data-task-family"><header class="data-family-heading"><strong>'+esc(g.title)+'</strong><span>'+esc(room(g.room)?.name||g.room||'General')+' · '+children.length+' subtask record'+(children.length===1?'':'s')+'</span>'+dateAction+'</header>'+parents.map(x=>renderRow(x.row,x.index)).join('')+'<div class="data-task-children">'+children.map(x=>renderRow(x.row,x.index)).join('')+'</div></section>';
 }).join('');
}
function manualTaskMerge(keepId){
 const C=window.TidyTaskCleanup;if(!C)return notice('Task merging is unavailable.');
 const plans=C.manualChoices(board,keepId),keep=board.tasks.find(t=>t.id===keepId);
 if(!keep||!plans.length)return dialog('Merge tasks','<p>No other eligible tasks in the same room. Scheduled, protected or conflicting tasks cannot be merged here.</p>');
 dialog('Merge into '+keep.title,'<p class="small">'+esc(room(keep.room)?.name||'Room')+' · Keep this task and combine its history with another task in this room.</p>'+select('Task to merge','mergeSource',[['','Choose task'],...plans.map(p=>[p.others[0].id,p.others[0].title+' · '+(p.others[0].done?'completed':'active')])],''),fd=>{
  const chosen=plans.find(p=>p.others[0].id===String(fd.get('mergeSource')||''));
  if(!chosen)throw Error('Choose a task to merge.');
  if(pendingExternal)throw Error('Data changed. Reopen the merge review.');
  const source=chosen.others[0],current=C.manualPlan(board,keepId,source.id);
  if(current.reason||current.signature!==chosen.signature)throw Error('Tasks changed. Reopen the merge review.');
  confirmDialog('Merge these tasks?','Keep “'+keep.title+'” and combine “'+source.title+'” into it. '+current.count+' completion records remain, with their original timings and points. Only do this if both names describe the same job.',()=>{
   if(pendingExternal)throw Error('Data changed. Reopen the merge review.');
   if(!change(b=>C.applyManual(b,keepId,source.id,current.signature),{redraw:false}))return false;
   dataTaskId=keepId;closeDialog(true);render();notice('Tasks merged. Original history retained.');return false;
  },'Merge tasks');
 },{saveLabel:'Review merge'});
}
function taskDataTaskDetail(){
 const TD=window.TidyTaskData;if(!TD)return card('Task Data is unavailable. Saved records have not changed.');
 const root=board.tasks.find(row=>row.id===dataTaskId||row.children.some(child=>child.id===dataTaskId)),item=root?.id===dataTaskId?root:root?.children.find(child=>child.id===dataTaskId);
 if(!root||!item)return `<section class="task-data-page task-data-rebuild">${button('‹ Task Times','data-task-back','','ghost')}<p>Task unavailable.</p></section>`;
 const historyBoard=dailyLogHistoryBoard(),owner=TIME.ownerOf(board),d=TD.perQuest(historyBoard,item.id,owner),attempts=(d.visibleAttempts||[]).slice().sort((a,b)=>(Date.parse(a.at||'')||0)-(Date.parse(b.at||'')||0)),maxDuration=Math.max(1,...attempts.map(row=>Number(row.durationMs)||0));
 const timeChart=attempts.length?`<div class="data-time-chart" role="img" aria-label="Your recorded timer attempts for ${esc(item.title)}">${attempts.slice(-8).map(row=>`<div><span>${esc(TIME.format(Number(row.durationMs)||0))}</span><i style="height:${Math.max(8,Math.round(Number(row.durationMs)/maxDuration*100))}%"></i><small>${esc(taskDataDayLabel(TD.eventDay(row.at)||''))}</small></div>`).join('')}</div>`:'<p class="small">No personal timed attempts are recorded for this Task.</p>';
 const completionRows=renderDataFamilies(TD.completionFamilies(historyBoard,TD.selectCompletionRows(historyBoard,{taskId:item.id})),win=>dataCompletionRowRebuild(win,true),win=>win.id)||'<p>No recorded completions.</p>';
 const attemptRows=attempts.slice().reverse().map(row=>`<article class="data-completion"><strong>${esc(TIME.format(Number(row.durationMs)||0))} · ${esc(row.kind||'Recorded')}</strong><span>${esc(taskDataDayLabel(TD.eventDay(row.at)||''))} · ${row.measured===false?'Recorded estimate':'Measured timer'}${row.excludedFromLearning?' · Excluded from estimate':''}</span>${row.note?`<p>${esc(row.note)}</p>`:''}${TIME.valid(row)?button('Exclude from estimate','data-exclude-time',row.id,'ghost'):''}</article>`).join('')||'<p>No personal timer detail to show.</p>';
 const estimate=Number(item.estimate)>0?TIME.format(Number(item.estimate)*60000):'Unknown';
 const learned=TIME.learnedFor(board,item),reusable=TIME.learningTemplateId(board,item);
 return `<section class="task-data-page task-data-rebuild">${tabs([['day','Daily'],['overview','Overview'],['history','History'],['task-times','Task Times'],['daybook','Daily Log']],dataView,'data-view','nested')}${button('‹ Task Times','data-task-back','','ghost')}<header class="data-task-heading"><p class="small">${root.id!==item.id?`${esc(root.title)} · Subtask`:esc(room(root.room)?.name||'Task')}</p><h2>${esc(item.title)}</h2></header><div class="data-metrics">${card(`<strong>${d.count}</strong><span>Completions</span>`)}${card(`<strong>${d.points}</strong><span>Points</span>`)}${card(`<strong>${d.fastestMs===null?'Unknown':TIME.format(d.fastestMs)}</strong><span>Fastest valid time · yours</span>`)}${card(`<strong>${d.averageMs===null?'Unknown':TIME.format(d.averageMs)}</strong><span>Recent average · yours</span>`)}</div>${card(`<h3>Your recorded timer history</h3><p class="small">Original estimate: ${esc(estimate)}${reusable&&learned!==null?' · Learned reusable estimate: '+esc(TIME.format(learned*60000)):''}</p>${timeChart}${attemptRows}`)}${card(`<h3>Completion history</h3>${completionRows}`)}${d.olderWinPeriods.length?card(`<h3>Older completion summaries</h3>${d.olderWinPeriods.map(row=>`<p>${esc(row.period)} · ${row.count} completions · ${row.points} points</p>`).join('')}`):''}${root.id===item.id&&!root.archived&&!root.mergedInto&&root.room&&window.TidyTaskCleanup?button('Merge another task into this one','data-manual-merge',root.id,'wide ghost'):''}${button('Export this Task history','data-export-quest',item.id,'ghost')}</section>`;
}

let dataClockSession='',dataClockDay='';
function dailyTaskData(TD){
 const raw=TD.dailyTime(dailyLogHistoryBoard(),{day:dataDay,owner:TIME.ownerOf(board)});
 if(dataClockDay!==dataDay){dataClockSession='';dataClockDay=dataDay;}
 const data=TD.dailySessionView(raw,dataClockSession);
 if(!data.session)dataClockSession='';
 return data;
}
function dailyClockLabel(s){
 const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 return fmt.format(s.from)+' – '+fmt.format(s.to)+' ('+TIME.format(s.activeMs)+' active'+(s.state==='running'?', running':s.state==='paused'?', paused':'')+')';
}
function dailyClockPicker(data){
 if(!data.clockSessions.length)return '';
 const editTarget=data.session||(data.clockSessions.length===1?data.clockSessions[0]:null);
 return '<div class="data-clock-row"><label class="field data-clock-session">View time by<select id="data-clock-session" aria-label="View time by cleaning session"><option value="">Whole day</option>'+data.clockSessions.map(s=>'<option value="'+esc(s.id)+'" '+(data.session?.id===s.id?'selected':'')+'>'+esc(dailyClockLabel(s))+'</option>').join('')+'</select></label>'+(editTarget?button('Edit clock in/out','data-edit-clock-session',editTarget.id,'ghost'):'')+'</div>';
}
function editClockSession(id){
 const row=(F().cleaningSessions||[]).find(s=>s.id===id);
 if(!row){notice('Cleaning session not found.');return;}
 const outMs=row.finishedAt??Date.now();
 dialog('Edit clock in / out',`<div class="clock-out-times">${ukTimeSelects('clockIn','Clock in',row.startedAt)}${row.state==='finished'?ukTimeSelects('clockOut','Clock out',outMs):''}</div>`+(row.state==='finished'?'':'<p class="small">Session is still active; clock out from the top bar or Clock out box.</p>'),fd=>{
  const startedAt=readUkTimeSelects(fd,'clockIn',row.startedAt);
  const finishedAt=row.state==='finished'?readUkTimeSelects(fd,'clockOut',row.startedAt):undefined;
  if(finishedAt!==undefined&&finishedAt<startedAt)throw Error('Clock out time must be after clock in time.');
  if(change(b=>M.amendCleaningSession(b,id,{startedAt,finishedAt}))){closeDialog(true);reconcileCleaningDisplays();notice('Clock in/out time updated.');}
 },{saveLabel:'Save times'});
}
function dailyTimeLabel(ms){return ms===null?'Unknown':TIME.format(ms);}
function dailyTimeColour(i){return ['#9c7ab0','#6faab0','#8999d1','#d38da8','#83b9a1','#b7a3d5'][i%6];}
function dailyTimeCard(r,i){
 const time=r.groupAnchor&&!r.groupMembers?'Combined':dailyTimeLabel(r.durationMs),spanner=button('🔧','data-daily-menu',r.id,'ghost data-daily-spanner',`aria-label="Edit or undo: ${esc(r.title)}"`);
 return `<article class="task data-daily-record position-colour-${i%6}"><div class="data-daily-record-main"><strong>${esc(r.title)}</strong><span>${esc(r.person)} · ${esc(room(r.room)?.name||r.room)} </span><small>${esc(r.kind)}</small></div><strong class="data-daily-duration">${esc(time)}</strong>${spanner}</article>`;
}
function dailyTimePie(data){
 const slices=data.rows.map((r,i)=>({...r,i})).filter(r=>r.durationMs>0),total=data.totalMs,circ=2*Math.PI*43;
 if(!slices.length)return '<p class="small">No measured or estimated task time for this day yet.</p>';
 let offset=0;
 const rings=slices.map(r=>{const length=circ*r.durationMs/total,shift=-offset;offset+=length;return `<circle cx="60" cy="60" r="43" fill="none" stroke="${dailyTimeColour(r.i)}" stroke-width="27" stroke-dasharray="${length} ${Math.max(0,circ-length)}" stroke-dashoffset="${shift}" pointer-events="none"/><circle class="data-donut-slice" role="button" tabindex="0" data-action="data-daily-detail" data-id="${esc(r.id)}" aria-label="${esc(r.title)}: ${esc(dailyTimeLabel(r.durationMs))}. View time" cx="60" cy="60" r="43" fill="none" stroke="transparent" stroke-width="28" stroke-dasharray="${length} ${Math.max(0,circ-length)}" stroke-dashoffset="${shift}" pointer-events="stroke"/>`;}).join('');
 return `<div class="data-donut-layout data-daily-pie"><svg class="data-donut" viewBox="0 0 120 120" role="group" aria-label="Daily task time chart"><g transform="rotate(-90 60 60)">${rings}</g><text x="60" y="58" text-anchor="middle">${esc(dailyTimeLabel(total))}</text><text x="60" y="71" text-anchor="middle">task time</text></svg><div class="data-chart-legend">${slices.map(r=>`<button type="button" data-action="data-daily-detail" data-id="${esc(r.id)}"><span class="data-legend-dot" style="--legend:${dailyTimeColour(r.i)}"></span><span>${esc(r.title)}</span><strong>${esc(dailyTimeLabel(r.durationMs))}</strong></button>`).join('')}</div></div>`;
}
function dailyTimeView(nav,TD){
 const data=dailyTaskData(TD),cleaning=data.session?data.session.activeMs:M.cleaningDailyMs(board,dataDay),rows=renderDataFamilies(TD.completionFamilies(board,data.rows,row=>row.record),dailyTimeCard,row=>row.winId);
 return `<section class="task-data-page task-data-rebuild task-data-daily-view">${nav}<header class="task-data-daily-heading"><h2>Daily Task Data</h2></header><div class="data-daily-nav">${button('‹','data-day-prev','','ghost','aria-label="Previous day"')}<label class="field" aria-label="Select day"><input id="data-day-picker" type="date" value="${esc(dataDay)}" aria-label="Select day"></label>${button('›','data-day-next','','ghost','aria-label="Next day"')}${button('Today','data-day-today','','ghost')}</div>${dailyClockPicker(data)}<div class="data-metrics">${card(`<strong>${data.rows.some(r=>r.durationMs!==null)?esc(dailyTimeLabel(data.totalMs)):'Unknown'}</strong><span>Task time</span>`)}${card(`<strong>${cleaning?esc(dailyTimeLabel(cleaning)):'Not recorded'}</strong><span>${data.session?'Session active time':'Clocked cleaning'} · separate</span>`)}</div>${card(`<h3>${data.session?'Session task time':'Time by task'}</h3>${dailyTimePie(data)}${data.rows.some(r=>r.kind==='Task estimate')?'<p class="small">Task estimate is used when no timer or cleaning clock time was recorded. Tap a task to edit it.</p>':''}${data.unknown?`<p class="small">${data.unknown} records have unknown or separately saved time.</p>`:''}`,'data-visual-card')}${card(`<h3>Tasks and saved time</h3>${data.rows.some(r=>r.winId)?button('Change multiple dates','data-bulk-date','','wide ghost'):''}${data.rows.filter(r=>r.winId&&TD.dailyGroupAvailable(board,r.winId)).length>=2?button('Assign combined time','data-daily-group','','wide ghost'):''}${(data.groupWarnings||[]).map(g=>'<div class="card"><p class="small">Combined time needs review: '+esc(g.title)+'. Original individual time is shown.</p>'+button('Clear combined time','data-daily-group-clear',g.anchorId,'ghost')+'</div>').join('')}${rows||'<p>No records for this date.</p>'}`)}</section>`;
}
function dailyTimeRecord(id){const r=dailyTaskData(window.TidyTaskData).rows.find(x=>x.id===id);if(!r)throw Error('Time record unavailable.');return r;}
function dailyTimeDetail(id,menu=false){
 if(String(id).startsWith('group:')&&dataClockSession&&!dailyTaskData(window.TidyTaskData).rows.some(x=>x.id===id)){dataClockSession='';render();}
 const r=dailyTimeRecord(id),win=r.winId?F().wins.find(w=>w.id===r.winId):null;
 if(r.groupMembers){dialog(r.title,'<p><strong>'+esc(dailyTimeLabel(r.durationMs))+'</strong> · one combined session</p><ul>'+r.groupMembers.map(m=>'<li>'+esc(m.title)+'</li>').join('')+'</ul>'+button('Clear combined time','data-daily-group-clear',r.groupAnchor,'wide ghost'));return;}
 const canEditTime=!r.groupAnchor&&!(r.kind==='Time saved separately or no time recorded');
 const canSplit=canEditTime&&r.durationMs>0&&dailyTaskData(window.TidyTaskData).rows.some(x=>x.id!==r.id&&!x.groupAnchor&&x.kind!=='Time saved separately or no time recorded');
 let canManual=false;if(win&&!r.groupAnchor)try{window.TidyTaskData.manualTimePlan(board,win.id,window.TidyDailyLogCore);canManual=true;}catch{}
 const buttons=(r.groupAnchor?button('View combined time','data-daily-detail','group:'+r.groupAnchor,'wide ghost'):'')+(canEditTime?button('Edit time','data-daily-edit-time',r.id,'wide'):'')+(canSplit?button('Split time with another task','data-daily-split-time',r.id,'wide ghost'):'')+(canManual?button('Record actual worked time','data-daily-manual',win.id,'wide ghost'):'')+(menu&&win?button('Edit completion','data-edit-completion',win.id,'wide ghost'):'')+(menu&&win?(taskDataUndoAllowed(win)?button('Undo completion','data-undo-completion',win.id,'wide ghost'):'<p class="small">Undo unavailable: '+esc(window.TidyTaskData.completionUndoPlan(board,win.id).reason)+'</p>'):'');
 dialog(r.title,`<div class="data-daily-detail"><strong>${esc(dailyTimeLabel(r.durationMs))}</strong><span>${esc(r.kind)}</span><p>${esc(r.person)} · ${esc(taskDataDayLabel(dataDay))}</p></div>${buttons}`);
}
function openDailyCombinedTime(){
 const TD=window.TidyTaskData,core=window.TidyDailyLogCore,day=dataDay,session=dataClockSession,data=dailyTaskData(TD),snap=new Map(),rows=[];
 for(const r of data.rows){if(!r.winId||!TD.dailyGroupAvailable(board,r.winId))continue;try{snap.set(r.winId,TD.dailyTimeEditSnapshot(board,r.id,core).signature);rows.push(check(r.title+' · '+r.person+' · '+dailyTimeLabel(r.durationMs),'combinedWin',false,'value="'+esc(r.winId)+'"'));}catch{}}
 if(snap.size<2){notice('Choose a day with at least two untimed task completions.');return;}
 dialog('Assign combined time','<p>Select tasks from one person. Enter their total worked time once, not a duration per task. Individual estimates and original completion records are kept; this will not teach individual task estimates.</p><div class="data-bulk-date-picker">'+rows.join('')+'</div>'+field('Combined time (minutes)','combinedMinutes','','number','required min="0" max="1440" step="0.01"'),fd=>{
  if(pendingExternal||dataDay!==day||dataClockSession!==session)throw Error('The selected day or session changed. Reopen the editor.');
  const ids=[...new Set(fd.getAll('combinedWin'))];if(ids.length<2||ids.some(id=>!snap.has(id)))throw Error('Select at least two offered completions.');
  for(const id of ids)if(TD.dailyTimeEditSnapshot(board,'win:'+id,core).signature!==snap.get(id))throw Error('A selected completion changed. Reopen the editor.');
  const value=TIME.durationMinutes('',fd.get('combinedMinutes'),1440);if(value===null)throw Error('Enter a combined duration.');
  const plan=TD.dailyGroupPlan(board,ids,day,core);
  if(change(b=>TD.assignDailyGroup(b,ids,day,Math.round(value*60000),plan.signature,core))){closeDialog(true);notice('Combined time recorded once.');}
 },{saveLabel:'Save combined time'});
}
function clearDailyCombinedTime(anchor){
 const TD=window.TidyTaskData,core=window.TidyDailyLogCore,snap=TD.dailyTimeEditSnapshot(board,'win:'+anchor,core);
 confirmDialog('Clear combined time?','Restore the original individual time credits. Completion records and timers are unchanged.',()=>{
  if(pendingExternal)throw Error('Data changed. Reopen the editor.');
  if(change(b=>TD.clearDailyGroup(b,anchor,snap.signature,core))){closeDialog(true);return true;}return false;
 },'Clear combined time');
}
function recordDailyManualTime(id){
 const TD=window.TidyTaskData,core=window.TidyDailyLogCore,plan=TD.manualTimePlan(board,id,core),day=dataDay,session=dataClockSession;
 const raw=plan.row.dailyManualTime?.durationMs?String(Math.round(plan.row.dailyManualTime.durationMs/600)/100):'';
 dialog('Record actual worked time','<p><strong>'+esc(plan.row.title)+'</strong></p><p>This is the time you actually worked, not a guess. It replaces any chart-only correction. It can inform your estimate when this task is saved for reuse within 14 days. Leave blank to remove the manually recorded work.</p>'+field('Actual time (minutes)','manualMinutes',raw,'number','min="0.01" max="1440" step="0.01"'),fd=>{
  if(pendingExternal||dataDay!==day||dataClockSession!==session)throw Error('The selected day or session changed. Reopen the editor.');
  const value=TIME.durationMinutes('',fd.get('manualMinutes'),1440);
  if(change(b=>TD.assignManualDailyTime(b,id,value===null?null:Math.round(value*60000),plan.signature,core))){closeDialog(true);notice('Actual worked time updated.');}
 },{saveLabel:'Save actual time'});
}
function openSplitDailyTime(id){
 const TD=window.TidyTaskData,core=window.TidyDailyLogCore,r=dailyTimeRecord(id);
 if(r.groupAnchor||r.kind==='Time saved separately or no time recorded'||!(r.durationMs>0)){notice('Choose a task with recorded time to split.');return;}
 const data=dailyTaskData(TD),others=data.rows.filter(x=>x.id!==r.id&&!x.groupAnchor&&x.kind!=='Time saved separately or no time recorded');
 if(!others.length){notice('Add or complete another task on this day to split time with.');return;}
 const totalMs=r.durationMs,defaultFirstMin=Math.round((totalMs/2)/600)/100,openedDay=dataDay,openedSession=dataClockSession;
 const sigA=TD.dailyTimeEditSnapshot(board,r.id,core).signature;
 const sigBMap=new Map();for(const o of others)try{sigBMap.set(o.id,TD.dailyTimeEditSnapshot(board,o.id,core).signature);}catch{}
 const validOthers=others.filter(o=>sigBMap.has(o.id));
 if(!validOthers.length){notice('No other editable tasks are available on this day.');return;}
 const options=validOthers.map(o=>[o.id,`${o.title} (${dailyTimeLabel(o.durationMs)})`]);
 dialog('Split time',`<p>Total to split: <strong>${esc(dailyTimeLabel(totalMs))}</strong></p><p class="small">Enter how long <strong>${esc(r.title)}</strong> took. The rest goes to the other task. Original timer records are kept.</p>${select('Second task','splitTarget',options,validOthers[0].id)}${field('Time for '+r.title+' (minutes)','splitMinutes',String(defaultFirstMin),'number',`required min="0.01" max="${Math.max(0.01,(totalMs/60000)-0.01).toFixed(2)}" step="0.01"`)}<p class="small" data-split-preview></p>`,fd=>{
  if(pendingExternal||dataDay!==openedDay||dataClockSession!==openedSession)throw Error('The selected day or session changed. Reopen Split time.');
  const targetId=String(fd.get('splitTarget')||'');
  if(!sigBMap.has(targetId))throw Error('Choose a valid second task.');
  const firstMin=TIME.durationMinutes('',fd.get('splitMinutes'),1440);
  if(firstMin===null)throw Error('Enter minutes for the first task.');
  const firstMs=Math.round(firstMin*60000);
  let res=null;
  if(change(b=>{res=TD.splitDailyTime(b,r.id,targetId,firstMs,totalMs,sigA,sigBMap.get(targetId),core);})){
   closeDialog(true);notice(`Split saved: ${TIME.format(res.firstMs)} + ${TIME.format(res.secondMs)}.`);
  }
 },{saveLabel:'Split time'});
 const updatePreview=()=>{
  const box=editor.querySelector('[data-split-preview]'),inp=editor.querySelector('[name="splitMinutes"]'),sel=editor.querySelector('[name="splitTarget"]');
  if(!box||!inp||!sel)return;
  const val=Number(inp.value),firstMs=Number.isFinite(val)?Math.round(val*60000):NaN,remMs=totalMs-firstMs;
  const otherName=validOthers.find(o=>o.id===sel.value)?.title||'Second task';
  box.textContent=firstMs>0&&remMs>0?`${r.title}: ${TIME.format(firstMs)} · ${otherName}: ${TIME.format(remMs)}`:'Enter a time between 0 and '+TIME.format(totalMs)+'.';
 };
 editor.querySelector('[name="splitMinutes"]')?.addEventListener('input',updatePreview);
 editor.querySelector('[name="splitTarget"]')?.addEventListener('change',updatePreview);
 updatePreview();
}
function editDailyTime(id){
 const TD=window.TidyTaskData,core=window.TidyDailyLogCore,r=dailyTimeRecord(id),raw=r.durationMs===null?'':String(Math.round(r.durationMs/600)/100);
 if(r.groupAnchor)throw Error('Clear combined time before editing an individual time.');
 if(r.kind==='Time saved separately or no time recorded')throw Error('Edit the separately saved timer instead.');
 const {signature}=TD.dailyTimeEditSnapshot(board,id,core),openedDay=dataDay,openedSession=dataClockSession,shown=JSON.stringify([r.durationMs,r.kind,r.sessionId||'']);
 dialog('Edit task time',`<p><strong>${esc(r.title)}</strong></p><p class="small">Changes the chart time only, not the original timer, completion or learned estimate. Clear both fields to use recorded or estimated time again.</p>`+field('Task time','minutes',raw,'number','min="0" max="1440" step="0.01"'),fd=>{
  const value=TIME.durationMinutes(fd.get('minutesHours'),fd.get('minutes'),1440),ms=value===null?null:Math.round(value*60000);
  if(pendingExternal||dataDay!==openedDay||dataClockSession!==openedSession)throw Error('The selected daily time changed. Reopen the editor.');
  const latest=dailyTimeRecord(id);if(JSON.stringify([latest.durationMs,latest.kind,latest.sessionId||''])!==shown)throw Error('The displayed time changed. Reopen the editor.');
  if(change(b=>TD.editDailyTime(b,id,ms,signature,core))){closeDialog(true);notice('Daily time updated. Original records kept.');}
 },{saveLabel:'Save time'});
}

function taskDataArchiveSection(view){
 const {months,totals,partialTotals,undatedTotals,legacy}=view;
 if(!months.length&&!partialTotals.count&&!undatedTotals.count&&!legacy)return '';
 const rows=months.map(m=>`<details class="data-older-oneoffs"><summary>${esc(taskDataDayLabel(m.period+'-01',true))} · ${m.count} archived completions · ${m.points} points</summary>${m.rows.map(r=>`<p class="small">${esc(r.title||'Unknown task')} · ${esc(room(r.room)?.name||r.room||'General')} · ${esc(String(r.person||'Unattributed'))} · ${Number(r.count)||0} completions · ${Number(r.points)||0} points</p>`).join('')}</details>`).join('');
 return card('<h3>Archived monthly history</h3>'+(months.length?'<div class="data-metrics">'+card('<strong>'+totals.count+'</strong><span>Archived completions in range</span>')+card('<strong>'+totals.points+'</strong><span>Archived points in range</span>')+'</div>'+rows:'')+(partialTotals.count?'<p class="small">'+partialTotals.count+' archived completions overlap a partial month; not counted in the selected range. Choose the whole month to see them.</p>':'')+(undatedTotals.count?'<p class="small">'+undatedTotals.count+' undated archived completions · '+undatedTotals.points+' points; not assigned to the selected range.</p>':'')+(legacy?'<p class="small">'+legacy+' legacy summary points have no reliable date or member breakdown and are excluded from date totals.</p>':''));
}
function dataPage(){
 const TD=window.TidyTaskData;if(dataTaskId)return taskDataTaskDetail();
 const nav=tabs([['day','Daily'],['overview','Overview'],['history','History'],['task-times','Task Times'],['daybook','Daily Log']],dataView,'data-view','nested');
 if(dataView==='day'&&TD)return dailyTimeView(nav,TD);
 if(dataView==='daybook')return `<section class="task-data-page daily-log-page">${nav}<div id="tidyish-daily-log">Loading Daily Log…</div></section>`;
 if(!TD)return card('Task Data summaries are unavailable. Saved completions have not been changed.');
 const range=taskDataEnsureRange(TD),historyBoard=dailyLogHistoryBoard(),allWins=TD.selectCompletionRows(historyBoard,{includeUndated:true}),knownRooms=new Map([['general','General / No room'],['laundry','Laundry']]);
 for(const win of allWins){const id=win.room||'general';if(!knownRooms.has(id))knownRooms.set(id,room(id)?.name||id);}
 for(const row of board.rooms)if(!knownRooms.has(row.id))knownRooms.set(row.id,row.name);
 const archiveRows=(historyBoard.features.taskDataArchives||[]).filter(row=>row.kind==='completion');for(const row of archiveRows){const id=row.room||'general';if(!knownRooms.has(id))knownRooms.set(id,room(id)?.name||id);}
 const members=[...new Set([...allWins,...archiveRows].map(TD.creditedPerson))].sort((a,b)=>a.localeCompare(b)),taskOptions=board.tasks.filter(root=>!root.mergedInto).flatMap(root=>[{id:root.id,title:root.title},...root.children.map(child=>({id:child.id,title:`↳ ${root.title} · ${child.title}`}))]);
 const base={fromDay:range.fromDay,toDayExclusive:range.toDayExclusive,roomId:dataRoom,memberId:dataMember,taskId:dataTaskFilter},chartRows=TD.selectCompletionRows(historyBoard,base),roomsMap=new Map(),membersMap=new Map();
 for(const win of chartRows){const rid=win.room||'general',name=knownRooms.get(rid)||rid,roomEntry=roomsMap.get(rid)||{id:rid,name,count:0},member=TD.creditedPerson(win);roomEntry.count++;roomsMap.set(rid,roomEntry);membersMap.set(member,(membersMap.get(member)||0)+1);}
 const roomEntries=[...roomsMap.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)),memberEntries=[...membersMap].map(([id,count])=>({id,count,name:id})).sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id)),priorRange=taskDataPriorRange(range,TD),priorBase={...base,fromDay:priorRange.fromDay,toDayExclusive:priorRange.toDayExclusive},priorRows=TD.selectCompletionRows(historyBoard,priorBase),priorRoomsMap=new Map(),priorMembersMap=new Map();
 for(const win of priorRows){const rid=win.room||'general',name=knownRooms.get(rid)||room(rid)?.name||rid,entry=priorRoomsMap.get(rid)||{id:rid,name,count:0},member=TD.creditedPerson(win);entry.count++;priorRoomsMap.set(rid,entry);priorMembersMap.set(member,(priorMembersMap.get(member)||0)+1);}
 const priorRoomEntries=[...priorRoomsMap.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)),priorMemberEntries=[...priorMembersMap].map(([id,count])=>({id,count,name:id})).sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id));
 const chartModeControl=`<div role="group" aria-label="Task Data chart modes">${tabs([['activity','Completions'],['rooms','Room mix'],['members','Members']],dataChartMode,'data-chart-mode','nested')}</div>`;
 const rangeControls=tabs([['day','Day'],['week','Week'],['month','Month'],['year','12 months'],['custom','Custom']],dataRange,'data-range','nested');
 const activeFilterCount=[dataMember!=='all',dataRoom!=='all',dataTaskFilter!=='all',dataRange==='custom'].filter(Boolean).length;
 const filterControls=`<details class="data-filter-details" ${dataFiltersOpen?'open':''}><summary>Filters · ${activeFilterCount} active</summary><div class="data-filter-grid"><label class="field">Member<select id="data-filter-member"><option value="all">All recorded members</option>${members.map(name=>`<option value="${esc(name)}" ${name===dataMember?'selected':''}>${esc(name)}</option>`).join('')}</select></label><label class="field">Room<select id="data-filter-room"><option value="all">All rooms</option>${[...knownRooms].map(([id,name])=>`<option value="${esc(id)}" ${id===dataRoom?'selected':''}>${esc(name)}</option>`).join('')}</select></label><label class="field">Task<select id="data-filter-task"><option value="all">All Tasks</option>${taskOptions.map(option=>`<option value="${esc(option.id)}" ${option.id===dataTaskFilter?'selected':''}>${esc(option.title)}</option>`).join('')}</select></label><label class="field">From<input id="data-filter-start" type="date" value="${esc(dataRangeStart)}"></label><label class="field">Through<input id="data-filter-end" type="date" value="${esc(dataRangeEnd)}"></label></div></details>`;
 let chart;if(dataChartMode==='rooms')chart=roomEntries.length?taskDataRoomChart(roomEntries,chartRows.length):'<p>No recorded room data in this range.</p>';
 else if(dataChartMode==='members')chart=memberEntries.length?taskDataMemberChart(memberEntries,Math.max(1,...memberEntries.map(row=>row.count))):'<p>No recorded member data in this range. Missing history is unknown.</p>';
 else chart=taskDataActivityChart(chartRows,range,TD);
 const archiveView=TD.completionArchiveView(historyBoard,base),archiveSection=taskDataArchiveSection(archiveView),priorArchive=TD.completionArchiveView(historyBoard,priorBase),currentCount=chartRows.length+archiveView.totals.count,currentPoints=chartRows.reduce((n,row)=>n+(Number(row.points)||0),0)+archiveView.totals.points,priorCount=priorRows.length+priorArchive.totals.count,priorPoints=priorRows.reduce((n,row)=>n+(Number(row.points)||0),0)+priorArchive.totals.points,periodLabel='previous '+priorRange.days+' day'+(priorRange.days===1?'':'s'),delta=(value,old)=>((value-old)>0?'+':'')+(value-old);
 const summary=`<div class="data-metrics">${card(`<strong>${currentCount}</strong><span>Completions in range</span>`)}${card(`<strong>${currentPoints}</strong><span>Points in range</span>`)}</div><p class="small data-period-comparison">Compared with ${periodLabel}: completions ${delta(currentCount,priorCount)} · points ${delta(currentPoints,priorPoints)}.</p>`;
 const selection=dataChartSelection||{},historyFilter={...base,...selection},historyRows=TD.selectCompletionRows(historyBoard,historyFilter),history=renderDataFamilies(TD.completionFamilies(historyBoard,historyRows.slice(0,dataVisible)),win=>dataCompletionRowRebuild(win,true),win=>win.id)||'<p>No completion records match these filters.</p>',selectionText=Object.keys(selection).length?`<div class="data-selection-note"><strong>Showing chart records</strong>${button('Clear chart selection','data-clear-chart-selection','','ghost')}</div>`:'';
 const undated=allWins.filter(win=>!TD.completionDay(win)).length;
 if(dataView==='task-times'){
  const owner=TIME.ownerOf(board),credits=TD.selectTimeCredits(historyBoard,{...base,owner}),timeTotal=credits.reduce((n,row)=>n+row.durationMs,0),cutoff=TD.plusMonths(TD.todayDay(),-6),entries=board.tasks.filter(root=>!root.mergedInto).flatMap(root=>[root,...root.children.map(child=>({...child,room:root.room,_parentTitle:root.title,_rootId:root.id}))]).map(item=>{const root=board.tasks.find(row=>row.id===item._rootId)||item,completionRows=TD.selectCompletionRows(historyBoard,{...base,taskId:item.id}),oldDetail=TD.perQuest(historyBoard,item.id,owner),attempts=(oldDetail?.attempts||[]).filter(row=>{const day=TD.eventDay(row.at);return (!range.fromDay||day>=range.fromDay)&&(!range.toDayExclusive||day<range.toDayExclusive)&&(dataRoom==='all'||(row.room||root.room||'general')===dataRoom);}),valid=attempts.filter(row=>TIME.valid(row)),averageMs=TIME.weightedAverageMs(valid),detail={count:completionRows.length,points:completionRows.reduce((total,row)=>total+(Number(row.points)||0),0),averageMs},category=TD.taskDataCategory(root,item,L.linkedTemplate(board,root)),older=TD.isOlderOneOff(historyBoard,item,category,cutoff),lastCompletedDay=completionRows.map(TD.completionDay).filter(Boolean).sort().at(-1)||'',timeMs=credits.filter(row=>row.taskId===item.id||(item.mergedTaskIds||[]).includes(row.taskId)).reduce((n,row)=>n+row.durationMs,0);return {item,root,detail,category,older,lastCompletedDay,timeMs};}).filter(entry=>entry.detail&&(dataRoom==='all'||(entry.root.room||'general')===dataRoom||entry.detail.count>0||entry.timeMs>0)&&(dataTaskFilter==='all'||entry.item.id===dataTaskFilter||entry.root.id===dataTaskFilter||entry.item._rootId===dataTaskFilter)&&(!dataTaskSearch||entry.item.title.toLocaleLowerCase().includes(dataTaskSearch.toLocaleLowerCase())||entry.root.title.toLocaleLowerCase().includes(dataTaskSearch.toLocaleLowerCase())));
  const priorTimeCredits=TD.selectTimeCredits(historyBoard,{...base,owner,fromDay:priorRange.fromDay,toDayExclusive:priorRange.toDayExclusive}),priorTimeTotal=priorTimeCredits.reduce((n,row)=>n+row.durationMs,0),comparisonText=timeTotal>0&&priorTimeTotal>0?'Compared with '+periodLabel+': recorded time '+(timeTotal>=priorTimeTotal?'+':'-')+TIME.format(Math.abs(timeTotal-priorTimeTotal))+'.':'Recorded time comparison needs entries in both periods.',timeCompareEntries=entries.map(entry=>({...entry,previousTimeMs:priorTimeCredits.filter(row=>row.taskId===entry.item.id||(entry.item.mergedTaskIds||[]).includes(row.taskId)).reduce((n,row)=>n+row.durationMs,0)})),taskTimeComparisonChart=taskDataTimeChart(timeCompareEntries);
  const orphanAttempts=taskDataOrphanAttempts(historyBoard,owner).filter(row=>{const day=TD.eventDay(row.at),title=String(row.taskTitle||'').toLocaleLowerCase();return (!range.fromDay||day>=range.fromDay)&&(!range.toDayExclusive||day<range.toDayExclusive)&&(dataRoom==='all'||(row.room||'general')===dataRoom)&&(dataTaskFilter==='all'||row.taskId===dataTaskFilter)&&(!dataTaskSearch||title.includes(dataTaskSearch.toLocaleLowerCase()));}).sort((a,b)=>(Date.parse(b.at||'')||0)-(Date.parse(a.at||'')||0));
  const orphanRows=orphanAttempts.slice(0,dataOrphanVisible).map(row=>`<article class="data-completion"><strong>${esc(TIME.format(Number(row.durationMs)||0))} · ${esc(row.kind||'Recorded')} · ${esc(row.taskTitle)}</strong><span>${esc(taskDataDayLabel(TD.eventDay(row.at)||''))} · ${row.measured===false?'Recorded estimate':'Measured timer'}${row.excludedFromLearning?' · Excluded from estimate':''}</span>${row.note?`<p>${esc(row.note)}</p>`:''}</article>`).join('');
  const orphanSection=orphanAttempts.length?card(`<details class="data-older-oneoffs data-orphan-details" ${dataOrphanDetailsOpen?'open':''}><summary>Timer records without a current Task · ${orphanAttempts.length}</summary><p class="small">Showing ${Math.min(dataOrphanVisible,orphanAttempts.length)} of ${orphanAttempts.length} records</p>${orphanRows}${orphanAttempts.length>dataOrphanVisible?button('Show 12 more timer records','data-orphan-more','','ghost wide'):''}</details>`):'';
  const showTask=entry=>`<article class="data-task-time-row"><div><strong>${esc(entry.item.title)}</strong><span>${esc(room(entry.root.room)?.name||'Whole house')} · ${entry.detail.count} completions · ${entry.detail.points} points</span>${entry.item.id!==entry.root.id?`<span>Subtask of ${esc(entry.root.title)}</span>`:''}<span>Last completed in range: ${entry.lastCompletedDay?esc(taskDataDayLabel(entry.lastCompletedDay)):'None recorded'}</span><span>${entry.timeMs?`${TIME.format(entry.timeMs)} recorded time`:'Recorded time unknown'} · ${entry.detail.averageMs===null?'Average unknown':`recent weighted average ${TIME.format(entry.detail.averageMs)}`} · estimate ${Number(entry.item.estimate)>0?TIME.format(Number(entry.item.estimate)*60000):'unknown'}</span></div>${button('Details','data-open-task',entry.root.id,'ghost',entry.item.id!==entry.root.id?`data-child="${esc(entry.item.id)}"`:'')}</article>`;
  const mergedSaved=(F().templates||[]).filter(t=>t.mergedSavedDefinitions?.length).map(t=>({t,h:L.savedHistory(historyBoard,t)})).filter(({t,h})=>(dataRoom==='all'||t.room===dataRoom)&&(dataTaskFilter==='all'||h.ids.has(dataTaskFilter))&&(!dataTaskSearch||t.title.toLocaleLowerCase().includes(dataTaskSearch.toLocaleLowerCase())));
  const mergedSection=mergedSaved.length?card('<h2>Merged saved tasks</h2>'+mergedSaved.map(({t,h})=>`<article class="data-task-time-row"><div><strong>${esc(t.title)}</strong><span>${esc(room(t.room)?.name||'General')} · ${h.points} points · ${h.wins.length} completion records</span></div>${button('History','saved-merge-history',t.id,'ghost')}</article>`).join('')):'';
  const duplicateCount=window.TidyTaskCleanup?.groups(board).filter(g=>!g.reason).length||0,duplicateReview=window.TidyTaskCleanup?button('Review duplicate tasks'+(duplicateCount?' ('+duplicateCount+')':''),'data-review-duplicates','','wide ghost'):'';
  const older=TD.sortTaskDataEntries(entries.filter(entry=>entry.older),dataTaskSort),regular=TD.sortTaskDataEntries(entries.filter(entry=>!entry.older),dataTaskSort);
  const categorySections=[['saved','Saved tasks'],['oneoff','One-off tasks'],['unsaved','Other / unsaved tasks']].map(([key,label])=>{
   const rows=regular.filter(entry=>entry.category===key);
   return rows.length?card('<h2>'+label+' ('+rows.length+')</h2>'+renderDataFamilies(TD.taskTimeFamilies(rows),showTask)):'';
  }).join('')||card('<p>No Tasks match this search and filter.</p>');
  const olderStats=TD.olderOneOffStats(historyBoard,older.map(entry=>entry.item.id),{...base,owner});
  const olderMetrics=`<div class="data-metrics">${card(`<strong>${olderStats.completions}</strong><span>Completions</span>`)}${card(`<strong>${olderStats.timeKnown?TIME.format(olderStats.timeMs):'Unknown'}</strong><span>Your known recorded time</span>`)}${card(`<strong>${olderStats.averageMs===null?'Unknown':TIME.format(olderStats.averageMs)}</strong><span>Your average valid time</span>`)}${card(`<strong>${olderStats.points}</strong><span>Points</span>`)}</div><p class="small">Recorded history is retained. Time totals use your available records, not estimates of missing or archived time. Completion counts follow the selected member filter.</p>`;
  const olderRows=renderDataFamilies(TD.taskTimeFamilies(older),showTask),olderSummary=older.length?card(`<details class="data-older-oneoffs data-oneoff-details" ${dataOneoffDetailsOpen?'open':''}><summary>Older One-off Tasks · ${older.length}</summary>${olderMetrics}${olderRows}</details>`):'';
  return `<section class="task-data-page task-data-rebuild">${nav}<header class="data-page-heading"><h2>Task Times</h2></header>${rangeControls}${filterControls}<label class="field">Search Tasks<input id="data-task-search" type="search" value="${esc(dataTaskSearch)}" placeholder="Search Tasks or subtasks"></label>${summary}<div class="data-metrics">${card(`<strong>${credits.length}</strong><span>Your recorded time entries</span>`)}${card(`<strong>${timeTotal?TIME.format(timeTotal):'Unknown'}</strong><span>Recorded time in range</span>`)}</div><p class="small data-period-comparison">${esc(comparisonText)}</p>${card('<h3>Time by task</h3>'+taskTimeComparisonChart,'data-visual-card')}<h3>Sort task data</h3>${tabs([['recent','Last completed'],['frequency','Most completed']],dataTaskSort,'data-task-sort','nested')}${duplicateReview}${mergedSection}${categorySections}${olderSummary}${orphanSection}</section>`;
 }
 if(dataView==='history'){const backView=dataHistoryReturnContext?.view||'overview',backLabel={day:'Daily',overview:'Overview','task-times':'Task Times',daybook:'Daily Log'}[backView]||'Overview';return `<section class="task-data-page task-data-rebuild">${nav}${button(`‹ ${backLabel}`,'data-history-back','','ghost')}<header class="data-page-heading"><h2>History</h2></header>${rangeControls}${filterControls}${selectionText}${card(`<h3>${historyRows.length} matching completions</h3>${historyRows.length?button('Change multiple dates','data-bulk-date','','wide ghost'):''}${history}${historyRows.length>dataVisible?button('Show 12 more','data-more','','ghost'):''}`)}${taskDataArchiveSection(TD.completionArchiveView(historyBoard,historyFilter))}${undated?`<p class="small">${undated} completion records have no usable date and are not placed on a chart.</p>`:''}</section>`;}
 return `<section class="task-data-page task-data-rebuild">${nav}<header class="data-page-heading"><h2>Overview</h2></header>${rangeControls}${filterControls}${chartModeControl}${card(`<div class="data-chart-heading"><h3>${dataChartMode==='rooms'?'Completion mix by room':dataChartMode==='members'?'Recorded member completions':'Completions over time'}</h3></div>${chart}`,'data-visual-card')}${dataChartMode==='rooms'?card('<h3>Rooms compared</h3>'+taskDataPeriodCompareChart(roomEntries,priorRoomEntries,'data-chart-select-room','Room completion')):dataChartMode==='members'?card('<h3>Members compared</h3>'+taskDataPeriodCompareChart(memberEntries,priorMemberEntries,'data-chart-select-member','Member completion')):''}${summary}${archiveSection}${button('Open matching history','data-open-matching-history','','ghost wide')}</section>`;
}
function giftPeopleWithLegacy(){
 const people=(board.features.giftPeople||[]).map(p=>({...p,tracker:p.tracker!==false})),known=new Set(people.map(p=>p.name.toLocaleLowerCase()));
 for(const name of [...new Set((board.features.gifts||[]).map(g=>String(g.recipient||'').trim()).filter(Boolean))])if(!known.has(name.toLocaleLowerCase()))people.push({id:'legacy:'+encodeURIComponent(name),name,tracker:true,legacy:true});
 return people;
}
function giftForPerson(g,p){return g.recipientId===p.id||g.recipient?.toLocaleLowerCase()===p.name.toLocaleLowerCase();}
function privateGiftButton(){return button('Surprise gifts','private-gifts-open','','wide ghost');}
function giftTrackerPage(){
 const gifts=(board.features.gifts||[]).filter(g=>!christmasLinked(g.id)),people=giftPeopleWithLegacy(),trackers=people.filter(p=>p.tracker!==false),personTabs=[['all','All People'],...trackers.map(p=>[p.id,p.name])];
 if(!personTabs.some(([id])=>id===giftPersonTab))giftPersonTab='all';
 const person=trackers.find(p=>p.id===giftPersonTab),checkoffPeople=people.filter(p=>p.tracker===false);
 const checkoffRow=p=>{const check=occasion=>{const active=!!p.checkoffs?.[occasion];return button(`${active?'✓':'○'} ${occasion==='christmas'?'Christmas':'Birthday'}`,'gift-checkoff-toggle',p.id+'|'+occasion,'gift-checkoff',`aria-pressed="${active}"`)};const editBtns=p.legacy?'':button('Edit','gift-person-edit',p.id,'ghost',`aria-label="Edit ${esc(p.name)}"`)+button('Delete','gift-person-delete',p.id,'ghost',`aria-label="Delete ${esc(p.name)}"`);return `<div class="gift-person-checkoff"><strong>${esc(p.name)}</strong><div class="row">${giftView==='all'?`${check('christmas')}${check('birthday')}`:check(giftView)}${editBtns}</div></div>`};
 const trackerRow=p=>`<div class="gift-person-checkoff"><strong>${esc(p.name)}</strong><div class="row">${button('Tracker ›','gift-person-view',p.id,'ghost')}${p.legacy?'':button('Edit','gift-person-edit',p.id,'ghost',`aria-label="Edit ${esc(p.name)}"`)+button('Delete','gift-person-delete',p.id,'ghost',`aria-label="Delete ${esc(p.name)}"`)}</div></div>`;
 if(!person){const rows=[...trackers.map(trackerRow),...checkoffPeople.map(checkoffRow)].join('')||'<p>No people added yet.</p>';return `<section class="task-data-page gift-tracker">${tabs(personTabs,'all','gift-person-view','nested')}${tabs([['christmas','Christmas'],['birthday','Birthdays'],['all','All occasions']],giftView,'gift-occasion','nested')}<div class="row spread"><h2>All people</h2><div class="row">${button('＋ Add people','gift-checkoff-people-add','','ghost')}${button('＋ Add person with tracker','gift-person-add','','primary')}${trackers.length?button('Import order screenshot','gift-order-import',giftView==='birthday'?'birthday':'christmas','ghost'):''}</div></div>${card(rows)}${privateGiftButton()}${christmasGiftLinks()}</section>`;}
 const eventGifts=gifts.filter(g=>(giftView==='all'||g.occasion===giftView)&&giftForPerson(g,person));
 const waiting=g=>g.status==='bought'&&g.receiptStatus==='ordered',noWrap=g=>g.status==='bought'&&g.noWrapping===true&&!waiting(g),needs=g=>g.status==='bought'&&!waiting(g)&&!noWrap(g);
 const giftTabs=[['needs-wrap','Needs wrapped'],['wrapped','Wrapped'],...(eventGifts.some(waiting)?[['awaiting-receipt','Awaiting receipt']]:[]),...(eventGifts.some(noWrap)?[['no-wrapping','No wrapping needed']]:[])];
 if(!giftTabs.some(([id])=>id===giftStatusTab))giftStatusTab='needs-wrap';
 const shown=eventGifts.filter(g=>giftStatusTab==='wrapped'?g.status==='wrapped':giftStatusTab==='awaiting-receipt'?waiting(g):giftStatusTab==='no-wrapping'?noWrap(g):needs(g));
 const rows=shown.map(g=>{const price=Number(g.price??g.spent??g.budget)||0,wrapped=g.status==='wrapped';return `<article class="data-completion gift-row"><strong>${esc(g.title)}</strong><span>£${price.toFixed(2)}</span><div class="row">${waiting(g)?button('Mark received','gift-receive',g.id,'ghost'):noWrap(g)?'':button(wrapped?'Needs wrapping':'Mark wrapped','gift-wrap-toggle',g.id,'ghost')}${button('Edit','gift-edit',g.id,'ghost')}${button('Delete','gift-delete',g.id,'ghost')}</div></article>`}).join('')||`<p class="small">${giftStatusTab==='wrapped'?'No wrapped gifts yet.':giftStatusTab==='awaiting-receipt'?'No gifts awaiting receipt.':giftStatusTab==='no-wrapping'?'No gifts in this category.':'No gifts need wrapping.'}</p>`;
 const oldIdeas=gifts.filter(g=>g.status==='idea'&&giftForPerson(g,person)),ideaCount=(person.ideas||[]).length+oldIdeas.length;
 return `<section class="task-data-page gift-tracker">${tabs(personTabs,giftPersonTab,'gift-person-view','nested')}${tabs([['christmas','Christmas'],['birthday','Birthdays'],['all','All occasions']],giftView,'gift-occasion','nested')}<div class="row spread"><h2>${esc(person.name)}</h2><div class="row">${person.legacy?'':button('Edit','gift-person-edit',person.id,'ghost')+button('Delete','gift-person-delete',person.id,'ghost')}${button('Ideas','gift-ideas',person.id,'ghost')}${button('＋ Add gift','gift-add',(giftView==='birthday'?'birthday':'christmas')+'|'+person.id,'primary')}${button('Add multiple','gift-bulk-add',(giftView==='birthday'?'birthday':'christmas')+'|'+person.id,'ghost')}${button('Import order screenshot','gift-order-import',giftView==='birthday'?'birthday':'christmas','ghost')}</div></div>${tabs(giftTabs,giftStatusTab,'gift-status-tab','nested')}${card(rows)}${ideaCount?`<div class="gift-ideas-summary"><strong>${ideaCount} ideas</strong>${button('Open ideas','gift-ideas',person.id,'ghost')}</div>`:''} ${privateGiftButton()}${button('Occasional & seasonal calendar','navigate','calendar','ghost wide')}</section>`;
}
function christmasLinked(id){return (board.features.occasionOccurrences||[]).some(o=>(o.giftIds||[]).includes(id)&&SW?.christmasContext?.(board,o.id));}
function christmasGiftLinks(){return (board.features.occasionOccurrences||[]).filter(o=>SW?.christmasContext?.(board,o.id)).map(o=>button('Christmas · '+esc(dateLabel(o.eventDate)),'christmas-gift-open',o.id,'wide ghost')).join('');}
function christmasGiftPage(){
 const ctx=SW?.christmasContext?.(board,christmasGiftId);if(!ctx)return card('Christmas occasion not available. No saved gifts changed.');
 if(ctx.readOnly&&typeof seasonalGiftArchiveHtml==='function')return `<section class="task-data-page gift-tracker christmas-gifts"><h2>Christmas · ${dateLabel(ctx.o.eventDate)}</h2><p class="small">Ended occasion · read only</p>${seasonalGiftArchiveHtml(ctx.o.id)}${privateGiftButton()}${button('Open occasion history','seasonal-open',ctx.o.id,'wide ghost')}</section>`;
 const {o,gifts,available,readOnly}=ctx,wrap=route==='christmas-wrap',people=giftPeopleWithLegacy(),trackers=people.filter(p=>p.tracker!==false),tabsList=[['all','All People'],...trackers.map(p=>[p.id,p.name])];
 if(!tabsList.some(([id])=>id===christmasPerson))christmasPerson='all';
 const person=trackers.find(p=>p.id===christmasPerson),own=person?SW.christmasOwn(gifts,person):gifts;
 const row=g=>`<article class="data-completion gift-row"><strong>${esc(g.title)}</strong><span>£${(Number(g.price??g.spent??g.budget)||0).toFixed(2)}</span><span class="small">${g.status==='idea'?'Idea':g.status==='wrapped'?'Wrapped':!SW.received(g)?'Ordered · awaiting receipt':g.noWrapping?'Received · no wrapping needed':'Received · needs wrapping'}${g.stage?' · '+esc(g.stage):''}</span>${!wrap&&(g.link||g.notes)?`<details class="christmas-gift-details"><summary>Link & notes</summary>${g.link?`<p class="small">${/^https?:\/\/[^\s]+$/i.test(g.link)?`<a href="${esc(g.link)}" target="_blank" rel="noopener noreferrer">Open gift link</a>`:esc(g.link)}</p>`:''}${g.notes?`<p class="small">${esc(g.notes)}</p>`:''}</details>`:''}${readOnly?'':`<div class="row">${g.status==='idea'?button('Buy gift','christmas-idea-buy',g.id,'primary'):g.status==='bought'&&g.receiptStatus==='ordered'?button('Mark received','christmas-receive',g.id,'ghost'):''}${SW.needsWrap(g)||g.status==='wrapped'&&!g.noWrapping?button(g.status==='wrapped'?'Needs wrapping':'Mark wrapped','christmas-wrap-toggle',g.id,'ghost'):''}${wrap?'':button('Edit','christmas-gift-edit',g.id,'ghost')+button('Delete','christmas-gift-delete',g.id,'ghost')}</div>`}</article>`;
 const section=(label,rows,empty)=>`<h3>${label}</h3>${rows.map(row).join('')||'<p class="small">'+empty+'</p>'}`;
 const wrapRows=own.filter(g=>SW.needsWrap(g)||g.status==='wrapped'&&!g.noWrapping);
 const wrapList=rows=>person?rows.map(row).join(''):Array.from(new Set(rows.map(g=>g.recipient))).map(name=>`<h4>${esc(name)}</h4>${rows.filter(g=>g.recipient===name).map(row).join('')}`).join('');
 const checkoff=p=>{const state=SW.christmasPersonSettings(p,o.id);return `<div class="gift-person-checkoff">${button((state.checked?'✓ ':'○ ')+esc(p.name),'christmas-person-check',p.id,'christmas-name-check',`role="checkbox" aria-checked="${state.checked}" ${readOnly||p.legacy?'disabled':''}`)}${!readOnly&&!p.legacy&&p.tracker===false?button('Enable tracker','christmas-person-tracker',p.id,'ghost'):''}${!readOnly&&p.legacy?button('Save person','christmas-person-save-legacy',p.id,'ghost'):''}</div>`;};
 const totals=person?SW.christmasTotals(gifts,person,o.id):null;
 const budget=person?`<div class="christmas-budget"><div><span>Budget</span><strong>${totals.budget===null?'Not set':'£'+totals.budget.toFixed(2)}</strong></div><div><span>Spent</span><strong>£${totals.spent.toFixed(2)}</strong></div><div><span>Remaining</span><strong class="${totals.remaining!==null&&totals.remaining<0?'christmas-over-budget':''}">${totals.remaining===null?'—':'£'+totals.remaining.toFixed(2)}</strong></div>${readOnly||person.legacy?'':button('Edit budget','christmas-budget',person.id,'ghost')}</div>`:'';
 const list=wrap?`<h3>Needs wrapped</h3>${wrapList(wrapRows.filter(SW.needsWrap))||'<p>No received gifts need wrapping.</p>'}<h3>Wrapped</h3>${wrapList(wrapRows.filter(g=>g.status==='wrapped'))||'<p>No wrapped gifts yet.</p>'}`:person?`${budget}${section('Needs wrapped',own.filter(SW.needsWrap),'No received gifts need wrapping.')}${section('Awaiting receipt',own.filter(g=>g.status==='bought'&&g.receiptStatus==='ordered'),'No orders waiting.')}${section('Wrapped',own.filter(g=>g.status==='wrapped'),'No wrapped gifts yet.')}${section('No wrapping needed',own.filter(g=>g.status==='bought'&&SW.received(g)&&g.noWrapping),'None.')}${section('Ideas',own.filter(g=>g.status==='idea'),'No ideas yet.')}${!readOnly&&!person.legacy?button('＋ Add idea','christmas-idea-add','','wide ghost'):''}${person.legacy&&!readOnly?button('Save this person to add gifts','christmas-person-save-legacy',person.id,'wide ghost'):''}`:people.map(checkoff).join('')||'<p>No people added yet.</p>';
 const linkable=readOnly||wrap||!person?[]:SW.christmasOwn(available,person),unassigned=gifts.filter(g=>!trackers.some(p=>SW.christmasOwn([g],p).length));
 const pending=gifts.filter(SW.needsWrap),waiting=gifts.some(g=>g.status==='bought'&&!SW.received(g)&&!g.noWrapping),relevant=gifts.filter(g=>g.status!=='idea'&&!g.noWrapping),suggest=wrap&&relevant.length>0&&!pending.length&&!waiting&&!readOnly?'All listed gifts requiring wrapping are wrapped. If finished, complete Wrap gifts yourself.':!wrap&&gifts.length>0&&gifts.every(g=>g.status!=='idea')&&!readOnly?'All listed gifts are purchased. If finished buying, complete Buy gifts yourself.':'';
 return `<section class="task-data-page gift-tracker christmas-gifts"><h2>Christmas · ${dateLabel(o.eventDate)}</h2><div class="row">${button('Gift Tracker','christmas-gift-open',o.id,wrap?'ghost':'primary')}${button('Wrapping','christmas-wrap-open',o.id,wrap?'primary':'ghost')}</div>${privateGiftButton()}${readOnly?'<p class="small">Ended occasion · read only</p>':''}${ctx.conflicts?'<p class="small" role="status">Some gifts are linked to multiple occasions and are excluded from changes. Their records are preserved.</p>':''}${board.features.browserSync&&!SW.shareReady(board)?'<p class="small">Automatic Seasonal changes are paused until household sharing is ready.</p>':''}${tabs(tabsList,christmasPerson,'christmas-person','nested')}${!readOnly&&!wrap?`<div class="row">${person&&!person.legacy?button('＋ Add gift','christmas-gift-add','','primary')+button('Add multiple','christmas-gift-bulk-add',person.id,'ghost')+button('Import order screenshot','christmas-gift-order-import','','ghost'):button('＋ Add person','christmas-person-add','','primary')}${button('Manage people','navigate','gifts','ghost')}</div>`:''}${card(list)}${!wrap&&!person&&(available.length||unassigned.length)?button('Review unlinked or unassigned gifts','christmas-review-gifts','','wide ghost'):''}${suggest?`<p role="status">${esc(suggest)}</p>`:''}${linkable.length?card(`<h3>Existing unlinked gifts for this date</h3><p class="small">Choose only gifts that belong to this Christmas. No gifts are moved automatically.</p>${linkable.map(g=>`<div class="gift-row"><strong>${esc(g.title)} · ${esc(g.recipient)}</strong>${button('Link to this Christmas','christmas-gift-link',g.id,'ghost')}</div>`).join('')}`):''}</section>`;
}
function christmasApply(action,data){const oid=christmasGiftId;return change(b=>Object.assign(b,SW.christmasGiftChange(b,oid,action,data,M.date())));}
function christmasGiftEditor(g=null,mode='bought'){
 const ctx=SW?.christmasContext?.(board,christmasGiftId);if(!ctx||ctx.readOnly)return notice('Christmas occasion is read only.');
 const people=(board.features.giftPeople||[]).filter(p=>p.tracker!==false),person=people.find(p=>p.id===g?.recipientId)||people.find(p=>p.name.toLocaleLowerCase()===g?.recipient?.toLocaleLowerCase()),selected=person?.id||(christmasPerson==='all'?'':christmasPerson),idea=mode==='idea';
 if(!people.length)return notice('Add a person with a tracker first.');
 const stageOptions=[['','No custom stage'],...Array.from(new Set([...ctx.stages,...(g?.stage?[g.stage]:[])])).map(x=>[x,x])];
 const privateApi=typeof window==='undefined'?null:window.TidySharing?.privateGifts,privateScope=!g?privateApi?.identity():null,privateId=privateScope?crypto.randomUUID():'';
 const body=select('Recipient','recipientId',[['','Choose person'],...people.map(p=>[p.id,p.name])],selected)+(!g?privateApi?.choice()||'':'')+field(idea?'Idea':'Gift name','title',g?.title||'','text','required maxlength="160"')+(idea?'':field('Price (£)','price',g?.price??g?.spent??0,'number','min="0" step="0.01" required'))+`<details ${g?'open':''}><summary>Gift options</summary>${idea?'':select('Purchase status','receiptStatus',[['received','Bought and received'],['ordered','Ordered, awaiting delivery']],g?.status==='wrapped'?'received':g?.receiptStatus||'received')+check('Does not need wrapping','noWrapping',!!g?.noWrapping)}${stageOptions.length>1?select('Custom stage','stage',stageOptions,g?.stage||''):''}${field('Link (optional)','link',g?.link||'','url','maxlength="2000"')}${area('Notes (optional)','notes',g?.notes||'')}</details>`;
 dialog(idea?(g?'Edit idea':'Add idea'):g?'Edit Christmas gift':'Add Christmas gift',body,async fd=>{
 const hiddenFrom=String(fd.get('hideGiftFrom')||'');
 if(hiddenFrom){
  const submittedForm=editor.querySelector('#modal-form');
  if(g||!privateApi||!privateScope||privateApi.identity()!==privateScope)throw Error('Reopen the gift editor in your current household.');
  const recipient=people.find(p=>p.id===fd.get('recipientId'));if(!recipient)throw Error('Choose a gift recipient.');
  const live=SW.christmasContext(board,christmasGiftId);if(!live||live.o.id!==ctx.o.id||live.readOnly)throw Error('Reopen this Christmas occasion.');
  await privateApi.add(privateId,hiddenFrom,{recipient_label:recipient.name,occasion:'christmas',event_date:ctx.o.eventDate,occasion_id:ctx.o.id,title:fd.get('title'),price:idea?'0':fd.get('price'),status:idea?'idea':fd.get('receiptStatus'),no_wrapping:!idea&&fd.has('noWrapping'),stage:fd.get('stage'),link:fd.get('link'),notes:fd.get('notes')},privateScope);
  if(privateApi.identity()===privateScope&&submittedForm===editor.querySelector('#modal-form')&&editor.querySelector('[data-private-gift-dialog]')){closeDialog(true);notice('Saved privately. Open Surprise gifts to view it.');}return;
 }
 if(g&&JSON.stringify(SW.christmasContext(board,christmasGiftId)?.gifts.find(x=>x.id===g.id))!==JSON.stringify(g))throw Error('This gift changed. Close and reopen before saving.');if(christmasApply(idea?'idea':'save',{id:g?.id,recipientId:fd.get('recipientId'),title:fd.get('title'),price:idea?g?.price??g?.spent??g?.budget??0:fd.get('price'),receiptStatus:idea?undefined:fd.get('receiptStatus'),noWrapping:fd.has('noWrapping'),stage:fd.get('stage')??undefined,link:fd.get('link')??undefined,notes:fd.get('notes')??undefined})){christmasPerson=fd.get('recipientId');closeDialog(true);render();}},{saveLabel:idea?'Save idea':g?'Save gift':'Add bought gift'});
}
function christmasReviewGifts(){const ctx=SW.christmasContext(board,christmasGiftId);if(!ctx)return;const people=giftPeopleWithLegacy().filter(p=>p.tracker!==false),unassigned=ctx.gifts.filter(g=>!people.some(p=>SW.christmasOwn([g],p).length));const line=(g,action,label)=>`<div class="gift-row"><strong>${esc(g.title)} · ${esc(g.recipient)}</strong>${ctx.readOnly?'':button(label,action,g.id,'ghost')}</div>`;dialog('Review gifts',`<p class="small">Existing gifts are kept unchanged unless you explicitly link or edit them.</p><h3>Unlinked for this date</h3>${ctx.available.map(g=>line(g,'christmas-gift-link','Link to this Christmas')).join('')||'<p>None.</p>'}<h3>Unassigned in this Christmas</h3>${unassigned.map(g=>line(g,'christmas-gift-edit','Edit recipient')).join('')||'<p>None.</p>'}`);}
function christmasPersonEditor(name='',tracker=false){dialog('Add Christmas person',field('Name','name',name,'text','required maxlength="100"')+check('Give this person a gift tracker','tracker',tracker),fd=>{if(christmasApply('person-add',{name:fd.get('name'),tracker:fd.has('tracker')}))closeDialog(true);},{saveLabel:'Add person'});}
function christmasBudgetEditor(id){const person=board.features.giftPeople.find(p=>p.id===id);if(!person)return;const oid=christmasGiftId,previous=SW.christmasPersonSettings(person,oid);dialog('Budget · '+person.name,field('Budget (£) — blank for no limit','budget',previous.budget??'','number','min="0" step="0.01"'),fd=>{const current=board.features.giftPeople.find(p=>p.id===id);if(!current||SW.christmasPersonSettings(current,oid).budget!==previous.budget)throw Error('This budget changed. Close and reopen before saving.');const raw=fd.get('budget');if(christmasApply('budget',{recipientId:id,budget:raw===''?null:Number(raw)}))closeDialog(true);});}
function christmasStageEditor(oid){const ctx=SW.christmasContext(board,oid);if(!ctx||ctx.readOnly)return;dialog('Christmas template · gift stages',`<p class="small">One custom stage per line. Applies to this Christmas template in every year. Stages are labels only; they do not mark gifts purchased, received or wrapped. Removed labels on existing gifts are retained.</p>${area('Stage names','stages',ctx.stages.join('\n'))}`,fd=>{const current=SW.christmasContext(board,oid);if(!current||JSON.stringify(current.stages)!==JSON.stringify(ctx.stages))throw Error('Gift stages changed. Close and reopen before saving.');const stages=String(fd.get('stages')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(change(b=>Object.assign(b,SW.christmasGiftChange(b,oid,'stages',{stages},M.date()))))closeDialog(true);});}
// One due gift at a time while the app is open. No background delivery or
// notification permission needed. Not yet persists until the next local day.
let christmasReceiptSeen=new Set(),christmasReceiptSeenDay='';
function christmasReceiptReminder(){if(!SW||storageError||editor.open||document.hidden)return;const today=M.date();if(christmasReceiptSeenDay!==today){christmasReceiptSeenDay=today;christmasReceiptSeen.clear();}const due=SW.christmasReceiptDue(board,today).find(r=>!christmasReceiptSeen.has(r.id));if(!due)return;christmasReceiptSeen.add(due.id);dialog('Has this gift arrived?',`<p>${esc(due.title)} · ${esc(due.recipient)}</p><p class="small">Ordered ${dateLabel(due.orderedAt)}.</p>${button('Not yet — ask tomorrow','christmas-receipt-later',due.id,'wide ghost',`data-occurrence="${esc(due.occurrenceId)}"`)}`,()=>{const current=SW.christmasReceiptDue(board,M.date()).find(r=>r.occurrenceId===due.occurrenceId&&r.id===due.id&&r.orderedAt===due.orderedAt);if(!current)throw Error('This order has changed. Close the reminder and review the gift.');if(change(b=>Object.assign(b,SW.christmasGiftChange(b,due.occurrenceId,'receive',{id:due.id},M.date()))))closeDialog(true);},{saveLabel:'Yes, mark received'});}
function openGiftEditor(existing=null,occasion='christmas',personId=''){
 if(existing&&christmasLinked(existing.id))return notice('Open this gift in its Christmas occasion.');
 const selected=giftPeopleWithLegacy().find(p=>p.id===personId),recipient=existing?.recipient||selected?.name||'';
 const g=existing||{occasion,recipient,title:'',price:0};
 const privateApi=typeof window==='undefined'?null:window.TidySharing?.privateGifts,privateScope=!existing?privateApi?.identity():null,privateId=privateScope?crypto.randomUUID():'';
 const body=field('Gift name','title',g.title,'text','required maxlength="160"')+field('Price (£)','price',g.price??g.spent??g.budget??0,'number','min="0" step="0.01" required')+(!existing?privateApi?.choice()||'':'');
 dialog(existing?'Edit gift':'Add gift',body,async fd=>{const title=String(fd.get('title')||'').trim(),price=Number(fd.get('price'));if(!title||!Number.isFinite(price)||price<0)throw Error('Enter a gift name and valid price.');
 const hiddenFrom=String(fd.get('hideGiftFrom')||'');
 if(hiddenFrom){
  const submittedForm=editor.querySelector('#modal-form');
  if(existing||!privateApi||!privateScope||privateApi.identity()!==privateScope)throw Error('Reopen the gift editor in your current household.');
  await privateApi.add(privateId,hiddenFrom,{recipient_label:recipient,occasion,event_date:occasion==='christmas'?M.date().slice(0,4)+'-12-25':null,title,price:fd.get('price'),status:'received',no_wrapping:false},privateScope);
  if(privateApi.identity()===privateScope&&submittedForm===editor.querySelector('#modal-form')&&editor.querySelector('[data-private-gift-dialog]')){closeDialog(true);notice('Saved privately. Open Surprise gifts to view it.');}return;
 }
 const now=new Date().toISOString(),row={...generalGiftRecord(existing,occasion,recipient,title,price,now),status:existing?.status==='wrapped'?'wrapped':'bought'};const priorTab=giftStatusTab;giftStatusTab=row.status==='wrapped'?'wrapped':'needs-wrap';if(row.status==='bought'&&row.receiptStatus==='ordered')giftStatusTab='awaiting-receipt';else if(row.status==='bought'&&row.noWrapping)giftStatusTab='no-wrapping';if(change(b=>storeGeneralGiftRows(b,selected,recipient,[row],existing)))closeDialog(true);else giftStatusTab=priorTab;},{saveLabel:existing?'Save gift':'Add bought gift'});
}
function generalGiftRecord(existing,occasion,recipient,title,price,now){
 return {...existing,id:existing?.id||M.uid(),occasion:existing?.occasion||occasion,recipient,title,price,budget:price,spent:price,eventDate:existing?.eventDate||(occasion==='christmas'?`${new Date().getFullYear()}-12-25`:''),updatedAt:now,createdAt:existing?.createdAt||now};
}
function storeGeneralGiftRows(b,selected,recipient,rows,existing=null){
 let saved=b.features.giftPeople.find(p=>p.id===selected?.id)||b.features.giftPeople.find(p=>p.name.toLocaleLowerCase()===recipient.toLocaleLowerCase());
 if(existing){const i=b.features.gifts.findIndex(x=>x.id===existing.id);if(i<0)throw Error('Gift no longer exists.');b.features.gifts[i]=rows[0];}else b.features.gifts.push(...rows);
 if(!saved){saved={id:M.uid(),name:recipient,tracker:true,ideas:[],checkoffs:{}};b.features.giftPeople.push(saved);}else saved.tracker=true;
 for(const row of rows)row.recipientId=saved.id;
}
function parseGiftOrderText(text){
 const pricePattern=/£\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)/g;
 const noise=/^(?:your order|order\s*(?:#|no\.?|number|date|details|summary|total)|delivery(?:\s+(?:charge|fee|cost|estimate|date))?|shipping(?:\s+(?:charge|fee|cost))?|postage(?:\s+(?:charge|fee|cost))?|subtotal|grand total|total to pay|amount paid|payment method|arrives on|delivered on|order placed|track package|gift card (?:balance|applied|used))\b/i;
 const chargePhrases=['grand total','order total','total to pay','amount paid','payment method'];
 const rows=[],seen=new Set();let pending='';
 const clean=value=>String(value||'').replace(/^\s*(?:(?:[-*•●▪◦‣])\s*|\d{1,3}[.)]\s*)/,'').replace(/(?:^|\s)(?:qty|quantity)\s*[:x]?\s*\d+\s*$/i,'').replace(/\s+[x×]\s*\d+\s*$/i,'').replace(/\s+/g,' ').trim();
 const add=(title,price='')=>{
  title=clean(title).slice(0,160);if(!/[A-Za-z]/.test(title))return;
  const key=title.toLocaleLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+'|'+price;
  if(seen.has(key))return;seen.add(key);rows.push({title,price});
 };
 for(const raw of String(text||'').split(/\r?\n/)){
  const line=raw.replace(/\s+/g,' ').trim();if(!line)continue;const lower=line.toLocaleLowerCase();
  if(/^(?:qty|quantity)\s*[:x]?\s*\d+\s*$/i.test(line))continue;
  if(noise.test(line)||/^(?:tax|vat|discount|voucher|promotion|promo)\s*(?::\s*)?(?:[-−]?\s*£|$)/i.test(line)||/^(?:total|qty|quantity|order status|payment|billing address|delivery address|sold by|dispatch(?:ed)?|estimated delivery)\b/i.test(line)||chargePhrases.some(term=>lower===term)){if(pending)add(pending,'');pending='';continue;}
  const matches=[...line.matchAll(pricePattern)];
  if(matches.length){
   const title=clean(line.replace(pricePattern,' '));
   const price=matches.length===1?Number(matches[0][1].replace(/,/g,'')).toFixed(2):'';
   if(/[A-Za-z]/.test(title)){add(title,price);pending='';}
   else if(pending){add(pending,price);pending='';}
   continue;
  }
  const title=clean(line);if(!/[A-Za-z]/.test(title))continue;
  if(pending)add(pending,'');pending=title;
 }
 if(pending)add(pending,'');
 return rows.slice(0,50);
}
function renderGiftOrderImportRows(state){
 const target=editor.querySelector('[data-gift-order-items]');if(!target)return;
 target.innerHTML=state.rows.map((row,index)=>'<div class="gift-order-import-row">'+
  '<label class="gift-order-include"><input type="checkbox" name="gift-order-include" value="'+index+'" checked><span>Include</span></label>'+
  '<label class="field">Gift name<input type="text" name="gift-order-title-'+index+'" maxlength="160" value="'+esc(row.title)+'"></label>'+
  '<label class="field">Price (£)<input type="number" name="gift-order-price-'+index+'" min="0" step="0.01" inputmode="decimal" placeholder="Enter price" value="'+esc(row.price)+'"></label>'+
   '<label class="field gift-order-receipt">Delivery status<select name="gift-order-receipt-'+index+'"><option value="ordered">Ordered</option><option value="received">Received</option></select></label>'+
  (row.price?'':'<p class="small">Price not detected. Enter it or deselect this item.</p>')+
 '</div>').join('');
}
function openGiftOrderImport(defaultView='christmas',oid=''){
 const ctx=oid?SW?.christmasContext?.(board,oid):null;if(oid&&(!ctx||ctx.readOnly))return notice('Christmas occasion is unavailable or ended.');
 const people=giftPeopleWithLegacy().filter(person=>person.tracker!==false&&(!oid||!person.legacy));
 if(!people.length)return notice('Add a person with a gift tracker first.');
 const preferred=people.find(person=>person.id===(oid?christmasPerson:giftPersonTab)),recipient=preferred||people[0],state={file:null,read:false,url:'',rows:[]};giftOrderImportState=state;
 const body='<div class="photo-task-import gift-order-import">'+
  '<p class="small">Choose an order screenshot. Text is read on this device; the reader and English data download on first use. The photo is not uploaded or stored. Review each item before adding.</p>'+
  '<div class="columns">'+select('Recipient','gift-order-recipient',people.map(person=>[person.id,person.name]),recipient.id)+(oid?'<p class="small">Christmas · '+esc(dateLabel(ctx.o.eventDate))+'</p>':select('Occasion','gift-order-occasion',[['christmas','Christmas'],['birthday','Birthday']],defaultView==='birthday'?'birthday':'christmas'))+'</div>'+
  '<label class="field">Order screenshot<input id="gift-order-file" type="file" accept="image/*"></label>'+
  '<img id="gift-order-preview" class="photo-task-preview" alt="Selected order screenshot" hidden>'+
  '<div class="row">'+button('Read screenshot','gift-order-read','','ghost')+'</div>'+
  '<p id="gift-order-status" class="small" role="status" aria-live="polite">Choose a screenshot, then read its text.</p>'+
  '<div class="gift-order-import-items" data-gift-order-items></div>'+
  '<p class="small">Check individual prices, quantities and delivery status. Matching purchases for the same recipient and occasion are skipped. Only selected gifts are added.</p></div>';
 dialog('Import order screenshot',body,(fd)=>{
  if(pendingExternal)throw Error('Gift data changed. Reopen the import.');
  if(!state.read)throw Error('Read the order screenshot before adding gifts.');
  const selected=giftPeopleWithLegacy().find(person=>person.id===String(fd.get('gift-order-recipient')||'')&&person.tracker!==false);
  if(!selected)throw Error('Choose an available gift recipient.');
  const occasion=oid?'christmas':String(fd.get('gift-order-occasion')||'');if(!['christmas','birthday'].includes(occasion))throw Error('Choose Christmas or Birthday.');
  const indices=[...new Set(fd.getAll('gift-order-include').map(Number))];if(!indices.length)throw Error('Select at least one gift.');
  const chosen=indices.map(index=>{
   if(!Number.isInteger(index)||index<0||index>=state.rows.length)throw Error('The detected gift list changed. Read the screenshot again.');
   const title=String(fd.get('gift-order-title-'+index)||'').trim(),raw=String(fd.get('gift-order-price-'+index)||'').trim(),price=Number(raw);
   if(!title||title.length>160||!raw||!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw)||!Number.isFinite(price)||price<0||!Number.isSafeInteger(Math.round(price*100)))throw Error('Enter a gift name and valid individual price for each selected item.');
   const receiptStatus=String(fd.get('gift-order-receipt-'+index)||'');if(!['ordered','received'].includes(receiptStatus))throw Error('Choose delivery status for each selected gift.');
   return {title,price,receiptStatus};
  });
  const normalizeTitle=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const currentContext=oid?SW.christmasContext(board,oid):null;
  if(oid&&(!currentContext||currentContext.readOnly||currentContext.o.eventDate!==ctx.o.eventDate))throw Error('Christmas occasion changed. Reopen the import.');
  if(!people.some(p=>p.id===selected.id&&p.name===selected.name))throw Error('Recipient changed. Reopen the import.');
  const eventDate=oid?currentContext.o.eventDate:occasion==='christmas'?new Date().getFullYear()+'-12-25':'';
  const recipientName=selected.name.trim().toLocaleLowerCase(),sameRecipient=gift=>gift.occasion===occasion&&(gift.recipientId?gift.recipientId===selected.id:String(gift.recipient||'').trim().toLocaleLowerCase()===recipientName);
  const existing=(oid?[...currentContext.gifts,...currentContext.available]:board.features.gifts||[]).filter(g=>sameRecipient(g)&&(!eventDate||g.eventDate===eventDate)&&g.status!=='idea');
  const signature=(title,price)=>normalizeTitle(title)+'|'+Math.round(price*100),known=new Set(existing.map(g=>signature(g.title,Number(g.price??g.spent??g.budget)||0)));
  const rows=[],now=new Date().toISOString();let skipped=0;
  for(const item of chosen){const key=signature(item.title,item.price);if(known.has(key)){skipped++;continue;}known.add(key);rows.push(item);}
  if(!rows.length){closeDialog(true);notice('No new gifts added; matching purchases already exist. Review existing gifts before importing again.');return;}
  const prior={person:giftPersonTab,view:giftView,status:giftStatusTab};
  if(change(b=>{
   if(oid){let next=b;for(const item of rows)next=SW.christmasGiftChange(next,oid,'save',{recipientId:selected.id,...item,noWrapping:false},M.date());Object.assign(b,next);}
   else storeGeneralGiftRows(b,selected,selected.name,rows.map(item=>({...generalGiftRecord(null,occasion,selected.name,item.title,item.price,now),status:'bought',receiptStatus:item.receiptStatus,...(item.receiptStatus==='ordered'?{orderedAt:M.date()}:{}),noWrapping:false})));
  })){
   if(oid)christmasPerson=selected.id;
   else{const savedPerson=board.features.giftPeople.find(person=>person.id===selected.id||person.name.toLocaleLowerCase()===recipientName);giftPersonTab=savedPerson?.id||'all';giftView=occasion;giftStatusTab=rows.some(r=>r.receiptStatus==='ordered')?'awaiting-receipt':'needs-wrap';}
   closeDialog(true);render();notice(rows.length+' gift'+(rows.length===1?'':'s')+' added'+(skipped?'; '+skipped+' matching purchase'+(skipped===1?' skipped':'s skipped'):'')+'.');
  }else{giftPersonTab=prior.person;giftView=prior.view;giftStatusTab=prior.status;}

 },{saveLabel:'Add selected gifts'});
 const fileInput=editor.querySelector('#gift-order-file'),preview=editor.querySelector('#gift-order-preview'),status=editor.querySelector('#gift-order-status');
 fileInput?.addEventListener('change',event=>{
  const file=event.target.files?.[0]||null;state.file=file;state.read=false;state.rows=[];
  if(state.url)URL.revokeObjectURL(state.url);state.url='';
  if(preview){preview.hidden=!file;preview.removeAttribute('src');if(file){state.url=URL.createObjectURL(file);preview.src=state.url;}}
  const items=editor.querySelector('[data-gift-order-items]');if(items)items.innerHTML='';
  if(status)status.textContent=file?'Screenshot ready. Select “Read screenshot”.':'Choose a screenshot, then read its text.';
 });
 dialogCleanup=()=>{if(state.url)URL.revokeObjectURL(state.url);if(giftOrderImportState===state)giftOrderImportState=null;};
}
async function readGiftOrderScreenshot(){
 const state=giftOrderImportState,input=editor.querySelector('#gift-order-file'),status=editor.querySelector('#gift-order-status'),buttonEl=editor.querySelector('[data-action="gift-order-read"]');
 const say=text=>{if(status)status.textContent=text};if(!state)return;
 const file=input?.files?.[0];if(!file){say('Choose an order screenshot first.');return;}
 if(!/^image\/(?:jpeg|png|webp|heic|heif|gif|bmp|tiff?)$/i.test(file.type||'')){say('Choose a screenshot in JPEG, PNG, WebP or HEIC format.');return;}
 if(file.size>15*1024*1024){say('Choose a screenshot smaller than 15 MB.');return;}
 if(!window.TidyPhotoTaskOCR){say('The on-device text reader is unavailable.');return;}
 state.file=file;state.read=false;if(buttonEl)buttonEl.disabled=true;if(input)input.disabled=true;
 try{
  say('Loading the on-device text reader…');
  const text=await window.TidyPhotoTaskOCR.read(file,message=>say(message));
  if(giftOrderImportState!==state)return;
  state.rows=parseGiftOrderText(text);if(!state.rows.length)throw Error('No gift names were detected. Try a clearer screenshot or add gifts manually.');
  state.read=true;renderGiftOrderImportRows(state);
  const missing=state.rows.filter(row=>!row.price).length;
  say(state.rows.length+' item'+(state.rows.length===1?'':'s')+' detected. '+(missing?missing+' need a price entered. ':'')+'Review names and prices, deselect anything to skip, then add.');
 }catch(error){if(giftOrderImportState===state)say(location.protocol==='file:'?'Photo reading needs the app opened from localhost or its HTTPS address; this file:// copy blocks the OCR worker.':error.message||'Could not read this screenshot. Try another image.');}
 finally{if(buttonEl)buttonEl.disabled=false;if(input)input.disabled=false;}
}
function giftBulkRow(){
 return `<div class="gift-bulk-row" role="group" aria-label="Gift row"><input name="bulk-title" type="text" maxlength="160" aria-label="Gift name" placeholder="Gift name"><input name="bulk-price" type="number" min="0" step="0.01" inputmode="decimal" aria-label="Price in pounds">${button('×','gift-bulk-remove','','ghost','aria-label="Remove gift row"')}</div>`;
}
function giftBulkRows(fd){
 const titles=fd.getAll('bulk-title'),prices=fd.getAll('bulk-price'),rows=[];
 if(titles.length!==prices.length)throw Error('The gift rows changed. Check the form.');
 for(let i=0;i<titles.length;i++){const title=String(titles[i]).trim(),raw=String(prices[i]).trim(),price=Number(raw);if(!title&&!raw)continue;if(!title||title.length>160||!raw||! /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw)||!Number.isFinite(price)||price<0||!Number.isSafeInteger(Math.round(price*100)))throw Error(`Row ${i+1}: enter a gift name and valid price (up to 2 decimal places).`);rows.push({title,price});}
 if(!rows.length)throw Error('Enter at least one gift.');return rows;
}
function giftBulkEditor(occasion,personId,oid=''){
 const person=giftPeopleWithLegacy().find(p=>p.id===personId&&p.tracker!==false);
 if(!person||oid&&(person.legacy||!SW?.christmasContext?.(board,oid)||SW.christmasContext(board,oid).readOnly))return notice('Choose an available gift tracker first.');
 const body=`<p class="small">${esc(oid?'Christmas':occasion==='birthday'?'Birthday':'Christmas')} · Bought and received. Use Add gift for individual options.</p><div class="gift-bulk-grid"><div class="gift-bulk-heading" aria-hidden="true"><span>Gift name</span><span>Price (£)</span><span></span></div><div data-gift-bulk-rows>${giftBulkRow().repeat(3)}</div>${button('＋ Add row','gift-bulk-row-add','','ghost wide')}</div>`;
 dialog('Add gifts · '+person.name,body,fd=>{
  const rows=giftBulkRows(fd),current=giftPeopleWithLegacy().find(p=>p.id===personId&&p.tracker!==false);
  if(!current||current.name!==person.name)throw Error('This recipient changed. Close and reopen before saving.');
  const priorTab=giftStatusTab;if(!oid)giftStatusTab='needs-wrap';
  if(change(b=>{if(oid){let next=b;const today=M.date();for(const row of rows)next=SW.christmasGiftChange(next,oid,'save',{recipientId:personId,...row,receiptStatus:'received',noWrapping:false},today);Object.assign(b,next);}else{const now=new Date().toISOString();storeGeneralGiftRows(b,person,person.name,rows.map(row=>({...generalGiftRecord(null,occasion,person.name,row.title,row.price,now),status:'bought'})));}})){closeDialog(true);notice(`${rows.length} gift${rows.length===1?'':'s'} added.`);}else giftStatusTab=priorTab;
 },{saveLabel:'Save gifts'});
}
function giftBulkAddRow(){const list=editor.querySelector('[data-gift-bulk-rows]');if(!list)return;list.insertAdjacentHTML('beforeend',giftBulkRow());list.lastElementChild.querySelector('input')?.focus();dialogDirty=true;}
function giftBulkRemoveRow(el){const row=el.closest('.gift-bulk-row'),list=editor.querySelector('[data-gift-bulk-rows]');if(!row||row.parentElement!==list)return;if(list.children.length===1){for(const input of row.querySelectorAll('input'))input.value='';row.querySelector('input')?.focus();}else{const next=row.nextElementSibling||row.previousElementSibling;row.remove();next?.querySelector('input')?.focus();}dialogDirty=true;}
function giftCheckoffPeopleDialog(){
 dialog('Add people',area('One person per line','names',''),fd=>{const names=[...new Set(String(fd.get('names')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];if(!names.length)throw Error('Enter at least one name.');if(names.some(n=>n.length>100))throw Error('Each name must be 100 characters or fewer.');let added=0;if(change(b=>{const seen=new Set([...b.features.giftPeople.map(p=>p.name),...b.features.gifts.map(g=>g.recipient)].filter(Boolean).map(name=>name.toLocaleLowerCase()));for(const name of names){const key=name.toLocaleLowerCase();if(seen.has(key))continue;seen.add(key);b.features.giftPeople.push({id:M.uid(),name,tracker:false,checkoffs:{}});added++;}})){closeDialog(true);notice(added?`${added} person${added===1?'':'s'} added.`:'Those names are already listed.');}},{saveLabel:'Add people'});
}
function giftIdeasDialog(personId){
 const person=giftPeopleWithLegacy().find(p=>p.id===personId);if(!person)return;
 const oldIdeas=(board.features.gifts||[]).filter(g=>!christmasLinked(g.id)&&g.status==='idea'&&giftForPerson(g,person)).map(g=>`<div class="gift-row"><strong>${esc(g.title)}</strong>${button('Add to bought gifts','gift-idea-buy',g.id,'ghost')}</div>`).join('');
 dialog(`Ideas · ${person.name}`,`${area('One idea per line','ideas',(person.ideas||[]).join('\n'))}${oldIdeas?`<h3>Earlier saved ideas</h3>${oldIdeas}`:''}`,fd=>{const ideas=[...new Set(String(fd.get('ideas')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];if(ideas.length>100)throw Error('Keep up to 100 ideas per person.');if(ideas.some(x=>x.length>160))throw Error('Each idea must be 160 characters or fewer.');if(change(b=>{let saved=b.features.giftPeople.find(p=>p.id===person.id)||b.features.giftPeople.find(p=>p.name.toLocaleLowerCase()===person.name.toLocaleLowerCase());if(!saved){saved={id:M.uid(),name:person.name,tracker:true};b.features.giftPeople.push(saved);}saved.tracker=true;saved.ideas=ideas;}))closeDialog(true);},{saveLabel:'Save ideas'});
}
function giftPersonEditor(existing=null){
 dialog(existing?'Rename tracker person':'Add person with tracker',field('Name','name',existing?.name||'','text','required maxlength="100"'),fd=>{const name=String(fd.get('name')||'').trim();if(!name)throw Error('Enter a name.');if(giftPeopleWithLegacy().some(p=>p.id!==existing?.id&&p.name.toLocaleLowerCase()===name.toLocaleLowerCase()))throw Error('That person is already listed.');const id=existing?.id||M.uid(),priorTab=giftPersonTab;giftPersonTab=id;if(change(b=>{const row=b.features.giftPeople.find(p=>p.id===existing?.id);if(existing&&row){row.name=name;row.tracker=true;}else if(!existing)b.features.giftPeople.push({id,name,tracker:true,ideas:[],checkoffs:{}});for(const gift of b.features.gifts)if(gift.recipientId===existing?.id)gift.recipient=name;}))closeDialog(true);else giftPersonTab=priorTab;},{saveLabel:existing?'Save name':'Add tracker'});
}
const organiserLabels={shopping:'Shopping',errands:'Errands',appointments:'Appointments'};
let organiserTab='shopping',organiserDrag=null;
function organiserMeta(r){
 return r.kind==='shopping'?[r.quantity?'Qty '+r.quantity:'',r.aisle?'Aisle '+r.aisle:'']:r.kind==='appointments'?[dateLabel(r.date),r.start+'–'+r.end,r.location,r.person]:[r.date?dateLabel(r.date):'',r.location,r.person];
}
function organiserRow(r,calendar=false){
 const meta=organiserMeta(r).filter(Boolean).map(esc).join(' · '),drag=!calendar&&r.kind!=='appointments';
 return '<article class="card organiser-row'+(r.checked?' organiser-checked':'')+'" data-organiser-id="'+esc(r.id)+'" data-organiser-kind="'+esc(r.kind)+'" data-organiser-checked="'+r.checked+'"><div class="organiser-main">'+
 (drag?'<button type="button" class="organiser-grip ghost" data-organiser-drag="'+esc(r.id)+'" aria-label="Drag to reorder '+esc(r.title)+'; Alt plus arrow keys also work">⠿</button>':'')+
 button(r.checked?'✓':'○','organiser-toggle',r.id,'organiser-tick'+(r.checked?' complete':' ghost'),'aria-label="'+(r.checked?'Uncheck ':'Check off ')+esc(r.title)+'" aria-pressed="'+r.checked+'"')+
 '<div class="organiser-copy"><strong>'+esc(r.title)+'</strong>'+(meta?'<small>'+meta+'</small>':'')+(r.remind?'<small>Opening reminder</small>':'')+(r.notes?'<p class="small organiser-note">'+esc(r.notes)+'</p>':'')+'</div>'+
 button('Edit','organiser-edit',r.id,'ghost','aria-label="Edit '+esc(r.title)+'"')+'</div></article>';
}
function organiserPage(){
 const kind=organiserTab,rows=M.organiserRows(board,kind),active=rows.filter(r=>!r.checked),done=rows.filter(r=>r.checked);
 return '<section class="organiser-page">'+tabs(Object.entries(organiserLabels),kind,'organiser-tab','organiser-tabs')+
 '<div class="row spread"><h2>'+esc(organiserLabels[kind])+'</h2>'+button('＋ Add','organiser-add',kind,'primary')+'</div>'+
 (kind==='appointments'?rows.map(r=>organiserRow(r)).join(''):active.map(r=>organiserRow(r)).join(''))+
 (!rows.length?'<p class="empty">Nothing added yet.</p>':kind!=='appointments'&&!active.length?'<p class="small">Everything checked off.</p>':'')+
 (kind!=='appointments'&&done.length?'<details class="organiser-done"><summary>Checked off ('+done.length+')</summary>'+done.map(r=>organiserRow(r)).join('')+'</details>':'')+'</section>';
}
function organiserEditor(kind,id='',day=''){
 if(!Object.hasOwn(organiserLabels,kind))return;
 const row=id?F().organiser.find(r=>r.id===id&&!r.deleted&&r.kind===kind):null;
 if(id&&!row)return notice('Item is no longer available.');
 const old=JSON.stringify(row),binding=JSON.stringify(F().browserSync?.house||'');
 const r=row||{title:'',quantity:'',aisle:'',date:day,start:'',end:'',location:'',person:'',notes:'',remind:false};
 const body=field('Name','title',r.title,'text','required maxlength="300"')+
 (kind==='shopping'?field('Quantity (optional)','quantity',r.quantity,'text','maxlength="80"')+field('Aisle (optional)','aisle',r.aisle,'text','maxlength="100"'):
 field(kind==='errands'?'Due date (optional)':'Date','date',r.date,'date',kind==='appointments'?'required':'')+
 (kind==='appointments'?'<div class="columns">'+field('Start time','start',r.start,'time','required')+field('End time','end',r.end,'time','required')+'</div>':'')+
 field('Location (optional)','location',r.location,'text','maxlength="300"')+field(kind==='errands'?'Assigned person (optional)':'Person attending (optional)','person',r.person,'text','maxlength="300"'))+
 area('Notes (optional)','notes',r.notes)+check('Remind when I open the app','remind',r.remind)+
 '<p class="small">Shared with household members. Date-based reminders start on the selected date.</p>'+
 (row?button('Remove item','organiser-remove',row.id,'wide ghost'):'');
 dialog((row?'Edit ':'Add ')+(kind==='shopping'?'shopping item':kind==='errands'?'errand':'appointment'),body,fd=>{
  const values=Object.fromEntries(['title','quantity','aisle','date','start','end','location','person','notes'].map(k=>[k,String(fd.get(k)||'')]));values.remind=fd.has('remind');
  if(pendingExternal||JSON.stringify(F().browserSync?.house||'')!==binding||id&&JSON.stringify(F().organiser.find(x=>x.id===id&&!x.deleted))!==old)throw Error('Item or household changed. Reopen before saving.');
  if(kind==='appointments'&&(!values.date||!values.start||!values.end||values.end<values.start))throw Error('Choose a date and an end time at or after the start time.');
  if(change(b=>M.organiserSave(b,kind,values,id),{redraw:false})){closeDialog(true);render();}
 },{saveLabel:row?'Save':'Add',dirty:false});
}
function organiserRemoveItem(id){
 const row=F().organiser.find(r=>r.id===id&&!r.deleted);if(!row)return;
 const signature=JSON.stringify(row),binding=F().browserSync?.house||'';
 confirmDialog('Remove '+row.title+'?','Remove this item from the shared list for everyone. This does not change task history.',()=>change(b=>{
  if(pendingExternal||(b.features.browserSync?.house||'')!==binding||JSON.stringify(b.features.organiser.find(r=>r.id===id))!==signature)throw Error('Item changed. Reopen before removing.');
  M.organiserRemove(b,id);
 }),'Remove');
}
function organiserToggle(id){
 const row=F().organiser.find(r=>r.id===id&&!r.deleted);if(!row)return;
 if(change(b=>M.organiserMark(b,id,!row.checked),{redraw:false})){if(editor.open)closeDialog(true);render();}
}
function openOrganiserItem(id){
 const row=F().organiser.find(r=>r.id===id&&!r.deleted);if(!row)return;
 if(editor.open)closeDialog(true);organiserTab=row.kind;
 if(route!=='organiser')navigate('organiser');else render();
}
function organiserAppointments(day){
 const rows=M.organiserRows(board,'appointments').filter(r=>r.date===day);
 return '<section class="calendar-appointments"><h3>Appointments ('+rows.length+')</h3>'+rows.map(r=>organiserRow(r,true)).join('')+button('＋ Add appointment','organiser-calendar-add',day,'ghost wide')+'</section>';
}
function clearOrganiserDrag(){
 if(!organiserDrag)return;const g=organiserDrag;organiserDrag=null;
 if(g.frame)cancelAnimationFrame(g.frame);g.target?.classList.remove('organiser-drop-before','organiser-drop-after');g.grip?.closest('.organiser-row')?.classList.remove('organiser-dragging');
}
function updateOrganiserDrag(g){
 if(organiserDrag!==g||route!=='organiser'||organiserTab!==g.kind||editor.open){clearOrganiserDrag();return;}
 const cards=[...document.querySelectorAll('[data-organiser-id]')].filter(el=>el.dataset.organiserKind===g.kind&&el.dataset.organiserChecked===String(g.checked)&&el.dataset.organiserId!==g.id&&el.getBoundingClientRect().height>0);
 const actual=document.elementFromPoint(g.x,g.y)?.closest('[data-organiser-id]');
 let target=null;if(!actual||cards.includes(actual)){
  target=cards.find(el=>{const r=el.getBoundingClientRect();return g.x>=r.left-8&&g.x<=r.right+8&&g.y>=r.top-12&&g.y<=r.bottom+12;})||null;
 }
 g.target?.classList.remove('organiser-drop-before','organiser-drop-after');g.target=target;
 if(target){const r=target.getBoundingClientRect();g.after=g.y>=r.top+r.height/2;target.classList.add(g.after?'organiser-drop-after':'organiser-drop-before');}
}
document.addEventListener('pointerdown',e=>{
 const grip=e.target.closest?.('[data-organiser-drag]');if(!grip||route!=='organiser'||editor.open||e.button!==0)return;
 const r=F().organiser.find(x=>x.id===grip.dataset.organiserDrag&&!x.deleted);if(!r||r.kind==='appointments')return;
 clearOrganiserDrag();e.preventDefault();try{grip.setPointerCapture?.(e.pointerId);}catch{}
 const g={id:r.id,kind:r.kind,checked:r.checked,grip,pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false,target:null,signature:JSON.stringify(F().organiser),house:F().browserSync?.house||''};organiserDrag=g;
 grip.closest('.organiser-row').classList.add('organiser-dragging');
});
document.addEventListener('pointermove',e=>{
 const g=organiserDrag;if(!g||e.pointerId!==g.pointer)return;e.preventDefault();g.moved=true;g.x=e.clientX;g.y=e.clientY;
 updateOrganiserDrag(g);
 if(!g.frame){const tick=()=>{if(organiserDrag!==g)return;
  const dy=g.y<100?-5:g.y>window.innerHeight-95?5:0;if(dy){window.scrollBy(0,dy);updateOrganiserDrag(g);}
  g.frame=requestAnimationFrame(tick);
 };g.frame=requestAnimationFrame(tick);}
},{passive:false});
document.addEventListener('pointerup',e=>{
 const g=organiserDrag;if(!g||e.pointerId!==g.pointer)return;e.preventDefault();
 const target=g.target?.dataset.organiserId;clearOrganiserDrag();
 if(!g.moved||!target)return;
 change(b=>{if(route!=='organiser'||organiserTab!==g.kind||pendingExternal||(b.features.browserSync?.house||'')!==g.house||JSON.stringify(b.features.organiser)!==g.signature)throw Error('List changed. Drag again.');M.organiserMove(b,g.id,target,g.after);});
});
document.addEventListener('pointercancel',e=>{if(organiserDrag?.pointer===e.pointerId)clearOrganiserDrag();});
document.addEventListener('keydown',e=>{
 const grip=e.target.closest?.('[data-organiser-drag]');if(!grip||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key)||route!=='organiser'||editor.open)return;
 const row=F().organiser.find(r=>r.id===grip.dataset.organiserDrag&&!r.deleted);if(!row)return;
 const list=M.organiserRows(board,row.kind).filter(r=>r.checked===row.checked),index=list.findIndex(r=>r.id===row.id),after=e.key==='ArrowDown',target=list[index+(after?1:-1)];if(!target)return;e.preventDefault();
 if(change(b=>M.organiserMove(b,row.id,target.id,after)))document.querySelectorAll('[data-organiser-drag]').forEach(el=>{if(el.dataset.organiserDrag===row.id)el.focus();});
});
function morePage(){return [['all-active','All Active Tasks'],['organiser','Household organiser'],['side','Side Tasks'],['locations','Where Does This Live?'],['gifts','Gift tracker'],['seasonal','Seasonal'],['library','Task Library'],['occasional','Occasional Essentials'],['laundry','Laundry'],['laundry-settings','Laundry setup & editing'],['care','Pet & plant care'],['backup','Backup & custom tasks'],['settings','Settings & household'],['help','Help']].map(([id,label])=>card(button(esc(label)+' ›',id==='care'?'open-grind':id==='occasional'?'library-occasional':'navigate',id,'wide ghost'))).join('');}
function focusHubPage(){return `<section class="focus-hub" aria-label="Choose Focus area"><div class="focus-hub-grid">${button('Doing Now','focus-hub-doing','','wide focus-hub-doing')}${rooms().map(r=>button(esc(r.name),'focus-hub-room',r.id,'wide')).join('')}</div></section>`;}
function seasonalEditEditor(id){
 const o=board.features.occasionOccurrences.find(x=>x.id===id);
 if(!o)return notice('That occasion is no longer available.');
 const t=board.features.occasionTemplates.find(x=>x.id===o.templateId);
 if(!t)return notice('That occasion template is no longer available.');
 const shared=board.features.occasionOccurrences.some(x=>x.id!==id&&x.templateId===t.id);
 const snapshot=JSON.stringify([o,t,shared]),links=o.taskLinks||[],defs=t.taskDefinitions||[];
 const selected=new Set(links.map(l=>l.taskId)),linkedDefs=new Set(links.map(l=>l.definitionId));
 const groups=(OCC?.seasonalGroups(board)||[]).map(g=>({label:g.label,tasks:g.tasks.filter(task=>!task.archived)})).filter(g=>g.tasks.length);
 const available=new Set(groups.flatMap(g=>g.tasks.map(task=>task.id)));
 const unavailable=links.filter(l=>!available.has(l.taskId)).map(l=>({id:l.taskId,title:(defs.find(d=>d.id===l.definitionId)?.title||'Saved task')+' (unavailable)'}));
 if(unavailable.length)groups.push({label:'Existing unavailable links',tasks:unavailable});
 const taskChoices=groups.map(g=>`<fieldset class="seasonal-task-choice"><legend>${esc(g.label)}</legend>${g.tasks.map(task=>`<label><input type="checkbox" name="taskIds" value="${esc(task.id)}"${selected.has(task.id)?' checked':''}><span>${esc(task.title)}</span></label>`).join('')}</fieldset>`).join('');
 const dates=field('Event date','eventDate',o.eventDate,'date','required')+field('Start preparing','preparationStartDate',o.preparationStartDate,'date','required')+field('End date','endDate',o.endDate,'date','required');
 const templateFields=field('Occasion name','name',t.name,'text','required maxlength="100"')+select('Repeats','recurrence',[['annual','Every year'],['one-off','One-off']],t.recurrence);
 const taskFields=`<h3>Choose existing Seasonal tasks</h3><p class="small">Unticking removes the link from this occasion only. It does not delete the original task or its history. Keep unavailable links ticked to preserve them.</p>${taskChoices||'<p class="small">No existing Seasonal tasks available.</p>'}<h3>Optional tasks</h3><p class="small">Ideas only, one name per line. They will not create or activate tasks.</p>${area('Optional task names','optionalTitles',defs.filter(d=>!linkedDefs.has(d.id)).map(d=>d.title).join('\n'))}`;
 dialog('Edit occasion',`<div class="seasonal-create-form">${shared?'<p class="small">This template has other occurrences. Only these dates can be edited for now.</p>':templateFields}${dates}${shared?'':taskFields}<p class="small">Saved on this device. Existing task dates, completion and points stay unchanged.</p></div>`,fd=>{
  const current=board.features.occasionOccurrences.find(x=>x.id===id),template=board.features.occasionTemplates.find(x=>x.id===current?.templateId);
  const nowShared=board.features.occasionOccurrences.some(x=>x.id!==id&&x.templateId===template?.id);
  if(JSON.stringify([current,template,nowShared])!==snapshot)throw Error('This occasion changed. Close and reopen the form before saving.');
  const draft={eventDate:fd.get('eventDate'),preparationStartDate:fd.get('preparationStartDate'),endDate:fd.get('endDate')};
  if(!shared){
   const allowed=new Set([...(OCC?.seasonalGroups(board)||[]).flatMap(g=>g.tasks.filter(task=>!task.archived).map(task=>task.id)),...selected]);
   const taskIds=fd.getAll('taskIds');if(taskIds.some(id=>!allowed.has(id)))throw Error('A selected Seasonal task is no longer available.');
   Object.assign(draft,{name:fd.get('name'),recurrence:fd.get('recurrence'),taskIds,optionalTitles:String(fd.get('optionalTitles')||'').split(/\r?\n/).map(v=>v.trim()).filter(Boolean)});
  }
  const next=M.editOccasion(board,id,draft);
  persist(next);closeDialog(true);render();notice('Occasion updated. No tasks were started.');
 },{saveLabel:'Save changes'});
}
function seasonalOccasionEditor(){
 const groups=OCC?.seasonalGroups(board)||[];
 const options=groups.map(g=>({label:g.label,tasks:g.tasks.filter(t=>!t.archived)})).filter(g=>g.tasks.length);
 const taskChoices=options.map(g=>`<fieldset class="seasonal-task-choice"><legend>${esc(g.label)}</legend>${g.tasks.map(t=>`<label><input type="checkbox" name="taskIds" value="${esc(t.id)}"><span>${esc(t.title)}</span></label>`).join('')}</fieldset>`).join('');
 dialog('Create occasion',`<div class="seasonal-create-form">${field('Occasion name','name','','text','required maxlength="100"')}${select('Repeats','recurrence',[['','Choose…'],['annual','Every year'],['one-off','One-off']],'')}${field('Event date','eventDate','','date','required')}${field('Start preparing','preparationStartDate','','date','required')}${field('End date','endDate','','date','required')}<h3>Choose existing Seasonal tasks</h3><p class="small">Tick tasks to link. They stay where they are; no task starts or changes dates.</p>${taskChoices||'<p class="small">No existing Seasonal tasks available.</p>'}<h3>Optional tasks</h3><p class="small">Ideas only, one name per line. They will not create or activate tasks.</p>${area('Optional task names','optionalTitles')}<p class="small">Saved on this device. An annual choice records this occurrence only for now.</p></div>`,fd=>{
  const allowed=new Set((OCC?.seasonalGroups(board)||[]).flatMap(g=>g.tasks.filter(t=>!t.archived).map(t=>t.id)));
  const taskIds=fd.getAll('taskIds');if(taskIds.some(id=>!allowed.has(id)))throw Error('A selected Seasonal task is no longer available.');
  const next=M.createOccasion(board,{name:fd.get('name'),recurrence:fd.get('recurrence'),eventDate:fd.get('eventDate'),preparationStartDate:fd.get('preparationStartDate'),endDate:fd.get('endDate'),taskIds,optionalTitles:String(fd.get('optionalTitles')||'').split(/\r?\n/).map(t=>t.trim()).filter(Boolean)});
  // Local-only operation: standard guarded persistence, no sharing transition or queue.
  persist(next);closeDialog(true);render();notice('Occasion saved. No tasks were started.');
 },{saveLabel:'Create occasion'});
}
let seasonalOpenId='',seasonalWarnings=[];
function seasonalMaintain(){
 if(!SW||storageError||editor.open||!SW.hasPlans(board))return false;
 try{const r=SW.reconcile(board,M.date());seasonalWarnings=r.warnings;if(!r.changed)return false;stampTaskEdits(r.board);persist(r.board);window.TidySharing?.queue();return true;}
 catch(e){seasonalWarnings=[e.message||'Seasonal dates could not be updated. Saved work is unchanged.'];return false;}
}
function seasonalGiftButton(t,cls){const role=SW?.giftRole(board,t.id);return role?button('🎁','seasonal-gift-shortcut',t.id,cls,`aria-label="${role.role==='wrap'?'Open wrapping':'Open Gift Tracker'} for ${esc(t.title)}"`):'';}
function seasonalReminders(){if(laundryQuietHours()||!SW||storageError||editor.open||!('Notification'in window)||Notification.permission!=='granted')return;const rows=SW.dueReminders(board,M.date());if(!rows.length)return;try{const next=SW.markReminders(board,rows,M.date());persist(next);window.TidySharing?.queue();for(const r of rows)try{new Notification('Tidy-ish · '+r.name,{body:r.title,tag:'tidyish-seasonal-'+r.occurrenceId+'-'+r.definitionId,icon:'assets/icons/tidyish-icon.svg'});}catch(e){notice(r.name+': '+r.title);}}catch(e){notice(e.message);}}
function christmasRoomPage(oid){
 const today=M.date(),ctx=SW?.christmasContext(board,oid,today);
 if(!ctx)return '<p class="empty">Christmas is no longer available.</p>';
 const {o,w}=ctx,active=ctx.active&&!ctx.readOnly&&today<=o.eventDate.slice(0,4)+'-12-30',canAdd=active&&w.settings.tasksEnabled&&SW.shareReady(board);
 const rows=w.items.filter(r=>r.selected).map(r=>{
  const t=board.tasks.find(x=>x.id===r.taskId&&!x.archived&&!x.mergedInto),activation=w.activated.find(a=>a.definitionId===r.definitionId&&!a.suspended),historical=w.history.find(h=>h.definitionId===r.definitionId);
  return {r,t,activation,historical};
 }).sort((a,b)=>Number(!!a.t?.done)-Number(!!b.t?.done));
 const list=rows.map(({r,t,activation,historical},i)=>{
  if(active&&activation&&t&&w.settings.tasksEnabled)return taskCard(t,i,true);
  const status=ctx.readOnly?(historical?.done?'Completed':'Unfinished history retained'):t?.done?'Completed':r.role==='wrap'?'When gifts need wrapping':'Starts '+window.TidySeasonal.shiftDays(o.eventDate,r.offset).split('-').reverse().join('/');
  return '<article class="card"><strong>'+esc(ctx.readOnly?r.title:t?.title||r.title)+'</strong><span class="small"> · '+esc(status)+'</span></article>';
 }).join('');
 return '<section class="christmas-room" aria-label="Christmas tasks"><div class="row">'+button('Gift Tracker','christmas-gift-open',oid,'ghost')+button('Wrapping','christmas-wrap-open',oid,'ghost')+'</div><h2>Christmas tasks</h2>'+(canAdd?button('＋ Add task','christmas-task-add',oid,'wide primary'):'')+(!active?'<p class="small">Christmas tasks are not currently active.</p>':!w.settings.tasksEnabled?'<p class="small">Christmas tasks are disabled.</p>':'')+(list||'<p class="empty">No Christmas tasks yet.</p>')+button('Manage occasion &amp; notes','seasonal-open',oid,'wide ghost')+'</section>';
}
function christmasTaskEditor(oid){
 const today=M.date(),ctx=SW?.christmasContext(board,oid,today);
 if(!ctx||ctx.readOnly||!ctx.active||today>ctx.o.eventDate.slice(0,4)+'-12-30'||!ctx.w.settings.tasksEnabled||!SW.shareReady(board))return notice('Christmas tasks are not currently active.');
 const d=SW.editable(board,oid),annual=d.recurrence==='annual'&&d.annualEnabled;
 dialog('Add Christmas task',field('Task name','title','','text','required maxlength="160"')+(annual?check('Save to Christmas (repeat every year)','repeat',false):''),fd=>{
  if(pendingExternal)throw Error('Christmas changed on another device. Reopen the form.');
  if(change(b=>Object.assign(b,SW.addChristmasTask(b,oid,{title:fd.get('title'),repeat:annual&&fd.has('repeat')},M.date()))))closeDialog(true);
 },{saveLabel:'Add task'});
}
function seasonalHomeSection(){
 if(!SW)return '';const today=M.date(),groups=SW.activeGroups(board,today);if(!groups.length)return '';
 const theme=window.TidySeasonalTheme,selectedTheme=theme?.resolve(board,today,typeof seasonalDisplay!=='undefined'?seasonalDisplay:{});
 const renderEvent=g=>{
  const days=window.TidySeasonal.daysBetween(today,g.eventDate),ordered=[...g.tasks.filter(t=>!t.done),...g.tasks.filter(t=>t.done)];
  const christmas=!!SW.christmasContext?.(board,g.id),festive=christmas&&(theme?selectedTheme?.id===g.id&&selectedTheme?.key==='christmas':today<=g.eventDate.slice(0,4)+'-12-30'&&SW.inspect(board,g.id)?.settings?.decorationsEnabled!==false);
  const recipientRows=t=>{
  if(!christmas||!SW.buyGiftRole?.(board,t,today)||!t.children.length)return '';
  const rows=SW.buyGiftChildOrder(board,t,t.children.filter(c=>!c.parentId||c.parentId===t.id),today);
  return '<details class="christmas-home-recipients"><summary>People · '+t.children.filter(c=>c.done).length+'/'+t.children.length+'</summary>'+rows.map(c=>{const match=SW.buyGiftChildPerson(board,t,c,today);return '<div class="row christmas-home-recipient"><span class="grow '+(c.done?'muted':'')+'">'+(c.done?'✓ ':'')+esc(c.title)+'</span>'+(match&&match.person.tracker!==false?button('🎁','christmas-child-tracker',t.id,'icon-button christmas-child-tracker','data-child="'+esc(c.id)+'" aria-label="Open Gift Tracker for '+esc(match.person.name)+'"'):'')+(!t.done&&!c.done?button('Done','child-complete',t.id,'ghost','data-child="'+esc(c.id)+'" aria-label="Complete '+esc(c.title)+'"'):'')+'</div>';}).join('')+'</details>';
 };
 const taskRow=t=>`<div class="row spread seasonal-home-task-row">${t.done?`<s>${esc(t.title)}</s><span class="small">Completed</span>`:`<span>${esc(t.title)}</span>${seasonalGiftButton(t,'ghost seasonal-home-gift')||''}${button('Done','seasonal-home-complete',t.id,'ghost seasonal-home-task-complete',`aria-label="Complete ${esc(t.title)}"`)}`}</div>${recipientRows(t)}`;
  if(!christmas)return `<div class="seasonal-home-event">${button(esc(g.name),'seasonal-open',g.id,'wide ghost')}${g.countdown?`<p class="small">${days>0?`${days} days to go`:days===0?'Today!':'Celebration passed'}</p>`:''}${ordered.map(taskRow).join('')||'<p class="small">No pending Seasonal tasks today.</p>'}</div>`;
  const countdown=days>0?`<p class="seasonal-christmas-countdown" aria-label="${days} ${days===1?'day':'days'} until Christmas"><strong class="seasonal-christmas-number">${days}</strong><span class="seasonal-christmas-unit">${days===1?'day to go':'days to go'}</span></p>`:days===0?'<p class="seasonal-christmas-celebration">It’s Christmas!</p>':'<p class="seasonal-christmas-after">Christmas has passed</p>';
  const tasks=ordered.length?`<ul class="seasonal-christmas-tasks">${ordered.map(t=>`<li>${taskRow(t)}</li>`).join('')}</ul>`:'<p class="seasonal-christmas-empty">No pending Christmas tasks today.</p>';
  const homeOrnaments=theme?.manifest?.christmas?.homeOrnaments||'home-ornaments.svg';
  return `<div class="seasonal-home-event seasonal-home-christmas${festive?' is-decorated':''}"><div class="seasonal-christmas-header">${festive?'<span class="seasonal-christmas-icon" aria-hidden="true"></span>':''}<div class="seasonal-christmas-heading"><p class="seasonal-christmas-eyebrow">${days>=0?'Christmas countdown':'Christmas plans'}</p>${button(esc(g.name),'christmas-room-open',g.id,'seasonal-christmas-open',`aria-label="Open ${esc(g.name)} occasion"`)}</div>${festive?'<span class="seasonal-christmas-tree" aria-hidden="true"></span>':''}</div>${g.countdown?countdown:''}<div class="seasonal-christmas-agenda"><h3 class="seasonal-christmas-agenda-heading"><span>Christmas to-dos</span>${festive?`<img class="seasonal-christmas-ornaments" src="${asset('seasonal/christmas/'+homeOrnaments)}" alt="" aria-hidden="true" loading="lazy">`:''}</h3>${tasks}${SW.shareReady(board)&&SW.inspect(board,g.id)?.settings.tasksEnabled?button('＋ Add task','christmas-task-add',g.id,'wide ghost christmas-add-task'):''}</div></div>`;
 };
 return `<section class="card seasonal-home" aria-label="Active occasions"><h2>Seasonal</h2>${groups.map(renderEvent).join('')}</section>`;
}
function seasonalWorkflowChooser(){
 if(!SW)return notice('Seasonal workflow is unavailable. Existing records are unchanged.');
 dialog('Create occasion',`<div class="seasonal-create-form">${select('Occasion','preset',Object.entries(SW.PRESETS).map(([key,p])=>[key,p.name]),'custom')}${field('Event date / year','eventDate',M.date(),'date','required')}${select('Repeats','recurrence',[['annual','Every year'],['one-off','One-off']],'annual')}<p class="small">Fixed holidays use their usual date in the chosen year. Standard preset tasks within the occasion window start checked. Optional suggestions start unchecked, but you can tick them yourself. Review choices before saving.</p></div>`,fd=>{
  const key=fd.get('preset'),p=SW.PRESETS[key];if(!p)throw Error('Choose an occasion.');const date=fd.get('eventDate'),y=Number(date.slice(0,4)),rule=p.rule||'fixed';
  const eventDate=p.month?`${y}-${String(p.month).padStart(2,'0')}-${String(p.day).padStart(2,'0')}`:p.rule?SW.eventFor(rule,y,date,'reject'):date;
  const draft={...SW.preset(key,eventDate),preset:key,recurrence:fd.get('recurrence'),dateRule:rule,leapPolicy:'reject',annualEnabled:true,tasksEnabled:true,decorationsEnabled:true,celebrated:false};
  // Preserve the preset's selected/optional defaults. Even an optional
  // suggestion within the window stays unchecked until the user ticks it.
  draft.items=draft.items.map(item=>({...item,selected:!!item.selected&&item.startDate>=draft.preparationStartDate&&item.startDate<=draft.endDate}));
  closeDialog(true);seasonalWorkflowEditor('',draft);
 },{saveLabel:'Choose tasks and dates'});
}
function seasonalWorkflowEditor(id,draft=null){
 if(!SW)return notice('Seasonal workflow is unavailable.');
 const saved=id?SW.editable(board,id):null,base=saved||draft;if(!base)return;
 const adoption=SW.localPlanReview(board);
 const reviewHtml=adoption?(adoption.allowed?'<section class="card"><h3>Share existing Seasonal plans</h3><p>'+esc(adoption.names.join(', '))+'</p><p class="small">These plans are currently saved on this device only. Sharing includes their task links, notes/photos ('+adoption.notes+') and saved gift history ('+adoption.history+').</p>'+check('Share these plans with my connected household','adoptSeasonal',false)+'</section>':'<p class="small" role="status">'+esc(adoption.reason)+'</p>'):'';

 const snapshot=id?JSON.stringify(board.features.occasionTemplates.find(t=>t.id===saved.templateId))+JSON.stringify(board.features.occasionOccurrences.find(o=>o.id===id))+JSON.stringify(board.features.occasionPlans):'';
 const existing=(OCC?.seasonalGroups(board)||[]).flatMap(g=>g.tasks.filter(t=>!t.archived));
 const choices=[['','Create a new task if selected'],...existing.map(t=>[t.id,t.title])];
 const original=base.items.slice();
 const automaticDates=new Map(original.flatMap((r,i)=>[[`start-${i}`,r.startDate],[`reminder-${i}`,r.reminderDate??r.startDate]]));
 automaticDates.set('newStart',base.preparationStartDate);
 const validWindow=(start,end,event)=>/^\d{4}-\d{2}-\d{2}$/.test(start||'')&&/^\d{4}-\d{2}-\d{2}$/.test(end||'')&&start<=event&&event<=end;
 const boundedDate=(value,start,end)=>value<start?start:value>end?end:value;
 const revealDate=(name)=>{const input=editor.querySelector('[name="'+name+'"]'),panel=input?.closest?.('.seasonal-task-options');
  if(panel){panel.hidden=false;const trigger=editor.querySelector('[aria-controls="'+panel.id+'"]');if(trigger){trigger.setAttribute('aria-expanded','true');trigger.textContent='Close';}}
  input?.focus?.();input?.scrollIntoView?.({block:'center'});
 };

 // Show explicit existing-task choices in each row; don't infer identity by title.
 const rows=original.map((r,i)=>`<div class="seasonal-task-choice seasonal-plan-row" role="group" aria-label="${esc(r.title)}"><div class="seasonal-task-heading"><label class="seasonal-task-selector"><input type="checkbox" name="selected-${i}" ${r.selected?'checked':''}><span data-seasonal-task-label="${i}">${esc(r.title)}</span></label><button type="button" class="ghost seasonal-task-edit" data-seasonal-options-toggle="${i}" aria-controls="seasonal-task-options-${i}" aria-expanded="false" aria-label="Edit options for ${esc(r.title)}">Edit</button></div><div class="seasonal-task-options" id="seasonal-task-options-${i}" hidden>${field('Task name',`title-${i}`,r.title,'text',r.taskId?'readonly':'required maxlength="160"')}${r.taskId?`<p class="small">${existing.some(t=>t.id===r.taskId)?'Linked task name is shared across occasions. Rename it using the task’s usual Edit action.':'Linked task unavailable (link retained).'}</p>`:select('Use an existing task or create new',`link-${i}`,choices,'')}${field('Start date',`start-${i}`,r.startDate,'date','required data-seasonal-start')}${field('Reminder date (blank for none)',`reminder-${i}`,r.reminderDate??r.startDate,'date','data-seasonal-start')}${check('Repeat every year',`repeat-${i}`,r.repeat)}${!r.taskId?area('Subtasks (one per line)',`children-${i}`,(r.children||[]).join('\n')):''}${r.role==='wrap'?`<p class="small">${base.preset==='christmas'?'Starts when a received gift needs wrapping, within the occasion window. The date field is retained for the template.':'Gift-triggered activation for this occasion is not available yet.'}</p>`:''}${r.role==='teardown'?'<p class="small">Only activates if Christmas was marked celebrated.</p>':''}</div></div>`).join('');
 const html=`<div class="seasonal-create-form">${field('Occasion name','name',base.name,'text','required maxlength="100"')}${id?select('Apply changes to','scope',[['this','This year only'],['every','Every year']],board.features.occasionPlans?.templates.some(t=>t.id===base.templateId)&&base.recurrence==='annual'?'this':'every')+select('Repeats','recurrence',[['annual','Every year'],['one-off','One-off']],base.recurrence):''}${field('Event date','eventDate',base.eventDate,'date','required')}${field('Start preparing','preparationStartDate',base.preparationStartDate,'date','required')}${field('End date','endDate',base.endDate,'date','required')}${base.recurrence==='annual'?select('Annual date rule','dateRule',[['fixed','Same day and month'],['easter','Gregorian Easter Sunday'],['uk-mothers-day','UK Mother’s Day'],['uk-fathers-day','UK Father’s Day']],base.dateRule)+select('February 29 in other years','leapPolicy',[['reject','Ask before substituting'],['feb28','28 February'],['mar1','1 March']],base.leapPolicy)+check('Keep repeating annually','annualEnabled',base.annualEnabled):''}${check('Enable tasks this year','tasksEnabled',base.tasksEnabled)}${check('Show countdown','countdown',base.countdown)}${check('Enable decorations and celebrations','decorationsEnabled',base.decorationsEnabled)}${base.preset==='christmas'?check('Christmas was celebrated','celebrated',base.celebrated):''}<h3>Tasks</h3>${base.preset==='easter'?'<p class="small">Egg hunt is not scheduled by default. Add it with a date you choose.</p>':''}<p class="small">Tick the tasks you want. Tap Edit for individual dates, reminders and subtasks. Existing saved choices are kept. Optional suggestions stay unchecked until you tick them, even if their dates fit the occasion window. ${id?'':'Preset dates adjust to fit your preparation window; dates you edit yourself are kept.'}</p>${rows}<h3>Add tasks</h3>${area('New selected tasks (one per line)','newTasks')}${area('New optional suggestions (one per line)','newOptional')}${select('Or add an existing Seasonal task','existingId',[['','None'],...existing.filter(t=>!original.some(r=>r.taskId===t.id)).map(t=>[t.id,t.title])],'')}${field('Start date for added tasks','newStart',base.preparationStartDate,'date','required data-seasonal-start')}${check('Repeat added tasks every year','newRepeat',false)}${reviewHtml}<p class="small">Changes are saved on this device and synced to the connected household when sharing is ready.</p></div>`;
 dialog(id?'Edit occasion':'Create occasion',html,fd=>{
  if(id){const o=F().occasionOccurrences.find(o=>o.id===id),t=F().occasionTemplates.find(t=>t.id===o?.templateId);if(JSON.stringify(t)+JSON.stringify(o)+JSON.stringify(F().occasionPlans)!==snapshot)throw Error('This occasion changed. Close and reopen before saving.');}
  const start=fd.get('preparationStartDate'),end=fd.get('endDate'),event=fd.get('eventDate'),windowValid=validWindow(start,end,event);
  const dateFor=(name,label,selected,optional=false)=>{
   let value=fd.get(name);
   if(!value&&optional)return '';
   if(windowValid&&selected&&value&&(value<start||value>end)){
    // Only unchanged defaults on a new occasion may be adjusted. Existing
    // saved dates and manually edited values receive a precise field error.
    if(!id&&automaticDates.get(name)===value)value=boundedDate(value,start,end);
    else {revealDate(name);throw Error(label+' must be between '+start.split('-').reverse().join('/')+' and '+end.split('-').reverse().join('/')+'.');}
   }
   return value;
  };
  const items=original.map((r,i)=>{
   const title=r.taskId?r.title:String(fd.get(`title-${i}`)||'').trim(),selected=fd.has(`selected-${i}`);
   return {...r,title,taskId:r.taskId||String(fd.get(`link-${i}`)||''),selected,startDate:dateFor(`start-${i}`,title+' start date',selected),reminderDate:dateFor(`reminder-${i}`,title+' reminder date',selected,true),repeat:fd.has(`repeat-${i}`),children:r.taskId?r.children:String(fd.get(`children-${i}`)||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean)};
  });
  const addedSelected=!!String(fd.get('newTasks')||'').trim()||!!fd.get('existingId'),newStart=dateFor('newStart','Start date for added tasks',addedSelected),repeat=fd.has('newRepeat');
  for(const [key,selected] of [['newTasks',true],['newOptional',false]])for(const title of String(fd.get(key)||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean))items.push({title,selected,startDate:newStart,repeat,role:'normal',children:[]});
  const existingId=fd.get('existingId');if(existingId){const t=existing.find(t=>t.id===existingId);if(!t)throw Error('That existing task is unavailable.');items.push({title:t.title,taskId:t.id,selected:true,startDate:newStart,repeat,role:'normal',children:[]});}
  const recurrence=fd.get('recurrence')||base.recurrence,d={...base,recurrence,name:fd.get('name'),eventDate:fd.get('eventDate'),preparationStartDate:fd.get('preparationStartDate'),endDate:fd.get('endDate'),dateRule:fd.get('dateRule')||'fixed',leapPolicy:fd.get('leapPolicy')||'reject',annualEnabled:recurrence==='annual'&&(base.recurrence==='one-off'||fd.has('annualEnabled')),tasksEnabled:fd.has('tasksEnabled'),decorationsEnabled:fd.has('decorationsEnabled'),countdown:fd.has('countdown'),celebrated:fd.has('celebrated'),items};
  let source=board;
  if(adoption){
   if(typeof pendingExternal!=='undefined'&&pendingExternal)throw Error('The household changed. Reopen the form to review.');
   if(!adoption.allowed||!fd.has('adoptSeasonal'))throw Error(adoption.allowed?'Tick Share these plans with my connected household to continue.':adoption.reason);
   source=SW.adoptLocalPlans(board,adoption.signature);
  }
  const next=id?SW.configure(source,id,d,fd.get('scope')||'every'):SW.create(source,d);stampTaskEdits(next);persist(next);closeDialog(true);render();window.TidySharing?.queue();notice('Occasion saved.');
 },{saveLabel:id?'Save changes':'Create occasion'});
 // Shift the current window and all suggested starts together when the event
 // date changes. The user can then adjust any date explicitly.
 const dateField=editor.querySelector('[name="eventDate"]');let previous=base.eventDate;
 const fitDefaults=()=>{
  if(id)return;
  const start=editor.querySelector('[name="preparationStartDate"]')?.value,end=editor.querySelector('[name="endDate"]')?.value;
  if(!validWindow(start,end,dateField.value))return;
  for(const name of automaticDates.keys()){
   const input=editor.querySelector('[name="'+name+'"]');
   if(!input||!input.value||input.value!==automaticDates.get(name))continue;
   const next=name==='newStart'?start:boundedDate(input.value,start,end);
   input.value=next;automaticDates.set(name,next);
  }
 };
 const shift=()=>{const value=dateField.value;if(!value||value===previous)return;try{const delta=window.TidySeasonal.daysBetween(previous,value);for(const f of editor.querySelectorAll('[name="preparationStartDate"],[name="endDate"],[data-seasonal-start]'))if(f.value){const old=f.value;f.value=window.TidySeasonal.shiftDays(old,delta);if(automaticDates.get(f.name)===old)automaticDates.set(f.name,f.value);}previous=value;fitDefaults();}catch(e){showDialogSaveError(e.message);}};
 const changedDate=e=>{
  const name=e.target?.name;
  if(name==='preparationStartDate'||name==='endDate')fitDefaults();
  else if(automaticDates.has(name))automaticDates.delete(name);
 };
 // Each task starts as one compact checklist row; its settings remain in the
 // same form so Save, Cancel and year-scoped edits keep their existing semantics.
 const toggleOptions=e=>{const trigger=e.target.closest?.('[data-seasonal-options-toggle]');if(!trigger)return;const panel=editor.querySelector('#'+trigger.getAttribute('aria-controls'));if(!panel)return;panel.hidden=!panel.hidden;trigger.setAttribute('aria-expanded',String(!panel.hidden));trigger.textContent=panel.hidden?'Edit':'Close';};
 const updateTaskLabel=e=>{const input=e.target.closest?.('[name^="title-"]');if(!input||input.readOnly)return;const i=input.name.slice(6),label=editor.querySelector(`[data-seasonal-task-label="${i}"]`);if(label)label.textContent=input.value||'Untitled task';};
 const revealInvalid=e=>{const panel=e.target.closest?.('.seasonal-task-options');if(!panel?.hidden)return;const trigger=editor.querySelector(`[aria-controls="${panel.id}"]`);panel.hidden=false;if(trigger){trigger.setAttribute('aria-expanded','true');trigger.textContent='Close';}};
 dateField.addEventListener('change',shift);
 editor.addEventListener('click',toggleOptions);
 editor.addEventListener('input',updateTaskLabel);
 editor.addEventListener('change',changedDate);
 editor.addEventListener('invalid',revealInvalid,true);
 dialogCleanup=()=>{dateField.removeEventListener('change',shift);editor.removeEventListener('click',toggleOptions);editor.removeEventListener('input',updateTaskLabel);editor.removeEventListener('change',changedDate);editor.removeEventListener('invalid',revealInvalid,true);};
}
function seasonalGiftArchiveHtml(oid){
 // All content is escaped; only validated HTTP(S) links and raster data URLs
 // are rendered. Photos are resized before writing to the existing board.
 const ctx=SW.notesContext(board,oid),archive=ctx?.history;
 if(!archive)return '<p class="small">No frozen gift history was recorded for this occasion. Original gift records are retained.</p>';
 return `<section class="seasonal-gift-history"><h3>Gift history</h3><p class="small">Purchased gifts for personal-tracker recipients only.</p>${archive.people.map(p=>`<details class="seasonal-history-person"><summary><strong>${esc(p.name)}</strong> · £${p.total.toFixed(2)}</summary><ul>${p.gifts.map(g=>`<li>${esc(g.title)} · £${g.price.toFixed(2)}</li>`).join('')}</ul></details>`).join('')||'<p class="small">No personal-tracker purchases recorded.</p>'}</section>`;
}
function seasonalNotesSection(oid){
 const ctx=SW.notesContext(board,oid);if(!ctx)return '';
 const attr=`data-occurrence-id="${esc(oid)}"`;
 const rows=ctx.notes.map(r=>`<article class="seasonal-note-card"><strong>${esc(r.title)}</strong><span class="small">${({note:'Note',checklist:'Checklist',link:'Link',photo:'Photo'})[r.kind]}</span>${r.body?`<p class="seasonal-note-text">${esc(r.body)}</p>`:''}${r.kind==='checklist'?`<div class="seasonal-note-checks">${r.items.map(i=>button((i.checked?'✓ ':'○ ')+esc(i.text),'seasonal-note-toggle',r.id,'ghost seasonal-note-check',`${attr} data-item-id="${esc(i.id)}" role="checkbox" aria-checked="${i.checked}" ${ctx.readOnly?'disabled':''}`)).join('')}</div>`:''}${r.kind==='link'?`<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Open saved link</a>`:''}${r.kind==='photo'?`<img class="seasonal-note-photo" src="${esc(r.photo)}" alt="${esc(r.title)}" loading="lazy">`:''}${ctx.readOnly?'':`<div class="row">${button('Edit','seasonal-note-edit',r.id,'ghost',attr)}${button('Delete','seasonal-note-delete',r.id,'ghost',attr)}</div>`}</article>`).join('');
 return `<details class="seasonal-notes-section" ${ctx.readOnly?'':'open'}><summary><strong>Notes &amp; Ideas</strong> · ${ctx.notes.length}</summary>${ctx.readOnly?'<p class="small">Archived · read only</p>':`<div class="seasonal-note-add">${[['note','Note'],['checklist','Checklist'],['link','Link'],['photo','Photo']].map(([kind,label])=>button('＋ '+label,'seasonal-note-add',kind,'ghost',attr)).join('')}</div>`}${rows||'<p class="small">No notes or ideas saved.</p>'}</details>`;
}
async function seasonalPhoto(file){
 if(!file||!file.size)return '';
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error('Choose a JPEG, PNG or WebP image under 12 MB.');
 const url=URL.createObjectURL(file);try{
  const img=new Image();img.src=url;await img.decode();if(!img.naturalWidth||!img.naturalHeight)throw Error('Could not open this photo.');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error('Photo resizing is unavailable.');
  for(const size of [1000,800,600,400,280]){
   const scale=Math.min(1,size/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   for(const quality of [.82,.65,.48]){const data=canvas.toDataURL('image/jpeg',quality);if(data.length<=80000&&data.startsWith('data:image/jpeg;base64,'))return data;}
  }throw Error('This photo is too large after resizing. Use a smaller photo or save a link.');
 }finally{URL.revokeObjectURL(url);}
}
function seasonalNoteEditor(oid,kind,nid=''){
 const ctx=SW.notesContext(board,oid),old=ctx?.notes.find(r=>r.id===nid);if(!ctx||ctx.readOnly||nid&&!old)return;seasonalOpenId=oid;kind=old?.kind||kind;
 let body=field('Title','title',old?.title||'','text','required maxlength="160"')+area(kind==='note'?'Note':'Optional notes','body',old?.body||'');
 if(kind==='checklist')body+=area('Checklist (one item per line)','lines',(old?.items||[]).map(i=>i.text).join('\n'));
 if(kind==='link')body+=field('Website link','url',old?.url||'','url','required maxlength="2000"');
 if(kind==='photo')body+=`<label class="field">${old?'Replace photo (optional)':'Photo'}<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" ${old?'':'required'}></label><p class="small">Photos are resized and stored in the board, including household backups and sync. Space is limited; you can also save a link.</p>`;
 dialog(old?'Edit '+kind:'Add '+kind,body,async(fd,form)=>{
  const data={id:old?.id,kind,title:fd.get('title'),body:fd.get('body'),lines:fd.get('lines'),url:fd.get('url')};if(kind==='photo')data.photo=await seasonalPhoto(fd.get('photo'));
  if(!editor.open||editor.querySelector('#modal-form')!==form)return;
  if(old&&JSON.stringify(SW.notesContext(board,oid)?.notes.find(r=>r.id===old.id))!==JSON.stringify(old))throw Error('This note changed. Close and reopen before saving.');
  if(change(b=>Object.assign(b,SW.noteChange(b,oid,'save',data,M.date()))))closeDialog(true);
 });
}
function seasonalNoteDelete(oid,id){const old=SW.notesContext(board,oid)?.notes.find(r=>r.id===id);if(!old)return;seasonalOpenId=oid;dialog('Delete note?',`<p>Delete ${esc(old.title)} from this occasion?</p>`,()=>{if(JSON.stringify(SW.notesContext(board,oid)?.notes.find(r=>r.id===id))!==JSON.stringify(old))throw Error('This note changed. Close and reopen before deleting.');if(change(b=>Object.assign(b,SW.noteChange(b,oid,'delete',{id},M.date()))))closeDialog(true);},{saveLabel:'Delete'});}
function seasonalHubPage(){
 const f=board.features,templates=new Map((f.occasionTemplates||[]).map(t=>[t.id,t]));
 const storedPlans=new Map((f.occasionPlans?.occurrences||[]).map(r=>[r.id,r.plan]));
 const occurrences=[...(f.occasionOccurrences||[])].sort((a,b)=>a.eventDate.localeCompare(b.eventDate)||a.id.localeCompare(b.id));
 const dateLabel=value=>esc(value.split('-').reverse().join('/'));
 const taskRow=(definition,link,workflow,o)=>{
  const item=workflow?.items.find(r=>r.definitionId===definition.id);
  const target=board.tasks.find(t=>t.id===(link?.status==='linked'?link.taskId:item?.taskId));
  const historical=workflow?.closed?workflow.history.find(h=>h.definitionId===definition.id):null;const label=workflow?.closed?(historical?.done?'Completed in this occurrence':historical?'Unfinished history retained':item?.selected?'Not activated':'Not selected · optional'):item&&!item.selected?'Not selected · optional':target?(target.done?'Completed':'Linked task'):link?'Linked task missing':'Not linked · optional';
  return `<li><strong>${esc(workflow?.closed?definition.title:target?.title||definition.title)}</strong><span class="small"> · ${label}${item?.selected&&!workflow.closed?(item.role==='wrap'&&SW?.christmasContext?.(board,o.id)?' · Starts when a gift needs wrapping':' · Starts '+dateLabel(window.TidySeasonal.shiftDays(o.eventDate,item.offset))):''}</span></li>`;
 };
 const renderOccurrence=o=>{
  const t=templates.get(o.templateId),refs=M.occasionLinkStatus(board,o),workflow=typeof SW!=='undefined'?SW?.inspect(board,o.id):null,defs=workflow?workflow.items.map(r=>({id:r.definitionId,title:r.title})):t?.taskDefinitions||[];
  const unresolved=[...refs.tasks,...refs.gifts,...refs.recipients].filter(r=>r.status!=='linked').length;
  const tasks=defs.map(d=>taskRow(d,refs.tasks.find(l=>l.definitionId===d.id),workflow,o)).join('');
  return `<details class="card seasonal-occasion-preview" ${typeof seasonalOpenId!=='undefined'&&seasonalOpenId===o.id?'open':''}><summary><strong>${esc(workflow?.name||t?.name||'Saved occasion')}</strong> <span class="small">${dateLabel(o.eventDate)}</span></summary><p class="small">Preparation ${dateLabel(o.preparationStartDate)} · Ends ${dateLabel(o.endDate)}</p>${workflow?`<p class="small">${workflow.closed?'Ended · history retained':SW.phase(o,M.date())}${workflow.settings.tasksEnabled?'':' · Tasks disabled'}</p>`:''}<h3>Tasks</h3>${tasks?`<ul class="seasonal-preview-list">${tasks}</ul>`:'<p class="small">No task definitions saved for this occasion.</p>'}<h3>Gift tracker</h3>${typeof SW!=='undefined'&&SW?.christmasContext?.(board,o.id)?button('Open Christmas Gift Tracker','christmas-gift-open',o.id,'wide ghost')+button('Open wrapping','christmas-wrap-open',o.id,'wide ghost')+(!SW.christmasContext(board,o.id).readOnly?button('Edit template gift stages','christmas-stages',o.id,'wide ghost'):''):''}<p class="small">${refs.gifts.filter(l=>l.status==='linked').length} linked gifts · ${refs.recipients.filter(l=>l.status==='linked').length} linked recipients</p>${unresolved?`<p class="small" role="status">${unresolved} missing or conflicting link(s). Existing records are unchanged.</p>`:''}${typeof seasonalNotesSection==='function'&&workflow?seasonalNotesSection(o.id):''}${workflow?.closed?`<p class="small">${workflow.history.length} task records retained.</p>${typeof seasonalGiftArchiveHtml==='function'&&SW?.christmasContext?.(board,o.id)?seasonalGiftArchiveHtml(o.id):''}`:button('Edit occasion','seasonal-edit',o.id,'wide ghost seasonal-edit')}</details>`;
 };
 const ended=o=>storedPlans.get(o.id)?.closed===true;
 const saved=occurrences.filter(o=>!ended(o)).map(renderOccurrence).join(''),history=occurrences.filter(ended).reverse().map(o=>typeof seasonalOpenId!=='undefined'&&seasonalOpenId===o.id?renderOccurrence(o):card('<div class="row spread"><strong>'+esc(storedPlans.get(o.id)?.name||templates.get(o.templateId)?.name||'Saved occasion')+'</strong><span class="small">'+dateLabel(o.eventDate)+'</span></div>'+button('Open history','seasonal-open',o.id,'wide ghost'))).join('');
 const legacy=OCC?.seasonalGroups(board)||[];
 const existing=legacy.map(g=>`<details class="card seasonal-occasion-preview"><summary><strong>${esc(g.label)}</strong> <span class="small">${g.tasks.length} saved tasks</span></summary><ul class="seasonal-preview-list">${g.tasks.map(t=>`<li>${esc(t.title)}</li>`).join('')}</ul></details>`).join('');
 return `<section class="seasonal-hub" aria-label="Seasonal occasions"><h2>Saved occasions</h2>${button('＋ Create occasion','seasonal-create','','wide primary seasonal-create')}${typeof seasonalWarnings!=='undefined'?seasonalWarnings.map(w=>`<p class="small" role="status">${esc(w)}</p>`).join(''):''}${saved||'<p class="empty">No saved occasions yet.</p>'}${history?`<h2>Seasonal History</h2>${history}`:''}<h2>Existing seasonal tasks</h2>${existing||'<p class="empty">No existing seasonal tasks.</p>'}${card(button('View saved Seasonal tasks','library-seasonal','','wide ghost')+button('Open Gift Tracker','navigate','gifts','wide ghost'),'seasonal-hub-shortcuts')}</section>`;
}
function libraryRemovalSection(kind){
 const rows=L.libraryRemovedRows(board,kind),recent=rows.filter(r=>r.recent),older=rows.filter(r=>!r.recent);
 const renderRow=(r,action,label)=>'<article class="management-row library-removed-row"><div class="management-copy"><strong>'+esc(r.title)+'</strong><small>'+esc(room(r.room)?.name||'General')+'</small></div>'+button(label,action,r.id,'ghost',`data-kind="${kind}" data-removed-at="${Number.isSafeInteger(r.at)?r.at:''}"` )+'</article>';
 return (recent.length?card('<h3>Recently removed ('+recent.length+')</h3>'+recent.map(r=>renderRow(r,'library-undo-removal','Undo')).join(''),'library-recent-removals'):'')+(older.length?detail('Older hidden saved tasks ('+older.length+')',older.map(r=>renderRow(r,'restore-template','Restore')).join('')):'');
}
function librarySubtaskTree(t,kind){
 const rows=t.children||[];if(!rows.length)return '';
 const byParent=new Map(),ids=new Set(rows.map(c=>c.id)),seen=new Set();
 for(const c of rows){const key=c.parentId&&c.parentId!==t.id&&ids.has(c.parentId)?c.parentId:'';if(!byParent.has(key))byParent.set(key,[]);byParent.get(key).push(c);}
 const row=c=>{
  if(seen.has(c.id))return '';seen.add(c.id);
  const nested=(byParent.get(c.id)||[]).map(row).join('');
  const edit=['custom','saved'].includes(kind)?button('Edit',kind==='saved'?'edit-saved-child':'edit-child',t.id,'ghost','data-child="'+esc(c.id)+'" aria-label="Edit subtask '+esc(c.title)+'"'):'';
  return '<li><div class="library-child-line"><span>'+esc(c.title)+(kind!=='saved'&&c.done?' <small>Completed</small>':'')+'</span>'+edit+'</div>'+(nested?'<ul>'+nested+'</ul>':'')+'</li>';
 };
 const tree=(byParent.get('')||[]).map(row).join('')+rows.filter(c=>!seen.has(c.id)).map(row).join('');
 return '<details class="library-child-tree" data-library-family-key="'+esc(kind+':'+t.id)+'"><summary>Subtasks ('+rows.length+')</summary><ul>'+tree+'</ul></details>';
}
function questLibraryPage(){
 if(!L)return card('Task Library cannot load. Existing tasks and history have not changed.');
 const libraryTabs=tabs([['saved','In library'],['custom','Unsaved'],['occasional','Occasional']],libraryTab,'library-tab','library-tabs library-cutout-tabs');
 if(libraryTab==='occasional')return `<section class="quest-library management-page occasional-library">${libraryTabs}${occasionalLibraryContent(null,true)}</section>`;
 if(libraryTab==='seasonal')return `<section class="quest-library management-page seasonal-library">${seasonalLibraryContent()}</section>`;
 const opts={query:libraryQuery,room:libraryRoom,priority:libraryPriority,tag:libraryTag};
 const rows=L.libraryRows(board,opts),tags=L.availableTags(board),custom=libraryTab==='custom',selected=custom?rows.custom:L.sortSavedAttention(dailyLogHistoryBoard(),rows.saved.filter(t=>!t.hidden));
 const recent=!custom&&libraryQuery.trim()&&libraryRoom!=='all'&&!selected.length?L.librarySearchMatches(board,libraryQuery,libraryRoom).recent.filter(t=>(libraryPriority==='all'||String(t.priority)===libraryPriority)&&(!libraryTag||(t.tags||[]).some(tag=>tag.toLowerCase()===libraryTag.toLowerCase()))):[];
 const fallback=recent.length?'<h3>Recently completed · not in library</h3>'+managementRoomGroups(recent,t=>'<article class="management-row"><strong>'+esc(t.title)+'</strong>'+button('Add','room-library-use-recent',t.id,'ghost')+'</article>'):'';

 const display=(t,i=0)=>`<article class="management-row library-family room-saved-colour-${i%8}"><div class="management-copy"><strong>${esc(t.title)}</strong><div class="small">Priority ${Number(t.priority)||3}${t.checkDays?` · Review after ${Number(t.checkDays)} days`:''}${t.done?' · Completed':''}${t.hidden?' · Hidden':!custom&&libraryQuery.trim()?' · In library':''}${t.attentionStatus?' · '+esc(t.attentionStatus.label):''}</div>${t.tags?.length?`<p class="quest-lib-tags">${t.tags.map(tag=>`<span>${esc(tag)}</span>`).join('')}</p>`:''}</div><div class="management-actions">${custom?(t.done&&!t.side?button('Do again','library-reactivate',t.id,'ghost'):'')+button('Edit','library-edit-task',t.id,'ghost')+button('Add to library','library-save-custom',t.id,'primary')+button('Remove','library-hide-custom',t.id,'ghost'):(t.hidden?button('Restore','restore-template',t.id,'ghost'):button('Use','activate-template',t.id,'primary')+button('Edit','edit-template',t.id,'ghost')+button('Remove','hide-template',t.id,'ghost'))+(custom?'':button('Subsection','saved-subsection-one',t.id,'ghost'))+(t.mergedSavedDefinitions?.length?button('Merged history','saved-merge-history',t.id,'ghost'):'')}</div>${librarySubtaskTree(t,custom?'custom':'saved')}</article>`;
 return `<section class="quest-library management-page">${libraryTabs}${card(`<label class="field">Search tasks<input id="quest-library-query" type="search" autocomplete="off" placeholder="Try toilet, loo, hoover…" value="${esc(libraryQuery)}"></label><div class="quest-lib-filters">${select('Room','libraryRoom',[['all','All rooms'],['','General'],...rooms().map(r=>[r.id,r.name])],libraryRoom)}${select('Priority','libraryPriority',[['all','All priorities'],...[1,2,3,4,5].map(x=>[String(x),String(x)])],libraryPriority)}${select('Tag','libraryTag',[['','All tags'],...tags.map(t=>[t,t])],libraryTag)}</div><div class="row">${button('Add occasional task','occasional-add','','ghost')}${button('Optional ideas','library-ideas','','ghost')}${button('Review duplicates','saved-review-duplicates','','ghost')}${custom?'':button('Group saved tasks','library-saved-subsections','','ghost')}${button('Find existing task','library-find-existing','','ghost')}</div>`)}<p class="small" role="status">${selected.length} matching task${selected.length===1?'':'s'}</p>${managementRoomGroups(selected,display,t=>t.room,custom?undefined:items=>L.savedSubsectionGroups(items).map(g=>g.name||items.some(t=>t.savedSubsection)?'<section class="saved-subsection"><h4>'+esc(g.name||'Ungrouped')+' <small>'+g.rows.length+'</small></h4>'+g.rows.map(display).join('')+'</section>':g.rows.map(display).join('')).join(''))||'<p class="empty">No matching tasks.</p>'+fallback}${custom?'':careLibrarySection()}<div class="library-bottom-add">${button(custom?'＋ Make new task':'＋ Add reusable task',custom?'add-task':'new-template','','primary')}</div>${libraryRemovalSection(custom?'custom':'saved')}</section>`;
}
function libraryIdeas(){const ideas=L.catalogue(board,{query:libraryQuery,room:libraryRoom,priority:libraryPriority,tag:libraryTag,kind:'suggestion'});dialog('Optional task ideas',`${managementRoomGroups(ideas,t=>`<article class="management-row"><strong>${esc(t.title)}</strong>${button('Add task','library-add-suggestion',t.id,'primary')}</article>`)||'<p class="empty">No matching ideas.</p>'}`);}

function occasionalLibraryContent(roomFilter=null,inLibrary=false){
 if(!OCC)return card('Occasional Essentials cannot load. Your saved jobs are unchanged.');
 const rows=OCC.reminders(board).filter(t=>roomFilter===null||t.room===roomFilter),now=new Date();
 const excluded=OCC.tasks(board).filter(t=>t.calendarExcluded&&!t.archived&&!t.mergedInto&&(roomFilter===null||t.room===roomFilter));
 const renderRow=(t,i=0)=>'<article class="management-row'+(inLibrary?' library-family room-saved-colour-'+i%8:'')+'"><div class="management-copy"><strong>'+esc(t.title)+'</strong><p class="small">'+esc(room(t.room)?.name||'Whole house')+' · '+esc(t.scheduleMakerManaged||t.tidyScheduleV3||t._cycle?'Legacy record · needs review':t.paused?'Paused':OCC.added(t)&&!t.done?'In task list':OCC.ready(board,t,now)?'Ready to do':OCC.reminderDate(t)||'Date not set')+(OCC.reminderDate(t)?' · Next: '+esc(OCC.reminderDate(t)):'')+'</p></div><div class="management-actions">'+(OCC.ready(board,t,now)?button('Add to task list','occasional-activate',t.id,'primary'):'')+button('Edit','occasional-edit',t.id,'ghost')+(t._occasionalUndo?button('Undo last','occasional-undo',t.id,'ghost'):'')+button('Remove','occasional-delete',t.id,'ghost')+'</div>'+(inLibrary?librarySubtaskTree(t,'occasional'):'')+'</article>';
 return '<section class="occasional-library-section" aria-label="Occasional Essentials"><h2>Occasional Essentials ('+rows.length+')</h2>'+(inLibrary?'':button('＋ Add occasional task','occasional-add',roomFilter||'','ghost'))+(inLibrary?managementRoomGroups(rows,renderRow):rows.map(renderRow).join(''))+(rows.length?'':'<p class="empty">No occasional jobs saved.</p>')+(inLibrary?'<div class="library-bottom-add">'+button('＋ Add occasional task','occasional-add','','primary')+'</div>':'')+(excluded.length?detail('Removed from Calendar ('+excluded.length+')',excluded.map(t=>'<div class="row spread"><span>'+esc(t.title)+'</span>'+button('Edit dates','occasional-edit',t.id,'ghost')+'</div>').join('')):'')+'</section>';
}

function seasonalLibraryContent(){
 if(!OCC?.seasonalGroups)return card('Seasonal jobs cannot load. Your saved jobs are unchanged.');
 const today=M.date(),groups=OCC.seasonalGroups(board,new Date());
 const renderRow=t=>{
  const date=OCC.seasonalDate(t),status=t.done?'Completed':!date?'Date not set':date<today?'Overdue':date===today?'Due today':'Upcoming',
   state=`${t.archived?'Archived · ':''}${t.paused?'Paused · ':''}${status}`,occasional=t.occasionKind==='occasional';
  return `<article class="management-row seasonal-row" data-seasonal-task-id="${esc(t.id)}"><div class="management-copy"><strong>${esc(t.title)}</strong><div class="small">${esc(state)} · ${date?'Date '+esc(date):'No saved date'} · ${esc(room(t.room)?.name||'Whole house')}</div></div><div class="management-actions">${occasional?button('I did a thing!','occasional-done',t.id,'complete')+(t._occasionalUndo?button('Undo last','occasional-undo',t.id,'ghost'):'')+button('Edit','occasional-edit',t.id,'ghost'):button(t.done?'Undo':'I did a thing!','complete',t.id,t.done?'ghost':'complete')+button('Edit','edit-task',t.id,'ghost')}</div></article>`;
 };
 return `<section class="seasonal-library-section" aria-label="Seasonal saved jobs"><h2>Seasonal tasks</h2><div class="occasional-manage">${button('Manage all jobs / Undo','navigate','schedule','ghost')}</div>${groups.map(g=>`<section class="seasonal-event-group" aria-label="${esc(g.label)}"><h3>${esc(g.label)} (${g.tasks.length})</h3><div class="seasonal-event-rows">${g.tasks.map(renderRow).join('')}</div></section>`).join('')||'<p class="empty">No saved seasonal tasks yet.</p>'}</section>`;
}

function libraryFindExisting(){dialog('Find an existing task',`<p class="small">Search your actual tasks, including older ones no longer shown in the custom library. Their completion history is kept.</p>${field('Task name or keyword','lookup',libraryQuery,'search','required')}`,fd=>{const query=String(fd.get('lookup')||'').trim();if(!query)throw Error('Enter a word to find a task.');const matches=L.catalogue(board,{query,room:libraryRoom,kind:'task'});dialog('Matching existing tasks',managementRoomGroups(matches,t=>`<article class="management-row"><div class="management-copy"><strong>${esc(t.title)}</strong>${t.done?'<small>Completed</small>':''}</div><div class="management-actions">${t.done?button('Do again','library-reactivate',t.id,'ghost'):''}${button('Edit','library-edit-task',t.id,'ghost')}${button('Save reusable','save-template',t.id,'ghost')}</div></article>`)||'<p>No matching tasks.</p>');},{saveLabel:'Find tasks'});}

const headerBounds={'Tidy-ish.png':[126,425],'cat-trays-header.png':[44,505],'entrance-header.png':[126,448],'living-header(1).png':[29,598],'bathroom-header.png':[109,437],'storage-header.png':[26,609],'bedroom-cat-header.png':[63,529],'bedroom-bigfoot-header.png':[7,641],'3d-printer-header.png':[75,507],'kitchen-header.png':[88,480]};
function compactHeader(path,label){const key=path.split('/').at(-1),[top,height]=headerBounds[key]||[0,656];return `<svg class="brand-logo" viewBox="0 ${top} 1280 ${height}" role="img" aria-label="${esc(label)}" style="width:${1280/height*44}px"><image href="${asset(path)}${key==='bedroom-bigfoot-header.png'?'?v=20261120-masterportrait2':''}" width="1280" height="656"/></svg>`;}
// Keep the library's create action in the page header, with its tab-specific behaviour.
function pageHeading(title){
 const library=route==='library'&&!!L,custom=libraryTab==='custom',showAdd=library&&libraryTab!=='seasonal',occasional=libraryTab==='occasional';
 return `<div class="top-page-line${library?' library-page-line':''}">${button('‹ Back','nav-back','','page-back', 'aria-label="Go back"')}${title?`<h1>${title}</h1>`:''}${showAdd?button(occasional?'＋ Add occasional task':custom?'＋ Make new task':'＋ Add reusable task',occasional?'occasional-add':custom?'add-task':'new-template','','primary library-header-add'):''}</div>`;
}
function render(){
 // Never detach the focused search input, including during a background sync
 // or clock redraw. Refresh its results now and finish the other redraw on blur.
 const focusedSearch=currentRoomLibrarySearch();
 if(focusedSearch&&document.activeElement===focusedSearch&&!editor.open&&refreshRoomLibraryResults()){roomLibraryRedrawDeferred=true;return;}
 roomLibraryRedrawDeferred=false;
 if(Q&&['focus','clearway','doing-focus'].includes(route))Q.ensureView(board,roomId,route==='clearway'?'clear':'focus',route==='doing-focus'?'doing':'room');rememberClockOutFocus();seasonalMaintain();applySeasonalTheme();const y=window.scrollY,libraryDisclosureState=new Map();if(route==='library'&&!libraryQuery.trim())for(const el of app.querySelectorAll('.quest-library details[data-library-room-key],.quest-library details[data-library-family-key]'))libraryDisclosureState.set((el.dataset.libraryRoomKey!==undefined?'room:'+el.dataset.libraryRoomKey:'family:'+el.dataset.libraryFamilyKey),el.open);unmountDailyLogViews();document.body.classList.toggle('reduce-motion',F().reduceMotion);document.body.classList.toggle('kayleigh-writing-active',route!=='settings');const title={gifts:'Gift tracker','christmas-gifts':'Gift tracker','christmas-wrap':'Wrapping',seasonal:'Seasonal','christmas-room':'Christmas',doing:'Doing Now','all-active':'All Active Tasks',side:'Side tasks',laundry:'Laundry','laundry-settings':'Laundry setup & editing',manage:'Settings',schedule:'Manage occasional jobs','focus-hub':'Focus',focus:'Room Focus',clearway:'Clear the Way','doing-focus':'Doing Now Focus',library:libraryTab==='seasonal'?'Seasonal tasks':'Task Library',locations:'Where Does This Live?',data:'Data',calendar:'Calendar',organiser:'Household organiser',settings:'Settings',help:'Help',backup:'Backup & custom tasks',more:'More'}[route]||'';const r=['room','focus','clearway'].includes(route)?room(roomId):null;const header=r?.header?`headers/${r.header}`:'headers/Tidy-ish.png';let content=route==='gifts'?giftTrackerPage():route==='christmas-room'?christmasRoomPage(christmasGiftId):['christmas-gifts','christmas-wrap'].includes(route)?christmasGiftPage():route==='seasonal'?seasonalHubPage():route==='home'?home():route==='room'?roomPage():route==='doing'?doingPage():route==='all-active'?allActivePage():route==='side'?sidePage():route==='calendar'?calendarPage():route==='organiser'?organiserPage():route==='data'?dataPage():route==='schedule'?schedulePage():route==='grind'?dailyGrindPage():route==='focus-hub'?focusHubPage():route==='focus'||route==='clearway'||route==='doing-focus'?(Q?Q.content(board):'<p>Task Focus unavailable</p>'):route==='laundry'?laundryPage():route==='laundry-settings'?laundryPage(true):route==='locations'?locationBookPage():route==='library'?questLibraryPage():route==='settings'?settingsPage():route==='help'?helpPage():route==='more'?morePage():morePage();const cleaningTop=cleaningClockTop();app.innerHTML=`${route==='home'?(cleaningTop?`<header class="top cleaning-home-top" data-cleaning-home-top>${globals(true)}${cleaningTop}</header>`:globals(true)):`<header class="top${r?.id==='master'?' master-bedroom-header':''}"><div class="brand">${compactHeader(header,r?'Tidy-ish · '+r.name:'Tidy-ish')}${globals()}</div>${pageHeading(title)}${cleaningTop}${roomSavedBulkToolbar()}</header>`}<main class="${route==='home'?'home-main':''}">${storageError?`<p class="error">Saved data could not be opened. Do not clear browser storage or replace your backups. ${esc(storageError)}</p>${button('Download original recovery file','export-raw-recovery','','wide ghost')}`:''}${content}</main>${footer()}`;globalThis.window?.TidyDictation?.scan();if(route==='library'&&!libraryQuery.trim())for(const el of app.querySelectorAll('.quest-library details[data-library-room-key],.quest-library details[data-library-family-key]')){const key=el.dataset.libraryRoomKey!==undefined?'room:'+el.dataset.libraryRoomKey:'family:'+el.dataset.libraryFamilyKey;if(libraryDisclosureState.has(key))el.open=libraryDisclosureState.get(key);}
// If the optional picture is unavailable, keep six visible, usable text tabs.
// Simplified SVG icons require no image-loading fallback.
if(route==='focus'||route==='doing-focus'){const main=document.querySelector('main');if(main)main.insertAdjacentHTML('beforeend',focusBreakPanel());}
mountDailyLogViews();const dailyLogSnapshot=editor.querySelector('[data-daily-log-calendar-snapshot]');if(dailyLogSnapshot)renderCalendarDailyLogSnapshot(dailyLogSnapshot,dailyLogSnapshot.dataset.date);window.scrollTo(0,y);lastLaundryAttention=F().laundry.filter(l=>M.laundryNeedsAttention(l)).map(l=>`${l.slot}:${M.laundryReminderPaused(l)}`).sort().join(',');lastCustomLaundryAttention=customLaundryAttentionSignature();lastCareAttention=careAttentionSignature();lastCustomAttention=customAttentionSignature();updateClocks();}
function showDialogSaveError(message){const box=editor.querySelector('[data-dialog-save-error]');if(!box)return;box.textContent=String(message||'Could not save.');box.hidden=false;}
function dialog(title,body,onSave=null,{saveLabel='Save',dirty=false,afterSave=''}={}){if(editor.open)closeDialog(true);dialogSave=onSave;dialogDirty=dirty;editor.innerHTML=`<form id="modal-form"><header>${onSave?'<button type="submit" aria-label="Confirm changes">✓</button>':''}<h2 id="dialog-title">${esc(title)}</h2>${button('Close','close-dialog','','ghost')}</header><div class="dialog-body">${body}${afterSave}<p class="error" role="alert" data-dialog-save-error hidden></p>${onSave?`<div class="dialog-footer"><button type="submit">${esc(saveLabel)}</button>${button('Cancel','close-dialog','','ghost')}</div>`:''}</div></form>`;globalThis.window?.TidyDictation?.scan();editor.showModal();editor.querySelector('input:not([type=checkbox]),textarea,select')?.focus({preventScroll:true});}
function closeDialog(force=false){if(!force&&dialogDirty&&!confirm('Discard changes? Choose Cancel to keep editing.'))return false;if(dialogCleanup)dialogCleanup();dialogCleanup=null;const privateGiftForm=!!editor.querySelector('[data-private-gift-dialog]');editor.close();if(privateGiftForm){editor.innerHTML='';window.TidySharing?.privateGifts?.clear();}dialogDirty=false;dialogSave=null;taskTitleSuggestionState=null;clearTimeout(taskTitleSuggestionTimer);if(pendingExternal){if((localStorage.getItem(KEY)||'')===pendingExternalRaw){board=pendingExternal;lastSaved=pendingExternalRaw;}pendingExternal=null;pendingExternalRaw='';render();}return true;}
editor.addEventListener('cancel',e=>{e.preventDefault();closeDialog();});editor.addEventListener('input',e=>{if(e.target.id==='focus-sound-volume'||editor.querySelector('.phone-timer-panel')&&(e.target.closest('.phone-timer-panel')||['minutes','minutesHours'].includes(e.target.name)))return;dialogDirty=true;});editor.addEventListener('submit',async e=>{ e.preventDefault(); const box=editor.querySelector('[data-dialog-save-error]'); if(box){box.hidden=true;box.textContent='';} try { if(dialogSave)await dialogSave(new FormData(e.target),e.target); } catch(err) { showDialogSaveError(err?.message||'Could not save.'); notice(err?.message||'Could not save.'); } }); editor.addEventListener('invalid',e=>{ if(!e.target.closest('#modal-form'))return; let details=e.target.closest('details'); while(details){ details.open=true; details=details.parentElement?.closest('details')||null; } showDialogSaveError('Please check the highlighted field before saving.'); },true);
function confirmDialog(title,text,action,label='Confirm'){dialog(title,`<p>${esc(text)}</p>`,()=>{const result=action();if(result&&typeof result.then==='function')return result.then(value=>{if(value!==false)closeDialog(true);});if(result!==false)closeDialog(true);},{saveLabel:label});}
// A reverse move keeps the existing task family and its destination room.
function mainTaskMoveBlocker(b,t){
 if(!t?.side)return 'This task is no longer in Side Tasks.';
 if(t.room&&!b.rooms.some(r=>r.id===t.room&&!r.archived))return 'Choose an available room before moving this task to Main Tasks.';
 const family=[t,...t.children],sharedIds=new Set(family.map(item=>item._sharedId||item.id));
 // Legacy households can contain the same raw ID in both collections. A
 // reverse move must not overwrite a main task or change an imported local ID.
 const collision='This task has a conflicting household task ID. Its saved data is unchanged.';
 if(sharedIds.size!==family.length||family.some(item=>item._sharedId&&item._sharedId!==item.id)||b.tasks.some(other=>!other.side&&[other,...other.children].some(item=>sharedIds.has(item._sharedId||item.id))))return collision;
 const state=b.features.browserSync,prior=state?.native?.tasks?.find(item=>item.id===t.id&&!item.side);
 // Permit an immediate reversal of our own not-yet-synced forward move,
 // but protect main rows that exist in the shared baseline even if hidden locally.
 const priorIds=new Set(prior?[prior,...prior.children].map(item=>item._sharedId||item.id):[]);
 if((state?.base?.tasks||[]).some(row=>sharedIds.has(row.id)&&!priorIds.has(row.id)))return collision;
 return '';
}
function moveToMainTask(el){
 const id=el.dataset.id,t=task(id),blocked=mainTaskMoveBlocker(board,t);
 if(blocked){notice(blocked);return;}
 const destination=t.room?(room(t.room)?.name||'Room')+' Tasks':'the Homeless task list';
 confirmDialog('Move to main task?',`Move “${t.title}” out of Side Tasks and into ${destination}? Its room, subtasks and history stay attached.`,()=>{
  const ok=change(b=>{const moved=b.tasks.find(x=>x.id===id),blocked=mainTaskMoveBlocker(b,moved);if(blocked)throw Error(blocked);moved.side=false;moved.sideKind='organisation';});
  if(ok)notice('Moved to Main Tasks');return ok;
 },'Move');
}
function taskEditorTabs(selected){
 const entries=[['task','Add Task'],['saved','Add Saved Task'],...(route==='library'?[['scheduled','Add Occasional Task']]:[])];
 return `<div class="tabs add-task-tabs" role="tablist" aria-label="Choose how to add a task">${entries.map(([id,label])=>button(esc(label),'task-editor-tab',id,id===selected?'active':'',`role="tab" aria-selected="${id===selected}"`)).join('')}</div>`;
}
let photoImportState=null;
let giftOrderImportState=null;
function parsePhotoTaskLines(text){
 const groups=[],stack=[];
 for(const raw of String(text||'').replace(/\r/g,'').split('\n')){
  const line=raw.replace(/\t/g,'  '),indent=line.match(/^ */)[0].length;
  const title=line.trim().replace(/^(?:(?:[-*•●▪◦‣])\s*|\d{1,3}[.)]\s*|\[\s*[xX ]?\s*\]\s*)/,'').trim();
  if(!title)continue;
  if(title.length>500)throw Error('Keep each task name under 500 characters.');
  if(!stack.length&&indent)throw Error('Start with an unindented parent task.');
  while(stack.length&&indent<=stack.at(-1).indent)stack.pop();
  if(!indent){const group={title,children:[]};groups.push(group);stack.push({indent,id:'',group});continue;}
  if(!stack.length)throw Error('Add an unindented parent before its subtasks.');
  const parent=stack.at(-1),id=M.uid();
  parent.group.children.push({id,title,parentId:parent.id});
  stack.push({indent,id,group:parent.group});
  if(stack.length>12)throw Error('Use fewer levels of indentation.');
 }
 if(groups.reduce((n,g)=>n+1+g.children.length,0)>300)throw Error('Import up to 300 tasks and subtasks at a time.');
 return groups;
}
function photoTaskPreview(text){
 try{
  const groups=parsePhotoTaskLines(text);
  const renderChildren=(g,parent='')=>g.children.filter(c=>c.parentId===parent).map(c=>'<li>'+esc(c.title)+(g.children.some(x=>x.parentId===c.id)?'<ul>'+renderChildren(g,c.id)+'</ul>':'')+'</li>').join('');
  return groups.length?'<p class="small">'+groups.length+' main tasks · '+groups.reduce((n,g)=>n+g.children.length,0)+' subtasks</p><ul>'+groups.map(g=>'<li>'+esc(g.title)+(g.children.length?'<ul>'+renderChildren(g)+'</ul>':'')+'</li>').join('')+'</ul>':'<p class="small">No tasks yet.</p>';
 }catch(e){return '<p class="error">'+esc(e.message)+'</p>';}
}
function updatePhotoTaskPreview(){
 const area=editor.querySelector('[name="taskLines"]'),preview=editor.querySelector('#photo-task-tree');
 if(area&&preview)preview.innerHTML=photoTaskPreview(area.value);
}
function openPhotoTaskImport(){
 const defaultRoom=['room','focus','clearway','doing-focus'].includes(route)?roomId:rooms()[0]?.id||'';
 const side=route==='side'||route==='room'&&tab==='side';
 const state={file:null,read:false,url:'',needsDone:route==='doing'&&doingTab==='attention'};photoImportState=state;
 const roomOptions=[['','No room'],...rooms().map(r=>[r.id,r.name])];
 const body=`<div class="photo-task-import"><p class="small">Choose a clear photo of your list. Text is read on this device; the photo is not uploaded. The OCR reader and English data download on first use.</p><label class="field">Take or choose a photo<input id="photo-task-file" type="file" accept="image/*"></label><img id="photo-task-preview" class="photo-task-preview" alt="Selected task list photo" hidden><div class="row">${button('Read text from photo','photo-task-read','','ghost')}</div><p id="photo-task-status" class="small" role="status" aria-live="polite">Choose a photo, then read the text.</p>${area('Detected tasks — indent subtasks with spaces','taskLines','')}<div class="columns">${select('Room','importRoom',roomOptions,defaultRoom)}</div>${check('Add to Doing Now','importDoing',route==='doing'&&doingTab==='doing')+check('Add to Needs Done','importNeedsDone',state.needsDone)}${check('Add to Side tasks','importSide',side)}<p class="small">Review the text and hierarchy. Use two spaces before a subtask and more spaces for nested subtasks. Matching unfinished main tasks and their imported subtasks are skipped together.</p><h3>Review task structure</h3><div id="photo-task-tree" class="photo-task-tree" aria-live="polite"></div></div>`;
 dialog('Add tasks from a photo',body,fd=>{
  if(!state.read)throw Error('Read the text from your photo before adding tasks.');
  if(pendingExternal)throw Error('Tasks changed. Reopen the import before saving.');
  const groups=parsePhotoTaskLines(fd.get('taskLines'));
  if(!groups.length)throw Error('No task names to add. Check the detected text first.');
  const targetRoom=String(fd.get('importRoom')||''),doing=fd.has('importDoing'),isSide=fd.has('importSide');
  if(targetRoom&&!board.rooms.some(r=>r.id===targetRoom&&!r.archived))throw Error('Choose an available room.');
  let added=0,skipped=0,childrenAdded=0;
  const saved=change(b=>{for(const group of groups){
   if(L.hasActiveDuplicate(b,group.title,targetRoom,isSide)){skipped++;continue;}
   const draft=M.task({title:group.title,room:targetRoom,doing:doing&&!isSide,needsDone:fd.has('importNeedsDone'),side:isSide,sideKind:sideTab==='all'?'organisation':sideTab,children:group.children.map(c=>M.child(c)),wasParent:group.children.length>0});
   L.prepareNewTask(b,draft);M.add(b,draft);added++;childrenAdded+=draft.children.length;
  }});
  if(!saved)return false;
  closeDialog(true);photoImportState=null;notice(`${added} task${added===1?'':'s'} added · ${childrenAdded} subtasks${skipped?`; ${skipped} duplicate${skipped===1?' was':'s were'} skipped`:''}.`);
 },{saveLabel:'Add tasks'});
 dialogCleanup=()=>{if(state.url)URL.revokeObjectURL(state.url);if(photoImportState===state)photoImportState=null;};
 editor.querySelector('[name="taskLines"]')?.addEventListener('input',updatePhotoTaskPreview);updatePhotoTaskPreview();
 editor.querySelector('#photo-task-file')?.addEventListener('change',e=>{const file=e.target.files?.[0],preview=editor.querySelector('#photo-task-preview'),taskLines=editor.querySelector('[name="taskLines"]');state.read=false;state.file=file||null;if(state.url)URL.revokeObjectURL(state.url);state.url='';if(taskLines)taskLines.value='';updatePhotoTaskPreview();if(preview){preview.hidden=!file;preview.removeAttribute('src');if(file){state.url=URL.createObjectURL(file);preview.src=state.url;}}const status=editor.querySelector('#photo-task-status');if(status)status.textContent=file?'Photo ready. Select “Read text from photo”.':'Choose a photo, then read the text.';});
}
async function readPhotoTaskList(){
 const state=photoImportState,input=editor.querySelector('#photo-task-file'),status=editor.querySelector('#photo-task-status'),areaField=editor.querySelector('[name="taskLines"]'),buttonEl=editor.querySelector('[data-action="photo-task-read"]');
 const say=text=>{if(status)status.textContent=text};
 if(!state)return;
 const file=input?.files?.[0];if(!file){say('Take a photo or choose an image first.');return;}
 if(!/^image\/(?:jpeg|png|webp|heic|heif|gif|bmp|tiff?)$/i.test(file.type||'')){say('Choose a photo in JPEG, PNG, WebP or HEIC format.');return;}
 if(file.size>15*1024*1024){say('Choose a photo smaller than 15 MB.');return;}
 if(!window.TidyPhotoTaskOCR){say('The on-device text reader is unavailable.');return;}
 state.file=file;state.read=false;if(buttonEl)buttonEl.disabled=true;
 try{
  say('Loading the on-device text reader…');
  const text=await window.TidyPhotoTaskOCR.read(file,msg=>say(msg),{preserveIndent:true});
  if(photoImportState!==state||state.file!==file)return;
  const lines=String(text||'').replace(/\r/g,'').split('\n').filter(line=>line.trim());
  if(!lines.length)throw Error('No text was detected. Try a clearer, brighter photo.');
  if(areaField)areaField.value=lines.join('\n');state.read=true;updatePhotoTaskPreview();say(`${lines.length} line${lines.length===1?'':'s'} read. Check and edit them before adding.`);
 }catch(error){const fileMode=location.protocol==='file:';say(fileMode?'Photo reading needs the app opened from localhost or its HTTPS address; this file:// copy blocks the OCR worker.':(error.message||'Could not read this photo. Try another image.'));}
 finally{if(buttonEl)buttonEl.disabled=false;}
}
// Suggestions are plain tappable rows immediately below the title input.
// Matching and choosing reusable drafts are read-only; an explicit Do Later selection adds its existing ID to Doing Now.
function hideTaskTitleSuggestions({dismiss=false}={}){
 const state=taskTitleSuggestionState;
 if(!state)return;
 const input=editor.querySelector('#modal-form [name="title"]');
 if(dismiss&&input)state.dismissedTitle=String(input.value||'').trim();
 state.matches=[];
 const host=editor.querySelector('[data-task-title-suggestion]');
 if(host){if(typeof host.hidePopover==='function'&&host.matches(':popover-open'))host.hidePopover();host.innerHTML='';host.removeAttribute('style');}
 if(input)input.setAttribute('aria-expanded','false');
 clearTimeout(taskTitleSuggestionTimer);
}
function renderTaskTitleSuggestion(){
 const state=taskTitleSuggestionState;if(!state||!editor.open||state.applying)return;
 const input=editor.querySelector('#modal-form [name="title"]'),host=editor.querySelector('[data-task-title-suggestion]');
 if(!input||!host||!input.closest('.task-title-autocomplete')?.contains(document.activeElement))return;
 const value=String(input.value||'').trim();
 if(!value||state.dismissedTitle===value||state.appliedTitle===value){hideTaskTitleSuggestions();return;}
 const selectedRoom=editor.querySelector('#modal-form [name="room"]')?.value||'';
 const isSide=editor.querySelector('#modal-form [name="side"]')?.checked;
 let matches=L?.autocompleteSavedTasks?.(board,value,selectedRoom,6,isSide?null:M)||[];
 if(!isSide&&!state.focusSession&&L?.librarySearchMatches){
  const found=L.librarySearchMatches(board,value,selectedRoom,{allRooms:true});
  const active=matches.filter(t=>t.sourceType==='do-later'||t.sourceType==='task'&&!t.done);
  matches=[...found.saved,...active,...(!found.saved.length?found.recent:[])].sort((a,b)=>Number(b.sameRoom)-Number(a.sameRoom)||b.autocompleteRank-a.autocompleteRank||Number(b.sourceType==='do-later')-Number(a.sourceType==='do-later')).slice(0,6);
 }
 // Existing occurrences have priority over reusable drafts in Room Focus.
 // Only tasks that can actually be selected in this room are offered.
 if(state.focusSession){
  const focus=Q.get();
  if(route!=='focus'||focus!==state.focusSession||selectedRoom!==focus.room){hideTaskTitleSuggestions();return;}
  const eligible=Object.values(CQ.eligible(board,focus.room,M.date())).flat();
  const existing=L.autocompleteSavedTasks({...board,tasks:eligible.map(t=>({...t,side:false})),features:{...board.features,templates:[]}},value,selectedRoom,6,null).map(t=>({...t,sourceType:'focus-existing'}));
  matches=[...existing,...matches.filter(t=>t.sourceType==='template'&&t.room===selectedRoom&&!existing.some(x=>x.title.toLowerCase()===t.title.toLowerCase()))].slice(0,6);
 }
 state.matches=matches;
 input.setAttribute('aria-expanded',matches.length?'true':'false');
 if(!matches.length){hideTaskTitleSuggestions();return;}
 host.innerHTML=`<ul class="task-autocomplete-list" aria-label="Matching task names">${matches.map(item=>`<li>${button(`<span class="task-autocomplete-name">${esc(item.title)}</span><span class="task-autocomplete-room">${esc(item.roomName)} · ${item.sourceType==='focus-existing'?'Existing task · Select for Focus':item.sourceType==='do-later'?'Do Later · Add to Doing Now':item.sourceType==='template'?'In library':item.sourceType==='recent-completed'?'Recently completed · not in library':'Existing task'}</span>`,'task-title-suggestion-use',item.id,'task-autocomplete-choice',`data-source-type="${esc(item.sourceType)}" aria-label="${item.sourceType==='focus-existing'?'Select for Focus:':item.sourceType==='do-later'?'Add to Doing Now:':'Use'} ${esc(item.title)} from ${esc(item.roomName)}"`)}</li>`).join('')}</ul>`;
 positionTaskTitleSuggestions(true);
}
function positionTaskTitleSuggestions(reveal=false){
 const input=editor.querySelector('#modal-form [name="title"]'),host=editor.querySelector('[data-task-title-suggestion]');
 if(!editor.open||!input||!host?.firstElementChild)return;
 const viewport=window.visualViewport,top=viewport?.offsetTop||0,bottom=Math.min(window.innerHeight,top+(viewport?.height||window.innerHeight));
 let rect=input.getBoundingClientRect();
 // With the on-screen keyboard open, move the input just enough to expose
 // the first tappable suggestion, rather than requiring a manual scroll.
 if(reveal&&bottom-rect.bottom<88&&document.activeElement===input){
  editor.scrollTop+=Math.min(Math.max(0,88-(bottom-rect.bottom)),Math.max(0,rect.top-top-64));
  rect=input.getBoundingClientRect();
 }
 const wrap=input.closest('.task-title-autocomplete').getBoundingClientRect();
 const available=Math.max(0,Math.floor(bottom-rect.bottom-6));
 const native=typeof host.showPopover==='function';
 if(native){
  host.setAttribute('popover','manual');
  if(!host.matches(':popover-open'))host.showPopover();
  Object.assign(host.style,{position:'fixed',top:rect.bottom+'px',left:rect.left+'px',width:rect.width+'px',right:'auto',bottom:'auto'});
 }else{
  host.removeAttribute('popover');
  Object.assign(host.style,{position:'absolute',top:(rect.bottom-wrap.top)+'px',left:(rect.left-wrap.left)+'px',width:rect.width+'px',right:'auto',bottom:'auto'});
 }
 host.style.setProperty('--suggestion-height',Math.min(260,available)+'px');
 host.style.setProperty('--suggestion-top',Math.max(0,rect.bottom)+'px');
 if(available<44||rect.bottom<top||rect.top>=bottom){host.style.visibility='hidden';return;}
 host.style.visibility='visible';
}
function focusTaskTitleInput(){editor.querySelector('#modal-form [name="title"]')?.focus({preventScroll:true});}
// Copy reusable values into existing controls only. Never open More options
// or Add subtask automatically; Kayleigh can expand either to review them.
function copyReusableTaskSettingsToForm(draft){
 const values={title:draft.title,children:draft.children.map(child=>child.title).join('\n'),tools:draft.tools,notes:draft.notes,estimate:String(Number(draft.estimate||0)%60),estimateHours:String(Math.floor(Number(draft.estimate||0)/60)),priority:String(draft.priority),effort:draft.effort,messImpact:draft.messImpact,tags:draft.tags.join(', '),taskType:draft.taskType};
 for(const [name,value] of Object.entries(values)){
  const field=editor.querySelector(`#modal-form [name="${name}"]`);
  if(field)field.value=value;
 }
}
function useTaskTitleSuggestion(el){
 const state=taskTitleSuggestionState;
 const match=state?.matches?.find(row=>row.id===el?.dataset?.id&&row.sourceType===el?.dataset?.sourceType);
 if(!match)return;
 if(match.sourceType==='focus-existing'){
  const focus=state.focusSession;
  if(!focus||route!=='focus'||Q.get()!==focus||roomId!==focus.room||pendingExternal){notice('Focus or tasks changed. Reopen Add Task.');return;}
  const current=board.tasks.find(t=>t.id===match.id);
  if(!current||current.room!==focus.room||current.done||current.archived){notice('That task is no longer available.');return;}
  closeDialog(true);
  Q.selectExisting(match.id,focus);
  return;
 }
 if(match.sourceType==='do-later'){
  if(editor.querySelector('#modal-form [name="side"]')?.checked)return;
  if(route==='doing'&&doingTab==='attention'){if(change(b=>{const t=b.tasks.find(x=>x.id===match.id);if(!t||t.done||t.archived)throw Error('Task no longer available.');t.needsDone=true;})){closeDialog(true);notice('Added to Needs Done');}}else if(change(b=>L.selectDoLaterTask(b,match.id,M))){closeDialog(true);notice('Added to Doing Now');}
  return;
 }
 const draft=L?.draftFromSavedTask?.(match);if(!draft)return;
 state.applying=true;
 copyReusableTaskSettingsToForm(draft);
 state.selectedTemplateId=match.sourceType==='template'?match.id:'';
 state.selectedRecentId=match.sourceType==='recent-completed'?match.id:'';
 const libraryCheck=editor.querySelector('#modal-form [name="addToLibrary"]');
 if(libraryCheck){libraryCheck.closest('label')?.classList.toggle('add-to-library-highlight',!!state.selectedRecentId);if(state.selectedTemplateId)libraryCheck.checked=false;}
 state.appliedTitle=draft.title;
 state.dismissedTitle='';
 hideTaskTitleSuggestions();
 const title=editor.querySelector('#modal-form [name="title"]');
 if(title)title.dispatchEvent(new Event('input',{bubbles:true}));
 state.applying=false;
 focusTaskTitleInput();
}
function dismissTaskTitleSuggestion(){hideTaskTitleSuggestions({dismiss:true});focusTaskTitleInput();}
function taskEditor(original=null,template=false,mode='task',recentMatch=null,defaultRoom=null){
 const creating=!original&&!template,newReusable=template&&!original;
 if(creating&&mode==='scheduled'){if(route==='library')occasionalEditor();else{closeDialog(true);navigate('library',null,'occasional');}return;}
 const quick=creating&&mode==='task'&&['room','doing'].includes(route);
 const suggestSavedTasks=creating&&mode==='task';
 const t=M.clone(original||M.task({room:defaultRoom??recentMatch?.room??(['room','focus','clearway','doing-focus'].includes(route)?roomId:rooms()[0]?.id||''),doing:(route==='doing'&&doingTab==='doing')||route==='doing-focus',needsDone:route==='doing'&&doingTab==='attention',side:route==='side'||route==='room'&&tab==='side',sideKind:sideTab==='all'?'organisation':sideTab}));
 const applyTarget=original&&!template?M.clone(L.editableLinkedTemplate(board,t)):null;
 const heading=template?(t.title?'Edit reusable task':'Add reusable task'):(t.title?'Edit task':'Add task');
 const tabBar=creating?taskEditorTabs(mode):'';
 if(creating&&mode==='saved'){
  const available=F().templates.filter(saved=>!F().hiddenTemplates.includes(saved.id));
  const savedList=available.length?available.map(saved=>card(`<div class="row spread"><strong>${esc(saved.title)}</strong>${button('Choose','activate-template',saved.id,'ghost',`aria-label="Choose ${esc(saved.title)}"`)}</div>`)).join(''):'<p class="empty">No saved tasks yet. Create one under More → Task Library.</p>';
  dialog('Add task',tabBar+savedList);
  return;
 }
 const selectedTools=t.tools.split('\n').map(x=>x.trim()).filter(Boolean);
 const scheduled=creating&&mode==='scheduled';
 const scheduleFields=scheduled||newReusable?`<div class="schedule-entry"><div class="columns">${field(newReusable?'Repeat every (optional)':'Repeat every','repeatValue',newReusable?'':1,'number',`${scheduled?'required ':''}min="1" max="3650" step="1"`)}${select('Unit','repeatUnit',[['days','Days'],['weeks','Weeks'],['months','Months']],'weeks')}</div>${scheduled?field('First due date (optional)','firstDue','','date')+'<p class="small">Without a first due date, the calendar preview starts after the first interval.</p>':'<p class="small">Leave the interval blank for as needed. Repeat frequency is a recommendation, not a schedule.</p>'}</div>`:'';
 const titleField=field('Task name','title',t.title,'text',suggestSavedTasks?'required maxlength="500" autocomplete="off" aria-expanded="false" aria-controls="task-title-autocomplete-list"':'required maxlength="500"');
 const core=tabBar+(suggestSavedTasks?`<div class="task-title-autocomplete">${titleField}<div id="task-title-autocomplete-list" data-task-title-suggestion></div></div>`:titleField)+(quick&&route==='room'?'<div hidden>':'')+select('Room','room',[['','No room (Homeless)'],...rooms().map(r=>[r.id,r.name])],t.room)+(quick&&route==='room'?'</div>':'')+select('Mess impact','messImpact',['none','tiny','small','normal','big'].map(x=>[x,x]),t.messImpact)+`<div ${quick?'hidden style="display:none"':''} class="add-task-options" role="group" aria-label="Task location and priority">${check('Add to Doing Now','doing',t.doing)}${check('Needs Done','needsDone',t.needsDone===true)}${check('Side task','side',t.side)}</div>`+(quick?area('Subtasks — one per line','children',t.children.map(c=>c.title).join('\n')):detail('Add subtask',area('Subtasks — one per line','children',t.children.map(c=>c.title).join('\n'))))+(quick?field('Estimated time','estimate',t.estimate,'number','min="0" max="100000" step="any"'):'')+scheduleFields+(creating&&mode==='task'?check('Add to library','addToLibrary',false):'');
 const commonTools=F().tools.map(tool=>check(tool,'tool',selectedTools.includes(tool),`value="${esc(tool)}"`)).join('');
 const warningSettings=detail('Warning indicator · optional',`${check('Show a warning for this task','warningEnabled',t.warningEnabled)}<p class="small">Green stays on Home only. Due warnings also appear in the top bar and follow the task through household sync.</p><div class="columns">${field('First due date','warningFirstDue',t.warningFirstDue,'date')}${field('Repeat after completion (days; 0 = do not repeat)','warningRepeatDays',Number(t.warningRepeatDays)||0,'number','min="0" max="3650" step="1"')}</div><p class="small">Completion clears the warning. Set a repeat interval to make it due again after that many days; 0 leaves it clear until you set a new due date.</p><div class="warning-stage-fields"><strong>Escalate after due · days overdue</strong><div class="columns">${field('Amber','warningAmberDays',Number(t.warningAmberDays)||1,'number','min="1" max="3650" step="1"')}${field('Red','warningRedDays',Number(t.warningRedDays)||2,'number','min="2" max="3650" step="1"')}${field('Flashing red','warningFlashingDays',Number(t.warningFlashingDays)||3,'number','min="3" max="3650" step="1"')}</div></div>`);
 const more=detail('More options',check('Remind me when I open the app','openingReminder',t.openingReminder===true)+'<p class="small">Reminds on opening until completed, at most every 30 minutes.</p>'+area('Tools — one per line','tools',t.tools)+field('Custom tool (optional)','customTool','')+check('Add to Tools List','saveCustomTool')+(commonTools?detail('Common Tools',`<div class="compact-tools">${commonTools}</div>`):'')+area('Notes','notes',t.notes)+`<div class="columns">${quick?'':field('Estimated time','estimate',t.estimate,'number','min="0" max="100000" step="any"')}${field('Priority (1 highest, 5 lowest)','priority',t.priority,'number','min="1" max="5"')}</div>`+field('Physical effort','effort',t.effort)+field('Check interval (days; 0 = as needed)','checkDays',Number(t.checkDays)||0,'number','min="0" max="3650" step="1"')+select('How to suggest','conditionMode', [['as-needed','As needed'],['check','Reminder to check'],['condition','Inspect condition before doing']],t.conditionMode||'as-needed')+`<div class="memory-suggestion-setting">${check('Show in “What should I do?” suggestions','showInSuggestions',t.showInSuggestions!==false)}<p class="small">Shared with everyone in this household.</p></div><div class="columns">${field('Priority ranking weight','rankPriorityWeight',t.rankPriorityWeight??1,'number','min="0" max="10" step="0.25"')}${field('Last-done ranking weight','rankRecencyWeight',t.rankRecencyWeight??1,'number','min="0" max="10" step="0.25"')}${field('Mess ranking weight','rankMessWeight',t.rankMessWeight??1,'number','min="0" max="10" step="0.25"')}</div>`+warningSettings+area('Search tags (comma or line separated)','tags',(Array.isArray(t.tags)?t.tags:[]).join(', '))+select('Task type','taskType',[['cleaning','Cleaning'],['organising','Organising'],['maintenance','Maintenance'],['other','Other'],...(!['cleaning','organising','maintenance','other'].includes(t.taskType)?[[t.taskType,t.taskType]]:[])],t.taskType||'cleaning')+(!creating||template?'<div hidden>'+field('Legacy due date','dueDate',t.dueDate,'date')+'</div>':'')+assigneeField(t)+field('Area','area',t.area)+select('Side task tab','sideKind',sideChoices().filter(([id])=>id!=='all'),t.sideKind)+`<label class="field">Attach image<input type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif"></label><p class="small">Task photos are shared with your household when connected. Maximum 2 MB per image.</p>${t.image?`<img class="attachment" src="${safeImage(t.image)}" alt="Current attachment">${check('Remove image','removeImage')}`:''}${M.repeat(t)?'<p class="small">Existing repeat frequency is preserved for recommendations.</p>':''}`);
 const careShortcut=creating&&mode==='task'&&route==='doing'&&doingTab==='doing'?`<div class="row">${!(CARE.catTask(board)?.doing&&!CARE.catTask(board)?.done)?button('＋ Cat Tray to Doing Now','doing-add-cat-tray','cat','ghost'):''}${button('Choose existing tasks','choose-doing-all','','ghost')}</div>`:'';
 dialog(heading,(original?taskEditUndoButton(t.id,template):'')+careShortcut+core+libraryApplyCheckbox(applyTarget),async(fd)=>{
  const names=String(fd.get('children')||'').split('\n').map(x=>x.trim()).filter(Boolean);
  const updated=M.reconcileChildren(t.children,names);
  const ids=new Set(updated.map(c=>c.id));updated.forEach(c=>{if(c.parentId&&!ids.has(c.parentId))c.parentId=''});
  let image=fd.get('removeImage')?'':t.image;const file=fd.get('image');
  if(file?.size){if(file.size>2*1024*1024)throw Error('Choose an image smaller than 2 MB.');if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type))throw Error('Choose a PNG, JPEG, WebP or GIF image.');image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Image could not be read.'));reader.readAsDataURL(file);});}
  const assignedUserId=String(fd.get('assignedUserId')||''),assigned=window.TidySharing?.people()?.find(p=>p.id===assignedUserId)?.name||(fd.has('assigned')?String(fd.get('assigned')||''):assignedUserId===t.assignedUserId?t.assigned:'');
  const customTool=String(fd.get('customTool')||'').trim();
  if(fd.has('saveCustomTool')&&!customTool)throw Error('Enter a custom tool before adding it to your Tools List.');
  const checkDays=Number(fd.get('checkDays')||0);if(!Number.isInteger(checkDays)||checkDays<0||checkDays>3650)throw Error('Check interval must be a whole number from 0 to 3650.');
  const warningEnabled=fd.has('warningEnabled'),warningFirstDue=String(fd.get('warningFirstDue')||''),warningRepeatDays=Number(fd.get('warningRepeatDays')||0),warningAmberDays=Number(fd.get('warningAmberDays')||1),warningRedDays=Number(fd.get('warningRedDays')||2),warningFlashingDays=Number(fd.get('warningFlashingDays')||3);
  if(warningEnabled){if(!CW?.validDay(warningFirstDue))throw Error('Choose a valid first due date for the warning.');if(!Number.isInteger(warningRepeatDays)||warningRepeatDays<0||warningRepeatDays>3650)throw Error('Warning repeat interval must be 0 to 3650 whole days.');if(!Number.isInteger(warningAmberDays)||!Number.isInteger(warningRedDays)||!Number.isInteger(warningFlashingDays)||warningAmberDays<1||warningRedDays<=warningAmberDays||warningFlashingDays<=warningRedDays||warningFlashingDays>3650)throw Error('Warning stages must be in order: Amber, Red, then Flashing Red.');}
  const tags=[...new Set(String(fd.get('tags')||'').split(/[,\n]/).map(x=>x.trim()).filter(Boolean))].slice(0,30);
  const weights=['rankPriorityWeight','rankRecencyWeight','rankMessWeight'].map(k=>Number(fd.get(k)??1));if(weights.some(w=>!Number.isFinite(w)||w<0||w>10))throw Error('Ranking weights must be from 0 to 10.');
  const saved={...t,checkDays,conditionMode:String(fd.get('conditionMode')||'as-needed'),showInSuggestions:fd.has('showInSuggestions'),rankPriorityWeight:weights[0],rankRecencyWeight:weights[1],rankMessWeight:weights[2],tags,taskType:String(fd.get('taskType')||'cleaning'),title:String(fd.get('title')||'').trim(),room:String(fd.get('room')||''),doing:fd.has('doing'),attention:t.attention,needsDone:!template&&fd.has('needsDone'),side:fd.has('side'),children:updated,tools:[...new Set([...String(fd.get('tools')||'').split('\n'),...fd.getAll('tool'),customTool].map(x=>x.trim()).filter(Boolean))].join('\n'),notes:String(fd.get('notes')||''),estimate:(TIME.durationMinutes(fd.get('estimateHours'),fd.get('estimate'),100000)??0),priority:Number(fd.get('priority')),effort:String(fd.get('effort')||''),dueDate:String(fd.get('dueDate')||''),messImpact:String(fd.get('messImpact')||''),assigned,assignedUserId,area:String(fd.get('area')||''),sideKind:String(fd.get('sideKind')||''),image,touched:t.touched||!!t.generatedFrom,wasParent:t.wasParent||updated.length>0};
  if(file?.size||fd.get('removeImage'))saved.imageShared=true;
  saved.openingReminder=fd.has('openingReminder');saved.warningEnabled=warningEnabled;saved.warningFirstDue=warningFirstDue;saved.warningRepeatDays=warningRepeatDays;saved.warningAmberDays=warningAmberDays;saved.warningRedDays=warningRedDays;saved.warningFlashingDays=warningFlashingDays;
  if(warningFirstDue!==String(t.warningFirstDue||'')){saved.warningLastCompletedAt='';saved.warningNextDue='';}
  else if(Number(t.warningRepeatDays)!==warningRepeatDays&&t.warningLastCompletedAt){saved.warningNextDue=warningRepeatDays?CW.addDays(String(t.warningLastCompletedAt).slice(0,10),warningRepeatDays):'';}
  if(scheduled||(newReusable&&String(fd.get('repeatValue')||'').trim()!=='')){
   const raw=String(fd.get('repeatValue')||''),value=Number(raw),unit=String(fd.get('repeatUnit')||'');
   if(!/^\d+$/.test(raw)||!Number.isInteger(value)||value<1||value>3650||!['days','weeks','months'].includes(unit))throw Error('Choose a valid repeat interval.');
   const firstDue=scheduled?String(fd.get('firstDue')||''):'';
   if(firstDue&&(!/^\d{4}-\d{2}-\d{2}$/.test(firstDue)||!Number.isFinite(Date.parse(firstDue+'T12:00:00Z'))||new Date(firstDue+'T12:00:00Z').toISOString().slice(0,10)!==firstDue))throw Error('Enter a valid first due date.');
   saved.repeatDays=unit==='months'?0:value*(unit==='weeks'?7:1);
   saved.repeatMonths=unit==='months'?value:0;
   saved.nextDue=firstDue;saved.calendarEnabled=false;
  }
  if(!saved.title)throw Error('Enter a task name.');
  if(board.features.browserSync&&original&&t.side!==saved.side)throw Error('Moving a shared task between Tasks and Side tasks is for a later stage. Keep its category to preserve the shared identity.');
   const apply=fd.has('applyToLibrary');if(apply&&!confirmLibraryEdit(t,saved,applyTarget))return;
   const focusSelection=creating&&taskTitleSuggestionState?.focusSession;
   if(change(b=>{
   const editBefore=original&&(template?b.features.templates:b.tasks).find(x=>x.id===t.id),editOrder=b.doingOrder.slice();
   if(original&&(!editBefore||JSON.stringify(editBefore)!==JSON.stringify(t)||(typeof pendingExternal!=='undefined'&&pendingExternal)))throw Error('Task changed. Reopen the editor before saving.');
   if(creating&&!template)L.prepareNewTask(b,saved,taskTitleSuggestionState?.selectedTemplateId||'');
   if(template){const at=b.features.templates.findIndex(x=>x.id===t.id);const duplicate=L?.duplicateSaved(b,saved,t.id);if(duplicate&&(at<0||saved.title!==t.title||saved.room!==t.room||saved.side!==t.side))throw Error('A saved task with that name already exists in this room. Merge the existing entries instead.');if(at>=0)b.features.templates[at]=saved;else b.features.templates.unshift(saved);}
   else{const at=b.tasks.findIndex(x=>x.id===t.id);if(at<0)M.add(b,saved);else b.tasks[at]=saved;const order=b.doingOrder.filter(x=>x!==saved.id);b.doingOrder=saved.doing?(t.doing&&at>=0?b.doingOrder:[saved.id,...order]):order;}
   if(editBefore)M.recordTaskEdit(b,editBefore,saved,template,Date.now(),editOrder);
   if(apply)L.applyLibraryEdit(b,t,saved,applyTarget,M);
   if(creating&&!template&&fd.has('addToLibrary'))L.saveAddedToLibrary(b,saved.id,taskTitleSuggestionState?.selectedRecentId||'',M);
   if(fd.has('saveCustomTool')&&!b.features.tools.some(tool=>tool.toLowerCase()===customTool.toLowerCase()))b.features.tools.push(customTool);
  })){
   closeDialog(true);notice(apply?'Task and reusable definition saved':'Task saved');
   const inMatchingFocus=focusSelection&&((route==='focus'&&focusSelection.scope==='room'&&saved.room===focusSelection.room)||(route==='doing-focus'&&focusSelection.scope==='doing'&&saved.doing));
   if(inMatchingFocus&&Q.get()===focusSelection)Q.selectExisting(saved.id,focusSelection);
  }
  },{saveLabel:creating?'Add task':'Save',afterSave:quick?'<div hidden>'+more+'</div>':more});
 if(suggestSavedTasks){const activeFocus=Q?.get(),focusCtx=((route==='focus'&&activeFocus?.scope==='room')||(route==='doing-focus'&&activeFocus?.scope==='doing'))&&['pick','plan'].includes(activeFocus.phase)?{focusSession:activeFocus}:{};taskTitleSuggestionState={matches:[],dismissedTitle:'',appliedTitle:'',applying:false,...focusCtx};
  if(recentMatch){taskTitleSuggestionState.matches=[recentMatch];useTaskTitleSuggestion({dataset:{id:recentMatch.id,sourceType:recentMatch.sourceType}});}
 }
}

function libraryApplyCheckbox(target){
 return target?'<div class="card">'+check('Apply changes to library task','applyToLibrary',false)+'<p class="small">Updates the reusable definition for future uses. Room, Doing Now, assignment, reminders and schedule stay separate.</p></div>':'';
}
function confirmLibraryEdit(before,after,expected){
 const plan=L.planApplyLibraryEdit(board,before,after,expected,M);
 if(!plan.fields.length)throw Error('No reusable changes to apply. Untick Apply changes to library task to save this room copy only.');
 return window.confirm('Update saved library task “'+plan.before.title+'”?\n\nThis also changes the reusable definition for future uses, not existing room copies. Completion history, points and timers remain unchanged.\n\nChanged reusable fields: '+plan.fields.join(', ')+'.\n\nConfirm to save both, or Cancel to keep editing.');
}
function taskEditUndoButton(id,template=false){
 const entry=M.taskEditUndoEntry(board,id,template);return entry?button('Undo last edit','undo-task-edit',id,'ghost','data-template="'+(template?'true':'false')+'" data-edit-token="'+esc(entry.token)+'"'):'';
}
function editTaskMessImpact(id){
 const t=task(id);if(!t)return;
 const choices=['none','tiny','small','normal','big'],previous=t.messImpact;
 const labels=choices.map(x=>[x,x[0].toUpperCase()+x.slice(1)]);
 dialog('Mess impact · '+t.title,select('Mess impact','messImpact',labels,previous),fd=>{
  const value=String(fd.get('messImpact')||'');
  if(!choices.includes(value))throw Error('Choose a valid mess impact.');
  const latest=task(id);
  if(!latest||latest.messImpact!==previous)throw Error('The task changed. Open its mess impact again.');
  if(value===previous){closeDialog(true);return;}
  if(change(b=>{const current=b.tasks.find(x=>x.id===id);if(!current||current.messImpact!==previous)throw Error('The task changed. Nothing was saved.');const before=M.clone(current);current.messImpact=value;M.recordTaskEdit(b,before,current);})){
   closeDialog(true);notice('Mess impact updated.');
  }
 },{saveLabel:'Save mess impact'});
}
function assigneeField(t){const people=window.TidySharing?.people()||[];return people.length?select('Assigned to','assignedUserId',[['','Anyone'],...people.map(p=>[p.id,p.name]),...(t.assignedUserId&&!people.some(p=>p.id===t.assignedUserId)?[[t.assignedUserId,t.assigned||'Current assignment']]:[])],t.assignedUserId):field('Assigned to','assigned',t.assigned);}
function childEditor(t,c=null,parent=''){
 if(!t)return;const opened=M.clone(t),original=c?M.clone(c):M.child({parentId:parent}),applyTarget=M.clone(L.editableLinkedTemplate(board,opened));
 dialog(c?'Edit subtask':'Add subtasks',taskEditUndoButton(t.id)+area(c?'Subtask name':'Subtask names — one per line','title',original.title)+area('Tools','tools',original.tools)+area('Notes','notes',original.notes)+field('Estimated time','estimate',original.estimate,'number','min="0" step="any"')+field('Sorting follow-up (optional)','followupTitle',original.followupTitle)+'<p class="small">When this leaf subtask is completed, add the named sorting task to its room. Leave blank for none.</p>'+libraryApplyCheckbox(applyTarget),fd=>{
  const names=String(fd.get('title')).split('\n').map(x=>x.trim()).filter(Boolean);if(!names.length)throw Error('Enter a subtask name.');
  const updated=M.clone(opened),fields={tools:String(fd.get('tools')),notes:String(fd.get('notes')),estimate:(TIME.durationMinutes(fd.get('estimateHours'),fd.get('estimate'),100000)??0),followupTitle:String(fd.get('followupTitle'))};
  if(c){const target=updated.children.find(x=>x.id===c.id);if(!target)throw Error('Subtask is unavailable.');Object.assign(target,fields,{title:names[0]});}
  else updated.children.push(...names.map(title=>M.child({title,parentId:parent,...fields})));
  updated.wasParent=true;
  const apply=fd.has('applyToLibrary');if(apply&&!confirmLibraryEdit(opened,updated,applyTarget))return;
  if(change(b=>{const root=b.tasks.find(x=>x.id===t.id);if(!root||JSON.stringify(root)!==JSON.stringify(opened)||(typeof pendingExternal!=='undefined'&&pendingExternal))throw Error('Task changed. Reopen the editor.');const before=M.clone(root);root.children=updated.children;root.wasParent=true;M.recordTaskEdit(b,before,root);if(apply)L.applyLibraryEdit(b,opened,root,applyTarget,M);})){openTasks.add(t.id);closeDialog(true);render();}
 });
}
function savedChildEditor(id,childId){
 const root=F().templates.find(t=>t.id===id),child=root?.children.find(c=>c.id===childId);
 if(!root||!child||F().hiddenTemplates.includes(id))throw Error('The saved subtask is unavailable.');
 const opened=M.clone(root);
 dialog('Edit saved subtask',taskEditUndoButton(id,true)+field('Subtask name','title',child.title,'text','required maxlength="500"')+area('Tools','tools',child.tools||'')+area('Notes','notes',child.notes||'')+field('Estimated time','estimate',child.estimate||0,'number','min="0" max="100000" step="any"')+field('Sorting follow-up (optional)','followupTitle',child.followupTitle||'')+'<p class="small">Changes affect future uses of this saved task, not existing room copies.</p>',fd=>{
  if(pendingExternal)throw Error('Tasks changed. Reopen the editor.');
  const estimate=TIME.durationMinutes(fd.get('estimateHours'),fd.get('estimate'),100000);
  if(estimate===null)throw Error('Enter a valid estimated time.');
  const values={title:fd.get('title'),tools:fd.get('tools'),notes:fd.get('notes'),estimate,followupTitle:fd.get('followupTitle')};
  if(change(b=>L.editSavedChild(b,id,childId,opened,values,M))){closeDialog(true);notice('Saved subtask updated.');}
 },{saveLabel:'Save subtask'});
}
function pageKey(){return `${route}:${roomId}:${tab}:${doingTab}`;}
function questEstimateMs(item){const minutes=Q?.estimate?.(item,board)??TIME.suggested(board,item);return Math.round(minutes*60000);}
function hasTimedAttempt(item){return TIME.hasAttempt(item);}
// Persist only local timer state. No completion, award, timing attempt or
// shared edit stamp is created, and the existing storage CAS still applies.
function discardOvernightTimers(now=Date.now()){
 if(!M.discardForgottenTaskTimers||!board.tasks.some(t=>!t.done&&[t,...t.children].some(item=>!item.done&&item.startedAt&&M.forgottenTaskTimer(item,now))))return false;
 try{
  const next=M.clone(board),ids=M.discardForgottenTaskTimers(next,now);
  if(!ids.length)return false;
  persist(next);
  for(const id of ids){alarmSignals.delete(id);timerAlarmAudio?.cancel?.(id);}
  notice('Forgotten task timers stopped at 3am. No time was recorded.');
  return ids;
 }catch(e){notice(e.message||'Could not discard forgotten timers. Reopen the app before recording time.');return false;}
}
function timerDialog(t,cid=''){
 if(!t)return;
 if(typeof discardOvernightTimers==='function'&&discardOvernightTimers())t=task(t.id);if(!t)return;const item=cid?t.children.find(c=>c.id===cid):t;if(!item)return;
 const estimateMs=Number(item.timerEstimateMs)||questEstimateMs(item),started=!!item.startedAt||!!item.elapsed;
 const state=started?TIME.status(M.time(item),estimateMs,item.alarmNextAtMs,item.alarmDismissed):null;
 const controls=item.done?'<p>This Task is complete. Its timing history is preserved.</p>':started
  ?`${button(item.startedAt?'Pause':'Continue','task-clock-toggle',t.id,'',`data-child="${esc(cid)}"`)}${button('Finish &amp; save time','task-clock-quick-finish',t.id,'complete',`data-child="${esc(cid)}"${quickFinishElapsed(item)>0?'':' disabled'}`)}${button('Finished?','task-clock-finish',t.id,'complete',`data-child="${esc(cid)}"`)}${button('Stop without saving','task-clock-stop',t.id,'ghost',`data-child="${esc(cid)}"`)}`
  :button('Start timer','task-clock-start',t.id,'complete',`data-child="${esc(cid)}"`);
 const estimateEntry=item.done?'':`<div class="timer-estimate-entry">${field('Estimated time (minutes)','timerEstimate',Number((estimateMs/60000).toFixed(6)),'number','id="quest-timer-estimate" inputmode="decimal" min="0.1" max="100000" step="any"')}${button('Save estimate','task-clock-estimate',t.id,'ghost',`data-child="${esc(cid)}"`)}<p class="small">Changes this timer and the task's starting estimate. Learned personal times still inform future timers.</p></div>`;
 const elapsedEntry=!started&&!item.done?field('Time already worked (optional)','elapsedMinutes',0,'number','id="quest-timer-elapsed-minutes" inputmode="decimal" min="0" step="any"'):'';
 dialog('Task Timer · '+item.title,`<section class="quest-time-panel" data-quest-timer-task="${esc(t.id)}" data-quest-timer-child="${esc(cid)}"><span class="small" data-quest-timer-label>${state?.overdue?'Extra time':started?'Time remaining':'Personal estimated task time'}</span><div class="timer-value" data-clock-task="${esc(t.id)}" data-clock-child="${esc(cid)}">${started?(state.overdue?'+':'')+TIME.format(state.shownMs):TIME.format(estimateMs)}</div><p class="small">Estimate: <span data-timer-estimate-summary>${TIME.format(estimateMs)}</span> · alarm after 5 minutes overtime.</p>${estimateEntry}<p class="small">Automatic alarms sound 11am–7pm while the app is running. Outside those hours, the timer still shows extra time. Running timers are discarded at 3am UK without recording time.</p>${elapsedEntry}<div class="row">${controls}</div><div class="row" data-task-alarm-actions ${!state?.alarmDue?'hidden':''}>${button('Acknowledge alarm','task-alarm-ack',t.id,'ghost',`data-child="${esc(cid)}"`)}${button('Snooze 5 minutes','task-alarm-more',t.id,'ghost',`data-child="${esc(cid)}"`)}</div></section>`);
 if(window.TidyPhoneTimer?.addPhoneTimer)window.TidyPhoneTimer.addPhoneTimer(editor,editor.querySelector('#modal-form'));
 updateClocks();
}
function finishTimed(id,cid='',priorNote=''){
 const discarded=typeof discardOvernightTimers==='function'&&discardOvernightTimers();if(discarded&&discarded.includes(cid||id)){timerDialog(task(id),cid);return;}
 const t=task(id),item=cid?t?.children.find(c=>c.id===cid):t;if(!t||!item||item.done||M.forgottenTaskTimer?.(item,Date.now()))return;
 const elapsed=M.time(item);if(!hasTimedAttempt(item)){const done=()=>change(b=>{const current=b.tasks.find(x=>x.id===id),target=cid?current?.children.find(c=>c.id===cid):current;if(!current||!target||target.done)return;if(cid)M.completeChild(b,id,cid,true);else M.finish(b,id,true);});if(cid&&confirmFinalChild(t,cid,done))return;if(!cid&&t.children.some(c=>!c.done))confirmDialog('Done em all',`Complete all subtasks in ${t.title}?`,done,'Done em all');else done();return;}
 const record=button('Yes, record this time','task-clock-commit',id,'complete',`data-child="${esc(cid)}" data-mode="valid"${elapsed>0?'':' disabled'}`);
 dialog('Finish Task?',`<p>Did this timed attempt reflect how long you worked on <strong>${esc(item.title)}</strong>?</p><p class="timer-value">${TIME.format(elapsed)}</p>${elapsed>0?'':'<p class="small">No time has elapsed yet. Continue working, or complete without recording time.</p>'}<label class="field">Optional note<textarea id="quest-timer-note" rows="2" placeholder="Why was this attempt different?">${esc(priorNote)}</textarea></label><div class="quest-timer-choices">${record}${button('I got distracted','task-clock-commit',id,'ghost',`data-child="${esc(cid)}" data-mode="distracted"`)}${button('Complete without using this time','task-clock-commit',id,'ghost',`data-child="${esc(cid)}" data-mode="no-time"`)}${button('Continue Working','task-clock-continue',id,'ghost',`data-child="${esc(cid)}"`)}</div><p class="small">If distracted, you can enter minutes lost so only working time informs the estimate. Leave minutes blank to exclude the attempt. Original time and note stay in history.</p>`);
}

function confirmFinalChild(t,cid,action){
 if(!t||t.done||!cid||!t.children?.some(c=>c.id===cid&&!c.done))return false;
 const family=new Set([cid]);
 for(let i=0;i<t.children.length;i++)for(const c of t.children)if(family.has(c.parentId))family.add(c.id);
 // The model derives intermediate group completion from its leaves.
 const leaves=t.children.filter(c=>!t.children.some(x=>x.parentId===c.id));
 if(!leaves.length||leaves.some(c=>!c.done&&!family.has(c.id)))return false;
 const signature=JSON.stringify(t),binding=JSON.stringify(F().browserSync||null);
 const byParent=new Map();
 for(const c of t.children){const parent=c.parentId||'';if(!byParent.has(parent))byParent.set(parent,[]);byParent.get(parent).push(c);}
 const visited=new Set();
 const row=c=>{if(visited.has(c.id))return '';visited.add(c.id);
  const children=(byParent.get(c.id)||[]).map(row).join('');
  return `<li>${esc(c.title)} <small>${c.done?'Completed':family.has(c.id)?'Completing now':'Completes with subtasks'}</small>${children?'<ul>'+children+'</ul>':''}</li>`;};
 const list=(byParent.get('')||[]).map(row).join('')+t.children.filter(c=>!visited.has(c.id)).map(row).join('');
 dialog('Complete '+t.title+'?',`<p>This will finish the last remaining subtask and complete the parent task.</p><ul class="final-subtask-list">${list}</ul><p class="small">Cancel to leave the current completion and any timer unchanged.</p>`,()=>{
  if((typeof pendingExternal!=='undefined'&&pendingExternal)||JSON.stringify(task(t.id))!==signature||JSON.stringify(F().browserSync||null)!==binding)throw Error('This task changed. Close the confirmation and check its current subtasks.');
  if(action()!==false)closeDialog(true);
 },{saveLabel:'Complete task'});
 return true;
}

function completeSeasonalHomeTask(id){
 const t=task(id);if(!t||t.done)return;
 if(hasTimedAttempt(t)){finishTimed(t.id);return;}
 const commit=()=>change(b=>{const current=b.tasks.find(x=>x.id===id);if(!current||current.done)return;M.finish(b,id,true);});
 if(t.children.some(c=>!c.done)){openTasks.add(t.id);confirmDialog('Done em all',`Complete all subtasks in ${t.title}?`,commit,'Done em all');return;}
 commit();
}
function distractionTimed(id,cid='',note=''){
 const discarded=typeof discardOvernightTimers==='function'&&discardOvernightTimers();if(discarded&&discarded.includes(cid||id)){timerDialog(task(id),cid);return;}
 const t=task(id),item=cid?t?.children.find(c=>c.id===cid):t;if(!t||!item||item.done||M.forgottenTaskTimer?.(item,Date.now()))return;
 const elapsed=M.time(item);
 dialog('I got distracted',`<p>Original timed duration: <strong>${TIME.format(elapsed)}</strong>.</p><p class="small">How long were you distracted? Leave blank if you cannot estimate. A known duration is subtracted from the working time used to learn your estimate.</p>${field('Time distracted (optional)','distractionMinutes','','number','id="quest-distraction-minutes" inputmode="decimal" min="0" step="any"')}<label class="field">Optional note<textarea id="quest-timer-note" rows="2">${esc(note)}</textarea></label><div class="quest-timer-choices">${button('Confirm completion','task-clock-commit',id,'complete',`data-child="${esc(cid)}" data-mode="distracted" data-final="1"`)}${button('Back to choices','task-clock-distraction-back',id,'ghost',`data-child="${esc(cid)}"`) }${button('Continue Working','task-clock-continue',id,'ghost',`data-child="${esc(cid)}"`)}</div><p class="small">The full elapsed time and your note remain in Task Data history.</p>`);
}
function commitTimed(id,cid,kind,note,distractionRaw=null,quick=null){
 const current=task(id),item=cid?current?.children.find(c=>c.id===cid):current;if(!current||!item||item.done||!['valid','distracted','no-time'].includes(kind))return false;
 if(M.forgottenTaskTimer?.(item,Date.now())||!hasTimedAttempt(item)){if(typeof discardOvernightTimers==='function')discardOvernightTimers();notice('This timed attempt is no longer running or saved. Open the timer again.');return false;}const elapsed=quick?quick.durationMs:M.time(item);if(kind==='valid'&&(!Number.isFinite(elapsed)||elapsed<=0))return false;if(quick&&(!quickFinishElapsed(item)||item.startedAt!==quick.startedAt||item.elapsed!==quick.elapsed))return false;const adjustment=kind==='distracted'?TIME.distraction(elapsed,distractionRaw):null;
 return change(b=>{const t=b.tasks.find(x=>x.id===id),target=cid?t?.children.find(x=>x.id===cid):t;if(!t||!target||target.done)return;if(quick&&(!quickFinishElapsed(target)||target.startedAt!==quick.startedAt||target.elapsed!==quick.elapsed))throw Error('The timer changed. Open the timer again to finish it.');const at=new Date().toISOString(),record={id:M.uid(),taskId:target.id,taskTitle:target.title,owner:TIME.ownerOf(b),kind,durationMs:elapsed,at,room:t.room,note:String(note||'').slice(0,500)},beforeWins=new Set(b.features.wins.map(w=>w.id));const learningTemplate=!cid?TIME.learningTemplateId(b,t):'';if(learningTemplate)record.learningTemplateId=learningTemplate;if(adjustment&&adjustment.distractionMinutes!==null){record.distractionMinutes=adjustment.distractionMinutes;record.workDurationMs=adjustment.workDurationMs;}b.features.questTimings.push(record);target.elapsed=elapsed;target.startedAt=0;target.timerEstimateMs=0;target.alarmNextAtMs=0;target.alarmDismissed=true;if(cid)M.completeChild(b,id,cid,true);else M.finish(b,id,true);record.completionWinIds=b.features.wins.filter(w=>!beforeWins.has(w.id)).map(w=>w.id);});
}
// Quick-Finish uses the existing timer outcome transaction, not a second completion path.
function quickFinishElapsed(item,now=Date.now()){
 if(!item||item.done||!hasTimedAttempt(item)||M.forgottenTaskTimer?.(item,now)||!Number.isSafeInteger(item.elapsed)||item.elapsed<0||!Number.isSafeInteger(item.startedAt)||item.startedAt<0||item.startedAt>now)return 0;
 const elapsed=M.time(item,now);return Number.isSafeInteger(elapsed)&&elapsed>0?elapsed:0;
}
function quickFinishTimed(id,cid=''){
 const t=task(id),item=cid?t?.children.find(c=>c.id===cid):t;if(!t||t.done||!item||item.done)return false;
 const durationMs=quickFinishElapsed(item);if(!durationMs)return false;
 const quick={durationMs,startedAt:item.startedAt,elapsed:item.elapsed};
 const save=()=>commitTimed(id,cid,'valid','',null,quick);
 if(cid&&confirmFinalChild(t,cid,save))return;
 const family=new Set(cid?[cid]:t.children.map(c=>c.id));
 if(cid)for(let i=0;i<t.children.length;i++)for(const child of t.children)if(family.has(child.parentId))family.add(child.id);
 if(t.children.some(c=>c.id!==cid&&family.has(c.id)&&!c.done)){
  confirmDialog('Done em all',`Complete all subtasks in ${item.title}? The timer outcome will be saved.`,save,'Done em all');return;
 }
 if(save())closeDialog(true);
}
const alarmSignals=new Set();
let lastTaskAlarmQuiet=null;
function focusBreakPanel(){const state=focusBreakTimer?.peek(Date.now());if(state?.state!=='running')return '';return '<section class="quest-sheet focus-break-timer" data-focus-break><p>Five-minute Focus break · <strong data-focus-break-clock>'+TIME.format(state.remainingMs)+'</strong></p>'+button('Stop break timer','focus-break-stop','','ghost')+'</section>';}
function updateClocks(){
 const now=Date.now();
 const discarded=typeof discardOvernightTimers==='function'&&discardOvernightTimers(now);
 if(discarded){
  const panel=editor.querySelector('[data-quest-timer-task]');
  if(panel&&discarded.includes(panel.dataset.questTimerChild||panel.dataset.questTimerTask)){timerDialog(task(panel.dataset.questTimerTask),panel.dataset.questTimerChild||'');return;}
  if(!editor.open){render();return;}
 }
 if(route==='room')updateRoomElapsedMeter(now);
 const alarmQuiet=laundryQuietHours(now);
 if(alarmQuiet){timerAlarmAudio?.stopAutomatic?.();if(laundryReminderAudioJobs.size)cancelStaleLaundryReminderAudio();}
 if(typeof lastTaskAlarmQuiet!=='undefined'){if(lastTaskAlarmQuiet===true&&!alarmQuiet)alarmSignals.clear();lastTaskAlarmQuiet=alarmQuiet;}
 timerAlarmAudio?.pruneInvalid?.();
 if(expireCleaningClock(now)){if(!editor.open){render();return;}const homeTop=$('[data-cleaning-home-top]');if(homeTop)homeTop.outerHTML=globals(true);else $('[data-cleaning-top]')?.remove();const panel=$('.card.cleaning-clock');if(panel)panel.outerHTML=cleaningClockPanel();}
 reconcileCleaningDisplays();
 const cleaningTime=TIME.format(M.cleaningElapsed(M.cleaningActive(board),now));document.querySelectorAll('[data-cleaning-clock]').forEach(face=>face.textContent=cleaningTime);
 const breakState=focusBreakTimer?.check(now);if(breakState?.state==='due'){if(F().sound)playTimerAlert(false,'focus-break');notice('Your five-minute Focus break is over.');document.querySelector('[data-focus-break]')?.remove();}
 const breakFace=$('[data-focus-break-clock]'),breakView=focusBreakTimer?.peek(now);if(breakFace&&breakView?.state==='running')breakFace.textContent=TIME.format(breakView.remainingMs);
 const expiryPassed=nextCompletionExpiry>0&&now>=nextCompletionExpiry;nextCompletionExpiry=M.nextTaskCompletionExpiry(board,now);if(expiryPassed){render();return;}
 document.querySelectorAll('[data-quest-timer-task]').forEach(panel=>{const id=panel.dataset.questTimerTask,cid=panel.dataset.questTimerChild||'',t=task(id),item=cid?t?.children.find(c=>c.id===cid):t;if(!item)return;const estimateMs=Number(item.timerEstimateMs)||questEstimateMs(item),started=!!item.startedAt||!!item.elapsed,status=TIME.status(started?M.time(item):0,estimateMs,item.alarmNextAtMs,item.alarmDismissed),face=panel.querySelector('[data-clock-task]'),label=panel.querySelector('[data-quest-timer-label]'),actions=panel.querySelector('[data-task-alarm-actions]');if(face)face.textContent=(started&&status.overdue?'+':'')+TIME.format(started?status.shownMs:estimateMs);if(label)label.textContent=!started?'Personal estimated task time':status.overdue?'Extra time':'Time remaining';const summary=panel.querySelector('[data-timer-estimate-summary]');if(summary)summary.textContent=TIME.format(estimateMs);if(actions)actions.hidden=!status.alarmDue;const quick=panel.querySelector('[data-action="task-clock-quick-finish"]');if(quick)quick.disabled=!quickFinishElapsed(item,now);});
 for(const t of board.tasks)for(const item of [t,...t.children]){
  const eligible=!t.done&&!t.archived&&!item.done&&!M.forgottenTaskTimer?.(item,now)&&!!item.startedAt&&!!item.timerEstimateMs&&!item.alarmDismissed;
  const status=eligible?TIME.status(M.time(item,now),item.timerEstimateMs,item.alarmNextAtMs,item.alarmDismissed):null;
  if(!status?.alarmDue){alarmSignals.delete(item.id);continue;}
  if(alarmSignals.has(item.id))continue;
  alarmSignals.add(item.id);setTimeout(()=>alarmSignals.delete(item.id),TIME.REPEAT_MS);
  const rootId=t.id,itemId=item.id,startedAt=item.startedAt,estimate=item.timerEstimateMs,snooze=item.alarmNextAtMs;
  const stillDue=()=>{const root=board.tasks.find(x=>x.id===rootId),target=rootId===itemId?root:root?.children.find(x=>x.id===itemId);return !!root&&!root.done&&!root.archived&&!!target&&!target.done&&!M.forgottenTaskTimer?.(target,Date.now())&&target.startedAt===startedAt&&target.timerEstimateMs===estimate&&target.alarmNextAtMs===snooze&&!target.alarmDismissed&&TIME.status(M.time(target),estimate,snooze,target.alarmDismissed).alarmDue;};
  if(F().sound)playTimerAlert(false,item.id,stillDue);
  if(!editor.open||!editor.querySelector(`[data-quest-timer-task="${CSS.escape(t.id)}"]`))notice(`Timer finished: ${item.title}. Open its timer to acknowledge or snooze.`);
 }
 const cd=$('[data-countdown]');if(cd){const left=Math.max(0,Math.ceil(((F().countdownEndsAt||0)-Date.now())/1000));cd.textContent=F().countdownEndsAt?TIME.format(left*1000):'Ready';if(F().countdownEndsAt&&left===0){change(b=>b.features.countdownEndsAt=0,{redraw:false});notice('Focus countdown finished');if(F().sound)playTimerAlert(false,'focus-countdown');}}
}
function playTimerAlert(preview=false,key='',stillDue=()=>true){if(!F().sound||!timerAlarmAudio||(!preview&&laundryQuietHours()))return false;void timerAlarmAudio.prime();return timerAlarmAudio.play({preview,key,isValid:()=>!!F().sound&&(preview||!laundryQuietHours())&&stillDue()});}
function focusTimer(){
 dialog('Focus timer & music',`${field('Countdown duration','minutes',10,'number','min="1" max="1440" step="1" required')}${detail('In-browser countdown (only while open)',`<div class="timer-value" data-countdown>Ready</div><div class="row">${button('Start countdown','countdown-start')}${button('Cancel countdown','countdown-stop','','ghost')}</div><p class="small">Browser suspension may delay this countdown. For an actual alarm use the phone timer above.</p>`)}${detail('Music',`${select('Track','track',[['forest-ambience','Forest ambience'],['subtle-bass','Subtle bass']],'forest-ambience')}<div class="row">${button('Play music','music-play')}${button('Stop music','music-stop','','ghost')}</div>`)}<label class="field" for="focus-sound-volume">Music and alarm volume <span class="row"><input id="focus-sound-volume" type="range" min="0" max="30" step="1" value="${Math.round(soundVolume*100)}" aria-label="Music and alarm volume"><output id="focus-sound-output">${Math.round(soundVolume*100)}%</output></span></label><div class="row">${button('Preview selected timer alarm','sound-preview','','ghost')}</div>`);
 if(window.TidyPhoneTimer?.addPhoneTimer)window.TidyPhoneTimer.addPhoneTimer(editor,editor.querySelector('#modal-form'));
 updateClocks();
}
function focusToolsDialog(ids=[]){
 const selected=ids.map(id=>task(id)).filter(Boolean),owner=TIME.ownerOf(board),preferences=FTOOLS?.read(localStorage,owner)||{},sources=FTOOLS?.sources(selected)||[],rows=FTOOLS?.groups(selected,preferences)||[];
 const list=rows.map((x,i)=>`<label class="check quest-tool-item"><input type="checkbox" aria-label="Have ${esc(x.name)} ready"><span><strong>${esc(x.name)}</strong><small>For ${esc(x.quests.join(', '))}</small></span></label>`).join('');
 const edits=sources.map((x,i)=>`<details class="quest-tool-preference"><summary>Change ${esc(x.name)} for me</summary><label class="field">My preferred alternative<input type="text" maxlength="100" name="focusToolPreference${i}" value="${esc(preferences[x.key]||'')}" placeholder="Keep the saved supply"></label></details>`).join('');
 const save=sources.length&&FTOOLS?fd=>{const next=FTOOLS.update(preferences,sources,i=>fd.get('focusToolPreference'+i));FTOOLS.write(localStorage,owner,next);closeDialog(true);}:null;
 dialog('What I Need · optional',`<section class="quest-focus-tools">${list||'<p class="small">No supplies are listed for these tasks.</p>'}${edits}<div class="row">${button('Skip · continue Focus','close-dialog','','ghost')}</div></section>`,save,{saveLabel:'Save my preferences'});
}
function toolsDialog(id=''){const ts=route==='doing'?M.doing(board):visibleTasks(),tools=[...new Set(ts.filter(t=>!id||t.room===id).filter(t=>!t.done).flatMap(t=>[t.tools,...t.children.filter(c=>!c.done).map(c=>c.tools)]).flatMap(s=>s.split(/[\n,]/)).map(x=>x.trim()).filter(Boolean))];dialog(id?'Tools · '+(room(id)?.name||'Homeless'):'Tools needed',tools.length?tools.map(x=>check(x,'tool')).join(''):'<p>No tools listed for the selected tasks.</p>');}
/* Room Focus and Doing Now Focus are separate. Clear the Way is independent. */
function openQuestFocus(id='',afterClear=false){
 if(!Q){notice('Task Focus has not loaded. Your tasks are unchanged.');return;}
 if(!id){dialog('Choose a room for Focus',rooms().map(r=>button(esc(r.name),'focus-room-choice',r.id,'wide')).join(''));return;}
 if(!room(id)){notice('Choose an existing room.');return;}
 navigate('focus',id);Q.enter(board,id,'focus','room',afterClear);
}
function startRoomFocus(id=''){
 if(!Q){notice('Task Focus has not loaded. Your tasks are unchanged.');return;}
 if(!id){dialog('Choose a room for Focus',rooms().map(r=>button(esc(r.name),'focus-room-choice',r.id,'wide')).join(''));return;}
 if(!room(id)){notice('Choose an existing room.');return;}
 Q.load(board,id,false,false,'room');
 if(Q.hasPreviousFocus()){if(editor.open&&!closeDialog())return;navigate('focus',id);Q.enter(board,id,'focus');return;}
 dialog('Room Focus',`<p>Start with Clear the Way, or skip to choose tasks?</p><div class="quest-actions">${button('Clear the Way','focus-start-clearway',id,'primary')}${button('Skip','focus-skip-clearway',id,'ghost')}</div>`);
}
function clearUnfinished(roomId,allRooms=false){return CQ?.collectedTasks(board,roomId,allRooms)||board.tasks.filter(t=>(allRooms||t.room===roomId)&&!t.done&&!t.archived&&String(t.generatedFrom||'').startsWith('clear-way-session:'));}
function openCollectedTask(id){const t=task(id);if(!t||t.done||t.archived)return false;closeDialog(true);if(t.room){navigate('room',t.room);tab=t.side?'side':'tasks';openTasks.add(t.id);render();}else if(t.side){sideTab=t.sideKind||'organisation';navigate('side');}else taskEditor(t);return true;}
function completeCollectedReturn(id){const item=board.tasks.find(t=>t.id===id);if(!item||item.done)return false;if(item.children?.length||item.startedAt||item.elapsed||CQ.linkedTargets(board).has(item.id))return openCollectedTask(id);if(!String(item.generatedFrom||'').startsWith('clear-way-session:'))return false;return change(b=>{const current=b.tasks.find(t=>t.id===id);if(!current||current.done||!String(current.generatedFrom||'').startsWith('clear-way-session:'))throw Error('That return task is no longer active.');M.finish(b,id,true);});}
function clearWayStableTaskId(t){return String(t?._sharedId||t?.id||'');}
function clearWayLinkableTask(t,returnId=''){return !!t&&t.id!==returnId&&!t.side&&!t.done&&!t.archived&&!String(t.generatedFrom||'').startsWith('clear-way-session:');}
function clearWayReturnTarget(id){const t=board.tasks.find(x=>clearWayStableTaskId(x)===String(id||''));return t?{id:String(id),title:t.title,done:!!t.done,available:clearWayLinkableTask(t)}:null;}
function clearWayLinkableQuests(returnId=''){return board.tasks.filter(t=>clearWayLinkableTask(t,returnId)).map(t=>({id:clearWayStableTaskId(t),title:t.title})).sort((a,b)=>a.title.localeCompare(b.title));}
function setClearWayQuestLink(returnId,targetId){const collection=board.tasks.find(t=>t.id===returnId);if(!collection||collection.done||collection.archived||!String(collection.generatedFrom||'').startsWith('clear-way-session:')){notice('That collected-items task is no longer active.');return false;}const key=String(targetId||'');if(key&&key===String(collection.clearWayQuestId||''))return true;if(key&&!board.tasks.some(t=>clearWayStableTaskId(t)===key&&clearWayLinkableTask(t,returnId))){notice('Choose an active organising Task.');return false;}return change(b=>{const current=b.tasks.find(t=>t.id===returnId);if(!current||current.done||current.archived||!String(current.generatedFrom||'').startsWith('clear-way-session:'))throw Error('That collected-items task is no longer active.');if(key)current.clearWayQuestId=key;else delete current.clearWayQuestId;});}
function leaveCurrentFocus(){
 const current=Q?.get(),destination=current?.scope==='doing'?'doing':'room',found=current?.room||roomId,allRooms=current?.scope==='doing',remaining=clearUnfinished(found,allRooms),target=allRooms&&remaining[0]?.room||found,unfinished=current?.phase==='active'&&(current.startedIds||[]).some(id=>{const t=task(id);return t&&!t.done;});
 if(!remaining.length){if(unfinished){confirmDialog('Leave unfinished Focus?',`Your unfinished Focus will be saved so you can continue later.`,()=>{closeDialog(true);navigate(destination,found);return false;},'Leave Focus');return;}navigate(destination,found);return;}
 const preview=remaining.slice(0,6).map(t=>`<li class="focus-return-row"><span>${allRooms?`<strong>${esc(room(t.room)?.name||'Other room')}:</strong> `:''}${esc(t.title)}</span><span class="row">${allRooms?button('Open room','clear-return-open',t.room,'ghost'):''}${t._clearWayExisting||t.children?.length?button('Open task','clear-open-task',t.id,'ghost'):button('Returned','clear-return-complete',t.id,'ghost')}</span></li>`).join('');
 dialog(unfinished?'Leave Focus?':'Collected items to return',`${unfinished?'<p>Your unfinished Focus will be saved so you can continue later.</p>':''}<p>${remaining.length} active return or sorting task${remaining.length===1?'':'s'} remain outside Focus.</p><p>Mark an item returned only after you have put it away.</p><ul class="focus-return-list">${preview}</ul>${remaining.length>6?'<p>More remain on the Home sorting tile.</p>':''}<div class="row">${button('Return Now','clear-return-now',target,'primary')}${button('Return Later','clear-return-later',target,'ghost')}</div>`);
}
function openClearWay(id=''){
 if(!Q||!CQ){notice('Clear the Way is unavailable. Your Tasks are unchanged.');return;}
 if(!id){dialog('Choose a room for Clear the Way',rooms().map(r=>button(esc(r.name),'clearway-room-choice',r.id,'wide')).join(''));return;}
 if(!room(id)){notice('Choose an existing room.');return;}
 navigate('clearway',id);Q.enter(board,id,'clear');
}
const DOING_FOCUS_KEY=KEY+':doing-focus-v2:';
let doingFocusState={phase:'pick',ids:[]},doingFocusLoadedKey='';
// Same member identity rule as Room Focus, so users sharing one browser
// never inherit one another's Doing Now Focus selection.
function doingFocusKey(){
 return DOING_FOCUS_KEY+encodeURIComponent(String(F().browserSync?.account||'local')+'|member:'+String(F().displayName||'Me'));
}
function loadDoingFocus(){
 const nextKey=doingFocusKey();if(nextKey===doingFocusLoadedKey)return;
 let state={phase:'pick',ids:[]},saved='';
 try{saved=localStorage.getItem(nextKey)||'';
  if(saved){const entry=JSON.parse(saved);if(!entry||!Array.isArray(entry.ids)||!['pick','active'].includes(entry.phase))throw Error('Invalid saved Focus session');
   state={phase:entry.phase,ids:[...new Set(entry.ids.filter(id=>typeof id==='string'&&id.trim()))]};}
 }catch(e){notice('This member’s Doing Now Focus could not be restored. The saved session was preserved.');saved=null;}
 doingFocusLoadedKey=nextKey;doingFocusState=state;
}
function doingFocusAnchor(){
 for(const r of rooms())try{const saved=JSON.parse(localStorage.getItem(Q.keyFor(r.id,false,'doing'))||'null'),s=saved?.session;if(s?.version===2&&s.scope==='doing'&&s.room===r.id&&(s.startedIds?.length||s.questIds?.length))return r.id;}catch{}
 return room('kitchen')?'kitchen':rooms()[0]?.id;
}
function openDoingFocus(){if(!Q){notice('Focus is unavailable. Your tasks are unchanged.');return;}const anchor=doingFocusAnchor();if(!anchor){notice('Add a room before starting Focus.');return;}navigate('doing-focus',anchor);Q.enter(board,anchor,'focus','doing');}
function download(name,text,type='application/json'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function exportBoard(){try{assertReadableBoard();}catch(e){notice(e.message);return false;}const copy=M.clone(board);delete copy.features.browserSync;delete copy.features.householdSync;delete copy.features.connectedHouse;delete copy.features.seasonalSharedHouse;delete copy.sharedSnapshot;download(`Tidy-ish-HTML-${M.date()}.json`,JSON.stringify(copy,null,2));}
function placeAreaOptions(){return F().locationAreas.map(a=>{const r=board.rooms.find(x=>x.id===a.roomId);return [a.id,`${r?.name||'Room'} · ${a.name}`]});}
function handlePlaceAction(el){
 const f=F(),id=el.dataset.id;
 switch(el.dataset.action){
 case 'place-tab-select':locationTabId=id;render();return true;
 case 'place-add-tab':dialog('Add tab',field('Tab name','name','','text','required maxlength="60"'),fd=>{const name=String(fd.get('name')||'').trim(),newId='place-tab-'+M.uid();if(change(b=>LOC.addTab(b.features,newId,name))){closeDialog(true);locationTabId=newId;render()}},{saveLabel:'Add tab'});return true;
 case 'place-tab-menu':{const t=f.locationTabs.find(x=>x.id===id);if(!t)return true;dialog('Tab options · '+t.name,button('Rename tab','place-rename-tab',id)+ (id==='household'?'':button('Delete tab','place-delete-tab',id,'ghost')));return true;}
 case 'place-rename-tab':{const t=f.locationTabs.find(x=>x.id===id);if(!t)return true;closeDialog(true);dialog('Rename tab',field('Tab name','name',t.name,'text','required maxlength="60"'),fd=>{const name=String(fd.get('name')||'').trim();if(change(b=>LOC.renameTab(b.features,id,name)))closeDialog(true)},{saveLabel:'Save name'});return true;}
 case 'place-delete-tab':{const count=f.locationEntries.filter(x=>x.tabId===id).length;confirmDialog('Delete tab?',count?`This sends ${count} item${count===1?'':'s'} to the Bin for 30 days, with location history preserved. The Household tab cannot be deleted.`:'The Household tab cannot be deleted.',()=>{const was=locationTabId;if(locationTabId===id)locationTabId='household';const ok=change(b=>LOC.removeTab(b.features,id,b.rooms));if(!ok)locationTabId=was;return ok;},'Delete tab');return true;}
 case 'place-add-area':{const r=board.rooms.find(x=>x.id===id);if(!r)return true;dialog('Add area · '+r.name,field('Area name','name','','text','required maxlength="60"'),fd=>{const name=String(fd.get('name')||'').trim();if(change(b=>LOC.addArea(b.features,b.rooms,'place-area-'+M.uid(),id,name)))closeDialog(true)},{saveLabel:'Add area'});return true;}
 case 'place-area-menu':{const a=f.locationAreas.find(x=>x.id===id);if(!a)return true;const r=board.rooms.find(x=>x.id===a.roomId);dialog('Area options · '+a.name,button('Rename area','place-rename-area',id)+button('Delete area','place-delete-area',id,'ghost')+`<p class="small">${esc(r?.name||'Room')}</p>`);return true;}
 case 'place-rename-area':{const a=f.locationAreas.find(x=>x.id===id);if(!a)return true;closeDialog(true);dialog('Rename area',field('Area name','name',a.name,'text','required maxlength="60"'),fd=>{const name=String(fd.get('name')||'').trim();if(change(b=>LOC.renameArea(b.features,id,name)))closeDialog(true)},{saveLabel:'Save name'});return true;}
 case 'place-delete-area':{const a=f.locationAreas.find(x=>x.id===id);if(!a)return true;const count=f.locationEntries.filter(x=>x.areaId===id).length;confirmDialog('Delete area?',count?`This sends ${count} item${count===1?'':'s'} to the Bin for 30 days. Their full location history is kept.`:'This area is empty.',()=>change(b=>LOC.removeArea(b.features,id,b.rooms)),'Delete area');return true;}
 case 'place-add-item':{const options=placeAreaOptions();if(!options.length){notice('Add a named area to a room first.');return true;}dialog('Add item',field('Item name','name','','text','required maxlength="180"')+select('Current location','areaId',options,options[0][0]),fd=>{const name=String(fd.get('name')||'').trim(),areaId=String(fd.get('areaId')||'');if(change(b=>LOC.addEntry(b.features,b.rooms,'place-item-'+M.uid(),{name,tabId:locationTabId,areaId})))closeDialog(true)},{saveLabel:'Save item'});return true;}
 case 'place-edit-item':{const item=f.locationEntries.find(x=>x.id===id);if(!item)return true;const areaOptions=placeAreaOptions(),tabOptions=f.locationTabs.map(t=>[t.id,t.name]);dialog('Edit item',field('Item name','name',item.name,'text','required maxlength="180"')+select('Tab','tabId',tabOptions,item.tabId)+select('Current location','areaId',areaOptions,item.areaId),fd=>{const values={name:String(fd.get('name')||'').trim(),tabId:String(fd.get('tabId')||''),areaId:String(fd.get('areaId')||'')};if(change(b=>LOC.editEntry(b.features,b.rooms,id,values,'place-move-'+M.uid())))closeDialog(true)},{saveLabel:'Save item'});return true;}
 case 'place-delete-item':{const item=f.locationEntries.find(x=>x.id===id);if(!item)return true;confirmDialog('Move item to Bin?',`This item and its location history can be restored for 30 days.`,()=>change(b=>LOC.trashEntry(b.features,b.rooms,id)),'Move to Bin');return true;}
 case 'place-open-bin':{const expired=LOC.expireTrash(M.clone(board).features,Date.now());if(expired)change(b=>LOC.expireTrash(b.features,Date.now()),{redraw:false});const rows=F().locationTrash.filter(x=>Date.parse(x.expiresAt)>Date.now()).map(x=>`<div class="row place-bin-row"><div class="grow"><strong>${esc(x.item.name)}</strong><small>From ${esc(x.fromRoomName)} · ${esc(x.fromAreaName)} · expires ${esc(new Date(x.expiresAt).toLocaleDateString('en-GB'))}</small></div>${button('Restore','place-restore-item',x.id,'ghost')}</div>`).join('');dialog('Bin · 30 days',rows||'<p class="small">No items in the Bin.</p>');return true;}
 case 'place-restore-item':{const removed=f.locationTrash.find(x=>x.id===id);if(!removed)return true;const areaOptions=placeAreaOptions();if(!areaOptions.length){notice('Add a named area before restoring this item.');return true;}const restoreTab=f.locationTabs.some(t=>t.id===removed.item.tabId)?removed.item.tabId:f.locationTabs[0]?.id;closeDialog(true);dialog('Restore '+removed.item.name,select('Tab','tabId',f.locationTabs.map(t=>[t.id,t.name]),restoreTab)+select('Restore to area','areaId',areaOptions,areaOptions[0][0]),fd=>{if(change(b=>LOC.restoreEntry(b.features,b.rooms,id,{tabId:String(fd.get('tabId')||''),areaId:String(fd.get('areaId')||'')},'place-restore-move-'+M.uid())))closeDialog(true)},{saveLabel:'Restore item'});return true;}
 default:return false;
 }
}
const actions={
 'organiser-tab':el=>{if(Object.hasOwn(organiserLabels,el.dataset.id)){clearOrganiserDrag();organiserTab=el.dataset.id;render();}},
 'organiser-add':el=>organiserEditor(el.dataset.id),
 'organiser-edit':el=>{const r=F().organiser.find(x=>x.id===el.dataset.id&&!x.deleted);if(r)organiserEditor(r.kind,r.id);},
 'organiser-toggle':el=>organiserToggle(el.dataset.id),
 'organiser-remove':el=>organiserRemoveItem(el.dataset.id),
 'organiser-calendar-add':el=>organiserEditor('appointments','',el.dataset.id),
 'opening-reminder-organiser':el=>openOrganiserItem(el.dataset.id),
 'cleaning-start':startCleaningClock,
 'cleaning-pause':()=>actCleaningClock('pause'),
 'cleaning-resume':()=>actCleaningClock('resume'),
 'cleaning-finish':startCleaningClockOut,
 'open-grind':el=>{grindSection=el.dataset.id;if(route==='grind'){rememberBackState();render();}else navigate('grind');},
 'opening-reminder-task':el=>{const t=task(el.dataset.id);closeDialog(true);if(!t||t.done||t.archived||M.paused(t))return;if(t.side){sideTab=t.sideKind||'organisation';navigate('side');}else if(t.room){navigate('room',t.room);openTasks.add(t.id);tab='tasks';render();}else taskEditor(t);},
 'open-warning-task':el=>{const t=task(el.dataset.id);if(!t)return;if(t.side){sideTab=t.sideKind||'organisation';navigate('side');return;}if(t.room){navigate('room',t.room);openTasks.add(t.id);tab='tasks';render();return;}dialog('Task reminder',`<p><strong>${esc(t.title)}</strong></p><p>${esc(CW.status(t,M.date())?.label||'Not due')}</p>${button('Edit task','edit-task',t.id,'ghost')}`);},
 'voice-capture':voiceCapture,
 'voice-listen':beginVoiceListening,

 'clear-open-task':el=>openCollectedTask(el.dataset.id),
 'clear-finish-return':el=>{const t=task(el.dataset.id);if(t&&(t.children?.length||t.startedAt||t.elapsed||CQ.linkedTargets(board).has(t.id)))return openCollectedTask(t.id);if(!t||!String(t.generatedFrom||'').startsWith('clear-way-session:'))return;confirmDialog('Put away collected items?',`Mark “${t.title}” complete? This records one genuine task completion.`,()=>change(b=>M.finish(b,t.id,true)),'Done');},
 'clear-categories':el=>{const t=task(el.dataset.id);if(!t||!String(t.generatedFrom||'').startsWith('clear-way-session:'))return;dialog('Name items placed near their homes',`<p class="small">One category per line. These appear as subtasks of the active room Task.</p>${area('Categories','categories','')}`,fd=>{const names=[...new Set(String(fd.get('categories')||'').split('\n').map(x=>x.trim()).filter(Boolean))];if(!names.length)throw Error('Enter at least one category.');if(change(b=>{const selected=b.tasks.find(x=>x.id===t.id);if(!selected||selected.done||selected.archived||selected.startedAt||selected.elapsed)throw Error('Open this task and finish or stop its timer before editing categories.');const unnamed=selected.children.find(c=>c.id.startsWith('clear-way-category:')&&c.title==='Put away collected category items'&&!c.done&&!c.startedAt&&!c.elapsed&&!b.features.wins.some(w=>w.taskId===c.id)&&!b.features.questTimings.some(w=>w.taskId===c.id));for(const name of names){const title='Put away: '+name.slice(0,120);if(!selected.children.some(x=>x.title.toLowerCase()===title.toLowerCase())){if(unnamed&&unnamed.title==='Put away collected category items')unnamed.title=title;else selected.children.push(M.child({title}));}}}))closeDialog(true);},{saveLabel:'Add categories'});},
 'clear-return-now':el=>{closeDialog(true);navigate('room',el.dataset.id);notice('Your collected-item Tasks are active in this room.');},
 'clear-return-open':el=>{closeDialog(true);navigate('room',el.dataset.id);notice('Return and sorting Tasks remain active in this room.');},
 'clear-return-complete':el=>{closeDialog(true);if(!completeCollectedReturn(el.dataset.id))notice('That return task is no longer active.');leaveCurrentFocus();},
 'clear-return-later':()=>{const current=Q?.get(),destination=current?.scope==='doing'?'doing':'room';closeDialog(true);navigate(destination,current?.room||roomId);notice('Return and sorting Tasks remain active for later.');},
 'context-help':()=>openContextHelp(),
 'help-topic':el=>{helpTopic=window.TidyHelp.resolve(el.dataset.id);rememberBackState();render();window.scrollTo(0,0);},
 'nav-back':()=>back(),
 navigate:el=>navigate(el.dataset.id),room:el=>navigate('room',el.dataset.id),later:()=>notice('This feature will follow later.'),
 'calendar-month-prev':()=>{calendarOffset--;render()},'calendar-month-next':()=>{calendarOffset++;render()},
 'calendar-day':el=>calendarDay(el.dataset.id),'calendar-move-planned':el=>calendarMovePlanned(el.dataset.id),'calendar-move-completed':el=>calendarMoveCompleted(el.dataset.id),'review-task-cleanup':()=>reviewTaskCleanup(),'data-review-duplicates':()=>reviewTaskCleanup(true),'data-manual-merge':el=>manualTaskMerge(el.dataset.id),'calendar-exclude-task':el=>{const id=el.dataset.id;confirmDialog('Remove from Calendar?','The task and completion history will stay. Its maintenance reminders will stop.',()=>change(b=>{const t=b.tasks.find(x=>x.id===id);if(!t||!OCAL.eligible(t)||OCC.isSeasonal(t))throw Error('Choose the occasion editor for Seasonal tasks.');t.calendarExcluded=true;}),'Remove from Calendar');},'calendar-day-symbol':el=>calendarSymbolEditor(el.dataset.id),'calendar-add-completions':el=>calendarAddCompletions(el.dataset.id),'calendar-import-diary':()=>confirmDialog('Import local diary?','These notes will become visible to your household. Existing shared notes take priority.',()=>change(b=>{b.features.activityDiary=window.TidyActivityHost.legacyNotes(b).merged;}),'Import notes'),'daily-log-open':el=>{daybookDate=el.dataset.id;dailyLogViewState={...(dailyLogViewState||{}),selectedDate:daybookDate};route='data';dataView='daybook';dataTaskId='';closeDialog(true);render();window.scrollTo(0,0)},
 'christmas-room-open':el=>navigate('christmas-room',el.dataset.id),
 'christmas-task-add':el=>christmasTaskEditor(el.dataset.id),
 'christmas-gift-open':el=>navigate('christmas-gifts',el.dataset.id),
 'christmas-child-tracker':openChristmasChildTracker,
 'christmas-wrap-open':el=>navigate('christmas-wrap',el.dataset.id),
 'christmas-person':el=>{christmasPerson=el.dataset.id;rememberBackState();render()},
 'christmas-gift-add':()=>christmasGiftEditor(),
 'christmas-gift-bulk-add':el=>giftBulkEditor('christmas',el.dataset.id,christmasGiftId),
 'christmas-gift-order-import':()=>openGiftOrderImport('christmas',christmasGiftId),
 'christmas-idea-add':()=>christmasGiftEditor(null,'idea'),
 'christmas-idea-buy':el=>{const g=SW.christmasContext(board,christmasGiftId)?.gifts.find(g=>g.id===el.dataset.id&&g.status==='idea');if(g)christmasGiftEditor(g,'bought')},
 'christmas-person-add':()=>christmasPersonEditor(),
 'christmas-person-save-legacy':el=>{const person=giftPeopleWithLegacy().find(p=>p.id===el.dataset.id&&p.legacy);if(person)christmasPersonEditor(person.name,true)},
 'christmas-person-tracker':el=>christmasApply('person-tracker',{recipientId:el.dataset.id}),
 'christmas-person-check':el=>{const p=board.features.giftPeople.find(p=>p.id===el.dataset.id);if(p)christmasApply('person-check',{recipientId:p.id,checked:!SW.christmasPersonSettings(p,christmasGiftId).checked})},
 'christmas-budget':el=>christmasBudgetEditor(el.dataset.id),
 'christmas-stages':el=>christmasStageEditor(el.dataset.id),
 'christmas-receipt-later':el=>{if(change(b=>Object.assign(b,SW.christmasGiftChange(b,el.dataset.occurrence,'receipt-later',{id:el.dataset.id},M.date()))))closeDialog(true)},
 'christmas-gift-edit':el=>{const g=SW.christmasContext(board,christmasGiftId)?.gifts.find(g=>g.id===el.dataset.id);if(g)christmasGiftEditor(g,g.status==='idea'?'idea':'bought')},
 'christmas-gift-delete':el=>{const g=SW.christmasContext(board,christmasGiftId)?.gifts.find(g=>g.id===el.dataset.id);if(g)confirmDialog('Delete gift?',`Remove ${g.title} for ${g.recipient}?`,()=>christmasApply('delete',{id:g.id}),'Delete')},
 'christmas-review-gifts':()=>christmasReviewGifts(),
 'christmas-gift-link':el=>{if(christmasApply('link',{id:el.dataset.id})&&editor.open)closeDialog(true)},
 'christmas-receive':el=>christmasApply('receive',{id:el.dataset.id}),
 'christmas-wrap-toggle':el=>christmasApply('wrap',{id:el.dataset.id}),
 'gift-person-view':el=>{giftPersonTab=el.dataset.id;render()},
 'gift-order-import':el=>openGiftOrderImport(el.dataset.id||'christmas'),
 'gift-order-read':readGiftOrderScreenshot,
 'gift-occasion':el=>{if(!['christmas','birthday','all'].includes(el.dataset.id))return;giftView=el.dataset.id;render()},
 'gift-status-tab':el=>{if(!['needs-wrap','wrapped','awaiting-receipt','no-wrapping'].includes(el.dataset.id))return;giftStatusTab=el.dataset.id;render()},
 'gift-checkoff-people-add':giftCheckoffPeopleDialog,'gift-people-manage':giftCheckoffPeopleDialog,'gift-person-add':()=>giftPersonEditor(),
 'gift-person-edit':el=>giftPersonEditor((board.features.giftPeople||[]).find(p=>p.id===el.dataset.id)),
 'gift-ideas':el=>giftIdeasDialog(el.dataset.id),'gift-idea-buy':el=>{const g=(board.features.gifts||[]).find(x=>x.id===el.dataset.id);if(g)openGiftEditor(g)},
 'gift-add':el=>{const [occasion='christmas',personId='']=el.dataset.id.split('|');openGiftEditor(null,occasion,personId)},
 'gift-bulk-add':el=>{const [occasion='christmas',personId='']=el.dataset.id.split('|');giftBulkEditor(occasion,personId)},
 'gift-bulk-row-add':giftBulkAddRow,'gift-bulk-remove':giftBulkRemoveRow,
 'gift-edit':el=>openGiftEditor((board.features.gifts||[]).find(g=>g.id===el.dataset.id)),
 'gift-receive':el=>{const gift=(board.features.gifts||[]).find(g=>g.id===el.dataset.id);if(!gift||christmasLinked(gift.id)||gift.status!=='bought'||gift.receiptStatus!=='ordered')return;change(b=>{const target=b.features.gifts.find(g=>g.id===gift.id);target.receiptStatus='received';delete target.orderedAt;target.updatedAt=new Date().toISOString();});},
 'gift-wrap-toggle':el=>{const gift=(board.features.gifts||[]).find(g=>g.id===el.dataset.id);if(gift&&!christmasLinked(gift.id)&&(gift.status==='wrapped'||gift.status==='bought'&&gift.receiptStatus!=='ordered'&&!gift.noWrapping)){const prior=giftStatusTab;giftStatusTab=gift.status==='wrapped'?'needs-wrap':'wrapped';if(!change(b=>{const target=b.features.gifts.find(g=>g.id===gift.id);target.status=target.status==='wrapped'?'bought':'wrapped';if(target.receiptStatus){target.receiptStatus='received';delete target.orderedAt;}target.updatedAt=new Date().toISOString()}))giftStatusTab=prior;}},
 'gift-checkoff-toggle':el=>{const [id,occasion]=el.dataset.id.split('|'),person=(board.features.giftPeople||[]).find(p=>p.id===id);if(!person||!['christmas','birthday'].includes(occasion))return;change(b=>{const target=b.features.giftPeople.find(p=>p.id===id);target.tracker=false;target.checkoffs={...(target.checkoffs||{}),[occasion]:!target.checkoffs?.[occasion]};})},
 'gift-delete':el=>{const gift=(board.features.gifts||[]).find(g=>g.id===el.dataset.id);if(gift&&!christmasLinked(gift.id))confirmDialog('Delete gift?',`Remove ${gift.title} for ${gift.recipient}?`,()=>change(b=>b.features.gifts=b.features.gifts.filter(x=>x.id!==gift.id)),'Delete')},
 'gift-person-delete':el=>{const person=(board.features.giftPeople||[]).find(p=>p.id===el.dataset.id);if(person)confirmDialog('Remove person?',`Remove ${person.name} from the household name list? Existing gift records remain.`,()=>change(b=>b.features.giftPeople=b.features.giftPeople.filter(p=>p.id!==person.id)),'Remove')},
  'activity-retry':()=>{activityLoadAttempted=false;activityLoadError='';ensureActivity();render()},
 'skip-date':el=>{const date=el.dataset.date,id=el.dataset.id;if(!id||!date)return;const ok=change(b=>{const t=b.tasks.find(t=>t.id===id);if(t){t.skippedDates=[...new Set([...(t.skippedDates||[]),date])];}});if(ok){closeDialog(true);notice('Skipped only this date; the recurring task and history remain.');}},
 'room-meter-switch':el=>{const r=room(el.dataset.id);if(r&&roomMeterPreference(r)!=='off')changeRoomMeter(r,roomMeterPreference(r)==='elapsed'?'clean':'elapsed');},
 'room-meter-enable':el=>{const r=room(el.dataset.id);if(r)changeRoomMeter(r,roomMeterPreference(r)==='off'?'elapsed':'off');},
 'data-view':el=>{if(!['day','overview','history','task-times','daybook'].includes(el.dataset.id))return;if(el.dataset.id==='history'){taskDataOpenHistory();return;}dataTaskId='';dataView=el.dataset.id;render()},'data-history-back':taskDataBackFromHistory,'data-meter-view':el=>{if(!['clean','elapsed'].includes(el.dataset.id))return;dataMeterView=el.dataset.id;render()},
 'data-task-sort':el=>{if(!['recent','frequency'].includes(el.dataset.id))return;dataTaskSort=el.dataset.id;render();},
 'data-range':el=>{if(!['day','week','month','year','custom'].includes(el.dataset.id))return;const TD=window.TidyTaskData;if(!TD)return;if(el.dataset.id!=='custom'){const bounds=taskDataRangeFor(el.dataset.id,TD);dataRange=el.dataset.id;dataRangeStart=bounds.fromDay;dataRangeEnd=TD.plusDay(bounds.toDayExclusive,-1);}else dataRange='custom';dataChartSelection=null;dataVisible=12;dataOrphanVisible=12;render()},
 'data-chart-mode':el=>{if(!['activity','rooms','members'].includes(el.dataset.id))return;dataChartMode=el.dataset.id;render()},
 'data-chart-select-day':el=>taskDataOpenHistory({fromDay:el.dataset.from,toDayExclusive:el.dataset.to}),
 'data-chart-select-room':el=>taskDataOpenHistory({roomId:el.dataset.id}),
 'data-chart-select-member':el=>taskDataOpenHistory({memberId:el.dataset.id}),
 'data-open-matching-history':()=>taskDataOpenHistory(null),
 'data-clear-chart-selection':()=>{dataChartSelection=null;dataVisible=12;render()},
 'data-period':el=>{dataPeriod=el.dataset.id;dataVisible=12;render()},'data-day-prev':()=>{dataDay=M.plus(dataDay,-1);render()},
 'data-day-next':()=>{dataDay=M.plus(dataDay,1);render()},
 'data-daily-detail':el=>dailyTimeDetail(el.dataset.id,true),
 'data-daily-menu':el=>dailyTimeDetail(el.dataset.id,true),
 'data-daily-edit-time':el=>editDailyTime(el.dataset.id),
 'data-daily-split-time':el=>openSplitDailyTime(el.dataset.id),
 'data-edit-clock-session':el=>editClockSession(el.dataset.id),
 'doing-add-room-task':el=>taskEditor(null,false,'task',null,el.dataset.id),
 'doing-add-cat-tray':()=>{if(change(b=>CARE.prepareCatTask(b,M,{select:true,reopen:true}))){closeDialog(true);notice('Cat Tray added to Doing Now.');}},
 'care-doing-select':el=>change(b=>CARE.selectDoing(b,el.dataset.id,!CARE.doingSelected(b,el.dataset.id))),
 'room-extra-tasks':el=>roomExtraTasksDialog(el.dataset.id),
 'data-daily-group':()=>openDailyCombinedTime(),
 'data-daily-group-clear':el=>clearDailyCombinedTime(el.dataset.id),
 'data-daily-manual':el=>recordDailyManualTime(el.dataset.id),
 'data-day-today':()=>{dataDay=window.TidyTaskData.todayDay();render()},

 'data-more':()=>{dataVisible+=12;render()},'data-orphan-more':()=>{dataOrphanVisible+=12;render()},
 extra:()=>dialog('Extra rooms',rooms().filter(r=>!positions[houseKey(r)]).map(r=>button(esc(r.name),'dialog-room',r.id,'wide')).join('')||'<p>No extra rooms</p>'),
 'all-rooms':()=>dialog('All rooms',rooms().map(r=>button(esc(r.name),'dialog-room',r.id,'wide')).join('')),
 'dialog-room':el=>{closeDialog(true);navigate('room',el.dataset.id)},
 'room-library-use-recent':el=>{const inRoom=route==='room'&&tab==='saved',inLibrary=route==='library'&&libraryTab==='saved'&&libraryRoom!=='all';if(!inRoom&&!inLibrary)return;const match=L.librarySearchMatches(board,inRoom?search:libraryQuery,inRoom?roomId:libraryRoom).recent.find(t=>t.id===el.dataset.id);if(!match){notice('This task is no longer available. Search again.');return;}taskEditor(null,false,'task',match);},
 'room-saved-select':el=>toggleRoomSavedSelection(el.dataset.id),
 'room-saved-add-selected':()=>addSelectedRoomSavedTasks(),
 'room-saved-edit-mess-impact':()=>editSelectedRoomSavedMessImpact(),
 'room-saved-subsection':()=>editSavedSubsections(selectedRoomSavedIds()),
 'library-saved-subsections':()=>editSavedSubsections(),
 'saved-subsection-one':el=>editSavedSubsections([el.dataset.id]),
 'room-saved-merge':()=>reviewSavedTaskMerge(selectedRoomSavedIds()),
 'saved-review-duplicates':()=>reviewAllSavedDuplicates(),
 'saved-merge-history':el=>savedTaskHistory(el.dataset.id),
 'undo-saved-merge':el=>confirmDialog('Restore separate saved tasks?','Restore the saved definitions and separate their histories. Original completions and points will not change.',()=>change(b=>L.undoSavedMerge(b,el.dataset.id,M)),'Undo merge'),
 'all-active-tab':el=>{if(['tasks','side','library'].includes(el.dataset.id)){allActiveTab=el.dataset.id;openTasks.clear();rememberBackState();render();}},
 'all-active-collapse':el=>{const key=el.dataset.id;allActiveCollapsed.has(key)?allActiveCollapsed.delete(key):allActiveCollapsed.add(key);render();},
 'all-active-sort':el=>{if(['attention','name','frequency'].includes(el.dataset.id)){allActiveSort=el.dataset.id;render();}},
 'all-active-add-saved':addAllActiveSaved,
 'room-tab':el=>selectRoomTab(el.dataset.id),
 'room-saved-sort':el=>{if(route==='room'&&tab==='saved'&&['attention','name','frequency'].includes(el.dataset.id)){roomSavedSort=el.dataset.id;render();}},'doing-tab':el=>{doingTab=el.dataset.id;search='';render()},'side-tab':el=>{sideTab=el.dataset.id;render()},
 view:()=>{detailed=!detailed;render()},'set-doing-view':el=>{doingDetailed=el.dataset.id==='detailed';try{localStorage.setItem(DOING_VIEW_KEY,doingDetailed?'detailed':'compact')}catch{}render()},'task-menu':el=>{const t=task(el.dataset.id);if(!t)return;dialog('Task actions · '+t.title,`<div class="doing-menu-grid">${button('✎ Edit task','edit-task',t.id)}${taskEditUndoButton(t.id)}${button(t.needsDone===true?'Remove from Needs Done':'Add to Needs Done','toggle-needs-done',t.id,'ghost')}${button('Mess impact · '+esc(String(t.messImpact||'normal')),'edit-mess-impact',t.id)}${t.id==='tidy-care:cat'?'':button('＋ Add subtask','add-child',t.id)}${button(stopwatch+' Timer','timer',t.id)}${button('Task Data','data-open-task',t.id)}${button(M.paused(t)?'Resume task':'Pause task','pause-task',t.id)}</div>${detail('More actions',`<div class="doing-menu-grid task-secondary-actions"> ${t.id==='tidy-care:cat'?'':!t.side?button('Move to Side Task','move-side-quest',t.id,'ghost'):!mainTaskMoveBlocker(board,t)?button('Move to main task','move-main-task',t.id,'ghost'):''}${t.id==='tidy-care:cat'?'':button('Save reusable','save-template',t.id)}${t.done&&!t.side&&!t.scheduleMakerManaged&&!t.tidyScheduleV3?button('Do again','library-reactivate',t.id,'ghost'):''}${t.id==='tidy-care:cat'?'':button('Delete task','delete-task',t.id)}</div>`)}${t.notes?`<p>${esc(t.notes).replace(/\n/g,'<br>')}</p>`:''}${t.tools?`<p class="small">Tools: ${esc(t.tools).replace(/\n/g,', ')}</p>`:''}${t.image?`<img class="attachment" src="${safeImage(t.image)}" alt="Task attachment">`:''}`)},search:()=>{uiSearch=!uiSearch;if(!uiSearch)search='';render();$('#task-search')?.focus()},
 'toggle-needs-done':el=>{if(change(b=>{const t=b.tasks.find(x=>x.id===el.dataset.id);if(!t||t.archived)throw Error('Task no longer available.');t.needsDone=t.needsDone!==true;}))closeDialog(true);},'choose-needs-done':()=>needsDoneChoices(),'add-task':()=>taskEditor(),'task-title-suggestion-use':el=>useTaskTitleSuggestion(el),'task-title-suggestion-dismiss':()=>dismissTaskTitleSuggestion(),'photo-task-import':()=>openPhotoTaskImport(),'photo-task-read':()=>readPhotoTaskList(),'edit-task':el=>taskEditor(task(el.dataset.id)),'undo-task-edit':el=>{const id=el.dataset.id,template=el.dataset.template==='true',token=el.dataset.editToken;confirmDialog('Undo last edit?','Restore the previous edited fields only. Recorded completions and timer history stay unchanged.',()=>{if(pendingExternal)throw Error('Tasks changed. Reopen the editor.');if(!change(b=>{M.undoTaskEdit(b,id,template,token);if(template&&L.duplicateSaved(b,b.features.templates.find(t=>t.id===id),id))throw Error('A saved task with the original name already exists. Nothing was undone.');}))return false;notice('Last edit undone.');return true;},'Undo edit');},'edit-mess-impact':el=>editTaskMessImpact(el.dataset.id),'move-side-quest':el=>{const t=task(el.dataset.id);if(!t||t.side)return;confirmDialog('Move to Side Task?',`Move “${t.title}” out of room tasks and into Side Tasks? Its room, subtasks and history stay attached.`,()=>{const ok=change(b=>{const moved=b.tasks.find(x=>x.id===el.dataset.id);if(moved){moved.side=true;moved.sideKind='organisation';}});if(ok)notice('Moved to Side Tasks');return ok;},'Move')},expand:el=>{const id=el.dataset.id;openTasks.has(id)?openTasks.delete(id):openTasks.add(id);render()},
 'move-main-task':moveToMainTask,
 'select-task':el=>change(b=>M.select(b,el.dataset.id,el.type==='checkbox'?el.checked:!task(el.dataset.id).doing)),
 'seasonal-home-complete':el=>completeSeasonalHomeTask(el.dataset.id),
 complete:el=>{const t=task(el.dataset.id);if(!t)return;if(!t.done&&hasTimedAttempt(t)){finishTimed(t.id);return;}const complete=()=>change(b=>M.finish(b,t.id,!t.done));if(!t.done&&t.children.some(c=>!c.done)){openTasks.add(t.id);confirmDialog('Done em all',`Complete all subtasks in ${t.title}?`,complete,'Done em all');}else complete()},
 'child-complete':el=>{const t=task(el.dataset.id),c=t?.children.find(c=>c.id===el.dataset.child);if(!t||!c)return;if(!c.done&&hasTimedAttempt(c)){finishTimed(t.id,c.id);return;}const run=()=>change(b=>M.completeChild(b,t.id,c.id,!c.done));if(!c.done&&confirmFinalChild(t,c.id,run))return;if(!c.done&&t.children.some(x=>x.parentId===c.id))confirmDialog('Done em all',`Complete all subtasks in ${c.title}?`,run,'Done em all');else run()},
 'child-menu':el=>{const t=task(el.dataset.id),c=t?.children.find(x=>x.id===el.dataset.child);if(!t||!c)return;dialog('Subtask actions · '+c.title,`<div class="doing-menu-grid">${button('First','focus-child-first',t.id,'ghost',`data-child="${esc(c.id)}"`)}${button('Last','focus-child-last',t.id,'ghost',`data-child="${esc(c.id)}"`)}${button(stopwatch+' Timer','timer',t.id,'',`data-child="${esc(c.id)}"`)}${button('Task Data','data-open-task',t.id,'ghost',`data-child="${esc(c.id)}"`)}${button('Edit','edit-child',t.id,'ghost',`data-child="${esc(c.id)}"`)}${button('+ Subtask','add-child',t.id,'ghost',`data-child="${esc(c.id)}"`)}</div>`)},'focus-child-first':el=>{closeDialog(true);childMove(el,true)},'focus-child-last':el=>{closeDialog(true);childMove(el,false)},
 'add-child':el=>childEditor(task(el.dataset.id),null,el.dataset.child||''),'edit-child':el=>{const t=task(el.dataset.id);childEditor(t,t.children.find(c=>c.id===el.dataset.child))},
 first:el=>change(b=>M.move(b,el.dataset.id,'first',route==='doing'&&['doing','seasonal'].includes(doingTab))),last:el=>change(b=>M.move(b,el.dataset.id,'last',route==='doing'&&['doing','seasonal'].includes(doingTab))),
 'child-first':el=>childMove(el,true),'child-last':el=>childMove(el,false),
 'delete-task':el=>{
  const plan=M.taskRemovalPlan(board,el.dataset.id),title=plan.other?'Delete another member’s task?':plan.unknown?'Delete task (creator unknown)?':'Delete task?';
  const description=`Remove “${plan.task.title}” and its subtasks ${plan.shared?'for everyone in this household':'from this device'}? ${plan.other?'Created by '+(plan.task.createdByName||'another member')+'. ':''}Completion history and points are kept.`;
  confirmDialog(title,description,()=>{
   if(pendingExternal)throw Error('Task changed on another device. Review the deletion again.');
   let tombstone;const page=pageKey();
   if(!change(b=>{tombstone=M.applyTaskRemoval(b,plan,M.uid());}))return false;
   deleted={plan,tombstone:tombstone?M.clone(task(plan.task.id)):null,page};render();return true;
  },'Delete');
 },
 'undo-delete':()=>{if(!deleted)return;const d=deleted;if(pendingExternal){notice('Task changed. Reopen the current household.');return;}if(change(b=>M.undoTaskRemoval(b,d.plan,d.tombstone))){deleted=null;render();}},

 choose:chooseDoingTasks,
 'choose-doing-all':chooseDoingTasksAndCare,
 collapse:el=>{const id=el.dataset.id,side=route==='side',doing=route==='doing',state=side?sideCollapsed:doing?doingCollapsed:collapsed,key=side?JSON.stringify([sideTab,id]):doing?`room:${id}`:id;state.has(key)?state.delete(key):state.add(key);render()},tools:el=>toolsDialog(el.dataset.id),focus:el=>startRoomFocus(el.dataset.id),'focus-room-choice':el=>startRoomFocus(el.dataset.id),'focus-start-clearway':el=>{closeDialog(true);openClearWay(el.dataset.id)},'focus-skip-clearway':el=>{closeDialog(true);openQuestFocus(el.dataset.id)},'focus-resume-as-saved':el=>{closeDialog(true);if(route==='focus'&&roomId===el.dataset.id)render();},'focus-hub-room':el=>startRoomFocus(el.dataset.id),'focus-hub-doing':openDoingFocus,clearway:el=>openClearWay(el.dataset.id),'clearway-room-choice':el=>{closeDialog(true);openClearWay(el.dataset.id)},'doing-focus':openDoingFocus,'focus-timer':focusTimer,
 timer:el=>timerDialog(task(el.dataset.id),el.dataset.child),
 'task-clock-estimate':el=>{const item=el.dataset.child?task(el.dataset.id)?.children.find(c=>c.id===el.dataset.child):task(el.dataset.id);if(!item||item.done)return;const input=editor.querySelector('#quest-timer-estimate');if(!input)return;const previous=Number(item.timerEstimateMs)||questEstimateMs(item),estimate=TIME.estimateInputMs(input,previous);if(estimate===previous)return;if(timerChange(el,t=>{if(t.done)throw Error('Task is already complete.');t.estimate=estimate/60000;t.timerEstimateMs=estimate;}))notice('Estimate saved.');},
 'task-clock-start':el=>{const item=el.dataset.child?task(el.dataset.id)?.children.find(c=>c.id===el.dataset.child):task(el.dataset.id);if(!item)return;const elapsedField=editor.querySelector('#quest-timer-elapsed-minutes');if(elapsedField?.validity?.badInput)throw Error('Enter elapsed time in minutes as a non-negative number.');const hours=editor.querySelector('[name="elapsedMinutesHours"]');if(hours?.validity?.badInput||hours?.validity?.stepMismatch)throw Error('Enter valid elapsed time.');const elapsed=Math.round((TIME.durationMinutes(hours?.value,elapsedField?.value)??0)*60000);const previous=Number(item.timerEstimateMs)||questEstimateMs(item),estimate=TIME.estimateInputMs(editor.querySelector('#quest-timer-estimate'),previous);void timerAlarmAudio?.prime();alarmSignals.delete(item.id);if(timerChange(el,t=>{if(estimate!==previous)t.estimate=estimate/60000;t.elapsed=elapsed;t.timerEstimateMs=estimate;t.startedAt=Date.now();t.alarmDismissed=false;t.alarmNextAtMs=0;})&&typeof cancelFocusBreakTimer==='function')cancelFocusBreakTimer();timerDialog(task(el.dataset.id),el.dataset.child||'');},
 'task-clock-toggle':el=>{const item=el.dataset.child?task(el.dataset.id)?.children.find(c=>c.id===el.dataset.child):task(el.dataset.id);if(!item)return;const starts=!item.startedAt;if(starts)void timerAlarmAudio?.prime();if(timerChange(el,t=>{if(t.startedAt){t.elapsed=M.time(t);t.startedAt=0;}else t.startedAt=Date.now();})&&starts&&typeof cancelFocusBreakTimer==='function')cancelFocusBreakTimer();timerDialog(task(el.dataset.id),el.dataset.child||'');},
 'task-clock-stop':el=>confirmDialog('Stop and discard this attempt?','The Task remains unfinished and this timer attempt will not affect its estimate.',()=>{const item=el.dataset.child?task(el.dataset.id)?.children.find(c=>c.id===el.dataset.child):task(el.dataset.id);if(!item)return false;alarmSignals.delete(item.id);const ok=timerChange(el,t=>{t.startedAt=0;t.elapsed=0;t.timerEstimateMs=0;t.alarmNextAtMs=0;t.alarmDismissed=true;});if(ok){closeDialog(true);notice('Timer discarded. Task remains unfinished.');}return ok;},'Discard timer'),
 'task-clock-quick-finish':el=>quickFinishTimed(el.dataset.id,el.dataset.child||''),
 'task-clock-finish':el=>finishTimed(el.dataset.id,el.dataset.child||''),
 'task-clock-distraction-back':el=>finishTimed(el.dataset.id,el.dataset.child||'',editor.querySelector('#quest-timer-note')?.value||''),
 'task-clock-continue':el=>{closeDialog(true);timerDialog(task(el.dataset.id),el.dataset.child||'');},
 'task-alarm-ack':el=>{const item=el.dataset.child?task(el.dataset.id)?.children.find(c=>c.id===el.dataset.child):task(el.dataset.id);timerChange(el,t=>{t.alarmDismissed=true;});if(item)alarmSignals.delete(item.id);timerDialog(task(el.dataset.id),el.dataset.child||'');},
 'task-alarm-more':el=>{const item=el.dataset.child?task(el.dataset.id)?.children.find(c=>c.id===el.dataset.child):task(el.dataset.id);timerChange(el,t=>{t.alarmNextAtMs=M.time(t)+5*60000;t.alarmDismissed=false;});if(item)alarmSignals.delete(item.id);timerDialog(task(el.dataset.id),el.dataset.child||'');},
 'task-clock-commit':el=>{const id=el.dataset.id,cid=el.dataset.child||'',kind=el.dataset.mode,note=editor.querySelector('#quest-timer-note')?.value||'',t=task(id),item=cid?t?.children.find(c=>c.id===cid):t;if(!t||!item)return;if(kind==='distracted'&&el.dataset.final!=='1'){distractionTimed(id,cid,note);return;}if(kind==='distracted'&&['[name="distractionMinutesHours"]','#quest-distraction-minutes'].some(sel=>{const v=editor.querySelector(sel)?.validity;return v?.badInput||v?.stepMismatch;}))throw Error('Enter a valid number for distracted time.');const distractionRaw=kind==='distracted'?TIME.durationMinutes(editor.querySelector('[name="distractionMinutesHours"]')?.value,editor.querySelector('#quest-distraction-minutes')?.value):null;if(kind==='distracted')TIME.distraction(M.time(item),distractionRaw);const save=()=>commitTimed(id,cid,kind,note,distractionRaw);if(cid&&confirmFinalChild(t,cid,save))return;if(!cid&&t.children.some(c=>!c.done)){confirmDialog('Done em all',`Complete all subtasks in ${t.title}? The timer outcome will be saved.`,save,'Done em all');}else if(save())closeDialog(true);},
 'focus-break-stop':()=>{cancelFocusBreakTimer();document.querySelector('[data-focus-break]')?.remove();notice('Five-minute Focus break timer stopped.');},
 'countdown-start':()=>{if(['[name=minutesHours]','[name=minutes]'].some(sel=>editor.querySelector(sel)?.validity?.badInput))throw Error('Enter valid hours and minutes.');const n=TIME.durationMinutes(editor.querySelector('[name=minutesHours]')?.value,editor.querySelector('[name=minutes]')?.value,1440);if(!(n>=1&&n<=1440&&Number.isInteger(n)))throw Error('Choose 1 to 1440 minutes.');void timerAlarmAudio?.prime();change(b=>b.features.countdownEndsAt=Date.now()+n*60000,{redraw:false,sync:false});updateClocks()},
 'countdown-stop':()=>{change(b=>b.features.countdownEndsAt=0,{redraw:false,sync:false});updateClocks()},
 'music-play':async()=>{if(!F().sound)throw Error('Enable Sounds in Settings first.');music?.pause();const track=editor.querySelector('[name=track]').value;music=new Audio(asset('audio/'+track+'.mp3'));music.loop=true;music.volume=soundVolume;await music.play()},'music-stop':()=>{music?.pause();music=null},'sound-preview':()=>{if(!F().sound)throw Error('Enable Sounds in Settings first.');playTimerAlert(true)},'settings-alarm-preview':()=>{if(!F().sound)throw Error('Enable Sounds in Settings first.');playTimerAlert(true)},
 'custom-cycle-add':()=>editCustomCycle(),
 'custom-cycle-edit':el=>editCustomCycle(el.dataset.id),
 'custom-cycle-insert-standard':()=>{const field=editor.querySelector('textarea[name="steps"]'),toggle=editor.querySelector('[name="embeddedStandard"]');if(!field||!toggle)return;if(/(?:^|\n)\s*\[(?:WASH|DRY|FINISH)\]\s*(?:$|\n)/.test(field.value)){notice('Standard steps are already in the list.');return;}const text=field.value.trimEnd();field.value=(text?text+'\n':'')+'[WASH]\n[DRY]\n[FINISH]';toggle.checked=true;dialogDirty=true;field.focus();},
 'custom-cycle-remove':el=>confirmDialog('Remove cycle definition?','Loads already started and completion history are kept.',()=>change(b=>M.removeCustomCycle(b,el.dataset.id),{sync:false}),'Remove cycle'),
 'custom-load-start':el=>change(b=>M.startCustomLoad(b,el.dataset.id)),
 'custom-load-step':el=>change(b=>M.completeCustomStep(b,el.dataset.id,Date.now(),false,el.dataset.route||'')),
 'custom-load-skip':el=>skipFinalLaundry('custom',el.dataset.id),
 'laundry-skip':el=>skipFinalLaundry('standard',Number(el.dataset.id)),
 'custom-load-undo':el=>change(b=>M.undoCustomStep(b,el.dataset.id,el.dataset.completionId)),
 'custom-load-pause':el=>pauseLaundryReminderDialog('custom',el.dataset.id),
 'laundry-pause':el=>pauseLaundryReminderDialog('standard',el.dataset.id),
 'laundry-resume':el=>resumeLaundryReminder('standard',el.dataset.id),
 'custom-load-resume':el=>resumeLaundryReminder('custom',el.dataset.id),
 'laundry-step':el=>change(b=>{const slot=Number(el.dataset.id);let l=b.features.laundry.find(l=>l.slot===slot);if(!l){l=M.clone(displayLoads().find(l=>l.slot===slot));b.features.laundry.push(l)}const oldRoute=l.route;if(el.dataset.route)l.route=el.dataset.route;M.laundry(b,slot);if(l._undo)l._undo.load.route=oldRoute;}),
 'laundry-undo':el=>change(b=>M.undoLaundry(b,Number(el.dataset.id))),
 'uniform-step':el=>change(b=>{const f=b.features;if(f.uniformIndex===1&&['darks','whites'].includes(el.dataset.id)&&!f.uniformSteps[1].includes(el.dataset.id))f.uniformSteps=f.uniformSteps.map(s=>s.replace(/darks/g,'{first}').replace(/whites/g,'darks').replace(/\{first\}/g,'whites'));M.uniform(b)}),
 'uniform-undo':()=>change(M.undoUniform),'uniform-pause':()=>dialog('Pause uniform',field('Days to pause (leave blank until resumed)','days','','number','min="1" max="3650"'),fd=>{const raw=String(fd.get('days'));if(raw&&Number(raw)<1)throw Error('Enter one or more days.');if(change(b=>{b.features.uniformPaused=true;b.features.uniformPauseUntil=raw?M.plus(M.date(),Number(raw)):''}))closeDialog(true)},{saveLabel:'Pause uniform'}),
 'uniform-resume':()=>change(b=>{b.features.uniformPaused=false;b.features.uniformPauseUntil='';M.refresh(b)}),
 'new-load':()=>confirmDialog('Add another wash load','Add a separate wash load? Choose rail or dryer when it is ready to dry.',()=>change(b=>{b.features.laundry.push({slot:Math.max(0,...b.features.laundry.map(l=>l.slot))+1,route:'',step:0,selected:false,manual:true,complete:false,revision:0});}),'Add wash load'),
 'laundry-oneoff':el=>change(b=>{const item=b.features.items.find(i=>i.id===el.dataset.id);item.done=el.checked;if(item.done){const record={id:M.uid(),taskId:item.id,title:item.text,room:'laundry',at:new Date().toISOString(),points:1,person:b.features.displayName,minutes:0,measured:false};item._win=record.id;b.features.wins.push(record)}else b.features.wins=b.features.wins.filter(w=>w.id!==item._win)}),
 notifications:async()=>{if(!('Notification'in window))throw Error('This browser does not support notifications.');const permission=await Notification.requestPermission();notice(permission==='granted'?'Browser reminders enabled while this page is open.':'Notifications were not enabled.')},
 calibrate:el=>{const r=room(el.dataset.id),mess=Math.round(M.mess(board,r)),detail=M.messBreakdown(board,r),rows=detail.items.map(x=>`<li><span>${x.parentTitle?`<small>${esc(x.parentTitle)} · </small>`:''}${esc(x.title)}</span><strong>+${x.contribution.toFixed(1)}%</strong></li>`).join(''),base=detail.adjustment?`<li><span>Calibration baseline</span><strong>+${detail.adjustment.toFixed(1)}%</strong></li>`:'',note=detail.capped?'Task values are before the overall score is capped at 100%.':'Current task contributions, before saving any slider change.',details=`<details class="mess-breakdown"><summary>More details · ${detail.items.length} task${detail.items.length===1?'':'s'}</summary><div class="mess-breakdown-content"><p class="small">${note}</p><ul>${rows}${base||''}${rows||base?'':'<li>No active tasks currently add to this room’s mess level.</li>'}</ul></div></details>`;dialog('Adjust mess level',`<p>${esc(r.name)}</p><label class="field">Mess level (0% spotless, 100% chaos)<input type="range" name="mess" min="0" max="100" value="${mess}"><output>${mess}% · ${esc(M.phrase(mess))}</output></label>${details}`,fd=>{const value=Number(fd.get('mess'));if(change(b=>M.calibrate(b,r.id,value)))closeDialog(true)});editor.querySelector('[name=mess]').oninput=e=>{const value=Number(e.target.value);editor.querySelector('output').textContent=`${value}% · ${M.phrase(value)}`}},
 // Creature taps are local, non-persistent interactions: never add tasks or alter mess level.
 'creature-react':el=>{
  const r=room(el.dataset.id);if(!r)return;
  const m=M.mess(board,r),state=m>=100?3:m>=5/14*100?2:m>0?1:0;
  const lines=['Looking lovely in here!','A little tidy-up would be nice.','One small task at a time.','We can tackle the chaos together!'];
  const phrase=lines[state],bubble=el.querySelector('.guardian-speech');
  if(bubble)bubble.textContent=phrase;
  el.classList.remove('is-reacting');void el.offsetWidth;
  el.classList.add('is-reacting');
  clearTimeout(el._reactionTimer);
  el._reactionTimer=setTimeout(()=>el.classList.remove('is-reacting'),2500);
  notice(phrase);
 },
 'settings-tab':el=>selectSettingsTab(el.dataset.id),
 'seasonal-display':el=>{try{seasonalDisplay=seasonalTheme.savePreference(localStorage,KEY,el.dataset.id,el.checked);render();}catch(e){el.checked=seasonalDisplay[el.dataset.id];notice('Could not save Seasonal display preference. '+e.message);}},
 setting:el=>{if(!['sound','reduceMotion','pauseWandering'].includes(el.dataset.id))return;const disableSound=el.dataset.id==='sound'&&!el.checked;if(change(b=>b.features[el.dataset.id]=el.checked)&&disableSound){music?.pause();music=null;timerAlarmAudio?.stop();stopChristmasJingle();}},
 'rename-room':el=>{const r=room(el.dataset.id);dialog('Rename room',field('Room name','name',r.name,'text','required'),fd=>{const name=String(fd.get('name')).trim();if(!name||board.rooms.some(x=>x.id!==r.id&&x.name.toLowerCase()===name.toLowerCase()))throw Error('Choose a unique room name.');if(change(b=>b.rooms.find(x=>x.id===r.id).name=name))closeDialog(true)})},
 'archive-room':el=>change(b=>{const r=b.rooms.find(r=>r.id===el.dataset.id);r.archived=!r.archived}),
 'room-first':el=>change(b=>{const r=b.rooms.find(r=>r.id===el.dataset.id);b.rooms=[r,...b.rooms.filter(x=>x.id!==r.id)]}),
 areas:el=>{const id=el.dataset.id;dialog('Areas · '+room(id).name,area('Area names — one per line','areas',(F().areas[id]||[]).join('\n')),fd=>{const names=[...new Set(String(fd.get('areas')).split('\n').map(x=>x.trim()).filter(Boolean))];if(change(b=>b.features.areas[id]=names))closeDialog(true)})},
 'library-room':el=>{libraryRoom=el.dataset.id||'all';libraryQuery='';libraryKind='all';libraryPriority='all';libraryTag='';navigate('library',null,'saved');},
 'library-tab':el=>{if(['saved','custom','occasional','seasonal'].includes(el.dataset.id)){libraryTab=el.dataset.id;rememberBackState();render();}},
 'library-occasional':()=>navigate('library',null,'occasional'),
 'library-seasonal':()=>navigate('library',null,'seasonal'),
 'seasonal-create':()=>seasonalWorkflowChooser(),
 'seasonal-edit':el=>seasonalWorkflowEditor(el.dataset.id),
 'seasonal-gift-shortcut':el=>{const r=SW?.giftRole(board,el.dataset.id);if(!r)return;if(r.preset==='christmas')return navigate(r.role==='wrap'?'christmas-wrap':'christmas-gifts',r.occurrenceId);giftView=['christmas','birthday'].includes(r.preset)?r.preset:'all';giftPersonTab='all';giftStatusTab='needs-wrap';navigate('gifts');},
 'seasonal-note-add':el=>seasonalNoteEditor(el.dataset.occurrenceId,el.dataset.id),
 'seasonal-note-edit':el=>seasonalNoteEditor(el.dataset.occurrenceId,'',el.dataset.id),
 'seasonal-note-toggle':el=>{seasonalOpenId=el.dataset.occurrenceId;change(b=>Object.assign(b,SW.noteChange(b,el.dataset.occurrenceId,'toggle',{id:el.dataset.id,itemId:el.dataset.itemId},M.date())));},
 'seasonal-note-delete':el=>seasonalNoteDelete(el.dataset.occurrenceId,el.dataset.id),
 'doing-collapse-seasonal':el=>{const key=`seasonal:${el.dataset.id}`;doingCollapsed.has(key)?doingCollapsed.delete(key):doingCollapsed.add(key);render()},
 'seasonal-open':el=>{seasonalOpenId=el.dataset.id;if(route==='seasonal')render();else navigate('seasonal');},
 'library-ideas':libraryIdeas,
 'library-find-existing':libraryFindExisting,
 'library-save-custom':el=>{if(change(b=>L.saveCustom(b,el.dataset.id,M)))notice('Saved to reusable tasks.');},
 'library-hide-custom':el=>{if(change(b=>L.hideCustom(b,el.dataset.id),{sync:false}))notice('Removed from your library. Undo is available for 24 hours.');},
 'library-undo-removal':el=>{if(pendingExternal)throw Error('Library changed. Reopen the list.');const kind=el.dataset.kind;if(change(b=>L.undoLibraryRemoval(b,kind,el.dataset.id,Number(el.dataset.removedAt)),{sync:kind==='saved'}))notice('Restored to the library.');},
 'library-remove-saved':el=>{if(change(b=>L.hideSaved(b,el.dataset.id)))notice('Removed from the library. Undo is available for 24 hours.');},
 'data-open-task':el=>{dataReturnScroll=window.scrollY;dataTaskId=el.dataset.child||el.dataset.id;dataView='task-times';if(editor.open)closeDialog(true);if(route==='data')render();else navigate('data');},
 'data-one-off-toggle':el=>{const id=el.dataset.id,existing=board.tasks.find(t=>t.id===id||t.children.some(c=>c.id===id)),current=existing?.id===id?existing:existing?.children.find(c=>c.id===id);if(!current)throw Error('Task no longer exists.');const nextStatus=!current.oneOff;if(change(b=>{const parent=b.tasks.find(t=>t.id===id||t.children.some(c=>c.id===id)),target=parent?.id===id?parent:parent?.children.find(c=>c.id===id);if(!target)throw Error('Task no longer exists.');target.oneOff=nextStatus;}))notice(nextStatus?'Marked one-off. Existing records are kept.':'One-off status removed.');},
 'data-task-back':()=>{dataTaskId='';render();requestAnimationFrame(()=>window.scrollTo(0,dataReturnScroll));},
 'data-family-date':el=>openFamilyCompletionDate(el),
 'data-bulk-date':()=>openBulkDateCorrection(),
 'data-edit-completion':el=>editDataCompletion(el.dataset.id),
 'data-rename-completion':el=>renameDataCompletion(el.dataset.id),
 'data-date-person-completion':el=>editDataCompletionDatePerson(el.dataset.id),
 'data-undo-completion':el=>undoDataRecord(el.dataset.id),
 'data-remove-quick-completion':el=>undoDataRecord(el.dataset.id),
 'data-export-quest':el=>{const id=el.dataset.id,rootTask=task(id)||board.tasks.find(x=>x.children.some(c=>c.id===id)),found=rootTask?.id===id?rootTask:rootTask?.children.find(c=>c.id===id);if(!rootTask||!found)throw Error('Task no longer available. No export was created.');const rows=window.TidyTaskData?.perQuest(board,id,TIME.ownerOf(board));if(!rows)throw Error('Task Data is unavailable.');const safeTitle=String(found.title||'Task').replace(/[^a-z0-9_-]+/gi,'-').slice(0,48).replace(/^-+|-+$/g,'')||'Task';const backup={format:'tidyish-quest-history-v2',exportedAt:new Date().toISOString(),task:{id:found.id,room:rootTask.room,title:found.title},completed:rows.wins,attempts:rows.attempts,olderSummaries:rows.archives};download(`Tidyish-${safeTitle}-${M.date()}.json`,JSON.stringify(backup,null,2));},
 'data-pick-task':()=>dialog('Open Task Data',board.tasks.map(t=>button(esc(t.title),'data-open-task',t.id,'wide ghost')).join('')||'<p>No tasks available.</p>'),
 'data-exclude-time':el=>confirmDialog('Exclude this time from learning?', 'Only the estimate changes. The saved duration and note stay here, and any existing shared copy is left unchanged.',()=>change(b=>{const row=b.features.questTimings.find(r=>r.id===el.dataset.id);if(!row)throw Error('Attempt not found.');row.excludedFromLearning=true;}),'Exclude time'),
 'data-archive-quest-history':el=>{const id=el.dataset.id,cutoff=document.querySelector('[name="historyBeforeDate"]')?.value,TD=window.TidyTaskData;if(!TD)throw Error('Task Data is unavailable.');const plan=TD.planArchive(board,id,cutoff);if(!plan.removedWins.length&&!plan.removedAttempts.length){notice('No removable history exists before that date.');return;}const rootTask=task(id)||board.tasks.find(x=>x.children.some(c=>c.id===id)),subject=rootTask?.id===id?rootTask:rootTask?.children.find(c=>c.id===id),safeTitle=String(subject?.title||'Task').replace(/[^a-z0-9_-]+/gi,'-').slice(0,48)||'Task',backup={format:'tidyish-old-task-history-v1',exportedAt:new Date().toISOString(),task:{id,title:subject?.title||'',room:rootTask?.room||''},beforeDate:cutoff,completionRecords:plan.removedWins,attemptRecords:plan.removedAttempts};download(`Tidyish-${safeTitle}-history-before-${cutoff}.json`,JSON.stringify(backup,null,2));confirmDialog('Export started — remove old detail?',`${plan.removedWins.length} completion records and ${plan.removedAttempts.length} attempt records are in the export. Keep that file before continuing. The latest completion, newest eight valid times per member and Task, fastest valid time, noted attempts, points and completion totals are preserved.`,()=>{let result;if(!change(b=>{result=TD.applyArchive(b,TD.planArchive(b,id,cutoff));}))return false;notice(`Old detail removed. ${result.winsRemoved} completions and ${result.attemptsRemoved} attempts were summarized; points and estimate basis were preserved.`);return true;},'Remove old detail');},
 'library-open-room':el=>navigate('room',el.dataset.id),
 'library-edit-task':el=>{const t=task(el.dataset.id);if(t)taskEditor(t);},
 'library-reactivate':el=>{const id=el.dataset.id,t=task(id);if(!t||!t.done)return;confirmDialog('Do this Task again?',`Restart ${t.title}? Your previous completions and points will stay in Task Data.`,()=>change(b=>M.reactivate(b,id)),'Do again');},
 'calendar-choose':()=>calendarChoose(),
 'occasional-toggle-calendar':()=>notice('All Occasional Essentials belong on Calendar.'),
 'occasional-activate':el=>{const id=el.dataset.id;if(pendingExternal){notice('Data changed. Reopen the task list.');return;}if(change(b=>OCC.activate(b,id,M)))notice('Added to task list.');},
 'occasional-add':el=>occasionalEditor(null,el.dataset.id||''),
 'occasional-edit':el=>occasionalEditor(task(el.dataset.id)),
 'occasional-done':el=>confirmDialog('Complete this occasional job?', 'This records one point and starts the next interval from the real completion date.',()=>change(b=>OCC.complete(b,el.dataset.id,M)),'Complete'),
 'occasional-undo':el=>confirmDialog('Undo last occasional completion?', 'This removes only the most recent recorded win and restores the previous due date.',()=>change(b=>OCC.undo(b,el.dataset.id)),'Undo'),
 'occasional-delete':el=>confirmDialog('Delete occasional job?', 'The job will be removed, but its historical completion records and points remain.',()=>change(b=>{b.tasks=b.tasks.filter(t=>t.id!==el.dataset.id);b.doingOrder=b.doingOrder.filter(x=>x!==el.dataset.id)}),'Delete job'),
 // Promote the existing Cat Tray care identity only on explicit action.
 'cat-tray-select':()=>change(b=>{
  const current=CARE.catTask(b);
  if(current?.doing&&!current.done){M.select(b,current.id,false);delete b.features.catTrayDoingNow;return;}
  if(!current&&CARE.legacyCatPending(b)){delete b.features.catTrayDoingNow;return;}
  CARE.prepareCatTask(b,M,{select:true,reopen:true});
 }),
 'cat-tray-open-task':()=>change(b=>CARE.prepareCatTask(b,M,{reopen:true})),
 'cat-tray-reopen':()=>change(b=>CARE.prepareCatTask(b,M,{reopen:true})),
 'cat-tray-timer':()=>{const current=CARE.catTask(board);if(current){timerDialog(current);return;}if(change(b=>CARE.prepareCatTask(b,M)))timerDialog(CARE.catTask(board));},
 'cat-tray-focus':()=>{if(change(b=>CARE.prepareCatTask(b,M,{reopen:true})))startRoomFocus('cats');},
 'care-done':el=>{
  const id=el.dataset.id;
  if(id==='cat'){
   const current=CARE.catTask(board);
   if(current?.done)return;
   if(current&&hasTimedAttempt(current)){finishTimed(current.id);return;}
   return change(b=>{
    if(el.dataset.doingNow&&!CARE.legacyCatPending(b))throw Error('Cat Tray is no longer selected.');
    const t=CARE.prepareCatTask(b,M);
    if(t.done)throw Error('Cat Tray is already complete. Choose Do again first.');
    M.finish(b,t.id,true);
   });
  }
  return change(b=>{if(el.dataset.doingNow&&!CARE.doingSelected(b,id))throw Error('Care task is no longer selected.');CARE.complete(b,id,M.uid);});
 },
 'care-undo':el=>{const id=el.dataset.id,winId=el.dataset.completionId;if(!winId)return;confirmDialog('Undo last care completion?','This removes only the selected completion and its point.',()=>change(b=>{
  const win=CARE.wins(b,id).find(w=>w.id===winId);if(!win)throw Error('That completion is no longer available.');
  if(id==='cat'&&win._kind!=='care'&&CARE.catTask(b)){
   const TD=window.TidyTaskData,plan=TD?.completionUndoPlan(b,winId);if(!plan?.allowed)throw Error(plan?.reason||'This completion cannot be undone safely.');
   TD.applyCompletionUndo(b,winId,plan.signature,{M,CARE,OCC,owner:TIME.ownerOf(b)});
  }else if(!CARE.undo(b,id,winId))throw Error('That completion is no longer available.');
 }),'Undo last');},
 'care-add':()=>careEditor(),
 'care-edit':el=>careEditor(el.dataset.id),
 'care-delete':el=>removeCareDefinition(el.dataset.id),
 'quick-tile':el=>quickTile(el),
 'quick-undo':el=>{const id=el.dataset.id,winId=el.dataset.completionId;if(!winId)return;confirmDialog('Undo last quick completion?','Only the selected completion and its point will be removed.',()=>{if(!change(b=>{if(!CARE.littleUndo(b,id,winId))throw Error('That completion is no longer available. No other completion was removed.');},{redraw:false}))return false;if(quickFeedback.get(id)?.winId===winId)quickFeedback.delete(id);render();return true;},'Undo last');},
 'quick-add':()=>quickEditor(),
 'quick-edit':el=>quickEditor(el.dataset.id),
 'quick-info':el=>quickHistory(el.dataset.id),
 'quick-options':el=>quickOptions(el.dataset.id),
 'quick-delete':el=>confirmDialog('Delete Little & Often task?','Remove this counter from the list for everyone. Its previous completions and points remain in Task Data.',()=>change(b=>CARE.archiveQuick(b,el.dataset.id)),'Delete'),
 'quick-history-undo':el=>{const id=el.dataset.id,winId=el.dataset.completionId;confirmDialog('Undo this completion?','Only this recorded completion and its point will be removed.',()=>{if(!change(b=>{if(!CARE.littleUndo(b,id,winId))throw Error('Completion no longer available.');}))return false;if(quickFeedback.get(id)?.winId===winId)quickFeedback.delete(id);return true;},'Undo');},

 'recommend-focus':el=>{const t=task(el.dataset.id);if(!t||!REC.eligible(dailyLogHistoryBoard().tasks.find(x=>x.id===t.id)||t,'',M.date(),dailyLogHistoryBoard()))return;if(t.done&&!change(b=>M.reactivate(b,t.id)))return;const target=t.room||rooms()[0]?.id;if(editor.open)closeDialog(true);openQuestFocus(target);const session=Q?.get?.();if(session?.phase==='pick'&&!session.startedIds?.length&&!session.questIds?.length)Q.pick?.(t.id);},
 'what-next-open':el=>openWhatNext(el.dataset.id||''),
 'recommend-doing':el=>change(b=>{const t=b.tasks.find(x=>x.id===el.dataset.id);const core=window.TidyDailyLogCore,view=core?.projectCompletionDates?core.projectCompletionDates(b,{schemaVersion:1,records:b.features.dailyLogRecords||[],rewashes:b.features.dailyLogRewashes||[]}):b;if(!REC.eligible(view.tasks.find(x=>x.id===t?.id),'',M.date(),view))throw Error('Task is not currently due.');if(t.done)M.reactivate(b,t.id);M.select(b,t.id,true)}),
 'recommend-options':el=>{const r=el.dataset.id;dialog('Suggested Task limits',field('Time available (0 for any)','minutes',30,'number','min="0" max="1440"')+field('Number of Tasks (0 for any)','count',3,'number','min="0" max="100"'),fd=>{const rows=REC?.rank(dailyLogHistoryBoard(),{room:r,maxMinutes:TIME.durationMinutes(fd.get('minutesHours'),fd.get('minutes'),1440)??0,maxTasks:Number(fd.get('count')),includeSaved:true})||[];closeDialog(true);dialog('Your suggested Tasks',rows.map(row=>`<div class="new-next-row"><strong>${esc(row.task.title)}</strong><div class="row">${row.saved?button('Choose saved task','activate-template',row.id,'ghost'):button('Focus','recommend-focus',row.id,'ghost')+button('Doing Now','recommend-doing',row.id,'ghost')}</div></div>`).join('')||'<p>None fit this limit.</p>');},{saveLabel:'Show suggestions'});},
 'library-add-suggestion':el=>{const item=L?.suggestion(el.dataset.id);if(!item)return;confirmDialog('Add suggested Task?',`Add ${item.title} to ${room(item.room)?.name||'this room'}? Suggestions are never imported without your confirmation.`,()=>change(b=>L.addSuggestion(b,item.id,M)),'Add Task');},
 'save-template':el=>{if(change(b=>L.saveFromTask(b,el.dataset.id,M)))notice('Reusable task saved')},
 'task-editor-tab':el=>{if(dialogDirty&&!confirm('Discard unsaved changes and switch tabs?'))return;taskEditor(null,false,el.dataset.id)},
 'edit-saved-child':el=>savedChildEditor(el.dataset.id,el.dataset.child),'new-template':()=>taskEditor(null,true),'edit-template':el=>taskEditor(F().templates.find(t=>t.id===el.dataset.id),true),
 'hide-template':el=>{if(change(b=>L.hideSaved(b,el.dataset.id)))notice('Removed from the library. Undo is available for 24 hours.');},'restore-template':el=>{if(pendingExternal)throw Error('Library changed. Reopen the list.');const at=el.dataset.removedAt?Number(el.dataset.removedAt):undefined;return change(b=>L.restoreHiddenSaved(b,el.dataset.id,at));},
 'activate-template':el=>{const t=F().templates.find(t=>t.id===el.dataset.id);if(!t)return;const needsDone=route==='doing'&&doingTab==='attention';dialog('Add '+t.title,rooms().map(r=>check(r.name,'room',r.id===t.room,`value="${esc(r.id)}"`)).join('')+check('Add to Doing Now','doing'),fd=>{const rs=fd.getAll('room');if(!rs.length)throw Error('Choose a room.');if(change(b=>{const added=L.activateSaved(b,t.id,rs,fd.has('doing'),M);if(needsDone)for(const item of added){const task=b.tasks.find(x=>x.id===item.taskId);if(task)task.needsDone=true;}}))closeDialog(true)},{saveLabel:'Add to selected rooms'})},
 'resume-paused-task':el=>resumePausedTask(el.dataset.id),
 'pause-task':el=>{const t=task(el.dataset.id);if(!t)return;if(M.paused(t)){resumePausedTask(t.id);return;}dialog('Pause task','<p class="small">Pauses this task for everyone in the household. Its Doing Now selection is kept.</p>'+field('Days to pause (blank until resumed)','days','','number','min="1" max="3650" step="1"'),fd=>{const n=String(fd.get('days')??'').trim();if(n&&(!Number.isInteger(Number(n))||Number(n)<1||Number(n)>3650))throw Error('Enter a whole number from 1 to 3650.');if(typeof pendingExternal!=='undefined'&&pendingExternal)throw Error('Tasks changed. Reopen the task.');if(change(b=>{const current=b.tasks.find(x=>x.id===t.id);if(!current)throw Error('Task no longer exists.');current.paused=true;current.pauseUntil=n?M.plus(M.date(),Number(n)):'';}))closeDialog(true)},{saveLabel:'Pause'})},
 'new-side-tab':()=>dialog('New side task tab',field('Tab name','name','','text','required'),fd=>{const name=String(fd.get('name')).trim();if(!name)throw Error('Enter a name.');if(change(b=>b.features.sideTabs.push({id:M.uid(),name})))closeDialog(true)}),
 'homeless-remove':el=>confirmDialog('Remove item?','Remove this item from the room’s homeless list?',()=>change(b=>b.features.items=b.features.items.filter(i=>i.id!==el.dataset.id)),'Remove'),
 export:exportBoard,'export-raw-recovery':exportRawRecovery,'csv-template':()=>download('Tidy-ish-custom-tasks.csv','title,room,sidequest,tools,notes\n"Example task","Kitchen",false,"Cloth",""\n','text/csv'),
 'close-dialog':()=>closeDialog()
};
function childMove(el,first){change(b=>{const t=b.tasks.find(t=>t.id===el.dataset.id),c=t.children.find(c=>c.id===el.dataset.child),family=new Set([c.id]);for(let i=0;i<t.children.length;i++)t.children.forEach(x=>{if(family.has(x.parentId))family.add(x.id)});const block=t.children.filter(x=>family.has(x.id)),rest=t.children.filter(x=>!family.has(x.id));let target=first?rest.findIndex(x=>x.parentId===c.parentId):rest.findLastIndex(x=>x.parentId===c.parentId)+1;if(target<0)target=rest.length;rest.splice(target,0,...block);t.children=rest;});}
function timerChange(el,edit){const current=task(el.dataset.id),item=el.dataset.child?current?.children.find(c=>c.id===el.dataset.child):current;if(M.forgottenTaskTimer?.(item,Date.now())){discardOvernightTimers();timerDialog(task(el.dataset.id),el.dataset.child||'');return false;}const result=change(b=>{const t=b.tasks.find(t=>t.id===el.dataset.id),item=el.dataset.child?t.children.find(c=>c.id===el.dataset.child):t;edit(item)},{redraw:false});updateClocks();return result;}
document.addEventListener('keydown',settingsTabKey);
document.addEventListener('keydown',e=>{const slice=e.target.closest?.('.data-donut-slice[data-action]');if(!slice||!['Enter',' '].includes(e.key))return;e.preventDefault();slice.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}));});
document.addEventListener('click',async e=>{const el=e.target.closest('[data-action]');if(!el)return;if(el.dataset.action.startsWith('quest-')&&Q?.handle(el))return;if(el.dataset.action.startsWith('place-')&&handlePlaceAction(el))return;const action=actions[el.dataset.action]||window.TidySharing?.actions?.[el.dataset.action];if(!action)return;try{await action(el);}catch(err){notice(err.message)}});
let placeGesture=null;
document.addEventListener('pointerdown',e=>{const grip=e.target.closest('[data-place-drag]');if(route!=='locations'||!grip||e.button!==0)return;const card=grip.closest('[data-place-entry]');if(!card)return;const g={pointer:e.pointerId,id:card.dataset.placeEntry,grip,card,x:e.clientX,y:e.clientY,armed:false,drop:'',hold:null};placeGesture=g;if(e.pointerType==='touch'||e.pointerType==='pen')g.hold=setTimeout(()=>{if(placeGesture!==g)return;g.armed=true;g.card.classList.add('place-dragging');document.body.classList.add('place-dragging');try{g.grip.setPointerCapture(e.pointerId)}catch{}},260);});
document.addEventListener('pointermove',e=>{const g=placeGesture;if(!g||g.pointer!==e.pointerId)return;const distance=Math.hypot(e.clientX-g.x,e.clientY-g.y);if(!g.armed&&e.pointerType==='mouse'&&distance>6){g.armed=true;g.card.classList.add('place-dragging');document.body.classList.add('place-dragging')}else if(!g.armed&&distance>10){clearTimeout(g.hold);placeGesture=null;return;}if(!g.armed)return;e.preventDefault();document.querySelectorAll('.place-drop-target').forEach(x=>x.classList.remove('place-drop-target'));const target=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('[data-place-drop]');if(target&&target.dataset.placeDrop!==fLocationArea(g.id)){g.drop=target.dataset.placeDrop;target.classList.add('place-drop-target')}else g.drop='';});
function fLocationArea(id){return F().locationEntries.find(x=>x.id===id)?.areaId||'';}
document.addEventListener('pointerup',e=>{const g=placeGesture;if(!g||g.pointer!==e.pointerId)return;clearTimeout(g.hold);const target=g.drop;g.card.classList.remove('place-dragging');document.body.classList.remove('place-dragging');document.querySelectorAll('.place-drop-target').forEach(x=>x.classList.remove('place-drop-target'));placeGesture=null;if(target)change(b=>LOC.moveEntry(b.features,b.rooms,g.id,target,'place-move-'+M.uid()));});
document.addEventListener('pointercancel',e=>{if(!placeGesture||placeGesture.pointer!==e.pointerId)return;clearTimeout(placeGesture.hold);placeGesture.card.classList.remove('place-dragging');document.body.classList.remove('place-dragging');document.querySelectorAll('.place-drop-target').forEach(x=>x.classList.remove('place-drop-target'));placeGesture=null;});
document.addEventListener('submit',async e=>{if(e.target.id==='modal-form'||e.target.closest('.tac'))return;e.preventDefault();const fd=new FormData(e.target);try{switch(e.target.id){case 'laundry-config':{const values=Object.fromEntries(fd);if(['wash','railTransfer','dryerTransfer','railFinish','dryerFinish'].some(k=>!values[k].trim()))throw Error('Enter a name for every step.');const steps=values.uniformSteps.split('\n').map(s=>s.trim()).filter(Boolean);if(!steps.length)throw Error('Keep at least one uniform step.');change(b=>{const f=b.features,current=f.uniformSteps[f.uniformIndex];Object.assign(f,values,{uniformSteps:steps});if(f.uniformIndex>=0)f.uniformIndex=Math.max(0,steps.indexOf(current))});notice('Cycle saved; load progress kept');break;}
case 'oneoff-form':if(fd.get('title').trim())change(b=>b.features.items.unshift({id:M.uid(),kind:'laundry',text:fd.get('title').trim(),done:false}));break;
case 'homeless-form':if(fd.get('title').trim())change(b=>b.features.items.unshift({id:M.uid(),kind:'homeless',text:fd.get('title').trim(),location:roomId}));break;
case 'add-room':{const name=String(fd.get('name')).trim();if(!name||board.rooms.some(r=>r.name.toLowerCase()===name.toLowerCase()))throw Error('Choose a unique room name.');change(b=>b.rooms.push({id:M.uid(),name,art:'hall-background.png',header:null,mess:0,capacity:14,calibration:'',archived:false}));break;}
case 'name-form':change(b=>b.features.displayName=String(fd.get('name')).trim());notice('Name saved');break;
case 'tools-form':change(b=>b.features.tools=[...new Set(String(fd.get('tools')).split('\n').map(s=>s.trim()).filter(Boolean))]);notice('Tools saved');break;
default:await window.TidySharing?.submit?.(e.target,fd);}}catch(err){notice(err.message)}});
 document.addEventListener('input',e=>{if(e.target.name!=='title'||!taskTitleSuggestionState||!editor.contains(e.target))return;const state=taskTitleSuggestionState;if(state.applying)return;const value=String(e.target.value||'').trim(),host=editor.querySelector('[data-task-title-suggestion]');if(state.appliedTitle&&value!==state.appliedTitle){state.appliedTitle='';state.appliedFrom='';state.selectedRecentId='';state.selectedTemplateId='';editor.querySelector('[name="addToLibrary"]')?.closest('label')?.classList.remove('add-to-library-highlight');}if(state.dismissedTitle&&value!==state.dismissedTitle)state.dismissedTitle='';hideTaskTitleSuggestions();if(value)taskTitleSuggestionTimer=setTimeout(renderTaskTitleSuggestion,130);});
 document.addEventListener('change',e=>{if(!['room','side'].includes(e.target.name)||!taskTitleSuggestionState||!editor.contains(e.target))return;taskTitleSuggestionState.dismissedTitle='';hideTaskTitleSuggestions();renderTaskTitleSuggestion();});
 // Arrow keys, Enter and Escape are available alongside touch/click and Tab.
 document.addEventListener('keydown',e=>{
  if(!taskTitleSuggestionState||!editor.open)return;
  const title=editor.querySelector('#modal-form [name="title"]');
  const options=[...editor.querySelectorAll('.task-autocomplete-choice')];
  const index=options.indexOf(document.activeElement),atTitle=document.activeElement===title;
  if(e.key==='Escape'&&(atTitle||index>=0)&&options.length){e.preventDefault();dismissTaskTitleSuggestion();return;}
  if(atTitle&&options.length&&e.key==='ArrowDown'){e.preventDefault();options[0].focus();return;}
  if(atTitle&&options.length&&e.key==='Enter'){e.preventDefault();options[0].click();return;}
  if(index>=0&&(e.key==='ArrowDown'||e.key==='ArrowUp')){
   e.preventDefault();
   const next=e.key==='ArrowDown'?options[(index+1)%options.length]:index===0?null:options[index-1];
   if(next)next.focus();else title?.focus();
  }
 });
 // Dismiss immediately when the user leaves the title/suggestions, including Tab.
 document.addEventListener('pointerdown',e=>{
  if(!taskTitleSuggestionState||!editor.open||e.target.closest('.task-title-autocomplete'))return;
  hideTaskTitleSuggestions({dismiss:true});
 });
 document.addEventListener('focusin',e=>{
  if(!taskTitleSuggestionState||!editor.open||e.target.closest('.task-title-autocomplete'))return;
  hideTaskTitleSuggestions({dismiss:true});
 });
 window.addEventListener('resize',()=>positionTaskTitleSuggestions(true));
 window.visualViewport?.addEventListener('resize',()=>positionTaskTitleSuggestions(true));
 window.visualViewport?.addEventListener('scroll',()=>positionTaskTitleSuggestions(false));
 editor.addEventListener('scroll',()=>positionTaskTitleSuggestions(false),{passive:true});
 // Some browsers defer visual viewport resize events during keyboard animation.
 if(typeof ResizeObserver==='function')new ResizeObserver(()=>positionTaskTitleSuggestions(true)).observe(editor);
 let librarySearchTimer;document.addEventListener('input',e=>{if(e.target.id==='quest-library-query'){libraryQuery=e.target.value;const cursor=e.target.selectionStart;clearTimeout(librarySearchTimer);librarySearchTimer=setTimeout(()=>{if(route!=='library')return;render();const input=$('#quest-library-query');input?.focus();try{input?.setSelectionRange(cursor,cursor)}catch{}},180);}});
document.addEventListener('pointerdown',()=>{if(F().sound)void timerAlarmAudio?.prime();},{capture:true});
document.addEventListener('keydown',()=>{if(F().sound)void timerAlarmAudio?.prime();},{capture:true});
document.addEventListener('input',e=>{if(e.target.id!=='focus-sound-volume')return;soundVolume=Math.min(.3,Math.max(0,Number(e.target.value)/100||0));timerAlarmAudio?.setVolume(soundVolume);const output=$('#focus-sound-output');if(output)output.value=Math.round(soundVolume*100)+'%';if(music)music.volume=soundVolume;if(christmasJingle)christmasJingle.volume=soundVolume;});
document.addEventListener('change',e=>{if(e.target.id!=='focus-sound-volume')return;try{localStorage.setItem(SOUND_VOLUME_KEY,String(soundVolume));}catch{notice('Sound level will reset when this tab closes.');}});
editor.addEventListener('change',e=>{if(e.target.name!=='type')return;const days=editor.querySelector('[data-care-custom-days]');if(days){days.hidden=days.disabled=e.target.value!=='interval';}});
document.addEventListener('change',e=>{if(e.target.name!=='timerAlarmTone')return;if(!timerAlarmAudio?.setTone(e.target.value))return;timerAlarmTone=e.target.value;try{localStorage.setItem(TIMER_ALARM_TONE_KEY,timerAlarmTone);}catch{notice('Timer alarm tune will reset when this tab closes.');}void timerAlarmAudio.prime();});
let locationSearchTimer;document.addEventListener('input',e=>{if(e.target.id==='place-search'){locationSearch=e.target.value;const cursor=e.target.selectionStart;clearTimeout(locationSearchTimer);locationSearchTimer=setTimeout(()=>{if(route!=='locations')return;render();const input=$('#place-search');input?.focus();try{input?.setSelectionRange(cursor,cursor)}catch{}},160);}});
document.addEventListener('change',e=>{const key=e.target.name;if(route!=='library'||!['libraryRoom','libraryKind','libraryPriority','libraryTag'].includes(key))return;({libraryRoom:v=>libraryRoom=v,libraryKind:v=>libraryKind=v,libraryPriority:v=>libraryPriority=v,libraryTag:v=>libraryTag=v})[key](e.target.value);render();});
let searchTimer;
document.addEventListener('input',e=>{
 if(!['task-search','room-library-search'].includes(e.target.id))return;
 const input=e.target,id=input.id,originRoute=route,originRoom=roomId,originTab=tab;
 search=input.value;clearTimeout(searchTimer);
 if(id==='room-library-search'){
  if(!e.isComposing&&input===currentRoomLibrarySearch())refreshRoomLibraryResults();
  return;
 }
 const start=input.selectionStart;
 searchTimer=setTimeout(()=>{if(route!==originRoute||roomId!==originRoom||tab!==originTab)return;render();const next=$('#'+id);next?.focus({preventScroll:true});try{next?.setSelectionRange(start,start)}catch{}},180);
});
document.addEventListener('compositionend',e=>{if(e.target===currentRoomLibrarySearch()){search=e.target.value;refreshRoomLibraryResults();}});
document.addEventListener('focusout',e=>{
 if(e.target.id!=='room-library-search'||!roomLibraryRedrawDeferred)return;
 clearTimeout(roomLibraryBlurTimer);roomLibraryBlurTimer=setTimeout(()=>{if(roomLibraryRedrawDeferred&&document.activeElement!==currentRoomLibrarySearch()){roomLibraryRedrawDeferred=false;render();}},250);
});
// Reordering never creates/deletes tasks, changes completion, or touches history.
function reorderChild(rootId,from,to,after=false){
 if(from===to)return;
 const t=task(rootId),source=t?.children.find(c=>c.id===from),dest=t?.children.find(c=>c.id===to);
 if(!source||!dest||(source.parentId||'')!==(dest.parentId||'')){notice('Move subtasks within the same parent.');return;}
 change(b=>{
  const root=b.tasks.find(t=>t.id===rootId),family=new Set([from]);
  for(let i=0;i<root.children.length;i++)root.children.forEach(c=>{if(family.has(c.parentId))family.add(c.id)});
  const moving=root.children.filter(c=>family.has(c.id));
  const remaining=root.children.filter(c=>!family.has(c.id)),index=remaining.findIndex(c=>c.id===to);
  if(index<0)return;
  remaining.splice(index+(after?1:0),0,...moving);root.children=remaining;
 });
}
// Stage 10G: subtasks can be moved between siblings OR lifted back to a root task.
// A subtask's ID and all of its descendants survive. No changes to wins/history.
function liftChildToRoot(b,rootId,childId,targetId,after,view){
 const root=b.tasks.find(t=>t.id===rootId),target=b.tasks.find(t=>t.id===targetId);
 const child=root?.children?.find(c=>c.id===childId);
 if(!root||!target||!child||child.done||root.done||root.paused||target.done||target.paused||M.repeat(root)||M.repeat(target))throw Error('Only active, non-recurring subtasks can be moved out.');
 if(targetId!==rootId&&!D.canMove(b,rootId,targetId,view))throw Error('Keep subtasks in their current room and section.');
 const family=new Set([childId]);
 for(let i=0;i<root.children.length;i++)for(const c of root.children)if(family.has(c.parentId))family.add(c.id);
 const branch=root.children.filter(c=>family.has(c.id));
 const descendants=branch.filter(c=>c.id!==childId).map(c=>({...c,parentId:c.parentId===childId?'':c.parentId}));
 const promoted=M.task({...child,id:child.id,room:root.room,side:root.side,sideKind:root.sideKind,
  attention:root.attention,doing:root.doing,children:descendants,wasParent:descendants.length>0,
  repeatDays:0,repeatMonths:0,repeatWeekdays:[],repeatRestDays:[],paused:false});
 // Reject an ID collision before writing any part of the draft board.
 if(b.tasks.some(t=>t.id===promoted.id))throw Error('This subtask already exists as a task. Nothing moved.');
 const anchor=b.tasks.indexOf(target),insert=anchor+(after?1:0);
 if(anchor<0)throw Error('Destination no longer exists.');
 root.children=root.children.filter(c=>!family.has(c.id));
 root.wasParent=true;
 b.tasks.splice(insert,0,promoted);
 if(promoted.doing){
  b.doingOrder=b.doingOrder.filter(id=>id!==promoted.id);
  const prefer=b.doingOrder.indexOf(targetId),fallback=b.doingOrder.indexOf(rootId);
  const at=prefer>=0?prefer:fallback;
  b.doingOrder.splice(at<0?b.doingOrder.length:at+(after?1:0),0,promoted.id);
 }
 return promoted.id;
}
let childGesture=null,childHover=null,childPendingTimer=0,childScrollTimer=0;
function clearChildOver(){document.querySelectorAll('.child.drag-over').forEach(x=>x.classList.remove('drag-over','child-drop-before','child-drop-after'));}
function resetChildGesture(){
 clearTimeout(childPendingTimer);childPendingTimer=0;clearInterval(childScrollTimer);childScrollTimer=0;
 const g=childGesture;childGesture=null;
 g?.ghost?.remove();g?.row?.classList.remove('child-lifted');
 if(g?.armed)document.body.classList.remove('task-dragging');
 childHover=null;clearChildOver();hideRootInsertionLine();
}
function childTargetAt(g,x,y){
 const underneath=document.elementFromPoint(x,y);
 if(underneath?.closest?.('.room-scheduled-section'))return null;
 const row=underneath?.closest?.('[data-child-id]');
 const root=board.tasks.find(t=>t.id===g.root);
 const eligible=r=>r.dataset.rootId===g.root&&r.dataset.parentId===g.parent&&r.dataset.childId!==g.child&&root?.children.some(c=>c.id===r.dataset.childId&&!c.done);
 if(row&&eligible(row)){
  const rect=row.getBoundingClientRect();
  return {kind:'sibling',id:row.dataset.childId,after:y>=rect.top+rect.height/2,card:row};
 }
 // A gap between siblings belongs to the existing parent, not the
 // surrounding root card. Do not reinterpret a different branch as a gap.
 const container=underneath?.closest?.('.task[data-task-id]');
 if(container?.dataset.taskId===g.root&&(!row||row.dataset.childId===g.parent)){
  const siblings=[...container.querySelectorAll('[data-child-id]')].filter(r=>r.dataset.rootId===g.root&&r.dataset.parentId===g.parent).map(r=>({row:r,rect:r.getBoundingClientRect(),bottom:childSiblingBottom(r)})).filter(r=>r.rect.width>0&&r.rect.height>0).sort((a,b)=>a.rect.top-b.rect.top);
  for(let i=1;i<siblings.length;i++){
   const before=siblings[i-1],after=siblings[i];
   if(y>=before.bottom&&y<=after.rect.top&&x>=Math.min(before.rect.left,after.rect.left)-8&&x<=Math.max(before.rect.right,after.rect.right)+8){
    const target=eligible(after.row)?after:eligible(before.row)?before:null;
    if(target)return {kind:'sibling',id:target.row.dataset.childId,after:target===before,card:target.row,edgeY:(before.bottom+after.rect.top)/2};
   }
  }
 }
 if(row)return null;
 // Only the edge of a card or the actual gap can lift a subtask to top-level.
 // Do not accidentally promote when dragging across sibling rows or task buttons.
 const cards=[...document.querySelectorAll('.task[data-task-id]')].filter(card=>{
  if(card.closest?.('.room-scheduled-section'))return false;
  const id=card.dataset.taskId,rect=card.getBoundingClientRect();
  if(rect.width<=0||rect.height<=0)return false;
  return (id===g.root||D.canMove(board,g.root,id,g.view))&&board.tasks.some(t=>t.id===id&&!t.done&&!t.paused&&!M.repeat(t));
 });
 const near=cards.map(card=>{
  const rect=card.getBoundingClientRect(),distance=Math.max(0,rect.top-y,y-rect.bottom);
  return {card,rect,distance};
 }).filter(o=>x>=o.rect.left-24&&x<=o.rect.right+24&&o.distance<=64)
 .sort((a,b)=>a.distance-b.distance)[0];
 if(!near)return null;
 const {card,rect}=near,edge=Math.min(26,rect.height*.2);
 if(y>rect.top+edge&&y<rect.bottom-edge)return null;
 return {kind:'root',id:card.dataset.taskId,after:y>=(rect.top+rect.bottom)/2,card};
}
// Doing Now renders descendants as flat rows, whereas room cards contain them.
// An after marker belongs below the visible sibling family, not inside that family.
function childSiblingBottom(row){
 let bottom=row.getBoundingClientRect().bottom;
 if(!row.matches('.doing-child'))return bottom;
 const card=row.closest('.task[data-task-id]'),family=new Set([row.dataset.childId]);
 for(const child of card?.querySelectorAll('[data-child-id]')||[]){
  if(child.dataset.rootId!==row.dataset.rootId||!family.has(child.dataset.parentId))continue;
  family.add(child.dataset.childId);
  const rect=child.getBoundingClientRect();if(rect.width>0&&rect.height>0)bottom=Math.max(bottom,rect.bottom);
 }
 return bottom;
}
function moveChildPreview(g,x,y){
 const next=childTargetAt(g,x,y);childHover=next;
 clearChildOver();hideRootInsertionLine();
 if(next?.kind==='sibling')setRootInsertionLine(next.card,next.after?'after':'before',next.edgeY??(next.after?childSiblingBottom(next.card):undefined));
 if(next?.kind==='root')setRootInsertionLine(next.card,next.after?'after':'before');
 if(g.ghost){g.ghost.style.left=Math.max(8,Math.min(innerWidth-200,x+12))+'px';g.ghost.style.top=Math.max(5,Math.min(innerHeight-45,y-32))+'px';}
}
// Continue scrolling while a held subtask reaches a viewport edge, even without pointer movement.
function childAutoscroll(){
 const g=childGesture;if(!g?.armed)return;
 const edge=65,height=window.innerHeight||document.documentElement.clientHeight;
 const direction=g.y<edge?-1:g.y>height-edge?1:0;
 if(direction){window.scrollBy(0,direction*14);moveChildPreview(g,g.x,g.y);}
}
function armChildDrag(g){
 if(childGesture!==g||g.armed)return;
 g.armed=true;g.row.classList.add('child-lifted');document.body.classList.add('task-dragging');
 g.ghost=document.createElement('div');g.ghost.className='task-drag-ghost';g.ghost.textContent=g.title;
 document.body.appendChild(g.ghost);moveChildPreview(g,g.x,g.y);
 childScrollTimer=setInterval(childAutoscroll,65);
}
document.addEventListener('dragstart',e=>{if(e.target.closest('.child,.child-grip,.task'))e.preventDefault();});
document.addEventListener('pointerdown',e=>{
 if(!rootDragPage()||editor.open||childGesture||e.button>0)return;
 const row=e.target.closest('[data-child-id]');if(!row||row.closest('.room-scheduled-section'))return;
 const grip=Boolean(e.target.closest('.child-grip'));
 if(!grip&&e.target.closest('button,a,input,textarea,select,details,summary,[contenteditable]'))return;
 const root=task(row.dataset.rootId),child=root?.children.find(c=>c.id===row.dataset.childId);
 if(!root||!child||root.done||child.done||root.paused||M.repeat(root))return;
 const g={pointer:e.pointerId,row,root:root.id,child:child.id,parent:child.parentId||'',title:child.title,view:rootDragView(),x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,armed:false,ghost:null};
 childGesture=g;
 if(grip){e.preventDefault();armChildDrag(g);row.setPointerCapture?.(e.pointerId);}
 else childPendingTimer=setTimeout(()=>armChildDrag(g),430);
},true);
document.addEventListener('pointermove',e=>{
 const g=childGesture;if(!g||g.pointer!==e.pointerId)return;
 g.x=e.clientX;g.y=e.clientY;
 if(!g.armed){if(Math.hypot(g.x-g.startX,g.y-g.startY)>11)resetChildGesture();return;}
 if(e.cancelable)e.preventDefault();moveChildPreview(g,g.x,g.y);
},{passive:false});
document.addEventListener('touchmove',e=>{if(childGesture?.armed&&e.cancelable)e.preventDefault();},{passive:false,capture:true});
document.addEventListener('pointerup',e=>{
 const g=childGesture;if(!g||g.pointer!==e.pointerId)return;
 const destination=g.armed&&childHover?{...childHover}:null;
 if(g.armed)suppressDragClickUntil=Date.now()+550;
 resetChildGesture();
 if(!destination)return;
 if(destination.kind==='sibling')reorderChild(g.root,g.child,destination.id,destination.after);
 else if(destination.kind==='root'){
  if(change(b=>liftChildToRoot(b,g.root,g.child,destination.id,destination.after,g.view))){notice('Subtask moved back to main tasks.');openTasks.add(g.root);}
 }
});
document.addEventListener('pointercancel',e=>{if(childGesture?.pointer===e.pointerId)resetChildGesture();});
// STAGE 10B · Long-press card movement (mouse, touch, pen).
// Arming after a hold allows ordinary taps and vertical page scrolling to remain normal.
let rootGesture=null,rootDrop=null,rootHoverTimer=0,rootScrollTimer=0,suppressDragClickUntil=0,rootInsertionLine=null;
// The insertion line lives on document.body, not inside a clipped task card.
// It therefore remains visible above the first item and in the gaps between cards.
function setRootInsertionLine(card,where,edgeY){
 if(!rootInsertionLine){rootInsertionLine=document.createElement('div');rootInsertionLine.className='tidy-task-insertion-line';rootInsertionLine.setAttribute('aria-hidden','true');document.body.appendChild(rootInsertionLine);}
 const rect=card.getBoundingClientRect(),y=edgeY??(where==='before'?rect.top:rect.bottom);
 rootInsertionLine.style.left=Math.max(5,rect.left+4)+'px';
 rootInsertionLine.style.width=Math.max(20,rect.width-8)+'px';
 rootInsertionLine.style.top=y+'px';
 rootInsertionLine.hidden=false;
}
function hideRootInsertionLine(){if(rootInsertionLine)rootInsertionLine.hidden=true;}
const rootDragView=()=>route==='doing'?(doingTab==='attention'?'attention':'doing'):'room';
const rootDragPage=()=>route==='room'&&['tasks','side'].includes(tab)||route==='doing'&&['doing','attention'].includes(doingTab)||route==='side';
function clearRootDrop(){
 document.querySelectorAll('.task.drop-before,.task.drop-after,.task.drop-nest,.task.drop-hover').forEach(x=>x.classList.remove('drop-before','drop-after','drop-nest','drop-hover'));
 hideRootInsertionLine();rootDrop=null;clearTimeout(rootHoverTimer);rootHoverTimer=0;
}
function resetRootGesture(){
 const g=rootGesture;rootGesture=null;clearTimeout(g?.holdTimer);clearInterval(rootScrollTimer);rootScrollTimer=0;
 g?.card?.classList.remove('drag-lifted');g?.ghost?.remove();document.body.classList.remove('task-dragging');clearRootDrop();
}
function offerRootNesting(from,to,view){
 const target=task(to);
 if(D.isParent(target)){
  if(change(b=>D.nest(b,from,to,'',view,data=>M.task(data)))){openTasks.add(to);notice('Task added as a subtask.');}
  return;
 }
 const item=task(from);
 dialog('Group tasks',`<p class="small">Move <strong>${esc(item?.title)}</strong> onto <strong>${esc(target?.title)}</strong>.</p>${field('Parent name (optional)','parentName','','text','maxlength="500" placeholder="Leave blank to keep the target task as parent"')}<p class="small">A name makes a new parent containing both tasks. A blank name keeps ${esc(target?.title)} as parent. Cancel changes nothing.</p>`,fd=>{
  const name=String(fd.get('parentName')||'').trim();
  if(change(b=>D.nest(b,from,to,name,view,data=>M.task(data)))){closeDialog(true);notice('Tasks grouped.');}
 },{saveLabel:'Group tasks'});
}
function indicateRootDrop(x,y){
 const g=rootGesture;if(!g?.armed)return;
 const element=document.elementFromPoint(x,y);
 if(element?.closest?.('.room-scheduled-section')){clearRootDrop();return;}
 const under=element?.closest?.('.task[data-task-id]');
 // Moving within the dragged card itself is not a drop target.
 if(under?.dataset.taskId===g.id){clearRootDrop();return;}
 const cards=[...document.querySelectorAll('.task[data-task-id]')].filter(card=>{
  if(card.closest?.('.room-scheduled-section'))return false;
  const id=card.dataset.taskId,rect=card.getBoundingClientRect();
  return id!==g.id&&rect.width>0&&rect.height>0&&D.canMove(board,g.id,id,g.view);
 });
 // Do not snap through an ineligible card to a neighbouring room/section.
 if(under&&!cards.includes(under)){clearRootDrop();return;}
 let hit=under&&cards.includes(under)?under:null;
 if(!hit){
  // elementFromPoint returns the page/background in a gap. Resolve that space
  // to the nearest *eligible* task instead of discarding the drop.
  const nearby=cards.map(card=>{
   const rect=card.getBoundingClientRect();
   const distance=Math.max(0,rect.top-y,y-rect.bottom);
   const withinX=x>=rect.left-24&&x<=rect.right+24;
   return {card,distance,withinX};
  }).filter(item=>item.withinX&&item.distance<=64).sort((a,b)=>a.distance-b.distance);
  hit=nearby[0]?.card||null;
 }
 if(!hit){clearRootDrop();return;}
 const target=hit.dataset.taskId,rect=hit.getBoundingClientRect();
 const ratio=(y-rect.top)/Math.max(1,rect.height);
 const middle=y>=rect.top&&y<=rect.bottom&&ratio>.28&&ratio<.72;
 const candidate=middle?'nest':'insert',kind=y<=rect.top||ratio<.5?'before':'after';
 if(!rootDrop||rootDrop.id!==target||rootDrop.candidate!==candidate){
  clearRootDrop();rootDrop={id:target,candidate,kind,since:Date.now()};
  if(middle)rootHoverTimer=setTimeout(()=>{
   if(!rootGesture?.armed||rootDrop?.id!==target||rootDrop.candidate!=='nest')return;
   rootDrop.kind='nest';hideRootInsertionLine();
   hit.classList.remove('drop-before','drop-after','drop-hover');hit.classList.add('drop-nest');
  },480);
 }
 if(rootDrop.kind==='nest'){
  hideRootInsertionLine();hit.classList.add('drop-nest');
 }else{
  rootDrop.kind=kind;
  hit.classList.remove('drop-before','drop-after','drop-hover','drop-nest');
  hit.classList.add(kind==='before'?'drop-before':'drop-after');
  // When the pointer is in a real inter-card gap, mark its centre.
  const adjacent=cards.filter(c=>c!==hit).map(c=>c.getBoundingClientRect()).filter(r=>r.left<rect.right&&r.right>rect.left);
  const edge=kind==='before'?rect.top:rect.bottom;
  const neighbour=kind==='before'?Math.max(-Infinity,...adjacent.filter(r=>r.bottom<=edge).map(r=>r.bottom)):Math.min(Infinity,...adjacent.filter(r=>r.top>=edge).map(r=>r.top));
  const gap=Math.abs(edge-neighbour),inGap=y>=Math.min(edge,neighbour)&&y<=Math.max(edge,neighbour);
  setRootInsertionLine(hit,kind,!under&&inGap&&gap<=64?(edge+neighbour)/2:undefined);
 }
}
function moveRootGhost(g){if(!g?.ghost)return;g.ghost.style.left=Math.max(8,Math.min(window.innerWidth-200,g.x+12))+'px';g.ghost.style.top=Math.max(5,Math.min(window.innerHeight-45,g.y-32))+'px';}
function rootAutoscroll(){
 const g=rootGesture;if(!g?.armed)return;
 const edge=65,height=window.innerHeight||document.documentElement.clientHeight;
 const direction=g.y<edge?-1:g.y>height-edge?1:0;
 if(direction){window.scrollBy(0,direction*14);indicateRootDrop(g.x,g.y);}
}
document.addEventListener('pointerdown',e=>{
 if(!rootDragPage()||editor.open||rootGesture||e.button>0||e.target.closest('.child,.child-grip,input,textarea,select,a,[contenteditable],details'))return;
 const card=e.target.closest('.task[data-task-id]');if(!card||card.closest('.room-scheduled-section'))return;
 const el=e.target.closest('button');if(el&&el.dataset.action!=='expand')return;
 const id=card.dataset.taskId,t=task(id);if(!t||t.done||M.repeat(t)||t.paused)return;
 const g={pointer:e.pointerId,id,view:rootDragView(),card,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,armed:false,holdTimer:null};
 g.holdTimer=setTimeout(()=>{if(rootGesture!==g)return;g.armed=true;card.classList.add('drag-lifted');document.body.classList.add('task-dragging');
  g.ghost=document.createElement('div');g.ghost.className='task-drag-ghost';g.ghost.textContent=t.title;document.body.appendChild(g.ghost);moveRootGhost(g);
  rootScrollTimer=setInterval(rootAutoscroll,65);},430);
 rootGesture=g;
},true);
document.addEventListener('pointermove',e=>{
 const g=rootGesture;if(!g||g.pointer!==e.pointerId)return;
 g.x=e.clientX;g.y=e.clientY;
 if(!g.armed){if(Math.hypot(g.x-g.startX,g.y-g.startY)>11)resetRootGesture();return;}
 if(e.cancelable)e.preventDefault();moveRootGhost(g);indicateRootDrop(g.x,g.y);
},{passive:false});
// Touch scrolling must be prevented only *after* the hold has armed the drag.
document.addEventListener('touchmove',e=>{if(rootGesture?.armed&&e.cancelable)e.preventDefault();},{passive:false,capture:true});
document.addEventListener('pointerup',e=>{
 const g=rootGesture;if(!g||g.pointer!==e.pointerId)return;
 const done=g.armed&&rootDrop?{...rootDrop}:null;
 if(g.armed)suppressDragClickUntil=Date.now()+550;
 resetRootGesture();
 if(!done||done.id===g.id)return;
 if(done.kind==='nest')offerRootNesting(g.id,done.id,g.view);
 else if(change(b=>D.reorder(b,g.id,done.id,done.kind==='after',g.view)))notice('Task order saved.');
});
document.addEventListener('pointercancel',e=>{if(rootGesture?.pointer===e.pointerId)resetRootGesture();});
document.addEventListener('click',e=>{if(Date.now()<suppressDragClickUntil&&e.target.closest('.task')){e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
// End Stage 10B.
// Focus-only reorder. This changes the saved Focus sequence, never the room or Doing Now order.
let focusReorderGesture=null;
function clearFocusDrop(){document.querySelectorAll('.focus-drop-target').forEach(x=>x.classList.remove('focus-drop-target'));if(focusReorderGesture)focusReorderGesture.drop='';}
function focusDropAt(x,y){const g=focusReorderGesture;if(!g?.armed)return;const hit=document.elementFromPoint(x,y)?.closest?.('.focus-active-card[data-focus-task-id]');clearFocusDrop();if(!hit||hit.dataset.focusTaskId===g.id)return;const from=task(g.id),to=task(hit.dataset.focusTaskId);if(!from||!to||!!from.done!==!!to.done)return;g.drop=hit.dataset.focusTaskId;g.after=y>hit.getBoundingClientRect().top+hit.getBoundingClientRect().height/2;hit.classList.add('focus-drop-target');}
document.addEventListener('pointerdown',e=>{
 if(route!=='focus'||editor.open||focusReorderGesture||e.button>0)return;const grip=e.target.closest('.quest-focus-grip[data-focus-reorder]');if(!grip)return;
 const card=grip.closest('.focus-active-card[data-focus-task-id]');if(!card)return;const g={pointer:e.pointerId,id:grip.dataset.focusReorder,card,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,armed:false,hold:null,drop:'',after:false};
 g.hold=setTimeout(()=>{if(focusReorderGesture!==g)return;g.armed=true;card.classList.add('focus-dragging');document.body.classList.add('task-dragging');},380);focusReorderGesture=g;
},true);
document.addEventListener('pointermove',e=>{const g=focusReorderGesture;if(!g||g.pointer!==e.pointerId)return;g.x=e.clientX;g.y=e.clientY;if(!g.armed){if(Math.hypot(g.x-g.startX,g.y-g.startY)>11){clearTimeout(g.hold);focusReorderGesture=null;}return;}if(e.cancelable)e.preventDefault();focusDropAt(g.x,g.y);},{passive:false});
document.addEventListener('touchmove',e=>{if(focusReorderGesture?.armed&&e.cancelable)e.preventDefault();},{passive:false});
document.addEventListener('pointerup',e=>{const g=focusReorderGesture;if(!g||g.pointer!==e.pointerId)return;clearTimeout(g.hold);const target=g.drop,after=g.after;g.card.classList.remove('focus-dragging');document.body.classList.remove('task-dragging');clearFocusDrop();focusReorderGesture=null;if(target)Q?.reorderFocus?.(g.id,target,after);});
document.addEventListener('pointercancel',e=>{const g=focusReorderGesture;if(!g||g.pointer!==e.pointerId)return;clearTimeout(g.hold);g.card.classList.remove('focus-dragging');document.body.classList.remove('task-dragging');focusReorderGesture=null;clearFocusDrop();});
document.addEventListener('keydown',e=>{const grip=e.target.closest?.('.quest-focus-grip[data-focus-reorder]');if(!grip||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();if(Q?.moveFocus?.(grip.dataset.focusReorder,e.key==='ArrowUp'?-1:1)){const id=grip.dataset.focusReorder;requestAnimationFrame(()=>document.querySelector(`.quest-focus-grip[data-focus-reorder="${CSS.escape(id)}"]`)?.focus());}});
// Accessible alternative without extra visible options on subtasks.
document.addEventListener('keydown',e=>{
 const grip=e.target.closest?.('.child-grip');if(!grip||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
 const row=grip.closest('[data-child-id]'),siblings=[...document.querySelectorAll('.doing-child')].filter(x=>x.dataset.rootId===row.dataset.rootId&&x.dataset.parentId===row.dataset.parentId&&!x.classList.contains('child-finished')===!row.classList.contains('child-finished'));
 const idx=siblings.indexOf(row),next=siblings[idx+(e.key==='ArrowUp'?-1:1)];if(!next)return;
 e.preventDefault();reorderChild(row.dataset.rootId,row.dataset.childId,next.dataset.childId,e.key==='ArrowDown');
});
document.addEventListener('input',e=>{if(route==='focus'||route==='clearway'||route==='doing-focus')Q?.input(e)});
document.addEventListener('toggle',e=>{if(route==='data'&&e.target?.matches?.('.data-filter-details')){dataFiltersOpen=e.target.open;return;}if(route==='data'&&e.target?.matches?.('.data-orphan-details')){dataOrphanDetailsOpen=e.target.open;return;}if(route==='data'&&e.target?.matches?.('.data-oneoff-details')){dataOneoffDetailsOpen=e.target.open;return;}if(route==='focus'||route==='clearway'||route==='doing-focus')Q?.sectionToggle(e);},true);
document.addEventListener('change',e=>{
 if(route==='focus'||route==='clearway'||route==='doing-focus')Q?.change(e);
 const el=e.target;if(route!=='data')return;
 if(el.id==='data-filter-member')dataMember=el.value;
 else if(el.id==='data-filter-room')dataRoom=el.value;
 else if(el.id==='data-filter-task')dataTaskFilter=el.value;
 else if(el.id==='data-filter-start'||el.id==='data-filter-end'){
  const TD=window.TidyTaskData;if(!TD)return;
  const start=el.id==='data-filter-start'?el.value:dataRangeStart,end=el.id==='data-filter-end'?el.value:dataRangeEnd;
  if(!TD.validDay(start)||!TD.validDay(end)||start>end){notice('Choose a valid date range.');el.value=el.id==='data-filter-start'?dataRangeStart:dataRangeEnd;return;}
  dataRangeStart=start;dataRangeEnd=end;dataRange='custom';
 }else if(el.id==='data-room-filter')dataRoom=el.value;
 else return;
 dataChartSelection=null;dataVisible=12;dataOrphanVisible=12;render();
});
document.addEventListener('input',e=>{
 const el=e.target;if(route!=='data'||el.id!=='data-task-search')return;
 dataTaskSearch=el.value;dataOrphanVisible=12;
 const start=el.selectionStart,end=el.selectionEnd,scrollY=window.scrollY;
 if(dataSearchFrame)cancelAnimationFrame(dataSearchFrame);
 dataSearchFrame=requestAnimationFrame(()=>{dataSearchFrame=0;if(route!=='data')return;render();const input=$('#data-task-search');if(input){input.focus({preventScroll:true});if(Number.isInteger(start)&&Number.isInteger(end))input.setSelectionRange(start,end);}window.scrollTo(0,scrollY);});
});
document.addEventListener('change',e=>{if(e.target.id==='data-clock-session'){dataClockDay=dataDay;dataClockSession=e.target.value;render();return;}if(e.target.id!=='data-day-picker')return;if(!window.TidyTaskData?.validDay(e.target.value)){notice('Choose a valid date.');e.target.value=dataDay;return;}dataDay=e.target.value;render();});
document.addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file||!['backup-file','csv-file'].includes(e.target.id))return;try{if(file.size>15*1024*1024)throw Error('Choose a backup smaller than 15 MB.');const text=await file.text();if(e.target.id==='backup-file'){reviewBackup(text);}else{const rows=parseCSV(text),header=rows.shift()||[];if(!header.includes('title')||!header.includes('room'))throw Error('CSV needs title and room columns.');const added=rows.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(header.map((h,i)=>[h,r[i]||'']))).map(r=>{const found=board.rooms.find(x=>x.id===r.room||x.name.toLowerCase()===r.room.toLowerCase());if(r.room&&!found)throw Error('Unknown room: '+r.room);if(!r.title.trim())throw Error('Every task needs a title.');if(r.sidequest&&!['true','false'].includes(r.sidequest.toLowerCase()))throw Error('sidequest must be true or false.');return M.task({title:r.title.trim(),room:found?.id||'',side:r.sidequest.toLowerCase()==='true',tools:r.tools||'',notes:r.notes||''})}).filter(t=>!board.tasks.some(x=>x.title===t.title&&x.room===t.room));confirmDialog('Preview task upload',`${added.length} new tasks. Existing tasks are kept and matching title/room pairs are skipped.`,()=>change(b=>added.reverse().forEach(t=>M.add(b,t))),'Add these tasks');}}catch(err){notice(err.message)}finally{e.target.value=''}});
function parseCSV(text){const rows=[];let row=[],value='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++}else quoted=!quoted;}else if(c===','&&!quoted){row.push(value);value='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(value);rows.push(row);row=[];value='';}else value+=c;}if(quoted)throw Error('CSV contains an unclosed quote.');if(value||row.length){row.push(value);rows.push(row)}return rows;}
window.addEventListener('storage',async e=>{if(e.key!==KEY||!e.newValue||e.newValue===lastSaved)return;try{const raw=e.newValue,incoming=M.normalize(boardStore?await boardStore.load(raw):TSC.decode(raw));if((localStorage.getItem(KEY)||'')!==raw)return;if(editor.open){pendingExternal=incoming;pendingExternalRaw=raw;notice('Another tab saved changes. Your open form is kept; close and reopen it before saving.');}else{lastSaved=raw;board=incoming;cancelStaleLaundryReminderAudio();render();}}catch{notice('Another tab supplied unreadable data. The open board has been preserved; reload before editing.')}});
function laundryReminderAudioRecord(kind,load){const id=kind==='custom'?load.id:load.slot;return {kind,id,step:load.step,startedAt:load.startedAt,key:`laundry:${kind}:${id}:${load.step}:${load.startedAt}`};}
function laundryReminderAudioLoad(record){return record.kind==='custom'?F().customLaundryLoads.find(x=>x.id===record.id):F().laundry.find(x=>x.slot===record.id);}
function laundryQuietHours(now=Date.now()){const hour=new Date(now).getHours();return hour>=19||hour<11;}
function laundryReminderAudioValid(record){const now=Date.now();if(laundryQuietHours(now))return false;const load=laundryReminderAudioLoad(record),attention=record.kind==='custom'?M.customLaundryNeedsAttention(load,now):M.laundryNeedsAttention(load,now);return !!(F().sound&&load&&attention&&!M.laundryReminderPaused(load,now)&&load.step===record.step&&load.startedAt===record.startedAt);}
function cancelStaleLaundryReminderAudio(){for(const [key,record] of laundryReminderAudioJobs)if(!laundryReminderAudioValid(record)){timerAlarmAudio?.cancel(key);laundryReminderAudioJobs.delete(key);}}
function laundryReminderMessage(kind,load,now=Date.now()){const name=kind==='custom'?String(load.name||'Washing'):load.uniformWeek?'Uniform washing':'Washing load '+load.slot;const minutes=Math.max(0,Math.floor((now-Number(load.startedAt)-7200000)/60000));const hours=Math.floor(minutes/60),mins=minutes%60;const elapsed=[hours?hours+' hour'+(hours===1?'':'s'):'',mins?mins+' minute'+(mins===1?'':'s'):''].filter(Boolean).join(' and ');return minutes>0?name+' has been ready for '+elapsed+'.':name+' is ready to dry.';}
function speakLaundryReminder(record){if(!laundryReminderAudioValid(record)){if(laundryReminderAudioJobs.get(record.key)===record)laundryReminderAudioJobs.delete(record.key);return Promise.resolve();}const synth=window.speechSynthesis,Utterance=window.SpeechSynthesisUtterance;if(!synth||!Utterance){laundryReminderAudioJobs.delete(record.key);return Promise.resolve();}return new Promise(resolve=>{let done=false,timer,utterance;const finish=()=>{if(done)return;done=true;clearTimeout(timer);record.cancelSpeech=null;if(laundryReminderAudioJobs.get(record.key)===record)laundryReminderAudioJobs.delete(record.key);resolve();};record.cancelSpeech=()=>{try{synth.cancel();}catch{}finish();};try{utterance=new Utterance(laundryReminderMessage(record.kind,laundryReminderAudioLoad(record)));utterance.volume=timerAlarmAudio.volume();utterance.onend=finish;utterance.onerror=finish;timer=setTimeout(()=>record.cancelSpeech?.(),15000);synth.speak(utterance);}catch{finish();}});}
function queueLaundryReminderAudio(kind,load){if(!timerAlarmAudio)return false;const record=laundryReminderAudioRecord(kind,load);if(!laundryReminderAudioValid(record)||laundryReminderAudioJobs.has(record.key))return false;laundryReminderAudioJobs.set(record.key,record);const accepted=timerAlarmAudio.play({key:record.key,isValid:()=>laundryReminderAudioValid(record),after:()=>speakLaundryReminder(record),onCancel:()=>{record.cancelSpeech?.();if(laundryReminderAudioJobs.get(record.key)===record)laundryReminderAudioJobs.delete(record.key);}});if(!accepted)laundryReminderAudioJobs.delete(record.key);return accepted;}
function dispatchLaundryReminder(kind,load){const now=Date.now();if(laundryQuietHours(now))return;const due=kind==='custom'?M.customLaundryReminderDue(load,now):M.laundryReminderDue(load,now);if(!due)return;const record=laundryReminderAudioRecord(kind,load);if(laundryReminderAudioJobs.has(record.key))return;const audioQueued=queueLaundryReminderAudio(kind,load);let notified=false;if('Notification'in window&&Notification.permission==='granted'){try{new Notification('Tidy-ish · laundry',{body:laundryReminderMessage(kind,load,now),tag:`tidyish-html-${kind==='custom'?'custom-':''}laundry-${kind==='custom'?load.id:load.slot}`,icon:'assets/icons/tidyish-icon.svg',...(laundryQuietHours()?{silent:true}:{})});notified=true;}catch{}}if(audioQueued||notified){const id=record.id,step=record.step,startedAt=record.startedAt;change(b=>{const target=kind==='custom'?b.features.customLaundryLoads.find(x=>x.id===id):b.features.laundry.find(x=>x.slot===id);if(target&&target.step===step&&target.startedAt===startedAt)target.lastReminderAt=Date.now();},{redraw:false,sync:false});}}
function customLaundryAttentionSignature(){return F().customLaundryLoads.filter(l=>M.customLaundryNeedsAttention(l)).map(l=>`${l.id}:${M.laundryReminderPaused(l)}`).sort().join(',');}
function customLaundryReminders(){for(const load of F().customLaundryLoads)dispatchLaundryReminder('custom',load);}
function reminders(){for(const load of F().laundry)dispatchLaundryReminder('standard',load);}
window.TidyUI={getBoard:()=>board,assertReadableBoard,change,render,notice,dialog,closeDialog,confirmDialog,button,field,area,check,select,card,detail,esc,navigate,exportBoard,storageKey:KEY,editing:()=>editor.open,prepareConnectedStorage,async acceptSync(next){next.features.cleaningSessions=M.clone(F().cleaningSessions);M.discardForgottenTaskTimers(next);await persistLargeBoard(next);if(!editor.open)render();},onSyncStatus(){if(route==='settings'&&settingsTab==='household'&&!editor.open)render();}};
if(Q)Q.init({board:()=>board,room:()=>roomId,date:()=>M.date(),notice,render,storage:localStorage,isTaskCompletionVisible:t=>M.isTaskCompletionVisible(board,t,Date.now()),taskCompletionTime:t=>M.taskCompletionTime(board,t),renderFocusTask:(t,pos)=>focusTaskCard(t,pos),savedFocusChoices:focusSavedChoices,activateFocusSaved,focusAttention,roomOverview:(_board,id,scope)=>focusRoomOverview(id,scope),legacyDoingFocus:()=>{loadDoingFocus();return {phase:doingFocusState.phase,ids:[...doingFocusState.ids]};},
 memberId:()=>F().browserSync?.account&&F().browserSync?.house?'account:'+String(F().browserSync.account):String(F().browserSync?.account||'local')+'|member:'+String(F().displayName||'Me'),
 householdScope:()=>F().browserSync?.house&&F().browserSync?.account?JSON.stringify([F().browserSync.project||window.TidyHouseholdProject?.url||'legacy',F().browserSync.house]):'',
 legacyMemberId:()=>String(F().browserSync?.account||'local')+'|member:'+String(F().displayName||'Me'),
 downloadLegacy:copies=>download('Tidy-ish-older-focus-session.json',JSON.stringify({version:1,copies},null,2)),
 resumeClearPrompt:id=>dialog('I need to clear the way again', '<p>Start Clear the Way again before resuming your saved Focus?</p><div class="quest-actions">'+button('Yes','focus-start-clearway',id,'primary')+button('No','focus-resume-as-saved',id,'ghost')+'</div>'),
 makeId:M.uid,openFocus:()=>openQuestFocus(roomId,true),openTimer:(id,childId='')=>timerDialog(task(id),childId),addTask:()=>taskEditor(),editTask:id=>taskEditor(task(id)),editChild:(id,childId)=>{const t=task(id);if(t)childEditor(t,t.children.find(c=>c.id===childId));},
 editor:()=>editor,dialog,closeDialog,showClearWay:id=>{if(route==='clearway'&&roomId===id)render();else navigate('clearway',id);},leave:leaveCurrentFocus,leaveForLater:()=>{const current=Q?.get();navigate(current?.scope==='doing'?'doing':'room',current?.room||roomId);},showTools:focusToolsDialog,returnTasks:()=>clearUnfinished(Q?.get()?.room||roomId,Q?.get()?.scope==='doing'),completeReturn:completeCollectedReturn,openReturn:openCollectedTask,returnTarget:clearWayReturnTarget,linkableQuests:clearWayLinkableQuests,setReturnQuestLink:setClearWayQuestLink,
 addShared:routine=>change(b=>{
  if(!Array.isArray(b.features.routines))throw Error('Shared routines are unavailable.');
  if(b.features.routines.some(x=>x.id===routine.id))throw Error('Routine ID already exists.');
  b.features.routines.push(routine);
 }),
 completeClear:(entry,{targetId='',names=[]}={})=>{
  const current=Q.get();
  if(route!=='clearway'||!current||current.phase!=='clear-active'||current.room!==roomId||!current.clearQuests.some(q=>q.id===entry.id)||(current.skippedClearIds||[]).includes(entry.id))return false;
  return change(b=>{
   if(CQ.recordClearWin(b,{room:roomId,entry,now:new Date().toISOString(),id:M.uid(),person:b.features.displayName,targetId})){const followup=CQ.followupTitle(entry);if(followup&&!targetId)CQ.addFollowup(b,roomId,{...entry,followup},value=>M.task(value),{makeChild:M.child,groupId:current.clearQuests.find(CQ.categoryBox)?.id||entry.id,names});}
  });
 },
 undoClear:(entry)=>{
  const current=Q.get();
  if(route!=='clearway'||!current||current.phase!=='clear-active'||current.room!==roomId||!current.clearQuests.some(q=>q.id===entry.id))return false;
  return change(b=>{
   const wins=CQ.clearWins(b,entry);
   if(wins.length!==1)throw Error('Clear the Way completion is missing or duplicated. No changes made.');
   b.features.wins=b.features.wins.filter(w=>w.id!==wins[0].id);
   // Preserve pre-existing followup tasks; only the matching completion record is undone.
  });
 },
 complete:(id)=>{
  const current=Q.get(),t=task(id);if(!current||current.phase!=='active'||!current.startedIds.includes(id)||!t||current.scope!=='doing'&&t.room!==current.room)return;
  if(t.done){confirmDialog('Undo this Task?',`Return ${t.title} to your active list and reverse its completion record?`,()=>change(b=>M.finish(b,id,false)),'Undo');return;}
  if(hasTimedAttempt(t)){finishTimed(id);return;}
  const done=()=>change(b=>M.finish(b,id,true));
  if(t.children.some(c=>!c.done))confirmDialog('Done em all',`Complete all subtasks in ${t.title}?`,done,'Done em all');else confirmDialog('Complete Focus Task?',`Mark ${t.title} complete and record it in your normal task history?`,done,'Complete');
 },
 completeChild:(id,childId)=>{
  const current=Q.get(),t=task(id),c=t?.children.find(c=>c.id===childId);
  if(!current||current.phase!=='active'||!current.startedIds.includes(id)||!t||current.scope!=='doing'&&t.room!==current.room||!c)return;
  if(c.done){confirmDialog('Undo this subtask?',`Return ${c.title} to the active list?`,()=>change(b=>M.completeChild(b,id,childId,false)),'Undo');return;}
  if(hasTimedAttempt(c)){finishTimed(id,childId);return;}
  const done=()=>change(b=>M.completeChild(b,id,childId,true));
  if(confirmFinalChild(t,childId,done))return;
  if(t.children.some(x=>x.parentId===childId))confirmDialog('Done em all',`Complete all subtasks in ${c.title}?`,done,'Done em all');else confirmDialog('Complete subtask?',`Mark ${c.title} complete?`,done,'Complete');
 }
});
// Family date correction reviews the entire occurrence before writing anything.
function openFamilyCompletionDate(el){
 const TD=window.TidyTaskData,core=window.TidyDailyLogCore;
 let ids;try{ids=JSON.parse(el.dataset.familyIds||'[]');}catch{return notice('Completion family unavailable.');}
 const plans=new Map();let blocked='';
 for(const id of ids)try{const plan=TD.familyCompletionDatePlan(board,id,core);if(!plans.has(plan.signature))plans.set(plan.signature,{anchor:id,plan});}catch(e){blocked=e.message;}
 if(!plans.size){notice(blocked||'No linked completion family available.');return;}
 const candidates=[...plans.values()];
 if(candidates.length===1)return reviewFamilyCompletionDate(candidates[0].anchor);
 dialog('Choose completion family','<p class="small">Choose the recorded completion to correct. Other dates will stay unchanged.</p>'+select('Completion','familyAnchor',candidates.map(({anchor,plan})=>[anchor,taskDataDayLabel(plan.rows.find(r=>r.id===anchor).date)+' · '+plan.rows.length+' records'])),fd=>reviewFamilyCompletionDate(String(fd.get('familyAnchor')||'')),{saveLabel:'Review'});
}
function reviewFamilyCompletionDate(anchor){
 const TD=window.TidyTaskData,core=window.TidyDailyLogCore;
 let plan;try{plan=TD.familyCompletionDatePlan(board,anchor,core);}catch(e){notice(e.message);return;}
 const current=plan.rows.find(r=>r.id===anchor)?.date||TD.todayDay();
 dialog('Change family date · '+plan.title,'<p class="small">'+(plan.linked?'All linked completion records below will move together.':'These historical records share the same original completion day. Check that they belong together before saving.')+' Timer attempts and points are kept.</p><ul>'+plan.rows.map(r=>'<li>'+esc(r.win.title)+' · '+esc(taskDataDayLabel(r.date))+' · '+esc(TD.creditedPerson(r.win))+'</li>').join('')+'</ul>'+field('Completion date','familyDate',current,'date','required max="'+esc(TD.todayDay())+'"'),fd=>{
  const date=String(fd.get('familyDate')||'');
  if(!TD.validDay(date)||date>TD.todayDay())throw Error('Choose a valid completion date, not in the future.');
  if(pendingExternal)throw Error('Data changed on another device. Reopen the review.');
  const count=plan.rows.filter(r=>r.date!==date).length;
  if(!count){closeDialog(true);notice('These completions already have that date.');return;}
  if(change(b=>TD.correctFamilyCompletionDate(b,anchor,date,plan.signature,core),{redraw:false})){closeDialog(true);if(dataView==='day')dataDay=date;render();notice(count+' completion'+(count===1?'':'s')+' corrected. Original records kept.');}
 },{saveLabel:'Move family completions'});
}
// All Active Tasks is a projection of existing task and library identities.
function allActiveRows(b,side=false,today=M.date()){
 const available=new Set(b.rooms.filter(r=>!r.archived).map(r=>r.id));
 return M.orderTaskList(b,b.tasks.filter(t=>!t.archived&&!t.mergedInto&&!t.householdDeleted&&!t.littleOften&&!M.paused(t)&&!!t.side===side&&(!t.room||available.has(t.room))&&!OCC?.suppressedDefault?.(t)&&(side||((!isRoomScheduled(t)||OCC.added(t))&&!(OCC?.isSeasonal(t)&&t.nextDue&&t.nextDue>today)&&(!(t.tidyScheduleV3||t.scheduleMakerManaged)||t.scheduleActive)))),Date.now());
}
function allActiveSavedRows(b,r,sort){
 return L.roomSavedRows(b,r.id,sort).filter(t=>['added','reopened'].includes(L.savedActivationPlan(b,t.id,r.id,M).status));
}
function allActiveLibraryGroup(r,rows){
 const types=new Map(),labels={cleaning:'Cleaning',organising:'Organising',maintenance:'Maintenance',other:'Other'};
 for(const t of rows){const type=String(t.taskType||'other');if(!types.has(type))types.set(type,[]);types.get(type).push(t);}
 let pos=0;
 const row=t=>'<div class="room-saved-row room-saved-colour-'+D.palette(pos++)+'"><span class="room-saved-title">'+esc(t.title)+'</span>'+button('Add','all-active-add-saved',t.id,'ghost','data-room="'+esc(r.id)+'" aria-label="Add '+esc(t.title)+' to '+esc(r.name)+'"')+button('🔧','edit-template',t.id,'ghost room-saved-edit','aria-label="Edit reusable task '+esc(t.title)+'"')+'</div>';
 return [...types].sort(([a],[b])=>a==='other'?1:b==='other'?-1:a.localeCompare(b,'en-GB')).map(([type,items])=>'<section class="room-saved-group"><h3>'+esc(labels[type]||type)+'</h3>'+L.savedSubsectionGroups(items).map(g=>g.name||items.some(t=>t.savedSubsection)?'<section class="saved-subsection"><h4>'+esc(g.name||'Ungrouped')+'</h4>'+g.rows.map(row).join('')+'</section>':g.rows.map(row).join('')).join('')+'</section>').join('');
}
function allActivePage(){
 const nav=tabs([['tasks','Tasks'],['side','Side tasks'],['library','Library']],allActiveTab,'all-active-tab','nested doing-tabs');
 const library=allActiveTab==='library',side=allActiveTab==='side';
 const section=(key,name,id,rows,content,seasonal=false)=>{
  if(!rows.length&&!seasonal)return '';
  const collapseKey=allActiveTab+':'+key,closed=allActiveCollapsed.has(collapseKey);
  return '<section class="room-task-section'+(seasonal?' seasonal-doing-section':' room-tone-'+Math.max(0,rooms().findIndex(r=>r.id===id))%12)+'"><div class="room-heading"><div class="room-heading-identity">'+(seasonal?'':guardianThumb(id))+button((closed?'▸ ':'▾ ')+esc(name)+' ('+rows.length+')','all-active-collapse',collapseKey,'ghost grow room-name','aria-expanded="'+!closed+'"')+'</div>'+(!library&&!side&&id?'<div class="room-heading-controls">'+button('Focus','focus',id,'room-focus')+'</div>':'')+'</div>'+(closed?'':content())+'</section>';
 };
 const view=library?'<div class="room-saved-sort" role="group" aria-label="Sort saved tasks">'+[['attention','Needs attention'],['name','Name'],['frequency','Most completed']].map(([id,label])=>button(label,'all-active-sort',id,allActiveSort===id?'active':'ghost','aria-pressed="'+(allActiveSort===id)+'"')).join('')+'</div>':!side?'<div class="doing-view" role="group" aria-label="Task view">'+button('Compact','set-doing-view','compact',doingDetailed?'':'selected','aria-pressed="'+!doingDetailed+'"')+button('Detailed','set-doing-view','detailed',doingDetailed?'selected':'','aria-pressed="'+doingDetailed+'"')+'</div>':'';
 let content='',completed='';
 if(library){
  if(L?.roomSavedRows)for(const r of rooms()){const rows=allActiveSavedRows(dailyLogHistoryBoard(),r,allActiveSort);content+=section('room:'+r.id,r.name,r.id,rows,()=>allActiveLibraryGroup(r,rows));}
 }else{
  const groups=side?[]:(SW?.activeGroups(board,M.date())||[]),eventIds=new Set(groups.flatMap(g=>g.tasks.map(t=>t.id))),allRows=allActiveRows(board,side),rows=allRows.filter(t=>!t.done&&!eventIds.has(t.id)&&(side||t.section!=='Seasonal'||t.doing));
  const recent=[...new Map([...allRows,...groups.flatMap(g=>g.tasks)].filter(t=>t.done).map(t=>[t.id,t])).values()];completed=completedDoingList(recent);
  const cards=items=>items.map((t,i)=>side?'<div>'+doingTaskCard(t,i)+(!mainTaskMoveBlocker(board,t)?button('Move to Tasks','move-main-task',t.id,'ghost wide','aria-label="Move '+esc(t.title)+' to Tasks"'):'')+'</div>':doingTaskCard(t,i)).join('');
  for(const r of [...rooms(),{id:'',name:'General'}]){const items=rows.filter(t=>(t.room||'')===r.id);content+=section('room:'+r.id,r.name,r.id,items,()=>cards(items));}
  for(const g of groups){const items=g.tasks.filter(t=>!t.done&&!t.side);content+=section('event:'+g.id,g.name,'',items,()=>cards(items),true);}
 }
 return '<div class="doing-board all-active-board'+(library?' room-saved-view':'')+'">'+nav+view+(!library&&!side?button('Start Focus','navigate','focus-hub','ghost wide'):'')+(content||'<p class="empty">No tasks to show</p>')+completed+'</div>';
}
function addAllActiveSaved(el){
 const id=el.dataset.id,r=el.dataset.room;
 if(change(b=>{const plan=L.savedActivationPlan(b,id,r,M);if(!['added','reopened'].includes(plan.status))throw Error('This task is already active or requires review.');L.activateSaved(b,id,[r],false,M);}))notice('Added to Tasks');
}

render();if(isChristmasActive())playChristmasJingle();window.TidyDailyLogReady?.then(()=>{if(route==='data'||route==='calendar'||route==='laundry'||route==='room'||route==='doing'||route==='side'||route==='focus')render();const snapshot=editor.querySelector('[data-daily-log-calendar-snapshot]');if(snapshot)renderCalendarDailyLogSnapshot(snapshot,snapshot.dataset.date);});if(storageWarning)notice(storageWarning);window.addEventListener('tidy-sharing-ready',()=>{if(board.features.browserSync&&Number(board.features.occasionalScheduleDefaultsVersion)===1)window.TidySharing?.queue();},{once:true});setTimeout(requestOpeningReminders,0);window.addEventListener('pageshow',e=>{if(e.persisted)requestOpeningReminders();});setTimeout(christmasReceiptReminder,1000);setInterval(updateClocks,1000);setInterval(()=>{if(editor.open)return;showOpeningReminders();if(editor.open)return;let refreshChanged=seasonalMaintain();const today=M.date();if(today!==maintenanceDate){const next=M.clone(board);M.refresh(next,today);const hasChanges=JSON.stringify(next)!==JSON.stringify(board);if(hasChanges){const savedRefresh=change(b=>Object.assign(b,next),{redraw:false});refreshChanged=refreshChanged||savedRefresh;if(savedRefresh)maintenanceDate=today;}else maintenanceDate=today;}seasonalReminders();reminders();customLaundryReminders();christmasReceiptReminder();const readyLaundry=F().laundry.filter(l=>M.laundryNeedsAttention(l)).map(l=>`${l.slot}:${M.laundryReminderPaused(l)}`).sort().join(',');const alertChanged=readyLaundry!==lastLaundryAttention;lastLaundryAttention=readyLaundry;const customLaundryAttention=customLaundryAttentionSignature(),customLaundryChanged=customLaundryAttention!==lastCustomLaundryAttention;lastCustomLaundryAttention=customLaundryAttention;const careChanged=careAttentionSignature()!==lastCareAttention;lastCareAttention=careAttentionSignature();const customChanged=customAttentionSignature()!==lastCustomAttention;lastCustomAttention=customAttentionSignature();if(refreshChanged||alertChanged||customLaundryChanged||careChanged||customChanged||today!==lastSeasonalDisplayDate)render();},30000);
if(location.hash.includes('access_token=')||new URLSearchParams(location.search).has('code')){route='settings';settingsTab='household';rememberBackState();render();window.addEventListener('tidy-sharing-ready',()=>window.TidySharing.init().catch(e=>notice(e.message)),{once:true});}
})();
