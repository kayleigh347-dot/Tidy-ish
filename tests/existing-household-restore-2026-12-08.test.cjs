'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const M=require('../js/model'),S=require('../js/sharing-model'),R=require('../js/household-restore');
const owner='owner',house='household',mode='merge',text=b=>JSON.stringify(b),raw=b=>S.project(b,{},owner);
function fixture(){
 const current=M.board(),backup=M.board();
 current.features.householdName='Our house';backup.features.householdName='Old name';
 const old=M.task({id:'task-old',title:'Clean sink',room:'bathroom',children:[M.child({id:'old-child',title:'Wipe taps'})]});M.add(current,old);
 M.completeChild(current,old.id,'old-child',true);
 const oldWin=current.features.wins[0];oldWin._actor='other-member';oldWin.at='2026-11-01T10:00:00Z';
 const matching=M.clone(old);matching.title='Older description';M.add(backup,matching);
 backup.features.wins.push(M.clone(oldWin));
 const missing=M.task({id:'task-new',title:'Clean bath',room:'bathroom',children:[M.child({id:'new-child',title:'Scrub bath'})]});M.add(backup,missing);M.completeChild(backup,missing.id,'new-child',true);
 const win=backup.features.wins.at(-1);win.at='2026-11-04T10:00:00Z';delete win._actor;win.person='Other';
 backup.features.questTimings.push({id:'attempt-new',taskId:'new-child',owner:'member:Other',durationMs:90000,at:'2026-11-04T10:00:00Z',room:'bathroom',kind:'valid',completionWinIds:[win.id]});
 backup.features.templates.push(M.task({id:'saved-new',title:'Clean bath',room:'bathroom',sourceTaskId:missing.id,savedSubsection:'Deep clean'}));
 current.features.templates.push(M.task({id:'saved-old',title:'Clean sink',room:'bathroom',sourceTaskId:old.id}));
 M.organiserSave(backup,'shopping',{title:'Milk',quantity:'2'});
 return {current,backup,oldWin,win};
}
test('merge adds missing families, saved definitions, points, timings and organiser items; matches stay byte-identical',()=>{
 const {current,backup,oldWin,win}=fixture(),before=raw(current),original=S.stable(before);
 before.settings.push({id:'unknown-setting',data:{retained:true}});
 const p=R.prepare(before,text(backup),mode,owner,house);
 a.equal(p.before.points,1);a.equal(p.after.points,2);
 a.equal(p.after.tasks,2);a.equal(p.after.subtasks,2);a.equal(p.after.completions,2);
 a.equal(p.after.templates,2);a.equal(p.after.timings,1);a.equal(p.after.organiser,1);
 a.deepEqual(p.payload.tasks.find(t=>t.id==='task-old'),before.tasks.find(t=>t.id==='task-old'));
 a.deepEqual(p.payload.wins.find(w=>w.id===oldWin.id),before.wins.find(w=>w.id===oldWin.id));
 a.equal(p.payload.wins.find(w=>w.id===win.id).completedBy,null);
 a.equal(p.payload.wins.find(w=>w.id===win.id).completedByName,'Other');
 a.deepEqual(p.payload.settings.find(r=>r.id==='unknown-setting'),{id:'unknown-setting',data:{retained:true}});
 a.equal(p.payload.settings.find(r=>r.id==='tidy-html-household-name').text,'Our house');
 a.equal(S.stable({...before,settings:before.settings.filter(r=>r.id!=='unknown-setting')}),original);
 const again=R.prepare(p.payload,text(backup),mode,owner,house);
 a.deepEqual(again.after,p.after);a.equal(S.equal(again.payload,p.payload),true,'repeating same backup makes no changes');
});
test('replacement takes shared backup identities without reusing household name, auth bindings, or falsely attributing older awards',()=>{
 const {current,backup,win}=fixture();backup.features.browserSync={house:'another',account:'another'};
 backup.tasks=backup.tasks.filter(t=>t.id==='task-new');backup.features.wins=backup.features.wins.filter(w=>w.id===win.id);
 const p=R.prepare(raw(current),text(backup),'replace',owner,house);
 a.equal(p.after.tasks,1);a.equal(p.after.points,1);
 a.equal(p.payload.wins[0].completedBy,null);a.equal(p.payload.wins[0].completedByName,'Other');
 a.equal(p.payload.settings.find(r=>r.id==='tidy-html-household-name').text,'Our house');
 a.equal(p.payload.browserSync,undefined);a.equal(p.payload.features,undefined);
 const restored=R.install(current,{payload:p.payload,account:owner,house,restoreEpoch:1},'project');
 a.equal(restored.features.browserSync.house,house);a.equal(restored.features.browserSync.restoreEpoch,1);
 a.equal(restored.features.browserSync.initial,false);
 a.equal(restored.tasks.length,1);a.equal(restored.tasks[0].id,'task-new');
 a.equal(S.equal(S.outgoing(restored,restored.features.browserSync),p.payload),true);
});
test('merge blocks new active title and saved-definition collisions, preserves current data',()=>{
 const {current,backup}=fixture();const b=raw(current),before=S.stable(b);
 backup.tasks.push(M.task({id:'ambiguous',title:'Clean the sink.',room:'bathroom'}));
 // Existing task was completed by its only subtask, so explicitly use an active pair.
 b.tasks.find(t=>t.id==='task-old').done=false;
 const original=S.stable(b);
 a.throws(()=>R.prepare(b,text(backup),'merge',owner,house),/Possible duplicate active task/);a.equal(S.stable(b),original);
 backup.tasks=backup.tasks.filter(t=>t.id!=='ambiguous');
 backup.features.templates.push(M.task({id:'duplicate',title:'Clean the sink.',room:'bathroom'}));
 a.throws(()=>R.prepare(raw(current),text(backup),'merge',owner,house),/Possible duplicate saved task/);
});
test('same completion identity is idempotent; matching event with a different ID is not guessed or awarded twice',()=>{
 const {current,backup,oldWin}=fixture();
 backup.features.wins.push({...M.clone(oldWin),id:'ambiguous-event'});
 a.throws(()=>R.prepare(raw(current),text(backup),'merge',owner,house),/Possible duplicate completion/);
});
test('stale sync stops before any save or rebase, fresh epoch installs exact shared board',async()=>{
 const {current,backup}=fixture(),before=raw(current),plan=R.prepare(before,text(backup),'replace',owner,house);
 const stale=R.install(current,{payload:before,account:owner,house,restoreEpoch:0},'project');
 const snapshot=S.stable(stale);let saves=0;
 await a.rejects(S.synchronize(stale,async()=>({house,account:owner,restoreEpoch:1,payload:plan.payload}),async()=>{saves++;return true;}),/Household restored on another device/);
 a.equal(saves,0);a.equal(S.stable(stale),snapshot);
 const fresh=R.install(stale,{payload:plan.payload,account:owner,house,restoreEpoch:1},'project');
 const result=await S.synchronize(fresh,async()=>({house,account:owner,restoreEpoch:1,payload:plan.payload}),async()=>{saves++;return true;});
 a.equal(saves,0);a.equal(result.accepted.features.browserSync.restoreEpoch,1);
 a.equal(result.accepted.features.wins.length,plan.after.completions);
});
test('recovery plan keeps name and exact snapshot payload without reprojecting historical records',()=>{
 const {current,backup}=fixture(),before=raw(current),p=R.prepare(before,text(backup),'replace',owner,house);
 const previous=R.previous(p.payload,before);a.equal(previous.after.points,1);
 a.deepEqual(previous.payload.wins,before.wins);a.deepEqual(previous.payload.tasks,before.tasks);
});
test('archive flags and local-only preference survive without reopening hidden tasks',()=>{
 const {current,backup}=fixture();backup.tasks.push(M.task({id:'archive',title:'Archived task',room:'bathroom',archived:true}));
 current.features.sound=false;
 for(const mode of ['merge','replace']){
  const p=R.prepare(raw(current),text(backup),mode,owner,house);
  a.equal(p.payload.tasks.find(t=>t.id==='archive').archived,true);
  const next=R.install(current,{payload:p.payload,account:owner,house,restoreEpoch:1},'project');
  a.ok(!next.tasks.some(t=>t.id==='archive'));a.equal(next.features.sound,false);
 }
});
test('preview points include archived totals; exact repeat is safe, ambiguous legacy aggregation blocked',()=>{
 const {current,backup}=fixture();
 backup.features.completionSummaries.push({id:'summary-1',count:4},{id:'summary-2',count:5});
 backup.features.taskDataArchives.push({id:'archive-points',kind:'completion',taskId:'task-new',rootId:'task-new',room:'bathroom',title:'Clean bath',period:'2025-01',count:3,points:3,minutes:0});
 const before=raw(current);
 const plan=R.prepare(before,text(backup),'replace',owner,house);
 a.equal(plan.before.points,1);a.equal(plan.after.points,14);
 a.equal(plan.payload.completionArchive.length,2);
 a.equal(R.prepare(plan.payload,text(backup),'merge',owner,house).after.points,14);
 a.throws(()=>R.prepare(before,text(backup),'merge',owner,house),/Older aggregate points/);
});
const fs=require('node:fs'),vm=require('node:vm'),Codec=require('../js/local-storage-codec.js');
const script=fs.readFileSync(require.resolve('../js/sharing.js'),'utf8');
function transport(options={}){
 const f=fixture();let board=f.current,remote=raw(f.current),previous=null,revision=1,epoch=0,operation=null,dialog,callCount=0,lost=!!options.lost;
 const copies=new Map(),rpc=[],notices=[],local=new Map(),user={id:owner,email:'owner@example.invalid'};
 const store={getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,String(v)),removeItem:k=>local.delete(k)};
 const Rcv={async save(db,k,v){if(options.storageFail)throw Error('IndexedDB unavailable');copies.set(k,v);},checkCapacity(){if(options.capacityFail)throw Error('Insufficient capacity');}};
 const U={getBoard:()=>board,assertReadableBoard(){},onSyncStatus(){},storageKey:'qa',notice:m=>notices.push(m),editing:()=>!!dialog,
  button:(label,action)=>'<button data-action="'+action+'">'+label+'</button>',field:()=>'',select:()=>'',card:x=>x,detail:()=>'',esc:String,
  dialog:(title,body,save,options)=>{dialog={title,body,save,options};},closeDialog(){dialog=null;},acceptSync:b=>{board=b;}};
 const db={auth:{getUser:async()=>({data:{user}})},rpc:async(name,args)=>{
  rpc.push(M.clone(args));switch(args.action){
   case 'list':return {data:{houses:[{id:house,ownerId:owner,label:'Our house'}],members:[]}};
   case 'read':return {data:{payload:M.clone(remote),revision,restoreEpoch:epoch,restoreOperation:operation}};
   case 'restore-copy':return {data:previous?{available:true,payload:M.clone(previous)}:{available:false}};
   case 'restore':case 'restore-previous':
    a.ok(copies.size>0,'device copy before upload');
    if(args.expected_revision!==revision)return {data:{restored:false}};
    if(options.failBeforeCommit)return {error:{message:'Failed to fetch'}};
    const next=args.action==='restore'?args.new_payload:previous;
    previous=remote;remote=M.clone(next);revision++;epoch++;operation=args.invite_code;callCount++;
    if(lost){lost=false;return {error:{message:'Failed to fetch'}};}
    return {data:{restored:true,revision,restoreEpoch:epoch}};
   default:throw Error('Unexpected RPC '+args.action);
  }
 }};
 const ctx={URL,URLSearchParams,sessionStorage:store,localStorage:store,location:{href:'https://example.invalid/',protocol:'https:',search:''},navigator:{onLine:false},crypto:{randomUUID:()=>String(rpc.length)+'-operation'},document:{addEventListener(){},getElementById(){return null;}},Event:class{},setTimeout:()=>1,clearTimeout(){},
  window:{TidyUI:U,TidyModel:M,TidySharedModel:S,TidyBackup:require('../js/backup-tools'),TidyHouseholdRestore:R,TidyStorageCodec:Codec,TidyTransferRecovery:Rcv,indexedDB:{},TidyHouseholdProject:{url:'https://project.invalid',publishableKey:'synthetic'},dispatchEvent(){},addEventListener(){},history:{}}};
 vm.runInNewContext(script.replace('const api={','window.__testSession=(u,db)=>{session={user:u};client=db;};\nconst api={'),ctx);ctx.window.__testSession(user,db);
 const fd=values=>({get:k=>values[k]??null});
 async function review(mode){await ctx.window.TidySharing.actions['house-restore-backup']();await dialog.save(fd({targetHouse:house,restoreMode:mode,houseBackup:{size:100,text:async()=>text(f.backup)}}));return dialog;}
 return {review,confirm:()=>dialog.save(fd({confirmRestore:'on'})),board:()=>board,remote:()=>remote,copies,rpc,notices,revision:()=>revision,mutateRemote:()=>{revision++;},callCount:()=>callCount,api:ctx.window.TidySharing};
}
test('actual transport preview is read-only; merge and previous recovery confirm exact target and retain device copy',async()=>{
 const f=transport(),before=text(f.board());
 await f.review('merge');a.equal(f.callCount(),0);a.equal(text(f.board()),before);
 await f.confirm();a.equal(f.callCount(),1);a.equal(f.board().features.wins.length,2);a.equal(f.board().features.browserSync.restoreEpoch,1);
 a.equal(text(Codec.decode([...f.copies.values()][0])),before);
 await f.review('previous');await f.confirm();a.equal(f.callCount(),2);a.equal(f.board().features.wins.length,1);a.equal(f.board().features.browserSync.restoreEpoch,2);
});
test('failed safety storage, capacity or stale review never sends restore RPC',async()=>{
 for(const opt of [{storageFail:true},{capacityFail:true},{}]){
  const f=transport(opt),before=text(f.board());await f.review('replace');if(!Object.keys(opt).length)f.mutateRemote();
  await a.rejects(f.confirm(),/unavailable|capacity|changed since preview/i);
  a.ok(!f.rpc.some(r=>r.action==='restore'));a.equal(text(f.board()),before);
 }
});
test('lost acknowledgement is checked by operation ID, not blindly uploaded again',async()=>{
 const f=transport({lost:true});await f.review('replace');await f.confirm();
 a.equal(f.callCount(),1);a.equal(f.rpc.filter(r=>r.action==='restore').length,1);a.equal(f.board().features.browserSync.restoreEpoch,1);
 const noCommit=transport({failBeforeCommit:true}),before=text(noCommit.board());await noCommit.review('replace');await a.rejects(noCommit.confirm(),/could not be confirmed/);
 a.equal(noCommit.callCount(),0);a.equal(text(noCommit.board()),before);a.equal(noCommit.copies.size,1);
});
test('sequential merge, replace and recovery all preserve the target binding',async()=>{
 const f=transport();await f.review('merge');await f.confirm();
 await f.review('replace');await f.confirm();a.equal(f.callCount(),2);a.equal(f.board().features.browserSync.restoreEpoch,2);
 await f.review('previous');await f.confirm();a.equal(f.callCount(),3);a.equal(f.board().features.browserSync.restoreEpoch,3);
});
test('optional undefined properties are not mistaken for changed persisted device data',async()=>{
 const f=transport();await f.review('merge');await f.confirm();
 f.board().features.optionalRuntimeField=undefined;
 await f.review('replace');await f.confirm();a.equal(f.callCount(),2);
});

test('overlapping archive and raw completion cannot silently double points',()=>{
 const {current,backup}=fixture();
 backup.features.taskDataArchives.push({id:'overlap',kind:'completion',taskId:'old-child',rootId:'task-old',room:'bathroom',title:'Wipe taps',period:'2026-11',count:1,points:1,minutes:0});
 a.throws(()=>R.prepare(raw(current),text(backup),'merge',owner,house),/Archived and individual completions may overlap/);
});
