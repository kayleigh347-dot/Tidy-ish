'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js'),L=require('../js/quest-library.js');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
const now=Date.parse('2026-12-13T11:00:00Z');
function complete(b,id,title,room,at='2026-12-12T10:00:00Z'){
 const t=M.task({id,title,room});M.add(b,t);M.finish(b,id,true);t.completedAt=at;
 for(const w of b.features.wins.filter(w=>w.rootId===id))w.at=at;
 return t;
}
test('room search uses the same title aliases as Add Task and does not leak another room',()=>{
 const b=M.board();
 b.features.templates.push(M.task({id:'bath',title:'Clean toilet',room:'bathroom'}),M.task({id:'kitchen',title:'Clean toilet',room:'kitchen'}),M.task({id:'hidden',title:'Clean loo',room:'bathroom'}));
 b.features.hiddenTemplates.push('hidden');
 complete(b,'recent','Wipe loo','bathroom');
 const before=JSON.stringify(b);
 const result=L.librarySearchMatches(b,'loo','bathroom',{now});
 assert.deepEqual(result.saved.map(t=>t.id),['bath']);assert.deepEqual(result.recent,[]);
 assert.ok(L.autocompleteSavedTasks(b,'loo','bathroom').some(t=>t.id==='bath'));
 assert.deepEqual(L.librarySearchMatches(b,'loo','bathroom',{allRooms:true,now}).saved.map(t=>t.id),['bath','kitchen']);
 assert.equal(JSON.stringify(b),before);
});
test('only recent completed unsaved ordinary tasks appear when no saved match exists',()=>{
 const b=M.board();
 complete(b,'old','Wipe taps','bathroom','2026-10-01T10:00:00Z');
 complete(b,'recent1','Wipe taps','bathroom','2026-12-11T10:00:00Z');
 complete(b,'recent2','Wipe taps','bathroom','2026-12-12T10:00:00Z');
 complete(b,'other','Wipe taps','kitchen');
 M.add(b,M.task({id:'unfinished',title:'Wipe sink taps',room:'bathroom'}));
 const result=L.librarySearchMatches(b,'taps','bathroom',{now});
 assert.deepEqual(result.saved,[]);assert.deepEqual(result.recent.map(t=>t.id),['recent2']);
 assert.equal(result.recent[0].sourceType,'recent-completed');
 const active=M.task({id:'active-match',title:'Wipe taps',room:'bathroom'});M.add(b,active);
 assert.deepEqual(L.librarySearchMatches(b,'taps','bathroom',{now}).recent,[]);
 b.tasks=b.tasks.filter(t=>t.id!==active.id);
 b.features.templates.push(M.task({id:'saved',title:'Wipe taps',room:'bathroom'}));
 assert.deepEqual(L.librarySearchMatches(b,'taps','bathroom',{now}).saved.map(t=>t.id),['saved']);
 assert.deepEqual(L.librarySearchMatches(b,'taps','bathroom',{now}).recent,[]);
 b.features.hiddenTemplates.push('saved');
 assert.deepEqual(L.librarySearchMatches(b,'taps','bathroom',{now}),{saved:[],recent:[]});
});
test('explicit Add to library saves one new definition and links both occurrences without changing points',()=>{
 const b=M.board(),old=complete(b,'old','Wipe taps','bathroom');
 const newTask=M.task({id:'new',title:'Wipe taps',room:'bathroom'});M.add(b,newTask);
 const wins=M.clone(b.features.wins),timings=M.clone(b.features.questTimings),oldCopy=M.clone(old);
 const saved=L.saveAddedToLibrary(b,newTask.id,old.id,M);
 assert.equal(saved.sourceTaskId,old.id);assert.equal(newTask.templateId,saved.id);
 assert.equal(L.linkedTemplate(b,old).id,saved.id);assert.equal(L.linkedTemplate(b,newTask).id,saved.id);
 assert.equal(L.roomSavedRows(b,'bathroom')[0].recordedCompletions,1);
 assert.deepEqual(old,oldCopy);assert.deepEqual(b.features.wins,wins);assert.deepEqual(b.features.questTimings,timings);
 assert.equal(L.saveAddedToLibrary(b,newTask.id,old.id,M),null);assert.equal(b.features.templates.length,1);
});
test('changed room or title does not falsely link unrelated historical work',()=>{
 const b=M.board(),old=complete(b,'old','Wipe taps','bathroom'),added=M.task({id:'new',title:'Wipe mirror',room:'bathroom'});M.add(b,added);
 const saved=L.saveAddedToLibrary(b,added.id,old.id,M);assert.equal(saved.sourceTaskId,added.id);
 assert.equal(L.linkedTemplate(b,old),null);
});
test('actual room renderer filters saved rows, labels matches and displays fallback only when needed',()=>{
 const b=M.board();b.features.templates.push(M.task({id:'saved',title:'Hoover carpet',room:'living'}));complete(b,'recent','Wipe shelf','living');
 const c={board:b,L,search:'vacuum',roomSavedSelection:new Set(),roomSavedSelectionRoom:'living',roomSavedSort:'name',dailyLogHistoryBoard:()=>b,D:{palette:()=>1},esc:String,button:(label,action,id)=>'<button data-action="'+action+'" data-id="'+id+'">'+label+'</button>',occasionalLibraryContent:()=>'<aside>Occasional</aside>'};
 const a=source.indexOf('function roomSavedTasks('),z=source.indexOf('\n// Reuse the already sticky page header',a);
 vm.runInNewContext(source.slice(a,z),c);
 const r=b.rooms.find(r=>r.id==='living');
 let html=c.roomSavedTasks(r);assert.match(html,/id="room-library-search"/);assert.match(html,/Hoover carpet/);assert.match(html,/In library/);assert.doesNotMatch(html,/Wipe shelf/);
 c.search='shelf';html=c.roomSavedTasks(r);assert.match(html,/Recently completed · not in library/);assert.match(html,/data-action="room-library-use-recent" data-id="recent"/);
 c.search='';html=c.roomSavedTasks(r);assert.match(html,/Hoover carpet/);assert.match(html,/Occasional/);assert.doesNotMatch(html,/Recently completed/);
});
test('selecting a recent suggestion highlights Add to library but does not tick or save it automatically',()=>{
 const b=M.board(),old=complete(b,'old','Wipe taps','bathroom'),match={...old,sourceType:'recent-completed'};
 let highlighted=false,draft=null;
 const field={checked:false,closest:()=>({classList:{toggle:(name,on)=>{assert.equal(name,'add-to-library-highlight');highlighted=on;}}})};
 const c={board:b,M,L,taskTitleSuggestionState:{matches:[match]},editor:{querySelector:s=>s.includes('addToLibrary')?field:null},copyReusableTaskSettingsToForm:t=>draft=t,hideTaskTitleSuggestions(){},focusTaskTitleInput(){}};
 const a=source.indexOf('function useTaskTitleSuggestion('),z=source.indexOf('\nfunction dismissTaskTitleSuggestion(',a);
 vm.runInNewContext(source.slice(a,z),c);
 const before=JSON.stringify(b);c.useTaskTitleSuggestion({dataset:{id:old.id,sourceType:'recent-completed'}});
 assert.equal(highlighted,true);assert.equal(field.checked,false);assert.equal(draft.title,old.title);assert.equal(c.taskTitleSuggestionState.selectedRecentId,old.id);assert.equal(JSON.stringify(b),before);
 assert.ok(source.includes("fd.has('addToLibrary')"));
});
