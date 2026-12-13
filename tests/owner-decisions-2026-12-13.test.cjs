'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),Q=require('../js/quest-focus'),S=require('../js/sharing-model'),CARE=require('../js/care-system');
const now='2026-12-13T12:00:00Z',entry={id:'category-one',title:'Put clear categories near their homes'};
test('category box creates one parent with stable children and preserves them through sync',()=>{
 const b=M.board(),add=(e,names)=>Q.addFollowup(b,'kitchen',{...e,followup:Q.followupTitle(e)},M.task,{makeChild:M.child,groupId:'session-first',names});
 a.equal(Q.recordClearWin(b,{room:'kitchen',entry,now,id:'win-one',person:'A'}),true);
 a.equal(add(entry,['Books','Cables']),true);a.equal(add(entry,['Books']),false);
 const second={id:'category-two',title:'Category box'};
 a.equal(Q.recordClearWin(b,{room:'kitchen',entry:second,now,id:'win-two',person:'A'}),true);
 a.equal(add(second,['Pens']),true);
 a.equal(b.tasks.length,1);a.deepEqual(b.tasks[0].children.map(c=>c.title),['Put away: Books','Put away: Cables','Put away: Pens']);
 const round=S.importRaw(S.project(b,{},'owner'));a.deepEqual(round.tasks[0].children.map(c=>c.id),b.tasks[0].children.map(c=>c.id));a.equal(round.features.wins.length,2);
});
test('choosing existing sorting task or sidequest never creates another task or awards its completion',()=>{
 for(const side of [false,true]){
 const b=M.board(),t=M.task({id:'sort-existing',title:'Sort stationery',room:'kitchen',side}),wrong=M.task({id:'wrong-room',title:'Sort stationery',room:'bathroom'});M.add(b,t);M.add(b,wrong);
 a.deepEqual(Q.followupCandidates(b,'kitchen',entry).map(t=>t.id),['sort-existing']);const before=JSON.stringify(b.tasks);
 a.throws(()=>Q.recordClearWin(b,{room:'kitchen',entry,now,id:'bad',person:'A',targetId:'wrong-room'}),/no longer available/);a.equal(b.features.wins.length,0);
 a.equal(Q.recordClearWin(b,{room:'kitchen',entry,now,id:'prep-win',person:'A',targetId:t.id}),true);
 a.equal(Q.addFollowup(b,'kitchen',{...entry,followup:Q.followupTitle(entry)},M.task,{makeChild:M.child}),false);
 a.equal(JSON.stringify(b.tasks),before);a.equal(b.features.wins.length,1);
 const round=S.importRaw(S.project(b,{},'owner'));a.equal(Q.collectedTasks(round,'kitchen').length,1);a.equal(Q.collectedTasks(round,'kitchen')[0].id,t.id);a.equal(round.tasks.length,2);a.equal(round.features.wins.length,1);
 }
});
test('care history includes custom and built-in records without changing source history or creating tasks',()=>{
 const b=M.board(),r=CARE.saveRule(b,'',{title:'Water basil',group:'plants',type:'interval',intervalDays:6,escalationDays:1,warning:''},()=> 'basil');
 CARE.complete(b,r.id,()=> 'basil-win',new Date(2026,11,1,12));CARE.complete(b,'cat',()=> 'cat-win',new Date(2026,11,2,12));
 const before=JSON.stringify(b);
 a.deepEqual(CARE.history(b,r.id).map(w=>w.id),['basil-win']);a.deepEqual(CARE.history(b).map(w=>w.id),['cat-win','basil-win']);a.equal(CARE.status(b,r.id,new Date(2026,11,7,12)).state,'blue');a.equal(JSON.stringify(b),before);
});
