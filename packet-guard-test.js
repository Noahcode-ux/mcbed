'use strict'
const test=require('node:test'), assert=require('node:assert/strict')
const version='1.26.70'
const {createDeserializer,createSerializer}=require('bedrock-protocol/src/transforms/serializer')
test('Only malformed optional block entities are isolated, later packets still decode',()=>{
 const c={deserializer:createDeserializer(version)},stats={}
 require('./packet-guard')(c,version,stats)
 const decode=b=>c.deserializer.parsePacketBuffer(b).data
 assert.throws(()=>decode(Buffer.from([56,0,0,0,10])),e=>e.optionalBlockEntity===true)
 assert.throws(()=>decode(Buffer.from([50])),e=>!e.optionalBlockEntity)
 const wire=createSerializer(version).createPacketBuffer({name:'set_health',params:{health:18}})
 assert.equal(decode(wire).params.health,18)
 assert.equal(stats.skippedBlockEntityData,1)
})
