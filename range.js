'use strict'
const blocks=200
// One extra chunk for a player near the edge of a chunk.
const chunks=Math.ceil(blocks/16)+1
const duration=5*60*1000
function requestView(client){
 client.viewDistance=chunks
 // bedrock-protocol sends a radius request during login. Supply both
 // fields since newer clients advertise their maximum separately.
 const queue=client.queue.bind(client)
 client.queue=(event,packet)=>queue(event,event==='request_chunk_radius'
   ?{...packet,chunk_radius:chunks,max_radius:chunks}:packet)
}
module.exports={blocks,chunks,duration,requestView}
