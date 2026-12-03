import { board, STARTS, distance, tileName } from './board.js'
export const ACTIONS = ['move','gather','build','craft','deliver','upgrade']
export const stockValue = p => p.wood + p.candy + 2*p.ice + 3*p.gifts
const near = (a,b) => distance(a,b) <= 1
export function newGame(seats, mode='private') {
  return {
    mode, round:1, weather:'Clear Snow', finished:false, log:[], effects:[], winners:[],
    players:seats.map(({id,name},i)=>({id,name,slot:i,pos:STARTS[i],wood:2,candy:2,ice:1,gifts:0,score:0,deliveryPoints:0,deliveries:0,left:false})),
    buildings:Object.fromEntries(board.filter(t=>t.kind==='workshop'||t.kind==='bridge').map(t=>[t.id,{type:t.kind,level:1,owner:null}]))
  }
}
export function kindAt(game,id) { return game.buildings[id]?.type ?? board[id]?.kind }
const hasBeacon = (g,p) => Object.entries(g.buildings).some(([id,b])=>b.type==='beacon' && distance(+id,p.pos)<=2)
function canReach(g,p,target) {
  const max = g.weather==='Snowstorm' && !hasBeacon(g,p) ? 1 : 2
  const seen=new Set([p.pos]); let frontier=[p.pos]
  for(let step=0;step<max;step++){
    const next=[]
    for(const from of frontier) for(const t of board) {
      if(distance(from,t.id)!==1 || seen.has(t.id) || kindAt(g,t.id)==='river' || g.players.some(other=>!other.left && other.id!==p.id && other.pos===t.id)) continue
      if(t.id===target) return true
      seen.add(t.id); next.push(t.id)
    }
    frontier=next
  }
  return false
}
const costs={workshop:{wood:2,candy:1},bridge:{wood:2},beacon:{wood:1,ice:1}}
const fail = message => {throw new Error(message)}
function pay(p,cost) {
  for(const [res,n] of Object.entries(cost)) if(p[res]<n) fail('Requires '+Object.entries(cost).map(([k,v])=>v+' '+k).join(' + ')+'.')
  for(const [res,n] of Object.entries(cost)) p[res]-=n
}
export function applyAction(g,p,a) {
  if(!a || !ACTIONS.includes(a.type) || !Number.isInteger(a.tile) || !board[a.tile]) fail('Choose a valid action and tile.')
  const t=a.tile,k=kindAt(g,t),b=g.buildings[t]
  if(a.type==='move'){
    if(!canReach(g,p,t)) fail('Choose a reachable tile within movement range.')
    p.pos=t; return 'moved to '+tileName(t)
  }
  if(!near(p.pos,t)) fail('Move within one tile of the target.')
  switch(a.type){
    case 'gather':
      if(!['wood','candy','ice'].includes(k)) fail('Choose a forest, candy grove or crystal deposit.')
      p[k]+=g.weather==='Snowstorm' && !hasBeacon(g,p)?1:2
      return 'gathered '+k
    case 'build':
      if(!Object.hasOwn(costs,a.building)) fail('Choose a building type.')
      if(k!==(a.building==='bridge'?'river':'snow')) fail(a.building==='bridge'?'Build a bridge on the river.':'Build on open snow.')
      if(g.players.some(o=>o.id!==p.id&&!o.left&&o.pos===t)) fail('Another elf occupies that tile.')
      pay(p,costs[a.building]);g.buildings[t]={type:a.building,level:1,owner:p.id};p.score+=2
      return 'built a '+a.building
    case 'craft':
      if(k!=='workshop') fail('Choose a nearby workshop.')
      pay(p,{wood:1,candy:1});p.gifts+=b.level;return 'crafted '+b.level+' gift'+(b.level===1?'':'s')
    case 'deliver':
      if(k!=='depot') fail('Choose a delivery post.')
      pay(p,{gifts:1});p.deliveries++;p.deliveryPoints+=6;p.score+=6;return 'delivered a gift (+6)'
    case 'upgrade':
      if(k!=='workshop'||b.level>=3) fail('Choose a workshop below level 3.')
      if(b.owner && b.owner!==p.id) fail('This workshop belongs to another player.')
      pay(p,{wood:1,ice:1});b.level++;b.owner=p.id;p.score+=2;return 'upgraded a workshop'
  }
}
export function preview(g,id,plan) {
  if(!Array.isArray(plan)||plan.length>3) fail('A plan allows up to three actions.')
  const copy=structuredClone(g),p=copy.players.find(o=>o.id===id)
  if(!p||p.left||copy.finished) fail('This player cannot act.')
  for(const a of plan) applyAction(copy,p,a)
  return copy
}
export const compareScore = (a,b) => b.score-a.score || b.deliveryPoints-a.deliveryPoints || b.deliveries-a.deliveries || stockValue(b)-stockValue(a)
export function resolveRound(g,plans) {
  if(g.finished) return
  g.log=[];g.effects=[]
  const players=g.players
  for(let slot=0;slot<3;slot++) for(let i=0;i<players.length;i++){
    const p=players[(i+g.round-1)%players.length],a=plans[p.id]?.[slot]
    if(!a||p.left) continue
    try {g.log.push(p.name+' '+applyAction(g,p,a)+'.');g.effects.push({type:a.type,tile:a.tile,slot:p.slot})}
    catch(error){g.log.push(p.name+' • '+a.type+' skipped. '+error.message)}
  }
  if(g.round===5||(g.mode!=='solo' && players.filter(p=>!p.left).length<2)){
    g.finished=true
    const ranked=players.filter(p=>!p.left).sort(compareScore)
    g.winners=ranked.filter(p=>!compareScore(p,ranked[0])).map(p=>p.id)
  } else {
    g.round++;g.weather=g.round%2===0?'Snowstorm':'Clear Snow'
  }
}
