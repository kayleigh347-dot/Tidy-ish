'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),M=require('../js/model'),L=require('../js/quest-library'),OCC=require('../js/occasional');
const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
function fixture(){
 const board=M.board();
 const make=(id,room,props={})=>M.task({id,title:'Parent '+id,room,createdAt:new Date().toISOString(),children:[M.child({id:id+'-child',title:'First <safe>'}),M.child({id:id+'-nested',parentId:id+'-child',title:'Nested child',done:true})],...props});
 board.features.templates.push(make('saved','bathroom',{savedSubsection:'Weekly'}),make('saved2','bathroom',{savedSubsection:'Weekly'}));
 board.tasks.push(make('custom','living'),make('occasional','kitchen',{occasionKind:'occasional',repeatMonths:2,nextDue:'2027-01-01'}),make('seasonal','kitchen',{section:'Seasonal',occasionKind:'occasional',seasonMonth:12,nextDue:'2027-12-01'}));
 const ctx={M,L,OCC,board,route:'library',libraryTab:'saved',libraryRoom:'all',libraryPriority:'all',libraryTag:'',libraryQuery:'',room:id=>board.rooms.find(r=>r.id===id),rooms:()=>board.rooms,guardianThumb:()=>'',dailyLogHistoryBoard:()=>board,careLibrarySection:()=>'',esc:x=>String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')};
 for(const n of ['button','card','select','detail'])ctx[n]=vm.runInNewContext('('+src.match(new RegExp('^const '+n+'=(.+);$','m'))[1]+')',ctx);
 for(const [n,end] of [['managementRoomGroups','schedulePage'],['libraryRemovalSection','librarySubtaskTree'],['librarySubtaskTree','questLibraryPage'],['questLibraryPage','libraryIdeas'],['occasionalLibraryContent','seasonalLibraryContent'],['seasonalLibraryContent','libraryFindExisting'],['pageHeading','render']]){const start=src.indexOf('function '+n+'('),stop=src.indexOf('\nfunction '+end+'(',start);ctx[n]=vm.runInNewContext('('+src.slice(start,stop).trim()+')',ctx);}
 ctx.tabs=vm.runInNewContext('('+src.match(/^function tabs\([^\n]+$/m)[0]+')',ctx);
 return ctx;
}
test('three short tabs outside the card, Add at top and bottom in each view, legacy seasonal renderer still accessible',()=>{
 const c=fixture(),before=JSON.stringify(c.board);
 for(const [tab,action] of [['saved','new-template'],['custom','add-task'],['occasional','occasional-add']]){
 c.libraryTab=tab;const html=c.questLibraryPage();a.equal((html.match(/role="tab"/g)||[]).length,3);a.match(html,/>In library<\/button>/);a.match(html,/>Unsaved<\/button>/);a.match(html,/>Occasional<\/button>/);a.doesNotMatch(html,/role="tab"[^>]*>Seasonal/);a.match(c.pageHeading('Task Library'),new RegExp('data-action="'+action+'"'));a.match(html,new RegExp('class="library-bottom-add"><button[^>]*data-action="'+action+'"'));a.match(html,/management-room-group/);a.match(html,/library-family room-saved-colour-/);a.match(html,/library-child-tree/);
 }
 c.libraryTab='seasonal';a.doesNotMatch(c.questLibraryPage(),/role="tab"/);a.match(c.questLibraryPage(),/Parent seasonal/);a.match(src,/'library-seasonal':\(\)=>navigate\('library',null,'seasonal'\)/);a.equal(JSON.stringify(c.board),before);
});
test('nested tree keeps exact parent hierarchy, escaped names, active child edit identity, no saved runtime marks',()=>{
 const c=fixture(),t=c.board.tasks[0],html=c.librarySubtaskTree(t,'custom');
 a.match(html,/First &lt;safe>.*<\/div><ul><li><div[^>]*><span>Nested child <small>Completed<\/small>/);a.match(html,/data-id="custom" data-child="custom-nested"/);a.equal((html.match(/<li>/g)||[]).length,2);
 const saved=c.librarySubtaskTree(c.board.features.templates[0],'saved');a.doesNotMatch(saved,/Completed|data-action="edit-child"/);a.match(saved,/data-action="edit-saved-child"/);
 const malformed=M.task({children:[M.child({id:'a',parentId:'b',title:'A'}),M.child({id:'b',parentId:'a',title:'B'})]});a.equal((c.librarySubtaskTree(malformed,'saved').match(/<li>/g)||[]).length,2);
});
test('subsections, filtered rooms, and recently removed definitions stay intact',()=>{
 const c=fixture();L.hideSaved(c.board,'saved2');c.libraryTab='saved';c.libraryRoom='bathroom';const html=c.questLibraryPage();
 a.match(html,/Weekly/);a.match(html,/Recently removed/);a.match(html,/data-action="library-undo-removal" data-id="saved2"/);a.doesNotMatch(html,/data-action="activate-template" data-id="saved2"/);
 c.libraryTab='custom';c.libraryRoom='all';a.doesNotMatch(c.questLibraryPage(),/data-action="saved-subsection-one"/);
});
