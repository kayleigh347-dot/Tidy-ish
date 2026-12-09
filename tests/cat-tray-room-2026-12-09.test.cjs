'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),CARE=require('../js/care-system'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../js/app'),'utf8');
function fixture(){
 const b=M.board(),ctx={board:b,CARE,search:'',esc:String,carePill:()=>'',button:(label,action)=>'<button data-action="'+action+'">'+label+'</button>'};
 ctx.entry=vm.runInNewContext('('+source.slice(source.indexOf('function catTrayRoomEntry('),source.indexOf('\nfunction roomScheduledTasks('))+')',ctx);
 return {b,ctx};
}
test('Upstairs Landing exposes Cat Tray only when needed, without creating any task on view',()=>{
 const {b,ctx}=fixture(),before=JSON.stringify(b);
 a.match(ctx.entry({id:'cats'}),/Add to room tasks/);a.match(ctx.entry({id:'cats'}),/Timer/);a.equal(ctx.entry({id:'hall'}),'');a.equal(JSON.stringify(b),before);
 ctx.search='unrelated';a.equal(ctx.entry({id:'cats'}),'');ctx.search='';
 const t=CARE.prepareCatTask(b,M,{select:true});a.equal(t.room,'cats');a.equal(ctx.entry({id:'cats'}),'');M.finish(b,t.id,true);a.match(ctx.entry({id:'cats'}),/Do again/);a.equal(b.tasks.length,1);
});
test('legacy selected care can open a real room task without losing history or merging a similarly named task',()=>{
 const {b,ctx}=fixture();CARE.complete(b,'cat',()=> 'old-win',new Date('2026-12-06T12:00:00Z'));M.add(b,M.task({id:'manual',room:'cats',title:'Cat Tray',done:true}));b.features.catTrayDoingNow='';
 a.match(ctx.entry({id:'cats'}),/Open selected task/);const t=CARE.prepareCatTask(b,M,{reopen:true});a.equal(t.doing,true);a.equal(t.room,'cats');a.equal(b.tasks.length,2);a.equal(b.features.wins[0].id,'old-win');a.equal(ctx.entry({id:'cats'}),'');
});
test('both Doing Now forms have labelled Cat Tray timer and use the normal timer action',()=>{
 a.match(source,/button\('Timer','cat-tray-timer','cat','doing-timer'/);
 a.match(source,/button\(t.id===CARE.CAT_TASK_ID\?'Timer':phoneClock,'timer'/);
 a.match(source,/'cat-tray-open-task':\(\)=>change\(b=>CARE.prepareCatTask\(b,M,\{reopen:true\}\)\)/);
});
