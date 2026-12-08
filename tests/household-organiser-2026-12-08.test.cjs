'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../js/model.js'),S=require('../js/sharing-model.js'),B=require('../js/backup-tools.js'),Fresh=require('../js/fresh-house-core.js');
const now='2026-12-08T12:00:00Z',later='2026-12-08T12:01:00Z';
const blank=()=>({tasks:[],side:[],rooms:[],wins:[],settings:[],homeless:[],sideTabs:[]});
const project=b=>S.project(b,blank(),'qa');
const values=(title,extra={})=>({title,...extra});
const add=(b,kind,title,extra={})=>M.organiserSave(b,kind,values(title,extra),'',now);
test('three independent lists, approved fields, chronological appointment sorting, no task or point changes',()=>{
 const b=M.board(),before=JSON.stringify({tasks:b.tasks,wins:b.features.wins,doingOrder:b.doingOrder});
 const milk=add(b,'shopping','Milk',{quantity:'2 litres',aisle:'Dairy'});
 const call=add(b,'errands','Phone dentist',{date:'2026-12-08',person:'Me',location:'Phone',notes:'Ask for appointment',remind:true});
 const laterAppt=add(b,'appointments','Later',{date:'2026-12-09',start:'15:30',end:'16:00',person:'Andy',location:'Town',notes:'Bring form'});
 const firstAppt=add(b,'appointments','Earlier',{date:'2026-12-09',start:'09:00',end:'10:00'});
 assert.deepEqual(M.organiserRows(b,'appointments').map(r=>r.id),[firstAppt.id,laterAppt.id]);
 assert.deepEqual(M.organiserOpening(b,'2026-12-07'),[]);assert.deepEqual(M.organiserOpening(b,'2026-12-08').map(r=>r.id),[call.id]);
 M.organiserMark(b,call.id,true,later);assert.deepEqual(M.organiserOpening(b,'2026-12-08'),[]);
 M.organiserMark(b,call.id,false,later);M.organiserRemove(b,call.id,later);assert.equal(M.organiserRows(b,'errands').length,0);
 assert.equal(M.organiserRows(b,'errands',true)[0].deleted,true);
 assert.equal(JSON.stringify({tasks:b.tasks,wins:b.features.wins,doingOrder:b.doingOrder}),before);
 assert.equal(M.normalise?.(b),undefined);assert.equal(M.normalize(b).features.organiser.find(r=>r.id===milk.id).quantity,'2 litres');
 assert.throws(()=>add(b,'appointments','Invalid',{date:'2026-02-30',start:'13:00',end:'12:00'}),/organiser/);
 assert.throws(()=>add(b,'appointments','Invalid',{date:'2026-12-09',start:'13:00',end:'12:00'}),/organiser/);
});
test('reorder shopping and errands within list and checked state only; appointments remain chronological',()=>{
 const b=M.board(),a=add(b,'shopping','A'),z=add(b,'shopping','Z'),c=add(b,'errands','C'),e=add(b,'errands','E'),ap=add(b,'appointments','Appointment',{date:'2026-12-09',start:'09:00',end:'10:00'}),ap2=add(b,'appointments','Appointment 2',{date:'2026-12-09',start:'11:00',end:'12:00'});
 assert.equal(M.organiserMove(b,z.id,a.id,false,later),true);assert.deepEqual(M.organiserRows(b,'shopping').map(x=>x.id),[z.id,a.id]);
 assert.equal(M.organiserMove(b,e.id,c.id,false,later),true);assert.deepEqual(M.organiserRows(b,'errands').map(x=>x.id),[e.id,c.id]);
 assert.equal(M.organiserMove(b,a.id,c.id),false);assert.equal(M.organiserMove(b,ap2.id,ap.id),false);
 M.organiserMark(b,z.id,true,later);assert.equal(M.organiserMove(b,a.id,z.id),false);
});
test('shared independent edits, checked state, concurrent additions and deletion tombstones survive merge',()=>{
 const b=M.board(),a=add(b,'shopping','A',{quantity:'1'}),z=add(b,'errands','Z',{notes:'Original'}),base=project(b);
 const local=S.importRaw(M.clone(base)),remote=S.importRaw(M.clone(base));
 M.organiserSave(local,'shopping',values('A',{quantity:'3'}),a.id,later);M.organiserMark(remote,a.id,true,later);
 M.organiserRemove(local,z.id,later);M.organiserSave(remote,'errands',values('Z',{notes:'Concurrent edit'}),z.id,'2026-12-08T12:02:00Z');
 const one=add(local,'shopping','Local add'),two=add(remote,'shopping','Remote add');
 const merged=S.merge(base,project(local),project(remote));assert.deepEqual(merged.conflicts,[]);
 const result=S.importRaw(M.clone(merged.payload));assert.deepEqual(result.features.organiser.find(r=>r.id===a.id).quantity,'3');assert.equal(result.features.organiser.find(r=>r.id===a.id).checked,true);
 assert.equal(result.features.organiser.find(r=>r.id===z.id).deleted,true);assert.equal(M.organiserRows(result,'errands').length,0);
 assert.ok(result.features.organiser.some(r=>r.id===one.id));assert.ok(result.features.organiser.some(r=>r.id===two.id));
 const accepted=S.accept(b,merged.payload,{native:S.snapshot(b),house:'qa-house',account:'qa',base,hidden:[]});assert.deepEqual(accepted.features.organiser,result.features.organiser);
 const reloaded=M.normalize(result);assert.deepEqual(reloaded.features.organiser,result.features.organiser);
 const invalid=M.clone(merged.payload);invalid.settings.find(r=>r.id==='tidy-organiser:'+a.id).order=-1;
 assert.throws(()=>S.importRaw(invalid),/organiser/);
});
test('unrelated older-client projection preserves unknown organiser settings; no fresh household leakage',()=>{
 const b=M.board(),a=add(b,'shopping','A'),base=project(b);
 const native=S.snapshot(b);delete native.features.organiser;const old=M.clone(native);
 const out=S.outgoing(old,{base,native,account:'qa'});assert.ok(out.settings.some(r=>r.id==='tidy-organiser:'+a.id));
 for(const selection of ['all',[]]){const p=Fresh.prepare(b,'qa',selection);assert.equal(p.imported.features.organiser.length,0);assert.ok(!p.payload.settings.some(r=>r.id.startsWith('tidy-organiser:')));}
 assert.equal(b.features.organiser.length,1);
});
test('backup restore and merge preserve organiser records without overwriting matching identities',()=>{
 const b=M.board(),a=add(b,'shopping','A'),incoming=M.clone(b);
 M.organiserSave(incoming,'shopping',values('Renamed'),a.id,later);const e=add(incoming,'errands','New');
 const original=JSON.stringify(b),text=JSON.stringify(incoming);
 const prepared=B.prepare(b,text,M);assert.equal(prepared.summary.changes.organiser,1);
 const merged=B.apply(b,prepared,M);assert.equal(merged.features.organiser.find(r=>r.id===a.id).title,'A');assert.ok(merged.features.organiser.some(r=>r.id===e.id));
 const restore=B.prepareRestore(b,text,M);assert.equal(restore.summary.organiser,2);assert.equal(B.applyRestore(b,restore,M).features.organiser.find(r=>r.id===a.id).title,'Renamed');
 assert.equal(JSON.stringify(b),original);
});
