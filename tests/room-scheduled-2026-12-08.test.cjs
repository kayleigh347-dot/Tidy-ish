'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js');
const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
const a=src.indexOf('function roomScheduledDate('),z=src.indexOf('function taskList(',a);
const today='2026-12-08',now=Date.parse(today+'T12:00:00Z');
function fixture(){
 const b=M.board(),add=(id,attrs={})=>{const t=M.task({id,title:id,room:'bathroom',...attrs});b.tasks.push(t);return t;};
 add('ordinary');add('upcoming',{dueDate:'2026-12-20'});add('due',{nextDue:today,repeatDays:7});add('overdue',{dueDate:'2026-12-05'});
 add('inactive',{nextDue:'2027-01-01',repeatMonths:2,scheduleMakerManaged:true,scheduleActive:false});
 add('occasional',{occasionKind:'occasional',nextDue:'2026-12-24',repeatMonths:12});
 add('recent-completed',{done:true,completedAt:'2026-12-07T13:00:00Z',nextDue:'2026-12-14',repeatDays:7});
 add('old-completed',{done:true,completedAt:'2026-11-01T13:00:00Z',nextDue:'2026-12-15',repeatDays:7});
 add('old-once',{done:true,completedAt:'2026-11-01T13:00:00Z',dueDate:'2026-11-01'});
 add('undated',{calendarEnabled:true});add('paused',{paused:true,dueDate:'2026-12-09'});
 add('side',{side:true,dueDate:'2026-12-09'});add('archived',{archived:true,dueDate:'2026-12-09'});add('other',{room:'kitchen',dueDate:'2026-12-09'});
 add('care',{littleOften:true,dueDate:'2026-12-09'});add('invalid',{dueDate:'2026-02-30'});
 const visible=M.orderTaskList(b,b.tasks.filter(t=>t.room==='bathroom'&&!t.side&&!t.archived&&!t.paused&&!['inactive','occasional'].includes(t.id)),now);
 const ctx={M,board:b,search:'',visibleTasks:()=>visible,esc:String,D:{palette:i=>i},taskCard:(t,i,scheduled)=>'<card id="'+t.id+'" scheduled="'+scheduled+'">',taskList:rows=>rows.map(t=>'<ordinary>'+t.id+'</ordinary>').join(''),pausedTaskSection:()=>'<paused/>'};
 vm.runInNewContext(src.slice(a,z),ctx);
 return {b,ctx,visible,groups:(query='')=>ctx.roomScheduledGroups(b,'bathroom',visible,query,today,now)};
}
test('all dated and recurring work appears once, including previously hidden upcoming work; no data writes',()=>{
 const f=fixture(),before=JSON.stringify(f.b),r=f.groups();
 assert.deepEqual(Array.from(r.rows,x=>x.task.id),['overdue','due','old-completed','upcoming','occasional','inactive','undated','recent-completed']);
 assert.deepEqual(Array.from(r.rows,x=>x.state),['Overdue','Due today','Upcoming','Upcoming','Upcoming','Upcoming','Date not set','Completed']);
 assert.deepEqual(Array.from(r.ordinary,x=>x.id),['ordinary','care','invalid']);
 assert.equal(JSON.stringify(f.b),before);
});
test('old completions stay history, next recurring occurrence shown read-only, retained completed card supports Undo',()=>{
 const f=fixture(),r=f.groups(),find=id=>r.rows.find(x=>x.task.id===id);
 assert.equal(find('old-completed').actionable,false);
 assert.equal(find('recent-completed').actionable,true);
 assert.equal(find('old-once'),undefined);
 assert.equal(find('inactive').actionable,false);
 assert.equal(find('occasional').actionable,false);
 assert.equal(find('due').actionable,true);
});
test('room search and date validation do not invent dates',()=>{
 const f=fixture();assert.deepEqual(Array.from(f.groups('occasional').rows,x=>x.task.id),['occasional']);
 assert.equal(f.ctx.roomScheduledDate(M.task({dueDate:'2026-02-30'})),'');
 assert.equal(f.ctx.roomScheduledDate(M.task({calendarEnabled:true,calendarSchedule:{firstDue:'2026-12-31'}})),'2026-12-31');
 assert.equal(f.ctx.roomScheduledDate(M.task({calendarEnabled:false,calendarSchedule:{firstDue:'2026-12-31'}})),'');
});
test('chronological section follows ordinary and paused lists; scheduled rows do not expose top-level reorder controls',()=>{
 const f=fixture();f.ctx.M={...M,date:()=>today};const h=f.ctx.roomScheduledTasks({id:'bathroom'});
 assert.ok(h.indexOf('<ordinary>ordinary')<h.indexOf('Scheduled tasks'));
 assert.ok(h.indexOf('<paused/>')<h.indexOf('Scheduled tasks'));
 assert.match(h,/id="due" scheduled="true"/);
 assert.match(h,/Scheduled occurrence/);
 assert.match(src,/!t\.done&&!scheduled\?button\('First'/);
 assert.match(src,/element\?\.closest\?\.\('\.room-scheduled-section'\)/);
});
