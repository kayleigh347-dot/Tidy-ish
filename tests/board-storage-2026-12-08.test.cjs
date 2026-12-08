'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),crypto=require('node:crypto');
const M=require('../js/model'),S=require('../js/sharing-model'),R=require('../js/household-restore'),B=require('../js/board-storage'),C=require('../js/local-storage-codec'),Recovery=require('../js/transfer-recovery');
const key='board',copy=M.clone;
function fixture({limit=30000}={}){
 const records=new Map(),local=new Map();
 const storage={getItem:k=>local.get(k)??null,setItem(k,v){const next=new Map(local);next.set(k,String(v));if([...next].reduce((n,[a,b])=>n+a.length+b.length,0)>limit){const e=Error('quota');e.name='QuotaExceededError';throw e;}local.set(k,String(v));},removeItem:k=>local.delete(k)};
 const recovery={async save(db,k,v){if(records.has(k)&&records.get(k)!==v)throw Error('different snapshot');records.set(k,v);},async get(db,k){return records.get(k);},async removeSnapshot(db,k){records.delete(k);}};
 const store=()=>B.create({storage,db:{},codec:C,recovery,key,uuid:crypto.randomUUID});
 return {storage,recovery,records,local,store};
}
function board(){
 const b=M.board();
 for(let i=0;i<24;i++){const t=M.task({id:'task-'+i,title:'Task '+i,room:'bathroom',notes:crypto.randomBytes(900).toString('hex')});M.add(b,t);if(i%3===0)M.finish(b,t.id,true);}
 return b;
}
test('large connected board can replace a nearly full browser without copying whole board into localStorage; reload is lossless',async()=>{
 const f=fixture({limit:80000}),b=board(),source=C.encode(b);f.storage.setItem(key,source);
 const connected=R.install(b,{payload:S.project(b,{},'owner'),account:'owner',house:'house',restoreEpoch:1},'test');
 const full=C.encode(connected);a.ok(full.length>source.length);
 f.storage.setItem('unrelated','x'.repeat(80000-source.length-1000));
 a.throws(()=>f.storage.setItem(key,full),/quota/);
 const store=f.store(),staged=await store.prepare(connected);
 a.equal(f.storage.getItem(key),source);
 Recovery.checkCapacity(f.storage,key,staged.pointer,'probe');
 const marker=store.commit(staged,source);a.ok(marker.length<300);a.equal(f.storage.getItem('unrelated').length,80000-source.length-1000);
 const opened=await f.store().load(marker);a.deepEqual(opened,copy(connected));
 a.equal(S.equal(S.outgoing(opened,opened.features.browserSync),connected.features.browserSync.base),true);
});
test('ordinary edits are durably journaled before returning and recover after reopening; original event identities retained',async()=>{
 const f=fixture(),b=board(),store=f.store(),staged=await store.prepare(b),marker=store.commit(staged,'');
 const next=copy(b);next.tasks[0].title='Edited';M.add(next,M.task({id:'new',title:'Added',room:'bathroom'}));M.finish(next,'new',true);
 const saved=store.encode(next,marker);f.storage.setItem(key,saved);
 const reopened=await f.store().load(saved);a.deepEqual(reopened,next);
 a.ok(saved.length<5000);a.equal(reopened.features.wins.length,b.features.wins.length+1);
 const after=copy(next);after.tasks.splice(2,1);delete after.features.displayName;
 const later=store.encode(after,saved);f.storage.setItem(key,later);a.deepEqual(await f.store().load(later),after);
});
test('failed staging, failed pointer write and stale tab cannot overwrite saved original',async()=>{
 const f=fixture({limit:1000}),store=f.store(),b=board(),staged=await store.prepare(b);
 f.storage.setItem(key,'old');f.storage.setItem('other','x'.repeat(980));
 a.throws(()=>store.commit(staged,'old'),/quota/);a.equal(f.storage.getItem(key),'old');
 f.storage.removeItem('other');f.storage.setItem(key,'newer');a.throws(()=>store.commit(staged,'old'),/another tab/);a.equal(f.storage.getItem(key),'newer');
 f.recovery.save=async()=>{throw Error('IndexedDB blocked');};await a.rejects(store.prepare({...b,doingOrder:['changed']}),/blocked/);a.equal(f.storage.getItem(key),'newer');
});
test('compaction replaces journal with exact new snapshot; stale marker cannot overwrite the newer reference',async()=>{
 const f=fixture(),store=f.store(),b=board(),p=store.commit(await store.prepare(b),'');
 const next=copy(b);next.tasks[0].title='New title';const edit=store.encode(next,p);f.storage.setItem(key,edit);
 const replacement=await store.prepare(next),q=store.commit(replacement,edit);a.deepEqual(await f.store().load(q),next);
 a.throws(()=>store.commit(replacement,edit),/another tab/);
});
test('missing snapshot and malformed journal fail closed; no fallback empty board',async()=>{
 const f=fixture(),store=f.store(),b=board(),p=store.commit(await store.prepare(b),'');
 const broken=JSON.parse(p);broken.journal=JSON.stringify([['set',['__proto__','polluted'],true]]);
 await a.rejects(f.store().load(JSON.stringify(broken)),/journal path/);a.equal({}.polluted,undefined);
 f.records.clear();await a.rejects(f.store().load(p),/missing/);a.equal(f.storage.getItem(key),p);
 a.throws(()=>M.normalize(C.decode(p)),/Unrecognised/);
});
test('delta round trip covers inserts, deletes, array replacements and nulls',()=>{
 const a0={x:[{a:1},{a:2}],y:{b:true,c:null}},b={x:[{a:1},{a:3},{a:2}],y:{b:false,d:['a']}};a.deepEqual(B.apply(a0,B.diff(a0,b)),b);a.deepEqual(a0,{x:[{a:1},{a:2}],y:{b:true,c:null}});
});
test('insertion and editing a different task do not copy unchanged large task notes',async()=>{
 const f=fixture(),b=board(),store=f.store(),marker=store.commit(await store.prepare(b),'');
 const next=copy(b);next.tasks.find(t=>t.id==='task-0').title='Edited';M.add(next,M.task({id:'new-row',title:'New',room:'bathroom'}));next.tasks.reverse();
 const journal=store.encode(next,marker);a.ok(journal.length<5000,'journal stores IDs instead of unchanged notes');f.storage.setItem(key,journal);
 a.deepEqual(await f.store().load(journal),next);
});
