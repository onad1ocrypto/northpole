import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {modelPaths as paths} from './catalog.js'
const loader=new GLTFLoader()
const frostMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.88})
async function template(path){
  const {scene}=await loader.loadAsync('/assets/'+path+'.glb')
  scene.updateMatrixWorld(true)
  const pieces=[]
  scene.traverse(mesh=>{
    if(!mesh.isMesh)return
    const geo=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone()
    geo.applyMatrix4(mesh.matrixWorld)
    for(const key of Object.keys(geo.attributes))if(!['position','normal'].includes(key))geo.deleteAttribute(key)
    if(!geo.attributes.normal)geo.computeVertexNormals()
    const tint=mesh.material.color,colors=new Float32Array(geo.attributes.position.count*3)
    for(let j=0;j<colors.length;j+=3)tint.toArray(colors,j)
    geo.setAttribute('color',new T.BufferAttribute(colors,3));pieces.push(geo)
  })
  const combined=mergeGeometries(pieces)
  combined.computeBoundingBox()
  const box=combined.boundingBox,size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3())
  combined.translate(-center.x,-box.min.y,-center.z)
  pieces.forEach(g=>g.dispose())
  const mesh=new T.Mesh(combined,frostMaterial);mesh.castShadow=true;mesh.receiveShadow=true
  return {mesh,size}
}
export async function loadAssets(){
  const assets=Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([k,v])=>[k,await template(v)])))
  return (key,width,height)=>{
    const {mesh,size}=assets[key],object=mesh.clone()
    object.scale.setScalar(height?height/size.y:width/Math.max(size.x,size.z))
    return object
  }
}
