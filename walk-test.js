'use strict'
const assert=require('node:assert/strict'),{EventEmitter}=require('node:events')
const version='1.26.70',data=require('minecraft-data')('bedrock_'+version)
const {route}=require('./path'),{sections}=require('./terrain')
const codec=require('bedrock-protocol/src/transforms/serializer').createSerializer(version)
const {air,stone,lava}=data.blocksByName
function simulate(heights,expected,extra=()=>undefined){
 const me={x:.69,y:61.62,z:.65},p={x:.5,y:61.62+heights.at(-1),z:heights.length-.5,name:'TestOwner'}
 const ground={block(x,y,z){
  if(x!==0||z<0||z>=heights.length)return
  return extra(x,y,z)??(y<60+heights[z]?stone:air)
 }}
 const c=new EventEmitter(),frames=[]
 c.queue=(name,params)=>{codec.createPacketBuffer({name,params});frames.push(params)}
 const ctl=require('./commands')(c,()=>({me,players:[p]}),version,Date.now,ground,'TestOwner')
 c.emit('start_game',{runtime_entity_id:1n})
 c.emit('spawn')
 c.emit('text',{type:'chat',message:'<TestOwner> come here',source_name:''})
 for(let i=0;i<160;i++)ctl.step()
 c.emit('close')
 assert.equal(frames.filter(t=>t.input_data.includes('start_jumping')).length,expected)
 if(expected){
  assert.match(ctl.status(),/Within 1[.]25/)
  assert(Math.abs(me.y-p.y)<.0001)
  assert(Math.abs(me.z-p.z)<2)
  for(const f of frames){
   const {y,z}=f.position
   assert(y+1e-5>=61.62+heights[Math.floor(z+.299)])
  }
 }else{
  assert.match(ctl.status(),/No clear path/)
  assert.equal(me.z,.65)
 }
}
simulate([0,1,2,3,3,3],3)
simulate([0,2,2,2],0)
simulate([0,1,2,3],0,(x,y,z)=>y===63&&z===0?stone:undefined)
simulate([0,1,2,3],0,(x,y,z)=>y===60&&z===1?lava:undefined)
const palette=require('./palette')(data,[])
assert.equal(palette.air,air.defaultState)
let decoded
sections(Buffer.from([9,1,255,1,6]),1,0,(index,stores)=>{decoded=stores[0](100);assert.equal(index,-1)})
assert.equal(decoded,3)
assert.throws(()=>sections(Buffer.from([9,1,0,3]),1,0,()=>{}))
console.log('PASS three jumps, blocked walls, low ceilings, lava, palette and subchunk decoding')
