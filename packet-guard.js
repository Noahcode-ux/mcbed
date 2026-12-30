'use strict'
// Bedrock frames have independent packet lengths. Optional block-entity
// NBT (e.g. sign text) is separate from the block and inventory updates.
module.exports=function guard(client,version,stats){
 const types=require('minecraft-data')('bedrock_'+version).protocol.types
 const mapping=types.mcpe_packet[1][0].type[1].mappings
 const parse=client.deserializer.parsePacketBuffer.bind(client.deserializer)
 client.deserializer.parsePacketBuffer=function(buf,...args){
  try{return parse(buf,...args)}catch(error){
   if(buf.length&&buf[0]===56&&mapping[56]==='block_entity_data'){
    stats.skippedBlockEntityData=(stats.skippedBlockEntityData||0)+1
    throw Object.assign(new Error('Optional block entity data'),{optionalBlockEntity:true})
   }
   throw error
  }
 }
}
