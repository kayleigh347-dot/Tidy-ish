'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),M=require('../js/model');
const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
function renderer(){
 const b=M.board(),r=b.rooms.find(x=>x.id==='living');let score=0;
 const c={board:b,M:{...M,mess:()=>score},esc:String,button:(text,action,id,cls,extra)=>'<button class="'+cls+'" '+extra+'>'+text+'</button>',roomProgressMeter:()=>'',meter:()=>''};
 vm.runInNewContext(src.slice(src.indexOf('const asset=p=>{'),src.indexOf('const button=',src.indexOf('const asset=p=>{')))+'\n'+src.split('\n').find(s=>s.startsWith('function houseKey('))+'\n'+src.split('\n').find(s=>s.startsWith('function roomScene(')),c);
 return {asset:v=>vm.runInNewContext('asset('+JSON.stringify(v)+')',c),render:n=>{score=n;return c.roomScene(r);}};
}
test('all four living room states use existing static sprite assets, not the spotless background alias',()=>{
 const r=renderer();
 for(const [i,score,suffix] of [[0,0,'spotless'],[1,20,'clean'],[2,65,'messy'],[3,100,'disaster']]){
  const html=r.render(score),expected='assets/sprites/living-room/still-'+suffix+'.webp';a.ok(html.includes("background-image:url('"+expected+"')"));a.ok(html.includes('data-state="'+i+'"'));a.match(html,/guardian-static/);
  const bytes=fs.readFileSync(path.join(__dirname,'..',expected));a.equal(bytes.toString('ascii',8,12),'WEBP');
 }
});
