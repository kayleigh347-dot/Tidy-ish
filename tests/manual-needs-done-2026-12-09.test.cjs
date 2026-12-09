'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),D=require('../js/drag-core'),O=require('../js/occasional'),SW=require('../js/seasonal-workflow'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../js/app'),'utf8');
function fixture(){
 const b=M.board();for(const [id,props] of Object.entries({high:{priority:1,attention:true},manual:{needsDone:true},plain:{},paused:{needsDone:true,paused:true},archived:{needsDone:true,archived:true}}))M.add(b,M.task({id,title:id,room:'kitchen',...props}));
 const ctx={board:b,M,OCC:O,SW,route:'doing',doingTab:'attention',roomId:'kitchen',tab:'tasks',search:'',isRoomScheduled:()=>false};
 ctx.visibleTasks=vm.runInNewContext('('+source.slice(source.indexOf('function visibleTasks('),source.indexOf('// Presentation only:',source.indexOf('function visibleTasks('))).trim()+')',ctx);
 ctx.pausedTaskRows=vm.runInNewContext('('+source.slice(source.indexOf('function pausedTaskRows('),source.indexOf('\nfunction pausedTaskSection(')).trim()+')',ctx);
 return {b,ctx};
}
test('only explicit membership appears, not high priority, archived or paused tasks',()=>{const {b,ctx}=fixture();a.deepEqual(Array.from(ctx.visibleTasks(),t=>t.id),['manual']);a.deepEqual(Array.from(ctx.pausedTaskRows('doing'),t=>t.id),['paused']);a.equal(b.tasks.find(t=>t.id==='high').priority,1);});
test('membership and removal sync independently of priority and preserve all IDs',()=>{
 const {b}=fixture();const raw=S.project(b,{},'owner'),other=S.importRaw(raw);
 a.equal(other.tasks.find(t=>t.id==='manual').needsDone,true);a.equal(other.tasks.find(t=>t.id==='high').needsDone,false);a.equal(other.tasks.find(t=>t.id==='high').priority,1);
 other.tasks.find(t=>t.id==='manual').needsDone=false;const again=S.importRaw(S.project(other,raw,'andy'));a.equal(again.tasks.find(t=>t.id==='manual').needsDone,false);
 const old=JSON.parse(JSON.stringify(raw));old.tasks.forEach(t=>{delete t.androidTask.needsDone;});a.ok(S.importRaw(old).tasks.every(t=>t.needsDone!==true));
});
test('completion and exact Undo preserve explicit selection; new occurrences and templates do not inherit it',()=>{
 const b=M.board(),t=M.task({id:'t',title:'Task',room:'kitchen',needsDone:true});M.add(b,t);M.finish(b,t.id,true);a.equal(t.needsDone,true);M.finish(b,t.id,false);a.equal(t.needsDone,true);a.equal(b.features.wins.length,0);
 a.equal(M.templateCopy(t,'kitchen').needsDone,false);M.finish(b,t.id,true);M.reactivate(b,t.id);a.equal(t.needsDone,false);
});
test('drag ordering uses manual membership rather than high priority',()=>{const b=M.board();for(const [id,p] of [['a',{needsDone:true}],['b',{needsDone:true}],['high',{attention:true,priority:1}]])M.add(b,M.task({id,title:id,room:'kitchen',...p}));a.equal(D.canMove(b,'a','b','attention'),true);a.equal(D.canMove(b,'a','high','attention'),false);D.reorder(b,'b','a',false,'attention');a.ok(b.tasks.findIndex(t=>t.id==='b')<b.tasks.findIndex(t=>t.id==='a'));});
test('creation routes select only Needs Done tab, existing selection changes membership and not identities',()=>{
 a.match(source,/needsDone:route==='doing'&&doingTab==='attention'/);a.match(source,/doing:route==='doing'&&doingTab==='doing'/);
 a.match(source,/needsDone:!template&&fd.has\('needsDone'\)/);a.match(source,/needsDone:fd.has\('importNeedsDone'\)/);a.match(source,/if\(needsDone\)for\(const item of added\)/);a.match(source,/current.needsDone=selected.has\(t.id\)/);a.match(source,/Choose tasks','choose-needs-done/);
});
