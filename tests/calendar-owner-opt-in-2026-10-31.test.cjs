const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const M=require('../js/model.js');
const SHARE=require('../js/sharing-model.js');
globalThis.TidyBase95=require('../js/base-schedule-95.js');
const OCC=require('../js/occasional.js');
const S=require('../js/schedule-core.js');
const OCAL=require('../js/owner-calendar.js');
const NOW=new Date('2026-10-31T10:00:00Z');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
function selectedPreview(b,from='2026-11-01',days=31){return OCAL.preview(b,from,days).days.flatMap(x=>x.items);}
test('new household has no tasks and cannot acquire recurrence just by launching the app',()=>{
 const b=M.board();assert.equal(b.tasks.length,0);assert.doesNotMatch(app,/if\(!lastSaved&&OCC\)OCC\.seed/);
 assert.equal(selectedPreview(b).length,0);
});
test('ordinary recurrence is not a calendar appointment; a deliberately created occasional task can appear',()=>{
 const b=M.board(),t=M.task({id:'legacy',title:'Saved bathroom task',room:'bathroom',repeatMonths:1,repeatDays:30,nextDue:'2026-11-03'});
 M.add(b,t);b.features.wins.push({id:'win1',taskId:t.id,at:'2026-09-19T12:00:00Z',points:4});
 assert.equal(selectedPreview(b).length,0);
 t.calendarEnabled=true;assert.equal(selectedPreview(b).length,0);
 const job=M.task({id:'chosen',title:'Chosen maintenance',room:'bathroom',occasionKind:'occasional',repeatMonths:3,nextDue:'2026-11-03'});
 M.add(b,job);assert.equal(selectedPreview(b).length,1);assert.deepEqual(b.features.wins.map(w=>w.id),['win1']);
 const imported=SHARE.importRaw(SHARE.project(b,{},'test'));
 assert.equal(imported.tasks.find(x=>x.id==='chosen').nextDue,'2026-11-03');
 assert.equal(selectedPreview(imported).length,1);
});
test('UI does not show Speak a Sidequest nor Daily Grind heading on Home',()=>{
 const tiles=app.match(/function dailyGrindTiles\(\)\{return `([\s\S]*?)`;\}/);assert.ok(tiles);
 assert.doesNotMatch(tiles[1],/Speak a (?:Sidequest|side task)/i);
 assert.doesNotMatch(tiles[1],/<h2>Daily Grind<\/h2>/);
 assert.doesNotMatch(app,/button\('🎙','voice-capture'/);
});
test('calendar opens a manual editor, not an automatic schedule maker',()=>{
 assert.match(app,/function calendarChoose\(\)\{occasionalEditor\(\);\}/);
 assert.doesNotMatch(app,/essentialsSetup|OCC\??\.seed|wizardDraft/);
});
