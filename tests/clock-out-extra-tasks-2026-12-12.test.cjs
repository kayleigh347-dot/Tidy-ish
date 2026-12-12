'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),TD=require('../js/task-data.js'),TIME=require('../js/quest-time-core.js'),S=require('../js/sharing-model.js');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
const start=Date.parse('2026-12-12T12:00:00Z'),end=start+3600000;
const fixture=()=>{const b=M.board();b.features.displayName='Sample';M.cleaningAction(b,'start',start);return b;};
test('default, active room and most-represented Doing Now Focus ordering use available rooms',()=>{
 const b=fixture(),order=f=>TD.clockOutRoomOrder(b,f).map(r=>r.id);
 assert.deepEqual(order().slice(0,3),['master','bathroom','living']);
 assert.deepEqual(order({phase:'active',scope:'room',room:'kitchen'}).slice(0,4),['kitchen','master','bathroom','living']);
 for(const [id,room] of [['a','kitchen'],['b','kitchen'],['c','master']])M.add(b,M.task({id,title:id,room}));
 assert.equal(order({phase:'active',scope:'doing',startedIds:['a','a','b','c']})[0],'kitchen');
 b.rooms.find(r=>r.id==='kitchen').archived=true;
 assert.equal(order({phase:'active',scope:'doing',startedIds:['a','b','c']})[0],'master');
 assert.ok(!order().includes('kitchen'));
});
test('multi-room clock-out creates one-off checkoffs with original points, exact time and no timer attempts',()=>{
 const b=fixture(),id=M.cleaningActive(b).id;
 const old=M.task({title:'Original task',room:'kitchen'});M.add(b,old);M.finish(b,old.id,true);
 const original=M.clone(b.features.wins),attempts=M.clone(b.features.questTimings);
 const ids=TD.finishClockOut(b,{sessionId:id,at:end,entries:[{roomId:'bathroom',titles:'Wipe taps\n\n Wash mirror '},{roomId:'living',titles:'Clear table'}]},M);
 assert.equal(ids.length,3);assert.equal(new Set(ids).size,3);assert.equal(M.cleaningActive(b),null);
 assert.equal(b.features.cleaningSessions[0].finishedAt,end);assert.equal(M.cleaningDailyMs(b,'2026-12-12'),3600000);
 assert.deepEqual(b.features.wins.filter(w=>!ids.includes(w.id)),original);assert.deepEqual(b.features.questTimings,attempts);
 const rows=b.features.wins.filter(w=>ids.includes(w.id));
 assert.deepEqual(rows.map(w=>[w.room,w.title]),[['bathroom','Wipe taps'],['bathroom','Wash mirror'],['living','Clear table']]);
 assert.ok(rows.every(w=>w.points===1&&w.measured===false&&w.minutes===0&&w.at===new Date(end).toISOString()));
 assert.ok(rows.every(w=>{const t=b.tasks.find(t=>t.id===w.taskId);return t.done&&t.oneOff&&t.completedAt===w.at;}));
 const before=JSON.stringify(b);
 assert.throws(()=>TD.finishClockOut(b,{sessionId:id,at:end,entries:[]},M),/changed or expired/);assert.equal(JSON.stringify(b),before);
});
test('invalid room, blank selected room, duplicate name, excessive length and stale clock never partially save',()=>{
 for(const entries of [[{roomId:'bathroom',titles:'Valid'},{roomId:'missing',titles:'Bad'}],[{roomId:'bathroom',titles:' '}],[{roomId:'bathroom',titles:'Same\n same '}],[{roomId:'bathroom',titles:'x'.repeat(141)}],[{roomId:'bathroom',titles:'A'},{roomId:'bathroom',titles:'B'}]]){
  const b=fixture(),before=JSON.stringify(b);assert.throws(()=>TD.finishClockOut(b,{sessionId:M.cleaningActive(b).id,at:end,entries},M));assert.equal(JSON.stringify(b),before);
 }
 const b=fixture(),before=JSON.stringify(b);assert.throws(()=>TD.finishClockOut(b,{sessionId:'stale',at:end},M));assert.equal(JSON.stringify(b),before);
 assert.throws(()=>TD.finishClockOut(b,{sessionId:M.cleaningActive(b).id,at:M.cleaningDeadline(M.cleaningActive(b))},M));assert.equal(JSON.stringify(b),before);
});
test('plain and paused clock-out preserve actual clock intervals and never invent task timing',()=>{
 for(const pause of [false,true]){
  const b=fixture(),id=M.cleaningActive(b).id;
  if(pause)M.cleaningAction(b,'pause',start+1200000);
  TD.finishClockOut(b,{sessionId:id,at:end,entries:[]},M);
  assert.equal(M.cleaningDailyMs(b,'2026-12-12'),pause?1200000:3600000);assert.equal(b.features.wins.length,0);
 }
});
test('same-time extra checkoffs share the eligible clock gap, are not measured learning samples, and sync as ordinary events',()=>{
 const b=fixture(),id=M.cleaningActive(b).id;
 const ids=TD.finishClockOut(b,{sessionId:id,at:end,entries:[{roomId:'bathroom',titles:'A\nB'}]},M);
 const data=TD.dailyTime(b,{day:'2026-12-12',owner:TIME.ownerOf(b),now:end});
 assert.equal(data.totalMs,3600000);
 assert.deepEqual(data.rows.filter(r=>ids.includes(r.winId)).map(r=>r.durationMs),[1800000,1800000]);
 assert.ok(data.rows.every(r=>r.kind==='Estimated from cleaning clock'&&r.sessionId===id));
 assert.equal(b.features.questTimings.length,0);
 const raw=S.project(b,{},'synthetic'),back=S.importRaw(raw);assert.equal(back.features.wins.filter(w=>ids.includes(w.id)).length,2);
 assert.ok(back.features.wins.filter(w=>ids.includes(w.id)).every(w=>w.points===1&&!w.measured));
});
test('last used active Focus is scoped to clock and member, and survives leaving Focus',()=>{
 const b=fixture(),store=new Map(),session={phase:'active',scope:'room',room:'kitchen',startedIds:[]};
 const c={M,TIME,board:b,F:()=>b.features,KEY:'qa',route:'focus',Q:{get:()=>session},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}};
 const a=source.indexOf('let clockOutFocusMemory='),z=source.indexOf('function startCleaningClockOut()',a);
 vm.runInNewContext(source.slice(a,z),c);
 c.rememberClockOutFocus();c.route='home';assert.equal(c.clockOutFocus().room,'kitchen');
 b.features.displayName='Other';assert.equal(c.clockOutFocus(),null);
 b.features.displayName='Sample';assert.equal(c.clockOutFocus().room,'kitchen');
 M.cleaningAction(b,'finish',end);M.cleaningAction(b,'start',end+1000);assert.equal(c.clockOutFocus(),null);
});
test('actual clock-out form reveals selected room fields, validates and saves exactly once',()=>{
 let board=fixture(),modal=null,saveCount=0,closed=0;
 const boxes=[],labels=[],notices=[],now=end;
 const context={M,TIME,board,F:()=>board.features,KEY:'qa',route:'home',Q:{get:()=>null},Date:class extends Date{static now(){return now;}},localStorage:{getItem:()=>null,setItem(){}},window:{TidyTaskData:TD},esc:String,pendingExternal:null,cleaningFailedExpiry:'',notice:m=>notices.push(m),reconcileCleaningDisplays(){},closeDialog(){closed++;modal=null;},
  editor:{querySelectorAll:()=>boxes,querySelector:s=>labels[Number(s.match(/"(\d+)"/)[1])]},
  dialog:(title,body,save,options)=>{modal={title,body,save,options};boxes.length=labels.length=0;for(const r of TD.clockOutRoomOrder(board)){const area={disabled:true};labels.push({hidden:true,querySelector:()=>area});boxes.push({value:r.id,dataset:{clockOutRoom:String(boxes.length)},checked:false,addEventListener(_event,cb){this.toggle=()=>{this.checked=!this.checked;cb();};}});}},
  change:fn=>{const next=M.clone(board);fn(next);board=next;context.board=board;saveCount++;return true;}
 };
 const a=source.indexOf('let clockOutFocusMemory='),z=source.indexOf('function actCleaningClock(',a);vm.runInNewContext(source.slice(a,z),context);
 context.startCleaningClockOut();assert.equal(modal.title,'Clock out');assert.match(modal.body,/Add extra tasks completed not on the list/);
 const i=boxes.findIndex(b=>b.value==='bathroom');boxes[i].toggle();assert.equal(labels[i].hidden,false);assert.equal(labels[i].querySelector().disabled,false);boxes[i].toggle();assert.equal(labels[i].hidden,true);
 const before=JSON.stringify(board);context.closeDialog();assert.equal(JSON.stringify(board),before);
 context.startCleaningClockOut();const submit=modal.save,fd={getAll:()=>['bathroom'],get:()=> 'Wipe taps\nClean mirror'};
 context.pendingExternal={};assert.throws(()=>submit(fd),/changed/);assert.equal(saveCount,0);context.pendingExternal=null;
 submit(fd);assert.equal(saveCount,1);assert.equal(closed,2);assert.equal(M.cleaningActive(board),null);assert.equal(board.features.wins.length,2);
 assert.throws(()=>submit(fd),/changed/);assert.equal(saveCount,1);
});
