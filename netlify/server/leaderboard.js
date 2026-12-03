import {getStore} from '@netlify/blobs'
import {stockValue} from '../../src/game/rules.js'

// Each finished run owns an immutable record. Concurrent matches never overwrite a shared score table.
export function leaderboard(storeForRequest) {
  return {
    async record({matchId, playerId, player}) {
      const result = {
        name: player.name, score: player.score, deliveries: player.deliveries,
        deliveryPoints: player.deliveryPoints, stock: stockValue(player)
      }
      const weights = [result.score, result.deliveryPoints, result.deliveries, result.stock]
      // Five rounds and three AP keep every metric well below this sort-key ceiling.
      const order = weights.map(value => String(99999 - value).padStart(5,'0')).join('-')
      await storeForRequest().setJSON('runs/'+order+'/'+playerId+'/'+matchId,result,{onlyIfNew:true})
    },
    async top() {
      const store = storeForRequest()
      const {blobs} = await store.list({prefix:'runs/'})
      const seen = new Set(), keys = []
      for (const key of blobs.map(blob => blob.key).sort()) {
        const [,order,playerId] = key.split('/')
        if (seen.has(playerId)) continue
        seen.add(playerId)
        keys.push({key,order})
        if (keys.length===50) break
      }
      const entries=await Promise.all(keys.map(({key})=>store.get(key,{type:'json'})))
      let rank=0
      return entries.map((entry,i)=>{
        if(i===0 || keys[i].order!==keys[i-1].order) rank=i+1
        return {...entry,rank}
      })
    }
  }
}
export function rankingsFor(context) {
  const scope = process.env.NETLIFY_DEV === 'true' ? 'local' : context.deploy.context
  return leaderboard(()=>getStore({name:'frostfront-solo-'+scope,consistency:'strong'}))
}
