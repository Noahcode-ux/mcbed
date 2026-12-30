'use strict'
const base='https://oai.aihorde.net/v1'
const basic='koboldcpp/Llama-3.2-3B-Instruct'
// Only allow standard chat models. Exclude roleplay and unfiltered variants.
const instruct=/^(?:koboldcpp|lmstudio|meta-llama|Qwen|google|mistralai)\/(?:Llama-3\.[123]-(?:3|8|70)B-Instruct|Qwen2\.5-(?:1\.5|3|7|14|32)B-Instruct|Qwen3-30B-A3B-Instruct-2507|gemma-3-(?:4|12|27)b-it|Mistral-(?:7B-Instruct-v0\.3|Small-3\.2-24B-Instruct-2506))(?:-Q[4568](?:_K_[MS]|_0)?)?$/i
const other=/^(?:koboldcpp|lmstudio|google|Qwen)\/(?:gemma-4-E[24]B-it|Qwen3\.5-(?:2|4|9)B)$/i
function choose(list){
 const load=m=>(m.x_horde?.queued||0)/Math.max(1,m.x_horde?.workers||1)
 const ids=[...new Set(list.filter(m=>typeof m?.id==='string'&&(m.context_length??1024)>=1024&&
  (m.top_provider?.max_completion_tokens??48)>=48).sort((a,b)=>load(a)-load(b)||(b.x_horde?.workers||1)-(a.x_horde?.workers||1)).map(m=>m.id))]
 const primary=ids.filter(id=>instruct.test(id))
 return (primary.length?primary:ids.filter(id=>other.test(id))).slice(0,5)
}
function create(request,now){
 let models,expires=0
 return async function complete(messages,key,signal){
  // Discovery uses no account information and only runs on demand.
  if(!models||now()>=expires){
   try{
    const listing=await request(base+'/models',{method:'GET',redirect:'error',
     signal:AbortSignal.any([signal,AbortSignal.timeout(5500)])})
    if(listing.status===429)return listing
    if(!listing.ok){await listing.body?.cancel?.();throw Error('Catalog unavailable')}
    const matches=choose((await listing.json()).data)
    models=matches
    expires=now()+60000
   }catch{
    signal.throwIfAborted()
    models=models?.length?models:[basic]
    expires=now()+60000
   }
  }
  signal.throwIfAborted()
  if(!models.length)return {ok:false,status:503}
  const headers={'Content-Type':'application/json'}
  if(key)headers.Authorization='Bearer '+key
  const res=await request(base+'/chat/completions',{method:'POST',redirect:'error',signal,headers,
   body:JSON.stringify({model:models[0],messages,max_tokens:42,temperature:.6})})
  // Recheck the volunteer pool on a future message. Never replay a player message.
  if([400,404,408,503].includes(res.status))expires=0
  return res
 }
}
module.exports={create,choose}
