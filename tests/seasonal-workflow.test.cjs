'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../js/model.js'),SW=require('../js/seasonal-workflow.js'),S=require('../js/seasonal-core.js'),B=require('../js/backup-tools.js'),C=require('../js/local-storage-codec.js'),Sharing=require('../js/sharing-model.js');
const settings={preset:'custom',recurrence:'annual',dateRule:'fixed',leapPolicy:'reject',annualEnabled:true,tasksEnabled:true,decorationsEnabled:true,countdown:true,celebrated:false};
const dates={eventDate:'2026-12-25',preparationStartDate:'2026-12-01',endDate:'2027-01-05'};
const draft=(extra={})=>({...settings,...dates,name:'Test occasion',items:[{title:'Early',selected:true,startDate:'2026-12-01',repeat:true,children:['One','Two']},{title:'Later',selected:true,startDate:'2026-12-20',repeat:true,children:[]},{title:'Optional',selected:false,startDate:'2026-12-15',repeat:true,children:[]},{title:'Once',selected:true,startDate:'2026-12-01',repeat:false,children:[]}],...extra});
const create=(d=draft())=>SW.create(M.board(),d),get=b=>b.features.occasionOccurrences[0],inspect=(b,o=get(b))=>SW.inspect(b,o.id),advance=(b,d)=>SW.reconcile(b,d).board,active=(b,d)=>SW.activeGroups(b,d).flatMap(g=>g.tasks).map(t=>t.title),task=(b,title)=>b.tasks.find(t=>t.title===title);
const edit=(b,extra,scope='this',o=get(b))=>SW.configure(b,o.id,{...SW.editable(b,o.id),...extra},scope);
const points=b=>b.features.wins.reduce((n,w)=>n+(w.points||0),0);
test('WA-03, WA-04: explicit creation, due selection, optional and later tasks, no mutation or duplicate activation',()=>{
 const raw=M.board(),before=JSON.stringify(raw),b=SW.create(raw,draft());assert.equal(JSON.stringify(raw),before);assert.equal(b.tasks.length,3);assert.equal(b.features.wins.length,0);assert.equal(b.doingOrder.length,0);assert.deepEqual(active(b,'2026-11-30'),[]);
 let n=advance(b,'2026-12-01');assert.deepEqual(active(n,'2026-12-01'),['Early','Once']);assert.equal(n.tasks.length,3);assert.equal(n.doingOrder.length,2);assert.equal(SW.reconcile(n,'2026-12-01').changed,false);assert.deepEqual(active(advance(n,'2026-12-20'),'2026-12-20'),['Early','Later','Once']);assert.equal(task(n,'Optional'),undefined);
 const o=get(n),d=SW.editable(n,o.id);d.items.find(r=>r.title==='Optional').selected=true;n=SW.configure(n,o.id,d,'this');assert.equal(n.tasks.length,4);assert.deepEqual(active(advance(n,'2026-12-15'),'2026-12-15'),['Early','Optional','Once']);assert.equal(n.tasks.filter(t=>t.title==='Optional').length,1);
});
test('WA-01 and WA-05: annual rollover preserves prior IDs, wins, subtask history and one-off task choices',()=>{
 let b=advance(create(),'2026-12-01');const old=get(b),early=task(b,'Early'),once=task(b,'Once'),ids=b.tasks.map(t=>t.id).sort(),childIds=early.children.map(c=>c.id);M.finish(b,early.id,true);M.finish(b,once.id,true);const wins=M.clone(b.features.wins);assert.equal(points(b),3);b=advance(b,'2027-01-06');assert.equal(b.features.occasionOccurrences.length,2);assert.equal(inspect(b,old).closed,true);assert.equal(inspect(b,old).history.find(h=>h.taskId===early.id).done,true);assert.deepEqual(b.features.wins,wins);assert.equal(task(b,'Early').doing,false);
 const next=b.features.occasionOccurrences[1];assert.equal(next.eventDate,'2027-12-25');assert.equal(next.endDate,'2028-01-05');assert.notEqual(next.id,old.id);assert.equal(next.taskLinks.some(x=>x.taskId===once.id),false);
 b=advance(b,'2027-12-01');assert.equal(task(b,'Early').done,false);assert.deepEqual(task(b,'Early').children.map(c=>c.id),childIds);assert.deepEqual(b.tasks.map(t=>t.id).sort(),ids);assert.deepEqual(b.features.wins,wins);assert.deepEqual(active(b,'2027-12-01'),['Early']);assert.equal(SW.reconcile(b,'2027-12-01').changed,false);
 M.finish(b,early.id,true);assert.equal(points(b),5);M.finish(b,early.id,false);assert.deepEqual(b.features.wins,wins);assert.equal(task(b,'Early').done,false);assert.equal(SW.reconcile(b,'2027-12-01').changed,false);
});
test('WA-01: per-year edits preserve recurring defaults; every-year edits update the next occurrence only',()=>{
 let b=create(),o=get(b),d=SW.editable(b,o.id);const date='2026-12-28',w=S.shiftWindow(o,date),items=d.items.map(r=>({...r,startDate:S.shiftDays(r.startDate,3),reminderDate:S.shiftDays(r.reminderDate||r.startDate,3)}));b=edit(b,{...w,name:'This year only',items},'this');assert.equal(inspect(b).name,'This year only');assert.equal(b.features.occasionTemplates[0].name,'Test occasion');b=advance(b,'2027-01-09');const next=b.features.occasionOccurrences[1];assert.equal(next.eventDate,'2027-12-25');assert.equal(inspect(b,next).name,'Test occasion');const nextDraft=SW.editable(b,next.id);b=SW.configure(b,next.id,{...nextDraft,name:'Future name'},'every');assert.equal(b.features.occasionTemplates[0].name,'Future name');assert.equal(inspect(b,o).name,'This year only');assert.equal(inspect(b,o).closed,true);
});
test('WA-02: invalid selected dates reject atomically; November preset and cross-year date rules exact',()=>{
 const b=create(),o=get(b),before=JSON.stringify(b),d=SW.editable(b,o.id);d.items[0].startDate='2026-11-30';assert.throws(()=>SW.configure(b,o.id,d,'every'),/inside/);assert.equal(JSON.stringify(b),before);
 const p=SW.preset('christmas','2026-12-25');assert.equal(p.preparationStartDate,'2026-10-30');assert.equal(p.endDate,'2027-01-30');assert.equal(p.items.find(r=>r.title==='Put up decorations').startDate,'2026-11-24');assert.deepEqual(p.items.find(r=>r.title==='Put up decorations').children,['Check decorations','Put up tree','Decorate tree']);const ny=SW.preset('newyear','2027-01-01');assert.equal(ny.preparationStartDate,'2026-12-31');assert.equal(ny.endDate,'2027-01-02');assert.equal(SW.eventFor('easter',2027,'2026-04-05','reject'),'2027-03-28');assert.equal(SW.eventFor('uk-mothers-day',2027,'2026-03-15','reject'),'2027-03-07');assert.equal(SW.eventFor('uk-fathers-day',2027,'2026-06-21','reject'),'2027-06-20');
});
test('WA-06 and WA-07: disabling, re-enabling, deselection and re-selection do not duplicate or reset completion',()=>{
 let b=advance(create(),'2026-12-01'),early=task(b,'Early');M.finish(b,early.id,true);const wins=M.clone(b.features.wins);b=edit(b,{tasksEnabled:false});b=advance(b,'2026-12-01');assert.equal(task(b,'Early').doing,false);b=edit(b,{tasksEnabled:true});b=advance(b,'2026-12-01');assert.equal(task(b,'Early').doing,true);assert.equal(task(b,'Early').done,true);assert.deepEqual(b.features.wins,wins);
 let d=SW.editable(b,get(b).id);d.items.find(r=>r.taskId===early.id).selected=false;b=SW.configure(b,get(b).id,d,'this');assert.equal(task(b,'Early').doing,false);d=SW.editable(b,get(b).id);d.items.find(r=>r.taskId===early.id).selected=true;b=advance(SW.configure(b,get(b).id,d,'this'),'2026-12-01');assert.equal(task(b,'Early').doing,true);assert.equal(task(b,'Early').done,true);assert.deepEqual(b.features.wins,wins);M.finish(b,early.id,false);assert.equal(points(b),0);M.finish(b,early.id,true);assert.equal(points(b),2);
});
test('WA-05: finished one-off retains gifts, recipients, task history and points, without another occurrence',()=>{
 let b=advance(create(draft({recurrence:'one-off',annualEnabled:false})),'2026-12-01'),o=get(b);o.giftIds=['historic-gift'];o.recipientIds=['historic-person'];const t=task(b,'Early');M.finish(b,t.id,true);const wins=M.clone(b.features.wins);b=advance(b,'2027-01-06');assert.equal(b.features.occasionOccurrences.length,1);assert.equal(inspect(b).closed,true);assert.deepEqual(get(b).giftIds,['historic-gift']);assert.deepEqual(get(b).recipientIds,['historic-person']);assert.deepEqual(b.features.wins,wins);assert.equal(inspect(b).history.find(x=>x.taskId===t.id).done,true);assert.deepEqual(active(b,'2027-01-06'),[]);
});
test('WA-07: same existing task in overlapping occasions activates only once; unrelated task state stays untouched',()=>{
 const b=M.board(),t=M.task({id:'existing',title:'Shared',section:'Seasonal',nextDue:'2026-12-30'}),ordinary=M.task({id:'ordinary',title:'Ordinary',doing:true});M.add(b,t);M.add(b,ordinary);const rows=[{title:t.title,taskId:t.id,selected:true,startDate:'2026-12-01',repeat:true,children:[]}];let n=SW.create(b,draft({items:rows}));n=SW.create(n,draft({name:'Overlap',items:rows}));const r=SW.reconcile(n,'2026-12-01');assert.deepEqual(active(r.board,'2026-12-01'),['Shared']);assert.equal(r.board.tasks.length,2);assert.equal(r.board.doingOrder.filter(x=>x===t.id).length,1);assert.match(r.warnings.join(' '),/another occasion/);assert.deepEqual(r.board.tasks.find(x=>x.id===ordinary.id),ordinary);assert.equal(task(r.board,'Shared').nextDue,'2026-12-30');
});
test('Christmas celebrated gates New Year teardown; gift-triggered wrapping deferred without premature activation',()=>{
 const c={...settings,...SW.preset('christmas','2026-12-25'),preset:'christmas'},ny={...settings,...SW.preset('newyear','2027-01-01'),preset:'newyear'};let b=SW.create(M.board(),c);b=SW.create(b,ny);b=advance(b,'2027-01-01');assert.equal(active(b,'2027-01-01').includes('Take down Christmas decorations'),false);assert.equal(active(b,'2027-01-01').includes('Wrap gifts'),false);const o=get(b);b=edit(b,{celebrated:true},'this',o);b=advance(b,'2027-01-01');assert.equal(active(b,'2027-01-01').includes('Take down Christmas decorations'),true);assert.equal(SW.giftRole(b,task(b,'Buy gifts').id,'2027-01-01').role,'buy');
});
test('birthday date mark is read-only and does not generate an ordinary calendar schedule',()=>{const b=SW.create(M.board(),{...settings,...SW.preset('birthday','2026-12-25'),name:'Example birthday',preset:'birthday'}),before=JSON.stringify(b);assert.deepEqual(SW.birthdayMarks(b).map(x=>[x.name,x.date]),[['Example birthday','2026-12-25']]);assert.ok(b.tasks.every(t=>t.calendarEnabled!==true&&!t.calendarSchedule));assert.equal(JSON.stringify(b),before);});
test('custom reminder dates, disabled reminders and duplicate suppression are occurrence-local',()=>{const d=draft();d.items[0].reminderDate='2026-12-03';d.items[1].reminderDate='';let b=advance(create(d),'2026-12-01');let due=SW.dueReminders(b,'2026-12-01');assert.deepEqual(due.map(r=>r.title),['Once']);b=SW.markReminders(b,due,'2026-12-01');assert.deepEqual(SW.dueReminders(b,'2026-12-01'),[]);due=SW.dueReminders(b,'2026-12-03');assert.deepEqual(due.map(r=>r.title),['Early']);b=SW.markReminders(b,due,'2026-12-03');assert.deepEqual(SW.dueReminders(b,'2026-12-31'),[]);assert.deepEqual(M.normalize(C.decode(C.encode(b))).features.occasionPlans,b.features.occasionPlans);});
test('storage rollback shapes, round trip and merge retain plan metadata only with matching record identities',()=>{
 const b=advance(create(),'2026-12-01');assert.ok(b.features.occasionTemplates.every(t=>!Object.hasOwn(t,'workflow')));assert.ok(b.features.occasionOccurrences.every(o=>!Object.hasOwn(o,'workflow')));assert.deepEqual(M.normalize(C.decode(C.encode(b))).features.occasionPlans,b.features.occasionPlans);const empty=M.board(),backup=B.prepareRestore(empty,JSON.stringify(b),M);assert.deepEqual(B.applyRestore(empty,backup,M).features.occasionPlans,b.features.occasionPlans);const merged=M.merge(empty,b,{backupGifts:true});assert.deepEqual(merged.features.occasionPlans,b.features.occasionPlans);const bad=M.clone(b);bad.features.occasionPlans.occurrences[0].plan.items[0].offset=-500;assert.throws(()=>M.normalize(bad),/Invalid saved Seasonal/);assert.doesNotMatch(JSON.stringify(Sharing.project(b,{},'synthetic')),/occasionPlans|Test occasion/);
});
test('connected household guard, running timers and unrelated newer completion history prevent unsafe automatic reset',()=>{
 let b=create();b.features.browserSync={house:'synthetic'};const before=JSON.stringify(b);assert.equal(SW.reconcile(b,'2026-12-01').changed,false);assert.equal(JSON.stringify(b),before);assert.match(SW.reconcile(b,'2026-12-01').warnings.join(' '),/household sharing/);delete b.features.browserSync;b=advance(b,'2026-12-01');const t=task(b,'Early');t.startedAt=Date.now();b=advance(b,'2027-01-06');const r=SW.reconcile(b,'2027-12-01');assert.match(r.warnings.join(' '),/timer/);assert.equal(task(r.board,'Early').startedAt,t.startedAt);assert.equal(task(r.board,'Early').doing,false);
});
test('optional task selected for one year keeps identity without selecting it in future years',()=>{
 let b=create(),o=get(b),d=SW.editable(b,o.id);d.items.find(r=>r.title==='Optional').selected=true;b=SW.configure(b,o.id,d,'this');const id=task(b,'Optional').id;b=advance(b,'2026-12-15');M.finish(b,id,true);b=advance(b,'2027-01-06');const next=b.features.occasionOccurrences[1];d=SW.editable(b,next.id);const row=d.items.find(r=>r.title==='Optional');assert.equal(row.selected,false);assert.equal(row.taskId,id);row.selected=true;b=SW.configure(b,next.id,d,'this');b=advance(b,'2027-12-15');assert.equal(task(b,'Optional').id,id);assert.equal(task(b,'Optional').done,false);assert.equal(b.tasks.filter(t=>t.title==='Optional').length,1);
});
test('overlapping activation can transfer ownership without removing the other active task',()=>{
 let b=M.board(),t=M.task({id:'shared',title:'Shared',section:'Seasonal'});M.add(b,t);const items=[{title:t.title,taskId:t.id,selected:true,startDate:'2026-12-01',repeat:true,children:[]}];b=SW.create(b,draft({items}));b=SW.create(b,draft({name:'Overlap',items}));const a=get(b),other=b.features.occasionOccurrences[1];b=advance(b,'2026-12-01');b=advance(edit(b,{tasksEnabled:false},'this',a),'2026-12-01');assert.equal(task(b,'Shared').doing,true);assert.equal(SW.activeGroups(b,'2026-12-01').find(g=>g.id===other.id).tasks.length,1);b=advance(edit(b,{tasksEnabled:true},'this',a),'2026-12-01');assert.equal(SW.activeGroups(b,'2026-12-01').find(g=>g.id===a.id).tasks.length,0);b=advance(edit(b,{tasksEnabled:false},'this',other),'2026-12-01');assert.equal(task(b,'Shared').doing,true);assert.equal(SW.activeGroups(b,'2026-12-01').find(g=>g.id===a.id).tasks.length,1);assert.equal(SW.reconcile(b,'2026-12-01').changed,false);
});
test('separate named occasions may intentionally create distinct tasks with the same preset title',()=>{
 const d={...settings,...SW.preset('birthday','2026-12-25'),preset:'birthday',name:'Birthday A'};let b=SW.create(M.board(),d);b=SW.create(b,{...d,name:'Birthday B'});const links=b.features.occasionOccurrences.map(o=>o.taskLinks.find(r=>b.tasks.find(t=>t.id===r.taskId)?.title==='Buy gifts').taskId);assert.notEqual(links[0],links[1]);assert.equal(b.tasks.filter(t=>t.title==='Buy gifts').length,2);
});

test('Attempt 2: Easter Egg Hunt has no assumed start date; explicit date can be added manually',()=>{
 const preset=SW.preset('easter','2027-03-28');assert.equal(preset.items.some(x=>/egg hunt/i.test(x.title)),false);
 const b=SW.create(M.board(),{...settings,...preset,preset:'easter',dateRule:'easter',items:[...preset.items,{title:'Egg hunt',selected:true,startDate:'2027-03-28',repeat:true,children:[]}]});
 assert.equal(SW.editable(b,get(b).id).items.find(x=>x.title==='Egg hunt').startDate,'2027-03-28');
});
test('Attempt 2: linked names are canonical, forged occasion aliases do not rename a task or history',()=>{
 let b=advance(create(),'2026-12-01'),t=task(b,'Early');M.finish(b,t.id,true);const id=t.id,wins=M.clone(b.features.wins),taskBefore=M.clone(t),d=SW.editable(b,get(b).id);d.items.find(r=>r.taskId===id).title='Misleading alias';b=SW.configure(b,get(b).id,d,'this');assert.deepEqual(b.tasks.find(t=>t.id===id),taskBefore);assert.deepEqual(b.features.wins,wins);assert.equal(inspect(b).items.find(r=>r.taskId===id).title,'Early');
 b.tasks.find(t=>t.id===id).title='Renamed in task editor';assert.equal(SW.editable(b,get(b).id).items.find(r=>r.taskId===id).title,'Renamed in task editor');assert.equal(SW.activeGroups(b,'2026-12-01')[0].tasks.find(t=>t.id===id).title,'Renamed in task editor');assert.deepEqual(b.features.wins,wins);
});
test('Attempt 2: selecting an existing task uses its name, not the optional suggestion label',()=>{
 const b=M.board(),t=M.task({title:'Actual task',section:'Seasonal'});M.add(b,t);const n=SW.create(b,draft({items:[{title:'Suggestion label',taskId:t.id,selected:true,startDate:'2026-12-01',repeat:true,children:[]}]}));assert.equal(inspect(n).items[0].title,'Actual task');assert.equal(n.tasks.length,1);assert.equal(n.tasks[0].id,t.id);
});

test('festive handover suspends Christmas activation without ending editable gifts or changing history',()=>{
 const c={...settings,...SW.preset('christmas','2026-12-25'),preset:'christmas',celebrated:true},ny={...settings,...SW.preset('newyear','2027-01-01'),preset:'newyear',preparationStartDate:'2026-12-30'};
 let b=SW.create(M.board(),c);b=SW.create(b,ny);b=advance(b,'2026-12-30');
 const christmas=get(b),id=christmas.id;
 assert.deepEqual(SW.activeGroups(b,'2026-12-30').map(g=>g.name),['Christmas']);
 M.finish(b,task(b,'Buy gifts').id,true);const wins=M.clone(b.features.wins);
 b=advance(b,'2026-12-31');
 assert.deepEqual(SW.activeGroups(b,'2026-12-31').map(g=>g.name),['New Year']);
 assert.equal(task(b,'Buy gifts').doing,false);assert.deepEqual(b.features.wins,wins);
 assert.equal(SW.christmasContext(b,id,'2026-12-31').readOnly,false);
 assert.equal(b.features.occasionOccurrences.find(o=>o.id===id).endDate,'2027-01-30');
 assert.equal(SW.reconcile(b,'2026-12-31').changed,false);
 b=advance(b,'2027-01-01');assert.ok(active(b,'2027-01-01').includes('Take down Christmas decorations'));
 assert.deepEqual(b.features.wins,wins);
});
test('quick Christmas tasks are immediate; unchecked task stays in its year and checked task returns without rewriting history',()=>{
 const d={...settings,...SW.preset('christmas','2026-12-25'),preset:'christmas'};
 let b=advance(create(d),'2026-12-19'),o=get(b),before=M.clone(b);
 b=SW.addChristmasTask(b,o.id,{title:'Deliver cards',repeat:false},'2026-12-19');
 b=SW.addChristmasTask(b,o.id,{title:'Set table',repeat:true},'2026-12-19');
 const once=task(b,'Deliver cards'),annual=task(b,'Set table');
 assert.ok(active(b,'2026-12-19').includes(once.title));assert.ok(active(b,'2026-12-19').includes(annual.title));
 assert.deepEqual(b.features.wins,before.features.wins);
 assert.deepEqual(b.tasks.filter(t=>!['Deliver cards','Set table'].includes(t.title)),before.tasks);
 const stored=b.features.occasionPlans.templates.find(r=>r.id===o.templateId).plan;
 assert.ok(!stored.items.some(r=>r.taskId===once.id));assert.ok(stored.items.some(r=>r.taskId===annual.id));
 assert.throws(()=>SW.addChristmasTask(b,o.id,{title:' Set table ',repeat:true},'2026-12-19'),/already/);
 M.finish(b,annual.id,true);const history=M.clone(b.features.wins);
 b=advance(b,'2027-01-31');assert.equal(inspect(b,o).closed,true);
 assert.equal(inspect(b,o).history.find(h=>h.taskId===once.id).done,false);
 const next=b.features.occasionOccurrences.find(x=>x.eventDate==='2027-12-25');
 assert.ok(next);assert.ok(!next.taskLinks.some(x=>x.taskId===once.id));assert.ok(next.taskLinks.some(x=>x.taskId===annual.id));
 b=advance(b,'2027-12-19');assert.ok(!active(b,'2027-12-19').includes(once.title));assert.ok(active(b,'2027-12-19').includes(annual.title));
 assert.equal(task(b,annual.title).done,false);assert.deepEqual(b.features.wins,history);
 assert.equal(task(b,once.title).doing,false);
 assert.throws(()=>SW.addChristmasTask(b,o.id,{title:'Too late',repeat:false},'2027-12-19'),/not currently active/);
});
test('quick recurring task preserves per-year choices and does not enable annual option on one-off Christmas',()=>{
 const d={...settings,...SW.preset('christmas','2026-12-25'),preset:'christmas'};
 let b=advance(create(d),'2026-12-19'),o=get(b),editDraft=SW.editable(b,o.id);
 editDraft.items.find(r=>r.title==='Food shopping').selected=true;
 b=SW.configure(b,o.id,editDraft,'this');
 const before=M.clone(b.features.occasionPlans.templates);
 b=SW.addChristmasTask(b,o.id,{title:'Post cards annually',repeat:true},'2026-12-19');
 const after=b.features.occasionPlans.templates[0].plan;
 assert.deepEqual(after.items.slice(0,-1),before[0].plan.items);
 assert.equal(after.items.find(r=>r.title==='Food shopping').selected,false);
 let one=advance(create({...d,recurrence:'one-off'}),'2026-12-19');
 const raw=JSON.stringify(one);
 assert.throws(()=>SW.addChristmasTask(one,get(one).id,{title:'Repeated',repeat:true},'2026-12-19'),/annual/);
 assert.equal(JSON.stringify(one),raw);
 assert.equal(SW.addChristmasTask(one,get(one).id,{title:'Once only',repeat:false},'2026-12-19').tasks.some(t=>t.title==='Once only'),true);
});
