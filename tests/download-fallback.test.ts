import {it,expect} from 'vitest';
import worker from '../worker/index';
it('serves current download assets directly and redirects missing versioned archives to their primary copies',async()=>{
 const env={DB:null,ASSETS:{fetch:async()=>new Response('missing',{status:404})}} as unknown as Parameters<typeof worker.fetch>[1];
 for(const filename of ['naqlah-0.10.4.apk','naqlah-android-studio-0.10.4.zip','stockfish-19-full.wasm']){
  const url='/downloads/'+filename,r=await worker.fetch(new Request('https://example.test'+url),env);expect(r.status).toBe(302);expect(r.headers.get('Location')).toBe('https://naqla-beta.vercel.app'+url);
 }
 const missing=await worker.fetch(new Request('https://example.test/unknown'),env);expect(missing.status).toBe(404);
 env.ASSETS.fetch=async()=>new Response('current',{status:200});const current=await worker.fetch(new Request('https://example.test/downloads/naqlah-0.11.0.apk'),env);expect(current.status).toBe(200);expect(await current.text()).toBe('current');
});
