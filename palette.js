'use strict'
const {simplify}=require('prismarine-nbt')
function order(name){
 let n=0xcbf29ce484222325n
 for(const byte of Buffer.from(name))n=BigInt.asUintN(64,n*1099511628211n)^BigInt(byte)
 return n
}
// Geyser inserts its custom states into the vanilla palette in name order.
function palette(data,properties=[]){
 const extensions=[]
 for(const entry of properties){
  if(entry.name.startsWith('minecraft:')&&data.blocksByName[entry.name.slice(10)])continue
  const def=simplify(entry.state)
  const count=(def.properties||[]).reduce((n,x)=>n*(x.enum?.length||1),1)
  if(!Number.isSafeInteger(count)||count>65536)throw Error('Unsupported custom state count')
  extensions.push({name:entry.name,count,hash:order(entry.name)})
 }
 extensions.sort((a,b)=>a.hash<b.hash?-1:1)
 const states=[],shapes=[]
 let i=0,previous,first
 for(const state of data.blockStates){
  if(previous!==state.name){
   previous=state.name
   const key=order('minecraft:'+state.name)
   while(i<extensions.length&&extensions[i].hash<key){
    states.length+=extensions[i++].count
    if(states.length>200000)throw Error('Palette too large')
   }
  }
  const block=data.blocksByName[state.name]
  if(states.at(-1)!==block)first=states.length
  const collision=data.blockCollisionShapes
  const ids=collision?.blocks[state.name]
  const id=Array.isArray(ids)?ids[states.length-first]:ids
  shapes[states.length]=collision?.shapes[id]
  states.push(block)
 }
 return {states,shapes,air:states.indexOf(data.blocksByName.air),extensions:extensions.length}
}
module.exports=palette
