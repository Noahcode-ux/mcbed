'use strict'
const avoid=/(?:lava|water|fire|campfire|magma|cactus|powder_snow|wither_rose|berry_bush|cobweb|portal|pointed_dripstone|bubble_column|slime|honey_block|scaffolding|web$)/
const pass=b=>!!b&&!avoid.test(b.name)&&b.boundingBox==='empty'
const solid=b=>!!b&&!avoid.test(b.name)&&b.boundingBox==='block'&&!/(?:wall$|fence|gate|bars|pane|door|bed$|carpet|chest|slab|stairs|cake|snow_layer|chain|skull|lantern|anvil|leaves|sign|torch|pot$|rail|pressure_plate)/.test(b.name)
const eye=1.62
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function route(ground,me,p,radius=1.8){
 const cache=new Map()
 const read=(x,y,z)=>{
  const id=x+','+y+','+z
  if(!cache.has(id))cache.set(id,ground.block(x,y,z))
  return cache.get(id)
 }
 const clear=(x,y,z)=>pass(read(x,y,z))
 const stand=(x,y,z)=>solid(read(x,y-1,z))&&clear(x,y,z)&&clear(x,y+1,z)
 const start={x:Math.floor(me.x),z:Math.floor(me.z),y:Math.round(me.y-eye),steps:[]}
 if(!stand(start.x,start.y,start.z))return {error:'Standing block unknown or uneven'}
 const key=(x,y,z)=>x+' '+y+' '+z
 const seen=new Set([key(start.x,start.y,start.z)])
 // Only search a local section of long routes. Pick a reachable frontier
 // closer to the destination, then replan as more terrain arrives.
 const remaining=(x,y,z)=>Math.hypot(x+.5-p.x,y+eye-p.y,z+.5-p.z)
 const initial=remaining(start.x,start.y,start.z)
 let best=initial-1,frontier
 const queue=[start]
 for(let i=0;i<queue.length&&i<540;i++){
  const {x,y,z,steps}=queue[i],r=Math.hypot(x+.5-p.x,z+.5-p.z)
  if(r<=radius&&Math.abs(y+eye-p.y)<.8)return {steps}
  if(steps.length>=16){
   const score=remaining(x,y,z)
   if(initial>12&&score<best){best=score;frontier=steps}
   continue
  }
  const dirs=[[0,1],[1,0],[-1,0],[0,-1]]
  dirs.sort(([a,b],[c,d])=>Math.hypot(x+a+.5-p.x,z+b+.5-p.z)-Math.hypot(x+c+.5-p.x,z+d+.5-p.z))
  for(const [dx,dz] of dirs){
   const u=x+dx,v=z+dz
   for(const h of [y,y+1,y-1]){
    if(seen.has(key(u,h,v))||!stand(u,h,v))continue
    if(h>y&&(!clear(x,y+2,z)||!clear(x,y+3,z)||!clear(u,h+2,v)))continue
    if(h<y&&!clear(u,y+1,v))continue
    seen.add(key(u,h,v))
    queue.push({x:u,y:h,z:v,steps:[...steps,{x:u+.5,y:h+eye,z:v+.5}]})
    break
   }
  }
 }
 if(frontier)return {steps:frontier}
 return {error:'No clear path using one-block steps'}
}
module.exports={route,distance,eye,solid,pass}
