import './style.css'
import {board,COLORS,labels,tileName} from './game/board.js'
import {ACTIONS,kindAt,preview,compareScore,stockValue} from './game/rules.js'
import {client} from './net/client.js'

const app=document.querySelector('#app')
app.innerHTML=`
<header class="mast"><div class="brand"><span class="mark" aria-hidden="true">✦</span><span>NORTH POLE <small>FROSTFRONT</small></span></div>
<div class="mast-tools"><button id="guide" class="text-btn">Field guide</button><button id="audio" class="text-btn" aria-pressed="false">Sound off</button></div></header>
<main><aside id="panel"></aside><section class="world-wrap"><div class="world-head"><span><i class="lamp"></i> Village map</span><span id="weather">Clear Snow</span></div>
<div id="world"><div id="loading">Opening the village…</div><div id="grid" hidden></div></div>
<div class="map-tools"><span id="tile-info">Select a village tile</span><div><button data-view="grid" aria-label="Toggle tactical map">▦</button><button data-view="out" aria-label="Zoom out">−</button><button data-view="in" aria-label="Zoom in">+</button><button data-view="reset" aria-label="Reset camera">⌖</button></div></div>
</section></main><footer><span>✧ &nbsp; NORTH POLE TERRITORY</span><span>7 × 7 &nbsp; / &nbsp; VILLAGE MAP</span></footer>
<dialog id="manual"><div class="dialog-head"><h2>Field guide</h2><button data-close aria-label="Close field guide">×</button></div>
<p>Score the most points in five rounds. Each elf gets three actions and 45 seconds to plan. Edit your queue, then lock it. Actions resolve one at a time in rotating seat order.</p>
<dl><dt>Move</dt><dd>Travel up to two orthogonal steps. Cross the river by bridge. Other elves block passage.</dd>
<dt>Gather</dt><dd>Collect two wood, candy, or ice from a deposit on or beside your tile.</dd>
<dt>Craft & deliver</dt><dd>At a nearby workshop, one wood and one candy make gifts equal to its level. Deliver one gift beside a mailbox for six points.</dd>
<dt>Build & upgrade</dt><dd>Build a bridge on river (2 wood), a workshop on snow (2 wood + 1 candy), or a beacon on snow (1 wood + 1 ice). Upgrade a workshop for 1 wood + 1 ice. Each build or upgrade earns two points.</dd>
<dt>Snowstorm</dt><dd>In rounds two and four, movement and gathering drop to one. A beacon within two tiles of your elf restores both.</dd>
<dt>Final ranking</dt><dd>Ties use delivery points, deliveries, then remaining stock value. Players still tied share victory.</dd></dl>
<button data-close class="primary">Back to village</button></dialog><div id="notice" role="status" aria-live="polite"></div>`
const $=s=>document.querySelector(s)
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const glyph={wood:'♠',candy:'✣',ice:'♦',gifts:'✦',river:'≈',snow:'·',workshop:'⌂',depot:'⚑',bridge:'═',beacon:'♜'}
const actionNames={move:'Move',gather:'Gather',build:'Build',craft:'Craft',deliver:'Deliver',upgrade:'Upgrade'}
let scene,state=null,net={connecting:false,busy:false,offset:0},mode='home',selected=8,action='move',building='workshop',grid=false,sound=false,noticeTimer,audioCtx,confirmLeave=false
let sceneLoading=false
let rankingRows=null,rankingError=false,rankingRequest=0,profile
function soloProfile(){
  if(!profile){
    try{profile=localStorage.getItem('frostfront.solo.profile')}catch{}
    if(!/^[-0-9a-f]{36}$/i.test(profile||'')){
      profile=crypto.randomUUID()
      try{localStorage.setItem('frostfront.solo.profile',profile)}catch{}
    }
  }
  return profile
}
async function showRankings(){
  const request=++rankingRequest
  mode='rankings';rankingRows=null;rankingError=false;renderPanel()
  try{
    const response=await fetch('/api/leaderboard',{cache:'no-store',signal:AbortSignal.timeout(12000)})
    if(!response.ok)throw new Error('Unavailable')
    const {entries}=await response.json()
    if(request===rankingRequest)rankingRows=entries
  }catch{if(request===rankingRequest)rankingError=true}
  if(mode==='rankings'&&request===rankingRequest)renderPanel()
}
function rankingsPanel(){
  let content
  if(rankingError)content='<p>Rankings are temporarily unavailable.</p>'+btn('rankings','Try again')
  else if(!rankingRows)content='<p role="status">Loading rankings…</p>'
  else if(!rankingRows.length)content='<p>No finished solo runs yet. Complete five rounds to post the first score.</p>'
  else content='<p>Best solo result per player · Top 50</p><ol class="global-ranks">'+rankingRows.map(r=>'<li><b>#'+Number(r.rank)+'</b><span>'+esc(r.name)+'<small>'+Number(r.deliveries)+' deliveries</small></span><strong>'+Number(r.score)+' pts</strong></li>').join('')+'</ol>'
  return '<div class="eyebrow">SOLO PLAY</div><h2>Leaderboard</h2>'+content+btn('rankBack',state?'Back to results':'Back to main menu','quiet')
}
let name='',roomCode='',lastRoundKey='',worldFailed=false
try{name=localStorage.getItem('frostfront.name')||''}catch{}
function notice(msg){$('#notice').textContent=msg;$('#notice').classList.add('show');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#notice').classList.remove('show'),4400)}
function chime(delivery=false){
  if(!sound)return
  try{audioCtx??=new AudioContext();audioCtx.resume();const tones=delivery?[523,659,784]:[622]
    tones.forEach((hz,i)=>{const o=audioCtx.createOscillator(),g=audioCtx.createGain(),t=audioCtx.currentTime+i*.09;o.frequency.value=hz;o.connect(g);g.connect(audioCtx.destination);g.gain.setValueAtTime(.045,t);g.gain.exponentialRampToValueAtTime(.001,t+.2);o.start(t);o.stop(t+.21)})}catch{}
}
const channel=client((s,n)=>{
  const old=state;state=s;net=n
  if(old&&!s){mode='home';confirmLeave=false}
  const key=s?.game?(s.matchId||s.code)+'-'+s.game.round+'-'+s.phase:''
  if(s?.game&&key!==lastRoundKey){
    if(!old?.game||old.matchId!==s.matchId){scene?.sync(null);action=s.mode==='solo'?'craft':'move'}
    if(!old?.game||old.matchId!==s.matchId)selected=s.game.players.find(p=>p.id===s.you).pos
    if(old?.game&&s.game.log.length){const delivery=s.game.log.find(l=>l.includes('delivered a gift'));notice(delivery||'Round resolved. '+s.game.log[0]);chime(!!delivery)}
  }
  lastRoundKey=key;scene?.sync(s?.game);scene?.select(selected);render()
},notice)
function pick(id){selected=id;scene?.select(id);updateMap();if(state?.phase==='playing')renderPanel();chime()}
function updateMap(){
  const g=state?.game,k=g?kindAt(g,selected):board[selected].kind
  $('#tile-info').textContent=tileName(selected)+'  ·  '+labels[k]
  $('#weather').textContent=g?.weather??'Clear Snow'
  document.body.classList.toggle('storm',g?.weather==='Snowstorm')
  if(!grid)return
  $('#grid').innerHTML=board.map(t=>{const kind=g?kindAt(g,t.id):t.kind,p=g?.players.find(p=>!p.left&&p.pos===t.id)
    return '<button class="grid-tile '+kind+(t.id===selected?' chosen':'')+'" data-tile="'+t.id+'" aria-label="'+tileName(t.id)+' '+labels[kind]+'"><small>'+tileName(t.id)+'</small><b>'+(p?'♟':glyph[kind])+'</b></button>'}).join('')
}
function gridMode(active){grid=active;$('#grid').hidden=!grid;$('#world').classList.toggle('tactical',grid);try{localStorage.setItem('frostfront.map',grid?'tactical':'3d')}catch{};updateMap();if(!grid)loadWorld()}
const disabled=test=>test?' disabled':''
const btn=(id,label,style='secondary',off=false)=>'<button class="'+style+'" data-cmd="'+id+'"'+disabled(off)+'>'+label+'</button>'
const roster=()=>'<ul class="roster">'+state.seats.map((p,i)=>'<li><i style="--seat:'+COLORS[i]+'"></i><b>'+esc(p.name)+(p.id===state.you?' · You':'')+'</b><small>'+(p.left?'Left':!p.connected?'Offline':p.locked?'Locked':(p.id===state.host?'Host · ':'')+(p.ready?'Ready':'Not ready'))+'</small></li>').join('')+'</ul>'
function home(){
  if(mode==='home')return '<div class="hero"><div class="emblem" aria-hidden="true">✴</div><div class="overline">NORTH POLE</div><h1>Frostfront<span>.</span></h1><p class="tagline">Build your workshop. Master the storm.<br>Deliver Christmas.</p><div class="menu-actions">'+btn('solo',net.connecting?'Starting…':'Play Now <span>→</span>','primary',net.connecting)+btn('private','Private Room','secondary',net.connecting)+btn('rankings','Leaderboard','secondary',net.connecting)+'</div><div class="spec"><span>Solo or 2–4 friends</span><i></i><span>5 rounds</span></div></div>'
  if(mode==='private')return '<div class="eyebrow">2–4 PLAYERS</div><h2>Private room</h2><p>Build a village with family and friends.</p><div class="menu-actions">'+btn('create','Create Room','primary')+btn('join','Join Room')+'</div>'+btn('back','Back to main menu','quiet')
  const join=mode==='join'
  return '<div class="eyebrow">MULTIPLAYER</div><h2>'+(join?'Join a game':'Create a game')+'</h2><form id="entry"><label>Your name<input name="name" maxlength="20" required autocomplete="nickname" placeholder="Elf name" value="'+esc(name)+'"></label>'+(join?'<label>Room code<input name="code" maxlength="5" minlength="5" pattern="[A-Za-z2-9]{5}" required autocapitalize="characters" placeholder="ABCDE" value="'+esc(roomCode)+'"></label>':'')+'<button class="primary"'+disabled(net.connecting)+'>'+(net.connecting?'Connecting…':join?'Join room':'Open lobby')+'</button></form>'+btn('back','Back to main menu','quiet')
}
function lobby(){return '<div class="eyebrow">MULTIPLAYER LOBBY</div><h2>Gather your crew.</h2><p>Share this code with up to three friends.</p><button class="room-code" data-cmd="copy" title="Copy room code">'+state.code+' <small>Copy</small></button>'+roster()+
  btn('ready',state.seats.find(s=>s.id===state.you).ready?'Mark not ready':'Ready up','secondary',net.busy||net.connecting)+(state.you===state.host?btn('start','Start match','primary',net.busy||net.connecting||state.seats.filter(s=>s.connected).length<2||state.seats.some(s=>s.connected&&!s.ready)):'<p>Waiting for the host to start.</p>')+leaveButton()}
function leaveButton(){return confirmLeave?'<div class="leave-confirm">'+btn('reallyLeave','Confirm leave','secondary')+btn('stay','Stay','quiet')+'</div>':btn('leave',state.mode==='solo'?'End run':'Leave room','quiet')}
function scores(){return '<ol class="scores">'+[...state.game.players].sort(compareScore).map(p=>'<li><i style="--seat:'+COLORS[p.slot]+'"></i><span>'+esc(p.name)+(p.left?' · Left':'')+'</span><strong>'+p.score+' pts</strong></li>').join('')+'</ol>'}
function inventory(p){return '<div class="inventory">'+['wood','candy','ice','gifts'].map(k=>'<div><b>'+p[k]+'</b><small>'+({ice:'Ice crystal',gifts:'Gifts',wood:'Wood',candy:'Candy'}[k])+'</small></div>').join('')+'</div>'}
function gamePanel(){
  const g=state.game,me=g.players.find(p=>p.id===state.you),seat=state.seats.find(s=>s.id===state.you),plan=state.plan
  const locked=seat.locked||net.connecting||net.busy
  const proposed={type:action,tile:selected,...(action==='build'?{building}:{})}
  let hint='';try{preview(g,me.id,[...plan,proposed])}catch(e){hint=e.message}
  return '<div class="match-head"><span class="eyebrow">'+(state.mode==='solo'?'SOLO · ':'')+'ROUND '+g.round+' / 5</span><strong id="timer"></strong></div><h2>Plan your turn.</h2><p class="identity"><i style="--seat:'+COLORS[me.slot]+'"></i>'+esc(me.name)+' · Elf at '+tileName(me.pos)+' · '+me.score+' pts</p>'+inventory(me)+(state.mode==='solo'&&g.round===1?'<p class="solo-tip">Craft at your starting workshop. Move beside a delivery post and deliver a gift for 6 points.</p>':'')+
    '<div class="queue-title"><b>Your plan</b><small>'+plan.length+' / 3 AP</small></div><ol class="queue">'+plan.map((a,i)=>'<li>'+actionNames[a.type]+' '+(a.building||'')+' · '+tileName(a.tile)+'<button data-remove="'+i+'" aria-label="Remove action '+(i+1)+'"'+disabled(locked)+'>×</button></li>').join('')+'</ol>'+
    (!seat.locked?'<div class="action-grid">'+ACTIONS.map(a=>'<button data-action="'+a+'" aria-pressed="'+(a===action)+'">'+actionNames[a]+'</button>').join('')+'</div>'+
    (action==='build'?'<label>Building<select id="building">'+['workshop','bridge','beacon'].map(k=>'<option value="'+k+'"'+(k===building?' selected':'')+'>'+labels[k]+'</option>').join('')+'</select></label>':'')+
    '<div class="target"><label>Target tile<select id="target">'+board.map(t=>'<option value="'+t.id+'"'+(selected===t.id?' selected':'')+'>'+tileName(t.id)+' · '+labels[kindAt(g,t.id)]+'</option>').join('')+'</select></label></div>'+
    (hint?'<p class="hint">'+esc(hint)+'</p>':'')+btn('add','Queue '+action+' · '+tileName(selected),'secondary',!!hint||locked)+btn('lock',plan.length?'Lock plan':'Pass this round','primary',locked):'<p class="locked">✓ Plan locked · waiting for the crew</p>')+
    '<details><summary>Scoreboard & round log</summary>'+scores()+g.log.map(l=>'<p class="event">'+esc(l)+'</p>').join('')+'</details>'+leaveButton()
}
function renderPanel(){
  let html
  if(mode==='rankings')html=rankingsPanel()
  else if(!state)html=home()
  else if(state.phase==='lobby')html=lobby()
  else if(state.phase==='playing')html=gamePanel()
  else if(state.mode==='solo'){
    const p=state.game.players[0],saved=state.submission==='saved'
    html='<div class="eyebrow">SOLO RESULTS</div><h2>Five rounds complete.</h2><div class="final-score">'+p.score+' <small>points</small></div><p>'+esc(p.name)+' · '+p.deliveries+' deliveries · '+stockValue(p)+' stock value</p>'+
      '<p class="submission" role="status">'+(saved?'Score recorded. Your best run counts toward the global rankings.':state.submission==='failed'?'Could not save your score. Retry to record this run.':'Saving your validated score…')+'</p>'+
      (state.submission==='failed'?btn('retryScore','Retry score submission'):'')+'<div class="menu-actions">'+btn('replay','Play again','primary',!saved||net.busy)+btn('rankings','Leaderboard')+'</div>'+btn('reallyLeave','Main menu','quiet',state.submission==='saving')
  }
  else {const g=state.game,w=g.players.filter(p=>g.winners.includes(p.id))
    html='<div class="eyebrow">FINAL STANDINGS</div><h2>'+(w.length===1?esc(w[0].name)+' wins!':'Shared victory!')+'</h2>'+scores()+g.players.map(p=>'<p class="event">'+esc(p.name)+' · '+p.deliveries+' deliveries · '+p.deliveryPoints+' delivery pts · '+stockValue(p)+' stock value</p>').join('')+btn('reallyLeave','Return to main menu','primary')}
  $('#panel').innerHTML=(net.connecting&&state?'<div class="reconnect">Reconnecting to your room…</div>':'')+html
  updateClock()
}
function render(){document.body.classList.toggle('at-menu',!state);document.body.classList.toggle('in-match',state?.phase==='playing');renderPanel();updateMap()}
function updateClock(){const t=$('#timer');if(t&&state)t.textContent=Math.max(0,Math.ceil((state.deadline-Date.now()-net.offset)/1000))+'s'}
setInterval(updateClock,250)
document.addEventListener('input',e=>{if(e.target.name==='name')name=e.target.value;if(e.target.name==='code')roomCode=e.target.value})
document.addEventListener('submit',e=>{if(e.target.id!=='entry')return;e.preventDefault();try{localStorage.setItem('frostfront.name',name)}catch{}channel.enter(mode,name,roomCode.trim().toUpperCase())})
document.addEventListener('change',e=>{if(e.target.id==='target')pick(+e.target.value);if(e.target.id==='building'){building=e.target.value;renderPanel()}})
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return
  const d=b.dataset,c=d.cmd
  if(b.id==='guide')return $('#manual').showModal()
  if('close' in d)return $('#manual').close()
  if(b.id==='audio'){sound=!sound;b.textContent=sound?'Sound on':'Sound off';b.setAttribute('aria-pressed',sound);chime(true);return}
  if(d.view){if(d.view==='grid')gridMode(worldFailed||!grid);else if(!grid){if(d.view==='reset')scene?.reset();else scene?.zoom(d.view==='in'?1.18:1/1.18)}return}
  if('tile' in d)return pick(+d.tile)
  if(d.action){action=d.action;renderPanel();return}
  if(c==='solo'){channel.enter('solo','',undefined,soloProfile());return}
  if(c==='rankings')return showRankings()
  if(c==='rankBack'){mode='home';renderPanel();return}
  if(c==='replay'||c==='retryScore')return channel.send({type:c})
  if(c==='ready')return channel.send({type:'ready',ready:!state.seats.find(s=>s.id===state.you).ready})
  if(c==='private'||c==='create'||c==='join'||c==='back'){mode=c==='back'?'home':c;renderPanel();$('#entry input')?.focus();return}
  if(c==='copy'){navigator.clipboard?.writeText(state.code).then(()=>notice('Room code copied.')).catch(()=>notice('Room code: '+state.code));return}
  if(c==='leave'||c==='stay'){confirmLeave=c==='leave';renderPanel();return}
  if(c==='reallyLeave')return channel.send({type:'leave'})
  if(c==='start')return channel.send({type:'start'})
  if(!state?.game)return
  if(c==='lock')return channel.send({type:'lock',round:state.game.round,rev:state.revision})
  if(c==='add'||'remove' in d){
    const actions=c==='add'?[...state.plan,{type:action,tile:selected,...(action==='build'?{building}:{})}]:state.plan.filter((_,i)=>i!==+d.remove)
    channel.send({type:'plan',round:state.game.round,rev:state.revision+1,actions})
  }
})
async function loadWorld(){
  if(scene||sceneLoading||worldFailed)return
  sceneLoading=true
  try{
    const {village}=await import('./world/scene.js');scene=await village($('#world'),pick)
    scene.sync(state?.game);scene.select(selected)
  }catch(error){console.error('Village renderer:',error);worldFailed=true;gridMode(true);notice('3D view unavailable. The tactical map is ready.')}
  finally{$('#loading')?.remove();sceneLoading=false}
}
render();channel.restore()
try{grid=(new URL(location.href).searchParams.get('view')||localStorage.getItem('frostfront.map'))==='tactical'}catch{}
if(grid){$('#loading').remove();gridMode(true)}else loadWorld()
