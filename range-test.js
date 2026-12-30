'use strict'
const assert=require('node:assert/strict'), {EventEmitter}=require('node:events')
const range=require('./range'), version='1.26.70'
const codec=require('bedrock-protocol/src/transforms/serializer').createSerializer(version)
const {air,stone}=require('minecraft-data')('bedrock_'+version).blocksByName
const ground={block(x,y,z){return y<63?stone:air}}
const owner='TestOwner'
function test(dx,dz,cmd='come here'){
 const c=new EventEmitter(),me={x:.5,y:64.62,z:.5},player={name:owner,x:.5+dx,y:64.62,z:.5+dz}
 let now=0,walking=0,visible=true,drops=0
 c.queue=(name,p)=>{
  if(name==='player_auth_input')walking++
  if(name==='item_stack_request')drops++
  codec.createPacketBuffer({name,params:p})
  if(name==='request_chunk_radius')assert.deepEqual(p,{chunk_radius:14,max_radius:14})
 }
 range.requestView(c)
 c.queue('request_chunk_radius',{chunk_radius:c.viewDistance})
 const ctl=require('./commands')(c,()=>({me,players:visible?[player]:[]}),version,()=>now,ground,owner)
 c.emit('start_game',{runtime_entity_id:5n})
 c.emit('spawn')
 const say=message=>c.emit('text',{type:'chat',message,source_name:owner})
 say(cmd)
 const run=ticks=>{for(let i=0;i<ticks;i++){now+=50;ctl.step()}}
 return {me,player,ctl,c,run,say,lose(){visible=false},walked:()=>walking,drops:()=>drops,end(){c.emit('close')}}
}
for(const [x,z] of [[200,0],[120,160],[-200,0]]){
 const s=test(x,z)
 s.run(4000)
 assert(s.walked()>1200)
 assert(Math.hypot(s.me.x-s.player.x,s.me.z-s.player.z)<=1.25)
 assert.match(s.ctl.status(),/Within 1[.]25/)
 s.end()
}
const far=test(200.1,0)
far.run(50);assert.equal(far.walked(),0);assert.match(far.ctl.status(),/max 200/);far.end()
const track=test(200,0,'follow me')
track.run(40);assert(track.me.x>2)
track.lose();track.run(12);assert.match(track.ctl.status(),/no longer visible/)
const parked=track.me.x;track.run(100);assert.equal(track.me.x,parked);track.end()
const drop=test(4,0,'stay')
drop.c.emit('item_registry',{itemstates:[{runtime_id:7,name:'minecraft:iron_pickaxe'}]})
drop.c.emit('inventory_slot',{window_id:'inventory',slot:1,item:{network_id:7,count:1,stack_id:4}})
drop.say('drop your pickaxe');drop.say('confirm drop pickaxe');assert.equal(drop.drops(),0);drop.end()
console.log('PASS 200-block routes, 200.1 rejection, tracking loss, view request and item range')
