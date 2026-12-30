'use strict'
const assert=require('node:assert/strict'),test=require('node:test'),{EventEmitter}=require('node:events')
const {setTimeout:wait}=require('node:timers/promises')
const version='1.26.70'
const codec=require('bedrock-protocol/src/transforms/serializer').createSerializer(version)
const names=['air','iron_helmet','diamond_chestplate','iron_leggings','leather_boots','diamond_helmet','stone','elytra','netherite_helmet']
const empty={network_id:0,count:0}
const item=(network_id,stack_id=network_id+40,ench)=>({network_id,stack_id,count:1,extra:ench==null?{}:{nbt:{nbt:{value:{ench:{value:{value:[{id:{value:ench}}]}}}}}}})
function setup(t,armor=[],delay=1,timeout=1000){
 const c=new EventEmitter(),out=[],items=new Map()
 t.after(()=>c.emit('close'))
 let n=1
 const status=require('./gear')(c,items,()=>n-=2,{delay,timeout,send:r=>c.queue('item_stack_request',{requests:[r]})})
 c.queue=(name,params)=>{
  assert.equal(name,'item_stack_request')
  codec.createPacketBuffer({name,params})
  out.push(params.requests[0])
 }
 c.emit('start_game',{runtime_entity_id:9n})
 c.emit('item_registry',{itemstates:names.map((s,i)=>({runtime_id:i,name:'minecraft:'+s}))})
 c.emit('inventory_content',{window_id:'armor',input:[0,1,2,3].map(i=>armor[i]||empty)})
 c.emit('spawn')
 const pickup=(slot,v)=>{items.set(slot,v);c.emit('inventory_slot',{window_id:'inventory',slot,item:v})}
 const ack=(r,status='ok',containers=[])=>c.emit('item_stack_response',{responses:[{status,request_id:r.request_id,containers}]})
 return {out,items,c,status,pickup,ack}
}
test('Four pickups, serialized requests, server confirmations, no duplicate requests',async t=>{
 const {out,status,pickup,ack}=setup(t)
 for(let i=1;i<=4;i++)pickup(i,item(i))
 for(let i=0;i<4;i++){
  await wait(20)
  assert.equal(out.length,i+1)
  const r=out[i],a=r.actions[0]
  assert.equal(a.type_id,'place');assert.equal(a.count,1)
  assert.equal(a.destination.slot_type.container_id,'armor')
  assert.equal(a.destination.slot,a.source.slot-1)
  assert.equal(a.destination.stack_id,0)
  assert.equal(status().count,i)
  ack({request_id:99})
  assert.equal(status().count,i)
  ack(r)
 }
 await wait(15)
 assert.deepEqual(status().gear,names.slice(1,5))
 assert.equal(out.length,4)
})
test('Upgrade keeps old armor in inventory, preserves better and special pieces',async t=>{
 const {out,items,status,pickup,ack}=setup(t,[item(1),item(7)])
 pickup(18,item(5));pickup(19,item(2));pickup(4,item(6));await wait(15)
 const action=out[0].actions[0]
 assert.equal(action.type_id,'swap');assert.equal(action.destination.stack_id,41)
 ack(out[0],'ok',[{slot_type:{container_id:'armor'},slots:[{slot:0,item_stack_id:91,count:1}]}])
 await wait(15)
 assert.equal(items.get(18).network_id,1)
 assert.equal(status().gear[0],'diamond_helmet')
 assert.equal(status().gear[1],'elytra')
 assert.equal(out.length,1)
})
test('Binding, protected equipment, other entities and rejected requests',async t=>{
 const {out,status,pickup,ack,c}=setup(t,[item(1,22,0)])
 c.emit('mob_armor_equipment',{runtime_entity_id:20n,helmet:item(5)})
 pickup(0,item(8));pickup(2,item(2,44,27));pickup(3,item(4))
 await wait(20)
 assert.equal(out.length,1);assert.equal(out[0].actions[0].destination.slot,3)
 ack(out[0],'error');pickup(3,item(4));await wait(20)
 assert.equal(out.length,1);assert.equal(status().count,1)
 assert.match(status().note,/rejected/)
})
test('No confirmation, no success claim, no retry loop',async t=>{
 const {pickup,status,out}=setup(t,[],1,20)
 pickup(0,item(2));await wait(55);assert.equal(status().count,0)
 assert.equal(out.length,1);assert.match(status().note,/No server confirmation/)
})
test('Real controller inventory event order and packet serialization',async t=>{
 const c=new EventEmitter(),sent=[]
 t.after(()=>c.emit('close'))
 const ctl=require('./commands')(c,()=>({me:{x:5,y:64,z:7},players:[]}),version,Date.now,null,'TestOwner')
 c.queue=(name,params)=>{
  assert.equal(name,'player_auth_input')
  const wire=codec.createPacketBuffer({name,params})
  const reader=require('bedrock-protocol/src/transforms/serializer').createDeserializer(version)
  const packet=reader.parsePacketBuffer(wire).data.params
  assert(packet.input_data.includes('item_stack_request'))
  assert.deepEqual(packet.position,{x:5,y:64,z:7})
  assert.equal(packet.item_stack_request.actions[0].destination.slot_type.container_id,'armor')
  sent.push(packet.item_stack_request)
 }
 c.emit('start_game',{runtime_entity_id:1n})
 c.emit('item_registry',{itemstates:[{name:'minecraft:iron_helmet',runtime_id:1}]})
 c.emit('inventory_content',{window_id:'armor',input:[empty,empty,empty,empty]})
 c.emit('spawn')
 c.emit('inventory_slot',{window_id:'inventory',slot:0,item:item(1)})
 await wait(270)
 assert.equal(sent.length,1)
 c.emit('inventory_slot',{window_id:'armor',slot:0,item:item(1,88)})
 c.emit('inventory_slot',{window_id:'inventory',slot:0,item:empty})
 c.emit('item_stack_response',{responses:[{status:'ok',request_id:sent[0].request_id}]})
 assert.equal(ctl.gear().gear[0],'iron_helmet')
 assert.equal(ctl.gear().available.length,0)
})
test('Authoritative equipment updates allow progress without a matching transaction ID',async t=>{
 const {c,out,pickup,status,ack}=setup(t)
 for(let i=1;i<=4;i++)pickup(i,item(i))
 for(let i=0;i<4;i++){
  await wait(20)
  assert.equal(out.length,i+1)
  const a=out[i].actions[0],slot=a.destination.slot
  const part=['helmet','chestplate','leggings','boots'][slot]
  ack({request_id:12345})
  c.emit('mob_armor_equipment',{runtime_entity_id:77n,[part]:item(slot+1)})
  assert.equal(status().count,i)
  if(i%2===0)c.emit('mob_armor_equipment',{runtime_entity_id:9n,[part]:item(slot+1)})
  else c.emit('inventory_slot',{window_id:'armor',slot,item:item(slot+1)})
  assert.equal(status().count,i+1)
 }
 await wait(20)
 assert.equal(out.length,4)
 assert.deepEqual(status().available,[])
})
