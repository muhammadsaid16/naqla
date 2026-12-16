import {test,expect,type APIRequestContext} from '@playwright/test';
const endpoint='http://127.0.0.1:8788/api/chess';
const token=()=>crypto.randomUUID().replaceAll('-','').repeat(2);
async function api(request:APIRequestContext,key:string,data:Record<string,unknown>,status=200){const r=await request.post(endpoint,{headers:{Authorization:'Bearer '+key},data});expect(r.status(),await r.text()).toBe(status);return await r.json();}
test('D1 arbitrates role, legal moves, revisions, simultaneous updates and idempotent ratings',async({request})=>{
 const a=token(),b=token(),c=token();let room=await api(request,a,{action:'create',name:'Alpha'});room=await api(request,b,{action:'join',id:room.id,name:'Beta'});
 await api(request,c,{action:'state',id:room.id},403);await api(request,b,{action:'move',id:room.id,move:'e7e5',revision:room.revision},409);await api(request,a,{action:'move',id:room.id,move:'e2e5',revision:room.revision},400);
 for(const [key,move]of[[a,'f2f3'],[b,'e7e5'],[a,'g2g4'],[b,'d8h4']])room=await api(request,key,{action:'move',id:room.id,move,revision:room.revision});
 expect(room.result).toBe('0-1');expect(room.players.w.id).toBeUndefined();for(let i=0;i<3;i++)await api(request,a,{action:'state',id:room.id});expect((await api(request,a,{action:'profile'})).games).toBe(1);expect((await api(request,b,{action:'profile'})).games).toBe(1);
});
test('queue matches two humans, rejects a stale move, and requires both players for agreed draws',async({request})=>{
 const a=token(),b=token();let room=await api(request,a,{action:'queue',time:600000});const second=await api(request,b,{action:'queue',time:600000});expect(second.id).toBe(room.id);room=await api(request,a,{action:'state',id:room.id});const before=room.revision;room=await api(request,a,{action:'move',id:room.id,move:'e2e4',revision:before});await api(request,a,{action:'move',id:room.id,move:'d2d4',revision:before},409);room=await api(request,a,{action:'draw',id:room.id});expect(room.result).toBe('*');room=await api(request,a,{action:'draw',id:room.id});expect(room.result).toBe('*');room=await api(request,b,{action:'draw',id:room.id});expect(room.result).toBe('1/2-1/2');
});
test('four-player tournament creates exactly six games, advances rounds and computes real final standings',async({request})=>{
 const keys=Array.from({length:4},token);let t=await api(request,keys[0],{action:'tournament-create',title:'QA cup'});
 for(let i=1;i<4;i++)t=await api(request,keys[i],{action:'tournament-join',id:t.id,name:'Cup '+i});await api(request,keys[1],{action:'tournament-start',id:t.id},403);
 t=await api(request,keys[0],{action:'tournament-start',id:t.id});expect(t.matches).toHaveLength(6);
 for(let round=0;round<3;round++){
  for(const match of t.matches.filter((m:any)=>m.round===round)){
   const participants=[];for(const key of keys){const view=await api(request,key,{action:'tournament-state',id:t.id});if(view.matches.find((m:any)=>m.id===match.id).mine)participants.push(key);}
   let r=await api(request,participants[0],{action:'state',id:match.id});expect(r.state).toBe('scheduled');r=await api(request,participants[1],{action:'state',id:match.id});expect(r.state).toBe('active');await api(request,participants[0],{action:'resign',id:match.id});
  }
  t=await api(request,keys[0],{action:'tournament-state',id:t.id});expect(t.round).toBe(round+1);
 }
 expect(t.status).toBe('finished');expect(t.players.reduce((sum:number,p:any)=>sum+p.points,0)).toBe(6);
});
test('two browser players join an invitation, exchange a legal move, and reconnect to the same room',async({browser})=>{
 const first=await browser.newContext(),second=await browser.newContext();const a=await first.newPage(),b=await second.newPage();try{
  await a.goto('/');await a.getByRole('button',{name:'العب أونلاين',exact:false}).click();await a.locator('#online-name').fill('Browser A');await a.getByRole('button',{name:'اعمل دعوة لصديق',exact:true}).click();const url=await a.getByRole('textbox',{name:'رابط دعوة المباراة',exact:true}).inputValue();
  await b.goto(url);await expect(b.locator('.online-hub .board')).toBeVisible();await expect(a.locator('.online-hub')).not.toContainText('في انتظار لاعب ينضم');await a.locator('.online-hub [data-square=e2]').click();await a.locator('.online-hub [data-square=e4]').click();await expect(b.locator('.online-hub .variation')).toContainText('e4');
  await b.reload();await expect(b.locator('.online-hub')).toBeVisible();await expect(b.locator('.online-hub .variation')).toContainText('e4');
 }finally{await first.close();await second.close();}
});
test('concurrent tournament starts cannot duplicate its six pairings',async({request})=>{
 const keys=Array.from({length:4},token);const t=await api(request,keys[0],{action:'tournament-create'});for(let i=1;i<4;i++)await api(request,keys[i],{action:'tournament-join',id:t.id});await Promise.all([api(request,keys[0],{action:'tournament-start',id:t.id}),api(request,keys[0],{action:'tournament-start',id:t.id})]);expect((await api(request,keys[0],{action:'tournament-state',id:t.id})).matches).toHaveLength(6);
});
