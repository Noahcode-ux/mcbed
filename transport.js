'use strict'
const {Client}=require('jsp-raknet')
const Request=require('jsp-raknet/js/protocol/OpenConnectionRequest1').default
// Adapt the non-worker transport only. Keep the original host in Bedrock login.
module.exports=function install(client,address,progress=()=>{},protocol=11){
 const link=client.connection
 link.connect=function(){
  const rak=this.raknet=new Client(address,this.options.port)
  rak.on('connected',this.onConnected)
  rak.on('encapsulated',(packet,addr)=>this.onEncapsulated(packet,addr.hash))
  rak.on('disconnect',reason=>this.onCloseConnection(reason))
  rak.socket.on('error',e=>this.onError(e))
  rak.socket.once('message',buf=>progress('RakNet reply '+buf[0]))
  let attempts=0
  rak.sendConnectionRequest=function(){
   const packet=new Request()
   packet.protocol=protocol
   // jsp-raknet writes mtuSize-1 bytes. Allow for IPv4 and UDP headers.
   packet.mtuSize=this.mtuSize-27
   packet.encode()
   progress('RakNet '+protocol+' attempt '+(++attempts))
   this.sendBuffer(packet.buffer)
  }
  return rak.connect()
 }
}
