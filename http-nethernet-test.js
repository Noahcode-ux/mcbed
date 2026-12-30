'use strict'
const assert=require('node:assert/strict')
const test=require('node:test')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {generateKeyPairSync}=require('node:crypto')
const {attachIdentity}=require('nethernet/src/identity')
const jwt=require('jsonwebtoken')
const {discover,verify,trust,install}=require('./http-nethernet')
const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'secp384r1'})
const sample='v=0\r\na=fingerprint:sha-256 '+Array(32).fill('AB').join(':')+'\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n'
function answer(cpk=publicKey.export({format:'jwk'}),exp=120){
 const token=jwt.sign({cpk},privateKey,{algorithm:'ES384',expiresIn:exp})
 return attachIdentity(sample,{token,privateKey})
}
test('NetherNet validates operator and signed DTLS fingerprint',()=>{
 const result=verify(answer())
 assert.equal(result.sdp,sample)
 assert.equal(result.pin.length,64)
 assert.equal(verify(answer(publicKey.export({type:'spki',format:'der'}).toString('base64'))).pin,result.pin)
 assert.throws(()=>verify(answer().replace('AB:AB','CD:AB')))
 assert.throws(()=>verify(sample))
 assert.throws(()=>verify(answer(undefined,-10)))
})
test('HTTP discovery, explicit first trust, single join POST, no secrets in errors',async t=>{
 const old=process.cwd(),folder=fs.mkdtempSync(path.join(os.tmpdir(),'mcbed-'))
 const orig=global.fetch
 t.after(()=>{global.fetch=orig;process.chdir(old);fs.rmSync(folder,{recursive:true,force:true})})
 process.chdir(folder);fs.mkdirSync('private')
 const c={host:'localhost',port:19132}
 let posts=0
 global.fetch=async(url,opts)=>{
  assert.equal(opts.redirect,'error')
  if(url.startsWith('https:'))throw Error('HTTP only')
  if(opts.method==='GET')return Response.json({version:'26.70',protocol:2259})
  assert.equal(url,'http://localhost:19132/v1/join/15')
  assert.equal(opts.headers['Content-Type'],'application/sdp')
  posts++
  return new Response(answer())
 }
 const info=await discover(c)
 assert.equal(info.protocol,2259)
 const attempt=()=>new Promise(resolve=>{
  const nethernet={networkId:15n,socket:{removeAllListeners(){}},handleAnswer:({data})=>resolve(data)}
  install({connection:{nethernet,connect(){}}},c,info.url,()=>{},resolve)
  nethernet.signalHandler({type:'CONNECTREQUEST',data:'a=identity:private-test\r\na=candidate:1'})
 })
 const msg=await attempt()
 assert.match(msg,/New operator key/)
 assert(!msg.includes('private-test'))
 const pin=verify(answer()).pin
 assert(!trust(c,'0'.repeat(64)))
 assert(!trust({...c,port:1111},pin))
 assert(trust(c,pin))
 assert.equal(await attempt(),sample)
 assert.equal(posts,2)
})
test('Local HTTP offer, signed WebRTC answer and a bidirectional NetherNet message',{timeout:30000},async t=>{
 const http=require('node:http')
 const {RTCPeerConnection}=require('nethernet/src/werift')
 const {NethernetClient}=require('bedrock-protocol/src/nethernet')
 const old=process.cwd(),folder=fs.mkdtempSync(path.join(os.tmpdir(),'mcbed-rtc-'))
 process.chdir(folder);fs.mkdirSync('private')
 const pc=new RTCPeerConnection({iceServers:[]})
 const connection=new NethernetClient({networkId:1n,host:'127.0.0.1'})
 const {promise,resolve,reject}=Promise.withResolvers()
 const token=jwt.sign({cpk:publicKey.export({format:'jwk'})},privateKey,{algorithm:'ES384',expiresIn:100})
 const identity={token,privateKey}
 connection.nethernet.identity=identity
 const server=http.createServer(async (req,res)=>{
  try{
   assert.match(req.url,/^\/v1\/join\/\d+$/)
   let buf=''
   for await(const chunk of req)buf+=chunk
   await pc.setRemoteDescription({type:'offer',sdp:verify(buf).sdp})
   await pc.setLocalDescription(await pc.createAnswer())
   res.setHeader('content-type','application/sdp')
   res.end(attachIdentity(pc.localDescription.sdp,identity))
  }catch(e){res.writeHead(500).end();reject(e)}
 })
 t.after(async()=>{
  connection.close()
  server.close();server.closeAllConnections()
  process.chdir(old);fs.rmSync(folder,{recursive:true,force:true})
  await pc.close()
 })
 pc.ondatachannel=({channel})=>{
  if(channel.label==='ReliableDataChannel')channel.onmessage=e=>channel.send(Buffer.from(e.data))
 }
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 const c={host:'127.0.0.1',port:server.address().port}
 const id=require('node:crypto').createHash('sha256').update(c.host+':'+c.port).digest('hex')
 fs.writeFileSync('private/operator-'+id,verify(answer()).pin)
 install({connection},c,'http://127.0.0.1:'+c.port+'/v1/join',()=>{},m=>reject(Error(m)))
 connection.onError=reject
 connection.onConnected=()=>connection.sendReliable(Buffer.from('hello'))
 connection.onEncapsulated=({buffer})=>resolve(buffer.toString())
 await connection.connect()
 assert.equal(await promise,'hello')
})
