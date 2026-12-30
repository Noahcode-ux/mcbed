'use strict'
const range=require('./range')
const {ownerChat}=require('./owner-chat')
function controls(c,snapshot,version,now=Date.now,ground,owner){
 const {parse,shape,movement}=ownerChat(owner)
 const life=require('./respawn')(c)
 const types=require('minecraft-data')('bedrock_'+version).protocol.types
 const array=types.packet_player_auth_input[1].find(f=>f.name==='input_data').type[0]==='array'
 let active=false,mode='stay',note='Waiting',tick=0n,yaw=0,deadline=0,pending,request=-1,waiting,corrections=0
 let walker,initializingUntil=0,settle=0,predicted=false
 let received='',self,teleport=false
 const physics=require('./motion')(ground,input)
 const position=snapshot.position||(()=>snapshot().me)
 const nextRequest=()=>{const id=request;request-=2;return id}
 const items=new Map(),tools=new Map()
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
 function target(){
  const {me,players}=snapshot(),matches=players.filter(p=>p.name===owner)
  if(me&&matches.length===1)return {me,p:matches[0],d:dist(me,matches[0])}
 }
 function input(me,x,z,motion={}){
  const moving=!motion.forced&&!!(x||z),v={x:0,z:moving?1:0}
  if(moving)yaw=Math.atan2(-x,z)*180/Math.PI
  const position={x:me.x+x,y:motion.y??me.y,z:me.z+z}
  const resting=!motion.forced&&!moving&&physics.grounded()&&motion.y==null
  const flags=[...(motion.flags||[]),...(resting?['vertical_collision']:[]),...(moving?['up']:[]),...(teleport?['handled_teleport']:[])]
  teleport=false
  c.queue('player_auth_input',{item_stack_request:motion.request,pitch:0,yaw,head_yaw:yaw,position,move_vector:v,input_data:array?flags:Object.fromEntries(flags.map(f=>[f,true])),input_mode:'mouse',play_mode:'normal',interaction_model:'crosshair',interact_rotation:{x:0,z:yaw},tick:++tick,delta:motion.delta??{x,y:motion.velocity??(resting?-.0784:0),z},analogue_move_vector:v,raw_move_vector:v,camera_orientation:{x:-Math.sin(yaw*Math.PI/180),y:0,z:Math.cos(yaw*Math.PI/180)}})
  if(x||z||Math.abs(me.y-position.y)>.001)predicted=true
  Object.assign(me,position)
 }
 function stop(reason){
  if(active&&!physics.busy()&&mode!=='stay'&&snapshot().me){
   input(snapshot().me,0,0)
   settle=22
  }
  mode='stay';walker=null;pending=null;note=reason
 }
 function step(){
  if(!active)return
  if(ground&&(!walker?.vertical()||physics.busy())){
   const moved=physics.step(position())
   if(moved){
    if(moved==='blocked')stop('Waiting for known terrain or a server position')
    if(moved==='landed'){
     settle=22
     if(mode==='stay'&&/^(Within|Close to owner)/.test(note))note='Moved after arrival. Ready'
     if(walker)walker=require('./walk')(ground,snapshot,input)
    }
    return
   }
  }
  if(mode==='stay'){
   if(settle>0){
    const me=snapshot().me
    if(me)input(me,0,0)
    settle--
   }else if(ground?.loaded&&!ground.loaded()&&self&&snapshot().me&&now()<initializingUntil)input(snapshot().me,0,0)
   return
  }
  const t=target()
  if(walker){
   const result=walker.step(t,mode,now()>deadline)
   if(result.stop){
    if(mode==='come'&&t&&/^(Within|Close to owner)/.test(result.stop))
     yaw=Math.atan2(t.me.x-t.p.x,t.p.z-t.me.z)*180/Math.PI
    return stop(result.stop)
   }
   note=result.note
   return
  }
  if(!t||!(t.d<=range.blocks))return stop('Owner outside '+range.blocks+' blocks')
  if(now()>deadline)return stop('Time limit')
  const dy=t.p.y-t.me.y
  if(dy>3.2||dy< -1.8)return stop('Height difference '+dy.toFixed(1)+' blocks. Stand on level ground')
  const {me,p}=t,x=p.x-me.x,z=p.z-me.z,r=Math.hypot(x,z)
  if(r<=2){
   if(mode==='come')stop(Math.abs(dy)>1?'Close horizontally. Cannot climb to owner':'Within 2 horizontal blocks (estimated)')
   else input(me,0,0)
   return
  }
  input(me,.12*x/r,.12*z/r)
 }
 c.on('start_game',p=>{physics.reset();self=String(p.runtime_entity_id);tick=BigInt(p.current_tick||0);active=false;mode='stay';pending=null})
 c.on('spawn',()=>{initializingUntil=now()+8000;active=!life().dead;note=active?'Ready':'Respawning'})
 c.on('companion_death',()=>{
  physics.reset();active=false;teleport=false;predicted=false;settle=0;waiting=null;received='';stop('Respawning')
 })
 c.on('companion_revived',()=>{active=true;settle=22;stop('Respawned. Waiting for a new command')})
 c.on('set_entity_motion',p=>{
  if(!active||!ground||self==null||String(p.runtime_entity_id)!==self)return
  physics.push(p.velocity)
 })
 c.on('update_block',p=>{
  if(!active||!p.position)return
  const me=position()
  if(me&&Math.abs(me.x-p.position.x)<2&&Math.abs(me.z-p.position.z)<2&&Math.abs(me.y-p.position.y)<4)physics.check()
 })
 c.on('change_dimension',physics.reset)
 c.on('move_player',p=>{
  if(String(p.runtime_id)!==self||p.mode==='rotation')return
  physics.reset()
  if(p.mode==='normal')predicted=false
  if(Number.isFinite(p.yaw))yaw=p.yaw
  if(p.mode==='teleport'||p.mode==='reset'){
   const adjusted=predicted
   predicted=false;settle=22
   teleport=p.mode==='teleport'
   if(mode!=='stay')stop('Server repositioned bot')
   else if(active){
    if(adjusted)note='Server updated position. Ready'
    input(snapshot().me,0,0)
   }
  }
 })
 c.on('respawn',p=>{
  if(!p.position||p.state!==1||![self,'0'].includes(String(p.runtime_entity_id)))return
  physics.reset()
  // Geyser waits for input at the exact spawn coordinates before it
  // accepts walking. Chunks can already be loaded on a second life.
  const me=snapshot().me
  if(me)Object.assign(me,p.position)
  predicted=false;settle=22
  if(active&&me)input(me,0,0)
 })
 c.on('close',()=>{active=false;clearInterval(timer)})
 for(const event of ['change_dimension','respawn'])c.on(event,()=>{if(active)stop('World or life changed')})
 c.on('correct_player_move_prediction',p=>{
  if(p.prediction_type==='vehicle'||!snapshot().me)return
  if(mode==='stay'&&predicted)note='Server corrected position. Ready'
  predicted=false
  Object.assign(snapshot().me,p.position)
  physics.reset()
  if(!p.on_ground&&active&&ground)physics.push(p.delta,false)
  if(walker)walker=require('./walk')(ground,snapshot,input)
  if(mode!=='stay'&&(!p.on_ground||++corrections>=3))stop('Movement corrected')
 })
 c.on('item_registry',p=>{tools.clear();for(const i of p.itemstates)if(/^minecraft:\w+_(pickaxe|axe|shovel|sword|hoe)$/.test(i.name))tools.set(i.runtime_id,i.name.split('_').pop())})
 c.on('inventory_content',p=>{if(p.window_id==='inventory'){items.clear();p.input.forEach((v,i)=>items.set(i,v))}})
 c.on('inventory_slot',p=>{if(p.window_id==='inventory')items.set(p.slot,p.item)})
 c.on('item_stack_response',p=>{for(const r of p.responses)if(r.request_id===waiting){note=r.status==='ok'?'Drop accepted':'Drop rejected';waiting=null}})
 // Outside of an open inventory, Geyser dispatches player inventory
 // transactions through the Bedrock input packet's optional request.
 function sendArmor(request){
  const {me}=snapshot()
  if(!active||!me||life().dead)throw Error('Player unavailable')
  input(me,0,0,{flags:['item_stack_request'],request})
 }
 const gear=require('./gear')(c,items,nextRequest,{send:sendArmor})
 c.on('text',p=>{
  const cmd=parse(p)
  if(!cmd){
   const layout=shape(p)
   if(layout)received='Unrecognized owner format '+layout
   return
  }
  if(movement.test(cmd))received=p.type+' • '+cmd
  run(cmd)
 })
 function run(cmd){
  if(!active){note='Waiting for spawn';return}
  if(['stop','stay','cancel'].includes(cmd))return stop('Stopped by owner')
  const t=target()
  if(!t||!(t.d<=range.blocks)){note=t?'Owner '+t.d.toFixed(1)+' blocks away (max '+range.blocks+')':'Owner not visible';return}
  if(['follow me','come here','come','look at me'].includes(cmd)){
   stop('Owner command');corrections=0
   if(cmd==='look at me'){
    yaw=Math.atan2(t.me.x-t.p.x,t.p.z-t.me.z)*180/Math.PI
    input(t.me,0,0);note='Facing owner';return
   }
   if(ground){
    try{walker=require('./walk')(ground,snapshot,input)}catch{note='Waiting for movement module';return}
   }
   // An unchanged frame must precede the first predicted step.
   input(t.me,0,0)
   mode=cmd==='follow me'?'follow':'come';deadline=now()+range.duration;return
  }
  if(t.d>3||waiting!=null)return
  const tool=cmd.match(/^drop (?:your )?(pickaxe|axe|shovel|sword|hoe)$/)?.[1]
  if(tool){
   stop('No unique matching tool')
   const found=[...items].filter(([i,v])=>i<36&&v?.count===1&&v.stack_id>0&&tools.get(v.network_id)===tool)
   if(found.length!==1)return
   const [slot,item]=found[0]
   pending={slot,id:item.stack_id,tool,until:now()+15000};note='Confirm drop '+tool;return
  }
  if(!pending||cmd!=='confirm drop '+pending.tool)return
  const {slot,id,until}=pending;pending=null
  if(now()>until||items.get(slot)?.stack_id!==id)return
  waiting=nextRequest()
  c.queue('item_stack_request',{requests:[{request_id:waiting,actions:[{type_id:'drop',legacy_type_id:3,count:1,source:{slot_type:{container_id:'hotbar_and_inventory'},slot,stack_id:id},randomly:false}],custom_names:[],cause:'chat_public'}]})
  items.delete(slot);note='Drop requested'
 }
 const timer=setInterval(step,50);timer.unref()
 return {step,gear,life,motion:physics.info,predicted:()=>predicted,local(cmd){if(movement.test(cmd)){received='Termux • '+cmd;run(cmd)}},status:()=>mode+' • '+note+(received?' • '+received:'')}
}
module.exports=controls
