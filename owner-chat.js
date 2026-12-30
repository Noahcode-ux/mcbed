'use strict'
const validOwner=name=>typeof name==='string'&&/^[A-Za-z0-9_]{3,16}$/.test(name)
const clean=value=>String(value??'').replace(/§[0-9a-z]/gi,'').trim()
const normal=value=>value.replace(/ +/g,' ').toLowerCase().replace(/^!?(?:bed|mcbed|bot) +/,'').replace(/[.!?]+$/,'').trim()
const movement=/^(come here|come|follow me|look at me|stop|stay|cancel)$/
function ownerChat(owner){
 if(!validOwner(owner))throw new Error('Invalid Java owner name')
 const format=new RegExp('^(?:\\[[^\\[\\]<>:]{1,24}\\] *){0,3}(?:<'+owner+'> +|'+owner+' *(?:[:»➜›┃|]|-> me\\]) +|'+owner+' whispers(?: to you)?: +)(.+)$')
 function parse(p){
  const msg=clean(p.message),source=clean(p.source_name)
  if(!msg||msg.length>350||/[\r\n\u0000-\u001f\u2028\u2029]/.test(msg))return
  if(source){
   if(source!==owner||!['chat','whisper'].includes(p.type))return
   return normal(msg)
  }
  if(!['chat','whisper','system','raw'].includes(p.type))return
  const line=msg.match(format)
  if(!line)return
  const command=normal(line[1])
  // Never give item authority to a rendered line.
  if(movement.test(command))return command
 }
 function shape(p){
  const line=clean(p.message)
  if(line.length>350||!line.includes(owner)||!/(?:come here|follow me|look at me|stay|stop)[.!?]*$/i.test(line))return
  return p.type+' '+line.replace(owner,'@').replace(/[\p{L}\p{N}_]+/gu,'#').replace(/[^#@\[\]<>:»➜›┃|. !?-]/g,'*').slice(0,75)
 }
 return {parse,shape,movement}
}
module.exports={ownerChat,validOwner}
