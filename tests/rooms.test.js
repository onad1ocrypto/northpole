import {test} from 'node:test'
import assert from 'node:assert/strict'
import {roomService} from '../netlify/server/rooms.js'
function peer(service){
  const messages=[];const socket={readyState:1,send:data=>messages.push(JSON.parse(data)),close(){this.onclose?.()}}
  service.connect(socket)
  return {messages,socket,send:(type,fields={})=>socket.onmessage({data:JSON.stringify({...fields,type})}),last:type=>messages.findLast(m=>m.type===type)}
}
function setup(planningMs=45000){
  const service=roomService({planningMs}),a=peer(service),b=peer(service)
  a.send('create',{name:'Aurora'});const session=a.last('session')
  b.send('join',{name:'Bell',code:session.code});b.send('ready',{ready:true});a.send('start')
  return {service,a,b,session}
}
test('private planning, revision checks, resume and replay protection',()=>{
  const {service,a,b,session}=setup()
  a.send('plan',{round:1,rev:1,actions:[{type:'craft',tile:8}]})
  assert.equal(a.last('plan').plan.length,1);assert.equal(b.last('state').plan.length,0)
  a.send('plan',{round:1,rev:1,actions:[]});assert.match(a.last('error').message,/revision/)
  a.socket.close();const c=peer(service);c.send('resume',session)
  assert.equal(c.last('state').plan.length,1);assert.equal(b.last('state').plan.length,0)
  const bad=peer(service);bad.send('resume',{...session,token:'wrong'});assert.ok(bad.last('expired'))
  c.send('lock',{round:1,rev:1});b.send('lock',{round:1,rev:0})
  c.send('lock',{round:1,rev:1});assert.ok(c.last('error'))
  const game=c.last('state').game;assert.equal(game.round,2);assert.equal(game.players[0].gifts,1)
  b.send('leave');assert.deepEqual(c.last('state').game.winners,[session.id]);service.stop()
})
test('timer resolves accepted unlocked actions and opens a fresh round',async()=>{
  const {service,a}=setup(35)
  try {
    a.send('plan',{round:1,rev:1,actions:[{type:'craft',tile:8}]})
    await new Promise(r=>setTimeout(r,48))
    assert.equal(a.last('state').game.round,2);assert.equal(a.last('state').game.players[0].gifts,1)
  }finally{service.stop()}
})

test('solo completes five rounds, retries the authoritative score and rejects stale turns after replay',async()=>{
  const service=roomService(),records=[]
  let available=false
  const rankings={async record(result){if(!available)throw new Error('Store unavailable');records.push(result)}}
  const a=peer(service);service.connect(a.socket,rankings)
  a.send('solo',{profile:'92739336-25a3-4154-a0ef-f69955a33199',score:9999})
  const initial=a.last('state'),matchId=initial.matchId
  assert.equal(initial.phase,'playing');assert.equal(initial.seats.length,1)
  a.send('plan',{round:1,rev:1,matchId,actions:[{type:'craft',tile:8},{type:'move',tile:16},{type:'deliver',tile:23}]})
  for(let round=1;round<=5;round++)a.send('lock',{round,rev:round===1?1:0,matchId,score:9999})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(a.last('state').game.players[0].score,6);assert.equal(a.last('state').submission,'failed')
  available=true;a.send('retryScore',{matchId});await new Promise(resolve=>setImmediate(resolve))
  assert.equal(a.last('state').submission,'saved');assert.equal(records[0].player.score,6)
  a.send('retryScore',{matchId});assert.equal(records.length,1)
  a.send('replay',{matchId});assert.notEqual(a.last('state').matchId,matchId);assert.equal(a.last('state').game.round,1)
  a.send('lock',{round:1,rev:0,matchId});assert.match(a.last('error').message,/ended/)
  a.send('leave');assert.equal(records.length,1);service.stop()
})
test('host cannot start a private match until every connected seat is ready',()=>{
  const service=roomService(),a=peer(service),b=peer(service)
  a.send('create',{name:'A'});b.send('join',{name:'B',code:a.last('session').code})
  a.send('start');assert.match(a.last('error').message,/ready/);assert.equal(a.last('state').phase,'lobby')
  b.send('ready',{ready:true});assert.ok(a.last('state').seats.every(p=>p.ready))
  a.send('start');assert.equal(a.last('state').phase,'playing');service.stop()
})
