'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),SW=require('../js/seasonal-workflow.js'),S=require('../js/seasonal-core.js');
const Theme=require('../js/seasonal-theme.js');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
const htmlEscape=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const chunk=source.slice(source.indexOf('function seasonalHomeSection(){'),source.indexOf('\nfunction seasonalWorkflowChooser(){'));
function render(board,today='2026-11-25'){
 const context={M:{date:()=>today},SW,board,window:{TidySeasonal:S,TidySeasonalTheme:Theme},asset:p=>'assets/'+p,esc:htmlEscape,button:(title,action,id,cls='',extra='')=>`<button class="${cls}" data-action="${action}" data-id="${htmlEscape(id)}" ${extra}>${title}</button>`};
 const shortcut=source.slice(source.indexOf('function seasonalGiftButton('),source.indexOf('\nfunction seasonalReminders('));context.seasonalGiftButton=vm.runInNewContext(`(${shortcut})`,context);
 return vm.runInNewContext(`(${chunk})`,context)();
}
function event(preset,eventDate,overrides={}){
 const d={...SW.preset(preset,eventDate),preset,recurrence:'annual',dateRule:'fixed',leapPolicy:'reject',annualEnabled:true,tasksEnabled:true,decorationsEnabled:true,celebrated:false,...overrides};
 return SW.create(M.board(),d);
}
test('Christmas Home gives a large accessible countdown, festive styling, active tasks, and opens existing occasion',()=>{
 const board=SW.reconcile(event('christmas','2026-12-25'),'2026-11-25').board,prior=JSON.stringify(board);
 const html=render(board);assert.match(html,/class="seasonal-home-event seasonal-home-christmas is-decorated"/);
 assert.match(html,/<strong class="seasonal-christmas-number">30<\/strong>/);
 assert.match(html,/aria-label="30 days until Christmas"/);
 assert.match(html,/days to go/);assert.match(html,/Christmas to-dos/);assert.match(html,/Buy gifts/);assert.match(html,/data-action="seasonal-home-complete"/);assert.match(html,/aria-label="Complete Buy gifts"/);assert.match(html,/data-action="seasonal-gift-shortcut"/);
 assert.match(html,/data-action="christmas-room-open"/);assert.match(html,/data-action="christmas-task-add"/);assert.match(html,/class="seasonal-christmas-icon" aria-hidden="true"/);
 assert.match(html,/class="seasonal-christmas-ornaments" src="assets\/seasonal\/christmas\/home-ornaments\.svg" alt="" aria-hidden="true"/);
 assert.equal(JSON.stringify(board),prior,'Home render is read-only');
 // Exercise the real completion state, not a separate mock display list.
 // Both festive and neutral occasions use the same read-only row ordering.
 for(const b of [board,SW.reconcile(event('birthday','2026-12-10'),'2026-11-25').board]){
  const today='2026-11-25',group=SW.activeGroups(b,today)[0],first=group.tasks[0],second=group.tasks[1];
  assert.ok(first&&second&&!first.done&&!second.done);
  M.finish(b,first.id,true);
  const reconciled=SW.reconcile(b,today).board,completedSnapshot=JSON.stringify(reconciled);
  const after=render(reconciled,today);
  const crossed='<s>'+htmlEscape(first.title)+'</s><span class="small">Completed</span>';
  assert.ok(after.includes(crossed),'completed task remains crossed out and labelled');
  assert.ok(after.indexOf('<span>'+htmlEscape(second.title)+'</span>')>=0);
  assert.ok(after.indexOf(crossed)>after.indexOf('<span>'+htmlEscape(second.title)+'</span>'),'completed task moves after pending tasks');
  assert.equal(after.split(crossed).length,2,'one completed row');
  assert.ok(!after.includes('aria-label="Complete '+htmlEscape(first.title)+'"'),'no repeat completion button');
  assert.ok(after.includes('aria-label="Complete '+htmlEscape(second.title)+'"'),'pending task still has its original action');
  assert.equal(JSON.stringify(reconciled),completedSnapshot,'render never changes completion history or task state');
  for(const pending of SW.activeGroups(reconciled,today)[0].tasks.filter(t=>!t.done))M.finish(reconciled,pending.id,true);
  const allDone=render(reconciled,today);
  assert.ok(allDone.includes(crossed),'all-completed occasion keeps its rows');
  assert.doesNotMatch(allDone,/data-action="seasonal-home-complete"|No pending (Christmas|Seasonal) tasks today/);
 }
});
test('occasion-specific celebrations: Christmas day is Today, and countdown displays singular day',()=>{
 const board=SW.reconcile(event('christmas','2026-12-25'),'2026-12-24').board;
 assert.match(render(board,'2026-12-24'),/aria-label="1 day until Christmas"/);
 assert.match(render(board,'2026-12-24'),/>day to go<\/span>/);
 assert.match(render(board,'2026-12-25'),/It’s Christmas!/);
 assert.doesNotMatch(render(board,'2026-12-25'),/class="seasonal-christmas-number"/);
});
test('Christmas leaves the active Home view after 30 December but keeps the saved occasion',()=>{
 const board=SW.reconcile(event('christmas','2026-12-25'),'2026-12-31').board;
 const html=render(board,'2026-12-31');
 assert.doesNotMatch(html,/Christmas plans|is-decorated|seasonal-christmas-icon/);
 assert.equal(SW.christmasContext(board,board.features.occasionOccurrences[0].id,'2026-12-31').readOnly,false);
});
test('disabled decoration preference removes visual ornaments but keeps the Christmas countdown',()=>{
 const board=SW.reconcile(event('christmas','2026-12-25',{decorationsEnabled:false}),'2026-11-25').board;
 const html=render(board);assert.match(html,/class="seasonal-home-event seasonal-home-christmas"/);
 assert.doesNotMatch(html,/seasonal-christmas-icon|seasonal-christmas-ornaments|is-decorated/);
 assert.match(html,/class="seasonal-christmas-number">30/);
});
test('non-Christmas occasions retain their former neutral Home layout',()=>{
 const board=SW.reconcile(event('birthday','2026-12-10'),'2026-11-25').board,html=render(board);
 assert.match(html,/15 days to go/);assert.match(html,/seasonal-home-event/);assert.match(html,/data-action="seasonal-home-complete"/);
 assert.doesNotMatch(html,/seasonal-home-christmas|Christmas to-dos/);
});
test('Christmas Home escapes user-defined occasion names and makes no changes when none are active',()=>{
 const board=SW.reconcile(event('christmas','2026-12-25',{name:'<img onerror=alert(1)>'}),'2026-11-25').board;
 const html=render(board);assert.doesNotMatch(html,/<img onerror/);assert.match(html,/&lt;img/);
 assert.equal(render(M.board()),'');
});
test('countdown can be switched off without hiding active Christmas tasks',()=>{
 const board=SW.reconcile(event('christmas','2026-12-25',{countdown:false}),'2026-11-25').board,html=render(board);
 assert.doesNotMatch(html,/seasonal-christmas-number|It’s Christmas!/);
 assert.match(html,/Christmas to-dos/);
});
test('Christmas styles have responsive and reduced-motion fallbacks, and only source files get versioned',()=>{
 const css=fs.readFileSync(require.resolve('../css/seasonal-hub.css'),'utf8');
 const index=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/seasonal-christmas-number\{font-size:clamp\(4rem/);
 assert.match(css,/seasonal-christmas-agenda-heading/);
 assert.match(css,/@media\(max-width:350px\)/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(index,/seasonal2b1-seasonal2c1-workloada2-taskcheck1-christmashome1/);
 assert.match(index,/seasonalshare1-taskcheck1-christmashome1/);
});
test('Christmas task room and form use the selected occasion, default to one-off and preserve the active list',()=>{
 const today='2026-12-19',board=SW.reconcile(event('christmas','2026-12-25'),today).board,oid=board.features.occasionOccurrences[0].id;
 const ctx={M:{...M,date:()=>today},SW,board,window:{TidySeasonal:S},esc:htmlEscape,pendingExternal:null,taskCard:t=>'<article data-test-task="'+htmlEscape(t.id)+'">'+htmlEscape(t.title)+'</article>',notice:()=>{},closeDialog:()=>{},change:fn=>{const next=M.clone(ctx.board);fn(next);ctx.board=next;return true;}};
 for(const name of ['button','field','check'])ctx[name]=vm.runInNewContext('('+source.match(new RegExp('^const '+name+'=(.+);$','m'))[1]+')',ctx);
 let modal;ctx.dialog=(title,body,save)=>modal={title,body,save};
 const from=source.indexOf('function christmasRoomPage('),to=source.indexOf('function seasonalHomeSection(',from);vm.runInNewContext(source.slice(from,to),ctx);
 let html=ctx.christmasRoomPage(oid);assert.match(html,/data-action="christmas-task-add"/);assert.match(html,/Buy gifts/);assert.match(html,/data-action="christmas-gift-open"/);
 ctx.christmasTaskEditor(oid);assert.match(modal.body,/name="repeat"\s+>/);assert.doesNotMatch(modal.body,/name="repeat" checked/);
 modal.save(new Map([['title','Post cards']]));
 const once=ctx.board.tasks.find(t=>t.title==='Post cards');assert.ok(once);assert.match(ctx.christmasRoomPage(oid),/Post cards/);assert.match(render(ctx.board,today),/Post cards/);
 ctx.christmasTaskEditor(oid);modal.save(new Map([['title','Set table'],['repeat','on']]));
 const recurring=ctx.board.tasks.find(t=>t.title==='Set table');assert.ok(recurring);
 assert.equal(SW.inspect(ctx.board,oid).items.find(r=>r.taskId===once.id).repeat,false);
 assert.equal(SW.inspect(ctx.board,oid).items.find(r=>r.taskId===recurring.id).repeat,true);
 ctx.christmasTaskEditor(oid);ctx.pendingExternal={};assert.throws(()=>modal.save(new Map([['title','Stale']])),/changed/);assert.equal(ctx.board.tasks.some(t=>t.title==='Stale'),false);
});
test('birthday form safely narrows preset dates, identifies manual invalid dates and shares local plans only when accepted',()=>{
 const today='2026-12-19',SModel=require('../js/sharing-model'),Fresh=require('../js/fresh-house-core');
 const christmas=SW.reconcile(event('christmas','2026-12-25'),today).board,prepared=Fresh.prepare(christmas,'alice','all'),board=prepared.local;
 board.features.browserSync={account:'alice',house:'new-house',base:M.clone(prepared.payload),native:SModel.snapshot(prepared.imported),initial:false};
 const draft={...SW.preset('birthday','2026-12-20'),preset:'birthday',recurrence:'annual',dateRule:'fixed',leapPolicy:'reject',annualEnabled:true,tasksEnabled:true,decorationsEnabled:true,celebrated:false,name:'Andy’s birthday'};
 let modal,writes=0;
 const ctx={M:{...M,date:()=>today},SW,OCC:require('../js/occasional'),board,esc:htmlEscape,F:()=>ctx.board.features,editor:{querySelector:()=>({value:draft.eventDate,addEventListener(){},removeEventListener(){}}),querySelectorAll:()=>[],addEventListener(){},removeEventListener(){}},dialogCleanup:null,window:{TidySeasonal:S},dialog:(title,body,save)=>modal={title,body,save},notice(){},stampTaskEdits(){},persist:b=>{ctx.board=b;writes++},closeDialog(){},render(){}};
 for(const name of ['button','field','check','select','area'])ctx[name]=vm.runInNewContext('('+source.match(new RegExp('^const '+name+'=(.+);$','m'))[1]+')',ctx);
 const start=source.indexOf('function seasonalWorkflowEditor('),end=source.indexOf('\nfunction seasonalGiftArchiveHtml(',start);
 vm.runInNewContext('('+source.slice(start,end)+')',ctx)('',draft);
 assert.match(modal.body,/Share existing Seasonal plans/);assert.match(modal.body,/Christmas/);assert.match(modal.body,/name="adoptSeasonal"\s+>/);assert.doesNotMatch(modal.body,/name="adoptSeasonal" checked/);
 const fd=new Map(Object.entries({name:draft.name,eventDate:draft.eventDate,preparationStartDate:draft.preparationStartDate,endDate:draft.endDate,dateRule:draft.dateRule,leapPolicy:draft.leapPolicy,annualEnabled:'on',tasksEnabled:'on',decorationsEnabled:'on',countdown:'on',newStart:draft.preparationStartDate,...Object.fromEntries(draft.items.flatMap((r,i)=>[[`title-${i}`,r.title],[`start-${i}`,r.startDate],[`reminder-${i}`,r.startDate],[`repeat-${i}`,'on'],...(r.selected?[[`selected-${i}`,'on']]:[])]))}));
 // Exact dates and custom task names from the reported phone screenshots.
 fd.set('preparationStartDate','2026-12-12');fd.set('endDate','2026-12-21');
 fd.set('newTasks','Card from penny\nGift from penny\nCard from me');fd.set('newStart','2026-12-12');
 assert.throws(()=>modal.save(fd),/Tick Share/);assert.equal(writes,0);
 fd.set('adoptSeasonal','on');
 const defaultStart=fd.get('start-0');fd.set('start-0','2026-12-01');
 assert.throws(()=>modal.save(fd),/Buy gifts start date must be between 12\/12\/2026 and 21\/12\/2026/);assert.equal(writes,0);
 fd.set('start-0',defaultStart);modal.save(fd);assert.equal(writes,1);
 const birthday=ctx.board.features.occasionOccurrences.find(o=>o.eventDate==='2026-12-20'),plan=SW.editable(ctx.board,birthday.id);
 for(const row of plan.items.filter(r=>r.selected)){
  assert.ok(row.startDate>='2026-12-12'&&row.startDate<='2026-12-21',row.title);
  assert.ok(!row.reminderDate||row.reminderDate>='2026-12-12'&&row.reminderDate<='2026-12-21',row.title);
 }
 assert.equal(plan.items.find(r=>r.title==='Buy gifts').startDate,'2026-12-12');
 assert.equal(plan.items.find(r=>r.title==='Buy gifts').reminderDate,'2026-12-12');
 for(const title of ['Card from penny','Gift from penny','Card from me'])assert.equal(plan.items.find(r=>r.title===title).startDate,'2026-12-12');
 assert.deepEqual(ctx.board.features.occasionTemplates.map(t=>t.name),['Christmas','Andy’s birthday']);
 assert.equal(ctx.board.features.browserSync.seasonalAdoptionPending,true);
});
