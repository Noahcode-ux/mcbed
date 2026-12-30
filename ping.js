const udp=require('node:dgram')
module.exports=function ping(host,port){
 return new Promise((resolve,reject)=>{
 const sock=udp.createSocket('udp4')
 const data=Buffer.from('01000000000000000000ffff00fefefefefdfdfdfd123456780000000000000000','hex')
 data.writeBigInt64BE(BigInt(Date.now()),1)
 require('crypto').randomFillSync(data,25,8)
 const timeout=setTimeout(()=>finish(Error('No Bedrock reply')),6000)
 function finish(err,v){clearTimeout(timeout);sock.close();if(err)reject(err);else resolve(v)}
 sock.on('error',finish)
 sock.on('message',b=>{
 if(b.length<36||b[0]!==28||!b.subarray(17,33).equals(data.subarray(9,25)))return
 const [, ,protocol,version]=b.toString('utf8',35).split(';')
 if(/^\d+$/.test(protocol)&&/^[\d.]+$/.test(version))finish(null,{protocol:+protocol,version})
 })
 sock.connect(port,host,()=>sock.send(data))
 })
}
if(require.main===module)module.exports(process.argv[2],+process.argv[3]).then(console.log).catch(e=>console.log(e.code||'No reply'))
