'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),L=require('../js/quest-library');
require('../js/quest-time-core');require('../js/quest-memory');const R=require('../js/quest-recommendations');
const now=new Date('2026-12-08T12:00:00Z');
function fixture(){
 const b=M.board();
 for(const [id,room] of [['a','bathroom'],['b','kitchen']]){
  const r=b.rooms.find(r=>r.id===room);r.calibration={percent:room==='bathroom'?75:5,weights:{}};
  const t=M.task({id,title:id,room,done:true,messImpact:'big',checkDays:0,priority:3,completedAt:'2026-12-07T12:00:00Z'});
  M.add(b,t);b.features.wins.push({id:'win-'+id,taskId:id,rootId:id,room,points:1,at:t.completedAt});
  b.features.templates.push(M.task({id:'saved-'+id,title:'Saved '+id,room,messImpact:'big',priority:3,checkDays:0}));
 }
 return b;
}
test('room context boosts equally aged tasks in messier rooms, with clear reasons and no scheduling or writes',()=>{
 const b=fixture(),before=JSON.stringify(b),rows=R.rank(b,{now});
 a.deepEqual(rows.map(r=>r.id),['a','b']);a.ok(rows[0].score>rows[1].score);a.match(rows[0].reason,/room mess 75%/);a.doesNotMatch(rows[0].reason,/overdue/i);
 const saved=b.features.templates;const x=L.savedAttention(b,saved[0],now),y=L.savedAttention(b,saved[1],now);
 a.ok(x.score>y.score);a.match(x.label,/room mess 75%/);a.equal(x.due,false);a.equal(JSON.stringify(b),before);
});
test('zero impact or disabled mess weighting has no context boost; room selection and cadence unchanged',()=>{
 const b=fixture(),t=b.tasks.find(t=>t.id==='a');t.rankMessWeight=0;
 a.equal(L.roomAttention(b,t,now).boost,0);a.equal(L.roomAttention(b,t,now).label,'');
 t.rankMessWeight=1;t.messImpact='none';a.equal(L.roomAttention(b,t,now).boost,0);
 a.deepEqual(R.rank(b,{room:'kitchen',now}).map(r=>r.id),['b']);
 t.checkDays=7;a.equal(R.rank(b,{room:'bathroom',now}).length,0);
});
test('current cleaning day still excludes recent interval-free completion and no unknown date is invented',()=>{
 const b=fixture(),t=b.tasks.find(t=>t.id==='a');t.completedAt='2026-12-08T04:00:00Z';b.features.wins.find(w=>w.taskId==='a').at=t.completedAt;
 a.deepEqual(R.rank(b,{now}).map(r=>r.id),['b']);const status=L.savedAttention(b,b.features.templates[0],now);a.equal(status.age,null);a.equal(status.due,false);
});
