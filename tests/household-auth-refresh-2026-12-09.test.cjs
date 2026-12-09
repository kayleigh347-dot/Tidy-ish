'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),M=require('../js/model'),S=require('../js/sharing-model'),X=require('../js/household-transfer');
const source=fs.readFileSync(require.resolve('../js/sharing'),'utf8');
function fixture(rpc,auth){
 const board=M.board(),timers=new Map();let seq=0;
 const ui={getBoard:()=>board,onSyncStatus(){},button:()=>'',field:()=>'',card:x=>x,detail:()=>'',esc:String,editing:()=>false};
 const db={rpc:async(name,args)=>({data:await rpc(args),error:null}),auth:{getUser:auth|| (async()=>({data:{user:{id:'owner'}},error:null}))}};
 const store={getItem:()=>null,setItem(){},removeItem(){}};
 const w={TidyUI:ui,TidyModel:M,TidySharedModel:S,TidyHouseholdTransfer:X,TidyHouseholdProject:{url:'https://test.invalid'},dispatchEvent(){},addEventListener(){}};
 const c={window:w,URL,URLSearchParams,sessionStorage:store,localStorage:store,location:{href:'https://test.invalid',search:'',protocol:'https:'},navigator:{onLine:true},document:{hidden:false,addEventListener(){},getElementById(){return null;}},Event:class{},setTimeout(fn){timers.set(++seq,fn);return seq;},clearTimeout(id){timers.delete(id);}};
 const hooked=source.replace('const api={','window.qa={event:authSessionChanged,read:boundedRead,write:boundedWrite,verify:verified,gen:()=>generation,user:()=>session?.user?.id,status:()=>status,setClient:(db)=>{client=db;session={user:{id:"owner"}};}};\nconst api={');
 vm.runInNewContext(hooked,c);w.qa.setClient(db);
 return {...w.qa,timers};
}
const remote={account:'owner',house:'house',revision:1,restoreEpoch:0};
const payload={tasks:[{id:'task',text:'x'.repeat(100000)}],rooms:[],wins:[],settings:[]};
test('same-account INITIAL_SESSION, SIGNED_IN and TOKEN_REFRESHED do not abort bounded upload or change status',async()=>{
 let f,commits=0,parts=[];
 f=fixture(async args=>{
  if(args.action==='begin-save'){f.event('SIGNED_IN',{user:{id:'owner'},access_token:'fresh'});return {ready:true};}
  if(args.action==='part'){parts[args.part_no]=args.payload_part;f.event('TOKEN_REFRESHED',{user:{id:'owner'},access_token:'new'});return {received:true};}
  if(args.action==='commit'){commits++;return {saved:true,revision:2};}
 });
 const g=f.gen(),status=f.status();f.event('INITIAL_SESSION',{user:{id:'owner'}});
 const result=await f.write(remote,payload,'save','op');
 a.equal(result.saved,true);a.equal(commits,1);a.deepEqual(JSON.parse(parts.join('')),payload);a.equal(f.gen(),g);a.equal(f.status(),status);a.equal(f.timers.size,0);
});
test('same-account events during multipart read preserve complete payload',async()=>{
 let f;const raw=JSON.stringify(payload),parts=X.split(raw);
 f=fixture(async args=>{f.event('SIGNED_IN',{user:{id:'owner'}});return args.action==='read-info'?{revision:1,restoreEpoch:0,parts:parts.length,characters:[...raw].length}:{part:parts[args.part_no]};});
 const result=await f.read('house',{id:'owner'});a.deepEqual(result.payload,payload);a.equal(f.gen(),0);
});
for(const mode of ['switch','signout','signout then return'])test('real '+mode+' stops upload before commit',async()=>{
 let f,commits=0,parts=0;
 f=fixture(async args=>{
  if(args.action==='begin-save')return {ready:true};
  if(args.action==='part'){parts++;if(mode==='switch')f.event('SIGNED_IN',{user:{id:'andy'}});else{f.event('SIGNED_OUT',null);if(mode==='signout then return')f.event('SIGNED_IN',{user:{id:'owner'}});}return {received:true};}
  if(args.action==='commit'){commits++;return {saved:true};}
 });
 await a.rejects(f.write(remote,payload,'save','op'),/Account changed during transfer/);a.equal(parts,1);a.equal(commits,0);a.ok(f.gen()>0);
});
test('an old verification response cannot overwrite a newer signed-in account',async()=>{
 let finish;const f=fixture(async()=>{},()=>new Promise(r=>{finish=r;}));const p=f.verify();
 await Promise.resolve();await Promise.resolve();a.ok(finish);
 f.event('SIGNED_IN',{user:{id:'andy'}});finish({data:{user:{id:'owner'}},error:null});
 await a.rejects(p,/Account changed while verifying/);a.equal(f.user(),'andy');
});
test('same-account refresh during verification remains valid; actual account transition remains guarded',async()=>{
 let finish;const f=fixture(async()=>{},()=>new Promise(r=>{finish=r;}));const p=f.verify();await Promise.resolve();await Promise.resolve();a.ok(finish);
 f.event('TOKEN_REFRESHED',{user:{id:'owner'}});finish({data:{user:{id:'owner'}},error:null});a.equal((await p).id,'owner');a.equal(f.gen(),0);
 a.match(source,/client\.auth\.onAuthStateChange\(authSessionChanged\)/);
});
