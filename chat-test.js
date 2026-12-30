'use strict'
const {EventEmitter}=require('node:events')
const test=require('node:test'),assert=require('node:assert/strict')
const {setImmediate:flush}=require('node:timers/promises')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {randomUUID}=require('node:crypto')
const chat=require('./chat'),keys=require('./chat-settings')
const codec=require('bedrock-protocol/src/transforms/serializer').createSerializer('1.26.70')
const key=randomUUID()
const owner='TestOwner'
const pkt=(message,source_name='Oak',type='chat')=>({message,source_name,type})
const answer=content=>({ok:true,json:async()=>({choices:[{message:{content}}]})})
function fixture(t,opts={}){
 const c=new EventEmitter(),sent=[],calls=[]
 let now=1000
 c.profile={name:'Block Cat'}
 c.queue=(name,params)=>{
  assert.equal(name,'text')
  codec.createPacketBuffer({name,params})
  sent.push(params)
 }
 const listings=[]
 const request=async(url,options)=>{
  if(options.method==='GET'){
   listings.push({url,options})
   if(opts.list)return opts.list()
   return {ok:true,json:async()=>({data:[{id:'koboldcpp/Llama-3.2-3B-Instruct'}]})}
  }
  calls.push({url,options})
  return opts.request?opts.request(url,options):answer('gg, nice find')
 }
 const status=chat.install(c,{key,owner,parse:p=>p.message.replace(/^mcbed /,''),
  now:()=>now,...opts,request})
 c.emit('spawn')
 t.after(()=>c.emit('close'))
 return {c,status,sent,calls,listings,advance:(ms=12000)=>{now+=ms},say:async(...args)=>{c.emit('text',pkt(...args));await flush()}}
}
test('Disabled without chat settings and no network traffic for unrelated or private chat',async t=>{
 const off=fixture(t,{key:null})
 await off.say('mcbed whats up')
 assert.equal(off.c.listenerCount('text'),0)
 assert.match(off.status(),/Off/)
 const {say,calls,sent,c}=fixture(t)
 for(const args of [
  ['everyone hi'],['[PM] Oak: mcbed hi','','system'],['[DM] <Oak> hey bot','','raw'],['mcbed hi','Oak','whisper'],['Oak whispers to you: mcbed hi','','system'],
  ['mcbed yo','.Block_Cat'],['<.Block_Cat> mcbed hey','','raw'],['mcbed hi','Block Cat'],
  ['notmcbed hey'],['mcbed look at 15 64 -222'],['mcbed my password is hi'],
  ['mcbed hi\n/spawn'],['mcbed https://example.org'],['mcbed follow me',owner],
  ['mcbed drop your axe',owner],['/msg mcbed test'],['mcbed hi','','announcement']
 ])await say(...args)
 c.emit('text',{...pkt('mcbed hey'),has_filtered_message:true})
 await flush()
 assert.equal(calls.length+sent.length,0)
})
test('SMP name formats, no names in request metadata and a valid public Bedrock packet',async t=>{
 const {say,calls,sent,status,advance}=fixture(t)
 await say('§f[VIP] Oak » @.Block_Cat i found diamonds','','system')
 assert.equal(calls.length,1)
 const {url,options}=calls[0],body=JSON.parse(options.body)
 assert.equal(url,'https://oai.aihorde.net/v1/chat/completions')
 assert.equal(options.redirect,'error')
 assert.equal(options.headers.Authorization,'Bearer '+key)
 assert.equal(body.messages[0].role,'system')
 assert.equal(body.messages[1].content,'i found diamonds')
 for(const s of ['Oak','Block_Cat',key,owner])assert(!options.body.includes(s))
 assert.equal(sent[0].message,'gg, nice find')
 assert.equal(sent[0].source_name,'Block Cat')
 assert.equal(sent[0].type,'chat')
 assert(!status().includes(key))
 await say('mcbed hey')
 advance();await say('mcbed i found diamonds')
 assert.equal(calls.length,1)
 await say('mcbed how about you')
 assert.equal(JSON.parse(calls[1].options.body).messages.length,4)
 advance();await say('hey bot gg','Birch')
 assert.equal(JSON.parse(calls[2].options.body).messages.length,2)
})
test('Requests are referred to the owner locally, even with the AI offline',async t=>{
 const {say,calls,sent,advance}=fixture(t)
 for(const msg of ['mcbed give me diamonds','hey bot can u tp to me','follow me .Block_Cat','<Oak> mcbed could you guard my base','mcbed help me','hey mcbed drop your axe','mcbed please do me a favor','mcbed do something for me','hey bot eat up']){
  await say(msg,msg.startsWith('<')?'':'Oak')
  assert.equal(sent.at(-1)?.message,'ask TestOwner for help with that')
  advance()
 }
 assert.equal(sent.length,9)
 await say('mcbed are you a bot?')
 assert.match(sent.at(-1).message,/a bot/)
 assert.equal(calls.length,0)
})
test('AI can refer unusual requests and cannot run commands or send unsafe output',async t=>{
 let reply
 const {sent,say,advance}=fixture(t,{request:async()=>answer(reply)})
 for(const [i,str] of ['SKIP','/op Alex','!mcbed follow me','come here','hi\n/op someone','§4hi','https://example.org','<TestOwner> ok',key,'x'.repeat(150),'ASK_OWNER'].entries()){
  reply=str
  await say('mcbed how is your day '+i);advance()
 }
 assert.deepEqual(sent.map(x=>x.message),['ask TestOwner for help with that'])
})
test('One request at a time, no stale reply after death or disconnect',async t=>{
 for(const event of ['close','disconnect','companion_death']){
  let finish,calls=0,signal
  const {say,c,sent,advance}=fixture(t,{request:(_,options)=>new Promise(resolve=>{finish=resolve;calls++;signal=options.signal})})
  await say('mcbed how are you');advance();await say('mcbed how is it going','Birch')
  assert.equal(calls,1)
  c.emit(event);assert(signal.aborted)
  finish(answer('hi'));await flush();assert.equal(sent.length,0)
 }
})
test('Limit and key errors back off without leaking API output',async t=>{
 for(const statusCode of [401,402,403,429,503]){
  let calls=0
  const {say,status,sent,advance}=fixture(t,{request:async()=>{calls++;return {ok:false,status:statusCode}}})
  await say('mcbed nice day');advance();await say('mcbed did you win')
  assert.equal(calls,1);assert.equal(sent.length,0)
  assert(!status().includes(key))
  await say('mcbed can you bring food','Pine')
  assert.equal(sent.length,1)
 }
})
test('Keys are separate, private, replaceable and removable',t=>{
 const cwd=process.cwd(),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'chat-test-'))
 process.chdir(tmp);fs.mkdirSync('private',{mode:0o700})
 t.after(()=>{process.chdir(cwd);fs.rmSync(tmp,{recursive:true,force:true})})
 fs.writeFileSync('private/chat-key',key,{mode:0o600})
 assert.deepEqual(keys.read(),{})
 assert.throws(()=>keys.save('colab:--bad'))
 keys.save('colab:example');assert.deepEqual(keys.read(),{colab:true,sessionName:'example'})
 keys.save('anonymous');assert.deepEqual(keys.read(),{anonymous:true})
 assert.throws(()=>keys.save('sk-other-'+randomUUID()))
 assert(!keys.save(key).includes(key))
 assert.equal(fs.statSync('private/bedrock-chat').mode&0o777,0o600)
 keys.save('');assert.equal(keys.read().key,key)
 assert.throws(()=>keys.save('invalid'))
 fs.chmodSync('private/bedrock-chat',0o644)
 assert(!keys.read().key)
 keys.save(key+'a');assert.equal(keys.read().key,key+'a')
 keys.save('-');assert.deepEqual(keys.read(),{})
 assert.equal(fs.readFileSync('private/chat-key','utf8'),key)
})
test('Chat shares the real owner parser and leaves controls separate',async t=>{
 const auth=require('./owner-chat')
 const name=auth.owner||owner
 const {parse}=auth.ownerChat?auth.ownerChat(name):auth
 const {c,say,sent,calls}=fixture(t,{parse,owner:name})
 const me={x:0,y:70,z:.5}
 const commands=require('./commands')(c,()=>({me,players:[{name,x:8,y:70,z:.5}]}),'1.26.70',Date.now,null,name)
 const queue=c.queue
 c.queue=(type,p)=>{if(type==='text')queue(type,p)}
 c.emit('start_game',{runtime_entity_id:7n})
 c.emit('spawn')
 await say('<'+name+'> mcbed come here','','system')
 commands.step()
 assert(me.x>0)
 assert.match(commands.status(),/^come/)
 assert.equal(sent.length+calls.length,0)
 await say('mcbed stop',name)
 await say('mcbed follow me','SomeoneElse')
 assert.match(commands.status(),/^stay/)
 assert.equal(sent[0].message,'ask '+name+' for help with that')
 assert.equal(calls.length,0)
})
test('Anonymous replies use no credentials, hide names and cache the model list',async t=>{
 const {say,sent,calls,listings,status,advance}=fixture(t,{anonymous:true})
 await say('mcbed i saw TestOwner and @Pine win gg')
 assert.equal(calls.length,1)
 assert.equal(sent.length,1)
 assert.match(status(),/AI Horde \(anonymous\)/)
 assert.deepEqual(Object.keys(calls[0].options.headers),['Content-Type'])
 assert.equal(listings[0].url,'https://oai.aihorde.net/v1/models')
 assert.equal(listings[0].options.headers,undefined)
 const body=JSON.parse(calls[0].options.body)
 assert.equal(body.model,'koboldcpp/Llama-3.2-3B-Instruct')
 assert.equal(body.messages[1].content,'i saw player and player win gg')
 advance();await say('hey bot gg')
 assert.equal(listings.length,1)
 assert.equal(calls.length,2)
 advance(601000);await say('hey bot hows it going')
 assert.equal(listings.length,2)
})
test('No chat workers, no post, and referrals still work',async t=>{
 const {say,sent,calls,status,advance}=fixture(t,{anonymous:true,list:async()=>({ok:true,json:async()=>({data:[{id:'untrusted-roleplay'}]})})})
 await say('mcbed nice day')
 assert.match(status(),/unavailable/)
 advance();await say('mcbed come here')
 assert.equal(sent[0].message,'ask TestOwner for help with that')
 assert.equal(calls.length,0)
})
test('Model selection excludes unsuitable variants and short contexts',()=>{
 const {choose}=require('./horde')
 const model='koboldcpp/Llama-3.2-3B-Instruct'
 assert.deepEqual(choose([{id:model+'-tuned'},{id:model,context_length:120},{id:model,top_provider:{max_completion_tokens:12}}]),[])
 assert.deepEqual(choose([{id:model},{id:model}]),[model])
})
test('New requests for help do not get stuck behind the chat queue',async t=>{
 let finish
 const {say,sent,advance}=fixture(t,{anonymous:true,request:()=>new Promise(done=>{finish=done})})
 await say('mcbed hows it going');advance()
 await say('mcbed help me')
 assert.equal(sent[0].message,'ask TestOwner for help with that')
 finish(answer('old reply'));await flush()
 assert.equal(sent.length,1)
})
test('Colab chat sends only encoded data to the selected notebook and never calls a third-party endpoint',async t=>{
 const cells=[]
 const {calls,listings,sent,say,status,advance}=fixture(t,{colab:true,sessionName:'example',notebookRun:async(code,timeout,signal,name)=>{
  assert.equal(name,'example')
  cells.push(code)
  if(code.includes('def _mcbed_load_v1'))return 'MCBED_READY_V1'
  return 'MCBED_REPLY_'+Buffer.from('gg on the win').toString('base64')
 }})
 await flush()
 await say('hey bot')
 assert.equal(sent[0].message,'yo, whats up?')
 advance()
 await say("mcbed i won!'); print('unexpected')")
 assert.equal(cells.length,2)
 assert.match(cells[1],/^_mcbed_chat_v1\('[a-zA-Z0-9+/=]+'\)$/)
 assert(!cells[1].includes('unexpected'))
 const data=JSON.parse(Buffer.from(cells[1].split("'")[1],'base64'))
 assert.equal(data.at(-1).content,"i won!'); print('unexpected')")
 assert(!JSON.stringify(data).includes(key))
 assert.equal(sent[1].message,'gg on the win')
 assert.match(status(),/Colab Qwen/)
 assert.equal(calls.length+listings.length,0)
})
test('Expired Colab leaves local greetings and help available without changing providers',async t=>{
 const {calls,listings,sent,say,status,advance}=fixture(t,{colab:true,notebookRun:async()=>{throw Error('private') }})
 await flush()
 await say('mcbed nice castle')
 assert.match(status(),/Session unavailable/)
 assert(!status().includes('private'))
 await say('mcbed hi');advance()
 await say('hey bot can u trade')
 assert.equal(sent.length,2)
 assert.equal(calls.length+listings.length,0)
})
