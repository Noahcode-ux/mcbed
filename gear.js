'use strict'
const slots=['helmet','chestplate','leggings','boots']
const rank=['leather','golden','chainmail','copper','iron','turtle','diamond','netherite']
const empty=i=>!i||i.network_id===0||i.count===0
const ref=(container_id,slot,stack_id)=>({slot_type:{container_id},slot,stack_id})
function autoEquip(c,items,nextId,options={}){
 const names=new Map(),worn=new Map(),blocked=new Set()
 let dead=false,running=false,task,timeout,pending,note='Waiting for inventory',self,paused=false
 function name(i){return empty(i)?'empty':names.get(i.network_id)||'unknown'}
 function armor(i){
  const [material,part,...other]=name(i).split('_')
  const slot=slots.indexOf(part),tier=rank.indexOf(material)
  if(other.length||slot<0||tier<0||i.count!==1)return
  const enchant=i.extra?.nbt?.nbt?.value?.ench?.value?.value||[]
  if(!Array.isArray(enchant)||enchant.some(e=>Number(e.id?.value)===27))return
  return {tier,slot,enchanted:enchant.length>0}
 }
 function reset(){
  clearTimeout(task);clearTimeout(timeout)
  pending=null;paused=false;blocked.clear();worn.clear()
 }
 function schedule(){
  if(!running||pending||paused)return
  clearTimeout(task);task=setTimeout(check,options.delay??200);task.unref()
 }
 // Geyser can report the worn item directly before (or instead of)
 // returning a matching request ID. Only accept our exact destination.
 function confirmWorn(){
  if(!pending)return
  const {item,source,slot,old}=pending
  const equipped=worn.get(slot)
  if(empty(equipped)||equipped.network_id!==item.network_id||equipped.count!==1)return
  if(items.get(source)===item)items.set(source,old)
  clearTimeout(timeout);pending=null;paused=false
  note='Server equipped '+name(item)
  schedule()
 }
 function check(){
  if(!running||pending||paused)return
  let best
  for(const [slot,item] of items){
   if(slot<0||slot>=36||empty(item)||!(item.stack_id>0))continue
   const a=armor(item)
   if(!a||!worn.has(a.slot))continue
   const old=worn.get(a.slot),current=armor(old)
   // Preserve special equipment and enchanted or equal-tier pieces.
   if(!empty(old)&&(!current||!(old.stack_id>0)||current.enchanted||a.tier<=current.tier))continue
   const key=[slot,item.stack_id,a.slot,old?.stack_id||0].join('/')
   if(blocked.has(key))continue
   if(!best||a.tier>best.tier)best={...a,source:slot,item,old,key}
  }
  if(!best)return
  const {source,slot,item,old}=best
  const swap=!empty(old),id=nextId()
  const action={type_id:swap?'swap':'place',legacy_type_id:swap?2:1,
   source:ref('hotbar_and_inventory',source,item.stack_id),
   destination:ref('armor',slot,swap?old.stack_id:0)}
  if(!swap)action.count=1
  pending={...best,id};note='Equipping '+name(item)
  timeout=setTimeout(()=>{
   if(pending?.id!==id)return
   paused=true;note='No server confirmation. Waiting for inventory refresh.'
  },options.timeout??6000);timeout.unref()
  try{
   options.send({request_id:id,actions:[action],custom_names:[],cause:'chat_public'})
  }catch{
   clearTimeout(timeout);pending=null;paused=true;note='Equipment request failed'
  }
 }
 c.on('start_game',p=>{reset();self=String(p.runtime_entity_id);running=false;items.clear()})
 c.on('spawn',()=>{running=!dead;schedule()})
 c.on('companion_death',()=>{dead=true;running=false;reset();items.clear();note='Waiting for respawn'})
 c.on('companion_revived',()=>{dead=false;running=true;note='Ready';schedule()})
 c.on('close',()=>{running=false;reset()})
 c.on('item_registry',p=>{
  names.clear()
  for(const i of p.itemstates)if(/^minecraft:[a-z0-9_]+$/.test(i.name))names.set(i.runtime_id,i.name.slice(10))
  schedule()
 })
 c.on('inventory_content',p=>{
  if(p.window_id==='armor'){
   for(let i=0;i<4;i++)worn.set(i,p.input[i])
   confirmWorn()
   if(note==='Waiting for inventory')note='Ready'
  }else if(p.window_id!=='inventory')return
  if(paused&&p.window_id==='inventory'){
   if(pending)blocked.add(pending.key)
   pending=null;paused=false;note='Inventory refreshed'
  }
  schedule()
 })
 c.on('inventory_slot',p=>{
  if(p.window_id==='armor'&&p.slot<4){worn.set(p.slot,p.item);confirmWorn()}
  else if(p.window_id!=='inventory')return
  schedule()
 })
 c.on('mob_armor_equipment',p=>{
  if(String(p.runtime_entity_id)!==self)return
  for(const [i,part] of slots.entries()){
   if(!p[part])continue
   if(!p[part].stack_id&&worn.get(i)?.network_id===p[part].network_id)continue
   worn.set(i,p[part])
  }
  confirmWorn();schedule()
 })
 c.on('item_stack_response',p=>{
  for(const r of p.responses){
   if(!pending||r.request_id!==pending.id)continue
   const {item,old,source,slot,key}=pending
   clearTimeout(timeout);pending=null;paused=false
   if(r.status!=='ok'){
    if(blocked.size>=72)blocked.delete(blocked.values().next().value)
    blocked.add(key);note='Server rejected '+name(item)
   }else{
    const updated=(container,index,stack)=>{
     const report=r.containers?.find(x=>x.slot_type.container_id===container)?.slots?.find(x=>x.slot===index)
     if(report?.count===0)return {network_id:0,count:0}
     return report?.item_stack_id!=null?{...stack,stack_id:report.item_stack_id}:stack
    }
    // Inventory updates may have arrived before the acknowledgement.
    if(worn.get(slot)===old)worn.set(slot,updated('armor',slot,item))
    if(items.get(source)===item)items.set(source,updated('hotbar_and_inventory',source,old))
    note='Server accepted '+name(item)
   }
   schedule()
  }
 })
 return ()=>{
  const gear=slots.map((part,i)=>worn.has(i)?name(worn.get(i)):'?')
  const count=gear.filter(n=>n!=='?'&&n!=='empty').length
  return {gear,count,note,available:[...items.values()].filter(i=>!empty(i)&&armor(i)).map(name)}
 }
}
module.exports=autoEquip
