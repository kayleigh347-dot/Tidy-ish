'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
const a=source.indexOf('const backRouteNames='),b=source.indexOf('function tabs(',a);
function fixture(initial){
 let idx=initial?2:0,entries=initial?[{}, {tidyishBack:{route:'home',depth:1}}, {tidyishBack:initial}]:[{}],pop;
 let clears=0,renders=0;
 const history={get state(){return entries[idx];},replaceState(s){entries[idx]=JSON.parse(JSON.stringify(s));},pushState(s){entries.splice(idx+1);entries.push(JSON.parse(JSON.stringify(s)));idx++;},back(){if(idx>0){idx--;pop({state:entries[idx]});}}};
 const ctx={route:'home',roomId:'kitchen',tab:'tasks',doingTab:'doing',sideTab:'all',grindSection:'cat',libraryTab:'saved',dataView:'day',search:'',openTasks:new Set(),editor:{open:false},clearRoomSavedSelection(){clears++;},cancelFocusBreakTimer(){},render(){renders++;},closeDialog(){ctx.editor.open=false;return true;},window:{history,location:{href:'https://example.invalid/'},addEventListener(n,f){if(n==='popstate')pop=f;},scrollTo(){}},playChristmasJingle(){}};
 vm.runInNewContext(source.slice(a,b),ctx);
 return {c:ctx,history,depth:()=>history.state.tidyishBack.depth,entries:()=>entries.length,clears:()=>clears,renders:()=>renders};
}
test('each room subtab returns to that rooms Tasks before leaving the room',()=>{
 for(const id of ['saved','side','homeless']){
  const f=fixture(),c=f.c;c.navigate('room','bathroom');c.selectRoomTab(id);
  assert.equal(c.tab,id);assert.equal(f.depth(),2);c.back();
  assert.equal(c.route,'room');assert.equal(c.roomId,'bathroom');assert.equal(c.tab,'tasks');assert.equal(f.depth(),1);
  c.back();assert.equal(c.route,'home');
 }
});
test('switching sibling tabs does not create a stack, browser Back returns directly to Tasks',()=>{
 const f=fixture(),c=f.c;c.navigate('room','master');c.selectRoomTab('saved');c.selectRoomTab('side');c.selectRoomTab('homeless');
 assert.equal(f.depth(),2);assert.equal(f.entries(),3);f.history.back();
 assert.equal(c.route,'room');assert.equal(c.roomId,'master');assert.equal(c.tab,'tasks');f.history.back();assert.equal(c.route,'home');
});
test('manually selecting Tasks consumes subtab history; repeat tap is a no-op',()=>{
 const f=fixture(),c=f.c;c.navigate('room','living');c.selectRoomTab('saved');
 const renders=f.renders();c.selectRoomTab('saved');assert.equal(f.renders(),renders);
 c.selectRoomTab('tasks');assert.equal(f.depth(),1);assert.equal(c.tab,'tasks');c.back();assert.equal(c.route,'home');
});
test('leaving a room subtab preserves it in history, including the main room parent',()=>{
 const f=fixture(),c=f.c;c.navigate('room','bathroom');c.selectRoomTab('saved');c.navigate('library',null,'saved');
 c.back();assert.equal(c.route,'room');assert.equal(c.tab,'saved');assert.equal(f.history.state.tidyishBack.roomTabChild,true);
 c.back();assert.equal(c.tab,'tasks');assert.equal(c.roomId,'bathroom');
});
test('restored legacy subtab gets a room parent; an already marked subtab does not duplicate it',()=>{
 const legacy=fixture({route:'room',roomId:'bathroom',tab:'saved',depth:2});
 assert.equal(legacy.depth(),3);legacy.history.back();assert.equal(legacy.c.tab,'tasks');assert.equal(legacy.c.roomId,'bathroom');
 const marked=fixture({route:'room',roomId:'bathroom',tab:'saved',depth:2,roomTabChild:true});
 assert.equal(marked.depth(),2);assert.equal(marked.entries(),3);
});
test('Back closes a modal first, nonroom navigation is unchanged',()=>{
 const f=fixture(),c=f.c;c.navigate('room','bathroom');c.selectRoomTab('saved');c.editor.open=true;
 c.back();assert.equal(c.editor.open,false);assert.equal(c.tab,'saved');
 c.back();assert.equal(c.tab,'tasks');c.navigate('settings',null,'preferences');c.back();assert.equal(c.route,'room');
});
