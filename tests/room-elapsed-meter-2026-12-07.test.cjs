const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),TD=require('../js/task-data.js');
const now=Date.parse('2026-12-07T12:00:00Z'),day=86400000;
const fixture=()=>M.board();
function add(b,id,extra={},win={}){
 const task=M.task({id,title:id,room:'living',...extra});M.add(b,task);
 b.features.wins.push({id:'win-'+id,taskId:id,rootId:id,title:id,room:task.room,points:1,at:'2026-12-06T12:00:00Z',...win});
 return task;
}
test('most recent eligible whole cleaning task in exact room, not partial/other/care/laundry/none/future',()=>{
 const b=fixture();
 add(b,'real');
 add(b,'other-room',{room:'kitchen'},{at:'2026-12-07T11:00:00Z'});
 add(b,'side',{side:true},{at:'2026-12-07T11:00:00Z'});
 add(b,'not-clean',{taskType:'organising'},{at:'2026-12-07T11:00:00Z'});
 add(b,'excluded',{messImpact:'none'},{at:'2026-12-07T11:00:00Z'});
 add(b,'laundry',{}, {_laundry:true,at:'2026-12-07T11:00:00Z'});
 add(b,'care',{}, {_kind:'care',at:'2026-12-07T11:00:00Z'});
 add(b,'future',{}, {at:'2026-12-08T12:00:00Z'});
 add(b,'partial',{}, {rootId:'different-root',at:'2026-12-07T11:00:00Z'});
 const before=JSON.stringify(b),r=TD.roomLastCleaning(b,'living',now);
 assert.equal(r.title,'real');assert.equal(r.elapsedMs,day);
 assert.equal(JSON.stringify(b),before);
 const withoutFuture=M.clone(b);withoutFuture.features.wins=withoutFuture.features.wins.filter(w=>w.taskId!=='future');
 assert.equal(TD.roomLastCleaning(withoutFuture,'living',now+2*day).elapsedMs,3*day);
 assert.equal(TD.roomLastCleaning(withoutFuture,'living',now+8*day).progress,100);
});
test('corrected date without a time remains date-only and conflicts are excluded',()=>{
 const b=fixture();
 add(b,'recent',{}, {_effectiveDate:'2026-12-04'});
 add(b,'older',{}, {at:'2026-12-05T11:00:00Z'});
 add(b,'conflict',{}, {at:'2026-12-07T11:00:00Z',_dateConflict:true});
 assert.equal(TD.roomLastCleaning(b,'living',now).title,'older');
 b.features.wins=b.features.wins.filter(w=>w.taskId!=='older');
 const r=TD.roomLastCleaning(b,'living',now);assert.equal(r.title,'recent');assert.equal(r.elapsedMs,null);assert.equal(r.days,3);
});
test('whole parent requires every current leaf linked to a real completion; undo or missing evidence does not invent a completion',()=>{
 const b=fixture(),t=M.task({id:'parent',title:'Whole room job',room:'living',done:false,children:[M.child({id:'a',done:true,_winId:'wa'}),M.child({id:'b',done:false,_winId:'wb'})]});M.add(b,t);
 const win=(id,at)=>({id:'w'+id,taskId:id,rootId:t.id,room:'living',title:id,at,points:1});
 b.features.wins.push(win('a','2026-12-06T12:00:00Z'),win('b','2026-12-07T10:00:00Z'));
 assert.equal(TD.roomLastCleaning(b,'living',now),null);
 t.done=true;t.children.forEach(c=>c.done=true);
 assert.equal(TD.roomLastCleaning(b,'living',now).title,'Whole room job');
 assert.equal(TD.roomLastCleaning(b,'living',now).elapsedMs,7200000);
 b.features.wins.pop();assert.equal(TD.roomLastCleaning(b,'living',now),null);
});
test('unlinked history remains unknown, explicitly linked template history can count',()=>{
 const b=fixture();
 b.features.wins.push({id:'w',taskId:'old-task',rootId:'old-task',title:'Old clean',room:'living',at:'2026-12-06T12:00:00Z',points:1,templateId:'saved'});
 assert.equal(TD.roomLastCleaning(b,'living',now),null);
 b.features.templates.push(M.task({id:'saved',title:'Old clean'}));
 assert.equal(TD.roomLastCleaning(b,'living',now).title,'Old clean');
});
test('default room choices, switch and disable persist independently of the board',()=>{
 const s=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),a=s.indexOf('const ROOM_METER_DEFAULTS'),z=s.indexOf('function roomPage()',a);
 const map=new Map(),ctx={KEY:'qa',localStorage:{getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)},render(){},notice(){},window:{TidyTaskData:TD}};
 vm.runInNewContext(s.slice(a,z),ctx);
 for(const id of ['living','master','bathroom'])assert.equal(ctx.roomMeterPreference({id}),'elapsed');
 assert.equal(ctx.roomMeterPreference({id:'kitchen'}),'off');
 ctx.changeRoomMeter({id:'kitchen'},'elapsed');ctx.changeRoomMeter({id:'living'},'clean');
 assert.equal(ctx.roomMeterPreference({id:'kitchen'}),'elapsed');assert.equal(ctx.roomMeterPreference({id:'living'}),'clean');assert.equal(ctx.roomMeterPreference({id:'bathroom'}),'elapsed');
 ctx.changeRoomMeter({id:'kitchen'},'off');assert.equal(ctx.roomMeterPreference({id:'kitchen'}),'off');
});
