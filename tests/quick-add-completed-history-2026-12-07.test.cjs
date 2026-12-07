'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),L=require('../js/quest-library.js');
function setup(){
 const b=M.board(),room='bathroom';
 const save=(id,title,attrs={})=>{const t=M.task({id,title,room,...attrs});b.features.templates.push(t);return t;};
 const task=(id,title,attrs={})=>{const t=M.task({id,title,room,...attrs});M.add(b,t);return t;};
 return {b,room,save,task};
}
test('nine selected saved tasks with matching completed but unlinked records all become active, old records and points unchanged',()=>{
 const {b,room,save,task}=setup(),ids=[];
 for(let i=0;i<9;i++){const title='Cleaning task '+i,t=task('old-'+i,title);M.finish(b,t.id,true);ids.push(save('saved-'+i,title).id);}
 const wins=M.clone(b.features.wins),old=M.clone(b.tasks);
 const r=L.activateSavedBatch(b,ids,room,M);
 assert.equal(r.filter(x=>x.status==='added').length,9);
 assert.equal(b.tasks.filter(t=>!t.done).length,9);assert.deepEqual(b.features.wins,wins);
 for(const t of old)assert.deepEqual(b.tasks.find(x=>x.id===t.id),t);
 assert.equal(L.activateSavedBatch(b,ids,room,M).filter(x=>x.status==='existing').length,9);
 assert.equal(b.tasks.length,18);
});
test('linked completed task reopens its existing ID and keeps prior wins and timer records',()=>{
 const {b,room,save,task}=setup(),s=save('s','Clean bath'),t=task('t',s.title,{templateId:s.id});
 M.finish(b,t.id,true);b.features.questTimings.push({id:'timer',taskId:t.id,durationMs:120000});
 const before=M.clone(b.features),r=L.activateSavedBatch(b,[s.id],room,M);
 assert.equal(r[0].status,'reopened');assert.equal(r[0].taskId,t.id);assert.equal(b.tasks.length,1);assert.equal(t.done,false);assert.deepEqual(b.features,before);
});
test('mixed batch adds missing entries, skips active normalized title variants, and names paused and conflicting entries',()=>{
 const {b,room,save,task}=setup();
 const ids=[save('a','Clean toilet').id,save('b','Wipe mirror').id,save('c','Clean bath').id,save('d','Dust shelf').id,save('e','Wipe the mirror').id];
 task('active','Clean the toilet.');task('paused','Clean bath',{paused:true});task('conflict1','Dust shelf');task('conflict2','Dust the shelf');
 const r=L.activateSavedBatch(b,ids,room,M);
 assert.deepEqual(r.map(x=>x.status),['existing','added','review','review','existing']);
 assert.match(r[2].reason,/Paused/);assert.match(r[3].reason,/Multiple/);assert.equal(b.tasks.length,5);
});
test('stale selections rejected without mutation; other room and side not treated as duplicate',()=>{
 const {b,room,save,task}=setup();save('s','Clean toilet');task('other','Clean toilet',{room:'living'});task('side','Clean toilet',{side:true});
 const before=JSON.stringify(b);assert.throws(()=>L.activateSavedBatch(b,['s','missing'],room,M),/no longer available/);assert.equal(JSON.stringify(b),before);
 assert.equal(L.activateSavedBatch(b,['s'],room,M)[0].status,'added');
});
test('bulk handler persists once, names skips, makes no write when all already present',()=>{
 const {b,room,save,task}=setup();save('a','Clean toilet');save('b','Clean bath');task('old','Clean toilet',{done:true});task('active','Clean bath');
 const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),a=src.indexOf('function addSelectedRoomSavedTasks(){'),z=src.indexOf('function editSelectedRoomSavedMessImpact(){',a);
 let writes=0,body='',notices=[],board=b;const ctx={M,L,board,roomId:room,room:()=>({name:'Bathroom'}),selectedRoomSavedIds:()=>['a','b'],change(fn){const n=M.clone(ctx.board);fn(n);ctx.board=n;writes++;return true;},clearRoomSavedSelection(){},render(){},esc:String,dialog:(t,h)=>body=h,notice:x=>notices.push(x)};
 vm.runInNewContext(src.slice(a,z),ctx);ctx.addSelectedRoomSavedTasks();assert.equal(writes,1);assert.match(body,/1 added · 1 already in tasks · 0 need review/);assert.match(body,/Clean bath/);
 ctx.addSelectedRoomSavedTasks();assert.equal(writes,1);assert.match(body,/0 added · 2 already in tasks/);
});
