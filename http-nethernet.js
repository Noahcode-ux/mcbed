'use strict'
// Mojang HTTP signaling (not LAN broadcast or Xbox party signaling).
const fs=require('node:fs'),crypto=require('node:crypto')
const jwt=require('jsonwebtoken')
const {extractFingerprints,fingerprintsPayload}=require('nethernet/src/identity')
const allowed={ES384:'sha384',ES256:'sha256'}
const digest=key=>crypto.createHash('sha256').update(key.export({format:'der',type:'spki'})).digest('hex')
function verify(sdp){
 const identity=sdp.split(/\r?\n/).filter(s=>s.startsWith('a=identity:'))
 if(identity.length!==1)throw Error('missing identity')
 const env=JSON.parse(Buffer.from(identity[0].slice(11),'base64'))
 const {token,fingerprints}=JSON.parse(env.assertion)
 const {cpk}=jwt.decode(token)
 const jwk=typeof cpk==='string'&&cpk.trim().startsWith('{')?JSON.parse(cpk):cpk
 const key=crypto.createPublicKey(typeof jwk==='string'?{format:'der',type:'spki',key:Buffer.from(jwk,'base64')}:{format:'jwk',key:jwk})
 const algorithm=({'secp384r1':'ES384','prime256v1':'ES256'})[key.asymmetricKeyDetails?.namedCurve]
 if(!algorithm)throw Error('unknown algorithm')
 jwt.verify(token,key,{algorithms:[algorithm]})
 const parts=fingerprints.split('.')
 if(parts.length!==3||parts[1]!==''||JSON.parse(Buffer.from(parts[0],'base64url')).alg!==algorithm)throw Error('unexpected signature')
 const fp=extractFingerprints(sdp)
 if(!fp.length||fp.some(f=>!/^sha-(256|384|512)$/i.test(f.algorithm)))throw Error('invalid fingerprint')
 const body=Buffer.from(fingerprintsPayload(fp)).toString('base64url')
 if(!crypto.verify(allowed[algorithm],Buffer.from(parts[0]+'.'+body),{key,dsaEncoding:'ieee-p1363'},Buffer.from(parts[2],'base64url')))throw Error('invalid signed fingerprints')
 return {pin:digest(key),sdp:sdp.replace(/^a=identity:.*\r?\n/m,'')}
}
async function request(url,body){
 const res=await fetch(url,{method:body?'POST':'GET',body,headers:body?{'Content-Type':'application/sdp'}:{},redirect:'error',signal:AbortSignal.timeout(body?10000:3500)})
 if(!res.ok){await res.body?.cancel();throw Object.assign(Error('signaling rejected'),{status:res.status})}
 let size=0,parts=[]
 for await(const chunk of res.body){size+=chunk.length;if(size>65536)throw Error('too large');parts.push(chunk)}
 return Buffer.concat(parts).toString()
}
async function discover({host,port}){
 if(!/^[a-z0-9.-]+$/i.test(host)||!Number.isInteger(port))throw Error('bad server')
 for(const scheme of ['https','http']){
  const url=scheme+'://'+host+':'+port+'/v1/join'
  try{
   const {protocol,version,players,maxPlayers}=JSON.parse(await request(url))
   if(Number.isInteger(protocol)&&/^\d+(\.\d+){1,3}$/.test(version))return {url,protocol,version,players,maxPlayers}
  }catch{}
 }
}
function pinPaths(c){
 const id=crypto.createHash('sha256').update(c.host+':'+c.port).digest('hex')
 return {file:'private/operator-'+id,pending:'private/pending-'+id}
}
function pinned(c){return fs.existsSync(pinPaths(c).file)}
function trust(c,pin){
 const {file,pending}=pinPaths(c)
 if(!/^[a-f0-9]{64}$/.test(pin)||!fs.existsSync(pending)||fs.readFileSync(pending,'utf8')!==pin)return false
 fs.renameSync(pending,file)
 return true
}
function install(client,c,url,progress,fail){
 const net=client.connection.nethernet
 clearInterval(net.pingInterval)
 net.socket.removeAllListeners('message')
 net.responseTimeoutMs=26000
 net.inactivityTimeoutMs=14000
 const link=client.connection,connect=link.connect.bind(link)
 link.connect=()=>{
  if(!net.identity?.token)return fail('Missing Bedrock multiplayer identity.')
  progress('NetherNet • gathering ICE')
  return connect()
 }
 net.signalHandler=signal=>{
  if(signal.type==='CONNECTERROR')return fail('NetherNet negotiation failed ('+Number(signal.data)+')')
  if(signal.type!=='CONNECTREQUEST')return
  ;(async()=>{
   progress('NetherNet • signed offer')
   if(!signal.data.includes('a=identity:')||!signal.data.includes('a=candidate:'))return fail('Incomplete NetherNet offer.')
   const answer=await request(url+'/'+net.networkId,signal.data)
   if(net._closed)return
   progress('NetherNet • checking server identity')
   let verified
   try{verified=verify(answer)}catch{return fail('Invalid server identity or fingerprint signature. No connection made.')}
   if(url.startsWith('http:')||pinned(c)){
    const {file,pending}=pinPaths(c)
    if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==verified.pin){
     fs.writeFileSync(pending,verified.pin,{mode:0o600})
     return fail((fs.existsSync(file)?'Changed':'New')+' operator key for '+c.host+':'+c.port+' (SHA256 SPKI) '+verified.pin+'. Verify before running mcbed trust '+verified.pin)
    }
   }
   progress('NetherNet • WebRTC')
   // Unreliable packets have a single zero fragment header and must
   // never be merged into the reliable channel's fragment accumulator.
   const channel=net.connection?.unreliable
   if(channel)channel.onmessage=({data})=>{
    const frame=Buffer.from(data)
    if(!net._closed&&frame.length>1&&frame[0]===0)net.emit('encapsulated',frame.subarray(1),net.connectionId)
   }
   await net.handleAnswer({data:verified.sdp,networkId:net.serverNetworkId})
  })().catch(e=>fail(e.status?'HTTP signaling rejected ('+e.status+')':'NetherNet signaling failed '+(e?.stack?.match(/[a-zA-Z0-9_.-]+[.]js:[0-9]+:[0-9]+/g)||[]).slice(0,5).join(' ')))
 }
}
module.exports={install,verify,trust,discover,pinned}
