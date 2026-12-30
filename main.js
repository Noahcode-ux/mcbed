process.umask(0o077)
const fs=require('fs'),ping=require('./ping'),{observer,render}=require('./map')
const out=s=>process.stdout.write(s+'\n')
for(const k of ['log','debug','info','warn','error','trace','dir'])console[k]=()=>{}
const range=require('./range')
const chatSettings=require('./chat-settings')
const cmd=process.argv[2],file='private/config',state='private/state',auth=process.cwd()+'/private/auth'
const read=f=>JSON.parse(fs.readFileSync(f))
const write=(f,x)=>{fs.writeFileSync(f+'.tmp',JSON.stringify(x));fs.renameSync(f+'.tmp',f)}
const c={host:'',port:19132,version:'auto',owner:'',...(fs.existsSync(file)?read(file):{})}
const httpNet=require('./http-nethernet')
const {validOwner}=require('./owner-chat')
let target
let client,closing=false
function end(msg,code=1){
 if(closing)return
 closing=true
 if(cmd==='run'){
  fs.writeFileSync('private/result',msg+'\n')
  fs.rmSync(state,{force:true})
 }
 out(msg)
 try{client?.disconnect()}catch{}
 setTimeout(()=>process.exit(code),300)
}
const fail=e=>end('Bedrock request failed '+(e?.stack?.match(/[a-zA-Z0-9_.-]+[.]js:[0-9]+:[0-9]+/g)||[]).slice(0,4).join(' '))
process.on('uncaughtException',fail);process.on('unhandledRejection',fail)
function versionOf(p){
 const {Versions}=require('bedrock-protocol/src/options')
 return Object.keys(Versions).find(k=>Versions[k]===p.protocol)
}
async function discover(){
 try{
  target=await httpNet.discover(c)
  if(!target&&httpNet.pinned(c))return end('Pinned NetherNet service did not respond. No RakNet fallback.')
  const p=target||await ping(c.host,c.port)
  const version=versionOf(p)
  out((target?'NetherNet ':'RakNet ')+'Bedrock '+p.version+' • protocol '+p.protocol+(Number.isInteger(p.players)?' • '+p.players+' online':''))
  if(!version)return end('Unsupported Bedrock protocol. No connection attempted.')
  return version
 }catch{
  if(cmd!=='ping')return c.version==='auto'?require('bedrock-protocol/src/options').CURRENT_VERSION:c.version
  end('No Bedrock reply from '+c.host+':'+c.port+'. Status ping timed out. mcbed start also tries a direct connection.')
 }
}
async function main(){
 fs.mkdirSync('private',{recursive:true,mode:0o700})
 if(!['setup','logout'].includes(cmd)&&(!c.host||!validOwner(c.owner)))return end('Run mcbed setup first.')
 if(cmd==='trust'){
  if(!httpNet.trust(c,process.argv[3]||''))return end('Key does not match a pending server.')
  out('Operator key pinned for '+c.host+':'+c.port);return
 }
 if(cmd==='logout'){fs.rmSync(auth,{force:true,recursive:true});out('Local Bedrock cache cleared.');return}
 if(cmd==='setup'){
  const r=require('readline/promises').createInterface({input:process.stdin,output:process.stdout})
  for(const k of Object.keys(c))c[k]=(await r.question(k+' ['+c[k]+'] ')).trim()||c[k]
  r.close();c.port=Number(c.port)
  if(!validOwner(c.owner))return end('Use the exact Java username of the person controlling the bot.')
  if(!/^[a-z0-9.-]+$/i.test(c.host)||!Number.isInteger(c.port)||c.port<1||c.port>65535||!(c.version==='auto'||Object.hasOwn(require('bedrock-protocol/src/options').Versions,c.version)))return end('Invalid setting. Keep version auto or enter an exact supported Bedrock version.')
  const notice=await chatSettings.prompt()
  write(file,c);out('Saved.')
  if(notice)out(notice)
  return
 }
 if(cmd==='ping'){await discover();return}
 if(cmd==='login'){
  if(!process.stdin.isTTY)return end('Run mcbed login interactively in Termux.')
  fs.mkdirSync(auth,{recursive:true,mode:0o700})
  const {Authflow,Titles}=require('prismarine-auth')
  const flow=new Authflow('observer',auth,{flow:'live',authTitle:Titles.MinecraftNintendoSwitch,deviceType:'Nintendo'},p=>out('Sign into the second account privately at '+p.verification_uri+' with code '+p.user_code))
  const key=require('crypto').generateKeyPairSync('ec',{namedCurve:'secp384r1'}).publicKey.export({format:'der',type:'spki'})
  const result=await flow.getMinecraftBedrockToken(key.toString('base64'))
  if(!result.chain?.length||!result.token)return end('Bedrock sign-in incomplete.')
  write(auth+'/ready',true);out('Bedrock sign-in complete.');return
 }
 if(['status','watch','players','gear'].includes(cmd)){
  function view(){
   if(!fs.existsSync(state)){out('No current observer snapshot.');return false}
   const s=read(state)
   if(Date.now()-s.at>15000){out('Observer snapshot is stale.');return false}
   if(cmd==='watch')out('\x1b[2J\x1b[H'+render(s,process.argv[3]||''))
   else if(cmd==='gear'){
    if(!s.armor)out('Waiting for inventory')
    else {
     const a=s.armor
     out('Auto-equip • '+a.note)
     a.gear.forEach((name,i)=>out(['Head','Chest','Legs','Feet'][i].padEnd(8)+name))
     out('Spare armor  '+(a.available.join(', ')||'none'))
    }
   }
   else if(cmd==='players')out(s.players.map(p=>p.name+' '+p.d.toFixed(1)+'m').join('\n')||'No visible players')
   else {
    out(s.status+' • '+c.host+':'+c.port+' • '+s.players.length+' player'+(s.players.length===1?'':'s')+' visible')
    if(s.me)out('Position  '+[s.me.x,s.me.y,s.me.z].map(x=>x.toFixed(2)).join('  ')+' • '+s.dimension+(s.predicted?' (estimated)':''))
    if(s.limit){
     const owner=s.players.find(p=>p.name===c.owner)
     out('Owner     '+(owner?owner.d.toFixed(1)+' blocks away':'not visible')+' • command limit '+s.limit+' blocks')
     out('Terrain   '+s.requested+' chunks requested • '+(s.radius??'unknown')+' reported by server • '+(s.sections?'loaded':'waiting for chunks'))
    }
    if(s.life)out('Health    '+(s.life.hp??'?')+'/'+(s.life.max??'?')+' • '+s.life.state+' • auto-respawn on • '+s.life.count+' revivals')
    if(s.armor)out('Armor     '+s.armor.count+'/4 • '+s.armor.note)
    if(s.motion)out('Motion    '+s.motion.impulses+' pushes • '+s.motion.falls+' falls'+(s.motion.notice?' • '+s.motion.notice:''))
    if(s.chat)out('Chat      '+s.chat)
    if(s.control)out('Control   '+s.control.replace(' • World or life changed',' • Last reset on spawn or world change'))
   }
   return true
  }
  if(cmd==='watch'){do{await new Promise(r=>setTimeout(r,500))}while(view())}else view()
  return
 }
 if(!fs.existsSync(auth+'/ready'))return end('Run mcbed login with your separate Bedrock account first.')
 if(cmd==='check'){out('Bedrock profile ready.');return}
 if(cmd!=='run')return
 let controller,radius,ground,chat,status='Discovering',snapshot=()=>({players:[]})
 const save=()=>{if(!closing)write(state,{at:Date.now(),status,limit:range.blocks,requested:client?.viewDistance||4,radius,sections:ground?.loaded(),control:controller?.status(),chat:chat?.(),armor:controller?.gear(),life:controller?.life(),predicted:controller?.predicted(),motion:controller?.motion(),...snapshot()})}
 save();setInterval(save,1500)
 process.on('SIGINT',()=>end('Stopped manually',0));process.on('SIGTERM',()=>end('Stopped manually',0))
 const version=await discover()
 if(!version||closing)return
 status='Connecting '+version
 const bp=require('bedrock-protocol')
 const {address}=await require('node:dns').promises.lookup(c.host,{family:4})
 const opts=target?{transport:'nethernet',nethernet:{networkId:require('node:crypto').randomBytes(8).readBigUInt64BE(),webrtcBackend:'werift'},host:'127.0.0.1'}:{host:c.host}
 client=bp.createClient({...opts,port:c.port,version,skipPing:true,followPort:false,offline:false,username:'observer',profilesFolder:auth,raknetBackend:'jsp-raknet',useRaknetWorkers:false,connectTimeout:40000,conLog:()=>{},onMsaCode:()=>{end('Run mcbed login again.');throw Error('login')}})
 const progress=label=>{status=label;save()}
 if(target){
  // Initial LAN discovery is confined to loopback. Use the SMP address in the game login.
  client.options.host=c.host
  httpNet.install(client,c,target.url,progress,end)
 }else require('./transport')(client,address,progress)
 client.viewDistance=4
 const stats={}
 require('./packet-guard')(client,version,stats)
 let decoding=''
 const readPacket=client.readPacket.bind(client)
 client.readPacket=function(buf){
  const id=((buf[0]&127)|((buf[0]&128)?(buf[1]&7)<<7:0))
  decoding='packet '+id+' ('+buf.length+' bytes)'
  try{return readPacket(buf)}finally{decoding=''}
 }
 require('./ready')(client,stats)
 client.on('packet',p=>{const k=p?.data?.name;if(k)stats[k]=(stats[k]||0)+1})
 let expanded=false
 client.on('level_chunk',p=>{
  if(expanded||!(p.sub_chunk_count>0))return
  expanded=true
  setTimeout(()=>{if(!closing){
   range.requestView(client)
   client.queue('request_chunk_radius',{chunk_radius:range.chunks,max_radius:range.chunks})
  }},2500).unref()
 })
 client.on('chunk_radius_update',p=>{radius=p.chunk_radius})
 for(const [event,label] of [['session',target?'Opening NetherNet':'Opening RakNet'],['network_settings','Bedrock handshake'],['join','Loading world']])client.once(event,()=>{status=label+' '+version;save()})
 snapshot=observer(client)
 ground=require('./terrain').terrain(client,version,()=>snapshot().me)
 controller=require('./commands')(client,snapshot,version,Date.now,ground,c.owner)
 const {parse}=require('./owner-chat').ownerChat(c.owner)
 const owner=c.owner
 chat=require('./chat').install(client,{...chatSettings.read(),owner,parse,
  alive:()=>!closing&&!controller.life().dead})
 require('node:readline').createInterface({input:process.stdin,terminal:false}).on('line',line=>{if(line==='counts')write('private/counts',stats);else if(line==='terrain'&&snapshot().me)write('private/ground',ground.inspect(snapshot().me));else controller.local(line.trim())})
 client.once('spawn',()=>{
  setTimeout(()=>{
   if(!closing&&!ground.loaded())client.queue('request_chunk_radius',{chunk_radius:4,max_radius:range.chunks})
  },9000).unref()
 })
 const timer=setTimeout(()=>end('Bedrock spawn timed out.'),90000)
 client.on('spawn',()=>{clearTimeout(timer);status='Connected '+version;save()})
 client.on('error',e=>{
  if(e.optionalBlockEntity)return
  const source=(e.stack?.match(/[a-zA-Z0-9_.-]+[.]js:[0-9]+:[0-9]+/g)||[]).slice(0,4)
  write('private/last-error',{decoding,field:/^[a-zA-Z_.]{1,110}$/.test(e.field||'')?e.field:undefined,source,stats})
  end('Bedrock connection failed at '+status+' ('+(['ENETUNREACH','ETIMEDOUT','ECONNREFUSED','ENOTFOUND'].includes(e.code)?e.code:/timeout|timed out/i.test(e.message)?'timeout':'protocol or session error')+')'+(decoding?' '+decoding:''))})
 client.on('close',()=>end('Connection closed.'))
 client.on('disconnect',p=>{
  const reason=String(p.message||'')
  const label=/whitelist|allowlist|not.allowed/i.test(reason)?'whitelist':/another location|already|duplicate/i.test(reason)?'duplicate login':/outdated|incompatible/i.test(reason)?'version':/banned/i.test(reason)?'ban':'server disconnect'
  end('Disconnected at '+status+' ('+label+').')
 })
}
main().catch(fail)
