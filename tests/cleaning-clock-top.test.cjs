'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),TIME=require('../js/quest-time-core.js');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),html=fs.readFileSync(require.resolve('../index.html'),'utf8'),css=fs.readFileSync(require.resolve('../css/cleaning-clock.css'),'utf8');
const start=Date.parse('2026-12-01T14:00:00Z');
function fixture(){const board=M.board(),ctx={M,TIME,board,Date:class extends Date{static now(){return start+120000;}},esc:x=>String(x??''),button:(text,action,id,cls,extra='')=>`<button data-action="${action}" ${extra}>${text}</button>`,card:(body,cls)=>`<section class="${cls}">${body}</section>`};vm.runInNewContext(source.slice(source.indexOf('function cleaningClockState('),source.indexOf('let cleaningFailedExpiry=')),ctx);return ctx;}
test('shared header strip is absent when idle, running and paused controls use the same active session, and finishing removes it',()=>{const c=fixture();assert.equal(c.cleaningClockTop(),'');M.cleaningAction(c.board,'start',start);let h=c.cleaningClockTop();assert.match(h,/data-cleaning-top/);assert.match(h,/data-cleaning-clock>02:00/);assert.match(h,/data-cleaning-state=/);assert.match(h,/data-action="cleaning-pause"/);assert.match(h,/data-action="cleaning-finish"/);assert.match(c.cleaningClockPanel(),/data-cleaning-clock>02:00/);M.cleaningAction(c.board,'pause',start+60000);h=c.cleaningClockTop();assert.match(h,/Cleaning · Paused/);assert.match(h,/data-cleaning-clock>01:00/);assert.match(h,/data-action="cleaning-resume"/);assert.doesNotMatch(h,/data-action="cleaning-pause"/);M.cleaningAction(c.board,'finish',start+120000);assert.equal(c.cleaningClockTop(),'');});
test('shared header is rendered on Home and every non-Home route; all displayed cleaning clocks update and expiry clears the strip without closing a dialog',()=>{const render=source.slice(source.indexOf('function render(){'),source.indexOf('function dialog('));assert.match(render,/const cleaningTop=cleaningClockTop\(\)/);assert.match(render,/route==='home'\?\(cleaningTop\?/);assert.match(render,/\$\{pageHeading\(title\)\}\$\{cleaningTop\}/);assert.match(source,/document\.querySelectorAll\('\[data-cleaning-clock\]'\)\.forEach/);assert.match(source,/if\(expireCleaningClock\(now\)\)\{if\(!editor.open\)\{render\(\);return;\}/);assert.match(source,/homeTop\.outerHTML=globals\(true\)/);assert.match(css,/\.cleaning-clock-top\{[^}]*flex-wrap:wrap/);assert.match(css,/\.cleaning-clock-actions>button\{[^}]*min-height:44px/);assert.match(html,/css\/cleaning-clock\.css\?v=20261202-cleaningclocktop1/);});
test('clock-in dialog records already spent time in the independent cleaning session',()=>{
 const begin=source.indexOf('function startCleaningClock('),end=source.indexOf('\nfunction actCleaningClock(',begin);
 assert.ok(begin>=0&&end>begin,'clock-in dialog helper exists');
 const now=start+20*60000,board=M.board(),log={},ctx={M,TIME,board,
  Date:class extends Date{static now(){return now;}},
  field:(label,name,value,type,extra='')=>`<label>${label}<input name="${name}" type="${type}" value="${value}" ${extra}></label>`,
  dialog:(title,body,onSave,options)=>Object.assign(log,{title,body,onSave,options}),
  actCleaningClock:(action,alreadySpentMs)=>M.cleaningAction(board,action,now,{alreadySpentMs}),
  editor:{querySelector:()=>null},
  closeDialog:value=>log.closed=value
 };
 vm.runInNewContext(source.slice(begin,end),ctx);ctx.startCleaningClock();
 assert.equal(log.title,'Clock in');assert.match(log.body,/Time already spent/);assert.match(log.body,/task timers/i);assert.equal(log.options.saveLabel,'Clock in');
 log.onSave({get:name=>name==='alreadySpentMinutes'?'20':''});
 assert.equal(M.cleaningActive(board).startedAt,start);assert.equal(M.cleaningElapsed(M.cleaningActive(board),now),20*60000);assert.equal(log.closed,true);
 assert.match(source,/['"]cleaning-start['"]\s*:\s*(?:\(\)=>)?startCleaningClock/);
});

test('stale Home panel and header are reconciled from the same saved clock state without modifying history',()=>{
 const c=fixture();
 const make=(state,html='')=>({dataset:{cleaningState:state},outerHTML:html,removed:false,remove(){this.removed=true;},querySelector(){return {dataset:{cleaningState:state}}}});
 const nodes={};c.$=selector=>nodes[selector]||null;c.route='home';c.globals=()=>'<div class="home-global"></div>';
 M.cleaningAction(c.board,'start',start);
 const state=c.cleaningClockState(),running=c.cleaningClockPanel();
 nodes['.card.cleaning-clock']=make(state,running);
 nodes['[data-cleaning-top]']=make(state,c.cleaningClockTop());
 M.cleaningAction(c.board,'finish',start+120000);
 const before=JSON.stringify(c.board);
 c.reconcileCleaningDisplays();
 assert.match(nodes['.card.cleaning-clock'].outerHTML,/Ready to clock in/);
 assert.match(nodes['.card.cleaning-clock'].outerHTML,/data-action="cleaning-start"/);
 assert.equal(nodes['[data-cleaning-top]'].removed,true);
 assert.equal(JSON.stringify(c.board),before);
});
test('reconciliation also repairs stale paused controls and missing header strip',()=>{
 const c=fixture(),nodes={};c.$=s=>nodes[s]||null;c.route='home';c.globals=()=>'<div class="home-global"></div>';
 M.cleaningAction(c.board,'start',start);const state=c.cleaningClockState();
 nodes['.card.cleaning-clock']={querySelector:()=>({dataset:{cleaningState:state}}),outerHTML:c.cleaningClockPanel()};
 nodes['.home-global']={outerHTML:c.globals()};
 M.cleaningAction(c.board,'pause',start+60000);c.reconcileCleaningDisplays();
 assert.match(nodes['.card.cleaning-clock'].outerHTML,/Paused/);
 assert.match(nodes['.home-global'].outerHTML,/data-action="cleaning-resume"/);
 assert.doesNotMatch(nodes['.home-global'].outerHTML,/data-action="cleaning-pause"/);
});
