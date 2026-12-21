/* Browser account transport. The web entry point supplies its public project configuration. */
(async function(){'use strict';
if(!window.TidyUI&&window.TidyBoardReady)await window.TidyBoardReady;
const U=window.TidyUI,M=window.TidyModel,S=window.TidySharedModel;
const storageCodec=window.TidyStorageCodec,Recovery=window.TidyTransferRecovery,Restore=window.TidyHouseholdRestore;
const project=window.TidyHouseholdProject?.url;
const SUPABASE_URL=project||'https://thviqhojcjrmqurhdkql.supabase.co';
const PUBLIC_KEY=window.TidyHouseholdProject?.publishableKey||'sb_publishable_ziQesp5o-pHIXINUMMdmTA_3nDFSVZr';
const AUTH_KEY='tidyish-html-v023-auth'+(project?':'+project:'');
const matchesProject=state=>(state?.project||undefined)===project;
const connectedToAccount=(state,user)=>!!(state?.house&&user?.id&&state.account===user.id&&matchesProject(state)&&(!project||state.kind==='v2'));
let liveChannel=null,liveHouseKey="",liveSubscribed=false,pendingNotice=false,remoteSave=false,syncAttemptActive=false;
let remoteReadPending=false;
let client=null,loading=null,session=null,houses=[],members=[],newMembers=[],people=[],busy=false,status='Not connected. Changes are saved in this browser.',statusError=false,timer=null,retryTimer=null,retryAttempt=0,retryTarget='',retryDeferred=false,invite='',conflicts=[],generation=0;
const syncRetryDelays=[2000,5000,15000,30000,60000];
const PG=window.TidyPrivateGifts;
let privateGiftView=null,privateGiftRequest=0;
function privateGiftClear(){privateGiftView=null;privateGiftRequest++;}
function closePrivateGiftDialog(){
 privateGiftClear();const editor=document.getElementById('editor');
 if(editor?.querySelector('[data-private-gift-dialog]')){if(editor.open)U.closeDialog(true);editor.innerHTML='';}
}
function privateGiftScope(){
 const state=U.getBoard().features.browserSync;
 if(!project||!connectedToAccount(state,session?.user)||state.simpleSyncVersion!==1)return null;
 return {house:state.house,account:state.account,generation};
}
function privateGiftGuard(c){
 const current=privateGiftScope();
 if(!current||PG.scope(current)!==PG.scope(c)||document.hidden)throw Error('Account or household changed. Reopen Surprise gifts.');
}
async function privateGiftContext(){
 if(!PG||!navigator.onLine)throw Error('Surprise gifts require an online household connection.');
 U.assertReadableBoard?.();
 const current=privateGiftScope();if(!current)throw Error('Sign in and open your shared household to use Surprise gifts.');
 const user=await verified();privateGiftGuard(current);
 await refreshHouses();privateGiftGuard(current);
 if(!houses.some(h=>h.id===current.house))throw Error('Household access is no longer available.');
 const members=newMembers.filter(m=>m.houseId===current.house&&m.id!==user.id).map(m=>({id:m.id,name:m.email||'Household member'}));
 return {...current,db:client,members};
}
const privateGiftStore=PG?.create({context:privateGiftContext,guard:privateGiftGuard});
function privateGiftChoice(){
 const c=privateGiftScope();if(!c)return '';
 const members=newMembers.filter(m=>m.houseId===c.house&&m.id!==c.account);
 if(!members.length)return '<p class="small">Refresh your household connection to enable hiding gifts from a member.</p>';
 return '<div data-private-gift-dialog><p class="small">Optional: save as a surprise gift, kept outside the shared board.</p>'+U.select('Hide from this recipient’s household account','hideGiftFrom',[['','No — ordinary shared gift'],...members.map(m=>[m.id,m.email||'Household member'])],'')+'<p class="small">Surprise gifts require an online connection. Choose the actual recipient account, not just their name.</p></div>';
}
function privateGiftIdentity(){const c=privateGiftScope();return c?PG.scope(c):null;}
function privateGiftDraft(row){
 return {recipient_label:row.recipient_label,occasion:row.occasion,event_date:row.event_date,occasion_id:row.occasion_id,title:row.title,price:(Number(row.price_pence)/100).toFixed(2),status:row.status,no_wrapping:row.no_wrapping,link:row.link,notes:row.notes,stage:row.stage};
}
function privateGiftMoney(cents){return '£'+(Number(cents)/100).toFixed(2);}
function privateGiftRow(row){
 const status=({idea:'Idea',ordered:'Awaiting receipt',received:row.no_wrapping?'Received · no wrapping needed':'Needs wrapping',wrapped:'Wrapped'})[row.status]||'';
 const actions=row.status==='ordered'?btn('Mark received','private-gift-receive',row.id,'ghost'):row.status==='received'&&!row.no_wrapping?btn('Mark wrapped','private-gift-wrap',row.id,'ghost'):row.status==='wrapped'?btn('Needs wrapping','private-gift-wrap',row.id,'ghost'):'';
 return '<article class="data-completion gift-row"><strong>'+esc(row.title)+'</strong><span>'+esc(privateGiftMoney(row.price_pence))+'</span><span class="small">'+esc(status+(row.stage?' · '+row.stage:''))+'</span><div class="row">'+actions+btn('Edit','private-gift-edit',row.id,'ghost')+btn('Delete','private-gift-delete',row.id,'ghost')+'</div></article>';
}
async function openPrivateGifts(){
 const token=++privateGiftRequest,result=await privateGiftStore.list();
 if(token!==privateGiftRequest||privateGiftIdentity()!==result.scope||document.hidden)return;
 const groups=new Map();
 for(const row of result.rows){const key=JSON.stringify([row.recipient_account_id,row.recipient_label,row.occasion,row.event_date]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}
 const html=[...groups.values()].map(rows=>{
  const first=rows[0],total=rows.filter(r=>r.status!=='idea').reduce((n,r)=>n+Number(r.price_pence),0);
  return '<section>'+card('<h3>'+esc(first.recipient_label)+' · '+esc(first.occasion==='christmas'?'Christmas':'Birthday')+(first.event_date?' · '+esc(first.event_date):'')+'</h3><p class="small">Private purchased total: '+esc(Number.isSafeInteger(total)?privateGiftMoney(total):'Unavailable')+'</p>'+rows.map(privateGiftRow).join(''))+'</section>';
 }).join('');
 U.dialog('Surprise gifts','<div data-private-gift-dialog><p class="small">Only gifts you are authorised to see appear here. These gifts are kept outside ordinary household lists, backups and shared wrapping reminders. Past gifts stay here.</p>'+btn('＋ Add surprise gift','private-gift-add','','wide')+(html||'<p>No visible surprise gifts.</p>')+'</div>');
 privateGiftView=result;
}
function privateGiftSelected(id){
 if(!privateGiftView||privateGiftIdentity()!==privateGiftView.scope||document.hidden)throw Error('Reopen Surprise gifts.');
 const row=privateGiftView.rows.find(r=>r.id===id);if(!row)throw Error('Gift no longer available.');return {row,scope:privateGiftView.scope};
}
function privateGiftEditor(existing=null){
 const view=privateGiftView,c=privateGiftScope();if(!view||!c||PG.scope(c)!==view.scope)throw Error('Reopen Surprise gifts.');
 const expected=view.scope,old=existing?privateGiftSelected(existing).row:null,id=old?.id||crypto.randomUUID();
 const draft=old?privateGiftDraft(old):{recipient_label:'',occasion:'christmas',event_date:M.date().slice(0,4)+'-12-25',title:'',price:'0.00',status:'received'};
 const recipient=old?'':U.select('Hide from household account','privateRecipient',[['','Choose actual recipient'],...view.members.map(m=>[m.id,m.name])],'');
 const body='<div data-private-gift-dialog>'+recipient+field('Recipient name','recipient_label',draft.recipient_label,'text','required maxlength="100"')+U.select('Occasion','occasion',[['christmas','Christmas'],['birthday','Birthday']],draft.occasion)+field('Occasion date (optional for birthday)','event_date',draft.event_date||'','date')+field('Gift name','title',draft.title,'text','required maxlength="160"')+field('Price (£)','price',draft.price,'number','required min="0" step="0.01"')+U.select('Status','status',[['idea','Idea'],['ordered','Ordered'],['received','Received'],['wrapped','Wrapped']],draft.status)+U.check('No wrapping needed','no_wrapping',draft.no_wrapping===true)+field('Link','link',draft.link||'','url','maxlength="2000"')+U.area('Notes','notes',draft.notes||'')+field('Stage','stage',draft.stage||'','text','maxlength="100"')+'</div>';
 U.dialog(old?'Edit surprise gift':'Add surprise gift',body,async fd=>{
  const form=document.getElementById('modal-form');
  const input={...Object.fromEntries(fd),occasion_id:old?.occasion_id||null,no_wrapping:fd.has('no_wrapping')};
  if(old)await privateGiftStore.edit(old,input,expected);else await privateGiftStore.add(id,String(fd.get('privateRecipient')||''),input,expected);
  if(privateGiftIdentity()!==expected||document.hidden||form!==document.getElementById('modal-form'))return;
  U.closeDialog(true);await openPrivateGifts();
 },{saveLabel:'Save privately'});
}
async function privateGiftStatus(id,status){
 const {row,scope:expected}=privateGiftSelected(id);
 const next=status==='wrap'?(row.status==='wrapped'?'received':'wrapped'):'received';
 if(status==='wrap'&&(row.no_wrapping||!['received','wrapped'].includes(row.status))||status==='receive'&&row.status!=='ordered')throw Error('Gift status changed. Reopen Surprise gifts.');
 await privateGiftStore.edit(row,{...privateGiftDraft(row),status:next},expected);
 if(privateGiftIdentity()===expected&&!document.hidden)await openPrivateGifts();
}
function privateGiftDelete(id){
 const {row,scope:expected}=privateGiftSelected(id);
 U.dialog('Delete surprise gift?','<div data-private-gift-dialog><p>Remove this private gift? Other gift records are unchanged.</p></div>',async()=>{
  await privateGiftStore.remove(row,expected);if(privateGiftIdentity()===expected&&!document.hidden){U.closeDialog(true);await openPrivateGifts();}
 },{saveLabel:'Delete'});
}

// Invitation codes are issued by Supabase. A link only transports an existing code;
// visiting it never grants access or imports a household automatically.
const PENDING_INVITE_KEY='tidyish-v023-pending-invite'+(new URLSearchParams(location.search).get('qa')==='1'?'-qa':'');
function readPendingInvite(){
 const fromUrl=String(new URLSearchParams(location.search).get('invite')||'').trim();
 let stored='';try{stored=sessionStorage.getItem(PENDING_INVITE_KEY)||'';}catch{}
 const code=fromUrl||stored;
 if(!code||code.length>256)return '';
 if(fromUrl)try{sessionStorage.setItem(PENDING_INVITE_KEY,code);}catch{}
 return code;
}
let pendingInvite=readPendingInvite();
function inviteLink(code){
 if(!code)return '';
 const url=new URL('index.html',location.href);
 url.search='';url.hash='';url.searchParams.set('invite',code);
 return url.href;
}
function inviteCode(response){
 const code=typeof response==='string'?response:response?.code;
 return typeof code==='string'&&code.trim()?code.trim():'';
}
function clearPendingInvite(){
 pendingInvite='';
 try{sessionStorage.removeItem(PENDING_INVITE_KEY);}catch{}
 const url=new URL(location.href);
 if(url.searchParams.has('invite')&&window.history?.replaceState){
  url.searchParams.delete('invite');window.history.replaceState(window.history.state,'',url.href);
 }
}
async function copyInviteLink(){
 const link=inviteLink(invite);
 if(!link)throw Error('Create an invitation link first.');
 try{
  if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');
  await navigator.clipboard.writeText(link);
  U.notice('Invitation link copied.');
 }catch{
  const input=document.getElementById('house-invite-link');
  if(input){input.focus();input.select();U.notice('Copy the selected invitation link manually.');}
  else U.notice('Copy the invitation link shown above.');
 }
}

if(!U||!M||!S)throw Error('Sharing requires the current Tidyish model and UI. Nothing was synced.');
const {button:btn,field,card,detail,esc}=U;
// Keep only fixed diagnostic categories, never exception payloads, URLs or credentials.
const diagnosticStages=['household/member list refresh','shared board read','shared board save','sync'];
const diagnosticReasons={network:'Connection or request interrupted',account:'Account, household or access changed',storage:'Device storage error',conflict:'Conflicting or stale shared data',other:'Unclassified error'};
let pendingDiagnostic=null;
const diagnosticMemory=new Map();
function diagnosticScope(){
 const state=U.getBoard().features.browserSync,user=session?.user;
 return user?.id&&state?.house&&connectedToAccount(state,user)?'tidyish-sync-diagnostics:v1:'+encodeURIComponent(JSON.stringify([project||'legacy',state.house,user.id])):'';
}
function diagnosticHistory(key){
 if(!key)return [];
 if(diagnosticMemory.has(key))return diagnosticMemory.get(key);
 let rows=[];try{const data=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(data))rows=data.filter(r=>r&&diagnosticStages.includes(r.stage)&&Object.hasOwn(diagnosticReasons,r.reason)&&Number.isFinite(r.at)&&Number.isInteger(r.count)&&r.count>0&&typeof r.pending==='boolean').map(r=>({stage:r.stage,reason:r.reason,at:r.at,count:r.count,pending:r.pending})).slice(0,10);}catch{}
 diagnosticMemory.set(key,rows);return rows;
}
function diagnosticBody(r){return '<p><strong>'+esc(r.stage)+'</strong></p><p>'+esc(diagnosticReasons[r.reason])+'</p><p class="small">'+esc(new Date(r.at).toLocaleString('en-GB'))+' · '+r.count+' occurrence'+(r.count===1?'':'s')+'</p><p>'+ (r.pending?'Local changes remain saved and are waiting to sync.':'No pending local changes were detected.')+'</p><p class="small">Reported category, not a confirmed cause. Credentials and raw error details are excluded.</p>';}
function showPendingDiagnostic(){
 if(!pendingDiagnostic)return;
 if(pendingDiagnostic.key!==diagnosticScope()){pendingDiagnostic=null;return;}
 if(document.hidden||U.editing()||typeof U.dialog!=='function')return;
 const r=pendingDiagnostic.row;pendingDiagnostic=null;U.dialog('Sync diagnostic',diagnosticBody(r)+'<p>Close to continue. See Sync error history in household settings.</p>');
}
function recordSyncDiagnostic(error){
 const key=diagnosticScope();if(!key)return;
 const msg=String(error?.cause?.message||error?.message||'');
 if(/sync resumes when editing is closed|syncing newest task changes/i.test(msg))return;
 const stage=diagnosticStages.includes(error?.syncStage)?error.syncStage:'sync';
 const reason=/failed to fetch|network|timeout|timed out|offline|load failed|connection/i.test(msg)?'network':/account|household changed|permission|auth|token|session|access denied/i.test(msg)?'account':/quota|storage|indexeddb/i.test(msg)?'storage':/conflict|revision|stale|overlap/i.test(msg)?'conflict':'other';
 const rows=diagnosticHistory(key),old=rows.find(r=>r.stage===stage&&r.reason===reason);
 const row={stage,reason,at:Date.now(),count:(old?.count||0)+1,pending:typeof error?.syncPending==='boolean'?error.syncPending:hasPendingChanges()};
 const next=[row,...rows.filter(r=>r!==old)].slice(0,10);diagnosticMemory.set(key,next);
 try{localStorage.setItem(key,JSON.stringify(next));}catch{}
 if(!old){pendingDiagnostic={key,row};showPendingDiagnostic();}
}
function syncDiagnosticsPanel(){const key=diagnosticScope();if(!key)return '';const rows=diagnosticHistory(key);return card(detail('Sync error history',rows.length?rows.map(r=>'<div class="card">'+diagnosticBody(r)+'</div>').join(''):'<p class="small">No sync errors recorded in this browser.</p>'));}
function statusChanged(message,isError=false){status=message;statusError=isError;U.onSyncStatus();}
// Refreshes and repeated sign-in notifications are not account switches.
// Keep the current transfer generation for the same authenticated user.
function authSessionChanged(_event,next){
 const previous=session?.user?.id||'',current=next?.user?.id||'';
 session=next;
 if(previous===current)return;
 closePrivateGiftDialog();
 const changedGeneration=++generation;
 // Lists and invitations belong to the previous authenticated identity.
 houses=[];members=[];newMembers=[];people=[];invite='';
 clearTimeout(timer);timer=null;clearTimeout(retryTimer);retryTimer=null;
 retryAttempt=0;retryDeferred=false;pendingNotice=false;remoteReadPending=false;
 setTimeout(()=>{
  if(generation!==changedGeneration||(session?.user?.id||'')!==current)return;
  stopListening();
  statusChanged(current?'Signed in as '+(session.user.email||'your account')+'. Choose a household.':'Signed out. Your saved board remains in this browser.');
  if(current){listenForHouseholdChanges();if(U.getBoard().features.browserSync?.account===current)queue({remote:true});}
 },0);
}

async function init(){if(client)return client;if(location.protocol==='file:')throw Error('Household sign-in needs the local HTTP preview or an HTTPS website. Open the supplied local preview.');if(loading)return loading;loading=(async()=>{const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');client=createClient(SUPABASE_URL,PUBLIC_KEY,{auth:{storageKey:AUTH_KEY,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit'}});const {data,error}=await client.auth.getSession();if(error)throw error;session=data.session;client.auth.onAuthStateChange(authSessionChanged);if(session){statusChanged('Signed in as '+session.user.email+'.');listenForHouseholdChanges();const startupGeneration=generation,startupAccount=session.user.id;setTimeout(()=>{if(generation!==startupGeneration||session?.user?.id!==startupAccount)return;if(U.getBoard().features.browserSync?.account===startupAccount)queue({remote:true});if(project&&window.TidyHouseholdTransfer)refreshHouses().then(()=>U.onSyncStatus()).catch(e=>statusChanged(e.message,true));},0);}return client;})();try{return await loading;}catch(e){client=null;loading=null;throw e;}}
async function verified(){const db=await init(),g=generation,{data,error}=await db.auth.getUser();if(error)throw error;if(!data.user)throw Error('Sign in with your own email first.');if(generation!==g||session?.user?.id!==data.user.id)throw Error('Account changed while verifying sign-in.');session={...session,user:data.user};return data.user;}
function rpcFailure(error,missingMessage){
 const wrapped=Error(error?.code==='PGRST202'?missingMessage:error?.message||String(error||'Household request failed.'));
 if(error&&typeof error==='object'){
  if(error.code!==undefined)wrapped.code=error.code;
  if(error.status!==undefined)wrapped.status=error.status;
  if(error.statusCode!==undefined)wrapped.statusCode=error.statusCode;
  wrapped.cause=error;
 }
 return wrapped;
}
async function call(action,extra={}){const db=await init();await verified();const {data,error}=await db.rpc('mission_house_sharing',{action,...extra});if(error)throw rpcFailure(error,'Household sharing is not installed in this Supabase project. The saved board is unchanged.');return data;}
async function callNew(action,extra={}){
 const db=await init();await verified();
 const {data,error}=await db.rpc('tidyish_household_v2',{action,...extra});
 if(error)throw rpcFailure(error,'New households need the supplied additive Supabase SQL installed first. Nothing has been uploaded.');
 return data;
}
// Authenticate once per transfer; each small request is checked by the database.
function boundedRpc(db,user){
 return async args=>{const {data,error}=await db.rpc('tidyish_transfer_v1',args);if(error)throw rpcFailure(error,'The bounded household transfer is not installed. No data was replaced.');return data;};
}
async function boundedRead(house,user){
 const db=await init(),g=generation,guard=()=>{if(session?.user?.id!==user.id||generation!==g)throw Error('Account changed during transfer. No device data replaced.');};
 return window.TidyHouseholdTransfer.read(boundedRpc(db,user),house,guard);
}
async function boundedWrite(remote,payload,kind,operation,check){
 const db=await init(),g=generation,guard=()=>{if(session?.user?.id!==remote.account||generation!==g)throw Error('Account changed during transfer.');check?.();};
 return window.TidyHouseholdTransfer.write(boundedRpc(db,{id:remote.account}),{house:remote.house,revision:remote.revision,epoch:remote.restoreEpoch??0,payload,kind,operation},guard,(done,total)=>{if(kind==='restore')statusChanged('Uploading saved data: '+done+' of '+total+' parts.');});
}
async function refreshHouses(){
 const user=await verified();
 if(project){
  const fresh=await callNew('list');
  houses=(fresh.houses||[]).map(h=>({...h,kind:'v2'}));
  newMembers=fresh.members||[];
  if(!canManageHouse(houses.find(h=>h.id===U.getBoard().features.browserSync?.house),user))invite='';
  return houses;
 }
 let old={houses:[],members:[]};
 try{old=await call('list');}catch(err){if(err.message&&!/not installed|Could not find the function/i.test(err.message))throw err;}
 members=old.members||[];houses=old.houses||[];
 if(!houses.some(h=>h.id===user.id))houses.push({id:user.id,label:'My old house'});
 try{const fresh=await callNew('list');newMembers=fresh.members||[];houses.push(...(fresh.houses||[]).map(h=>({...h,kind:'v2'})));}
 catch(err){newMembers=[];if(!/New households need|Could not find the function/i.test(err.message))throw err;}
 return houses;
}
async function load(house){
 const db=await init(),user=await verified();try{if(!project||!window.TidyHouseholdTransfer||!houses.some(h=>h.id===house))await refreshHouses();}catch(err){throw stageError('household/member list refresh',err);}
 const entry=houses.find(h=>h.id===house);if(!entry)throw Error('This account cannot access that household.');
 try{
  if(entry.kind==='v2'){
   const data=project&&window.TidyHouseholdTransfer?await boundedRead(house,user):await callNew('read',{p_house_id:house});S.validateRaw(data.payload);
   return {house,account:user.id,payload:data.payload,revision:data.revision,restoreEpoch:data.restoreEpoch,restoreOperation:data.restoreOperation};
  }
  const {data,error}=await db.from('mission_boards').select('payload,revision').eq('user_id',house).maybeSingle();if(error)throw error;
  if(!data&&house!==user.id)throw Error('This household has no available board. Ask its owner to open it first.');
  const payload=data?.payload||{tasks:[],side:[],rooms:[],wins:[],settings:[],householdPeople:[]};S.validateRaw(payload);
  return {house,account:user.id,payload,revision:data?.revision||0};
 }catch(err){throw stageError('shared board read',err);}
}
function updatePeople(payload,account,house){const map=new Map((payload.householdPeople||[]).filter(p=>p.id!=='local-device').map(p=>[p.id,{id:p.id,name:p.name||p.displayName||p.email||'Household member'}]));map.set(account,{id:account,name:map.get(account)?.name||session?.user.email||'Me'});if(!map.has(house))map.set(house,{id:house,name:'Household owner'});if(house===account)members.forEach(p=>{if(!map.has(p.id))map.set(p.id,{id:p.id,name:p.email||'Household member'})});const entry=houses.find(h=>h.id===house);
 if(entry?.kind==='v2'){
  map.delete(house);
  if(entry.ownerId&&!map.has(entry.ownerId))map.set(entry.ownerId,{id:entry.ownerId,name:'Household owner'});
  for(const m of newMembers.filter(m=>m.houseId===house))map.set(m.id,{id:m.id,name:m.email||'Household member'});
  const allowed=new Set([account,entry.ownerId,...newMembers.filter(m=>m.houseId===house).map(m=>m.id)]);
  people=[...map.values()].filter(p=>allowed.has(p.id));
 }else{
  const allowed=new Set([account,house,...(house===account?members.map(p=>p.id):[])]);
  people=[...map.values()].filter(p=>allowed.has(p.id));
 }}
function canManageHouse(h,user){return !!h&&!!user&&(h.ownerId===user.id||h.isAdmin===true);}
function householdMemberRows(h,user,disabled=''){
 const owner=h.ownerId===user.id,manage=canManageHouse(h,user);
 return newMembers.filter(m=>m.houseId===h.id).map(m=>{
  const role=m.id===h.ownerId?'Owner':m.isAdmin===true?'Admin':'Member';
  const changeRole=owner&&m.id!==h.ownerId?btn(m.isAdmin===true?'Remove admin':'Make admin',m.isAdmin===true?'house-revoke-admin':'house-grant-admin',m.id,'ghost',disabled):'';
  const remove=manage&&m.id!==h.ownerId&&(owner||m.isAdmin!==true)?btn('Remove access','house-remove',m.id,'ghost',disabled):'';
  return '<div class="card"><strong>'+esc(m.email||'Household member')+'</strong><p class="small">'+role+'</p><div class="row">'+changeRole+remove+'</div></div>';
 }).join('');
}
function simplePanel(board,state,user){
 const connected=connectedToAccount(state,user)&&state.simpleSyncVersion===1,house=houses.find(h=>h.id===state?.house)||houses[0],owner=!!user&&house?.ownerId===user.id,manage=canManageHouse(house,user),disabled=busy?'disabled':'';
 const signIn=user?'<p class="small">'+esc(user.email)+'</p>'+btn('Sign out','house-signout','','ghost',disabled):`<form id="house-signin">${field('Email','email','','email','required autocomplete="email"')}${field('Password','password','','password','required autocomplete="current-password"')}<button ${disabled}>Sign in</button></form>`;
 let controls='';
 if(user){
  if(houses.length>1)controls='<p class="small">Choose one of your existing households to preview. No household data was removed.</p><form id="house-select">'+U.select('Household','house',houses.map(h=>[h.id,h.label||'Your household']),house?.id||'')+'<button '+disabled+'>Preview household</button></form>';
  else if(house){
   controls=`<p><strong>${esc(house.label||'Your household')}</strong></p>${connected?btn(approved(state)?'Sync now':'Enable sync','house-sync','','wide',disabled)+btn('Download latest household','house-simple-open','','ghost wide',disabled):btn('Open shared household','house-simple-open','','wide',disabled)}`;
   if(owner)controls+=detail('Set up or restore your saved data','<p class="small">Use your latest phone or its backup once. This replaces the cloud copy, not your saved phone data.</p>'+btn('Use data on this phone','house-simple-upload','','wide',disabled)+btn('Use a backup file','house-simple-file','','ghost wide',disabled),!connected);
   if(connected)controls+=detail('Household members', '<p class="small">Your role: '+(owner?'Owner':manage?'Admin':'Member')+'. '+(owner?'Choose who can manage invitations, ordinary members and the household name.':manage?'You can manage invitations and ordinary members. Only the owner can change admin privileges.':'Only the owner and admins can manage this household.')+'</p>'+householdMemberRows(house,user,disabled)+(manage?btn('Rename household','house-rename','','ghost wide',disabled)+btn('Create invitation link','house-invite','','wide',disabled)+btn('Cancel unused invite','house-cancel-invite','','ghost wide',disabled)+(invite?`<label class="field">Invitation link<input id="house-invite-link" readonly value="${esc(inviteLink(invite))}"></label>${btn('Copy invitation link','house-copy-invite','','ghost')}`:''):''),true);
  }else controls='<p>No shared household connected. If you are joining Andy or Kayleigh, use their invitation.</p>'+btn('Refresh connection','house-refresh','','ghost',disabled);
  controls+=detail('Join a household',`<form id="house-join">${field('Invitation code','code',pendingInvite,'text','required autocomplete="off"')}<button ${disabled}>Join household</button></form>`,!!pendingInvite);
 }
 return card('<h2>Household sync</h2><p role="status" class="small">'+esc(displayStatus())+'</p>'+signIn+(busy?'<p class="gold small">Working…</p>':'')+controls+(user?btn('Refresh connection','house-refresh','','ghost',disabled):'')+btn('Transfer safety copies','house-recovery-copies','','ghost wide',disabled))+syncDiagnosticsPanel();
}
function panel(){
 try{U.assertReadableBoard?.();}catch(e){return card('<h2>Household connection paused</h2><p class="error">'+esc(e.message)+'</p>'+btn('Open Backup settings','house-storage-recovery','','ghost'));}
 const board=U.getBoard(),state=board.features.browserSync,user=session?.user;
 if(project&&window.TidyHouseholdTransfer)return simplePanel(board,state,user);
 const savedName=String(board.features.householdName||'').trim();
 const options=houses.map(h=>[h.id,h.id===state?.house&&savedName?savedName:h.label]);
 const connected=connectedToAccount(state,user);
 const ownerSelected=houses.find(h=>h.id===state?.house)?.ownerId;
 const selectedHouse=houses.find(h=>h.id===state?.house);
 const canInvite=connected&&(!project||canManageHouse(selectedHouse,user));
 const canRename=connected&&(!project||canManageHouse(selectedHouse,user));
 const setupHelp=project&&!connected&&houses.length===0?card(`<h3>Connect your saved data</h3><p class="small">Restoring a backup saves it on this device. It does not reconnect an old household. ${user?'Create your shared household from the data currently saved here, or restore a backup into an existing household.':'Sign in above to create your shared household from saved data.'}</p>${user?btn('Create shared household from saved data','house-connect-local','','',busy?'disabled':''):''}`):'';
 const signInFields=project?field('Password','password','','password','required autocomplete="current-password"'):'';
 const signInLabel=project?'Sign in':'Send sign-in link';
 const signInHelp=project?'Use the password set for your approved account.':'Open the newest email link in this browser. The local preview address must be permitted in Supabase’s redirect URLs.';
 return card(`<h2>Connected household</h2><p class="small" role="status">${esc(displayStatus())}</p>${busy?'<p class="gold small">Working…</p>':''}${!user?`${pendingInvite?'<p class="small">Household invitation received. Sign in first; joining is a separate choice.</p>':''}<form id="house-signin">${field('Email used for your household','email','','email','required autocomplete="email"')}${signInFields}<button ${busy?'disabled':''}>${signInLabel}</button></form><p class="small">${signInHelp}</p>`:`<p class="small">${esc(user.email)}</p>`}<div class="row">${btn('Refresh households','house-refresh','','',busy?'disabled':'')}${user?btn('Sign out','house-signout','','ghost',busy?'disabled':''):''}</div>${houses.length?`<form id="house-select">${U.select('Household','house',options,state?.house||user?.id)}<button ${busy?'disabled':''}>Preview household</button></form>`:''}${setupHelp}${project&&user&&Restore?card('<h3>Restore into an existing household</h3><p class="small">Choose a backup file and an owned household. Merge missing records or replace the shared board without changing its members or invitations.</p>'+btn('Restore backup to existing household','house-restore-backup','','wide',busy?'disabled':'')+(connected?btn('Open latest household','house-open-latest','','ghost wide',busy?'disabled':''):'')):''}${Recovery&&window.indexedDB?btn('Transfer safety copies','house-recovery-copies','','ghost wide'):''}${state&&!matchesProject(state)?'<p class="small">Your previous household is saved in this browser. Choose an existing household to sync here.</p>':''}${state&&matchesProject(state)&&(!project||connected)?`<div class="row spread"><span class="small">Connected: ${esc(savedName||houses.find(h=>h.id===state.house)?.label||state.house)}</span>${canRename?btn('Rename household','house-rename','','ghost',busy?'disabled':''):''}</div>${!approved(state)?'<p class="small">Automatic uploads are paused until you explicitly enable sync for this household.</p>':''}${btn(approved(state)?'Refresh now':'Enable sync for this household','house-sync','','',busy?'disabled':'')}`:''}${user&&houses.length===0?card(`<h3>Start your shared household</h3><p class="small">Create the household that syncs your devices. Once it exists, share it with Andy or join an existing household by invitation.</p>${btn('Create shared household','house-fresh','','',busy?'disabled':'')}`):''}${user?detail('Share or join a house',`${canInvite?`<div class="row">${btn('Create invitation link','house-invite')}${btn('Cancel unused invite','house-cancel-invite','','ghost')}</div>`:'<p class="small">Connect your own household before creating an invitation link.</p>'}${invite&&canInvite?`<p class="gold">Invitation code: ${esc(invite)}</p><label class="field">Invitation link<input id="house-invite-link" type="text" readonly value="${esc(inviteLink(invite))}" aria-label="Invitation link"></label>${btn('Copy invitation link','house-copy-invite','','ghost')}<p class="small">Share privately. The recipient must sign in and choose Join household.</p>`:''}${pendingInvite?'<p class="small">Invitation ready. Joining will let you preview the shared household before opening it.</p>':''}<form id="house-join">${field('Invitation code','code',pendingInvite,'text','required autocomplete="off"')}<button ${busy?'disabled':''}>Join household</button></form>${(state?.kind==='v2'?newMembers.filter(m=>m.houseId===state.house):members).length?'<h3>Members of selected household</h3>'+(state?.kind==='v2'?newMembers.filter(m=>m.houseId===state.house):members).map(p=>`<p class="small">${esc(p.email)} ${btn('Remove access','house-remove',p.id,'ghost')}</p>`).join(''):''}`,!!pendingInvite||!!invite||!!(project&&canInvite)):''}`)+syncDiagnosticsPanel();
}
async function run(work){if(busy)return;busy=true;U.onSyncStatus();try{return await work();}catch(e){statusChanged(e.message,true);if(e.syncStage||syncAttemptActive)recordSyncDiagnostic(e);if(!isRetryableSyncError(e)||retryAttempt===0)U.notice(e.message);throw e;}finally{busy=false;U.onSyncStatus();if(pendingNotice&&!syncAttemptActive){pendingNotice=false;queue();}}}
function cacheKey(account,house,scope=project){return 'tidyish-html-v023-house:'+(scope?scope+':':'')+account+'/'+house;}
function approvalKey(state){return 'tidyish-html-v023-sync-approved:'+(state.project?state.project+':':'')+state.account+'/'+state.house;}
function readHouseCache(key){const raw=localStorage.getItem(key);return raw?(storageCodec?.decode?storageCodec.decode(raw):JSON.parse(raw)):null;}
function writeHouseCache(key,board){localStorage.setItem(key,storageCodec?.encode?storageCodec.encode(board):JSON.stringify(board));}
function encodeHouseCopy(board){return storageCodec?.encode?storageCodec.encode(board):JSON.stringify(board);}
async function recoveryCopies(){
 if(!Recovery||!window.indexedDB)throw Error('Recovery storage is unavailable.');
 const prefix=U.storageKey+'-before-';
 const keys=(await Recovery.keys(window.indexedDB)).filter(k=>typeof k==='string'&&k.startsWith(prefix)&&!k.endsWith('-capacity')).sort().reverse();
 U.dialog('Transfer safety copies','<p>These copies remain on this device. Download a copy before clearing browser data.</p>'+keys.map(k=>'<div class="row spread"><small>'+esc(k.slice(prefix.length))+'</small>'+btn('Download','house-download-recovery',k,'ghost')+'</div>').join('')+(!keys.length?'<p>No copies in recovery storage.</p>':'')+btn('Move older safety copies to recovery storage','house-relocate-safety','','wide ghost'));
}
async function downloadRecovery(key){
 if(!key.startsWith(U.storageKey+'-before-'))throw Error('Unknown safety copy.');
 const raw=await Recovery.get(window.indexedDB,key);if(typeof raw!=='string')throw Error('Safety copy unavailable.');
 const copy=storageCodec?.decode?storageCodec.decode(raw):JSON.parse(raw);
 M.normalize(copy);delete copy.features.browserSync;delete copy.features.connectedHouse;delete copy.features.householdSync;delete copy.features.seasonalSharedHouse;delete copy.sharedSnapshot;
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(copy,null,2)],{type:'application/json'}));a.href=url;a.download='Tidy-ish-recovery-'+key.slice((U.storageKey+'-before-').length)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function relocateSafety(){
 U.confirmDialog('Move older safety copies?','Move only previous transfer backups into recovery storage on this device. Each copy is read back and verified before its original storage entry is removed. Your current board, account, and existing household data stay unchanged.',async()=>{
  U.assertReadableBoard?.();const count=await Recovery.relocate(localStorage,window.indexedDB,U.storageKey);U.closeDialog(true);U.notice(count+' safety copies moved. Open Transfer safety copies to download them.');return true;
 },'Move copies');
}

// A previously saved browserSync state alone must never auto-enable cloud writes.
function approved(state){if(!state?.account||!state?.house||!matchesProject(state)||(project&&window.TidyHouseholdTransfer&&state.simpleSyncVersion!==1))return false;try{return localStorage.getItem(approvalKey(state))==='yes';}catch{return false;}}
function hasPendingChanges(board=U.getBoard(),state=board.features.browserSync){if(!state)return false;if((state.pendingUndos||[]).length)return true;try{return !S.equal(S.outgoing(board,state),state.base||{});}catch{return true;}}
function displayStatus(){
 const board=U.getBoard(),state=board.features.browserSync;
 if(!state||!approved(state)||busy||statusError)return status;
 if(hasPendingChanges(board,state))return navigator.onLine?'Saved in this browser. Waiting to sync with the household.':'Saved in this browser. Waiting for an internet connection to sync.';
 return status==='Not connected. Changes are saved in this browser.'?'No local changes waiting to sync.':status;
}
function stageError(stage,error){const pending=hasPendingChanges(),wrapped=Error(`Sync error: ${stage} failed.${pending?' Your local changes remain saved in this browser.':' No local changes were sent.'} ${error?.message||String(error)}`);if(error&&typeof error==='object')wrapped.cause=error;wrapped.syncStage=stage;wrapped.syncPending=pending;return wrapped;}
function approve(state){if(!state?.account||!state?.house||!matchesProject(state)||(project&&window.TidyHouseholdTransfer&&state.simpleSyncVersion!==1))throw Error('Choose a household from this project before enabling sync.');localStorage.setItem(approvalKey(state),'yes');}
async function preview(house){U.assertReadableBoard?.();const remote=await load(house),current=U.getBoard(),state=current.features.browserSync;if(project&&window.TidyHouseholdTransfer)return reviewOpenLatest(remote);if(remote.restoreEpoch>0)return reviewOpenLatest(remote);const incoming=S.importRaw(remote.payload);updatePeople(remote.payload,remote.account,house);let chosen=current,mode='merge';const same=state?.account===remote.account&&state.house===house&&matchesProject(state);if(!same&&(project||state||houses.find(h=>h.id===house)?.kind==='v2')){const saved=readHouseCache(cacheKey(remote.account,house));chosen=saved?M.normalize(saved):incoming;mode='switch';}const added=incoming.tasks.filter(t=>!chosen.tasks.some(x=>x.id===t.id)).length;const title=incoming.features.householdName||houses.find(h=>h.id===house)?.label||'Household';U.dialog('Connect household',`<h3>${esc(title)}</h3><p>${incoming.rooms.length} rooms · ${incoming.tasks.length} task families · ${incoming.features.laundry.filter(l=>l.step).length} active laundry loads.</p><p class="small">${mode==='switch'?'Your current household is kept in a separate browser copy. This opens the selected household.':`${added} household task families will be added. Your local tasks, timers, attachments and progress are kept. The newest saved changes sync automatically; existing history is preserved.`}</p><p class="small">${incoming.tasks.filter(M.repeat).length} existing recurring families are preserved. Calendar and Schedule editing remain for later.</p>`,async()=>{if(busy)throw Error('Wait for the current operation to finish.');U.assertReadableBoard?.();const latest=U.getBoard(),old=latest.features.browserSync;if(old)writeHouseCache(cacheKey(old.account,old.house,old.project||null),latest);else writeHouseCache(U.storageKey+'-before-connection-'+new Date().toISOString(),latest);let next=mode==='switch'?M.clone(chosen):M.merge(latest,incoming);if(mode==='switch'&&chosen.features.browserSync?.account===remote.account&&chosen.features.browserSync.house===house&&matchesProject(chosen.features.browserSync)&&(chosen.features.browserSync.restoreEpoch??0)===(remote.restoreEpoch??0)){/* Preserve the cached merge base and pending changes. */}else next.features.browserSync={account:remote.account,house,kind:houses.find(h=>h.id===house)?.kind||'legacy',...(project?{project}:{}),base:M.clone(remote.payload),native:S.snapshot(incoming),restoreEpoch:remote.restoreEpoch??0,initial:true,hidden:[],choices:{},conflicts:[],retired:[]};next.features.connectedHouse=house;await U.acceptSync(next);approve(next.features.browserSync);generation++;invite='';listenForHouseholdChanges();conflicts=[];U.closeDialog(true);statusChanged('Household connected. Synchronising saved changes.');queue();},{saveLabel:'Connect this household'});}
/* Realtime is only a tiny "board changed" signal, never a task payload.
   Public topic contains a random household UUID. Board reads and writes still use
   the authenticated/RLS-checked RPCs. A manual Refresh remains for missed signals. */
function stopListening(){
 const old=liveChannel;liveChannel=null;liveHouseKey='';liveSubscribed=false;
 if(old&&client)Promise.resolve(client.removeChannel(old)).catch(()=>{});
}
function listenForHouseholdChanges(){
 const state=U.getBoard().features.browserSync;
 if(!client||!session?.user||!approved(state)||state.account!==session.user.id||!navigator.onLine){stopListening();return;}
 const target=state.account+'/'+state.house;
 if(liveChannel&&liveHouseKey===target)return;
 stopListening();
 const channel=client.channel('tidyish-house-v2-change:'+state.house,{config:{broadcast:{self:false}}});
 liveChannel=channel;liveHouseKey=target;
 const changed=house=>{
  const current=U.getBoard().features.browserSync;
  if(liveChannel!==channel||current?.house!==state.house||house!==state.house)return;
  if(project&&window.TidyHouseholdTransfer)remoteReadPending=true;if(busy){pendingNotice=true;return;}
  queue();
 };
 if(project){
  channel.on('postgres_changes',{
   event:'UPDATE',schema:'public',table:'tidyish_household_revisions',filter:'household_id=eq.'+state.house
  }, message=>changed(message.new?.household_id));
 }else{
  channel.on('broadcast',{event:'board-changed'},message=>changed(message?.payload?.house));
 }
 channel.subscribe(kind=>{
  if(liveChannel!==channel)return;
  if(kind==='SUBSCRIBED'){
   liveSubscribed=true;
   // One fetch on connection also catches edits made while this phone was asleep.
   if(!document.hidden)queue({remote:true});
  }else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(kind)){
   liveSubscribed=false;
  }
 });
}
function announceSavedHousehold(house){
 // Signal only after an actual successful database write. Never send task data.
 if(project||!liveSubscribed||!liveChannel||U.getBoard().features.browserSync?.house!==house)return;
 Promise.resolve(liveChannel.send({type:'broadcast',event:'board-changed',payload:{house}})).catch(()=>{});
}
function syncTarget(state=U.getBoard().features.browserSync){return state?.account&&state?.house?`${state.account}\u0000${state.house}`:'';}
function alignRetryTarget(state){const target=syncTarget(state);if(target!==retryTarget){clearTimeout(retryTimer);retryTimer=null;retryAttempt=0;retryDeferred=false;retryTarget=target;}return target;}
function isAuthenticationOrPermissionFailure(error){
 const seen=new Set();for(let current=error;current&&!seen.has(current);current=current.cause){seen.add(current);const statusCode=Number(current.status??current.statusCode);if([401,403].includes(statusCode))return true;const code=String(current.code||'');if(/^(?:PGRST301|42501|28[A-Z0-9]{3})$/i.test(code))return true;}return false;
}
function isRetryableSyncError(error){
 if(isAuthenticationOrPermissionFailure(error))return false;
 const seen=new Set();for(let current=error;current&&!seen.has(current);current=current.cause){seen.add(current);const statusCode=Number(current.status??current.statusCode);if([408,425,429,500,502,503,504].includes(statusCode))return true;const code=String(current.code||'');if(/^E(?:CONN|HOST|NET|TIMEDOUT|PIPE)/i.test(code))return true;const message=String(current.message||current);if(/another device is updating this house|failed to fetch|networkerror|network request failed|load failed|connection (?:reset|refused|closed)|timed?\s*out|timeout/i.test(message))return true;}return false;
}
function scheduleSyncRetry(state,error,expectedGeneration){
 const target=alignRetryTarget(state),current=U.getBoard().features.browserSync;if(!target||!approved(state)||generation!==expectedGeneration||syncTarget(current)!==target)return;
 if(!isRetryableSyncError(error)){retryAttempt=0;retryDeferred=false;return;}
 if(retryTimer)return;
 if(retryAttempt>=syncRetryDelays.length){retryDeferred=false;const pending=hasPendingChanges();statusChanged(`${error?.message||'Household sync failed.'} Automatic retries stopped after ${syncRetryDelays.length} attempts.${pending?' Pending changes remain saved in this browser; use Refresh now to retry.':' Use Refresh now to check again.'}`,true);return;}
 const delay=syncRetryDelays[retryAttempt];
 retryTimer=setTimeout(()=>{retryTimer=null;const latest=U.getBoard().features.browserSync;if(syncTarget(latest)!==target||!approved(latest))return;if(generation!==expectedGeneration){if(session?.user?.id===latest.account){retryDeferred=true;queue({immediate:true});}return;}if(!navigator.onLine){retryDeferred=true;statusChanged('Saved in this browser. Waiting for an internet connection to sync.');return;}if(U.editing()){retryDeferred=true;statusChanged('Saved locally. Sync resumes when editing is closed.');return;}if(busy){retryDeferred=true;pendingNotice=true;statusChanged('Saved locally. Sync resumes after the current operation.');return;}retryDeferred=false;return sync({fromRetry:true}).catch(()=>{});},delay);
 statusChanged(`${error?.message||'Household sync failed.'} Retrying in ${Math.ceil(delay/1000)} seconds.`,true);
}
function queue({immediate=false,remote=false}={}){
 clearTimeout(timer);timer=null;const state=U.getBoard().features.browserSync;alignRetryTarget(state);
 if(!approved(state))return;
 if(project&&window.TidyHouseholdTransfer){
  if(remote)remoteReadPending=true;
  if(!remoteReadPending&&!hasPendingChanges(U.getBoard(),state)&&!retryDeferred)return;
  if(U.editing())return;
 }
 if(!retryTimer&&retryAttempt>=syncRetryDelays.length&&!retryDeferred)return;
 if(hasPendingChanges(U.getBoard(),state))statusChanged(navigator.onLine?'Saved in this browser. Waiting to sync with the household.':'Saved in this browser. Waiting for an internet connection to sync.');
 listenForHouseholdChanges();
 if(busy){pendingNotice=true;return;}
 if(retryTimer)return;
 timer=setTimeout(()=>{timer=null;return sync({fromQueue:true}).catch(()=>{});},immediate?0:900);
}
const reconcile=S.reconcile;
// Every remote deletion must be traceable to a locally removed row from the
// previously seen base. This detects accidental truncation by a new serializer.
function protectRemoteRows(remote,payload,state,local){
 const validPendingUndo=undo=>{
  if(!Array.isArray(undo?.winIds)||!undo.winIds.length||undo.winIds.some(id=>typeof id!=='string'||!id.trim()||id.trim()!==id)||new Set(undo.winIds).size!==undo.winIds.length)return false;
  if(!Array.isArray(undo.taskIds)||!undo.taskIds.length||undo.taskIds.some(id=>typeof id!=='string'||!id.trim()||id.trim()!==id)||new Set(undo.taskIds).size!==undo.taskIds.length)return false;
  if(!Array.isArray(undo.rows)||!undo.rows.length||!Array.isArray(undo.settingIds))return false;
  const winIds=new Set(undo.winIds),taskIds=new Set(undo.taskIds),rowIds=new Set(undo.rows.map(row=>row?.id));
  if(rowIds.size!==undo.rows.length||rowIds.size!==taskIds.size||undo.taskIds.some(id=>!rowIds.has(id)))return false;
  if(undo.rows.some(row=>{
   if(!row||typeof row.id!=='string'||(row.completionUndo?.winId&&winIds.has(row.completionUndo.winId)))return true;
   if(row.htmlCompletionIds!=null&&(!Array.isArray(row.htmlCompletionIds)||row.htmlCompletionIds.some(id=>winIds.has(id))))return true;
   return false;
  }))return false;
  if(new Set(undo.settingIds).size!==undo.settingIds.length||undo.settingIds.some(id=>typeof id!=='string'||!id.startsWith('tidy-timing:')||!id.slice(12).trim()))return false;
  const baselineWins=new Set((state.base?.wins||[]).map(row=>row.id));
  return !undo.winIds.some(id=>baselineWins.has(id));
 };
 const pendingUndoAllows=(collection,row)=>{
  for(const undo of state.pendingUndos||[]){
   if(!validPendingUndo(undo))continue;
   const winIds=new Set(undo.winIds),taskIds=new Set(undo.taskIds);
   if(collection==='wins'&&winIds.has(row.id)&&(taskIds.has(row.taskId)||taskIds.has(row.rootTaskId)))return true;
   if(collection!=='settings'||!undo.settingIds.includes(row.id)||row.id!=='tidy-timing:'+row.timing?.id)continue;
   const completionIds=row.timing?.completionWinIds;
   if(!Array.isArray(completionIds)||!completionIds.length||completionIds.some(id=>!winIds.has(id)))continue;
   const localTaskIds=new Set();
   for(const task of local.tasks||[]){
    if(taskIds.has(task.id)||taskIds.has(task._sharedId))localTaskIds.add(task.id);
    for(const child of task.children||[])if(taskIds.has(child.id)||taskIds.has(child._sharedId))localTaskIds.add(child.id);
   }
   if(localTaskIds.has(row.timing.taskId))return true;
  }
  return false;
 };
 for(const collection of S.collections){
  const oldRows=remote[collection]||[],nextIds=new Set((payload[collection]||[]).map(r=>r.id));
  const known=new Set((state.base?.[collection]||[]).map(r=>r.id));
  const current=new Set((S.project(local,state.base,state.account)[collection]||[]).map(r=>r.id));
  for(const row of oldRows){
   if(nextIds.has(row.id))continue;
   if(!known.has(row.id)&&!current.has(row.id)&&pendingUndoAllows(collection,row))continue;
   if(!known.has(row.id)||current.has(row.id))throw Error('Safety stop: shared '+collection+' record '+row.id+' would disappear without a confirmed local deletion. Nothing was uploaded.');
  }
 }
}
function localSnapshot(b){const out=M.clone(b);delete out.features.browserSync;return out;}

async function sync({fromRetry=false,fromQueue=false}={}){
 const initial=U.getBoard().features.browserSync;if(busy){pendingNotice=true;return;}if(U.editing()||!navigator.onLine)return;if(!approved(initial))return;
 if(fromQueue&&retryAttempt>=syncRetryDelays.length&&!retryDeferred)return;
 if(!fromRetry&&!fromQueue&&retryAttempt>=syncRetryDelays.length)retryAttempt=0;
 if(fromRetry||(fromQueue&&retryDeferred))retryAttempt=Math.min(retryAttempt+1,syncRetryDelays.length);
 retryDeferred=false;
 const target=alignRetryTarget(initial),retryGeneration=generation;clearTimeout(timer);timer=null;clearTimeout(retryTimer);retryTimer=null;syncAttemptActive=true;
 try{return await run(async()=>{
  const user=await verified();
  if(user.id!==initial.account)throw Error('This browser board belongs to a different account. Its saved work is preserved. Choose the matching household.');
  const runGeneration=generation,snapshot=M.clone(U.getBoard()),state=snapshot.features.browserSync;
  remoteSave=false;remoteReadPending=false;listenForHouseholdChanges();statusChanged('Syncing household…');
  const result=await S.synchronize(snapshot,load,async(remote,payload,account)=>{
   const check=await verified();
   if(check.id!==account||generation!==runGeneration)throw Error('Account changed before saving.');
   U.assertReadableBoard?.();
   protectRemoteRows(remote.payload,payload,state,snapshot);
   try{
    if(state.kind==='v2'){
     const answer=project&&window.TidyHouseholdTransfer&&JSON.stringify(payload).length>96000
      ?await boundedWrite(remote,payload,'save',crypto.randomUUID(),()=>{if(U.getBoard().features.browserSync?.house!==state.house)throw Error('Household changed during upload.');})
      :await callNew('save',{p_house_id:state.house,expected_revision:remote.revision,new_payload:payload,...(remote.restoreEpoch!==undefined?{invite_code:String(state.restoreEpoch??0)}:{})});
     remoteSave=answer.saved===true;return remoteSave;
    }
    const own=state.house===account,{data,error}=await client.rpc(own?'save_mission_board':'save_shared_mission_board',{...(own?{}:{house_id:state.house}),expected_revision:remote.revision,new_payload:payload});
    if(error)throw error;remoteSave=data===true;return remoteSave;
   }catch(err){throw stageError('shared board save',err);}
  },async()=>{
   if(generation!==runGeneration||U.getBoard().features.browserSync?.house!==state.house)throw Error('Account or household changed; the earlier response was not applied.');
   if(U.editing()){remoteReadPending=true;throw Error('Saved locally. Sync resumes when editing is closed.');}
  });
  if(result.conflicts.length)throw Error('A shared update could not be resolved automatically; no data was changed.');
  const current=U.getBoard();
  if(generation!==runGeneration||current.features.browserSync?.account!==state.account||current.features.browserSync?.house!==state.house)throw Error('Household changed while syncing; the earlier response was not applied.');
  let accepted=result.accepted;
  // A read-only refresh or the acknowledgement of our own edit must not
  // rebuild the device's full board through the shared-field importer.
  const sameOutgoing=project&&window.TidyHouseholdTransfer&&S.equal(result.payload,S.outgoing(snapshot,state));
  const repairReadback=sameOutgoing&&S.missingSharedRecords(snapshot,result.accepted);
  if(sameOutgoing&&!repairReadback){
   accepted=M.clone(snapshot);accepted.features.browserSync=result.accepted.features.browserSync;
   // A readback can acknowledge a newly shared legacy photo or deliver an
   // attachment to a client upgraded from the earlier local-only version.
   const photos=new Map(result.accepted.tasks.filter(t=>t.imageShared===true).map(t=>[t.id,t]));
   for(const task of accepted.tasks){const photo=photos.get(task.id);if(photo){task.image=photo.image;task.imageShared=true;}}

   accepted.features.browserSync.native=S.snapshot(accepted);
  }
  const currentSnapshot=localSnapshot(current);
  if(!S.equal(localSnapshot(snapshot),currentSnapshot)){
   const sent=S.outgoing(snapshot,state),pending=S.outgoing(current,state);
   S.assertSeasonalMerge(sent,pending,result.payload);
   const taskView=p=>[p.tasks||[],p.side||[],p.settings?.find(r=>r.id==='tidy-html-quest-definitions-v1')?.data?.templates||[]];
   const retryTaskChanges=()=>{
    // Keep the real, unacknowledged local changes and their baseline.
    // A fresh CAS attempt uses the same shared conflict policy.
    statusChanged('Saved locally. Syncing newest task changes…');
    if(remoteSave)announceSavedHousehold(state.house);
    queue();
   };
   if(!S.equal(taskView(sent),taskView(pending))&&!S.equal(taskView(sent),taskView(result.payload))){
    retryTaskChanges();return;
   }
   let rebased;
   try{rebased=reconcile(localSnapshot(snapshot),currentSnapshot,localSnapshot(accepted));}
   catch(error){
    if(!/^(Different task merge destinations changed while syncing|Shared deletion changed while syncing|Task photo changed while syncing|Saved task merge conflicts with another device edit|Saved task schedules or identity changed on both devices|Saved subtasks changed on both devices)/.test(String(error?.message||'')))throw error;
    retryTaskChanges();return;
   }
   rebased.features.browserSync=accepted.features.browserSync;accepted=rebased;
  }
  if(repairReadback){
   // Protect the prior device view before accepting recovered shared records.
   const safety=M.clone(U.getBoard());
   await preserveRestoreDevice(safety,accepted,crypto.randomUUID());
   if(generation!==runGeneration||!S.equal(safety,M.clone(U.getBoard()))||U.editing())throw Error('Device changed while recovering shared records. Previous work is saved; retry Sync now.');
  }
  await U.acceptSync(accepted);/* No redundant full-board localStorage cache on every sync. */
  updatePeople(result.payload,state.account,state.house);conflicts=[];
  if(result.skippedHistoricalUndoIds?.length){
   const message='Historical Undo was not applied because the shared record or its task changed. The shared completion is kept.';
   statusChanged(message);U.notice(message);
  }else statusChanged('Synced at '+new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})+'. Changes share with this household.');
  if(remoteSave)announceSavedHousehold(state.house);
  if(!S.equal(localSnapshot(snapshot),currentSnapshot))queue();
 });retryAttempt=0;retryDeferred=false;}catch(error){scheduleSyncRetry(initial,error,retryGeneration);throw error;}finally{syncAttemptActive=false;if(pendingNotice){pendingNotice=false;queue();}if(syncTarget(U.getBoard().features.browserSync)!==target)alignRetryTarget(U.getBoard().features.browserSync);}
}

async function startFreshHousehold(useAll=false){
 if(project&&window.TidyHouseholdTransfer)throw Error('Use your one shared household instead. Open Household sync.');
 U.assertReadableBoard?.();const user=await verified();
 await refreshHouses();if(houses.length)throw Error('This account already has a household. Open an existing household or accept its invitation; creating extra households is disabled.');
 U.assertReadableBoard?.();const snapshot=M.clone(U.getBoard());
 const all=window.TidyFreshHouse.prepare(snapshot,user.id,'all');
 const original=all.counts;
 function reviewSelection(mode,selection){
   const prepared=mode==='all'?all:window.TidyFreshHouse.prepare(snapshot,user.id,selection),counts=prepared.counts;
   const houseId=project?crypto.randomUUID():undefined;
   const safeKey=U.storageKey+'-before-fresh-house-'+new Date().toISOString();
   U.closeDialog(true);
   U.dialog('Review Fresh Household transfer',`<p><strong>${counts.tasks} tasks · ${counts.subtasks} subtasks · ${counts.completions} completions · ${counts.rooms} rooms.</strong></p>
    <p>Mode: <strong>${mode==='all'?'All':mode==='none'?'None':'Selected'}</strong>. This is the exact task/history selection that will be sent to the NEW household.</p>
    <p class="small">A dated backup of the unfiltered current browser board will be stored before creation. The source household stays unchanged. Only create from the device containing your latest saved work. Existing household location history, organiser lists and independent Seasonal plans are not imported into the new household by this transfer; keep your original backup.</p>`,async()=>{
     if(busy)throw Error('Another household operation is in progress.');
     U.assertReadableBoard?.();if(!S.equal(snapshot,U.getBoard()))throw Error('The browser board changed after you reviewed it. Start again to protect recent changes.');
     const signing=await verified();if(signing.id!==user.id)throw Error('Signed-in account changed. No household created.');
     U.assertReadableBoard?.();if(!S.equal(snapshot,U.getBoard()))throw Error('The browser board changed after review. Nothing sent.');
     const latest=U.getBoard(),existing=latest.features.browserSync;
     const next=M.clone(prepared.local);
     // The new-project UUID is known before the create RPC. Probe the exact
     // replacement board (including sync metadata), not another entire copy.
     const installState=id=>{
       next.features.browserSync={account:user.id,house:id,kind:'v2',...(project?{project}:{}),base:M.clone(prepared.payload),native:S.snapshot(prepared.imported),initial:false,hidden:[],choices:{},conflicts:[],retired:[],pendingUndos:[]};
       next.features.connectedHouse=id;
     };
     installState(houseId||'00000000-0000-4000-8000-000000000000');
     next.features.cleaningSessions=M.clone(latest.features.cleaningSessions);
     try{
       if(!Recovery)throw Error('Transfer safety checker unavailable. Refresh this app before retrying.');
       {
         // Prefer dedicated recovery storage so the connected board has room.
         if(window.indexedDB){
           const raw=encodeHouseCopy(latest);
           await Recovery.save(window.indexedDB,safeKey,raw);
         }else await Recovery.preserve(localStorage,null,safeKey,encodeHouseCopy(latest));
         U.assertReadableBoard?.();if(!S.equal(snapshot,U.getBoard()))throw Error('Board changed during safety copy. Nothing sent.');
         if(U.prepareConnectedStorage&&window.indexedDB)await U.prepareConnectedStorage(next);else Recovery.checkCapacity(localStorage,U.storageKey,encodeHouseCopy(next),safeKey+'-capacity');
       }
     }catch(e){throw Error('Could not prepare safe transfer. Nothing sent. '+e.message);}
     clearTimeout(timer);generation++;invite='';
     return run(async()=>{
       U.assertReadableBoard?.();if(!S.equal(snapshot,U.getBoard()))throw Error('Board changed after the storage check. Nothing sent.');const result=await callNew('create',{new_payload:prepared.payload,...(houseId?{p_house_id:houseId}:{})});
       if(!result?.houseId||result.revision!==1||(houseId&&result.houseId!==houseId))throw Error('Unexpected household response. Original board preserved. Refresh before retrying.');
       installState(result.houseId);
       U.assertReadableBoard?.();if(!S.equal(snapshot,U.getBoard()))throw Error('Household created, but local data changed. Original and safety copy preserved; do not choose an older household.');
       await U.acceptSync(next);approve(next.features.browserSync);listenForHouseholdChanges();
       // Existing connected-house cache is secondary to the verified dated safety copy.
       if(existing)try{writeHouseCache(cacheKey(existing.account,existing.house,existing.project||null),latest);}catch{}
       await refreshHouses();updatePeople(prepared.payload,user.id,result.houseId);
       conflicts=[];U.closeDialog(true);
       statusChanged('Household created and connected. You can now create an invitation link below. The original household was not changed.');
     });
   },{saveLabel:'Create household and sync'});
 }
 if(useAll){reviewSelection('all','all');return;}
 const choices=snapshot.tasks.map(t=>`<label class="check fresh-house-task-choice"><input type="checkbox" name="transferTask" value="${esc(t.id)}"><span>${esc(t.title)} · ${esc(snapshot.rooms.find(r=>r.id===t.room)?.name||'General')}</span></label>`).join('');
 U.dialog('Choose tasks for Fresh Household',`<p>Create a completely separate household. Your current and previous household records are not deleted.</p>
  <p><strong>Current browser: ${original.tasks} tasks and ${original.completions} recorded completions.</strong></p>
  <label class="field">What should transfer?
  <select name="transferMode"><option value="all">All tasks and history</option><option value="selected">Only checked tasks and their history</option><option value="none">No tasks or task history</option></select></label>
  <details class="fresh-house-selections"><summary>Choose individual tasks (only used for Selected)</summary><div class="fresh-house-choice-scroll">${choices||'<p>There are no tasks to choose.</p>'}</div></details>
  <p class="small">Selected includes timing attempts and archived Task Data for checked tasks. None excludes task history. Selected and None exclude unrelated laundry, care, diary and household-wide history. This browser is backed up before anything is created remotely.</p>`,async fd=>{
   const mode=String(fd.get('transferMode')||'all');if(!['all','selected','none'].includes(mode))throw Error('Choose a valid transfer option.');
   const selected=[...new Set(fd.getAll('transferTask').map(String))];
   const selection=mode==='all'?'all':mode==='none'?[]:selected;
   reviewSelection(mode,selection);
 },{saveLabel:'Review selection'});
}


function restoreCounts(c){return c.tasks+' tasks · '+c.subtasks+' subtasks · '+c.completions+' completions · '+c.points+' points · '+c.rooms+' rooms · '+c.templates+' saved tasks · '+c.timings+' timing records · '+c.summaries+' archived summaries · '+c.organiser+' organiser records';}
function sameRestoreSource(snapshot,account,house){
 U.assertReadableBoard?.();
 if(session?.user?.id!==account||!S.equal(snapshot,M.clone(U.getBoard())))throw Error('The account or saved device board changed after review. Nothing sent; reopen the preview.');
 if(!houses.some(h=>h.id===house&&h.kind==='v2'))throw Error('Selected household is no longer available.');
}
async function preserveRestoreDevice(snapshot,next,operation){
 if(!Recovery||!window.indexedDB)throw Error('Recovery storage is unavailable. No household data was changed.');
 const key=U.storageKey+'-before-existing-house-'+operation;
 await Recovery.save(window.indexedDB,key,encodeHouseCopy(snapshot));
 if(U.prepareConnectedStorage&&window.indexedDB)await U.prepareConnectedStorage(next);else Recovery.checkCapacity(localStorage,U.storageKey,encodeHouseCopy(next),key+'-capacity');
}
async function installRestoredBoard(next,remote){
 if(project&&window.TidyHouseholdTransfer)next.features.browserSync.simpleSyncVersion=1;
 remoteReadPending=false;
 clearTimeout(timer);timer=null;clearTimeout(retryTimer);retryTimer=null;retryTarget='';retryAttempt=0;retryDeferred=false;pendingNotice=false;generation++;invite='';
 await U.acceptSync(next);approve(next.features.browserSync);updatePeople(remote.payload,remote.account,remote.house);
 conflicts=[];listenForHouseholdChanges();
}
function reviewOpenLatest(remote){
 const snapshot=M.clone(U.getBoard()),account=remote.account,house=remote.house,operation=crypto.randomUUID();
 U.dialog('Open latest household',`<p><strong>${esc(houses.find(h=>h.id===house)?.label||'Household')}</strong></p><p>${esc(restoreCounts(Restore.counts(remote.payload)))}</p><p>This device currently has ${snapshot.tasks.length} task families and ${snapshot.features.wins.length} completion records. The cloud counts above include completed tasks and subtasks.</p><p>The current household is authoritative. This device's saved board, including unsynced work, will be backed up before opening it. Nothing is uploaded or merged from the older device.</p>`,async()=>{
  if(busy)throw Error('Another household operation is in progress.');
  return run(async()=>{
   sameRestoreSource(snapshot,account,house);const latest=await load(house);
   if(latest.account!==account||latest.revision!==remote.revision||latest.restoreEpoch!==remote.restoreEpoch)throw Error('The household changed after preview. Open it again to review the latest data.');
   const next=Restore.install(snapshot,latest,project);
   await preserveRestoreDevice(snapshot,next,operation);
   sameRestoreSource(snapshot,account,house);
   await installRestoredBoard(next,latest);U.closeDialog(true);
   statusChanged('Latest household opened. The previous device board is in Transfer safety copies.');
  });
 },{saveLabel:'Open latest household'});
}
async function startExistingRestore(){
 if(!project||!Restore)throw Error('This restore requires the current household app.');
 U.assertReadableBoard?.();const user=await verified();await refreshHouses();
 const owned=houses.filter(h=>h.kind==='v2'&&h.ownerId===user.id);
 if(!owned.length)throw Error('No owned household found. Only the household owner can restore its shared data.');
 const connected=U.getBoard().features.browserSync?.house;
 U.dialog('Restore backup to existing household',
  U.select('Choose the household','targetHouse',[['','Choose a household'],...owned.map(h=>[h.id,h.label+' · '+h.id.slice(-8)])],owned.some(h=>h.id===connected)?connected:'')+
  '<label class="field">Tidy-ish backup file<input type="file" name="houseBackup" accept="application/json,.json"></label>'+
  '<fieldset><legend>Restore mode</legend><label class="check"><input type="radio" name="restoreMode" value="merge" checked> Merge missing records; keep current matches</label><label class="check"><input type="radio" name="restoreMode" value="replace"> Replace shared board with the backup</label><label class="check"><input type="radio" name="restoreMode" value="previous"> Recover the previous shared snapshot (no file needed)</label></fieldset><p class="small">Members, invitations and household name are not changed. Only data supported by household syncing is imported; device-only settings and attachments remain in the original backup.</p>',async fd=>{
   if(busy)throw Error('Another household operation is in progress.');
   const house=String(fd.get('targetHouse')||''),mode=String(fd.get('restoreMode')||''),file=fd.get('houseBackup');
   if(!owned.some(h=>h.id===house)||!['merge','replace','previous'].includes(mode))throw Error('Choose an owned household and a restore mode.');
   if(mode!=='previous'&&(!file||!file.size||file.size>window.TidyBackup.MAX_BYTES))throw Error('Choose a valid Tidy-ish JSON backup smaller than 15 MB.');
   return run(async()=>{
    const snapshot=M.clone(U.getBoard()),remote=await load(house);sameRestoreSource(snapshot,user.id,house);
    if(remote.account!==user.id||!houses.some(h=>h.id===house&&h.ownerId===user.id))throw Error('Only the owner can restore this household.');
    if(!Number.isSafeInteger(remote.restoreEpoch))throw Error('Household restore protocol is not installed yet. No data was sent.');
    const saved=mode==='previous'?await callNew('restore-copy',{p_house_id:house}):null;
    if(mode==='previous'&&!saved?.available)throw Error('No previous shared snapshot is available for this household.');
    const plan=mode==='previous'?Restore.previous(remote.payload,saved.payload):Restore.prepare(remote.payload,await file.text(),mode,user.id,house);
    const operation=crypto.randomUUID(),target=houses.find(h=>h.id===house);
    if(mode==='merge'&&S.equal(plan.payload,remote.payload)){U.closeDialog(true);U.notice('No missing shared records found. Nothing changed.');return;}
    const warning=mode==='merge'?'Matching identities are kept. New missing records are added; ambiguous duplicates stop the merge.':'This replaces the shared board for every member. Changes absent from the selected backup will no longer be in the live household.';
    U.dialog('Confirm '+(mode==='merge'?'household merge':'household replacement'),`<p><strong>${esc(target.label)} · ${esc(house.slice(-8))}</strong></p><p>Currently: ${esc(restoreCounts(plan.before))}</p><p>After restore: ${esc(restoreCounts(plan.after))}</p><p>${esc(warning)}</p><p>The previous shared board is kept on the server as the recovery snapshot. This device is also backed up. Other devices must reopen the latest household; their old changes will not be uploaded automatically.</p><label class="check"><input type="checkbox" name="confirmRestore" required> I confirm this household and these changes.</label>`,async confirm=>{
     if(busy)throw Error('Another household operation is in progress.');
     if(!confirm.get('confirmRestore'))throw Error('Confirm the selected household first.');
     return run(async()=>{
      sameRestoreSource(snapshot,user.id,house);
      const before=await load(house);
      if(before.account!==user.id||before.revision!==remote.revision||before.restoreEpoch!==remote.restoreEpoch||!S.equal(before.payload,remote.payload))throw Error('Household changed since preview. Nothing sent; review the backup again.');
      const anticipated={...remote,payload:plan.payload,restoreEpoch:remote.restoreEpoch+1,restoreOperation:operation};
      const next=Restore.install(snapshot,anticipated,project);
      await preserveRestoreDevice(snapshot,next,operation);
      sameRestoreSource(snapshot,user.id,house);
      let result,latest;
      try{
       result=mode!=='previous'&&window.TidyHouseholdTransfer?await boundedWrite(remote,plan.payload,'restore',operation,()=>sameRestoreSource(snapshot,user.id,house)):await callNew(mode==='previous'?'restore-previous':'restore',{p_house_id:house,expected_revision:remote.revision,invite_code:operation,...(mode==='previous'?{}:{new_payload:plan.payload})});
      }catch(err){
       // A lost response is not proof of failure. Read back the operation ID;
       // never blindly retry a restore or overwrite the local board.
       try{latest=await load(house);}catch{}
       if(latest?.restoreOperation!==operation)throw Error('Restore response could not be confirmed. Your device copy is preserved. Refresh the household before making another attempt. '+err.message);
       result={restored:true};
      }
      if(!result?.restored)throw Error('Household changed after review. Nothing was restored; reopen the preview.');
      try{latest=latest||await load(house);}catch{throw Error('Server confirmed the restore, but the latest household could not be read. Your device copy is preserved. Use Open latest household when connected.');}
      if(latest.restoreOperation!==operation||latest.restoreEpoch!==remote.restoreEpoch+1)throw Error('Restore was accepted but another restore has since changed the household. Open its latest version; your device copy is preserved.');
      sameRestoreSource(snapshot,user.id,house);
      const accepted=Restore.install(snapshot,latest,project);
      try{if(!U.prepareConnectedStorage)Recovery.checkCapacity(localStorage,U.storageKey,encodeHouseCopy(accepted),U.storageKey+'-before-existing-house-'+operation+'-readback-capacity');await installRestoredBoard(accepted,latest);}
      catch(err){throw Error('Household restore succeeded on the server. Your device copy is preserved; open the latest household to reconnect. '+err.message);}
      U.closeDialog(true);statusChanged('Backup '+(mode==='merge'?'merged into':'restored to')+' the existing household. Members and invitations are unchanged. Other devices must open the latest household.');
      announceSavedHousehold(house);
     });
    },{saveLabel:mode==='merge'?'Merge into household':'Replace household'});
   });
  },{saveLabel:'Review restore'});
}

async function simpleUpload(useFile=false){
 U.assertReadableBoard?.();const user=await verified();await refreshHouses();
 if(houses.length!==1||houses[0].ownerId!==user.id)throw Error('Sign in as the owner of the one household.');
 const house=houses[0].id,snapshot=M.clone(U.getBoard()),remote=await load(house),operation=crypto.randomUUID();
 async function review(source){
  sameRestoreSource(snapshot,user.id,house);const plan=Restore.prepareSource(remote.payload,source,user.id,house);
  U.dialog('Use your saved data',`<p>Cloud now: ${esc(restoreCounts(plan.before))}</p><p><strong>Your saved data: ${esc(restoreCounts(plan.after))}</strong></p><p>This replaces the cloud household with your chosen data. The old cloud copy and current device are backed up. Andy can open the same household afterwards.</p><label class="check"><input type="checkbox" name="confirmRestore" required> This is my latest data.</label>`,async fd=>{
   if(!fd.get('confirmRestore'))throw Error('Confirm that this is your latest data.');
   if(busy)throw Error('Another transfer is in progress.');
   return run(async()=>{
    sameRestoreSource(snapshot,user.id,house);
    const latest=await load(house);if(latest.revision!==remote.revision||latest.restoreEpoch!==remote.restoreEpoch)throw Error('Cloud data changed. Reopen the review.');
    const anticipated={...remote,payload:plan.payload,restoreEpoch:remote.restoreEpoch+1,restoreOperation:operation};
    const next=Restore.installOwner(plan.source,anticipated,project);
    await preserveRestoreDevice(snapshot,next,operation);sameRestoreSource(snapshot,user.id,house);
    const saved=await window.TidyHouseholdTransfer.verifyRestore({remote,payload:plan.payload,operation,
     upload:()=>boundedWrite(remote,plan.payload,'restore',operation,()=>sameRestoreSource(snapshot,user.id,house)),
     readLatest:()=>load(house),guard:()=>sameRestoreSource(snapshot,user.id,house),equal:S.equal});
    sameRestoreSource(snapshot,user.id,house);
    await installRestoredBoard(Restore.installOwner(plan.source,saved,project),saved);
    U.closeDialog(true);statusChanged('Your saved data is synced. Share this household with Andy.');
   });
  },{saveLabel:'Upload my saved data'});
 }
 if(!useFile)return review(snapshot);
 U.dialog('Choose your latest backup','<label class="field">Tidy-ish JSON backup<input name="houseBackup" type="file" accept="application/json,.json" required></label>',async fd=>{
  const file=fd.get('houseBackup');if(!file?.size||file.size>window.TidyBackup.MAX_BYTES)throw Error('Choose a valid backup under 15 MB.');
  await review(window.TidyBackup.fromText(await file.text(),M));return false;
 },{saveLabel:'Review backup'});
}
function sameManagementScope(expected){
 const now=U.getBoard().features.browserSync;
 if(!connectedToAccount(now,session?.user)||now.house!==expected.house||now.account!==expected.account||generation!==expected.generation)throw Error('Household or account changed. Reopen member settings.');
 return now;
}
function managementScope(){
 const state=U.getBoard().features.browserSync;
 if(!connectedToAccount(state,session?.user))throw Error('Open your shared household first.');
 return {house:state.house,account:state.account,generation};
}
async function managementHouse(expected,ownerOnly=false){
 sameManagementScope(expected);await refreshHouses();sameManagementScope(expected);
 const house=houses.find(h=>h.id===expected.house);
 if(!house||!canManageHouse(house,session.user)||ownerOnly&&house.ownerId!==expected.account)throw Error(ownerOnly?'Only the household owner can change admin privileges.':'Household admin access required.');
 return house;
}
async function managementCall(expected,action,extra={}){
 await verified();sameManagementScope(expected);
 const {data,error}=await client.rpc('tidyish_household_v2',{action,p_house_id:expected.house,...extra});
 sameManagementScope(expected);
 if(error)throw rpcFailure(error,'Household permissions are unavailable. Refresh the app.');
 return data;
}
function changeAdmin(memberId,grant){
 const expected=managementScope(),member=newMembers.find(m=>m.houseId===expected.house&&m.id===memberId);
 if(!member)throw Error('Refresh household members first.');
 U.confirmDialog(grant?'Grant admin privileges?':'Remove admin privileges?',member.email+(grant?' can invite members, remove ordinary members and rename the household. Ownership and backups remain with you.':' will remain a normal member. Unused household invitations will be cancelled.'),async()=>{
  await run(async()=>{
   const house=await managementHouse(expected,true);
   if(memberId===house.ownerId||!newMembers.some(m=>m.houseId===house.id&&m.id===memberId))throw Error('Member changed. Refresh the list.');
   const result=await managementCall(expected,grant?'grant-admin':'revoke-admin',{target_member:memberId});
   sameManagementScope(expected);
   if(result?.memberId!==memberId||result?.isAdmin!==grant)throw Error('Permission change not verified. Refresh members.');
   invite='';await refreshHouses();sameManagementScope(expected);
   if(newMembers.find(m=>m.houseId===house.id&&m.id===memberId)?.isAdmin!==grant)throw Error('Permission changed again. Refresh members.');
   U.closeDialog(true);statusChanged(grant?'Admin privileges granted.':'Admin privileges removed.');
  });
 },grant?'Make admin':'Remove admin');
}
async function renameManagedHouse(){
 const expected=managementScope(),house=await managementHouse(expected);
 const previous=house.label||'Household';
 U.dialog('Rename household',field('Household name','householdName',previous,'text','required maxlength="60"'),async fd=>{
  const name=String(fd.get('householdName')||'').trim();if(!name||name.length>60)throw Error('Enter a household name between 1 and 60 characters.');
  await run(async()=>{
   await managementHouse(expected);
   const result=await managementCall(expected,'rename-household',{new_payload:{name,previousName:previous}});
   sameManagementScope(expected);
   if(result?.renamed!==true||result.label!==name)throw Error('Household name changed. Reopen the dialog.');
   await refreshHouses();sameManagementScope(expected);
   if(houses.find(h=>h.id===expected.house)?.label!==name)throw Error('Name changed again. Refresh household settings.');
   U.closeDialog(true);statusChanged('Household renamed on the server. Refreshing the shared board.');queue({remote:true,immediate:true});
  });
 },{saveLabel:'Save name'});
}
function renameHousehold(){
 if(project)return renameManagedHouse();
 const state=U.getBoard().features.browserSync;
 if(!state||!session?.user||state.account!==session.user.id)throw Error('Connect this browser to the household before renaming it.');
 if(!approved(state))throw Error('Enable household sync before changing its shared name.');
 if(project&&!houses.some(h=>h.id===state.house&&h.ownerId===session.user.id))throw Error('Only the household owner can rename it.');
 const current=String(U.getBoard().features.householdName||'').trim();
 U.dialog('Rename household',field('Household name','householdName',current,'text','required maxlength="60" autocomplete="off"'),async fd=>{
  const name=String(fd.get('householdName')||'').trim();
  if(!name||name.length>60)throw Error('Enter a household name between 1 and 60 characters.');
  const latest=U.getBoard().features.browserSync;
  if(!latest||latest.house!==state.house||latest.account!==session?.user?.id)throw Error('The selected household changed. Close this window and try again.');
  if(!approved(latest))throw Error('Enable household sync before changing its shared name.');
  const changed=U.change(b=>{b.features.householdName=name},{redraw:false,sync:false});
  if(!changed)throw Error('The household name was not saved. Your existing household data is unchanged.');
  U.closeDialog(true);
  await sync();
  if(!conflicts.length&&String(U.getBoard().features.householdName||'').trim()===name)statusChanged('Household renamed and synced to this household.');
 },{saveLabel:'Save name'});
}
const actions={
 'house-simple-upload':()=>run(()=>simpleUpload(false)),
 'house-simple-file':()=>run(()=>simpleUpload(true)),
 'house-simple-open':()=>run(async()=>{await refreshHouses();if(houses.length!==1)throw Error('Expected one shared household.');return reviewOpenLatest(await load(houses[0].id));}),
 'house-storage-recovery':()=>U.navigate('settings',undefined,'backup'),
 'house-restore-backup':()=>run(startExistingRestore),
 'house-open-latest':()=>run(async()=>{const state=U.getBoard().features.browserSync;if(!state?.house)throw Error('Choose a household first.');return reviewOpenLatest(await load(state.house));}),
 'house-fresh':()=>startFreshHousehold(),
 'house-connect-local':()=>startFreshHousehold(true),
 'house-recovery-copies':()=>run(recoveryCopies),
 'house-download-recovery':el=>run(()=>downloadRecovery(el.dataset.id)),
 'house-relocate-safety':()=>relocateSafety(),
 'house-rename':()=>renameHousehold(),
 'house-refresh':()=>run(async()=>{await refreshHouses();statusChanged('Households refreshed. Choose one to preview.')}),
 'house-sync':()=>{U.assertReadableBoard?.();approve(U.getBoard().features.browserSync);listenForHouseholdChanges();return sync()},
 'house-signout':()=>run(async()=>{closePrivateGiftDialog();generation++;clearTimeout(timer);stopListening();const db=await init(),{error}=await db.auth.signOut({scope:'local'});if(error)throw error;session=null;houses=[];people=[];members=[];newMembers=[];invite='';statusChanged('Signed out. All local work is kept.')}),
 'private-gifts-open':()=>openPrivateGifts(),
 'private-gift-add':()=>privateGiftEditor(),
 'private-gift-edit':el=>privateGiftEditor(el.dataset.id),
 'private-gift-receive':el=>privateGiftStatus(el.dataset.id,'receive'),
 'private-gift-wrap':el=>privateGiftStatus(el.dataset.id,'wrap'),
 'private-gift-delete':el=>privateGiftDelete(el.dataset.id),
 'house-grant-admin':el=>changeAdmin(el.dataset.id,true),
 'house-revoke-admin':el=>changeAdmin(el.dataset.id,false),
 'house-invite':()=>run(async()=>{
  invite=''; // A failed reissue must not leave a possibly revoked link on screen.
  const house=U.getBoard().features.browserSync;
  if(!house?.house)throw Error('Choose and connect a household before creating an invitation link.');
  const user=await verified();
  if(project&&!connectedToAccount(house,user))throw Error('Choose and connect a household from this account before creating an invitation link.');
  if(house.kind!=='v2'&&house.house!==user.id)throw Error('Only the owner can invite others. Select your own household.');
  if(house?.kind==='v2'){
   if(!house.house)throw Error('Choose your household before creating an invitation.');
   if(project){const expected=managementScope();await managementHouse(expected);if(expected.house!==house.house||expected.account!==user.id)throw Error('Household changed. Reopen member settings.');}
   else {const selected=houses.find(h=>h.id===house.house);if(selected?.ownerId&&selected.ownerId!==user.id)throw Error('Only the household owner can create an invitation link.');}
  }
  // Do not invent a code or quietly fall back to another household after a v2 RPC failure.
  const result=project?await managementCall({house:house.house,account:user.id,generation},'invite'):house?.kind==='v2'?await callNew('invite',{p_house_id:house.house}):await call('invite');
  const code=inviteCode(result);
  if(!code)throw Error('Supabase did not return an invitation code. No link was generated.');
  invite=code;
  statusChanged('Invitation link created for your household. Share it privately.');
 }),
 'house-copy-invite':async()=>{if(project){const expected=managementScope();await managementHouse(expected);}return copyInviteLink();},
 'house-cancel-invite':()=>run(async()=>{const house=U.getBoard().features.browserSync;if(!house?.house||project&&!connectedToAccount(house,session?.user))throw Error('Choose and connect a household before cancelling an invitation.');if(project){const expected=managementScope();await managementHouse(expected);await managementCall(expected,'cancel-invite');}else if(house.kind==='v2')await callNew('cancel-invite',{p_house_id:house.house});else await call('cancel-invite');invite='';statusChanged('Unused invitation cancelled.')}),
 'house-remove':el=>{
  const target=el.dataset.id,expected=project?managementScope():null;
  U.confirmDialog('Remove household access?','This removes this member’s access to your house. Previously downloaded copies remain on their device.',async()=>run(async()=>{
   if(project){const house=await managementHouse(expected),member=newMembers.find(m=>m.houseId===house.id&&m.id===target);if(!member||target===house.ownerId||target===expected.account||house.ownerId!==expected.account&&member.isAdmin===true)throw Error('This member cannot be removed by your account.');await managementCall(expected,'remove-member',{target_member:target});}
   else{const house=U.getBoard().features.browserSync;if(house?.kind==='v2')await callNew('remove-member',{p_house_id:house.house,target_member:target});else await call('remove-member',{target_member:target});}
   invite='';await refreshHouses();if(expected){sameManagementScope(expected);if(newMembers.some(m=>m.houseId===expected.house&&m.id===target))throw Error('Member removal not verified. Refresh members.');}U.closeDialog(true);statusChanged('Member access removed.');
  }),'Remove access');
 },
};
async function submit(form,fd){if(form.id==='house-signin')return run(async()=>{const db=await init(),email=String(fd.get('email')).trim();
 if(project){
  const {data,error}=await db.auth.signInWithPassword({email,password:String(fd.get('password')||'')});
  if(error)throw error;
  authSessionChanged('SIGNED_IN',data.session);
  await refreshHouses();
  statusChanged(houses.length?'Signed in. Choose an existing household.':'Signed in. Create your shared household or open a household invitation.');
  return;
 }
 const redirect=new URL('index.html',location.href).href,{error}=await db.auth.signInWithOtp({email,options:{emailRedirectTo:redirect,shouldCreateUser:false}});if(error)throw error;statusChanged('Check your email and open the newest sign-in link in this browser.');});if(form.id==='house-select')return run(()=>preview(String(fd.get('house'))));if(form.id==='house-join')return run(async()=>{const code=String(fd.get('code')).trim();if(!code)throw Error('Paste an invitation code.');let data;try{data=await callNew('join',{invite_code:code});}catch(e){if(project||!/Invite expired or invalid/i.test(e.message))throw e;data=await call('join',{invite_code:code});}await refreshHouses();clearPendingInvite();statusChanged('Invitation accepted. Preview the shared house before opening it.');if(data.houseId)await preview(data.houseId);});}
function localBoardRestored(){
 closePrivateGiftDialog();
 generation++;clearTimeout(timer);timer=null;clearTimeout(retryTimer);retryTimer=null;
 retryTarget='';retryAttempt=0;retryDeferred=false;pendingNotice=false;invite='';conflicts=[];people=[];
 stopListening();statusChanged('Backup saved locally. Sign in to restore into an existing household.');
}
const api={init,panel,actions,submit,queue,sync,localBoardRestored,privateGifts:{choice:privateGiftChoice,identity:privateGiftIdentity,add:(id,recipient,input,expected)=>privateGiftStore.add(id,recipient,input,expected),clear:privateGiftClear},people:()=>people,transition:S.transition,_reconcile:reconcile,_protectRemoteRows:protectRemoteRows};window.TidySharing=api;document.addEventListener('visibilitychange',()=>{if(document.hidden)closePrivateGiftDialog();});window.addEventListener('storage',e=>{if(e.key===U.storageKey||e.key===AUTH_KEY)closePrivateGiftDialog();});conflicts=U.getBoard().features.browserSync?.conflicts||[];window.dispatchEvent(new Event('tidy-sharing-ready'));/* No 20-second polling. Refresh after local edits, remote changes, and reconnection. */window.addEventListener('online',()=>{if(retryTimer){clearTimeout(retryTimer);retryTimer=null;retryDeferred=true;}listenForHouseholdChanges();queue({immediate:true,remote:true});});window.addEventListener('offline',()=>{if(hasPendingChanges()&&approved(U.getBoard().features.browserSync))statusChanged(displayStatus());});document.getElementById('editor')?.addEventListener('close',()=>{queue({immediate:true});showPendingDiagnostic();});document.addEventListener('visibilitychange',()=>{if(!document.hidden){listenForHouseholdChanges();queue({remote:true});}});if(localStorage.getItem(AUTH_KEY))init().catch(e=>statusChanged(e.message,true));if(pendingInvite)U.navigate('settings',undefined,'household');U.onSyncStatus();
})();
