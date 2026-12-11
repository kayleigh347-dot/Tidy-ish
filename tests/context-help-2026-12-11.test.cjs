'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),H=require('../js/help-content'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync(require.resolve('../js/app'),'utf8');
test('every app route and meaningful tab maps to its own valid Help topic',()=>{
 const cases={
 room:{tab:['tasks','side','homeless','saved']},doing:{doingTab:['doing','attention','seasonal','laundry']},calendar:{calendarView:['plan','activity']},library:{libraryTab:['saved','custom','occasional','seasonal']},settings:{settingsTab:['backup','household','preferences','rooms','schedule','about']},data:{dataView:['day','overview','history','task-times','daybook']},organiser:{organiserTab:['shopping','errands','appointments']},grind:{grindSection:['cat','aquatic','care','often']}
 };
 for(const [route,entry] of Object.entries(cases)){const [field,values]=Object.entries(entry)[0];const results=values.map(value=>H.topicFor({route,[field]:value}));a.equal(new Set(results).size,values.length);for(const id of results){a.notEqual(id,'home');a.ok(H.topics[id].length>=2);}}
 for(const route of ['side','focus','clearway','doing-focus','focus-hub','locations','seasonal','gifts','christmas-gifts','christmas-wrap','laundry','laundry-settings','more','backup','schedule','manage'])a.notEqual(H.topicFor({route}),'home');
 a.equal(H.topicFor({route:'data',dataView:'overview',dataTaskId:'t'}),'data-task-times');a.equal(H.resolve('invalid'),'home');
});
test('context help opens the requested section and stores prior route without changing tasks',()=>{
 const ctx={window:{location:{href:'https://test.invalid/'},TidyHelp:H,history:{pushState(s){ctx.pushed=s}},scrollTo(){}},route:'room',tab:'saved',roomId:'kitchen',doingTab:'doing',libraryTab:'saved',settingsTab:'backup',dataView:'overview',calendarView:'plan',organiserTab:'shopping',grindSection:'cat',dataTaskId:'',helpTopic:'home',editor:{open:false},rememberBackState(){ctx.prior={route:ctx.route,tab:ctx.tab,roomId:ctx.roomId};return 3},backState:depth=>({route:ctx.route,helpTopic:ctx.helpTopic,depth}),render(){ctx.rendered=true},esc:String,button:(t,a,id)=>'<button data-id="'+id+'">'+t+'</button>'};
 vm.runInNewContext(app.slice(app.indexOf('function helpPage('),app.indexOf('function assertReadableBoard(')),ctx);ctx.openContextHelp();a.equal(ctx.route,'help');a.equal(ctx.helpTopic,'room-saved');a.deepEqual(ctx.prior,{route:'room',tab:'saved',roomId:'kitchen'});a.equal(ctx.pushed.tidyishBack.helpTopic,'room-saved');const html=ctx.helpPage();a.match(html,/data-help-topic="room-saved"/);a.match(html,/Room saved tasks/);a.match(html,/<details class="card help-index">/);a.match(app,/aria-label="Help for this page"/);
});
test('moved explanations no longer render inline, but remain in help; key warnings and real data remain',()=>{
 const moved=[['room-saved','Needs attention uses last whole-task completion'],['data-day','Recorded timers first. Estimates use original check-off times.'],['data-task-times','Combined lifetime history. Original task records remain below'],['library-occasional','Suggested dates, not deadlines.'],['seasonal','Create or edit occasions, select tasks, and set their start dates.'],['home','Return and sorting tasks stay active until genuinely completed.']];
 for(const [topic,phrase] of moved){a.ok(!app.includes(phrase),phrase);a.ok(H.topics[topic].some(p=>p.includes(phrase)),topic);}
 a.match(app,/Do not clear browser storage or replace your backups/);a.match(app,/No recorded member data in this range/);a.match(app,/records have unknown or separately saved time/);a.match(app,/Browser reminders may stop when the page is closed/);
});
