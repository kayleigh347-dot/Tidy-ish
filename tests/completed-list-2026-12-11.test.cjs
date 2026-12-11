'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../js/app'),'utf8'),now=Date.parse('2026-12-11T12:00:00Z');
function fixture(){
 const b=M.board();for(const [id,done,completedAt] of [['active',false,''],['recent-old',true,'2026-12-10T10:00:00Z'],['recent-new',true,'2026-12-11T10:00:00Z'],['expired',true,'2026-12-08T10:00:00Z']])M.add(b,M.task({id,title:id,room:'kitchen',done,completedAt}));
 const ctx={board:b,M,Date:class extends Date{static now(){return now}},esc:String,button:(label,action,id)=>'<button data-action="'+action+'" data-id="'+id+'">'+label+'</button>',visibleTasks:()=>b.tasks,sideChoices:()=>[],sideTab:'all',tabs:()=>'',taskToolbar:()=>'',groupedTasks:rows=>rows.map(t=>'<card>'+t.id+'</card>').join(''),pausedTaskSection:()=>'<paused/>',field:()=>'',F:()=>b.features,taskList:rows=>rows.map(t=>'<card>'+t.id+'</card>').join('')};
 for(const [name,next] of [['completedDoingList','doingPage'],['sidePage','laundryRewashHost'],['homelessPage','locationsPage']]){
  const line=src.split('\n').find(l=>l.startsWith('function '+name+'('));
  const code=name==='completedDoingList'?src.slice(src.indexOf('function '+name+'('),src.indexOf('function '+next+'(')):line;
  vm.runInNewContext(code,ctx);
 }return {b,ctx};
}
test('completed rows sorted newest first, no active or expired rows, exact Undo only',()=>{
 const {b,ctx}=fixture(),before=JSON.stringify(b),html=ctx.completedDoingList(b.tasks);
 a.ok(html.indexOf('recent-new')<html.indexOf('recent-old'));a.doesNotMatch(html,/expired|>✓ active|task-menu|data-task-id=/);
 a.equal((html.match(/data-action="complete"/g)||[]).length,2);a.equal(JSON.stringify(b),before);
 a.equal(ctx.completedDoingList(b.tasks.filter(t=>!t.done)),'');
});
test('global Side Tasks and Homeless lists place completed rows after active work',()=>{
 const {b,ctx}=fixture(),before=JSON.stringify(b),side=ctx.sidePage();
 a.ok(side.indexOf('<card>active</card>')<side.indexOf('<paused/>'));a.ok(side.indexOf('<paused/>')<side.indexOf('doing-finished'));a.doesNotMatch(side,/<card>recent|expired/);a.equal(JSON.stringify(b),before);
 b.tasks.forEach(t=>t.room='');const homeless=ctx.homelessPage({id:'kitchen'});a.ok(homeless.indexOf('<card>active</card>')<homeless.indexOf('doing-finished'));a.doesNotMatch(homeless,/<card>recent|expired/);
});
test('legacy Cat Tray completion interleaved by real completion time',()=>{
 const {b,ctx}=fixture(),html=ctx.completedDoingList(b.tasks,{id:'legacy-cat',title:'Care completion',at:'2026-12-10T20:00:00Z'});a.ok(html.indexOf('recent-new')<html.indexOf('Care completion'));a.ok(html.indexOf('Care completion')<html.indexOf('recent-old'));
});
