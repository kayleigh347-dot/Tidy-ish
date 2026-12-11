'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),Q=require('../js/quest-focus'),CARE=require('../js/care-system'),TD=require('../js/task-data'),fs=require('node:fs');
const legacy=(id,title,extra={})=>({...M.task({id,title,room:'kitchen',...extra}),littleOften:true,taskType:'little-often'});
test('normalization converts old floor counters without changing identity, order, details or historical records',()=>{
 const b=M.board(),floor=legacy('floor','Hoover floor',{doing:true,notes:'keep',estimate:9,elapsed:30000,messImpact:'none'}),other=legacy('other','Water plant'),ordinary=M.task({id:'ordinary',title:'Mop floor',room:'kitchen'});b.tasks=[floor,other,ordinary];b.doingOrder=['floor'];
 b.features.wins=[{id:'previous',taskId:'floor',rootId:'floor',title:'Hoover floor',room:'kitchen',at:'2026-12-10T12:00:00Z',points:1,_kind:'little-often'}];b.features.questTimings=[{id:'attempt',taskId:'floor',durationMs:30000,kind:'valid'}];
 const before=JSON.stringify(b),next=M.normalize(b);
 a.deepEqual(next.tasks[0],{...floor,littleOften:false,taskType:'cleaning'});a.equal(next.tasks[1].littleOften,true);a.deepEqual(next.tasks[2],ordinary);a.deepEqual(next.doingOrder,b.doingOrder);a.deepEqual(next.features.wins,b.features.wins);a.deepEqual(next.features.questTimings,b.features.questTimings);a.equal(JSON.stringify(b),before);a.deepEqual(M.normalize(next),next);
 a.ok(Q.eligible(next,'kitchen','2026-12-11').mine.some(t=>t.id==='floor'));a.ok(Q.doingEligible(next,'2026-12-11').some(t=>t.id==='floor'));
 M.finish(next,'floor',true);a.equal(next.features.wins.length,2);M.finish(next,'floor',false);a.deepEqual(next.features.wins,b.features.wins);
 a.equal(CARE.littleUndo(next,'floor','previous'),true);
});
test('shared legacy metadata reads as regular tasks; no generated replacement task or new completion',()=>{
 const b=M.board();b.tasks=[legacy('floor','Sweep stairs'),legacy('other','Check fish')];b.features.wins=[{id:'prior',taskId:'floor',rootId:'floor',title:'Sweep stairs',room:'kitchen',at:'2026-12-10T12:00:00Z',points:1,_kind:'little-often'}];
 const raw=S.project(b,{},'owner'),before=JSON.stringify(raw),next=S.importRaw(raw);a.equal(next.tasks.find(t=>t.id==='floor').littleOften,false);a.equal(next.tasks.find(t=>t.id==='other').littleOften,true);a.equal(next.tasks.length,2);a.equal(next.features.wins[0].id,'prior');a.equal(next.features.wins[0]._kind,'little-often');a.equal(JSON.stringify(raw),before);
});
test('only room-based legacy counters are converted; unrelated little-often tasks and managed jobs remain unchanged',()=>{
 for(const t of [legacy('other','Feed cat'),legacy('side','Mop floor',{side:true}),legacy('archived','Mop floor',{archived:true}),legacy('unplaced','Mop floor',{room:''}),legacy('occasion','Mop floor',{occasionKind:'occasional'})])a.equal(M.task(t).littleOften,true);
 a.equal(M.task(legacy('floor','Vacuum floor')).taskType,'cleaning');
});
test('floor-specific renderers and action handlers removed while sorting remains',()=>{
 const app=fs.readFileSync(require.resolve('../js/app'),'utf8'),focus=fs.readFileSync(require.resolve('../js/quest-focus-ui'),'utf8');
 a.doesNotMatch(app,/floor-add|switch-home-utility|homeSortingOrFloors|completeFloor:|openFloorRoom:|floorRows/);
 a.match(app,/Collected items to sort/);a.match(app,/clear-finish-return/);a.doesNotMatch(focus,/quest-floor-|<h4>Floors<\/h4>/);a.match(focus,/Finish for now/);
});
