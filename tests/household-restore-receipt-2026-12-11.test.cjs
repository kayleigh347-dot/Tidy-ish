'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),X=require('../js/household-transfer'),S=require('../js/sharing-model');
const remote={house:'house',account:'owner',revision:4,restoreEpoch:2,payload:{tasks:[]}},payload={tasks:[{id:'retained'}]},operation='op',saved={...remote,payload,revision:5,restoreEpoch:3,restoreOperation:operation};
function fixture(overrides={}){
 let writes=0,reads=0,changed=false;
 const args={remote,payload,operation,equal:S.equal,guard:()=>{if(changed)throw Error('Account or board changed');},upload:async()=>{writes++;return overrides.upload?overrides.upload():{restored:true}},readLatest:async()=>{reads++;return overrides.read?overrides.read():saved}};
 return {run:()=>X.verifyRestore(args),counts:()=>[writes,reads],change:()=>{changed=true}};
}
test('lost commit response recovers exact receipt without another upload',async()=>{
 const f=fixture({upload:()=>{throw Error('Failed to fetch')}});
 a.deepEqual(await f.run(),saved);a.deepEqual(f.counts(),[1,1]);
});
test('normal upload still requires exact readback',async()=>{const f=fixture();a.deepEqual(await f.run(),saved);a.deepEqual(f.counts(),[1,1]);});
test('explicit revision conflict does not write again or accept a remote receipt',async()=>{
 const f=fixture({upload:()=>({restored:false})});await a.rejects(f.run(),/Cloud data changed/);a.deepEqual(f.counts(),[1,0]);
});
test('wrong operation, revision, epoch, payload, household or account never installed',async()=>{
 for(const delta of [{restoreOperation:'another'},{revision:6},{restoreEpoch:4},{payload:{tasks:[]}},{house:'another'},{account:'different'}]){
 const f=fixture({upload:()=>{throw Error('Failed to fetch')},read:()=>({...saved,...delta})});
 await a.rejects(f.run(),/could not be verified/);a.deepEqual(f.counts(),[1,1]);
 }
});
test('failed read or changed device does not cause a retry or replacement',async()=>{
 const f=fixture({read:()=>{throw Error('Failed to fetch')}});await a.rejects(f.run(),/device data and recovery copy remain safe/);a.deepEqual(f.counts(),[1,1]);
 const g=fixture({upload:()=>{g.change();throw Error('Failed to fetch')}});await a.rejects(g.run(),/Account or board changed/);a.deepEqual(g.counts(),[1,0]);
 const h=fixture({read:()=>{h.change();return saved}});await a.rejects(h.run(),/Account or board changed/);a.deepEqual(h.counts(),[1,1]);
});
test('bounded upload with both commit replies lost recovers once through a multi-part download',async()=>{
 const large={tasks:[{id:'big',text:'a'.repeat(110000)}]},parts=[],calls=[];
 let committed=false,commits=0;
 const rpc=async x=>{
  calls.push(x.action);
  if(x.action==='begin-restore')return {ready:true};
  if(x.action==='part'){parts[x.part_no]=x.payload_part;return {received:true};}
  if(x.action==='commit'){
   if(!committed){a.deepEqual(JSON.parse(parts.join('')),large);committed=true;commits++;}
   throw Error('Failed to fetch');
  }
  const txt=JSON.stringify(large),chunks=X.split(txt);
  if(x.action==='read-info')return {revision:5,restoreEpoch:3,restoreOperation:operation,parts:chunks.length,characters:[...txt].length};
  if(x.action==='read-part')return {part:chunks[x.part_no]};
  throw Error('Unexpected RPC');
 };
 const result=await X.verifyRestore({remote,payload:large,operation,equal:S.equal,guard:()=>{},
  upload:()=>X.write(rpc,{house:remote.house,revision:4,epoch:2,payload:large,kind:'restore',operation}),
  readLatest:async()=>({...await X.read(rpc,remote.house),house:remote.house,account:remote.account})});
 a.deepEqual(result.payload,large);a.equal(commits,1);a.equal(calls.filter(x=>x==='begin-restore').length,1);a.equal(calls.filter(x=>x==='commit').length,2);a.ok(calls.includes('read-part'));
});
