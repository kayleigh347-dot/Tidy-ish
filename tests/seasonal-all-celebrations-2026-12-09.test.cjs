'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),SW=require('../js/seasonal-workflow'),T=require('../js/seasonal-theme'),fs=require('node:fs'),vm=require('node:vm');
const date='2026-06-15',presets=['birthday','halloween','valentines','easter','mothers','fathers','anniversary','custom'];
function make(key,day=date,board=M.board(),overrides={}){
 return SW.create(board,{...SW.preset(key,day),preset:key,recurrence:'one-off',dateRule:'fixed',annualEnabled:false,tasksEnabled:false,decorationsEnabled:true,celebrated:false,items:[],...overrides});
}
test('all occasion presets have completion effects during their saved window without new background decorations or task activation',()=>{
 for(const key of presets){
  const b=make(key),before=JSON.stringify(b);a.equal(T.completionTheme(b,date)?.key,key);a.equal(T.resolve(b,date),null);a.equal(T.completionTheme(b,'2026-01-01'),null);a.equal(T.completionTheme(b,'2026-08-01'),null);a.equal(JSON.stringify(b),before);
 }
});
test('decoration, animation, per-occasion disable and ended history suppress effects',()=>{
 const b=make('birthday');a.equal(T.completionTheme(b,date,{decorations:false}),null);a.equal(T.completionTheme(b,date,{animation:false}),null);a.equal(T.completionTheme(make('birthday',date,M.board(),{decorationsEnabled:false}),date),null);
 const ended=SW.reconcile(b,'2026-08-01').board;a.equal(T.completionTheme(ended,date),null);
});
test('Christmas and New Year never overlap; other overlapping occasions use deterministic single effect',()=>{
 let b=make('christmas','2026-12-25'),ny=make('newyear','2027-01-01',b,{preparationStartDate:'2026-12-20'});
 b=make('birthday','2026-12-31',ny);a.equal(T.completionTheme(b,'2026-12-30').key,'christmas');a.equal(T.completionTheme(b,'2026-12-31').key,'newyear');
 a.equal(SW.activeGroups(b,'2026-12-30').filter(g=>/Christmas|New Year/.test(g.name)).length,1);
 a.equal(SW.activeGroups(b,'2026-12-31').filter(g=>/Christmas|New Year/.test(g.name)).length,1);
 let two=make('birthday',date);two=make('anniversary','2026-06-16',two);a.equal(T.completionTheme(two,date).key,'birthday');
});
test('actual completion handler celebrates ordinary local completion once, not redraw/undo, with reduced-motion and latest burst guard',()=>{
 const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),start=src.indexOf('function christmasCompletionAnimation(){'),end=src.indexOf('\nfunction cancelFocusBreakTimer()',start);
 const bodyClasses=new Set(),timers=[],b=make('halloween'),ctx={board:b,M:{...M,date:()=>date},F:()=>ctx.board.features,TIME:require('../js/quest-time-core'),Q:{get:()=>null},SW,seasonalDisplay:{decorations:true,animation:true},window:{TidySeasonalTheme:T,matchMedia:()=>({matches:false}),TidySharing:{transition(){},queue(){}}},document:{hidden:false,body:{classList:{add:k=>bodyClasses.add(k),remove:k=>bodyClasses.delete(k)},offsetWidth:1}},setTimeout:fn=>timers.push(fn),stampTaskEdits(){},persist(n){ctx.board=n;},focusBreakTimer:{cancelIfTaskUndone(){}},render(){},showDialogSaveError:e=>{throw Error(e)},notice(){},playChristmasJingle(){},route:'room'};
 vm.runInNewContext(src.slice(start,end),ctx);
 a.equal(ctx.change(b=>b.features.wins.push({id:'ordinary1',taskId:'ordinary-task',points:1})),true);a.ok(bodyClasses.has('halloween-completion-pop'));a.equal(timers.length,1);
 ctx.change(()=>{});ctx.change(b=>b.features.wins=[]);a.equal(timers.length,1);
 ctx.change(b=>b.features.wins.push({id:'ordinary2',taskId:'ordinary-task',points:1}));a.equal(timers.length,2);timers[0]();a.ok(bodyClasses.has('halloween-completion-pop'));timers[1]();a.equal(bodyClasses.size,0);
 ctx.board.features.reduceMotion=true;ctx.change(b=>b.features.wins.push({id:'ordinary3',taskId:'ordinary-task',points:1}));a.equal(bodyClasses.size,0);
 ctx.board.features.reduceMotion=false;ctx.window.matchMedia=()=>({matches:true});ctx.change(b=>b.features.wins.push({id:'ordinary4',taskId:'ordinary-task',points:1}));a.equal(bodyClasses.size,0);
 const css=fs.readFileSync(require.resolve('../css/seasonal-theme.css'),'utf8');for(const k of presets)a.ok(css.includes('body.'+k+'-completion-pop::before'));
});
