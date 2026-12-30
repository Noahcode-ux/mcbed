'use strict'
const fs=require('node:fs')
const {randomUUID}=require('node:crypto')
const {Writable}=require('node:stream')
const {createInterface}=require('node:readline/promises')
// A provider-specific file keeps credentials from being reused across services.
const file='private/bedrock-chat'
const session=/^colab:([A-Za-z0-9][A-Za-z0-9_-]{0,47})$/
const valid=s=>/^[a-zA-Z0-9_-]{16,128}$/.test(s)&&!/^(?:sk-|AIza|gh[pousr]_|github_pat_|hf_)/i.test(s)
function read(){
 try{
  const stat=fs.lstatSync(file)
  if(!stat.isFile()||stat.size>512||stat.mode&0o077)return {error:'Check chat key permissions (600)'}
  const key=fs.readFileSync(file,'utf8').trim()
  const match=key.match(session)
  if(match)return {colab:true,sessionName:match[1]}
  if(key==='anonymous')return {anonymous:true}
  return valid(key)?{key}:{error:'Invalid key • run mcbed setup'}
 }catch(e){return e.code==='ENOENT'?{}:{error:'Cannot read chat key'}}
}
function save(value){
 if(!value)return 'Chat settings unchanged.'
 if(value==='-'){
  fs.rmSync(file,{force:true})
  return 'Chat disabled. Saved key removed.'
 }
 if(value!=='anonymous'&&!session.test(value)&&!valid(value))throw Error('Expected an AI Horde key')
 const temp=file+'.'+randomUUID()
 try{
  fs.writeFileSync(temp,value,{mode:0o600,flag:'wx'})
  fs.renameSync(temp,file)
 }finally{fs.rmSync(temp,{force:true})}
 return (session.test(value)?'Colab':'AI Horde')+' chat enabled on the next normal start.'
}
async function prompt(){
 if(!process.stdin.isTTY||!process.stdout.isTTY)return
 const configured=fs.existsSync(file)
 const silent=new Writable({write(chunk,enc,done){done()}})
 const rl=createInterface({input:process.stdin,output:silent,terminal:true,historySize:0})
 const abort=new AbortController()
 rl.once('SIGINT',()=>abort.abort())
 rl.once('close',()=>abort.abort())
 try{
  const current=read()
  const name=current.sessionName||'mcbed'
  process.stdout.write('Optional chat • c for Qwen via colab-remote in '+name+', or colab:NAME to select an active session.\n'+
   'Colab receives addressed public chat. Sessions expire. No automatic provider switch.\n'+
   'Optional AI Horde chat • free without an account. Volunteer workers can read addressed public messages.\n'+
   'Type y for anonymous chat, - for off, or paste an optional AI Horde key (hidden).\n'+
   'Enter to '+(configured?'keep current setting':'leave off')+' ')
  const answer=(await rl.question('',{signal:abort.signal})).trim()
  const key=/^(c|colab)$/i.test(answer)?'colab:'+name:/^(y|yes|anonymous)$/i.test(answer)?'anonymous':answer
  if(key&&key!=='-'&&key!=='anonymous'&&!session.test(key)&&!valid(key))return '\nInvalid setting. Chat settings unchanged.'
  return '\n'+save(key)
 }catch(e){
  if(e.name==='AbortError')return '\nChat settings unchanged.'
  throw e
 }finally{rl.close()}
}
module.exports={read,save,prompt}
