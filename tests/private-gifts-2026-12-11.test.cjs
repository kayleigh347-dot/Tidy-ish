'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),P=require('../js/private-gifts'),M=require('../js/model'),S=require('../js/sharing-model'),fs=require('node:fs');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [house,owner,recipient,other,gift]=[1,2,3,4,5].map(id);
const draft={recipient_label:'Recipient',occasion:'christmas',event_date:'2026-12-25',title:'Private bike',price:'19.99',status:'received',no_wrapping:false};
function fixture(){
 let account=owner,gen=1,lost=false,badCount=false,foreign=false,changeAfter=false;
 const calls=[],records=new Map();
 const db={from(table){
  a.equal(table,'tidyish_private_gifts');let operation='read',value,filters=[],count=false,cardinality='';
  const q={select(_fields,opt){count=opt?.count==='exact';return q},insert(v){operation='insert';value=v;return q},update(v){operation='update';value=v;return q},delete(){operation='delete';return q},eq(k,v){filters.push([k,v]);return q},order(){return q},single(){cardinality='single';return q},maybeSingle(){cardinality='maybe';return q},then(resolve,reject){
   return Promise.resolve().then(()=>{
    calls.push({operation,filters,value});let out=[];
    if(operation==='insert'){
     if(records.has(value.id))return {error:{message:'duplicate'}};
     const row={...value,created_by:account,revision:1};records.set(row.id,row);out=[row];
     if(lost){lost=false;throw Error('reply lost')}
    }else{
     out=[...records.values()].filter(r=>r.recipient_account_id!==account&&filters.every(([k,v])=>r[k]===v));
     if(operation==='update')out=out.map(r=>{const next={...r,...value,revision:r.revision+1};records.set(r.id,next);return next});
     if(operation==='delete')out.forEach(r=>records.delete(r.id));
    }
    if(foreign)out.push({id:id(90),household_id:house,recipient_account_id:account,revision:1});
    if(changeAfter){changeAfter=false;gen++}
    return {data:cardinality?out[0]||null:out,error:null,count:count?(badCount?out.length+1:out.length):null};
   }).then(resolve,reject)
  }};return q
 }};
 const context=async()=>({house,account,generation:gen,members:[owner,recipient,other].filter(x=>x!==account).map(id=>({id})),db});
 const guard=c=>{if(c.account!==account||c.generation!==gen)throw Error('Account changed')};
 const store=P.create({context,guard});
 return {store,calls,records,scope:()=>P.scope({house,account,generation:gen}),as:x=>{account=x;gen++},lose:()=>lost=true,badCount:()=>badCount=true,foreign:()=>foreign=true,changeAfter:()=>changeAfter=true};
}
test('validation requires correct date, money, recipient label, safe link and consistent wrap status',()=>{
 a.equal(P.clean(draft).price_pence,1999);
 a.equal(P.clean({...draft,occasion:'birthday',event_date:null}).event_date,null);
 for(const input of [{price:'1.001'},{price:'-1'},{price:'Infinity'},{event_date:'2026-02-30'},{event_date:''},{title:''},{recipient_label:''},{link:'javascript:alert(1)'},{no_wrapping:true,status:'wrapped'}])a.throws(()=>P.clean({...draft,...input}));
});
test('private creation is independent of ordinary board and retries lost replies without duplicate',async()=>{
 const f=fixture(),b=M.board(),before=JSON.stringify(S.project(b,{},owner)),scope=f.scope();f.lose();
 const r=await f.store.add(gift,recipient,draft,scope);a.equal(r.title,draft.title);a.equal(f.records.size,1);
 await f.store.add(gift,recipient,draft,scope);a.equal(f.records.size,1);
 await a.rejects(f.store.add(gift,recipient,{...draft,title:'Changed'},scope),/could not be verified/);
 a.equal(JSON.stringify(S.project(b,{},owner)),before);a.doesNotMatch(before,/Private bike|tidyish_private_gifts/);
 f.as(recipient);a.deepEqual((await f.store.list()).rows,[]);
});
test('cannot use stale account scope or choose self/unrelated recipient; rejects unexpected hidden row and incomplete results',async()=>{
 const f=fixture(),before=f.scope();await a.rejects(f.store.add(gift,owner,draft,before),/another current/);await a.rejects(f.store.add(gift,id(100),draft,before),/another current/);
 f.as(other);await a.rejects(f.store.add(gift,recipient,draft,before),/changed/);
 await f.store.add(gift,recipient,draft,f.scope());f.badCount();await a.rejects(f.store.list(),/completely loaded/);
 const g=fixture();g.foreign();await a.rejects(g.store.list(),/Unexpected private gift/);
 const h=fixture();h.changeAfter();await a.rejects(h.store.list(),/Account changed/);
});
test('exact revision changes and delete do not overwrite newer private edits',async()=>{
 const f=fixture(),scope=f.scope(),old=await f.store.add(gift,recipient,draft,scope);
 const changed=await f.store.edit(old,{...draft,status:'wrapped'},scope);
 a.equal(changed.revision,2);await a.rejects(f.store.edit(old,{...draft,title:'Stale'},scope),/changed/);
 await a.rejects(f.store.remove(old,scope),/changed/);a.equal(f.records.get(gift).status,'wrapped');
 await f.store.remove(changed,scope);a.equal(f.records.size,0);
});
test('private entry paths never call ordinary board write for selected hidden account, and private modal is scrubbed',()=>{
 const app=fs.readFileSync(require.resolve('../js/app'),'utf8'),sharing=fs.readFileSync(require.resolve('../js/sharing'),'utf8');
 for(const [start,end] of [['function christmasGiftEditor','function christmasReviewGifts'],['function openGiftEditor','function generalGiftRecord']]){
  const code=app.slice(app.indexOf(start),app.indexOf(end));a.match(code,/if\(hiddenFrom\)\{[\s\S]*?await privateApi.add\([\s\S]*?return;\s*\}/);
 }
 a.match(app,/if\(privateGiftForm\)\{editor.innerHTML='';window.TidySharing\?\.privateGifts\?\.clear\(\);\}/);
 a.match(sharing,/if\(previous===current\)return;\s*closePrivateGiftDialog\(\)/);
 a.match(sharing,/if\(document.hidden\)closePrivateGiftDialog\(\)/);
});
