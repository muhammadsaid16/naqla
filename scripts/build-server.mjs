import {build} from 'esbuild';
import {mkdir,cp,writeFile} from 'node:fs/promises';
await mkdir('dist/client',{recursive:true});
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await cp('.openai/hosting.json','dist/.openai/hosting.json');
await build({entryPoints:['worker/index.ts'],outfile:'dist/server/index.js',bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true});
await writeFile('dist/server/wrangler.json',JSON.stringify({name:'naqlah',main:'index.js',compatibility_date:'2026-12-16',assets:{directory:'../client',binding:'ASSETS',run_worker_first:['/api/*']},d1_databases:[{binding:'DB',database_name:'naqlah-online',database_id:'00000000-0000-4000-8000-000000000000'}]},null,2));
console.log('Online Worker, D1 manifest and client assets built.');
