'use strict'
const {EventEmitter}=require('node:events'),test=require('node:test'),assert=require('node:assert/strict')
const version='1.26.70'
const codec=require('bedrock-protocol/src/transforms/serializer').createSerializer(version)
const data=require('minecraft-data')('bedrock_'+version)
const {stone,air,oak_slab}=data.blocksByName
const near=(a,b)=>assert(Math.abs(a-b)<.0001,a+' != '+b)
function setup(t,ground={block:(x,y,z)=>y<63?stone:air}){
 const c=new EventEmitter(),frames=[],snapshot=require('./map').observer(c)
 const ctl=require('./commands')(c,snapshot,version,Date.now,ground,'TestOwner')
 c.queue=(name,params)=>{
  codec.createPacketBuffer({name,params})
  if(name==='player_auth_input')frames.push(params)
 }
 t.after(()=>c.emit('close'))
 c.emit('start_game',{runtime_entity_id:1n,player_position:{x:.5,y:64.62001,z:.5}})
 c.emit('spawn');c.emit('set_health',{health:20})
 c.emit('add_player',{runtime_id:2n,username:'TestOwner',position:{x:8.5,y:64.62,z:.5}})
 const push=(x,y,z,id=1n)=>c.emit('set_entity_motion',{runtime_entity_id:id,velocity:{x,y,z}})
 const run=(n=1)=>{for(let i=0;i<n;i++)ctl.step()}
 run()
 return {c,ctl,frames,run,push,me:snapshot().me}
}
test('Only an own server impulse moves an idle bot, without voluntary input',t=>{
 const {ctl,frames,run,push,me}=setup(t)
 push(.4,.4,0,2n);push(Infinity,.4,0);run(20);assert.equal(frames.length,0)
 push(.4,.4,0);run(85)
 assert.equal(ctl.motion().impulses,1)
 near(frames[0].position.x,.9);near(frames[0].position.y,65.02)
 assert(frames.every(p=>!p.input_data.includes('up')&&p.move_vector.z===0))
 assert(frames.some(p=>p.position.y>65.5))
 assert(frames.at(-1).input_data.includes('vertical_collision'))
 near(me.y,64.62);assert(me.x>1.5&&me.x<4.5);assert(ctl.predicted())
 const n=frames.length;run(30);assert.equal(frames.length,n)
})
test('Breaking support starts a fall in stay mode and stops at the floor',t=>{
 let h=63
 const {c,ctl,run,me,frames}=setup(t,{block:(x,y,z)=>y<h?stone:air})
 h=53
 c.emit('update_block',{position:{x:0,y:62,z:0}})
 run();assert(me.y<64.62)
 run(80);near(me.y,54.62)
 assert.equal(ctl.motion().falls,1)
 assert(frames.every(p=>p.position.y>=54.6199))
 assert.match(ctl.status(),/^stay/)
})
test('Push cannot pass through a wall or ceiling even at high speed',t=>{
 const {me,push,run,frames}=setup(t,{block:(x,y,z)=>x===2||y===65||y<63?stone:air})
 push(3,1,0);run(60)
 near(me.x,1.7);near(me.y,64.62)
 assert(frames[0].input_data.includes('horizontal_collision'))
 assert(frames[0].input_data.includes('vertical_collision'))
 assert(frames.every(p=>p.position.y<=64.821))
})
test('Incomplete chunks suspend motion and known slab shapes catch falls',t=>{
 const palette=require('./palette')(data)
 const shapes=palette.shapes[oak_slab.minStateId]
 let loaded=false
 const {me,push,run,frames}=setup(t,{
  block:(x,y,z)=>!loaded?undefined:y===60?oak_slab:air,
  shapes:(x,y,z)=>y===60?shapes:[]
 })
 push(0,-.5,0);run(5);assert.equal(frames.length,0)
 loaded=true;run(60);near(me.y,62.12)
})
test('Teleport, server correction and death supersede velocity',t=>{
 const {c,me,ctl,push,run,frames}=setup(t)
 push(.3,.4,0);run(2)
 c.emit('move_player',{runtime_id:1n,mode:'teleport',position:{x:3,y:64.62,z:4}})
 run(40);near(me.x,3);near(me.y,64.62);assert(!ctl.predicted())
 push(.35,.4,0);run()
 c.emit('correct_player_move_prediction',{prediction_type:'player',position:{x:5,y:65.62,z:4},delta:{x:0,y:-.1,z:0},on_ground:false})
 run(30);near(me.x,5);near(me.y,64.62)
 push(.35,.4,0);c.emit('set_health',{health:0})
 const n=frames.length
 push(.35,.4,0);run(10);assert.equal(frames.length,n)
 c.emit('set_health',{health:20});run(30);near(me.x,5)
})
test('Walking replans after a push and stay cancels walking without cancelling gravity',t=>{
 const {me,ctl,run,push}=setup(t)
 ctl.local('come here');run(4)
 push(-.4,.4,0);run(130)
 assert.match(ctl.status(),/facing owner/)
 assert(me.x>7)
 ctl.local('follow me');push(-.4,.4,0);run(2);ctl.local('stay')
 run(50);near(me.y,64.62);assert(me.x<6.5);assert.match(ctl.status(),/^stay/)
})
