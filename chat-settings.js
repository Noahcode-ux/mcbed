'use strict'
const fs=require('node:fs')
const {randomUUID}=require('node:crypto')
const {Writable}=require('node:stream')
const {createInterface}=require('node:readline/promises')
const file='private/chat-key'
const valid=s=>/^sk-hc-[a-zA-Z0-9_.-]{12,500}$/.test(s)

function read(){
 try{
  const stat=fs.lstatSync(file)
  if(!stat.isFile()||stat.size>512||stat.mode&0o077)return {error:'Check chat key permissions (600)'}
  const key=fs.readFileSync(file,'utf8').trim()
  return valid(key)?{key}:{error:'Invalid key • run mcbed setup'}
 }catch(e){return e.code==='ENOENT'?{}:{error:'Cannot read chat key'}}
}
function save(value){
 if(!value)return 'Chat settings unchanged.'
 if(value==='-'){
  fs.rmSync(file,{force:true})
  return 'Chat disabled. Saved key removed.'
 }
 if(!valid(value))throw Error('Expected a Hack Club AI key')
 const temp=file+'.'+randomUUID()
 try{
  fs.writeFileSync(temp,value,{mode:0o600,flag:'wx'})
  fs.renameSync(temp,file)
 }finally{fs.rmSync(temp,{force:true})}
 return 'Chat enabled on the next normal start.'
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
  process.stdout.write('Optional public chat replies via Hack Club AI • https://ai.hackclub.com/\n'+
   'Addressed public messages may go to the AI service. Whispers are ignored.\n'+
   'Hack Club AI key (hidden, Enter to '+(configured?'keep, - to remove':'skip')+') ')
  const key=(await rl.question('',{signal:abort.signal})).trim()
  if(key&&key!=='-'&&!valid(key))return '\nInvalid Hack Club AI key. Chat settings unchanged.'
  return '\n'+save(key)
 }catch(e){
  if(e.name==='AbortError')return '\nChat settings unchanged.'
  throw e
 }finally{rl.close()}
}
module.exports={read,save,prompt}
