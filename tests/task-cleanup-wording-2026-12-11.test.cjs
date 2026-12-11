'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),C=require('../js/task-cleanup'),TD=require('../js/task-data'),S=require('../js/sharing-model');
function fixture(rows){const b=M.board();for(const [id,title,attrs={}] of rows){M.add(b,M.task({id,title,room:'bathroom',...attrs}));M.finish(b,id,true);}return b;}
const selection=g=>({key:g.key,signature:g.signature,approved:g.suggested});
test('automatic article and punctuation variants preserve every completion and timing record',()=>{
 const b=fixture([['a','Clean the bath'],['b','clean bath!'],['c','Clean bath',{room:'kitchen'}],['d','Clean bath',{taskType:'maintenance'}],['e','Clean inside bath'],['f','Clean bath 2']]);
 b.features.questTimings.push({id:'attempt-a',taskId:'a',durationMs:60000},{id:'attempt-b',taskId:'b',durationMs:120000});
 const wins=M.clone(b.features.wins),times=M.clone(b.features.questTimings),groups=C.groups(b);
 a.equal(groups.length,1);a.equal(groups[0].suggested,false);a.equal(groups[0].count,2);
 C.apply(b,[selection(groups[0])]);a.equal(TD.perQuest(b,groups[0].keep.id).count,2);a.deepEqual(b.features.wins,wins);a.deepEqual(b.features.questTimings,times);
 a.equal(b.tasks.filter(t=>!t.archived).length,5);
});
test('hoover and vacuum, wipe down and wipe, clean and wash require explicit approval',()=>{
 for(const [x,y] of [['Hoover the floor','Vacuum floor'],['Wipe down mirror','Wipe mirror'],['Clean sink','Wash sink'],['Organize shelf','Organise shelf']]){
  const b=fixture([['a',x],['b',y]]),before=JSON.stringify(b),g=C.groups(b)[0];
  a.equal(g.suggested,true);a.equal(g.count,2);a.throws(()=>C.apply(b,[{key:g.key,signature:g.signature}]),/approval/);a.equal(JSON.stringify(b),before);
  C.apply(b,[selection(g)]);a.equal(TD.perQuest(b,g.keep.id).count,2);
 }
});
test('one-edit spelling suggestions never automatically merge and do not cluster ambiguous chains',()=>{
 const b=fixture([['a','Clean mirrror'],['b','Clean mirror']]);const g=C.groups(b)[0];
 a.equal(g.suggested,true);C.apply(b,[selection(g)]);a.equal(TD.perQuest(b,g.keep.id).count,2);
 const chain=fixture([['a','Clean mirror'],['b','Clean miror'],['c','Clean mirorr']]);a.equal(C.groups(chain).length,0);
});
test('synonyms preserve qualifiers, rooms, task types and side categories',()=>{
 const b=fixture([['a','Hoover floor'],['b','Vacuum under floor'],['c','Vacuum floor',{room:'living'}],['d','Vacuum floor',{taskType:'maintenance'}],['e','Vacuum floor',{side:true}],['f','Vacuum floor 2'],['g','Hoover floor 3']]);
 a.equal(C.groups(b).length,0);
});
test('unsafe broad suggestion cannot block safe exact group; explicit approval does not override guards',()=>{
 const b=fixture([['a','Hoover floor'],['b','Hoover the floor'],['c','Vacuum floor',{templateId:'other'}]]);
 b.tasks.find(t=>t.id==='a').templateId='original';
 const groups=C.groups(b);a.equal(groups.length,1);a.equal(groups[0].suggested,false);a.equal(groups[0].reason,'');
 C.apply(b,[selection(groups[0])]);a.equal(b.tasks.filter(t=>!t.archived).length,2);
 const blocked=fixture([['a','Clean mirror'],['b','Wash mirror',{image:'private'}]]);
 // Image protection is for the retired row; both rows have images here.
 blocked.tasks.forEach(t=>t.image='private');a.equal(C.groups(blocked).length,0);
});
test('suggestions and exact groups are disjoint, changed preview rejected, shared roundtrip keeps combined counts',()=>{
 const b=fixture([['a','Hoover floor'],['b','Hoover the floor'],['c','Vacuum floor'],['d','Clean bath'],['e','Clean the bath']]),raw=S.project(b,{},'owner'),groups=C.groups(b);
 a.equal(groups.length,2);a.equal(new Set(groups.flatMap(g=>[g.keep,...g.others].map(t=>t.id))).size,5);
 const stale=M.clone(b);stale.tasks.find(t=>t.id==='c').notes='changed';a.throws(()=>C.apply(stale,groups.map(selection)),/changed/);
 C.apply(b,groups.map(selection));
 const next=S.importRaw(S.merge(raw,S.project(b,raw,'owner'),raw).payload);
 a.deepEqual(S.project(b,raw,'owner').wins,raw.wins);
 for(const g of groups)a.equal(TD.perQuest(next,g.keep.id).count,g.count);
});
