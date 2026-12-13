'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const M=require('../js/model.js');
const CARE=require('../js/care-system.js');
const Codec=require('../js/local-storage-codec.js');

const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function context(board=M.board()){
 const ctx={
  M,CARE,board,F:()=>board.features,route:'grind',grindSection:'care',
  esc,
  button:(text,action,id='',cls='',extra='')=>`<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}" ${extra}>${text}</button>`,
  field:(label,name,value='',type='text',extra='')=>`<label>${esc(label)}<input type="${type}" name="${name}" value="${esc(value)}" ${extra}></label>`,
  select:(label,name,values,value)=>`<label>${esc(label)}<select name="${name}">${values.map(([id,title])=>`<option value="${esc(id)}" ${String(id)===String(value)?'selected':''}>${esc(title)}</option>`).join('')}</select></label>`,
  tabs:(items,active,action)=>`<nav>${items.map(([id,title])=>ctx.button(esc(title),action,id,id===active?'active':'')).join('')}</nav>`,
  dialog:(title,body,save,options)=>{ctx.lastDialog={title,body,save,options};},
  closeDialog:()=>{},change:fn=>{fn(board);return true;},carePill:state=>state.label,
  card:x=>'<section>'+x+'</section>',detail:(title,body)=>'<details><summary>'+title+'</summary>'+body+'</details>',quickGrid:()=>'<div class="little-often-grid">quick tasks</div>'
 };
 function extract(name,next){
  const start=source.indexOf(`function ${name}(`),end=source.indexOf(`\nfunction ${next}(`,start);
  assert.ok(start>=0&&end>start,`could extract ${name}`);
  ctx[name]=vm.runInNewContext(`(${source.slice(start,end).trim()})`,ctx);
 }
 extract('careEditor','careHistoryRows');
 extract('careHistoryRows','careLibrarySection');
 extract('careLibrarySection','dailyGrindPage');
 extract('dailyGrindPage','voiceCapture');
 return ctx;
}

function submitCareDialog(ctx,values){
 assert.ok(ctx.lastDialog?.save,'care dialog should expose its save handler');
 ctx.lastDialog.save(new Map(Object.entries(values)));
}

test('care tabs filter category rows, retain legacy custom tasks in All and Aquatic, and leave Little & Often and Home shortcuts intact',()=>{
 const board=M.board();
 const legacy=CARE.saveRule(board,'',{title:'Legacy custom',warning:'',type:'daily'},()=> 'legacy');
 CARE.complete(board,'cat',()=> 'cat-win',new Date('2026-11-10T12:00:00Z'));
 const c=context(board);
 c.grindSection='care';
 let html=c.dailyGrindPage();
 for(const [id,label] of [['care','All'],['cat','Cat Tray'],['fish','Fish'],['isopods','Isopods'],['plants','Plants'],['custom','Other care'],['often','Little & Often']]){
  assert.ok(html.includes(`data-action="open-grind" data-id="${id}"`),`${label} tab is present`);
 }
 for(const rule of CARE.RULES)assert.ok(html.includes(`data-action="care-done" data-id="${rule.id}"`),`${rule.id} appears in All`);
 assert.ok(html.includes(`data-action="care-done" data-id="${legacy.id}"`));
 c.grindSection='cat';
 html=c.dailyGrindPage();
 assert.ok(html.includes('data-action="care-done" data-id="cat"'));
 assert.ok(!html.includes('data-action="care-done" data-id="fish-topup"'));
 assert.ok(!html.includes(`data-action="care-done" data-id="${legacy.id}"`));
 c.grindSection='aquatic';
 html=c.dailyGrindPage();
 assert.ok(html.includes('data-action="care-done" data-id="fish-topup"'));
 assert.ok(html.includes('data-action="care-done" data-id="plants"'));
 assert.ok(html.includes(`data-action="care-done" data-id="${legacy.id}"`));
 assert.ok(!html.includes('data-action="care-done" data-id="cat"'));
 for(const [group,expected] of [['fish',['fish-topup','fish-outside','fish-inside']],['isopods',['isopods']],['plants',['plants']],['custom',[legacy.id]]]){
  c.grindSection=group;html=c.dailyGrindPage();
  for(const r of CARE.rules(board))assert.equal(html.includes('data-action="care-done" data-id="'+r.id+'"'),expected.includes(r.id),group+' / '+r.id);
 }
 c.grindSection='often';
 html=c.dailyGrindPage();
 assert.match(html,/little-often-grid/);
 assert.match(html,/Little &amp; Often/);
 assert.match(source,/\['cat','Cat Tray'/);
 assert.match(source,/\['aquatic','Fish · Isopods · Plants'/);
 assert.match(source,/!CARE\.RULES\.some\(base=>base\.id===rule\.id\)/,'categorized custom care warnings remain visible');
 assert.equal(CARE.wins(board,'cat')[0].id,'cat-win');
});

test('new care tasks inherit the selected category or require a choice from All; edits preserve identity, history and local persistence',()=>{
 const board=M.board();
 const catWin=CARE.complete(board,'cat',()=> 'stable-cat-win',new Date('2026-11-10T12:00:00Z'));
 const c=context(board);
 c.grindSection='care';
 c.careEditor();
 assert.match(c.lastDialog.body,/<select name="group">/,'All offers a category choice');
 submitCareDialog(c,{title:'Water basil',warning:'',type:'daily',group:'aquatic'});
 let created=board.features.careDefinitions.at(-1);
 assert.equal(created.group,'aquatic');
 const basilId=created.id;
 const basilWin=CARE.complete(board,basilId,()=> 'stable-basil-win',new Date('2026-11-11T12:00:00Z'));
 assert.match(c.dailyGrindPage(),/Water basil/);
 c.careEditor(basilId);
 assert.match(c.lastDialog.body,/<select name="group">/,'editing offers category changes');
 submitCareDialog(c,{title:'Water basil gently',warning:'Check soil',type:'weekly',group:'plants'});
 created=CARE.rule(basilId,board);
 assert.equal(created.id,basilId);
 assert.equal(created.group,'plants');
 assert.equal(created.title,'Water basil gently');
 assert.equal(CARE.wins(board,basilId)[0].id,basilWin.id);
 assert.equal(CARE.wins(board,basilId)[0].title,'Water basil');
 c.grindSection='cat';
 c.careEditor();
 assert.match(c.lastDialog.body,/<option value="cat" selected>/,'Cat Tray defaults to the selected category but can be edited');
 submitCareDialog(c,{title:'Refresh cat mat',warning:'',type:'weekly',group:'cat'});
 assert.equal(board.features.careDefinitions.at(-1).group,'cat');
 c.grindSection='fish';
 c.careEditor();
 assert.match(c.lastDialog.body,/<option value="fish" selected>/);
 submitCareDialog(c,{title:'Check filter',warning:'',type:'monthly',group:'fish'});
 assert.equal(board.features.careDefinitions.at(-1).group,'fish');
 c.careEditor('cat');
 submitCareDialog(c,{title:'Scoop tray',warning:'',type:'daily'});
 assert.equal(CARE.rule('cat',board).id,'cat');
 assert.equal(CARE.wins(board,'cat')[0].id,catWin.id);
 assert.equal(CARE.undo(board,'cat',catWin.id),true);
 assert.equal(CARE.undo(board,'cat',catWin.id),false);
 const reloaded=M.normalize(Codec.decode(Codec.encode(board)));
 assert.deepEqual(reloaded.features.careDefinitions,board.features.careDefinitions);
 const restored=CARE.rule(basilId,reloaded),restoredWin=CARE.wins(reloaded,basilId)[0];
 assert.equal(restored.id,basilId);
 assert.equal(restored.group,'plants');
 assert.equal(restored.title,'Water basil gently');
 assert.equal(restoredWin.id,basilWin.id);
 assert.equal(restoredWin.title,'Water basil');
 assert.equal(CARE.undo(reloaded,basilId,basilWin.id),true);
});

test('app and care-system cache keys advance for the care category UI',()=>{
 assert.match(html,/js\/app\.js\?v=[^"]+-ownerdecisions1"/);
 assert.match(html,/js\/care-system\.js\?v=[^"]+-ownerdecisions1"/);
});


test('custom due day and urgency step are independent; saved presets and legacy interval behaviour are unchanged',()=>{
 const b=M.board(),day=n=>new Date(2026,11,n,12);
 const r=CARE.saveRule(b,'fish-topup',{title:'Top up fish tank water',group:'fish',type:'interval',intervalDays:4,escalationDays:3,warning:'Water'},()=> 'unused');
 CARE.complete(b,r.id,()=> 'original-win',day(1));
 for(const [n,state] of [[4,'green'],[5,'blue'],[7,'blue'],[8,'orange'],[10,'orange'],[11,'red'],[13,'red'],[14,'flashing']])assert.equal(CARE.status(b,r.id,day(n)).state,state);
 const before=M.clone(b.features.wins);
 for(const invalid of [0,-1,1.5,366,'']){const copy=JSON.stringify(b);assert.throws(()=>CARE.saveRule(b,r.id,{...r,escalationDays:invalid},()=> 'unused'));assert.equal(JSON.stringify(b),copy);}
 const legacy={id:'custom:old',title:'Old task',group:'aquatic',type:'interval',intervalDays:7,warning:''};b.features.careDefinitions.push(legacy);
 CARE.complete(b,legacy.id,()=> 'old-win',day(1));assert.equal(CARE.rule(legacy.id,b).group,'custom');assert.equal(CARE.status(b,legacy.id,day(8)).state,'blue');assert.equal(CARE.status(b,legacy.id,day(9)).state,'orange');
 const roundtrip=M.normalize(Codec.decode(Codec.encode(b)));
 assert.deepEqual(roundtrip.features.careDefinitions,b.features.careDefinitions);assert.deepEqual(roundtrip.features.wins,b.features.wins);
 const moved=CARE.saveRule(roundtrip,r.id,{...r,group:'isopods'},()=> 'unused');assert.equal(moved.id,r.id);assert.equal(moved.group,'isopods');assert.deepEqual(CARE.wins(roundtrip,r.id),before);
 const original=JSON.stringify(roundtrip.features.careDefinitions);roundtrip.features.careDefinitions[0].escalationDays=0;assert.throws(()=>M.normalize(roundtrip),/Invalid saved care definition/);roundtrip.features.careDefinitions=JSON.parse(original);
});
test('legacy built-in category override maps to separate section without changing stored definition or history',()=>{
 const b=M.board();b.features.careDefinitions.push({id:'isopods',group:'aquatic',title:'Feed pods',warning:'',type:'monthly'});
 CARE.complete(b,'isopods',()=> 'pod-win',new Date(2026,11,1,12));
 const before=JSON.stringify(b);assert.equal(CARE.rule('isopods',b).group,'isopods');assert.equal(JSON.stringify(b),before);
 const c=context(b);c.grindSection='isopods';assert.match(c.dailyGrindPage(),/Feed pods/);
 c.careEditor('isopods');assert.match(c.lastDialog.body,/<option value="isopods" selected>/);assert.match(c.lastDialog.body,/data-care-custom-days hidden disabled/);
 submitCareDialog(c,{title:'Feed pods',group:'fish',warning:'',type:'interval',intervalDays:10,escalationDays:4});
 assert.equal(CARE.rule('isopods',b).group,'fish');assert.equal(CARE.wins(b,'isopods')[0].id,'pod-win');assert.equal(CARE.rule('isopods',b).escalationDays,4);
 c.grindSection='fish';assert.match(c.dailyGrindPage(),/Feed pods/);
 c.grindSection='isopods';assert.doesNotMatch(c.dailyGrindPage(),/Feed pods/);
 c.careEditor('isopods');assert.match(c.lastDialog.body,/name="intervalDays" value="10"/);assert.match(c.lastDialog.body,/name="escalationDays" value="4"/);assert.doesNotMatch(c.lastDialog.body,/data-care-custom-days hidden disabled/);
});

test('care history is visible per task and separately, with custom care in the library',()=>{
 const b=M.board(),r=CARE.saveRule(b,'',{title:'Water basil',group:'plants',type:'daily',warning:''},()=> 'basil');
 CARE.complete(b,r.id,()=> 'basil-win',new Date('2026-12-13T12:00:00Z'));
 const c=context(b),before=JSON.stringify(b);
 c.grindSection='plants';assert.match(c.dailyGrindPage(),/Completion history/);assert.match(c.dailyGrindPage(),/Water basil/);
 c.grindSection='history';assert.match(c.dailyGrindPage(),/<h2>Care history/);assert.match(c.dailyGrindPage(),/Water basil/);
 assert.match(c.careLibrarySection(),/Custom care tasks/);assert.match(c.careLibrarySection(),/Water basil/);
 assert.equal(JSON.stringify(b),before);
});
