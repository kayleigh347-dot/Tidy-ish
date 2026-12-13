'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),SW=require('../js/seasonal-workflow.js'),S=require('../js/sharing-model.js'),Seasonal=require('../js/seasonal-core.js');
const today='2026-12-13',source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
const task=b=>b.tasks.find(t=>t.title==='Buy gifts');
function create(key='christmas'){
 const b=M.board();b.features.giftPeople.push({id:'names',name:'Names only',tracker:false},{id:'tracker',name:'Tracked <person>',tracker:true});
 const d={...SW.preset(key,'2026-12-25'),preset:key,recurrence:'annual',dateRule:'fixed',leapPolicy:'reject',annualEnabled:true,tasksEnabled:true,decorationsEnabled:true,celebrated:false};
 return SW.create(b,d);
}
const reconcile=(b,date=today)=>SW.reconcile(b,date).board;
const oid=b=>b.features.occasionOccurrences[0].id;
const child=(b,person)=>task(b).children.find(c=>SW.buyGiftChildPerson(b,task(b),c,today)?.person.id===person);
test('active Buy gifts generates stable shared-name subtasks, tracker first, no automatic points',()=>{
 const seed=create(),before=JSON.stringify(seed),a=reconcile(seed),b=reconcile(seed);
 assert.equal(JSON.stringify(seed),before);
 assert.equal(task(a).children.length,2);assert.deepEqual(task(a).children,task(b).children);
 assert.deepEqual(SW.buyGiftChildOrder(a,task(a),task(a).children,today).map(c=>c.title),['Tracked <person>','Names only']);
 assert.equal(a.features.wins.length,0);assert.equal(task(a).done,false);
 assert.equal(SW.reconcile(a,today).changed,false);
 assert.equal(task(reconcile(seed,'2026-10-01')).children.length,0);
 assert.equal(task(reconcile(create('birthday'))).children.length,0);
});
test('existing manually named subtask reused; new people added once without altering prior history or active timer',()=>{
 let b=create();const t=task(b);t.children.push(M.child({id:'manual',title:'Names only'}));b=reconcile(b);
 assert.equal(child(b,'names').id,'manual');
 M.completeChild(b,task(b).id,'manual',true);
 const wins=M.clone(b.features.wins),old=M.clone(child(b,'names'));
 b.features.giftPeople.push({id:'new',name:'Another',tracker:false});
 task(b).startedAt=Date.now();b=reconcile(b);assert.equal(task(b).children.length,2);
 task(b).startedAt=0;b=reconcile(b);assert.equal(task(b).children.length,3);
 assert.deepEqual(child(b,'names'),old);assert.deepEqual(b.features.wins,wins);
 assert.equal(SW.reconcile(b,today).changed,false);
});
test('gift purchase and person checklist ticks do not mark task complete or add awards; explicit completion and annual restart preserve history',()=>{
 let b=reconcile(create());
 b=SW.christmasGiftChange(b,oid(b),'person-check',{recipientId:'tracker',checked:true},today);
 b=SW.christmasGiftChange(b,oid(b),'save',{recipientId:'tracker',title:'Purchased',price:'10',receiptStatus:'received',noWrapping:false},today);
 assert.equal(child(b,'tracker').done,false);assert.equal(b.features.wins.length,0);
 M.completeChild(b,task(b).id,child(b,'tracker').id,true);
 M.completeChild(b,task(b).id,child(b,'names').id,true);
 const wins=M.clone(b.features.wins),ids=task(b).children.map(c=>c.id);
 b.features.giftPeople.push({id:'late',name:'Late addition',tracker:true});
 b=reconcile(b);assert.equal(task(b).done,true);assert.equal(task(b).children.length,2);assert.deepEqual(b.features.wins,wins);
 b=reconcile(b,'2027-11-25');assert.equal(task(b).done,false);assert.ok(task(b).children.every(c=>!c.done));assert.deepEqual(task(b).children.slice(0,2).map(c=>c.id),ids);assert.equal(task(b).children.length,3);assert.deepEqual(b.features.wins,wins);
});
test('shared projection preserves child identity and manual completion; no private gift content or unlinked legacy names generated',()=>{
 let b=reconcile(create());const t=task(b);M.completeChild(b,t.id,child(b,'tracker').id,true);
 const raw=S.project(b,{},'synthetic'),back=S.importRaw(raw);
 assert.deepEqual(task(back).children.map(c=>[c.id,c.title,c.done]),t.children.map(c=>[c.id,c.title,c.done]));
 assert.deepEqual(back.features.wins.map(w=>w.id),b.features.wins.map(w=>w.id));
 b.features.gifts.push({id:'legacy',recipient:'Unlisted name',title:'Legacy gift',occasion:'christmas',status:'idea',price:0});
 b=reconcile(b);assert.equal(task(b).children.length,2);
 assert.equal(SW.buyGiftChildPerson(b,task(b),child(b,'names'),today).person.tracker,false);
});
test('real Home and Doing Now render tracker-first with escaped labels and direct verified route, no write on render',()=>{
 const b=reconcile(create()),t=task(b),before=JSON.stringify(b),calls=[];
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const ctx={M:{...M,date:()=>today},SW,board:b,window:{TidySeasonal:Seasonal},asset:x=>x,esc,button:(label,action,id,cls='',attrs='')=>'<button data-action="'+action+'" data-id="'+esc(id)+'" class="'+cls+'" '+attrs+'>'+label+'</button>',stopwatch:'Timer',task:id=>b.tasks.find(t=>t.id===id),navigate:(...args)=>calls.push(args),notice:()=>{}};
 const extract=(a,z)=>source.slice(source.indexOf(a),source.indexOf(z,source.indexOf(a)));
 vm.runInNewContext(extract('function giftRecipientChildButton(','function childrenHtml(')+extract('function doingChildren(','function catTrayDoingCard(')+extract('function seasonalHomeSection(','function seasonalWorkflowChooser('),ctx);
 for(const html of [ctx.doingChildren(t),ctx.seasonalHomeSection()]){
  assert.ok(html.indexOf('Tracked &lt;person&gt;')<html.indexOf('Names only'));
  assert.match(html,/aria-label="Open Gift Tracker for Tracked &lt;person&gt;"/);
  assert.doesNotMatch(html,/Open Gift Tracker for Names only/);
  assert.doesNotMatch(html,/Tracked <person>/);
 }
 ctx.openChristmasChildTracker({dataset:{id:t.id,child:child(b,'tracker').id}});
 assert.deepEqual(calls,[['christmas-gifts',oid(b),'tracker']]);
 ctx.openChristmasChildTracker({dataset:{id:t.id,child:child(b,'names').id}});assert.equal(calls.length,1);
 assert.equal(JSON.stringify(b),before);
});
