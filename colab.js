'use strict'
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process')
const init=fs.readFileSync(path.join(__dirname,'colab-model.py'),'utf8')

// Use the authorized CLI's stdin interface. Never put chat data in argv, invoke
// a shell, create a VM, publish a URL, or send traffic to keep a session awake.
function execute(code,timeout,signal,sessionName){
 return new Promise((resolve,reject)=>{
  signal.throwIfAborted()
  const p=spawn('colab-remote',['exec','-s',sessionName,'--timeout',String(timeout)],{
   stdio:['pipe','pipe','ignore'],signal,timeout:(timeout+8)*1000
  })
  let output=''
  p.stdout.setEncoding('utf8')
  p.stdout.on('data',chunk=>{output=(output+chunk).slice(-4096)})
  const fail=()=>reject(Error('Colab unavailable'))
  p.stdin.on('error',fail)
  p.on('error',fail)
  p.on('close',code=>code===0?resolve(output):fail())
  p.stdin.end(code+'\n')
 })
}
function create(run=execute,sessionName='mcbed'){
 if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(sessionName))throw Error('Invalid session name')
 let ready=false,pending,closed=false
 const session=new AbortController()
 function warm(){
  if(closed)return Promise.resolve(false)
  if(ready)return Promise.resolve(true)
  if(!pending)pending=run(init,210,session.signal,sessionName)
   .then(out=>{ready=!closed&&out.includes('MCBED_READY_V1');return ready})
   .catch(()=>false).finally(()=>{pending=null})
  return pending
 }
 async function complete(messages,_key,signal){
  if(!ready||closed)throw Error('Colab not ready')
  const data=Buffer.from(JSON.stringify(messages)).toString('base64')
  let out
  try{out=await run("_mcbed_chat_v1('"+data+"')",24,AbortSignal.any([signal,session.signal]),sessionName)}
  catch(e){if(!signal.aborted)ready=false;throw e}
  const found=out.match(/MCBED_REPLY_([a-zA-Z0-9+/]{1,1024}={0,2})/)
  if(!found){ready=false;throw Error('No notebook reply')}
  const content=Buffer.from(found[1],'base64').toString('utf8')
  return {ok:true,json:async()=>({choices:[{message:{content}}]})}
 }
 return {warm,complete,close(){closed=true;ready=false;session.abort()},ready:()=>ready}
}
module.exports={create}
