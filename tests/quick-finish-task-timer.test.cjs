'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const M=require('../js/model.js'),TIME=require('../js/quest-time-core.js');
const source=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8'),MIN=60000;
const line=prefix=>{const s=source.split('\n').find(x=>x.startsWith(prefix));assert.ok(s,prefix);return s;};
const block=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);};
function fixture({child=false,nested=false,running=false,elapsed=3*MIN}={}){
 let now=Date.parse('2026-12-02T12:00:00Z');
 const ClockDate=class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
 const board=M.board(),root=M.task({id:'root',title:'Test task',room:'kitchen',estimate:20,children:child?[M.child({id:'child',title:'Test subtask'}),...(nested?[M.child({id:'nested',title:'Nested leaf',parentId:'child'})]:[]),M.child({id:'sibling',title:'Untouched sibling'})]:nested?[M.child({id:'child',title:'Leaf'})]:[]});
 M.add(board,root);const cid=child?'child':'',initial=cid?root.children[0]:root;
 Object.assign(initial,{elapsed,startedAt:running?now-2*MIN:0,timerEstimateMs:20*MIN,alarmDismissed:true});
 board.features.wins.push({id:'earlier-win',taskId:initial.id,rootId:root.id,title:'Prior completion',points:1,at:'2026-11-01T12:00:00Z'});
 board.features.questTimings.push({id:'earlier-time',taskId:initial.id,owner:TIME.ownerOf(board),kind:'valid',durationMs:MIN,at:'2026-11-01T12:00:00Z',completionWinIds:['earlier-win']});
 const log={commits:0,closes:0,dialogs:[],confirms:[],errors:[]};let ctx;
 const quickButton={disabled:true},panel={dataset:{questTimerTask:root.id,questTimerChild:cid},querySelector:s=>s==='[data-action="task-clock-quick-finish"]'?quickButton:null};
 ctx={board,M,TIME,Date:ClockDate,task:id=>ctx.board.tasks.find(x=>x.id===id),questEstimateMs:()=>20*MIN,
 esc:String,button:(label,action,id,cls,extra='')=>'<button data-action="'+action+'" data-id="'+id+'" '+extra+'>'+label+'</button>',
 dialog:(title,html)=>log.dialogs.push({title,html}),confirmDialog:(title,text,save)=>log.confirms.push({title,text,save}),
 editor:{open:true,querySelector:()=>null},closeDialog:()=>log.closes++,stampTaskEdits(){},persist(next){ctx.board=next;log.commits++;},
 render(){},notice(){},showDialogSaveError:e=>log.errors.push(e),window:{},route:'room',Q:{get:()=>null},focusBreakTimer:null,openTasks:new Set(),
 expireCleaningClock:()=>false,nextCompletionExpiry:0,$:()=>null,F:()=>ctx.board.features,
 document:{querySelectorAll:s=>s==='[data-quest-timer-task]'?[panel]:[]},alarmSignals:new Set()};
 const handlers=[' complete:',' \'child-complete\':',' \'task-clock-quick-finish\':'];
 vm.runInNewContext([line('const field='),line('function change('),line('function hasTimedAttempt('),block('function timerDialog(','const alarmSignals='),block('function updateClocks(){','function playTimerAlert('),'this.actions={'+handlers.map(x=>line(x).trim().replace(/,$/,'')).join(',')+'};'].join('\n'),ctx);
 const target=()=>cid?ctx.task(root.id).children.find(c=>c.id===cid):ctx.task(root.id);
 const tap=()=>ctx.actions['task-clock-quick-finish']({dataset:{id:root.id,child:cid}});
 return {ctx,target,tap,log,quickButton,advance:ms=>{now+=ms;},now:()=>now,html:()=>{ctx.timerDialog(ctx.task(root.id),cid);return log.dialogs.at(-1).html;},snapshot:()=>JSON.stringify(ctx.board),undo:()=>ctx.actions[cid?'child-complete':'complete']({dataset:{id:root.id,child:cid}})};
}
for(const child of [false,true])for(const running of [false,true])test((child?'Subtask':'Leaf task')+' '+(running?'running':'paused')+': one press records exact active time and one win, duplicate press ignored; Undo keeps prior records',()=>{
 const f=fixture({child,running}),expected=(running?5:3)*MIN;const before=f.ctx.board.features.wins.length;
 assert.match(f.html(),/data-action="task-clock-quick-finish"[^>]*>Finish &amp; save time/);
 assert.match(f.html(),/Finished\?/);assert.match(f.html(),/Stop without saving/);assert.match(f.html(),running?/Pause/:/Continue/);
 const sibling=child?JSON.stringify(f.ctx.task('root').children[1]):null;
 f.tap();assert.equal(f.log.confirms.length,0);assert.equal(f.log.commits,1);assert.equal(f.log.closes,1);assert.equal(f.target().done,true);
 const r=f.ctx.board.features.questTimings.at(-1);assert.equal(r.kind,'valid');assert.equal(r.taskId,f.target().id);assert.equal(r.durationMs,expected);assert.equal(r.completionWinIds.length,1);assert.equal(f.ctx.board.features.wins.length,before+1);
 assert.equal(f.ctx.board.features.wins.at(-1).points,1);assert.equal(f.target().startedAt,0);assert.equal(f.target().elapsed,expected);
 if(child)assert.equal(JSON.stringify(f.ctx.task('root').children[1]),sibling);
 const saved=f.snapshot();f.tap();assert.equal(f.snapshot(),saved);assert.equal(f.log.commits,1);
 f.undo();assert.equal(f.target().done,false);assert.deepEqual(f.ctx.board.features.questTimings.map(x=>x.id),['earlier-time']);assert.deepEqual(f.ctx.board.features.wins.map(x=>x.id),['earlier-win']);
});
test('idle and completed timers do not display Quick-Finish; zero running time is disabled until actual elapsed time is positive',()=>{
 const f=fixture({elapsed:0});assert.doesNotMatch(f.html(),/task-clock-quick-finish/);const t=f.target();t.startedAt=f.now();
 assert.match(f.html(),/data-action="task-clock-quick-finish"[^>]*disabled/);assert.equal(f.quickButton.disabled,true);const before=f.snapshot();f.tap();assert.equal(f.snapshot(),before);
 f.advance(1000);f.ctx.updateClocks();assert.equal(f.quickButton.disabled,false);f.tap();assert.equal(f.ctx.board.features.questTimings.at(-1).durationMs,1000);assert.doesNotMatch(f.html(),/task-clock-quick-finish/);
});
test('invalid, negative, unsafe and future timer values cannot create a valid record',()=>{
 for(const [elapsed,startedAt] of [[-1,0],[Infinity,0],[NaN,0],[1.5,0],[Number.MAX_SAFE_INTEGER+1,0],[MIN,Infinity],[MIN,-1],[MIN,Date.parse('2026-12-03T00:00:00Z')]]){
  const f=fixture();Object.assign(f.target(),{elapsed,startedAt});const before=f.snapshot();f.tap();assert.equal(f.snapshot(),before);assert.equal(f.log.commits,0);
 }
});
for(const child of [false,true])test((child?'Nested parent':'Parent')+' retains Done em all confirmation; no writes on opening/cancel, saves tap-time after confirmation, Undo retains earlier history',()=>{
 const f=fixture({child,nested:true,running:true}),before=f.snapshot();f.tap();assert.equal(f.log.confirms.length,1);assert.equal(f.log.confirms[0].title,'Done em all');assert.equal(f.snapshot(),before);
 f.advance(10*MIN);assert.equal(f.log.confirms[0].save(),true);assert.equal(f.ctx.board.features.questTimings.at(-1).durationMs,5*MIN);assert.equal(f.ctx.board.features.questTimings.at(-1).completionWinIds.length,1);
 assert.equal(f.log.confirms[0].save(),false);assert.equal(f.log.commits,1);if(child)assert.equal(f.ctx.task('root').children.at(-1).done,false);f.undo();assert.deepEqual(f.ctx.board.features.questTimings.map(x=>x.id),['earlier-time']);assert.deepEqual(f.ctx.board.features.wins.map(x=>x.id),['earlier-win']);
});
test('stale parent confirmation after a timer change does not record or complete',()=>{
 const f=fixture({nested:true,running:true});f.tap();f.target().elapsed+=MIN;const before=f.snapshot();assert.equal(f.log.confirms[0].save(),false);assert.equal(f.snapshot(),before);assert.equal(f.log.commits,0);
});
