'use strict'
const {route,distance,eye,solid,pass}=require('./path')
const range=require('./range')
const grounded={flags:['vertical_collision'],velocity:-.0784}
const centre=p=>({x:Math.floor(p.x)+.5,y:p.y,z:Math.floor(p.z)+.5})
// Small cardinal steps. Recheck each landing. Never advance into unknown terrain.
module.exports=function walker(ground,snapshot,input){
 let edge,wait=0,waypoints=[],plannedFor
 function step(target,mode,expired){
  const me=snapshot().me
  if(!me)return {stop:'Waiting for location'}
  const inactive=!target||!(target.d<=range.blocks)||expired
  if(!edge){
   if(inactive)return {stop:expired?'Time limit':!target?'Owner no longer visible':'Owner outside '+range.blocks+' blocks'}
   const p=target.p
   const arrival=mode==='come'?1.25:1.9
   if(distance(me,p)<=arrival&&Math.abs(p.y-me.y)<.8){
    if(mode==='come')return {stop:'Within 1.25 blocks (estimated) • facing owner'}
    waypoints=[]
    return {note:'Following • close'}
   }
   if(wait-->0)return {note:'Waiting for a clear path'}
   if(!waypoints.length||distance(p,plannedFor)>1.5||Math.abs(p.y-plannedFor.y)>.8){
    const plan=route(ground,me,p,mode==='come'?arrival:1.8)
    if(plan.error){
     if(mode==='come')return {stop:plan.error}
     wait=10
     return {note:plan.error}
    }
    plannedFor={...p}
    waypoints=plan.steps.slice(0,6)
   }
   const middle=centre(me)
   const goal=distance(me,middle)>.02?middle:waypoints.shift()
   if(goal&&(distance(me,goal)>1.01||Math.abs(me.y-goal.y)>1.01))return {stop:'Position changed'}
   if(!goal)return {stop:'Close to owner'}
   edge={goal,from:{...me},velocity:0,tick:0}
   wait=0
  }
  const {goal,from}=edge
  const up=goal.y-from.y>.5,down=goal.y-from.y<-.5
  if(++edge.tick>24)return {stop:'Step timed out'}
  const floor=Math.round(goal.y-eye),bx=Math.floor(goal.x),bz=Math.floor(goal.z)
  if(!solid(ground.block(bx,floor-1,bz))||!pass(ground.block(bx,floor,bz))||!pass(ground.block(bx,floor+1,bz)))return {stop:'Path changed'}
  if(up&&(!pass(ground.block(bx,floor+2,bz))||!pass(ground.block(Math.floor(from.x),floor+2,Math.floor(from.z)))))return {stop:'Jump blocked'}
  if(down&&!pass(ground.block(bx,floor+2,bz)))return {stop:'Step blocked'}
  let y=me.y,airborne=false
  const flags=[]
  if(up){
   if(edge.tick===1){
    edge.velocity=.42
    flags.push('start_jumping','jump_down','jumping','want_up','jump_pressed_raw','jump_current_raw')
   }else if(edge.tick===2)flags.push('jump_released_raw')
   y+=edge.velocity
   airborne=edge.velocity>0||y>goal.y
   if(!airborne)y=goal.y
  }else if(down&&distance(me,from)>=.8){
   if(!edge.velocity)edge.velocity=-.0784
   y=Math.max(goal.y,y+edge.velocity)
   airborne=y>goal.y
  }
  const r=distance(me,goal)
  // The body must rise above the lip before it can cross the block boundary.
  const speed=up&&y<goal.y?0:.13
  const k=r?Math.min(1,speed/r):0
  const dx=(goal.x-me.x)*k,dz=(goal.z-me.z)*k
  if(airborne)edge.velocity=(edge.velocity-.08)*.98
  input(me,dx,dz,airborne?{y,flags,velocity:edge.velocity}:{...grounded,y})
  if(!airborne&&distance(me,goal)<.001&&Math.abs(me.y-goal.y)<.001)edge=null
  return {note:up?'Jumping one block':down?'Stepping down':'Walking'}
 }
 return {step,vertical:()=>!!edge&&Math.abs(edge.goal.y-edge.from.y)>.5}
}
