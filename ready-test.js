'use strict'
const assert=require('node:assert/strict'),{EventEmitter}=require('node:events')
const test=require('node:test')
test('Send local-ready once after self positioning, preserve latency replies',async()=>{
 const c=new EventEmitter(),sent=[],counts={}
 c.write=c.queue=(k,p)=>sent.push([k,p])
 c.startGameData={runtime_entity_id:5n}
 require('./ready')(c,counts)
 const init={runtime_entity_id:5n}
 c.write('set_local_player_as_initialized',init)
 c.emit('move_player',{runtime_id:11})
 c.queue('network_stack_latency',{needs_response:false})
 assert.equal(sent.length,1)
 c.emit('move_player',{runtime_id:5})
 c.emit('move_player',{runtime_id:5})
 await new Promise(r=>setTimeout(r,420))
 assert.equal(sent.length,2)
 assert.equal(sent[1][1],init)
 assert.equal(counts.initialized,'after position')
 c.emit('close')
})
