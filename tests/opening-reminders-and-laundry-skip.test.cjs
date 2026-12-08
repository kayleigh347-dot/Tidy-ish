'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),CW=require('../js/custom-warnings.js'),S=require('../js/sharing-model.js');
const today='2026-12-08',now=Date.parse(today+'T12:00:00Z');
test('explicit shared opening reminders exclude completed, paused, archived and scheduled work',()=>{
 const b=M.board();
 for(const [id,extra] of [['eligible',{openingReminder:true}],['no',{}],['done',{openingReminder:true,done:true}],['paused',{openingReminder:true,paused:true}],['expired',{openingReminder:true,paused:true,pauseUntil:today}],['archived',{openingReminder:true,archived:true}],['seasonal',{openingReminder:true,section:'Seasonal'}]])M.add(b,M.task({id,title:id,room:'kitchen',...extra}));
 assert.deepEqual(CW.openingTasks(b,today).map(t=>t.id).sort(),['eligible','expired']);
 const imported=S.importRaw(S.project(b,{},'test-account'));
 assert.deepEqual(CW.openingTasks(imported,today).map(t=>t.title).sort(),['eligible','expired']);
 const t=b.tasks.find(t=>t.id==='eligible');M.finish(b,t.id,true);assert.ok(!CW.openingTasks(b,today).some(t=>t.title==='eligible'));
});
test('opening throttle survives reload, scoped per device household/profile, storage errors fail closed',()=>{
 const map=new Map(),store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 const b=M.board(),key=CW.openingKey(b,'board');
 assert.equal(CW.claimOpening(store,key,now),true);
 assert.equal(CW.claimOpening(store,key,now+1799999),false);
 assert.equal(CW.claimOpening(store,key,now+1800000),true);
 b.features.displayName='Different';assert.notEqual(CW.openingKey(b,'board'),key);
 assert.equal(CW.claimOpening(store,CW.openingKey(b,'board'),now+1000),true);
 assert.equal(CW.claimOpening({getItem(){throw Error('blocked')}},key,now),false);
});
test('standard final skip records no win and preserves independent loads, exact Undo and shared progress',()=>{
 const b=M.board();const l=b.features.laundry[0],slot=l.slot;
 assert.throws(()=>M.laundry(b,slot,true),/final/);M.laundry(b,slot);M.laundry(b,slot);
 const before=M.clone(l);delete before._undo;const wins=M.clone(b.features.wins);
 M.laundry(b,slot,true);assert.equal(l.step,0);assert.equal(l._undo.skipped,true);assert.deepEqual(b.features.wins,wins);
 const raw=S.project(b,{},'test-account'),imported=S.importRaw(raw);assert.equal(imported.features.laundry.find(x=>x.slot===slot).step,0);assert.equal(imported.features.wins.length,wins.length);
 M.undoLaundry(b,slot);assert.deepEqual(l,before);assert.deepEqual(b.features.wins,wins);
});
test('custom final skip is undoable across stored and shared snapshots without false completion',()=>{
 const b=M.board(),def=M.saveCustomCycle(b,'',{name:'Bedding',steps:['Wash','Dry','Put away'],reminderAfterFirst:true}),l=M.startCustomLoad(b,def.id);
 assert.throws(()=>M.completeCustomStep(b,l.id,now,true),/final/);M.completeCustomStep(b,l.id,now);assert.throws(()=>M.completeCustomStep(b,l.id,now,true),/final/);M.completeCustomStep(b,l.id,now+7200000);
 const wins=M.clone(b.features.wins);M.completeCustomStep(b,l.id,now+7300000,true);assert.equal(l.step,3);assert.equal(l.undo.skipped,true);assert.deepEqual(b.features.wins,wins);
 const raw=S.project(b,{},'test-account'),imported=S.importRaw(raw),restored=imported.features.customLaundryLoads[0];
 assert.equal(restored.undo.skipped,true);assert.throws(()=>M.undoCustomStep(imported,l.id,'wrong'));
 M.undoCustomStep(imported,l.id,restored.undo.winId);assert.equal(restored.step,2);assert.equal(imported.features.wins.length,wins.length);
});
test('opening prompt defers during editing or hidden tab and never rewrites board',()=>{
 const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),a=src.indexOf('let openingReminderPending='),z=src.indexOf('function customAttentionSignature(',a);
 const b=M.board();M.add(b,M.task({id:'remind',title:'Test',openingReminder:true}));
 const map=new Map(),store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 const c={CW,board:b,KEY:'qa',M:{date:()=>today},Date:{now:()=>now},localStorage:store,editor:{open:true},document:{hidden:false},storageError:'',room:()=>null,esc:String,button:()=>'',dialog:(t,h)=>{c.calls.push(h);c.editor.open=true;},calls:[]};
 vm.runInNewContext(src.slice(a,z),c);
 const snapshot=JSON.stringify(b);c.requestOpeningReminders();assert.equal(c.calls.length,0);
 c.editor.open=false;c.document.hidden=true;c.showOpeningReminders();assert.equal(c.calls.length,0);
 c.document.hidden=false;c.showOpeningReminders();assert.equal(c.calls.length,1);
 c.editor.open=false;c.requestOpeningReminders();assert.equal(c.calls.length,1);assert.equal(JSON.stringify(b),snapshot);
});
