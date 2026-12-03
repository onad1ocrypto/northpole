import {upgradeWebSocket,onShutdown,type Context} from '@netlify/server'
import {roomService} from './rooms.js'
import {rankingsFor} from './leaderboard.js'

export const config = {path:['/ws','/api/leaderboard'],region:'fra',size:'small',scale:{min:0,max:1}}
const rooms = roomService()
onShutdown(()=>rooms.stop())

export default async function handler(request:Request, context:Context):Promise<Response> {
  const path = new URL(request.url).pathname
  if (path==='/api/leaderboard') {
    if (request.method!=='GET') return new Response('Method not allowed',{status:405,headers:{Allow:'GET'}})
    try {
      const entries=await rankingsFor(context).top()
      return Response.json({entries},{headers:{'Cache-Control':'no-store'}})
    } catch(error) {
      console.error('Could not read solo rankings:',error instanceof Error ? error.name : 'storage error')
      return Response.json({message:'Rankings are temporarily unavailable.'},{status:503})
    }
  }
  if(path!=='/ws')return new Response('Not found',{status:404})
  if(request.headers.get('upgrade')?.toLowerCase()!=='websocket')return new Response('NORTH POLE — Frostfront game server')
  const {socket,response}=upgradeWebSocket(request)
  rooms.connect(socket,rankingsFor(context))
  return response
}
