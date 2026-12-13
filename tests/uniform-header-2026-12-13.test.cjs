'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),S=require('../js/sharing-model.js');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
const globals=source.split('\n').find(s=>s.startsWith('function globals('));
function render(b,home=false){
 const c={M,F:()=>b.features,careWarnings:()=>[],customWarnings:()=>[],CARE:{RULES:[]},CARE_TASK_ICON:{},CARE_STATE_ICON:{},esc:String,asset:p=>'assets/'+p,button:(title,action,id,cls,attrs='')=>'<button data-action="'+action+'" data-id="'+id+'" class="'+cls+'" '+attrs+'>'+title+'</button>'};
 return vm.runInNewContext(globals+';globals('+home+')',c);
}
test('Saturday activates existing uniform cycle and header on Home and other pages; no writes from rendering',()=>{
 const b=M.board();M.refresh(b,'2026-12-11');assert.doesNotMatch(render(b),/uniform-warning/);
 M.refresh(b,'2026-12-12');assert.equal(b.features.uniformIndex,0);
 const before=JSON.stringify(b);
 for(const home of [true,false]){const h=render(b,home);assert.match(h,/data-action="navigate" data-id="laundry" class="uniform-warning warning-task orange"/);assert.match(h,/aria-label="School uniform needs attention"/);assert.match(h,/assets\/laundry\/uniform.webp/);assert.equal(h.split('uniform-warning').length,2);}
 assert.equal(JSON.stringify(b),before);
 M.refresh(b,'2026-12-13');assert.match(render(b),/uniform-warning/);
});
test('paused routine suppressed, resume restores warning, handoff persists through final put away',()=>{
 const b=M.board();M.refresh(b,'2026-12-12');b.features.uniformPaused=true;assert.doesNotMatch(render(b),/uniform-warning/);
 b.features.uniformPaused=false;assert.match(render(b),/uniform-warning/);
 while(b.features.uniformIndex>=0)M.uniform(b);
 const load=b.features.laundry.find(l=>l.uniformWeek);assert.ok(load);assert.match(render(b),/uniform-warning/);
 M.laundry(b,load.slot);assert.doesNotMatch(render(b),/uniform-warning/);
 M.refresh(b,'2026-12-12');assert.equal(b.features.uniformIndex,-1);assert.doesNotMatch(render(b),/uniform-warning/);
 M.undoLaundry(b,load.slot);assert.match(render(b),/uniform-warning/);
});
test('ordinary laundry alert remains independent and shared uniform state still projects and imports',()=>{
 const b=M.board();M.refresh(b,'2026-12-12');b.features.laundry[0].step=1;b.features.laundry[0].startedAt=Date.now()-3*3600000;
 const h=render(b);assert.match(h,/laundry-ready-alert/);assert.ok(h.indexOf('uniform-warning')<h.indexOf('laundry-ready-alert'));
 const back=S.importRaw(S.project(b,{},'synthetic'));assert.match(render(back),/uniform-warning/);
 assert.ok(fs.existsSync(require('node:path').join(__dirname,'../assets/laundry/uniform.webp')));
 const css=fs.readFileSync(require.resolve('../css/care-system.css'),'utf8');
 assert.match(css,/\.global \.uniform-warning\{width:44px;min-width:44px\}/);
});
