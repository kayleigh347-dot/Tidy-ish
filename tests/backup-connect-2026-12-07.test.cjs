const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),S=require('../js/sharing-model.js'),Fresh=require('../js/fresh-house-core.js'),B=require('../js/backup-tools.js'),Codec=require('../js/local-storage-codec.js');
const source=fs.readFileSync(require.resolve('../js/sharing.js'),'utf8');
const app=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
const project='https://fresh.invalid',oldProject='https://old.invalid',owner='owner-test',testHouse='old-test-house',newHouse='00000000-0000-4000-8000-000000000123';
function restoredBoard(){
 const original=M.board();original.features.displayName='Synthetic';
 const t=M.task({id:'backup-task',title:'Restore test task',room:'kitchen'});
 M.add(original,t);M.finish(original,t.id,true);
 const w=original.features.wins[0];w.dailyChartMs=180000;
 original.features.questTimings.push({id:'saved-timer',taskId:t.id,taskTitle:t.title,owner:'historic-account|member:Synthetic',kind:'valid',durationMs:120000,at:w.at,completionWinIds:[w.id],note:'Synthetic note'});
 original.features.taskDataArchives.push({id:'saved-archive',kind:'completion',taskId:t.id,rootId:t.id,room:'kitchen',title:t.title,period:'2025-01',count:2,points:2,minutes:4});
 original.features.browserSync={account:'old-account',house:'old-house',project:oldProject};original.features.connectedHouse='old-house';
 const empty=M.board(),restored=B.applyRestore(empty,B.prepareRestore(empty,JSON.stringify(original),M),M);
 return {original,restored};
}
function fixture(board,{failFirst=false,storageGuard=()=>{},recoveryFails=false,capacityFails=false,largeCopy=false}={}){
 let current=board,dialog=null,created=false,failed=false,notices=[],rpc=[],renders=0;
 const local=new Map(),storage=new Map(),timerCallbacks=new Map();let timerId=0;
 const store=m=>({getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)});
 const copies=new Map();
 const Recovery={
  async save(db,key,raw){if(recoveryFails)throw Error('IndexedDB blocked');if(copies.has(key)&&copies.get(key)!==raw)throw Error('copy changed');copies.set(key,raw);},
  async preserve(store,db,key,raw){if(largeCopy)throw Error('Quota exceeded');if(!store.getItem(key))store.setItem(key,raw);},
  checkCapacity(store,key,raw,probe){if(capacityFails)throw Error('Not enough room for connected board');assert.equal(copies.size||[...local.keys()].filter(k=>k.startsWith('qa-before-fresh-house-')).length,1);assert.ok(raw.includes('browserSync')||Codec.decode(raw).features.browserSync);}
 };
 const user={id:owner,email:'owner@example.invalid'};
 const ui={getBoard:()=>current,assertReadableBoard:storageGuard,storageKey:'qa',onSyncStatus(){renders++;},notice:m=>notices.push(m),navigate(){},editing:()=>!!dialog,
  button:(label,action)=>'<button data-action="'+action+'">'+label+'</button>',
  field:(label,name,value='')=>'<label>'+label+'<input name="'+name+'" value="'+value+'"></label>',
  card:x=>x,detail:(title,body,open)=>'<details'+(open?' open':'')+'>'+title+body+'</details>',select:()=>'<select></select>',esc:x=>String(x??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;'),
  dialog:(title,body,save,options)=>{dialog={title,body,save,options};},closeDialog:()=>{dialog=null;},
  acceptSync:next=>{current=next;},change(){throw Error('Unexpected local change');}};
 const db={auth:{getUser:async()=>({data:{user},error:null})},rpc:async(name,args)=>{
  rpc.push({name,args:JSON.parse(JSON.stringify(args))});
  assert.equal(name,'tidyish_household_v2');
  if(args.action==='list')return {data:{houses:[{id:testHouse,ownerId:owner,label:'Test household'},...(created?[{id:newHouse,ownerId:owner,label:'Household'}]:[])],members:[]},error:null};
  if(args.action==='create'){
    assert.equal(args.p_house_id,newHouse);
    if(failFirst&&!failed){failed=true;return {data:null,error:{message:'Failed to fetch'}};}
    created=true;return {data:{houseId:newHouse,revision:1},error:null};
  }
  if(args.action==='invite'){assert.equal(args.p_house_id,newHouse);return {data:{code:'synthetic-invite-code'},error:null};}
  throw Error('Unexpected RPC: '+args.action);
 }};
 const ctx={URL,URLSearchParams,sessionStorage:store(storage),localStorage:store(local),location:{href:'https://example.invalid/index.html',protocol:'https:',search:''},navigator:{onLine:false},
  crypto:{randomUUID:()=>newHouse},document:{addEventListener(){},hidden:false,getElementById(){return null;}},Event:class{},
  setTimeout(fn){timerCallbacks.set(++timerId,fn);return timerId;},clearTimeout:id=>timerCallbacks.delete(id),
  window:{TidyTransferRecovery:Recovery,...(largeCopy?{indexedDB:{}}:{}),TidyUI:ui,TidyModel:M,TidySharedModel:S,TidyFreshHouse:Fresh,TidyStorageCodec:Codec,TidyHouseholdProject:{url:project,publishableKey:'synthetic'},dispatchEvent(){},addEventListener(){},history:{state:{},replaceState(){}}}};
 vm.runInNewContext(source.replace('const api={','window.__testSession=(u,db)=>{session={user:u};client=db;};\nconst api={'),ctx);
 ctx.window.__testSession(user,db);
 return {api:ctx.window.TidySharing,board:()=>current,dialog:()=>dialog,local,rpc,notices,timerCallbacks,copies};
}
test('restored data is local until confirmed creation, then owner invites the new household only',async()=>{
 const {original,restored}=restoredBoard(),f=fixture(restored);
 assert.equal(restored.features.browserSync,undefined);
 assert.match(f.api.panel(),/Create household from saved data/);
 assert.doesNotMatch(f.api.panel(),/data-action="house-invite"/);
 await f.api.actions['house-refresh']();f.rpc.length=0;
 const before=JSON.stringify(restored);
 await f.api.actions['house-connect-local']();
 assert.equal(f.rpc.length,0,'review must not upload');
 assert.match(f.dialog().body,/1 tasks · 0 subtasks · 1 completions/);
 assert.match(f.dialog().options.saveLabel,/Create household and sync/);
 await f.dialog().save();
 assert.deepEqual(f.rpc.map(x=>x.args.action),['create','list']);
 const payload=f.rpc[0].args.new_payload;
 assert.equal(payload.tasks[0].id,'backup-task');
 assert.equal(payload.wins[0].id,original.features.wins[0].id);
 assert.equal(payload.wins[0].htmlDailyChartMs,180000);
 assert.deepEqual(S.importRaw(payload).features.questTimings,original.features.questTimings);
 assert.deepEqual(S.importRaw(payload).features.taskDataArchives,original.features.taskDataArchives);
 assert.equal(f.board().features.browserSync.house,newHouse);
 assert.equal(f.board().features.browserSync.project,project);
 assert.equal(JSON.stringify(restored),before,'source unchanged');
 const saved=[...f.local].find(([k])=>k.startsWith('qa-before-fresh-house-'));
 assert.ok(saved);assert.deepEqual(Codec.decode(saved[1]),restored);
 assert.match(f.api.panel(),/data-action="house-invite"/);
 await f.api.actions['house-invite']();
 assert.equal(f.rpc.at(-1).args.p_house_id,newHouse);
 assert.match(f.api.panel(),/synthetic-invite-code/);
});
test('network failure keeps restored data and same create identity for retry',async()=>{
 const {restored}=restoredBoard(),f=fixture(restored,{failFirst:true}),before=JSON.stringify(restored);
 await f.api.actions['house-connect-local']();const review=f.dialog();
 await assert.rejects(review.save(),/Failed to fetch/);
 assert.equal(JSON.stringify(f.board()),before);
 assert.equal(f.board().features.browserSync,undefined);
 await review.save();
 const calls=f.rpc.filter(x=>x.args.action==='create');
 assert.equal(calls.length,2);assert.equal(calls[0].args.p_house_id,calls[1].args.p_house_id);
 assert.equal([...f.local.keys()].filter(k=>k.startsWith('qa-before-fresh-house-')).length,1);
 assert.equal(f.board().features.browserSync.house,newHouse);
});
test('old-project or wrong-account bindings cannot generate a new-project invite',async()=>{
 for(const state of [{kind:'v2',house:testHouse,account:owner,project:oldProject},{kind:'v2',house:testHouse,account:'wrong-user',project}]){
  const {restored}=restoredBoard();restored.features.browserSync=state;
  const f=fixture(restored);
  assert.match(f.api.panel(),/Create household from saved data/);
  assert.doesNotMatch(f.api.panel(),/data-action="house-invite"/);
  await assert.rejects(f.api.actions['house-invite'](),/Choose and connect a household from this account/);
  assert.equal(f.rpc.length,0);
 }
});
test('changed restore review is rejected without writing to the database',async()=>{
 const {restored}=restoredBoard(),f=fixture(restored);
 await f.api.actions['house-connect-local']();f.board().tasks[0].title='New edit';
 await assert.rejects(f.dialog().save(),/board changed after you reviewed/);
 assert.equal(f.rpc.length,0);assert.equal(f.board().tasks[0].title,'New edit');
});
test('local restore clears sharing state and routes to the household connection panel without automatic write',()=>{
 const {restored}=restoredBoard(),f=fixture(restored);
 f.api.localBoardRestored();
 assert.equal(f.rpc.length,0);
 assert.match(f.api.panel(),/Backup saved locally/);
 assert.match(app,/board=next;route='settings';settingsTab='household';[^\n]+localBoardRestored/);
});

test('invalid storage blocks household transfer before preview or remote write, and after review',async()=>{
 const {restored}=restoredBoard();let invalid=true;
 const f=fixture(restored,{storageGuard(){if(invalid)throw Error('Saved data could not be opened. No transfer.');}});
 assert.match(f.api.panel(),/Household connection paused/);
 assert.doesNotMatch(f.api.panel(),/data-action="house-connect-local"/);
 await assert.rejects(f.api.actions['house-connect-local'](),/No transfer/);
 assert.equal(f.rpc.length,0);assert.equal(f.local.size,0);
 invalid=false;await f.api.actions['house-connect-local']();const review=f.dialog();invalid=true;
 await assert.rejects(review.save(),/No transfer/);assert.equal(f.rpc.length,0);assert.equal(f.local.size,0);
});
test('full localStorage safety-copy path uses recovery database before creation, no original mutation',async()=>{
 const {restored}=restoredBoard(),f=fixture(restored,{largeCopy:true}),before=JSON.stringify(restored);
 await f.api.actions['house-connect-local']();await f.dialog().save();
 assert.equal(f.rpc.filter(x=>x.args.action==='create').length,1);
 assert.equal(f.copies.size,1);assert.deepEqual(Codec.decode([...f.copies.values()][0]),restored);
 assert.equal(JSON.stringify(restored),before);
 assert.ok(![...f.local.keys()].some(k=>k.startsWith('qa-before-fresh-house-')));
 assert.equal(f.board().features.browserSync.house,newHouse);
});
test('recovery write or connected-board space failure blocks any creation RPC',async()=>{
 for(const options of [{recoveryFails:true,largeCopy:true},{capacityFails:true,largeCopy:true}]){
  const {restored}=restoredBoard(),f=fixture(restored,options),before=JSON.stringify(restored);
  await f.api.actions['house-connect-local']();
  await assert.rejects(f.dialog().save(),/Nothing sent/);
  assert.equal(f.rpc.length,0);assert.equal(JSON.stringify(f.board()),before);
  assert.equal(f.board().features.browserSync,undefined);
 }
});
