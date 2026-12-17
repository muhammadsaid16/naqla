import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const root = new URL('../dist/client/', import.meta.url);
async function collect(path='') {
  const output=[];
  for(const entry of await readdir(new URL(path,root),{withFileTypes:true})) {
    const name=path+entry.name;
    if(name==='downloads'||name==='sw.js'||name==='offline-manifest.json'||name==='.assetsignore')continue;
    if(entry.isDirectory())output.push(...await collect(name+'/'));
    else { const bytes=await readFile(new URL(name,root));output.push({url:'/'+name,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}); }
  }
  return output;
}
// Sites can redirect and inject platform markup into HTML responses. Preserve all offline documents as verified binary resources.
const documents={'offline-shell.bin':'index.html','offline-licenses.bin':'licenses.html','offline-pilot.bin':'pilot.html'};
for(const [binary,html] of Object.entries(documents))await writeFile(new URL(binary,root),await readFile(new URL(html,root)));
const files=(await collect()).filter(f=>!f.url.endsWith('.html')).map(f=>documents[f.url.slice(1)]?{...f,cacheAs:'/'+documents[f.url.slice(1)]}:f).sort((a,b)=>a.url.localeCompare(b.url));
const version=createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0,20);
await writeFile(new URL('offline-manifest.json',root),JSON.stringify({version,files}));
console.log(`Offline manifest: ${files.length} verified resources, ${(files.reduce((n,f)=>n+f.size,0)/1048576).toFixed(2)} MiB.`);
