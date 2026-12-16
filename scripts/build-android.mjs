import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, chmod, copyFile, cp, readdir, mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const version=JSON.parse(await readFile(join(root,'package.json'),'utf8')).version;
const sdk=process.env.ANDROID_HOME||process.env.ANDROID_SDK_ROOT||join(homedir(),'Android/Sdk');
const java=process.env.JAVA_HOME||(existsSync('/usr/lib/jvm/java-21-openjdk')?'/usr/lib/jvm/java-21-openjdk':null);
const env={...process.env,ANDROID_HOME:sdk,...(java?{JAVA_HOME:java}:{})};
const signing=process.env.NAQLAH_SIGNING_PROPERTIES||join(homedir(),'.local/share/naqlah/signing/release.properties');
if(!existsSync(signing)) {
  if(process.env.NAQLAH_CREATE_SIGNING_KEY!=='1')throw new Error('Missing signing properties. Set NAQLAH_SIGNING_PROPERTIES or explicitly opt into a new key with NAQLAH_CREATE_SIGNING_KEY=1. Never replace a key used by an installed release.');
  const dir=join(homedir(),'.local/share/naqlah/signing');await mkdir(dir,{recursive:true,mode:0o700});
  const store=join(dir,'naqlah-release.jks');if(existsSync(store))throw new Error('Signing store exists but properties are missing. Recover its credentials; refusing to overwrite it.');
  const password=randomBytes(32).toString('hex');
  execFileSync(java?join(java,'bin/keytool'):'keytool',['-genkeypair','-keystore',store,'-storepass:env','NAQLAH_NEW_STORE_PASSWORD','-keypass:env','NAQLAH_NEW_STORE_PASSWORD','-alias','naqlah','-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=Naqlah Android, OU=Naqlah, O=Naqlah, C=EG'],{env:{...env,NAQLAH_NEW_STORE_PASSWORD:password},stdio:'pipe'});
  await writeFile(signing,`storeFile=${store}\nstorePassword=${password}\nkeyAlias=naqlah\nkeyPassword=${password}\n`,{mode:0o600});await chmod(store,0o600);
  console.log('Created a local release signing key outside the source project. Back up its private directory securely for future updates.');
}
execFileSync(process.execPath,['scripts/sync-android.mjs'],{cwd:root,stdio:'inherit'});
execFileSync('./gradlew',['assembleRelease','assembleDebug','--no-daemon'],{cwd:join(root,'android'),env:{...env,NAQLAH_SIGNING_PROPERTIES:signing},stdio:'inherit'});
const downloadDir=join(root,'public/downloads');await mkdir(downloadDir,{recursive:true});
const apkName=`naqlah-${version}.apk`;
await copyFile(join(root,'android/app/build/outputs/apk/release/app-release.apk'),join(downloadDir,apkName));
const tools=(await readdir(join(sdk,'build-tools'))).filter(name=>/^\d+\.\d+\.\d+$/.test(name)).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}))[0];
execFileSync(join(sdk,'build-tools',tools,'apksigner'),['verify','--verbose',join(downloadDir,apkName)],{env,stdio:'inherit'});
const temporary=await mkdtemp(join(tmpdir(),'naqlah-artifacts-'));
try {
  const engineDir=join(temporary,'engine');await mkdir(engineDir);
  for(const name of ['stockfish-19-lite-single.js','stockfish-19-lite-single.wasm','COPYING.txt'])await copyFile(join(root,'public/engine',name),join(engineDir,name));
  await writeFile(join(engineDir,'README.txt'),'Stockfish.js 19.0.2, Stockfish 19 lite single-threaded. NNUE network embedded in WASM. GPLv3. Exact corresponding source and build instructions: https://github.com/nmrugg/stockfish.js/tree/v19.0.2\nThis ZIP preserves the engine files; use Naqlah offline preparation to install the whole web curriculum. No arbitrary JavaScript/model import is supported.\n');
  const stockfishName='stockfish-19-lite-nnue.zip';await rm(join(downloadDir,stockfishName),{force:true});
  execFileSync('zip',['-qr',join(downloadDir,stockfishName),'.'],{cwd:engineDir});
  const studioDir=join(temporary,'naqlah-android-studio');await mkdir(studioDir);
  for(const name of ['android','src','worker','drizzle','.openai','scripts','docs','design-system','index.html','package.json','package-lock.json','tsconfig.json','vite.config.ts','vercel.json','playwright.config.ts','playwright.offline.config.ts','tests','README.md','RELEASE.md'])await cp(join(root,name),join(studioDir,name),{recursive:true,filter:path=>!/(?:^|\/)\.wrangler(?:\/|$)|(?:^|\/)\.gradle(?:\/|$)|(?:^|\/)\.idea(?:\/|$)|(?:^|\/)build(?:\/|$)|(?:^|\/)local\.properties$/.test(path)});
  await cp(join(root,'public'),join(studioDir,'public'),{recursive:true,filter:path=>!/(?:^|\/)downloads(?:\/|$)/.test(path)});
  const studioName=`naqlah-android-studio-${version}.zip`;await rm(join(downloadDir,studioName),{force:true});
  execFileSync('zip',['-qr',join(downloadDir,studioName),'naqlah-android-studio'],{cwd:temporary});
  const info=async name=>{const bytes=await readFile(join(downloadDir,name));return{url:'/downloads/'+name,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};};
  await writeFile(join(downloadDir,'release.json'),JSON.stringify({version,apk:await info(apkName),studio:await info(studioName),stockfish:await info(stockfishName)},null,2));
  console.log('Signed APK, Android Studio source archive and Stockfish NNUE package ready in public/downloads. Rebuild the web Site to publish them.');
} finally { await rm(temporary,{recursive:true,force:true}); }
