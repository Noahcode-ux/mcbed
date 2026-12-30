function observer(client){
 const players=new Map()
 let me,self,dimension
 const ids=new Map()
 const id=p=>String(p.runtime_id??p.runtime_entity_id)
 client.on('start_game',p=>{self=id(p);me=p.player_position;dimension=p.dimension;players.clear();ids.clear()})
 client.on('change_dimension',p=>{dimension=p.dimension;me=p.position;players.clear();ids.clear()})
 client.on('add_player',p=>{
  ids.set(String(p.unique_id??p.runtime_id),id(p))
  if(id(p)!==self)players.set(id(p),{name:p.username.replace(/[^a-zA-Z0-9_. #+-]/g,'?').slice(0,32),...p.position})
 })
 client.on('remove_entity',p=>{players.delete(ids.get(String(p.entity_id_self))??String(p.entity_id_self));ids.delete(String(p.entity_id_self))})
 for(const event of ['move_player','move_entity','move_entity_delta'])client.on(event,p=>{
  const target=id(p)===self?me:players.get(id(p))
  if(target)for(const axis of ['x','y','z'])if(Number.isFinite((p.position||p)[axis]))target[axis]=(p.position||p)[axis]
 })
 const snapshot=()=>({me,dimension,players:me?[...players.values()].map(p=>({...p,d:Math.hypot(p.x-me.x,p.y-me.y,p.z-me.z)})).sort((a,b)=>a.d-b.d):[]})
 snapshot.position=()=>me
 return snapshot
}
function render({me,players,dimension},focus=''){
 if(!me)return 'Waiting for the server to send your position.'
 const grid=Array.from({length:17},()=>Array(33).fill('·'))
 const entries=[]
 let i=0
 for(const p of players){
  if(!p.name.toLowerCase().includes(focus.toLowerCase()))continue
  const dx=p.x-me.x,dz=p.z-me.z,x=16+Math.round(dx/3),z=8+Math.round(dz/6)
  const letter='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[i++]||'+'
  if(grid[z]?.[x])grid[z][x]=grid[z][x]==='·'?letter:'*'
  entries.push(letter+' '+p.name+'  '+p.d.toFixed(1)+'m  '+Math.round(dx)+' E  '+Math.round(-dz)+' N  '+Math.round(p.y-me.y)+' up')
 }
 grid[8][16]='@'
 return ['SPAWN  /  '+dimension+'  '+[me.x,me.y,me.z].map(Math.round).join(' '),'                N',...grid.map(r=>r.join('')),'@ you   * overlap   north up','Players in tracking range: '+entries.length,...entries].join('\n')
}
module.exports={observer,render}
