'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const M=require('../js/model.js'),Time=require('../js/quest-time-core.js'),Q=require('../js/quest-focus.js'),TD=require('../js/task-data.js'),S=require('../js/sharing-model.js');
const MIN=60000;
function fixture(){
 const b=M.board();b.features.displayName='Example';
 const add=(id,props={})=>{const t=M.task({id,title:'Clean bath',room:'bathroom',...props});b.tasks.push(t);return t;};
 const source=add('source'),a=add('a',{templateId:'saved'}),z=add('z',{templateId:'saved',room:'kitchen',estimate:25}),unrelated=add('unrelated',{room:'kitchen'}),other=add('other',{templateId:'other-saved',room:'kitchen'});
 b.features.templates.push(M.task({id:'saved',sourceTaskId:source.id,title:'Clean bath',room:'bathroom'}),M.task({id:'other-saved',title:'Clean bath',room:'kitchen'}));
 a.children.push(M.child({id:'child',title:'Clean bath'}));
 const owner=Time.ownerOf(b),record=(id,taskId,minutes,date,extra={})=>({id,taskId,owner,kind:'valid',durationMs:minutes*MIN,at:date+'T12:00:00Z',...extra});
 b.features.questTimings.push(record('one','source',8,'2026-12-01'),record('two','a',12,'2026-12-07'),record('unrelated','unrelated',99,'2026-12-08'),record('other','other',99,'2026-12-08'),record('child','child',99,'2026-12-08'),record('foreign','a',99,'2026-12-08',{owner:'local|member:Someone else'}),record('invalid','a',99,'2026-12-08',{excludedFromLearning:true}));
 return {b,source,a,z,unrelated,other,owner,record};
}
test('same explicit reusable root across rooms shares recent weighted personal samples, not same-named tasks, children or another member',()=>{
 const {b,source,a,z,unrelated,other}=fixture(),before=JSON.stringify(b),expected=Math.round((12+8*.78)/(1+.78)*10)/10;
 for(const t of [source,a,z]){
  assert.equal(Time.learningTemplateId(b,t),'saved');
  assert.equal(Time.learnedFor(b,t),expected);
  assert.equal(Time.suggested(b,t),expected);
  assert.equal(Q.estimateInfo(t,b).minutes,expected);
 }
 assert.equal(Time.learnedFor(b,unrelated),99);assert.equal(Time.learnedFor(b,other),99);
 assert.equal(Time.learnedFor(b,a.children[0]),99);assert.equal(z.estimate,25);
 assert.equal(JSON.stringify(b),before);
});
test('deleted historical root with exact definition evidence carries forward; conflicting evidence or child win does not',()=>{
 const {b,z,record}=fixture();
 b.features.questTimings.push(record('old','removed',10,'2026-12-06'),record('bad','bad',100,'2026-12-08'),record('ambiguous','ambiguous',100,'2026-12-08'),record('marker','marked',11,'2026-12-05',{learningTemplateId:'saved'}));
 for(const [id,taskId,rootId,templateId] of [['w1','removed','removed','saved'],['w2','bad','different-root','saved'],['w3','ambiguous','ambiguous','saved'],['w4','ambiguous','ambiguous','other-saved']])b.features.wins.push({id,taskId,rootId,templateId,at:'2026-12-05T12:00:00Z'});
 const samples=Time.learningSamples(b,z).filter(Time.valid).map(r=>r.id).sort();
 assert.deepEqual(samples,['marker','old','one','two']);
});
test('overlapping source claims and a changed or missing definition never borrow another task average',()=>{
 const {b,z,a}=fixture();b.features.templates.push(M.task({id:'overlap',sourceTaskId:z.id,room:z.room}));
 assert.equal(Time.learningTemplateId(b,z),'');assert.equal(Time.suggested(b,z),25);
 b.features.templates=b.features.templates.filter(t=>t.id!=='saved');
 assert.equal(Time.learnedFor(b,z),null);assert.equal(Time.learnedFor(b,a),12);
});
test('record marker survives backup normalization and household projection',()=>{
 const {b,z,record}=fixture();b.features.questTimings.push(record('marker','deleted-root',11,'2026-12-05',{learningTemplateId:'saved'}));
 const restored=M.normalize(JSON.parse(JSON.stringify(b)));assert.equal(restored.features.questTimings.find(r=>r.id==='marker').learningTemplateId,'saved');
 const shared=S.importRaw(S.project(b,{},'synthetic'));assert.equal(shared.features.questTimings.find(r=>r.id==='marker').learningTemplateId,'saved');
 assert.equal(Time.learnedFor(restored,restored.tasks.find(t=>t.id===z.id)),Time.learnedFor(b,z));
});
test('recent weighting is consistent with the existing occurrence history and excludes invalid records',()=>{
 const {b,a}=fixture();const samples=b.features.questTimings.filter(r=>r.taskId===a.id&&r.owner===Time.ownerOf(b));
 assert.equal(Time.weightedAverageMs(samples),12*MIN);
 assert.equal(TD.perQuest(b,a.id,Time.ownerOf(b)).averageMs,12*MIN);
 const s=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
 assert.match(s,/averageMs=TIME\.weightedAverageMs\(valid\)/);
 assert.match(s,/record\.learningTemplateId=learningTemplate/);
});
