const key='frostfront.seat.v1'
export function client(onUpdate,onNotice){
  let ws,session,state=null,pending=null,connecting=false,lag=0,retry=null,version=0
  try{session=JSON.parse(sessionStorage.getItem(key))}catch{}
  const store=s=>{session=s;try{if(s)sessionStorage.setItem(key,JSON.stringify(s));else sessionStorage.removeItem(key)}catch{}}
  function update(){onUpdate(state,{connecting,busy:!!pending,offset:lag})}
  function connect(first){
    clearTimeout(retry);const gen=++version
    connecting=true;update()
    const url=new URL('/ws',location.href);url.protocol=location.protocol==='https:'?'wss:':'ws:'
    ws=new WebSocket(url)
    ws.onopen=()=>{if(gen===version)ws.send(JSON.stringify(session?{...session,type:'resume'}:first))}
    ws.onmessage=({data})=>{
      if(gen!==version)return
      const m=JSON.parse(data)
      if(m.type==='session'){store({code:m.code,id:m.id,token:m.token});return}
      connecting=false
      if(m.type!=='state'||pending!=='plan'||m.revision>state?.revision||m.game?.round!==state?.game?.round)pending=null
      if(m.type==='state'){lag=m.serverTime-Date.now();state=m}
      if(m.type==='plan'&&state&&state.game.round===m.round){state.plan=m.plan;state.revision=m.revision}
      if(m.type==='error')onNotice(m.message)
      if(m.type==='expired'||m.type==='left'){store(null);state=null;ws.close();if(m.message)onNotice(m.message)}
      update()
    }
    ws.onclose=e=>{
      if(gen!==version)return
      pending=null
      if(session&&e.reason==='Session resumed elsewhere'){store(null);state=null;onNotice(e.reason)}
      connecting=!!session;update()
      if(session)retry=setTimeout(()=>connect(),1100)
      else if(e.code!==1000 && !state)onNotice('Could not connect to the game server. Try again.')
    }
  }
  return {restore(){if(session)connect()},enter(type,name,code,profile){ 
    if(ws){++version;ws.close()}connect({type,name,code,profile})
  },send(m){
    if(ws?.readyState!==WebSocket.OPEN||pending||connecting)return
    pending=m.type;ws.send(JSON.stringify({...m,matchId:state?.matchId}));update()
  }}
}
