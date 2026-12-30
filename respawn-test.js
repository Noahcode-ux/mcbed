'use strict'
const {EventEmitter}=require('node:events'),test=require('node:test'),assert=require('node:assert/strict')
const {setTimeout:wait}=require('node:timers/promises')
const version='1.26.70'
const codec=require('bedrock-protocol/src/transforms/serializer').createSerializer(version)
function fixture(t){
 const c=new EventEmitter(),sent=[]
 c.queue=(name,params)=>{codec.createPacketBuffer({name,params});sent.push({name,...params})}
 t.after(()=>c.emit('close'))
 const life=require('./respawn')(c,{delays:[5,70,70]})
 c.emit('start_game',{runtime_entity_id:98n})
 const health=(current,id=98n)=>c.emit('update_attributes',{runtime_entity_id:id,attributes:[{name:'minecraft:health',current,max:20}]})
 return {c,sent,life,health}
}
test('Login, normal server-ready and unrelated deaths never request a respawn',async t=>{
 const {c,health,sent,life}=fixture(t)
 c.emit('spawn');health(20);health(0,44n)
 c.emit('respawn',{runtime_entity_id:0n,state:1})
 c.emit('entity_event',{runtime_entity_id:15n,event_id:'death_animation'})
 await wait(16);assert.equal(life().hp,20);assert.equal(sent.length,0)
})
test('One request and one acknowledgement per death, revival requires health',async t=>{
 const {c,sent,health,life}=fixture(t)
 c.emit('spawn');health(20)
 c.emit('entity_event',{runtime_entity_id:98n,event_id:'death_animation'})
 c.emit('death_info',{});health(0)
 await wait(17)
 assert.equal(sent.length,1);assert.equal(sent[0].state,2);assert.equal(sent[0].runtime_entity_id,98n)
 for(let i=0;i<2;i++)c.emit('respawn',{runtime_entity_id:0n,state:1})
 assert.equal(sent.length,2);assert.equal(sent[1].action,'respawn')
 assert.equal(life().dead,true)
 health(20);await wait(90)
 assert.equal(life().count,1);assert.equal(sent.length,2)
 c.emit('set_health',{health:0});await wait(15)
 assert.equal(sent.length,3)
})
test('Already dead on login, bounded retries and stop cancellation',async t=>{
 const {c,life,sent,health}=fixture(t)
 health(0);await wait(18);assert.equal(sent.length,0)
 c.emit('spawn');await wait(200);assert.equal(sent.length,3)
 assert.equal(life().state,'No confirmation')
 health(20);health(0);c.emit('close');await wait(15);assert.equal(sent.length,3)
})
test('Following is cancelled on death and stays stopped on revival',()=>{
 const c=new EventEmitter(),me={x:1,y:64,z:1}
 c.queue=()=>{}
 const control=require('./commands')(c,()=>({me,players:[{name:'TestOwner',x:5,y:64,z:1}]}),version,Date.now,null,'TestOwner')
 c.emit('start_game',{runtime_entity_id:7n});c.emit('spawn');control.local('follow me')
 assert.match(control.status(),/^follow/)
 c.emit('set_health',{health:0});assert.match(control.status(),/^stay/)
 c.emit('set_health',{health:20});control.step();assert.equal(me.x,1)
 c.emit('close')
})
test('Loaded terrain after revival still gets the correct spawn before walking',()=>{
 const c=new EventEmitter(),sent=[]
 const snapshot=require('./map').observer(c)
 const data=require('minecraft-data')('bedrock_'+version)
 const control=require('./commands')(c,snapshot,version,Date.now,{
  loaded:()=>88,block:(x,y,z)=>y<63?data.blocksByName.stone:data.blocksByName.air
 },'TestOwner')
 c.queue=(name,p)=>{codec.createPacketBuffer({name,params:p});if(name==='player_auth_input')sent.push(p)}
 c.emit('start_game',{runtime_entity_id:7n,player_position:{x:0,y:26,z:0},dimension:'overworld'})
 c.emit('spawn')
 c.emit('set_health',{health:0})
 const actual={x:30.5,y:64.62,z:12.5}
 c.emit('respawn',{state:1,position:actual,runtime_entity_id:0n})
 c.emit('set_health',{health:20})
 c.emit('add_player',{runtime_id:8n,username:'TestOwner',position:{...actual,x:37.5}})
 c.emit('text',{type:'chat',message:'<TestOwner> come here'})
 for(let i=0;i<100;i++)control.step()
 assert.deepEqual(sent[0].position,actual)
 assert.equal(sent[0].move_vector.z,0)
 assert(sent.some(p=>p.position.x>36))
 assert.match(control.status(),/facing owner/)
 assert(control.predicted())
 c.emit('move_player',{runtime_id:7n,position:actual,mode:'teleport'})
 assert(!control.predicted())
 assert.deepEqual(snapshot().me,actual)
 assert.match(control.status(),/Server updated/)
 c.emit('close')
})
