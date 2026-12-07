'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const M=require('../js/model.js'),S=require('../js/sharing-model.js');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
function fixture(){
 let board=M.board(),modal=null,writes=0;
 for(const [id,attrs] of Object.entries({a:{doing:true},b:{doing:true,paused:true},c:{doing:true},d:{doing:false,paused:true,side:true,sideKind:'organisation'},e:{room:'living',paused:true},expired:{paused:true,pauseUntil:'2000-01-01'},f:{doing:false}}))M.add(board,M.task({id,title:id,room:'kitchen',...attrs}));
 board.doingOrder=['a','b','c'];const ctx={board,M,route:'doing',roomId:'kitchen',tab:'tasks',doingTab:'doing',sideTab:'all',pendingExternal:null,editor:{open:false},esc:String,task:id=>board.tasks.find(t=>t.id===id),detail:(t,h)=>'<details>'+t+h+'</details>',button:(l,a,id)=>'<button data-action="'+a+'" data-id="'+id+'">'+l+'</button>',check:(l,n,c,a)=>l,dialog:(t,h,save)=>modal={t,h,save},closeDialog:()=>modal=null,notice(){},change(fn){const n=M.clone(board);fn(n);board=n;ctx.board=n;writes++;return true;}};
 const a=source.indexOf('function pausedTaskRows('),b=source.indexOf('function taskToolbar()',a);vm.runInNewContext(source.slice(a,b),ctx);
 return {ctx,board:()=>board,modal:()=>modal,writes:()=>writes};
}
test('room, Side and Doing Now show only appropriate paused tasks and offer Resume',()=>{
 const f=fixture(),ids=(...args)=>Array.from(f.ctx.pausedTaskRows(...args),t=>t.id);
 assert.deepEqual(ids('room','kitchen','tasks'),['b']);
 assert.deepEqual(ids('room','kitchen','side'),['d']);
 assert.deepEqual(ids('room','living','tasks'),['e']);
 assert.deepEqual(ids('doing'),['b']);assert.deepEqual(ids('side'),['d']);
 assert.match(f.ctx.pausedTaskSection('doing'),/Paused tasks \(1\)/);
 assert.match(f.ctx.pausedTaskSection('doing'),/data-action="resume-paused-task" data-id="b"/);
 assert.doesNotMatch(f.ctx.pausedTaskSection('doing'),/data-action="complete"/);
 assert.equal(f.writes(),0);
});
test('Resume clears only pause fields, restores original Doing Now order and preserves history',()=>{
 const f=fixture(),before=M.clone(f.board()),old=before.tasks.find(t=>t.id==='b');
 assert.deepEqual(M.doing(f.board()).map(t=>t.id),['a','c']);
 assert.equal(f.ctx.resumePausedTask('b'),true);
 assert.deepEqual(f.board().tasks.find(t=>t.id==='b'),{...old,paused:false,pauseUntil:''});
 assert.deepEqual(f.board().doingOrder,before.doingOrder);assert.deepEqual(M.doing(f.board()).map(t=>t.id),['a','b','c']);assert.deepEqual(f.board().features,before.features);
 assert.equal(f.ctx.resumePausedTask('b'),false);assert.equal(f.writes(),1);
});
test('chooser retains paused selections and ordering; unchanged dialog makes no write',()=>{
 const f=fixture();f.ctx.chooseDoingTasks();f.modal().save({getAll:()=>['a','c']});assert.equal(f.writes(),0);
 f.ctx.chooseDoingTasks();f.modal().save({getAll:()=>['c','f']});
 assert.deepEqual(f.board().doingOrder,['b','c','f']);assert.equal(f.board().tasks.find(t=>t.id==='b').doing,true);
 assert.equal(f.board().tasks.find(t=>t.id==='b').paused,true);
});
test('chooser ignores tasks added or paused while open; pending external board prevents stale submission',()=>{
 const f=fixture();f.ctx.chooseDoingTasks();M.add(f.board(),M.task({id:'new',title:'new',doing:true}));f.board().tasks.find(t=>t.id==='a').paused=true;
 f.modal().save({getAll:()=>['c']});assert.equal(f.writes(),0);assert.equal(f.board().tasks.find(t=>t.id==='a').doing,true);assert.equal(f.board().tasks.find(t=>t.id==='new').doing,true);
 f.ctx.chooseDoingTasks();f.ctx.pendingExternal={};assert.throws(()=>f.modal().save({getAll:()=>[]}),/changed on another device/);
});
test('existing shared projection preserves paused membership and dates; resume projects unpaused',()=>{
 const f=fixture(),b=f.board();b.tasks.find(t=>t.id==='b').pauseUntil='2099-01-01';
 const raw=S.project(b,{},'synthetic');const row=raw.tasks.find(t=>t.id==='b');
 assert.ok(row.pausedAt);assert.equal(row.androidTask.pauseUntil,'2099-01-01');assert.equal(row.doingNow,true);
 const imported=S.importRaw(raw),t=imported.tasks.find(t=>t.id==='b');assert.equal(t.paused,true);assert.equal(t.pauseUntil,'2099-01-01');assert.equal(t.doing,true);
 f.ctx.resumePausedTask('b');const next=S.project(f.board(),raw,'synthetic').tasks.find(t=>t.id==='b');assert.equal(next.pausedAt,null);assert.equal(next.androidTask.pauseUntil,'');assert.equal(next.doingNow,true);
});
