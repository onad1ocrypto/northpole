import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {newGame,preview,resolveRound} from '../../src/game/rules.js'
const send=(s,m)=>{if(s?.readyState===1)s.send(JSON.stringify(m))}
const reject=reason=>{throw new Error(reason)}
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code=()=>Array.from(randomBytes(5),b=>alphabet[b%alphabet.length]).join('')
export function roomService({now=Date.now,planningMs=45000}={}){
  const rooms=new Map(),links=new Map()
  function playerView(p){return {id:p.id,name:p.name,connected:!!p.socket,left:p.left,locked:p.locked,ready:p.ready}}
  function broadcast(r){
    for(const p of r.seats)send(p.socket,{type:'state',mode:r.mode,matchId:r.matchId,submission:r.submission,code:r.code,you:p.id,host:r.host,phase:r.phase,deadline:r.deadline,serverTime:now(),
      seats:r.seats.map(playerView),game:r.game,plan:p.plan,revision:p.rev})
  }
  function schedule(r,fn,ms){
    clearTimeout(r.timer);r.timer=setTimeout(()=>{if(rooms.has(r.code))fn()},ms);r.timer.unref?.()
  }
  function cleanup(r){
    clearTimeout(r.timer);clearTimeout(r.gc);rooms.delete(r.code)
    for(const p of r.seats)if(p.socket)links.delete(p.socket)
  }
  function idle(r){
    clearTimeout(r.gc)
    if(!r.seats.some(p=>p.socket)) {r.gc=setTimeout(()=>cleanup(r),10*60*1000);r.gc.unref?.()}
  }
  async function saveScore(r){
    if(r.mode!=='solo'||r.phase!=='results'||r.submission==='saved'||r.submission==='saving')return
    r.submission='saving';broadcast(r)
    try {
      await r.rankings.record({matchId:r.matchId,playerId:r.playerId,player:r.game.players[0]})
      r.submission='saved'
    } catch(error){
      console.error('Solo ranking write failed:',error?.name)
      r.submission='failed'
    }
    broadcast(r)
  }
  function startSolo(r){
    const p=r.seats[0]
    p.locked=false;p.rev=0;p.plan=[]
    r.matchId=randomUUID();r.game=newGame([p],'solo')
    r.phase='playing';r.submission=null;arm(r)
  }
  function next(r){
    if(r.phase!=='playing')return
    resolveRound(r.game,Object.fromEntries(r.seats.map(p=>[p.id,p.plan])))
    for(const s of r.seats){s.plan=[];s.locked=false;s.rev=0}
    if(r.game.finished){r.phase='results';r.deadline=0;clearTimeout(r.timer)}
    else arm(r)
    if(r.mode==='solo'&&r.game.finished){void saveScore(r);return}
    broadcast(r)
  }
  function arm(r){r.deadline=now()+planningMs;schedule(r,()=>next(r),planningMs)}
  function maybeResolve(r){
    const active=r.seats.filter(p=>!p.left)
    if(r.phase==='playing'&&(active.length<2||active.every(p=>p.locked)))next(r)
    else broadcast(r)
  }
  function attach(socket,r,p){
    if(p.socket&&p.socket!==socket){links.delete(p.socket);p.socket.close(1000,'Session resumed elsewhere')}
    clearTimeout(r.gc);links.set(socket,{r,p});p.socket=socket
    if(r.phase==='lobby'&&!r.seats.some(s=>s.id===r.host&&s.socket))r.host=p.id
    send(socket,{type:'session',code:r.code,id:p.id,token:p.token})
    broadcast(r)
  }
  function disconnect(socket){
    const link=links.get(socket);if(!link)return
    const {r,p}=link;links.delete(socket);p.socket=null
    if(r.phase==='lobby')p.ready=false
    if(r.phase==='lobby'&&r.host===p.id)r.host=r.seats.find(s=>s.socket)?.id??p.id
    broadcast(r);idle(r)
  }
  function process(socket,m,rankings){
    if(!m||typeof m!=='object')reject('Invalid message.')
    if(['solo','create','join','resume'].includes(m.type)){
      if(links.has(socket))reject('Leave the current room first.')
      if(m.type==='resume'){
        const r=rooms.get(m.code),p=r?.seats.find(s=>s.id===m.id&&s.token===m.token&&!s.left)
        if(!p){send(socket,{type:'expired',message:'This room or seat has expired.'});return}
        attach(socket,r,p);if(r.mode==='solo'&&r.phase==='results'&&r.submission!=='saved')void saveScore(r);return
      }
      let name=typeof m.name==='string'?m.name.trim():''
      let playerId
      if(m.type==='solo'){
        if(typeof m.profile!=='string'||!/^[-0-9a-f]{36}$/i.test(m.profile))reject('Invalid player profile.')
        playerId=createHash('sha256').update(m.profile).digest('hex')
        name ||= 'Elf '+playerId.slice(0,6).toUpperCase()
      }
      if(!name||name.length>20)reject('Use a name between 1 and 20 characters.')
      let r
      if(m.type==='create'||m.type==='solo'){
        if(rooms.size>=500)reject('The village is busy. Try again later.')
        let id=m.type==='solo'?randomUUID():code();while(rooms.has(id))id=code()
        r={code:id,mode:m.type==='solo'?'solo':'private',playerId,rankings,seats:[],phase:'lobby',game:null,deadline:0};rooms.set(id,r)
      }else{
        r=rooms.get(String(m.code).trim().toUpperCase())
        if(!r||r.mode!=='private')reject('Room code was not found.')
        if(r.phase!=='lobby'||r.seats.length>=4)reject('This room has started or is full.')
      }
      const p={id:randomUUID(),token:randomBytes(24).toString('hex'),name,ready:m.type==='create',left:false,locked:false,plan:[],rev:0}
      r.seats.push(p);r.host??=p.id;if(r.mode==='solo')startSolo(r);attach(socket,r,p);return
    }
    const link=links.get(socket);if(!link)reject('Join a room first.')
    const {r,p}=link
    if(r.phase==='playing'&&now()>=r.deadline)next(r)
    if(m.type==='leave'){
      links.delete(socket);p.socket=null;p.left=true;p.plan=[]
      if(r.phase==='lobby')r.seats=r.seats.filter(s=>s!==p)
      if(r.phase==='playing')r.game.players.find(o=>o.id===p.id).left=true
      if(r.host===p.id)r.host=(r.seats.find(s=>s.socket)||r.seats.find(s=>!s.left))?.id
      send(socket,{type:'left'})
      if(r.seats.every(s=>s.left))cleanup(r);else {maybeResolve(r);idle(r)}
      return
    }
    if(m.type==='retryScore'||m.type==='replay'){
      if(r.mode!=='solo'||r.phase!=='results'||m.matchId!==r.matchId)reject('No completed solo run.')
      if(m.type==='retryScore'){void saveScore(r);return}
      if(r.submission!=='saved')reject('Save this score before starting another run.')
      startSolo(r);broadcast(r);return
    }
    if(m.type==='ready'){
      if(r.phase!=='lobby'||typeof m.ready!=='boolean')reject('Readiness can only change in the lobby.')
      p.ready=m.ready;broadcast(r);return
    }
    if(m.type==='start'){
      if(r.host!==p.id||r.phase!=='lobby')reject('Only the lobby host can start.')
      if(r.seats.filter(s=>s.socket).length<2)reject('At least two connected players are required.')
      if(r.seats.some(s=>s.socket&&!s.ready))reject('Every connected player must be ready.')
      r.seats=r.seats.filter(s=>s.socket);r.game=newGame(r.seats);r.phase='playing';arm(r);broadcast(r);return
    }
    if(r.mode==='solo'&&m.matchId!==r.matchId)reject('That solo run has ended.')
    if(r.phase!=='playing'||m.round!==r.game.round||p.locked)reject('That turn has closed.')
    if(m.type==='plan'){
      if(!Number.isSafeInteger(m.rev)||m.rev!==p.rev+1)reject('Stale plan revision.')
      preview(r.game,p.id,m.actions)
      p.plan=m.actions.map(a=>({type:a.type,tile:a.tile,...(a.type==='build'?{building:a.building}:{})}));p.rev=m.rev
      send(socket,{type:'plan',plan:p.plan,revision:p.rev,round:r.game.round});return
    }
    if(m.type==='lock'){
      if(m.rev!==p.rev)reject('Wait for the latest plan to be saved.')
      p.locked=true;maybeResolve(r);return
    }
    reject('Unknown message.')
  }
  return {connect(socket,rankings){
    socket.onmessage=e=>{
      try{if(typeof e.data!=='string'||e.data.length>4096)reject('Message must be short JSON text.')
        process(socket,JSON.parse(e.data),rankings)
      }catch(err){send(socket,{type:'error',message:err.message})}
    }
    socket.onclose=()=>disconnect(socket)
  },stop(){for(const r of rooms.values()){for(const p of r.seats)p.socket?.close(1012,'Server restarting');cleanup(r)}}}
}
