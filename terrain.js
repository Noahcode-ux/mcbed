'use strict'
// Bedrock network subchunks store palette indices in X,Z,Y order.
function sections(payload,count,start,save){
 let offset=0
 const byte=()=>payload.readUInt8(offset++)
 function number(){
  let n=0
  for(let shift=0;shift<35;shift+=7){
   const b=byte();n|=(b&127)<<shift
   if(!(b&128))return (n>>>1)^-(n&1)
  }
  throw Error('palette varint')
 }
 for(let j=0;j<count;j++){
  const ver=byte()
  if(ver!==8&&ver!==9)throw Error('unknown subchunk')
  const layers=byte(),y=ver===9?payload.readInt8(offset++):start+j
  if(layers>4)throw Error('layers')
  let stores=[]
  for(let l=0;l<layers;l++){
   const head=byte(),bits=head>>1
   if(!(head&1)||![0,1,2,3,4,5,6,8,16].includes(bits))throw Error('block storage')
   const per=bits?Math.floor(32/bits):0,words=offset
   if(bits)offset+=4*Math.ceil(4096/per)
   const n=bits?number():1
   if(n<1||n>4096)throw Error('palette size')
   const palette=Array.from({length:n},number)
   stores.push(i=>palette[bits?(payload.readUInt32LE(words+4*Math.floor(i/per))>>>((i%per)*bits))&((1<<bits)-1):0])
  }
  save(y,stores)
 }
}
function terrain(c,version,location=()=>c.startGameData?.player_position){
 const data=require('minecraft-data')('bedrock_'+version)
 let {states,shapes,air,extensions}=require("./palette")(data)
 const sectionsByKey=new Map()
 let base=-4,hashed=false,errors=0,count=0
 const key=(x,y,z)=>x+','+y+','+z
 function put(x,y,z,stores){
  const k=key(x,y,z)
  sectionsByKey.delete(k)
  // With a larger view, discard distant sections first, never the
  // starting chunk simply because it arrived before the outer ring.
  if(sectionsByKey.size>=9216){
   const pos=location()
   const score=([a,b,d])=>pos?(a*16+8-pos.x)**2+(b*16+8-pos.y)**2+(d*16+8-pos.z)**2:0
   const ranked=Array.from(sectionsByKey.keys(),id=>[id,score(id.split(','))])
   ranked.sort((a,b)=>b[1]-a[1])
   for(let i=0;i<768;i++)sectionsByKey.delete(ranked[i][0])
  }
  sectionsByKey.set(k,{stores,updates:new Map()})
 }
 c.on('start_game',p=>{({states,shapes,air,extensions}=require('./palette')(data,p.block_properties));hashed=!!p.block_network_ids_are_hashes;base=p.dimension==='overworld'?-4:0;sectionsByKey.clear()})
 c.on('change_dimension',p=>{base=p.dimension==='overworld'?-4:0;sectionsByKey.clear()})
 c.on('level_chunk',p=>{
  count++
  for(let h=-4;h<24;h++)sectionsByKey.delete(key(p.x,h,p.z))
  if(p.cache_enabled||p.sub_chunk_count>32||p.sub_chunk_count<0)return
  try{sections(p.payload,p.sub_chunk_count,base,(y,s)=>put(p.x,y,p.z,s))}catch{errors++}
 })
 c.on('subchunk',p=>{
  for(const e of p.entries){
   const x=p.origin.x+e.dx,y=p.origin.y+e.dy,z=p.origin.z+e.dz
   if(e.result==='success_all_air')put(x,y,z,[])
   else if(e.result==='success'&&e.payload)try{sections(e.payload,1,y,(h,s)=>put(x,h,z,s))}catch{errors++}
  }
 })
 function update({x,y,z},id,layer=0){
  const s=sectionsByKey.get(key(x>>4,y>>4,z>>4))
  if(s)s.updates.set((x&15)*256+(z&15)*16+(y&15)+4096*layer,id)
 }
 c.on('update_block',p=>update(p.position,p.block_runtime_id,p.layer))
 c.on('update_subchunk_blocks',p=>{
  for(const e of p.blocks)update(e.position,e.runtime_id)
  for(const e of p.extra)update(e.position,e.runtime_id,1)
 })
 function raw(x,y,z){
  const s=sectionsByKey.get(key(x>>4,y>>4,z>>4))
  if(!s||hashed)return
  const i=(x&15)*256+(z&15)*16+(y&15)
  const id=s.updates.get(i)??s.stores[0]?.(i)??air
  const liquid=s.updates.get(i+4096)??s.stores[1]?.(i)??air
  return liquid!==air?liquid:id
 }
 function block(x,y,z){return states[raw(x,y,z)]}
 function inspect(me){
  const rows=[]
  for(let z=Math.floor(me.z)-5;z<=Math.floor(me.z)+5;z++)
   for(let x=Math.floor(me.x)-5;x<=Math.floor(me.x)+5;x++){
    const names=[],ids=[]
    for(let y=Math.round(me.y-1.62)-2;y<=Math.round(me.y-1.62)+6;y++){names.push(block(x,y,z)?.name||'?');ids.push(raw(x,y,z))}
    rows.push({x,z,names,ids})
   }
  return {air,extensions,count,hashed,errors,sections:sectionsByKey.size,me,rows}
 }
 return {loaded:()=>sectionsByKey.size,block,shapes:(x,y,z)=>shapes[raw(x,y,z)],inspect,raw,data,properties:()=>c.startGameData?.block_properties}
}
module.exports={terrain,sections}
