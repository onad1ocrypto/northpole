import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
const debug=process.env.BROWSER_DEBUG_URL||'http://127.0.0.1:9225'
const site=process.env.GAME_URL||'http://localhost:8888'
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const tabs=[]
async function tab(mobile=false,tactical=true){
  const target=await (await fetch(debug+'/json/new?about:blank',{method:'PUT'})).json()
  const ws=new WebSocket(target.webSocketDebuggerUrl),pending=new Map(),errors=[]
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject})
  let serial=0
  ws.onmessage=({data})=>{
    const m=JSON.parse(data)
    if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)
    if(m.id&&pending.has(m.id)){const {resolve,reject}=pending.get(m.id);pending.delete(m.id);m.error?reject(Error(m.error.message)):resolve(m.result)}
  }
  function rpc(method,params={}){return new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
  async function run(expression){
    const r=await rpc('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text)
    return r.result.value
  }
  async function wait(expression,ms=30000){
    const until=Date.now()+ms
    while(Date.now()<until){if(await run(expression))return;await sleep(85)}
    throw Error('Timed out waiting for '+expression+'; '+await run('document.body.innerText.slice(0,600)')+'; '+errors.join(' | '))
  }
  const click=async selector=>{const q=JSON.stringify(selector);await wait('document.querySelector('+q+') && !document.querySelector('+q+').disabled');await run('document.querySelector('+q+').click()')}
  const obj={rpc,run,wait,click,errors,async close(){ws.close();await fetch(debug+'/json/close/'+target.id)}}
  tabs.push(obj);await rpc('Runtime.enable')
  await rpc('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:820,deviceScaleFactor:1,mobile})
  if(mobile)await rpc('Emulation.setTouchEmulationEnabled',{enabled:true})
  await rpc('Page.enable')
  const url=new URL(site);url.searchParams.set('view',tactical?'tactical':'3d')
  await rpc('Page.navigate',{url:url.href})
  await wait('document.querySelector("[data-cmd=solo]") && !document.querySelector("#loading")',90000)
  assert.equal(await run('!!document.querySelector("#world.tactical")'),tactical,'Requested map view must load')
  assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'))
  return obj
}
async function enter(t,kind,name,code=''){
  await t.click('[data-cmd=private]');await t.click('[data-cmd='+kind+']')
  for(const [key,val] of Object.entries({name,...(code?{code}:{})})){
    await t.run('(()=>{const el=document.querySelector("[name='+key+']");el.value='+JSON.stringify(val)+';el.dispatchEvent(new Event("input",{bubbles:true}))})()')
  }
  await t.click('#entry button');await t.wait('document.querySelector(".room-code")')
}
async function add(t,action,tile){
  await t.click('[data-action='+action+']')
  await t.run('(()=>{const el=document.querySelector("#target");el.value="'+tile+'";el.dispatchEvent(new Event("change",{bubbles:true}))})()')
  await t.click('[data-cmd=add]')
}
async function match(count){
  const players=[]
  for(let i=0;i<count;i++)players.push(await tab(i===count-1))
  const [host,...guests]=players;console.log(count+' browser seats opened.')

  await enter(host,'create',' Holly ')
  const code=await host.run('document.querySelector(".room-code").firstChild.textContent.trim()')
  for(const [i,t] of guests.entries())await enter(t,'join','Elf '+(i+2),code)
  for(const guest of guests)await guest.click('[data-cmd=ready]')
  await host.click('[data-cmd=start]')
  for(const t of players)await t.wait('document.querySelector("#timer")')
  await add(host,'craft',8);await add(host,'move',16);await add(host,'deliver',23)
  await host.wait('document.querySelectorAll(".queue li").length===3')
  for(const t of guests)assert.equal(await t.run('document.querySelectorAll(".queue li").length'),0)
  await host.rpc('Page.reload');await host.wait('document.querySelectorAll(".queue li").length===3')
  for(let r=1;r<=5;r++){
    console.log('Checking round '+r+' with '+count+' browsers');for(const t of players){
      await t.wait('document.querySelector(".match-head")?.textContent.includes("ROUND '+r+' / 5")')
      await t.click('[data-cmd=lock]')
    }
  }
  for(const t of players){
    await t.wait('document.querySelector("#panel h2")?.textContent==="Holly wins!"')
    assert.ok((await t.run('document.querySelector(".scores").textContent')).includes('6 pts'))
    assert.deepEqual(t.errors,[])
  }
  console.log(count+' real browser clients passed five rounds, private plans, reload/resume, delivery score, and matching results.')
  await Promise.all(players.map(t=>t.close()));tabs.splice(0,tabs.length)
}
async function solo(){
  const t=await tab(),observer=await tab(true)
  await t.click('[data-cmd=solo]')
  await t.wait('document.querySelector(".match-head")?.textContent.includes("SOLO")')
  const alias=await t.run('document.querySelector(".identity").textContent.split(" · ")[0]')
  await add(t,'craft',8);await add(t,'move',16);await add(t,'deliver',23)
  await t.wait('document.querySelectorAll(".queue li").length===3')
  await t.rpc('Page.reload');await t.wait('document.querySelectorAll(".queue li").length===3')
  async function finish(){
    for(let n=1;n<=5;n++){
      await t.wait('document.querySelector(".match-head")?.textContent.includes("ROUND '+n+' / 5")')
      await t.click('[data-cmd=lock]')
    }
    await t.wait('document.querySelector(".submission")?.textContent.includes("Score recorded")')
  }
  await finish()
  assert.equal(await t.run('document.querySelector(".final-score").textContent.trim()'),'6 points')
  await observer.click('[data-cmd=rankings]')
  const row='[...document.querySelectorAll(".global-ranks li")].filter(el=>el.textContent.includes('+JSON.stringify(alias)+'))'
  await observer.wait(row+'.length===1');assert.match(await observer.run(row+'[0].textContent'),/6 pts/)
  await t.click('[data-cmd=replay]');await finish()
  assert.equal(await t.run('document.querySelector(".final-score").textContent.trim()'),'0 points')
  await t.click('[data-cmd=rankings]');await t.wait(row+'.length===1');assert.match(await t.run(row+'[0].textContent'),/6 pts/)
  assert.deepEqual(t.errors,[]);assert.deepEqual(observer.errors,[])
  await Promise.all([t.close(),observer.close()]);tabs.splice(0,tabs.length)
  console.log('One-click solo, five rounds, reload, shared ranking, and personal-best replay passed.')
}
async function inspectWorld(mobile){
  const t=await tab(mobile,false)
  const point=await t.run('(()=>{const r=document.querySelector("canvas").getBoundingClientRect();return {x:r.x+r.width*.5,y:r.y+r.height*.53}})()')
  for(const type of ['mousePressed','mouseReleased'])await t.rpc('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1})
  assert.match(await t.run('document.querySelector("#tile-info").textContent'),/^[C-E][3-5]/,'A center tap should select a central tile')
  if(process.env.GAME_SCREENSHOT&&!mobile){const {data}=await t.rpc('Page.captureScreenshot',{format:'png'});await writeFile(process.env.GAME_SCREENSHOT,Buffer.from(data,'base64'))}
  await t.close();tabs.splice(tabs.indexOf(t),1);console.log((mobile?'Mobile':'Desktop')+' 3D scene rendered and tile selection passed.')
}
try{if(['localhost','127.0.0.1'].includes(new URL(site).hostname))await solo();if(process.env.CHECK_WORLD==='1'){await inspectWorld(false);await inspectWorld(true)}for(const count of (process.env.GAME_PLAYERS??'2,4').split(',').filter(Boolean).map(Number))await match(count)}
finally{await Promise.allSettled(tabs.map(t=>t.close()))}
