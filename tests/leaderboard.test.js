import test from 'node:test'
import assert from 'node:assert/strict'
import {leaderboard} from '../netlify/server/leaderboard.js'

test('immutable match records yield one best result per player with shared ranks for ties',async()=>{
  const rows=new Map()
  const store={
    async setJSON(key,result,{onlyIfNew}){
      assert.equal(onlyIfNew,true)
      if(!rows.has(key))rows.set(key,result)
    },
    async list(){return {blobs:[...rows.keys()].reverse().map(key=>({key}))}},
    async get(key){return rows.get(key)}
  }
  const rankings=leaderboard(()=>store)
  const record=(playerId,matchId,score,deliveries=1)=>rankings.record({
    matchId,playerId,player:{name:playerId,score,deliveries,deliveryPoints:deliveries*6,wood:0,candy:0,ice:0,gifts:0}
  })
  assert.deepEqual(await rankings.top(),[])
  await Promise.all([record('Holly','a',6),record('Holly','a',6),record('Holly','b',0,0),record('Pine','c',6),record('Snow','d',6,0)])
  assert.equal(rows.size,4)
  assert.deepEqual((await rankings.top()).map(({rank,name,score})=>[rank,name,score]),[[1,'Holly',6],[1,'Pine',6],[3,'Snow',6]])
})
