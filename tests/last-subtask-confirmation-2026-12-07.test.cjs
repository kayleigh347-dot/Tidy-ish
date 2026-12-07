'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),TIME=require('../js/quest-time-core.js');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
const line=p=>{const x=source.split('\n').find(l=>l.startsWith(p));assert.ok(x,p);return x;};
const block=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a);return source.slice(a,b);};
const now=Date.parse('2026-12-07T12:00:00Z');
function fixture({nested=false,timed=false,unfinishedSibling=false}={}){
 let board=M.board(),modal=null,writes=0,queues=0,closes=0,noticeText='';
 const first=M.child({id:'first',title:'First <task>'});
 const last=M.child({id:'last',title:'Final task',elapsed:timed?180000:0,startedAt:0,timerEstimateMs:timed?300000:0});
 const root=M.task({id:'root',title:'Whole task',room:'kitchen',children:[first,last,...(nested?[M.child({id:'nested',parentId:'last',title:'Nested leaf'})]:[]),...(unfinishedSibling?[M.child({id:'other',title:'Other unfinished'})]:[])]});
 M.add(board,root);M.completeChild(board,'root','first',true);
 const oldWin=first._winId,original=JSON.stringify(board);
 const model={...M,time:item=>M.time(item,now)};
 const ctx={M:model,TIME,board,F:()=>board.features,task:id=>board.tasks.find(t=>t.id===id),pendingExternal:null,
 Date:class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}},
 esc:x=>String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),
 button:(label,action,id,cls,attrs='')=>'<button '+attrs+'>'+label+'</button>',
 dialog:(title,html,save,opts)=>{modal={title,html,save,opts};},
 confirmDialog:(title,text,save,label)=>{modal={title,html:text,save,opts:{saveLabel:label}};},
 closeDialog(){modal=null;closes++;},editor:{querySelector:s=>s==='#quest-timer-note'?{value:'note'}:null},
 change(edit){const next=M.clone(board);edit(next);board=next;ctx.board=board;writes++;queues++;return true;},
 notice:m=>noticeText=m,window:{},openTasks:new Set(),
 Q:{get:()=>({phase:'active',startedIds:['root'],scope:'doing'})}};
 const focus=block(' completeChild:(id,childId)=>{','\n});');
 const actions=[line(" 'child-complete':"),line(" 'task-clock-commit':")].map(x=>x.trim().replace(/,$/,'')).join(',');
 vm.runInNewContext([line('function hasTimedAttempt('),block('function finishTimed(','const alarmSignals='),'this.actions={'+actions+'};','this.focus={'+focus+'};'].join('\n'),ctx);
 const tap=()=>ctx.actions['child-complete']({dataset:{id:'root',child:'last'}});
 return {ctx,tap,board:()=>board,modal:()=>modal,oldWin,original,writes:()=>writes,queues:()=>queues,closes:()=>closes,notice:()=>noticeText};
}
test('last ordinary subtask asks with the full escaped list; cancel leaves the board unchanged; confirm gives only the remaining leaf point',()=>{
 const f=fixture();f.tap();
 assert.equal(f.modal().title,'Complete Whole task?');
 assert.match(f.modal().html,/First &lt;task&gt; <small>Completed/);
 assert.match(f.modal().html,/Final task <small>Completing now/);
 assert.equal(f.writes(),0);assert.equal(JSON.stringify(f.board()),f.original);
 f.ctx.closeDialog();assert.equal(JSON.stringify(f.board()),f.original);
 f.tap();const confirm=f.modal().save;confirm();
 assert.equal(f.writes(),1);assert.equal(f.queues(),1);
 assert.equal(f.board().tasks[0].done,true);assert.equal(f.board().features.wins.length,2);
 assert.ok(f.board().features.wins.some(w=>w.id===f.oldWin));
 assert.throws(confirm,/task changed/i);assert.equal(f.writes(),1);
});
test('nested final group shows every task, completes once, and preserves leaf-only points',()=>{
 const f=fixture({nested:true});f.tap();assert.match(f.modal().html,/Nested leaf/);assert.match(f.modal().html,/<ul><li>Nested leaf/);
 f.modal().save();assert.equal(f.board().tasks[0].done,true);assert.deepEqual(f.board().features.wins.map(w=>w.taskId),['first','nested']);
});
test('nonfinal ordinary subtask retains existing direct completion and does not prompt for parent',()=>{
 const f=fixture({unfinishedSibling:true});f.tap();assert.equal(f.modal(),null);
 assert.equal(f.board().tasks[0].done,false);assert.equal(f.writes(),1);
});
test('quick finish and timed outcome wait for confirmation, keep exact timing links and no duplicate completion',()=>{
 for(const quick of [true,false]){
  const f=fixture({timed:true});
  if(quick)f.ctx.quickFinishTimed('root','last');
  else f.ctx.actions['task-clock-commit']({dataset:{id:'root',child:'last',mode:'valid'}});
  assert.equal(f.modal().title,'Complete Whole task?');assert.equal(f.writes(),0);assert.equal(JSON.stringify(f.board()),f.original);
  f.modal().save();const record=f.board().features.questTimings[0];
  assert.equal(record.durationMs,180000);assert.equal(record.completionWinIds.length,1);
  assert.equal(f.board().features.wins.find(w=>w.id===record.completionWinIds[0]).taskId,'last');
  assert.equal(f.writes(),1);assert.equal(f.board().tasks[0].done,true);
 }
});
test('Focus final subtask uses the same confirmation without changing ordinary Focus behaviour',()=>{
 const f=fixture();f.ctx.focus.completeChild('root','last');assert.equal(f.modal().title,'Complete Whole task?');assert.equal(f.writes(),0);
 f.modal().save();assert.equal(f.board().tasks[0].done,true);
 const other=fixture({unfinishedSibling:true});other.ctx.focus.completeChild('root','last');assert.equal(other.modal().title,'Complete subtask?');
});
test('changed task, changed household, and pending external board prevent stale confirmation',()=>{
 for(const changed of ['title','house','external']){
  const f=fixture();f.tap();const save=f.modal().save;
  if(changed==='title')f.board().tasks[0].children[1].title='Edited';
  if(changed==='house')f.board().features.browserSync={house:'other'};
  if(changed==='external')f.ctx.pendingExternal={};
  const before=JSON.stringify(f.board());
  assert.throws(save,/task changed/i);assert.equal(f.writes(),0);assert.equal(JSON.stringify(f.board()),before);
 }
});
