'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/model'),S=require('../js/sharing-model'),R=require('../js/household-restore'),fs=require('node:fs');
const remoteFor=b=>({house:'house',account:'owner',revision:2,restoreEpoch:1,payload:R.prepareSource({tasks:[],settings:[],rooms:[],wins:[]},b,'owner','house').payload});
test('equal outgoing projection can conceal missing shared records; accept restores them without a write',async()=>{
 const full=M.board();M.add(full,M.task({id:'new',title:'New shared task',room:'kitchen',children:[M.child({id:'new-child',title:'Child'})]}));full.features.templates.push(M.task({id:'saved-new',title:'Saved',room:'kitchen'}));full.features.wins.push({id:'win',taskId:'new',rootId:'new',title:'New shared task',room:'kitchen',at:'2026-12-09T12:00:00Z',points:1,person:'Me'});
 const remote=remoteFor(full),stale=M.board();M.add(stale,M.task({id:'old',title:'Older local task',room:'kitchen'}));
 // Deliberately reproduce a device whose reference is current but view is stale.
 const current=R.installOwner(stale,remote,'test-project');let writes=0;
 const result=await S.synchronize(current,async()=>remote,async()=>{writes++;return true;});
 a.equal(writes,0);a.ok(S.equal(result.payload,S.outgoing(current,current.features.browserSync)));a.ok(S.missingSharedRecords(current,result.accepted));a.ok(result.accepted.tasks.some(t=>t.id==='new'));a.equal(result.accepted.features.wins[0].id,'win');a.ok(result.accepted.features.templates.some(t=>t.id==='saved-new'));
});
test('complete owner view including private images and archived tasks is not classified as missing',()=>{
 const b=M.board();M.add(b,M.task({id:'root',title:'Root',room:'kitchen',image:'private-image',children:[M.child({id:'child',title:'Child'})]}));M.add(b,M.task({id:'archived',title:'Archived',room:'kitchen',archived:true}));
 const remote=remoteFor(b),current=R.installOwner(b,remote,'test-project'),accepted=S.accept(current,remote.payload,current.features.browserSync);
 a.equal(S.missingSharedRecords(current,accepted),false);a.equal(current.tasks.find(t=>t.id==='root').image,'private-image');a.ok(current.tasks.some(t=>t.id==='archived'));
});
test('explicitly hidden task is not reintroduced by automatic missing-record detection',()=>{
 const b=M.board();M.add(b,M.task({id:'hidden',title:'Hidden',room:'kitchen'}));const remote=remoteFor(b),current=R.installOwner(b,remote,'test-project');
 current.tasks=[];current.features.browserSync.hidden=['hidden'];current.features.browserSync.native=S.snapshot(current);
 const accepted=S.accept(current,remote.payload,current.features.browserSync);a.equal(S.missingSharedRecords(current,accepted),false);a.equal(accepted.tasks.length,0);
});
test('connected device exposes read-only recovery path; preview reports local and remote counts and preserves old board',()=>{
 const s=fs.readFileSync(require.resolve('../js/sharing'),'utf8');a.match(s,/Download latest household','house-simple-open/);a.match(s,/S\.missingSharedRecords\(snapshot,result\.accepted\)/);a.match(s,/This device currently has/);a.match(s,/if\(repairReadback\)\{[\s\S]*?preserveRestoreDevice\(safety,accepted,crypto.randomUUID\(\)\)/);
 const body=s.slice(s.indexOf('function reviewOpenLatest('),s.indexOf('async function startExistingRestore('));a.match(body,/preserveRestoreDevice\(snapshot,next,operation\)/);a.doesNotMatch(body,/boundedWrite|callNew\('save|callNew\('restore/);
});
