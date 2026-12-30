'use strict'
const {eye}=require('./path')
const eps=.0001,gravity=-.0784
const cube=[[0,0,0,1,1,1]]
const finite=v=>v&&[v.x,v.y,v.z].every(n=>Number.isFinite(n)&&Math.abs(n)<=8)
const drag=(v,f)=>Math.abs(v*f)<.003?0:v*f

// Sweep the player's 0.6 x 1.8 box along one axis at a time. The broad
// phase includes fences extending above the cell below our feet.
function sweep(ground,me,v){
 const lo=[me.x-.3,me.y-eye,me.z-.3],hi=[me.x+.3,me.y-eye+1.8,me.z+.3]
 const d=[v.x,v.y,v.z],boxes=[]
 const from=lo.map((n,i)=>Math.floor(n+Math.min(0,d[i])+eps))
 const to=hi.map((n,i)=>Math.floor(n+Math.max(0,d[i])-eps))
 for(let x=from[0];x<=to[0];x++)for(let z=from[2];z<=to[2];z++){
  for(let y=from[1]-1;y<=to[1];y++){
   const b=ground.block(x,y,z)
   if(!b){
    if(y<from[1])continue
    return
   }
   if(/^(?:flowing_)?(?:lava|water)$|^(?:bubble_column|web|cobweb|powder_snow|ladder|scaffolding|vine)$/.test(b.name)&&y>=from[1])return
   const shapes=ground.shapes?.(x,y,z)??(b.boundingBox==='empty'?[]:cube)
   for(const s of shapes)boxes.push([x+s[0],y+s[1],z+s[2],x+s[3],y+s[4],z+s[5]])
  }
 }
 const clipped=[false,false,false]
 for(const axis of (Math.abs(v.x)>=Math.abs(v.z)?[1,0,2]:[1,2,0])){
  if(!d[axis])continue
  const a=(axis+1)%3,b=(axis+2)%3
  for(const s of boxes){
   if(hi[a]<=s[a]+eps||lo[a]>=s[a+3]-eps||hi[b]<=s[b]+eps||lo[b]>=s[b+3]-eps)continue
   const up=d[axis]>0
   const gap=up?s[axis]-hi[axis]:s[axis+3]-lo[axis]
   if(up?gap>=-eps&&gap<=d[axis]+eps:gap<=eps&&gap>=d[axis]-eps){
    d[axis]=gap
    clipped[axis]=true
   }
  }
  lo[axis]+=d[axis];hi[axis]+=d[axis]
 }
 return {x:d[0],y:d[1],z:d[2],clipped}
}

module.exports=function motion(ground,input){
 let velocity,wait=0,probe=0,grounded=false,age=0,notice='',impulses=0,falls=0
 function reset(){
  velocity=null;grounded=false;wait=probe=age=0;notice=''
 }
 function push(v,server=true){
  if(!finite(v))return
  const nonzero=Math.hypot(v.x,v.y,v.z)>.001
  if(!nonzero&&!velocity)return
  if(server&&nonzero)impulses++
  velocity={...v};wait=probe=age=0
 }
 function step(me){
  if(!me||!ground?.block)return false
  if(!velocity){
   if(probe-->0)return false
   probe=4
   const support=sweep(ground,me,{x:0,y:gravity,z:0})
   grounded=!!support?.clipped[1]&&Math.abs(support.y)<eps
   if(!support||grounded)return false
   falls++
   push({x:0,y:gravity,z:0},false)
  }
  const v=velocity
  const hit=sweep(ground,me,v)
  if(!hit){
   notice='Waiting for known terrain'
   grounded=false
   if(++wait>=40){velocity=null;probe=4;return 'blocked'}
   return true
  }
  if(++age>160){reset();notice='Waiting for server position';probe=100;return 'blocked'}
  wait=0
  const [cx,cy,cz]=hit.clipped
  const friction=grounded ? .546 : .91
  grounded=cy&&v.y<0
  const flags=[]
  if(cx||cz)flags.push('horizontal_collision')
  if(cy)flags.push('vertical_collision')
  const delta={x:cx?0:drag(v.x,friction),y:cy?gravity:(v.y-.08)*.98,z:cz?0:drag(v.z,friction)}
  input(me,hit.x,hit.z,{forced:true,y:me.y+hit.y,flags,delta})
  if(grounded&&!delta.x&&!delta.z){
   velocity=null;probe=0;notice='Landed (estimated)'
   return 'landed'
  }
  velocity=delta
  notice=grounded?'Sliding':v.y>0?'Rising':'Falling'
  return true
 }
 return {step,push,reset,busy:()=>!!velocity,grounded:()=>grounded,
  info:()=>({impulses,falls,notice}),check:()=>{probe=0}}
}
