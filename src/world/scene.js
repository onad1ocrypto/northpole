import {snowTexture} from './catalog.js'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { board, COLORS, STARTS } from '../game/board.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { loadAssets } from './assets.js'
const cell=1.6
const loc=id=>[(board[id].x-3)*cell,(board[id].z-3)*cell]
const mat=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.82,...extra})
const box=(x,y,z,r=.04)=>new RoundedBoxGeometry(x,y,z,1,r)
export async function village(host,onPick){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'})
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.setClearColor(0x000000,0)
  host.prepend(renderer.domElement);renderer.domElement.setAttribute('aria-label','Interactive 3D North Pole village')
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-9,9,9,-9,.1,120)
  camera.position.set(13,14,18)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.enableDamping=true;controls.enablePan=true;controls.minZoom=.65;controls.maxZoom=2.7
  controls.minPolarAngle=.3;controls.maxPolarAngle=1.06;controls.target.y=.35
  controls.update();controls.saveState()
  const hemi=new T.HemisphereLight(0xfffaf1,0xacbfc2,1.65),sun=new T.DirectionalLight(0xffe2ad,2.0)
  sun.position.set(-6,15,8);sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10});sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.025
  scene.add(hemi,sun)
  const put=(geometry,material,x,y,z,parent=scene)=>{
    const m=new T.Mesh(geometry,material);m.position.set(x,y,z);m.receiveShadow=true;parent.add(m);return m
  }
  put(box(13.2,.62,13.2,.22),mat(0x44746e),0,-.49,0)
  put(box(13.18,.09,13.18,.04),mat(0xc8a668),0,-.43,0)
  put(box(13.13,.25,13.13,.11),mat(0x8eb7b9),0,-.18,0)
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=128
  const ctx=shadowCanvas.getContext('2d'),grad=ctx.createRadialGradient(64,64,0,64,64,62)
  grad.addColorStop(0,'rgba(28,62,56,.42)');grad.addColorStop(1,'rgba(28,62,56,0)');ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
  const under=put(new T.PlaneGeometry(20,20),new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false}),0,-.88,0);under.rotation.x=-Math.PI/2
  const texture=await new T.TextureLoader().loadAsync('/assets/'+snowTexture)
  texture.colorSpace=T.SRGBColorSpace
  const snow=[mat(0xfffaf1,{map:texture}),mat(0xf4fffc,{map:texture})],ice=mat(0x75c6d0,{roughness:.25})
  put(box(13.05,.12,13.05,.09),mat(0xe7ede0),0,-.07,0)
  const blocks=[box(cell-.025,.17,cell-.025),box(cell-.025,.1,cell-.025)]
  const targets=[],decor=new T.Group();scene.add(decor)
  const white=mat(0xfff8df),red=mat(0xba3a3e),crystal=mat(0x59babf,{metalness:.18}),gold=mat(0xfbc56e,{emissive:0xed871b,emissiveIntensity:.47})
  const candyGeo=new T.CylinderGeometry(.047,.05,.45,8),stripe=new T.CylinderGeometry(.052,.052,.071,8)
  const shard=new T.OctahedronGeometry(.18),bulb=new T.SphereGeometry(.045,8,6)
  const make=await loadAssets()
  function model(key,width,x,z,rot=0,height,parent=decor){
    const m=make(key,width,height);m.position.set(x,.1,z);m.rotation.y=rot;parent.add(m);return m
  }
  const cabins=['workshop','lodge','stable','sorting']
  const structures=new Map()
  function lights(x,z){
    for(let i=-2;i<=2;i++)put(bulb,gold,x+i*.16,.67+Math.abs(i)*.035,z+.47,decor)
  }
  for(const t of board){
    const [x,z]=loc(t.id),wet=['river','bridge'].includes(t.kind)
    const tile=put(blocks[+wet],wet?ice:snow[(t.x+t.z)%2],x,wet?-.045:0,z)
    tile.userData.tile=t.id;targets.push(tile)
    if(t.kind==='workshop'){ model(cabins[STARTS.indexOf(t.id)],1.13,x-.14,z-.18,.23);lights(x,z) }
    if(t.kind==='wood'){
      model('pine',0,x-.21,z-.15,.3,1.05);model('fir',0,x+.24,z+.08,1.2,.8)
    }
    if(t.kind==='ice'){
      model('rock',.52,x-.14,z-.1,.5)
      for(let i=0;i<3;i++){const m=put(shard,crystal,x+.12*i,.24,z+.1*Math.cos(i),decor);m.scale.set(.7,2+i*.2,.7);m.rotation.z=(i-1)*.3}
    }
    if(t.kind==='candy'){
      for(let i=0;i<2;i++){
        const cane=new T.Group();decor.add(cane);cane.position.set(x+(i-.5)*.31,.1,z+(i-.5)*.21);cane.rotation.z=i?.16:-.12
        put(candyGeo,white,0,.23,0,cane)
        for(let j=0;j<3;j++)put(stripe,red,0,.10+j*.13,0,cane)
        const hook=put(new T.TorusGeometry(.09,.047,7,12,Math.PI),red,.09,.45,0,cane);hook.rotation.y=.05
      }
    }
    if(t.kind==='bridge')model('bridge',1.52,x,z,Math.PI/2)
    if(t.kind==='depot'){model('mail',.52,x+.25,z-.22,.25);model('shelf',.61,x-.35,z-.3);if(t.x===2)model('santa',0,x-.20,z+.28,.4,.66)}
  }
  // The village fringe frames the 49 playable tiles without obscuring their centers.
  const pineCap=new T.ConeGeometry(.26,.58,7),snowCap=mat(0xeaf4e9),fenceWood=mat(0x956940)
  const post=box(.07,.33,.07),rail=box(.83,.075,.055)
  function frostedFir(x,z,h){
    model('pine',0,x,z,.5,h)
    const cap=put(pineCap,snowCap,x,h*.79,z,decor);cap.scale.setScalar(h*.74)
  }
  for(const [x,z,h] of [[-5.95,-5.75,1.75],[-5.45,-5.97,1.21],[-3.8,-5.98,1.2],[-2.7,-5.92,1.65],[2.0,-5.94,1.35],[4.5,-5.98,1.72],[5.76,-5.75,1.3],[-5.94,-3.8,1.5],[-6.0,-2.8,.92],[-5.94,1.1,1.44],[-5.88,4.0,1.4],[5.97,1.55,.94],[5.93,4.78,1.26]])frostedFir(x,z,h)
  model('lodge',1.05,-4.65,-5.95,.4);model('workshop',1.22,3.16,-5.88,-.2)
  for(const x of [-4.4,-3.56,-2.72,2.0,2.84,3.68]){
    put(post,fenceWood,x,.12,6.02,decor);put(rail,fenceWood,x+.41,.18,6.02,decor);put(bulb,gold,x,.32,6.02,decor)
  }
  const heroTree=model('pine',0,5.85,-3.5,.15,2.25)
  for(let i=0;i<15;i++){
    const y=.52+i*.095,r=.37*(1-i/19),angle=i*1.56
    put(bulb,i%3===0?red:gold,heroTree.position.x+Math.cos(angle)*r,y,heroTree.position.z+Math.sin(angle)*r,decor)
  }
  put(shard,gold,5.85,2.39,-3.5,decor)
  // Bake stationary props by material so hundreds of candy stripes and lights share draw calls.
  decor.updateMatrixWorld(true)
  const batches=new Map()
  decor.traverse(m=>{
    if(!m.isMesh)return
    const g=(m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone()).applyMatrix4(m.matrixWorld)
    const list=batches.get(m.material)??[];list.push(g);batches.set(m.material,list)
  })
  decor.clear()
  for(const [material,parts] of batches){
    // Templates have vertex colors; procedural meshes sharing a material use matching geometry attributes.
    const merged=mergeGeometries(parts)
    if(!merged)continue
    const m=new T.Mesh(merged,material);m.castShadow=true;m.receiveShadow=true;decor.add(m);parts.forEach(p=>p.dispose())
  }
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true
  const sparks=[],sparkShape=new T.OctahedronGeometry(.12),parcelShape=box(.23,.2,.2)
  const effectMat={build:gold,upgrade:gold,deliver:red,craft:red,gather:crystal}
  let effectKey=''
  const ringGeometry=new T.EdgesGeometry(new T.BoxGeometry(1.47,.045,1.47))
  const marker=new T.LineSegments(ringGeometry,new T.LineBasicMaterial({color:0xa83327}));scene.add(marker);marker.visible=false
  const flakes=new Float32Array(160*3)
  for(let i=0;i<flakes.length;i+=3){flakes[i]=Math.random()*15-7.5;flakes[i+1]=Math.random()*6;flakes[i+2]=Math.random()*15-7.5}
  const flakeGeo=new T.BufferGeometry();flakeGeo.setAttribute('position',new T.BufferAttribute(flakes,3))
  const snowFall=new T.Points(flakeGeo,new T.PointsMaterial({color:0xffffff,size:.047,transparent:true,opacity:.65,depthWrite:false}));scene.add(snowFall)
  const units=new Map(),unitRing=new T.CylinderGeometry(.22,.25,.075,20)
  let storm=false,last=performance.now(),effectUntil=0
  function sync(g){
    const key=g?g.round+'-'+g.finished:''
    if(key!==effectKey){
      effectKey=key
      for(const event of g?.effects??[]){
        if(!effectMat[event.type])continue
        const [x,z]=loc(event.tile),shape=['craft','deliver'].includes(event.type)?parcelShape:sparkShape
        const obj=put(shape,effectMat[event.type],x,.3,z)
        sparks.push({obj,x,z,start:performance.now(),slot:event.slot})
      }
    }
    renderer.shadowMap.needsUpdate=true
    storm=g?.weather==='Snowstorm'
    snowFall.material.size=storm?.073:.041
    const players=g?.players??[{id:'village',slot:0,pos:8}]
    for(const [id,u] of units)if(!players.some(p=>p.id===id&&!p.left)){scene.remove(u.group);units.delete(id)}
    for(const p of players.filter(p=>!p.left)){
      let u=units.get(p.id);const [x,z]=loc(p.pos)
      if(!u){
        const group=new T.Group();scene.add(group);group.position.set(x+.38,.11,z+.43)
        put(unitRing,mat(COLORS[p.slot]),0,.02,0,group)
        const elf=model('elf',0,0,0,.55,.68,group)
        u={group,elf};units.set(p.id,u)
      }
      u.x=x+.38;u.z=z+.43
    }
    for(const [key,b] of Object.entries(g?.buildings??{})){
      if(board[key].kind===b.type||structures.has(key))continue
      const [x,z]=loc(+key);structures.set(key,model(b.type,1.17,x,z,b.type==='bridge'?Math.PI/2:.2))
    }
    if(!g){for(const obj of structures.values())decor.remove(obj);structures.clear()}
  }
  sync(null)
  let down=null
  const canvas=renderer.domElement,ray=new T.Raycaster()
  canvas.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY]})
  canvas.addEventListener('pointerup',e=>{
    if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>6)return
    // A pointer can arrive after loading or a camera reset but before the next animation frame.
    scene.updateMatrixWorld(true);camera.updateMatrixWorld()
    const rect=canvas.getBoundingClientRect()
    ray.setFromCamera(new T.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera)
    const hit=ray.intersectObjects(targets,false)[0];if(hit)onPick(hit.object.userData.tile)
  })
  const resize=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return
    const aspect=w/h,half=Math.max(6.1,9.25/aspect)
    Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half});camera.updateProjectionMatrix();renderer.setSize(w,h,false)}
  new ResizeObserver(resize).observe(host);resize()
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  renderer.setAnimationLoop(now=>{
    if(document.hidden||host.classList.contains('tactical')){last=now;return}
    if(now-last<1000/25)return
    const dt=Math.min(.07,(now-last)/1000);last=now;controls.update()
    for(const u of units.values()){
      const pos=u.group.position,dx=u.x-pos.x,dz=u.z-pos.z,moving=Math.hypot(dx,dz)>.025
      pos.x+=dx*Math.min(1,dt*6);pos.z+=dz*Math.min(1,dt*6)
      u.elf.position.y=.095+(!reduced&&moving?Math.abs(Math.sin(now*.017))*.17:0)
      if(moving)u.elf.rotation.y=Math.atan2(dx,dz)
    }
    if(!reduced){for(let i=0;i<flakes.length;i+=3){flakes[i+1]-=dt*(storm?2:.48);flakes[i]+=dt*(storm?.8:.07);if(flakes[i+1]<0){flakes[i+1]=6;if(flakes[i]>7.5)flakes[i]-=15}}flakeGeo.attributes.position.needsUpdate=true}
    for(let i=sparks.length-1;i>=0;i--){
      const s=sparks[i],age=(now-s.start)/1250
      if(age>=1){scene.remove(s.obj);sparks.splice(i,1);continue}
      s.obj.position.set(s.x+.15*Math.sin(age*4+s.slot),.3+age*1.2,s.z);s.obj.rotation.y=age*5;s.obj.scale.setScalar(Math.min(1,(1-age)*4))
    }
    marker.position.y=effectUntil>now?.16+.045*Math.sin(now*.018):.13
    renderer.render(scene,camera)
  })
  return {sync,select(id){const [x,z]=loc(id);marker.visible=true;marker.position.set(x,.13,z);effectUntil=performance.now()+450},
    zoom(factor){camera.zoom=T.MathUtils.clamp(camera.zoom*factor,.65,2.7);camera.updateProjectionMatrix()},reset(){controls.reset();resize()}}
}
