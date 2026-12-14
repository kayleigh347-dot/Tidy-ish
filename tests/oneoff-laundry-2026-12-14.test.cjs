'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../js/model'),S=require('../js/sharing-model');
const source=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
function render(board){
 const ctx={F:()=>board.features,esc:s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'),card:s=>'<section>'+s+'</section>',detail:(title,body)=>'<details><summary>'+title+'</summary>'+body+'</details>',field:()=>'<input name="title" required>',check:(title,name,done,extra)=>'<label><input type="checkbox" '+(done?'checked ':'')+extra+'>'+ctx.esc(title)+'</label>'};
 const start=source.indexOf('function oneOffLaundrySection(){'),end=source.indexOf('function laundryPage(',start);
 return vm.runInNewContext('('+source.slice(start,end).trim()+')',ctx)();
}
test('active one-off laundry entries stay outside collapsed details, completed ones remain accessible and escaped',()=>{
 const b=M.board();b.features.items=[{id:'active',kind:'laundry',text:'Pair <socks>',done:false},{id:'done',kind:'laundry',text:'Fold sheets',done:true},{id:'other',kind:'homeless',text:'Unrelated'}];
 const before=JSON.stringify(b),html=render(b);
 assert.ok(html.indexOf('id="oneoff-form"')<html.indexOf('<details>'));
 assert.ok(html.indexOf('data-id="active"')<html.indexOf('<details>'));
 assert.match(html,/Pair &lt;socks>/);assert.match(html,/<details><summary>Completed \(1\)<\/summary>.*data-id="done"/);assert.doesNotMatch(html,/Unrelated/);
 assert.equal(JSON.stringify(b),before);
});
test('saved and shared one-off laundry survives roundtrip and remains visible on shared Laundry renderer',()=>{
 const b=M.board();b.features.items.push({id:'qa-oneoff',kind:'laundry',text:'Pair socks',done:false});
 const peer=S.importRaw(S.project(b,{},'synthetic'));assert.match(render(peer),/Pair socks/);
 assert.match(source,/if\(doingTab==='laundry'\)return [^\n]*laundryPage\(false\)/);
 assert.match(source,/\$\{oneOffLaundrySection\(\)\}/);
});
