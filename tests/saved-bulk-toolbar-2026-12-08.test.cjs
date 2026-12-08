'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model.js');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
test('header bulk toolbar contains all four actions and disables merge for a single selection',()=>{
 const ctx={selectedRoomSavedIds:()=>['a'],room:()=>({name:'Bathroom'}),roomId:'bathroom',esc:String,button:(text,action,id,cls,extra)=>'<button data-action="'+action+'" '+extra+'>'+text+'</button>'};
 vm.runInNewContext(source.slice(source.indexOf('function roomSavedBulkToolbar('),source.indexOf('function editSavedSubsections(')),ctx);
 assert.match(ctx.roomSavedBulkToolbar(),/Add 1/);assert.match(ctx.roomSavedBulkToolbar(),/data-action="room-saved-merge"[^>]* disabled/);
 ctx.selectedRoomSavedIds=()=>['a','b'];const row=ctx.roomSavedBulkToolbar();assert.equal((row.match(/<button/g)||[]).length,4);assert.doesNotMatch(row,/ disabled/);assert.match(row,/Add 2/);
 ctx.selectedRoomSavedIds=()=>[];assert.equal(ctx.roomSavedBulkToolbar(),'');
 assert.match(source,/\$\{pageHeading\(title\)\}\$\{cleaningTop\}\$\{roomSavedBulkToolbar\(\)\}<\/header>/);
});
test('bulk mess impact changes selected definitions only, and stale review refuses any change',()=>{
 const board=M.board();
 board.features.templates=[M.task({id:'a',room:'bathroom',title:'One'}),M.task({id:'b',room:'bathroom',title:'Two'}),M.task({id:'c',room:'kitchen',title:'Other'})];
 const ctx={selectedRoomSavedIds:()=>['a','b'],F:()=>board.features,roomId:'bathroom',route:'room',tab:'saved',pendingExternal:null,select:()=>'',dialog:(title,body,save)=>ctx.save=save,change:fn=>{fn(board);return true;},clearRoomSavedSelection(){},closeDialog(){},render(){},notice(){}};
 vm.runInNewContext(source.slice(source.indexOf('function editSelectedRoomSavedMessImpact('),source.indexOf('const ROOM_METER_DEFAULTS=')),ctx);
 ctx.editSelectedRoomSavedMessImpact();board.features.templates[0].notes='Another edit';
 const snapshot=JSON.stringify(board);assert.throws(()=>ctx.save({get:()=> 'tiny'}),/changed/);assert.equal(JSON.stringify(board),snapshot);
 ctx.editSelectedRoomSavedMessImpact();ctx.save({get:()=> 'tiny'});
 assert.equal(board.features.templates[0].messImpact,'tiny');assert.equal(board.features.templates[1].messImpact,'tiny');assert.equal(board.features.templates[2].messImpact,'normal');
});
