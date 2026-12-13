const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const M=require('../js/model.js');
const S=require('../js/sharing-model.js');
const Codec=require('../js/local-storage-codec.js');

const source=fs.readFileSync(path.join(__dirname,'../js/sharing.js'),'utf8');
function fixture(initialBoard,{online=true,editing=false}={}){
 let board=initialBoard,isEditing=editing,now=0,nextTimer=1;
 const timers=new Map(),scheduledDelays=[],storage=new Map(),listeners={},dialogListeners={};
 const editor={addEventListener:(name,fn)=>{dialogListeners[name]=fn;}};
 const ui={getBoard:()=>board,acceptSync:next=>{board=next;},onSyncStatus(){},notice(){},editing:()=>isEditing,button:(label,action)=>`<button data-action="${action}">${label}</button>`,field:(label,name)=>`<label>${label}<input name="${name}"></label>`,card:x=>x,detail:(title,body)=>`<details>${title}${body}</details>`,select:()=>'<select></select>',esc:x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),storageKey:'qa'};
 const mapStore={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
 if(board.features.browserSync)storage.set('tidyish-html-v023-sync-approved:'+board.features.browserSync.account+'/'+board.features.browserSync.house,'yes');
 const ctx={URL,URLSearchParams,sessionStorage:mapStore,localStorage:mapStore,location:{href:'https://example.test/index.html',protocol:'https:',search:''},navigator:{onLine:online},document:{addEventListener:(n,fn)=>{listeners['document:'+n]=fn;},hidden:false,getElementById:id=>id==='editor'?editor:null},Event:class{},setTimeout(fn,ms=0){const id=nextTimer++;scheduledDelays.push(ms);timers.set(id,{fn,at:now+ms,ms});return id;},clearTimeout(id){timers.delete(id);},window:{TidyUI:ui,TidyModel:M,TidySharedModel:S,TidyStorageCodec:Codec,dispatchEvent(){},addEventListener:(n,fn)=>{listeners[n]=fn;},history:{state:{},replaceState(){}}}};
 const hooked=source.replace('const api={','window.__testStatus=()=>status;window.__testPending=()=>hasPendingChanges();window.__setSession=(person,db)=>{session={user:person};client=db;};\nconst api={');
 vm.runInNewContext(hooked,ctx,{filename:'sharing.js'});
 async function advance(ms){const end=now+ms;let runs=0;while(true){const item=[...timers.entries()].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!item)break;if(++runs>100)throw Error('Timer loop exceeded test bound.');const [id,t]=item;timers.delete(id);now=t.at;await t.fn();}now=end;}
 function closeEditor(){isEditing=false;dialogListeners.close?.();}
 return {api:ctx.window.TidySharing,ctx,timers,scheduledDelays,listeners,storage,advance,closeEditor,status:()=>ctx.window.__testStatus(),hasPending:()=>ctx.window.__testPending(),getBoard:()=>board,setBoard:next=>{board=next;},setSession:(person,db)=>ctx.window.__setSession(person,db),setEditing:value=>{isEditing=value;},setOnline:value=>{ctx.navigator.onLine=value;}};
}
function pendingBoard(){const board=M.board(),task=M.task({id:'retry-task',title:'Wipe the table'});M.add(board,task);const base=S.project(board,{},'owner');board.features.browserSync={account:'owner',house:'house',kind:'legacy',base,native:S.snapshot(board),initial:false,hidden:[],choices:{},conflicts:[],retired:[]};board.tasks[0].title='Wipe the whole table';return {board,base};}
async function reachFinalRetry(app,client){await assert.rejects(app.api.sync(),/shared board read failed/);await app.advance(52000);assert.equal(client.readCount,5);assert.deepEqual([...app.timers.values()].map(t=>t.ms),[60000]);}
async function verifyManualRefreshAfterFinalRetry(app,client){const before=client.readCount;app.api.queue({immediate:true});app.listeners.online();await app.advance(120000);assert.equal(client.readCount,before,'automatic events stay stopped after the deferred final retry actually runs');await assert.rejects(app.api.actions['house-sync'](),/shared board read failed/);assert.equal(client.readCount,before+1);assert.deepEqual([...app.timers.values()].map(t=>t.ms),[2000]);}
function mockClient({remote,read,casFailures=0,authError=null,rpcErrors={},getPayload,getRevision,onSave}={}){
 let activeReads=0,maxConcurrentReads=0,readCount=0,saveCount=0;
 const savedPayloads=[];
 return {
  auth:{getUser:async()=>authError?{data:null,error:authError}:{data:{user:{id:'owner',email:'owner@example.test'}},error:null}},
  rpc:async(name,args)=>{
   const rpcError=rpcErrors[`${name}:${args.action}`];if(rpcError)return {data:null,error:rpcError};
   if(args.action==='list'&&name==='mission_house_sharing')return {data:{houses:[{id:'house',label:'House'}],members:[]},error:null};
   if(args.action==='list'&&name==='tidyish_household_v2')return {data:{houses:[],members:[]},error:null};
   if(name==='save_shared_mission_board'||name==='save_mission_board'){saveCount++;if(casFailures>0){casFailures--;return {data:false,error:null};}savedPayloads.push(args.new_payload);if(onSave)return onSave(args.new_payload,saveCount);return {data:true,error:null};}
   return {data:true,error:null};
  },
  from(){
   return {select(){
    return {eq(){
     return {maybeSingle:async()=>{
      readCount++;activeReads++;maxConcurrentReads=Math.max(maxConcurrentReads,activeReads);
      try{if(read)await read(readCount);return {data:{payload:getPayload?getPayload():remote,revision:getRevision?getRevision():1},error:null};}
      finally{activeReads--;}
     }};
    }};
   }};
  },
  channel(){return {on(){return this;},subscribe(){return this;}};},removeChannel:async()=>{},get readCount(){return readCount;},get saveCount(){return saveCount;},get maxConcurrentReads(){return maxConcurrentReads;},savedPayloads};
}

test('transient network failure retries with bounded backoff and then syncs pending edits',async()=>{
 const {board,base}=pendingBoard(),app=fixture(board),client=mockClient({remote:base,read:async n=>{if(n===1)throw new TypeError('Failed to fetch');}});app.setSession({id:'owner'},client);
 await assert.rejects(app.api.sync(),/Sync error: shared board read failed/);
 assert.deepEqual([...app.timers.values()].map(t=>t.ms),[2000]);
 assert.match(app.status(),/Retrying in 2 seconds/i);
 board.tasks[0].title='Wipe the table and the sides';
 await app.advance(2000);
 assert.equal(client.saveCount,1);
 assert.equal(client.savedPayloads[0].tasks[0].text,'Wipe the table and the sides');
 assert.match(app.api.panel(),/Synced at \d{2}:\d{2}/);
 assert.equal(app.timers.size,0);
});

test('sharing.js retries a lost Undo acknowledgement after codec reload and clears only on success',async()=>{
 const local=M.board(),task=M.task({id:'lost-ack-integration-task',title:'Reset the kitchen'});M.add(local,task);
 const base=S.project(local,{},'owner');local.features.browserSync={account:'owner',house:'house',kind:'legacy',base,native:S.snapshot(local),initial:false,hidden:[],choices:{},conflicts:[],retired:[]};M.finish(local,task.id,true);
 const winIds=local.tasks.find(row=>row.id===task.id)._completionIds.slice();local.features.questTimings.push({id:'lost-ack-integration-timing',taskId:task.id,owner:'owner',kind:'valid',durationMs:30000,at:'2026-11-27T09:04:00.000Z',completionWinIds:winIds});
 let remote=M.clone(base),revision=1;
 const app=fixture(local),client=mockClient({remote:base,getPayload:()=>remote,getRevision:()=>revision,onSave:(payload,count)=>{remote=M.clone(payload);revision++;return count<=2?{data:null,error:new TypeError(count===1?'Completion acknowledgement lost':'Undo acknowledgement lost')}:{data:true,error:null};}});
 app.setSession({id:'owner'},client);
 await assert.rejects(app.api.sync(),/Completion acknowledgement lost/);
 const completed=app.getBoard(),undone=M.clone(completed);M.finish(undone,task.id,false);S.transition(completed,undone);
 const stored=Codec.encode(undone),reloaded=M.normalize(Codec.decode(stored));app.setBoard(reloaded);
 assert.equal(reloaded.features.browserSync.pendingUndos.length,1,'the validated Undo marker survives real storage serialization and normalization');
 assert.equal(app.hasPending(),true,'an unacknowledged Undo remains visibly pending after reload');

 const payload=S.outgoing(reloaded,reloaded.features.browserSync),remoteWithOtherWin=M.clone(remote);
 remoteWithOtherWin.wins.push({...M.clone(remote.wins[0]),id:'unrelated-remote-win'});
 assert.throws(()=>app.api._protectRemoteRows(remoteWithOtherWin,payload,reloaded.features.browserSync,reloaded),/unrelated-remote-win/,'a different unbased win stays protected');
 const remoteWithOtherTiming=M.clone(remote);
 remoteWithOtherTiming.settings.push({id:'tidy-timing:unrelated-remote-timing',timing:{id:'unrelated-remote-timing',taskId:task.id,completionWinIds:['unrelated-remote-win']}});
 assert.throws(()=>app.api._protectRemoteRows(remoteWithOtherTiming,payload,reloaded.features.browserSync,reloaded),/unrelated-remote-timing/,'a different unbased timing row stays protected');
 const malformedState=M.clone(reloaded.features.browserSync);malformedState.pendingUndos[0].rows=[];
 assert.throws(()=>app.api._protectRemoteRows(remote,payload,malformedState,reloaded),/Safety stop: shared wins record/,'an incomplete marker cannot authorize deletion');

 await assert.rejects(app.api.sync(),/Undo acknowledgement lost/);
 assert.equal(app.getBoard().features.browserSync.pendingUndos.length,1,'a save with a lost response retains the Undo marker');
 assert.equal(app.hasPending(),true);
 assert.equal(remote.wins.some(row=>winIds.includes(row.id)),false,'the server accepted removal of the exact pending-Undo wins');
 assert.deepEqual(S.importRaw(remote).features.questTimings,[],'the server accepted removal of the linked timing row');

 await app.api.sync();
 assert.equal(client.saveCount,2,'the final no-op read clears the marker without a redundant save');
 assert.equal(app.getBoard().features.browserSync.pendingUndos.length,0,'a successful read of the already-undone server state clears the marker');
 assert.equal(app.hasPending(),false,'no changes remain pending after acknowledgement');
 assert.equal(remote.wins.some(row=>winIds.includes(row.id)),false);
 assert.deepEqual(S.importRaw(remote).features.questTimings,[]);
});

test('CAS exhaustion gets a bounded retry instead of dropping the pending edit',async()=>{
 const {board,base}=pendingBoard(),app=fixture(board),client=mockClient({remote:base,casFailures:3});app.setSession({id:'owner'},client);
 await assert.rejects(app.api.sync(),/Another device is updating this house/);
 assert.equal(client.saveCount,3);
 assert.deepEqual([...app.timers.values()].map(t=>t.ms),[2000]);
 await app.advance(2000);
 assert.equal(client.saveCount,4);
 assert.equal(client.savedPayloads.length,1);
});

for(const changedField of ['house','account'])test(`a scheduled retry is discarded after the ${changedField} changes`,async()=>{
 const {board,base}=pendingBoard(),app=fixture(board),client=mockClient({remote:base,read:async n=>{if(n===1)throw new TypeError('Failed to fetch');}});app.setSession({id:'owner'},client);
 await assert.rejects(app.api.sync(),/shared board read failed/);
 board.features.browserSync[changedField]=changedField==='house'?'another-house':'another-account';
 await app.advance(2000);
 assert.equal(client.readCount,1);
 assert.equal(client.saveCount,0);
});

test('transient failures stop after the bounded retry window and keep local edits',async()=>{
 const {board,base}=pendingBoard(),app=fixture(board),client=mockClient({remote:base,read:async()=>{throw new TypeError('Failed to fetch');}});app.setSession({id:'owner'},client);
 await assert.rejects(app.api.sync(),/shared board read failed/);
 await app.advance(112000);
 assert.equal(client.readCount,6);
 assert.deepEqual(app.scheduledDelays,[2000,5000,15000,30000,60000]);
 assert.equal(app.timers.size,0);
 assert.equal(board.tasks[0].title,'Wipe the whole table');
 assert.match(app.status(),/pending changes remain saved/i);
 const attemptsAtExhaustion=client.readCount;
 app.api.queue({immediate:true});app.listeners.online();await app.advance(120000);
 assert.equal(client.readCount,attemptsAtExhaustion,'automatic queue and reconnect events do not restart an exhausted retry window');
 assert.equal(app.timers.size,0);
 await assert.rejects(app.api.actions['house-sync'](),/shared board read failed/);
 assert.deepEqual([...app.timers.values()].map(t=>t.ms),[2000]);
});

test('the final scheduled retry resumes when its timer fires offline',async()=>{
 const {board,base}=pendingBoard(),app=fixture(board),client=mockClient({remote:base,read:async()=>{throw new TypeError('Failed to fetch');}});app.setSession({id:'owner'},client);
 await reachFinalRetry(app,client);app.setOnline(false);await app.advance(60000);
 assert.equal(client.readCount,5);assert.equal(app.timers.size,0);assert.match(app.status(),/waiting for an internet connection/i);
 app.setOnline(true);app.listeners.online();await app.advance(0);
 assert.equal(client.readCount,6,'the reserved final retry runs once after connectivity returns');
 await verifyManualRefreshAfterFinalRetry(app,client);
});

test('the final scheduled retry resumes when its timer fires during editing',async()=>{
 const {board,base}=pendingBoard(),app=fixture(board),client=mockClient({remote:base,read:async()=>{throw new TypeError('Failed to fetch');}});app.setSession({id:'owner'},client);
 await reachFinalRetry(app,client);app.setEditing(true);await app.advance(60000);
 assert.equal(client.readCount,5);assert.equal(app.timers.size,0);assert.match(app.status(),/resumes when editing is closed/i);
 app.closeEditor();await app.advance(0);
 assert.equal(client.readCount,6,'the reserved final retry runs once after editing closes');
 await verifyManualRefreshAfterFinalRetry(app,client);
});

test('authentication and permission failures do not schedule retries',async()=>{
 const authBoard=pendingBoard(),authApp=fixture(authBoard.board),auth=mockClient({remote:authBoard.base,authError:Object.assign(Error('Invalid JWT'),{status:401})});authApp.setSession({id:'owner'},auth);
 await assert.rejects(authApp.api.sync(),/Invalid JWT/);assert.equal(authApp.timers.size,0);assert.equal(auth.readCount,0);
 const permissionBoard=pendingBoard(),permissionApp=fixture(permissionBoard.board),permission=mockClient({remote:permissionBoard.base,read:async()=>{throw Object.assign(Error('Permission denied'),{status:403});}});permissionApp.setSession({id:'owner'},permission);
 await assert.rejects(permissionApp.api.sync(),/Permission denied/);assert.equal(permissionApp.timers.size,0);assert.equal(permission.readCount,1);
});

test('RPC status and codes survive both wrappers and override retryable message text',async()=>{
 for(const item of [
  {name:'mission_house_sharing',code:'42501',status:403,kind:'legacy'},
  {name:'tidyish_household_v2',code:'PGRST301',status:401,kind:'v2'}
 ]){
  const {board,base}=pendingBoard();board.features.browserSync.kind=item.kind;
  const rpcError=Object.assign(Error('Failed to fetch'),{code:item.code,status:item.status});
  const app=fixture(board),client=mockClient({remote:base,rpcErrors:{[`${item.name}:list`]:rpcError}});app.setSession({id:'owner'},client);
  let caught;try{await app.api.sync();}catch(error){caught=error;}
  assert.ok(caught,`${item.name} failure is surfaced`);
  assert.equal(caught.cause?.cause?.code,item.code);
  assert.equal(caught.cause?.cause?.status,item.status);
  assert.equal(app.timers.size,0,`${item.status} takes precedence over retryable message text`);
 }
});

test('pending edits retry after the editor closes',async()=>{
 const {board,base}=pendingBoard(),app=fixture(board,{editing:true}),client=mockClient({remote:base});app.setSession({id:'owner'},client);
 app.api.queue();await app.advance(900);
 assert.equal(client.readCount,0);
 app.closeEditor();await app.advance(900);
 assert.equal(client.saveCount,1);
});

test('a second sync request while one is in flight never overlaps the remote read',async()=>{
 const {board,base}=pendingBoard(),app=fixture(board);let finishRead;
 const client=mockClient({remote:base,read:async n=>{if(n===1)await new Promise(resolve=>{finishRead=resolve;});}});app.setSession({id:'owner'},client);
 const first=app.api.sync();await new Promise(resolve=>setImmediate(resolve));
 await app.api.sync();assert.equal(client.maxConcurrentReads,1);
 finishRead();await first;assert.equal(client.maxConcurrentReads,1);
});

test('a competing merge made during a save is retried against one shared baseline without a conflict popup',async()=>{
 const Cleanup=require('../js/task-cleanup.js');
 const date=n=>'2026-12-13T10:'+String(n).padStart(2,'0')+':00Z';
 const seed=M.board();
 for(const id of ['a','b','c','unrelated']){
  M.add(seed,M.task({id,title:'Clean sink',room:'bathroom',syncUpdatedAt:date(0)}));M.finish(seed,id,true);seed.tasks.find(t=>t.id===id).syncUpdatedAt=date(0);
 }
 const base=S.project(seed,{},'owner');
 const connect=account=>{const b=S.importRaw(M.clone(base));b.features.browserSync={account,house:'house',kind:'legacy',base:M.clone(base),native:S.snapshot(b),initial:false,hidden:[],choices:{},conflicts:[],retired:[]};return b;};
 const merge=(b,keep,source,n)=>{const p=Cleanup.manualPlan(b,keep,source);assert.equal(p.reason,'');Cleanup.applyManual(b,keep,source,p.signature);for(const id of [keep,source])b.tasks.find(t=>t.id===id).syncUpdatedAt=date(n);};
 const local=connect('owner'),other=connect('andy');merge(other,'a','b',10);
 let remote=S.outgoing(other,other.features.browserSync),revision=1;
 local.tasks.find(t=>t.id==='unrelated').notes='Separate local edit';local.tasks.find(t=>t.id==='unrelated').syncUpdatedAt=date(5);
 const app=fixture(local),client=mockClient({getPayload:()=>M.clone(remote),getRevision:()=>revision,onSave:(payload,count)=>{
  remote=M.clone(payload);revision++;
  if(count===1){const current=M.clone(app.getBoard());merge(current,'b','c',20);app.setBoard(current);}
  return {data:true,error:null};
 }});
 app.setSession({id:'owner'},client);
 await app.api.sync();
 assert.match(app.status(),/Saved in this browser. Waiting to sync|Syncing newest task changes/);
 assert.equal(app.getBoard().features.browserSync.base.tasks.find(t=>t.id==='b').archived,undefined);
 await app.advance(2000);
 assert.match(app.status(),/Synced at/);
 assert.deepEqual(app.getBoard().tasks.filter(t=>!t.archived).map(t=>t.id).sort(),['a','b','unrelated']);
 assert.deepEqual(remote.tasks.find(t=>t.id==='b').androidTask.mergedTaskIds,['c']);
 assert.equal(remote.tasks.find(t=>t.id==='c').archived,true);
 assert.equal(remote.tasks.find(t=>t.id==='unrelated').notes,'Separate local edit');
 assert.deepEqual(remote.wins,base.wins);
 assert.equal(app.hasPending(),false);
 const saves=client.saveCount;await app.api.sync();assert.equal(client.saveCount,saves);
});

test('a newer subtask added during an overlapping merge save is replayed through the shared task policy',async()=>{
 const Cleanup=require('../js/task-cleanup.js'),stamp=n=>'2026-12-13T11:'+String(n).padStart(2,'0')+':00Z',seed=M.board();
 for(const id of ['a','b','other'])M.add(seed,M.task({id,title:'Wipe shelf',room:'bathroom',syncUpdatedAt:stamp(0)}));
 const base=S.project(seed,{},'owner');
 const connect=account=>{const b=S.importRaw(M.clone(base));b.features.browserSync={account,house:'house',kind:'legacy',base:M.clone(base),native:S.snapshot(b),initial:false,hidden:[],choices:{},conflicts:[],retired:[]};return b;};
 const local=connect('owner'),other=connect('andy'),p=Cleanup.manualPlan(other,'a','b');Cleanup.applyManual(other,'a','b',p.signature);
 for(const id of ['a','b'])other.tasks.find(t=>t.id===id).syncUpdatedAt=stamp(10);
 local.tasks.find(t=>t.id==='other').notes='Independent edit';local.tasks.find(t=>t.id==='other').syncUpdatedAt=stamp(5);
 let remote=S.outgoing(other,other.features.browserSync),revision=1;
 const app=fixture(local),client=mockClient({getPayload:()=>M.clone(remote),getRevision:()=>revision,onSave:(payload,count)=>{
  remote=M.clone(payload);revision++;
  if(count===1){const current=M.clone(app.getBoard()),t=current.tasks.find(t=>t.id==='b');t.children.push(M.child({id:'new-child',title:'Wipe underside',syncUpdatedAt:stamp(20)}));t.syncUpdatedAt=stamp(20);app.setBoard(current);}
  return {data:true,error:null};
 }});
 app.setSession({id:'owner'},client);
 await app.api.sync();await app.advance(2000);
 assert.match(app.status(),/Synced at/);
 assert.ok(!remote.tasks.find(t=>t.id==='b').archived);
 assert.equal(remote.tasks.find(t=>t.id==='new-child').parentId,'b');
 assert.ok(app.getBoard().tasks.find(t=>t.id==='b').children.some(t=>t.id==='new-child'));
 assert.equal(app.hasPending(),false);
 assert.deepEqual(remote.wins,base.wins);
});

test('sync diagnostic groups repeated failures, excludes raw sensitive data and stays scoped to the account',async()=>{
 const {board,base}=pendingBoard(),app=fixture(board),popups=[];app.ctx.window.TidyUI.dialog=(title,body)=>popups.push({title,body});
 const client=mockClient({remote:base,read:async()=>{throw new TypeError('Failed to fetch credential=TEST_SECRET');}});app.setSession({id:'owner'},client);
 await assert.rejects(app.api.sync(),/shared board read failed/);
 assert.equal(popups.length,1);assert.match(popups[0].body,/Connection or request interrupted/);assert.doesNotMatch(popups[0].body,/TEST_SECRET/);
 await app.advance(2000);assert.equal(popups.length,1);
 const stored=[...app.storage].find(([k])=>k.startsWith('tidyish-sync-diagnostics:v1:'));
 assert.ok(stored);assert.equal(JSON.parse(stored[1])[0].count,2);assert.doesNotMatch(stored[1],/TEST_SECRET/);
 assert.match(app.api.panel(),/Sync error history/);
 app.setSession({id:'other'},client);assert.doesNotMatch(app.api.panel(),/Sync error history/);
});
