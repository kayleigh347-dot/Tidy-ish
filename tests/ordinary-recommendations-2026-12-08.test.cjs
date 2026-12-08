'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../js/model.js'),L=require('../js/quest-library.js'),T=require('../js/quest-time-core.js');
require('../js/quest-memory.js');const R=require('../js/quest-recommendations.js');
const now=new Date('2026-12-08T12:00:00Z');
function fixture(){
 const b=M.board(),add=(id,props={})=>{const t=M.task({id,title:id,room:'bathroom',checkDays:7,...props});b.features.templates.push(t);return t;};
 const overdue=add('overdue'),recent=add('recent'),unknown=add('unknown',{checkDays:0}),later=add('later',{checkDays:30}),other=add('other',{room:'kitchen'}),partial=add('partial');
 const win=(id,day,extra={})=>b.features.wins.push({id:'w-'+id,taskId:'old-'+id,rootId:'old-'+id,templateId:id,room:'bathroom',points:1,at:day+'T12:00:00Z',...extra});
 win('overdue','2026-11-20');win('recent','2026-12-08');win('later','2026-12-07');win('partial','2026-12-08',{taskId:'child'});
 return {b,overdue,recent,unknown,later,other,partial};
}
test('saved ordering uses explicit room identity and configured frequency; completed today goes last',()=>{
 const {b,overdue,recent,unknown,later,partial}=fixture(),before=JSON.stringify(b);
 const rows=L.sortSavedAttention(b,b.features.templates.filter(t=>t.room==='bathroom'),now);
 assert.equal(rows[0].id,'overdue');assert.equal(rows.at(-1).id,'recent');
 assert.equal(L.savedAttention(b,overdue,now).due,true);assert.equal(L.savedAttention(b,recent,now).eligible,false);
 assert.equal(L.savedAttention(b,later,now).eligible,false);assert.equal(L.savedAttention(b,unknown,now).due,false);
 assert.equal(L.savedAttention(b,partial,now).age,null);assert.equal(JSON.stringify(b),before);
});
test('no interval is not overdue, becomes eligible next UK cleaning day, repeat months use calendar length',()=>{
 assert.equal(L.attentionStatus({},'2026-12-07T23:00:00Z',new Date('2026-12-08T02:59:00Z')).eligible,false);
 assert.equal(L.attentionStatus({},'2026-12-07T23:00:00Z',new Date('2026-12-08T03:00:00Z')).eligible,true);
 assert.equal(L.attentionStatus({repeatMonths:1},'2026-01-31T12:00:00Z',new Date('2026-02-28T12:00:00Z')).interval,28);
 assert.equal(L.attentionStatus({repeatDays:7},'2026-11-20T12:00:00Z',now).due,true);
});
test('read-only suggestions include unused saved definitions, not recent, not future review, not other rooms, no duplicate active occurrence',()=>{
 const {b}=fixture();const active=M.task({id:'active',title:'overdue',templateId:'overdue',room:'bathroom',checkDays:7});M.add(b,active);
 const before=JSON.stringify(b),rows=R.rank(b,{room:'bathroom',now,includeSaved:true});
 assert.ok(rows.some(r=>r.id==='active'&&!r.saved));
 assert.match(rows.find(r=>r.id==='active').reason,/Ready to do · 18 days/);
 assert.ok(rows.some(r=>r.id==='unknown'&&r.saved));
 for(const id of ['overdue','recent','later','other'])assert.ok(!rows.some(r=>r.id===id),id);
 assert.equal(JSON.stringify(b),before);
});
test('completed as-needed ordinary work is eligible next cleaning day, one-offs and partial history are excluded',()=>{
 const b=M.board(),t=M.task({id:'done',done:true,room:'bathroom',completedAt:'2026-12-07T12:00:00Z'});M.add(b,t);
 b.features.wins.push({id:'w',taskId:t.id,rootId:t.id,points:1,at:t.completedAt});
 assert.equal(R.eligible(t,'bathroom','2026-12-08',b,now),true);
 t.oneOff=true;assert.equal(R.eligible(t,'bathroom','2026-12-08',b,now),false);
 t.oneOff=false;t.completedAt='';b.features.wins[0].taskId='leaf';assert.equal(R.eligible(t,'bathroom','2026-12-08',b,now),false);
});
