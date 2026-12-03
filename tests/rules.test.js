import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ACTIONS,applyAction,compareScore,newGame,preview,resolveRound} from '../src/game/rules.js'
const seats=[{id:'a',name:'Ada'},{id:'b',name:'Bo'}]
const act=(type,tile,building)=>({type,tile,building})
test('all six actions spend and award authoritative inventory',()=>{
  const g=newGame(seats),p=g.players[0]
  applyAction(g,p,act('gather',15));assert.equal(p.candy,4)
  applyAction(g,p,act('upgrade',8));applyAction(g,p,act('craft',8));assert.equal(p.gifts,2)
  applyAction(g,p,act('move',16));applyAction(g,p,act('deliver',23));assert.equal(p.deliveryPoints,6)
  p.pos=10;p.wood=2;applyAction(g,p,act('build',17,'bridge'));assert.equal(g.buildings[17].type,'bridge');assert.equal(p.wood,0)
  assert.equal(p.score,10);assert.equal(ACTIONS.length,6)
})
test('invalid plans, excessive AP, blocked crossings and cost failures leave state intact',()=>{
  const g=newGame(seats),before=structuredClone(g)
  for(const plan of [[act('craft',8),act('craft',8),act('craft',8)],[act('move',3)],[act('gather',999)],[act('build',9,'__proto__')],Array(4).fill(act('gather',15))]){
    assert.throws(()=>preview(g,'a',plan));assert.deepEqual(g,before)
  }
  g.players[0].pos=2;assert.throws(()=>preview(g,'a',[act('move',4)]))
})
test('weather restricts movement and production; a nearby beacon restores both',()=>{
  const g=newGame(seats),p=g.players[0];g.weather='Snowstorm'
  applyAction(g,p,act('gather',15));assert.equal(p.candy,3);assert.throws(()=>applyAction(g,p,act('move',16)))
  applyAction(g,p,act('build',9,'beacon'));applyAction(g,p,act('gather',15));assert.equal(p.candy,5)
  applyAction(g,p,act('move',16));assert.equal(p.pos,16)
})
test('rotating initiative decides conflicting moves independently of submission order',()=>{
  for(const round of [1,2]){
    const g=newGame(seats);g.round=round;g.players[1].pos=10
    const a=[act('move',9)], b=[act('move',9)], copy=structuredClone(g)
    resolveRound(g,{a,b});resolveRound(copy,{b,a});assert.deepEqual(g,copy)
    assert.equal(g.players[round-1].pos,9);assert.equal(g.log.filter(s=>s.includes('skipped')).length,1)
  }
})
test('five rounds, delivery ranking, resource tiebreak, and shared victory',()=>{
  const g=newGame(seats)
  for(let i=0;i<5;i++)resolveRound(g,{})
  assert.equal(g.finished,true);assert.deepEqual(g.winners,['a','b'])
  const [a,b]=g.players;b.candy++;assert.ok(compareScore(a,b)>0)
  a.deliveries++;assert.ok(compareScore(a,b)<0)
  b.deliveryPoints++;assert.ok(compareScore(a,b)>0)
  a.score++;assert.ok(compareScore(a,b)<0)
})
