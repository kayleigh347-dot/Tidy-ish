'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),R=require('../js/household-restore'),X=require('../js/household-transfer'),fs=require('node:fs');
function server(board){
 let revision=1,epoch=0,payload=M.clone(board),staging=null,commits=0,calls=[],failedPart=false,failedCommit=false;
 async function rpc(x){
  calls.push(x.action);
  if(x.action==='read-info'){const s=JSON.stringify(payload),parts=X.split(s);return {revision,restoreEpoch:epoch,parts:parts.length,characters:[...s].length,...(parts.length===1?{payload:M.clone(payload)}:{})};}
  if(x.action==='read-part'){if(x.expected_revision!==revision||x.restore_epoch!==epoch)return {changed:true};return {part:X.split(JSON.stringify(payload))[x.part_no]};}
  if(x.action.startsWith('begin-')){if(x.expected_revision!==revision||x.restore_epoch!==epoch)return {changed:true};staging={...x,parts:[],receipt:null};return {ready:true};}
  if(x.operation_id!==staging.operation_id)throw Error('Wrong transfer');
  if(x.action==='part'){staging.parts[x.part_no]=x.payload_part;if(!failedPart){failedPart=true;throw Error('Failed to fetch');}return {received:true};}
  if(x.action==='commit'){
   if(staging.receipt)return staging.receipt;
   if(staging.expected_revision!==revision||staging.restore_epoch!==epoch)return {changed:true};
   a.equal(staging.parts.filter(Boolean).length,staging.part_count);
   payload=JSON.parse(staging.parts.join(''));revision++;commits++;
   if(staging.action==='begin-restore'){epoch++;staging.receipt={restored:true,revision,restoreEpoch:epoch};}else staging.receipt={saved:true,revision};
   if(!failedCommit){failedCommit=true;throw Error('Failed to fetch');}return staging.receipt;
  }
  throw Error('Unexpected request');
 }
 return {rpc,calls,get:()=>({payload,revision,epoch,commits}),remoteEdit:()=>{revision++;}};
}
test('large Unicode payload is split losslessly; lost part and commit responses retry without double replacement',async()=>{
 const payload={tasks:[{id:'t',text:'A'.repeat(47980)+'😀£'.repeat(60000)}],rooms:[],settings:[],wins:[]},f=server({tasks:[]});
 for(const part of X.split(JSON.stringify(payload)))a.ok([...part].length<=48000);
 const result=await X.write(f.rpc,{house:'house',revision:1,epoch:0,payload,kind:'restore',operation:'op'});
 a.equal(result.restored,true);a.equal(f.get().commits,1);a.deepEqual(f.get().payload,payload);
 const actual=await X.read(f.rpc,'house');a.deepEqual(actual.payload,payload);a.ok(f.calls.includes('read-part'));
});
test('a stale or interrupted upload never changes the live board',async()=>{
 const f=server({tasks:[{id:'old'}]}),payload={tasks:[{id:'new',text:'a'.repeat(120000)}]};
 let n=0;await a.rejects(X.write(f.rpc,{house:'house',revision:1,epoch:0,payload,kind:'restore',operation:'op'},()=>{if(++n>3)throw Error('Device changed');}),/Device changed/);
 a.equal(f.get().commits,0);a.equal(f.get().payload.tasks[0].id,'old');
 const result=await X.write(f.rpc,{house:'house',revision:0,epoch:0,payload,kind:'restore',operation:'stale'});a.equal(result.restored,false);a.equal(f.get().commits,0);
});
test('authoritative phone setup keeps local task progress, pictures, history and paused timer; exact projection becomes baseline',()=>{
 const b=M.board(),t=M.task({id:'root',room:'kitchen',title:'Source',notes:'a'.repeat(200000),image:'data:image/png;base64,AA',elapsed:15000,children:[M.child({id:'child',title:'Child',elapsed:12345})]});M.add(b,t);M.add(b,M.task({id:'archived',title:'Archived',room:'kitchen',archived:true}));b.features.wins.push({id:'win',taskId:'root',rootId:'root',title:'Source',room:'kitchen',at:'2026-12-08T12:00:00Z',points:1,minutes:1,measured:true,person:'Me'});
 const p=R.prepareSource({tasks:[],settings:[],rooms:[],wins:[]},b,'owner','house'),remote={house:'house',account:'owner',revision:2,restoreEpoch:1,payload:p.payload};
 const next=R.installOwner(p.source,remote,'test-project');
 a.equal(next.tasks.find(t=>t.id==='root').image,t.image);a.equal(next.tasks.find(t=>t.id==='root').children[0].elapsed,12345);a.equal(next.features.wins[0].id,'win');a.deepEqual(S.outgoing(next,next.features.browserSync),p.payload);
 const refreshed=S.accept(next,p.payload,next.features.browserSync);a.ok(refreshed.tasks.some(t=>t.id==='archived'));a.equal(refreshed.tasks.find(t=>t.id==='root').image,t.image);
});
test('newer subtask edit wins independent of device while distinct task edit survives',()=>{
 const b=M.board();M.add(b,M.task({id:'root',title:'Root',room:'kitchen',children:[M.child({id:'child',title:'Child',notes:'old'})]}));
 const base=S.project(b,{},'owner'),mine=M.clone(b),theirs=M.clone(b);
 mine.tasks[0].children[0].notes='newer';mine.tasks[0].children[0].syncUpdatedAt='2026-12-09T12:10:00Z';
 theirs.tasks[0].children[0].notes='older';theirs.tasks[0].children[0].syncUpdatedAt='2026-12-09T12:00:00Z';theirs.tasks[0].title='Independent root edit';
 const m=S.project(mine,base,'owner'),r=S.project(theirs,base,'andy'),merged=S.merge(base,m,r);
 a.equal(merged.conflicts.length,0);a.equal(merged.payload.tasks.find(t=>t.id==='child').notes,'newer');a.equal(merged.payload.tasks.find(t=>t.id==='root').text,'Independent root edit');
 const swapped=S.merge(base,r,m);a.equal(swapped.payload.tasks.find(t=>t.id==='child').notes,'newer');
});
test('new setup UI has one owner import and shared open flow and still checks membership and exact readback',()=>{
 const s=fs.readFileSync(require.resolve('../js/sharing.js'),'utf8');
 a.match(s,/house-simple-upload/);a.match(s,/house-simple-open/);a.match(s,/TidyHouseholdTransfer\.verifyRestore\(\{remote,payload:plan\.payload,operation/);a.match(s,/readLatest:\(\)=>load\(house\),guard:.*equal:S\.equal/);
 a.match(s,/if\(!remoteReadPending&&!hasPendingChanges/);a.match(s,/state.simpleSyncVersion!==1/);a.match(s,/next.features.browserSync.simpleSyncVersion=1/);a.match(s,/Use your one shared household instead/);
});
