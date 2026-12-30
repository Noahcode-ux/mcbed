'use strict'
module.exports=function ready(client,counts){
 const write=client.write.bind(client),queue=client.queue.bind(client)
 let init,position=false,done=false,timeout,release
 function send(){
  if(!init||done||client._closed)return
  done=true
  clearTimeout(timeout)
  counts.initialized=position?'after position':'standard'
  write('set_local_player_as_initialized',init)
 }
 function schedule(){
  if(position&&init&&!done&&!release)release=setTimeout(send,350)
 }
 client.write=(name,p)=>{
  if(name!=='set_local_player_as_initialized')return write(name,p)
  init=p
  timeout=setTimeout(send,5000)
  schedule()
 }
 client.on('move_player',p=>{
  if(String(p.runtime_id)===String(client.startGameData?.runtime_entity_id)){position=true;schedule()}
 })
 client.on('close',()=>{clearTimeout(timeout);clearTimeout(release)})
 client.queue=(name,p)=>{
  if(['network_stack_latency','request_chunk_radius','player_auth_input'].includes(name))counts['sent_'+name]=(counts['sent_'+name]||0)+1
  return queue(name,p)
 }
}
