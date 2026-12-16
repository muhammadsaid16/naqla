import { cp, mkdir, readdir, rm, access } from 'node:fs/promises';
const root=new URL('../',import.meta.url);
await access(new URL('dist/client/index.html',root));
const destination=new URL('android/app/src/main/assets/site/',root);
await rm(destination,{recursive:true,force:true});await mkdir(destination,{recursive:true});
for(const file of await readdir(new URL('dist/client/',root))) {
  if(['downloads','sw.js','offline-manifest.json','client','server','.openai'].includes(file)||/^offline-.*\.bin$/.test(file))continue;
  await cp(new URL('dist/client/'+file,root),new URL(file,destination),{recursive:true});
}
console.log('Android assets synced: full local curriculum, fonts, pieces, JS, WASM and licenses. Download artifacts excluded.');
