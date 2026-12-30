'use strict'
// The initial Geyser login also sends SERVER_READY. Only respond after
// evidence of our own death, not on a regular spawn or another player's death.
const SEARCHING=0, SERVER_READY=1, CLIENT_READY=2
module.exports=function respawn(client,{delays=[1200,6000,15000]}={}){
 let self,spawned=false,closed=false,hp=null,max=null,dead=false
 let timer,attempt=0,ack=false,count=0
 const own=p=>self!=null&&String(p.runtime_entity_id)===String(self)
 const zero={x:0,y:0,z:0}
 function schedule(){
  if(!spawned||!dead||closed||timer||attempt>=delays.length)return
  timer=setTimeout(()=>{
   timer=null
   if(!dead||closed||client._closed)return
   attempt++
   client.queue('respawn',{position:zero,state:CLIENT_READY,runtime_entity_id:self})
   schedule()
  },delays[attempt])
  timer.unref()
 }
 function died(){
  if(closed||self==null||dead)return
  dead=true;hp=0;attempt=0;ack=false
  client.emit('companion_death')
  schedule()
 }
 function health(n,limit){
  if(!Number.isFinite(n)||closed||self==null)return
  if(Number.isFinite(limit)&&limit>0)max=limit
  if(n<=0)return died()
  hp=n
  if(!dead)return
  clearTimeout(timer);timer=null
  count++;dead=false
  client.emit('companion_revived')
 }
 client.on('start_game',p=>{
  clearTimeout(timer);timer=null;self=p.runtime_entity_id
  hp=null;max=null;spawned=false;dead=false;attempt=0;ack=false
 })
 client.on('spawn',()=>{spawned=true;schedule()})
 client.on('set_health',p=>health(p.health))
 client.on('update_attributes',p=>{
  if(!own(p))return
  const a=p.attributes.find(x=>x.name==='minecraft:health'||x.name==='health')
  if(a)health(a.current,a.max)
 })
 client.on('entity_event',p=>{
  if(own(p)&&(p.event_id==='death_animation'||p.event_id===3))died()
 })
 client.on('death_info',died)
 client.on('respawn',p=>{
  if(closed||self==null||(!own(p)&&String(p.runtime_entity_id)!=='0'))return
  if(p.state===SEARCHING)return died()
  if(p.state!==SERVER_READY||!dead||ack)return
  ack=true
  client.queue('player_action',{runtime_entity_id:self,action:'respawn',position:zero,result_position:zero,face:0})
 })
 client.on('close',()=>{closed=true;clearTimeout(timer)})
 return ()=>({hp,max,dead,count,attempt,state:!dead?(hp===null?'Awaiting health':'Alive'):
  attempt>=delays.length?'No confirmation':ack?'Waiting for health':attempt?'Respawn requested':'Respawning'})
}
