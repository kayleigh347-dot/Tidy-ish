'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),CARE=require('../js/care-system');
const now=Date.parse('2026-12-14T12:00:00Z');
const create=b=>M.saveCustomCycle(b,'',{name:'Steep and wash',steps:['🪣 Steep','[WASH]','Check stains','[DRY]','Fold','[FINISH]','Put basket away'],embeddedStandard:true,showMain:true,reminderAfterFirst:true});
test('embedded standard wash starts only at wash and keeps anchor through inserted steps; dryer/rail and skip only finish',()=>{
 for(const route of ['dryer','rail']){
 const b=M.board(),def=create(b),l=M.startCustomLoad(b,def.id),other=M.startCustomLoad(b,def.id);
 M.completeCustomStep(b,l.id,now);a.equal(l.startedAt,0);
 const w=M.completeCustomStep(b,l.id,now+1000);a.equal(w.title,b.features.wash);a.equal(l.startedAt,now+1000);
 a.equal(M.customLaundryNeedsAttention(l,now+7201000),true);
 M.pauseLaundryReminder(l,'until',now+7201000);a.ok(M.laundryReminderPaused(l,now+7201001));
 M.completeCustomStep(b,l.id,now+7202000);a.equal(l.startedAt,now+1000);a.equal(l.pauseStep,3);a.ok(M.laundryReminderPaused(l,now+7202001));
 M.resumeLaundryReminder(l,now+7202001);a.ok(M.customLaundryReminderDue(l,now+7202001));
 a.throws(()=>M.completeCustomStep(b,l.id,now+7203000),/Choose dryer or rail/);
 const transfer=M.completeCustomStep(b,l.id,now+7203000,false,route);a.equal(transfer.title,l.standardLabels[route+'Transfer']);a.equal(l.route,route);a.equal(l.startedAt,0);
 M.undoCustomStep(b,l.id,transfer.id);a.equal(l.route,'');a.equal(l.startedAt,now+1000);
 M.completeCustomStep(b,l.id,now+7204000,false,route);M.completeCustomStep(b,l.id,now+7205000);
 a.equal(M.customLaundryStepTitle(l),l.standardLabels[route+'Finish']);const wins=M.clone(b.features.wins);
 M.completeCustomStep(b,l.id,now+7206000,true);a.equal(l.step,6);a.deepEqual(b.features.wins,wins);a.equal(other.step,0);
 const raw=S.project(b,{},'synthetic'),peer=S.importRaw(raw),p=peer.features.customLaundryLoads.find(x=>x.id===l.id);a.equal(p.route,route);a.equal(p.step,6);a.equal(p.undo.skipped,true);
 M.undoCustomStep(peer,p.id,p.undo.winId);a.equal(p.step,5);a.equal(p.route,route);a.equal(peer.features.wins.length,wins.length);
 M.completeCustomStep(peer,p.id,now+7207000,true);M.completeCustomStep(peer,p.id,now+7208000);a.equal(p.step,7);a.equal(peer.features.wins.length,wins.length+1);
 }
});
test('invalid markers rejected atomically and old load snapshot survives definition edit and new labels',()=>{
 const b=M.board(),def=create(b),l=M.startCustomLoad(b,def.id),before=M.clone(l);a.throws(()=>M.saveCustomCycle(b,def.id,{name:'Bad',steps:['[DRY]','[WASH]','[FINISH]'],embeddedStandard:true}),/in that order/);
 M.saveCustomCycle(b,def.id,{name:'New',steps:['Wash','Dry'],reminderAfterFirst:true});b.features.wash='New wash label';a.deepEqual(l,before);a.equal(def.embeddedStandard,undefined);a.equal(def.showMain,undefined);a.deepEqual(M.normalize(M.clone(b)).features.customLaundryLoads,[before]);
});
test('standard manual resume and arbitrary hours share without changing elapsed anchor or other loads',()=>{
 const b=M.board(),l=b.features.laundry[0];Object.assign(l,{step:1,startedAt:now-7200000});b.features.laundry.push({slot:2,step:1,startedAt:now-7200000});
 M.pauseLaundryReminder(l,300,now);a.equal(l.pauseUntil,now+18000000);M.pauseLaundryReminder(l,'until',now);
 const raw=S.project(b,{},'synthetic'),p=S.importRaw(raw),load=p.features.laundry.find(x=>x.slot===1);a.ok(M.laundryReminderPaused(load,now+1));a.ok(M.laundryReminderDue(p.features.laundry.find(x=>x.slot===2),now+1));
 M.resumeLaundryReminder(load,now+1);a.equal(load.startedAt,now-7200000);a.ok(M.laundryReminderDue(load,now+1));const resumed=S.importRaw(S.project(p,raw,'synthetic'));a.equal(resumed.features.laundry[0].pauseUntil,undefined);
});
test('custom care deletion retains history and built-ins; quick colour and archive preserve original awards across sync',()=>{
 const b=M.board(),r=CARE.saveRule(b,'',{title:'Water fern',group:'plants',type:'interval',intervalDays:6,warning:''},()=> 'fern');
 CARE.complete(b,r.id,()=> 'fern-win');CARE.removeRule(b,r.id);a.equal(CARE.rule(r.id,b),undefined);a.equal(CARE.history(b,r.id).length,1);a.throws(()=>CARE.removeRule(b,'plants'),/Built-in/);
 const t=M.task({id:'quick',title:'Wipe table',room:'kitchen',littleOften:true,taskType:'little-often',quickColour:'berry'});M.add(b,t);CARE.littleOften(b,t.id,()=> 'quick-win');const before=M.clone(b.features.wins);
 a.equal(CARE.quickColour(t),'#4F1236');a.equal(S.importRaw(S.project(b,{},'synthetic')).tasks.find(x=>x.id===t.id).quickColour,'berry');a.notEqual(CARE.quickColour({},0),CARE.quickColour({},1));CARE.archiveQuick(b,t.id);a.deepEqual(b.features.wins,before);a.throws(()=>CARE.littleOften(b,t.id,()=> 'bad'),/not found/);
 const raw=S.project(b,{},'synthetic'),peer=S.importRaw(raw),q=raw.tasks.find(x=>x.id===t.id);a.ok(q.archived);a.equal(q.androidTask.quickColour,'berry');a.ok(!peer.tasks.some(x=>x.id===t.id));a.equal(CARE.littleWins(peer,t.id).length,1);a.equal(peer.features.wins.length,2);
});
test('an intermediate custom step from another device does not reset the local hourly reminder cadence',()=>{
 const b=M.board(),l=M.startCustomLoad(b,create(b).id);M.completeCustomStep(b,l.id,now);M.completeCustomStep(b,l.id,now+1000);
 l.lastReminderAt=now+7201000;const base=S.project(b,{},'synthetic'),peer=S.importRaw(base);M.completeCustomStep(peer,l.id,now+7301000);
 const incoming=S.project(peer,base,'synthetic'),accepted=S.accept(b,incoming,{account:'synthetic',house:'synthetic-house',base,native:S.snapshot(b),hidden:[]});
 const aLoad=accepted.features.customLaundryLoads[0];a.equal(aLoad.step,3);a.equal(aLoad.startedAt,now+1000);a.equal(aLoad.lastReminderAt,l.lastReminderAt);a.equal(M.customLaundryReminderDue(aLoad,now+7301000),false);
});
test('existing main-to-side and reverse transitions preserve stable family identities and completion events',()=>{
 let b=M.board();const t=M.task({id:'parent-qa',title:'Sort shelf',room:'kitchen',children:[M.child({id:'child-qa',title:'Sort books'})]});M.add(b,t);
 M.finish(b,t.id,true);const before=S.project(b,{},'synthetic');const ids=before.wins.map(w=>w.id).sort();
 b=S.importRaw(before);b.features.browserSync={account:'synthetic',house:'synthetic-house',base:before,native:S.snapshot(b),hidden:[],retired:[]};
 for(const side of [true,false]){
 const next=M.clone(b),root=next.tasks.find(x=>x.id==='parent-qa');root.side=side;S.transition(b,next);const out=S.outgoing(next,next.features.browserSync),collection=side?'side':'tasks',other=side?'tasks':'side';
 a.deepEqual(out[collection].filter(x=>['parent-qa','child-qa'].includes(x.id)).map(x=>x.id).sort(),['child-qa','parent-qa']);a.ok(!out[other].some(x=>['parent-qa','child-qa'].includes(x.id)));a.deepEqual(out.wins.map(w=>w.id).sort(),ids);
 const merged=S.merge(b.features.browserSync.base,out,b.features.browserSync.base);a.deepEqual(merged.conflicts,[]);b=S.accept(next,merged.payload,next.features.browserSync);
 }
});
