'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),TD=require('../js/task-data'),O=require('../js/occasional'),A=require('../js/activity-calendar-data'),Time=require('../js/quest-time-core');
test('retained recurring root includes historical children of archived aliases, not their timer samples in its own estimate',()=>{
 const b=M.board(),at='2026-11-15T12:00:00Z',owner=Time.ownerOf(b);
 const keep=M.task({id:'new',title:'Deep clean toilet',room:'bathroom',occasionKind:'occasional',repeatMonths:3,nextDue:'2027-02-15',calendarExcluded:true,mergedTaskIds:['old','legacy'],children:[M.child({id:'newchild',title:'Bowl'})]});
 M.add(b,keep);M.add(b,M.task({id:'old',title:keep.title,room:keep.room,archived:true,mergedInto:'new',children:[M.child({id:'oldchild',title:'Bowl',done:true})]}));
 M.add(b,M.task({id:'legacy',title:keep.title,room:keep.room,archived:true,mergedInto:'new'}));
 b.features.wins=[{id:'w1',taskId:'oldchild',rootId:'old',title:'Bowl',room:'bathroom',at,points:1,person:'Me'},{id:'w2',taskId:'legacy',rootId:'legacy',title:keep.title,room:'bathroom',at,points:1,person:'Me'}];
 b.features.questTimings=[{id:'a',taskId:'legacy',owner,kind:'valid',durationMs:120000,at},{id:'b',taskId:'oldchild',owner,kind:'valid',durationMs:30000,at}];
 const raw=JSON.parse(JSON.stringify(S.project(b,{},'owner'))),received=S.importRaw(raw),row=received.tasks.find(t=>t.id==='new');
 a.equal(received.tasks.length,1);a.equal(row.children.length,1);a.equal(row.children[0].done,false);
 a.equal(TD.selectCompletionRows(received,{taskId:'new'}).length,2);
 const detail=TD.perQuest(received,'new',owner);a.equal(detail.count,2);a.equal(detail.points,2);a.deepEqual(detail.attempts.map(x=>x.id),['a']);
 a.equal(TD.perQuest(received,'newchild',owner).count,0);
 const group=A.completionGroups(received,received.features.wins);a.equal(group.length,1);a.equal(group[0].rows.length,2);a.equal(group[0].rows.find(x=>x.id==='w1').subtask,true);
 a.equal(O.reminders(received).length,0);
 const state={base:raw,native:S.snapshot(received),account:'owner',house:'house',hidden:[],retired:[]};a.deepEqual(S.outgoing(received,state),raw);
});
