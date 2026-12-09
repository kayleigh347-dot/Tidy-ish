'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),SW=require('../js/seasonal-workflow'),OCC=require('../js/occasional'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../js/app.js'),'utf8'),today=M.date();
function fixture(){
 const draft={name:'Winter celebration',preset:'custom',recurrence:'annual',dateRule:'fixed',leapPolicy:'reject',annualEnabled:true,tasksEnabled:true,decorationsEnabled:false,countdown:false,celebrated:false,eventDate:'2026-12-25',preparationStartDate:'2026-12-01',endDate:'2027-01-05',items:['Seasonal active','Seasonal complete','Seasonal paused'].map(title=>({title,selected:true,startDate:'2026-12-01',repeat:true,children:[]}))};
 const b=SW.reconcile(SW.create(M.board(),draft),'2026-12-09').board;
 for(const title of ['Ordinary active','Ordinary complete','Ordinary paused']){const t=M.task({title,room:'kitchen'});M.add(b,t);M.select(b,t.id,true);}
 const find=title=>b.tasks.find(t=>t.title===title);
 for(const prefix of ['Ordinary','Seasonal']){const t=find(prefix+' complete');M.finish(b,t.id,true);const p=find(prefix+' paused');p.paused=true;p.pauseUntil='';}
 const ctx={board:b,route:'doing',roomId:'kitchen',tab:'tasks',doingTab:'doing',doingDetailed:false,doingCollapsed:new Set(),deleted:null,search:'',M:{...M,date:()=> '2026-12-09'},SW,OCC,CARE:{catTask:()=>null,wins:()=>[]},esc:String,button:(label,action,id='',cls='',extra='')=>'<button data-action="'+action+'" data-id="'+id+'" '+extra+'>'+label+'</button>',tabs:(entries,active,action)=>entries.map(([id,label])=>'<button data-action="'+action+'" data-id="'+id+'">'+label+'</button>').join(''),taskList:rows=>rows.map(t=>'<article>'+t.title+'</article>').join(''),groupedTasks:rows=>rows.map(t=>'<article>'+t.title+'</article>').join(''),completedDoingList:rows=>'<section class="completed">'+rows.map(t=>t.title).join('|')+'</section>',isRoomScheduled:()=>false,pausedTaskSection:()=>'<section class="paused">'+ctx.pausedTaskRows().map(t=>t.title).join('|')+'</section>',visibleTasks:()=>M.doing(b),laundryPage:()=>'<p>Laundry content</p>'};
 for(const [name,next] of [['pausedTaskRows','pausedTaskSection'],['doingPage','guardianThumb']]){
  ctx[name]=vm.runInNewContext('('+src.slice(src.indexOf('function '+name+'('),src.indexOf('\nfunction '+next+'('))+')',ctx);
 }
 return {b,ctx,find};
}
test('Seasonal and ordinary active, completed and paused cards occupy separate tabs without task mutation',()=>{
 const {b,ctx}=fixture(),before=JSON.stringify(b);
 const ordinary=ctx.doingPage();a.match(ordinary,/Ordinary active/);a.match(ordinary,/Ordinary complete/);a.match(ordinary,/Ordinary paused/);a.doesNotMatch(ordinary,/Seasonal active|Seasonal complete|Seasonal paused/);a.match(ordinary,/Doing Now Focus/);
 ctx.doingTab='seasonal';const seasonal=ctx.doingPage();a.match(seasonal,/Winter celebration/);a.match(seasonal,/Seasonal active/);a.match(seasonal,/Seasonal complete/);a.match(seasonal,/Seasonal paused/);a.doesNotMatch(seasonal,/Ordinary active|Ordinary complete|Ordinary paused/);a.match(seasonal,/Manage occasions/);a.doesNotMatch(seasonal,/Doing Now Focus|Photo list/);
 a.equal(JSON.stringify(b),before);
 ctx.doingCollapsed.add('seasonal:'+SW.activeGroups(b,'2026-12-09')[0].id);a.doesNotMatch(ctx.doingPage(),/Seasonal active/);a.match(ctx.doingPage(),/Seasonal complete/);
 ctx.doingTab='laundry';a.match(ctx.doingPage(),/Laundry content/);a.doesNotMatch(ctx.doingPage(),/Seasonal active|Ordinary active/);
});
test('paused-group inclusion is opt-in and preserves the existing active-group API',()=>{
 const {b,find}=fixture(),id=find('Seasonal paused').id,before=JSON.stringify(b);
 a.ok(!SW.activeGroups(b,'2026-12-09').flatMap(g=>g.tasks).some(t=>t.id===id));
 a.ok(SW.activeGroups(b,'2026-12-09',{includePaused:true}).flatMap(g=>g.tasks).some(t=>t.id===id));
 a.equal(JSON.stringify(b),before);
});
