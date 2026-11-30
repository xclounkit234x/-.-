/* GX Launcher service worker — shell + offline clients + complete Monaco AMD bundle cache */
const GX_SW_VERSION="7";
const SHELL_CACHE="gx-launcher-shell-v"+GX_SW_VERSION;
const MONACO_VERSION="0.52.2";
const MONACO_CACHE="gx-monaco-"+MONACO_VERSION;
const MONACO_PREFIX=new URL("./github-tools/vendor/monaco/min/vs/",self.registration.scope).pathname;
const MONACO_CDN="https://cdn.jsdelivr.net/npm/monaco-editor@"+MONACO_VERSION;
const SHELL_URLS=[
 "./index.html","./github-tools.html","./github-tools/index.html","./github-tools/css/app.css",
 "./github-tools/js/app.js","./github-tools/js/large-file-uploader.js","./github-tools/js/editor.js","./github-tools/js/github-api.js","./github-tools/js/terminal.js","./github-tools/js/console/inspect.js","./github-tools/js/console/highlight.js","./github-tools/js/console/runtime.js","./github-tools/js/token-vault.js","./github-tools/js/mod-studio.js","./github-tools/js/zip-utils.js",
 "./chat.html","./clients.html","./downloads-data.js","./downloads.html","./mods.html","./news.html",
 "./resources/clientphoto.png","./resources/clients.png","./resources/fixed2.png","./resources/icon.png","./resources/main.png",
 "./resources/mods.png","./resources/news-icon.png","./resources/otherclients.png","./script.js","./servers.html",
 "./settings.html","./skins.html","./offline.html","./offline-catalog.json","./manifest.webmanifest","./sw.js","./styles.css"
];
async function warmShell(client,id){const cache=await caches.open(SHELL_CACHE);const results=await Promise.allSettled(SHELL_URLS.map(async path=>{const url=new URL(path,self.registration.scope);const response=await fetch(url,{cache:"reload"});if(!response.ok)throw Error(path+" HTTP "+response.status);await cache.put(url,response);}));const failed=results.map((r,i)=>r.status==="rejected"?{path:SHELL_URLS[i],error:String(r.reason)}:null).filter(Boolean);send(client,{type:"SHELL_READY",id,count:results.length-failed.length,total:results.length,partial:failed.length>0,failed});return failed;}
self.addEventListener("install",event=>event.waitUntil((async()=>{await warmShell(null,"install");await self.skipWaiting();})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(k=>(k.startsWith("gx-launcher-shell-")&&k!==SHELL_CACHE)||(k.startsWith("gx-monaco-")&&k!==MONACO_CACHE)).map(k=>caches.delete(k)));await self.clients.claim();})()));
function send(client,data){if(client&&client.postMessage)client.postMessage(data);}
function clientCacheName(folder){return "gx-client-"+encodeURIComponent(folder);}
async function cacheClient(client,id,item){
 const folder=String(item.folder||"");const paths=Array.isArray(item.files)?item.files:[];
 if(!folder||folder.includes("..")||!paths.length)throw new Error("Invalid client catalogue entry.");
 const tempName="gx-pending-"+encodeURIComponent(folder)+"-"+Date.now();const temp=await caches.open(tempName);let done=0;
 try{
  for(const path of paths){
   const file=String(path||"");if(!file||file.startsWith("/")||file.split("/").some(p=>p===".."))throw new Error("Unsafe file path.");
   const folderPath=folder.split("/").map(encodeURIComponent).join("/");const filePath=file.split("/").map(encodeURIComponent).join("/");
   const url=new URL("game/"+folderPath+"/"+filePath,self.registration.scope).href;
   const request=new Request(url,{credentials:"same-origin"});const response=await fetch(request);
   if(!response.ok)throw new Error("Download failed for "+file+" (HTTP "+response.status+").");
   await temp.put(request,response.clone());done++;send(client,{type:"CLIENT_PROGRESS",id,folder,done,total:paths.length,file});
  }
  const finalName=clientCacheName(folder);const finalCache=await caches.open(finalName);
  for(const request of await temp.keys()){const response=await temp.match(request);if(response)await finalCache.put(request,response);}
  await caches.delete(tempName);send(client,{type:"CLIENT_DONE",id,folder,done,total:paths.length});
 }catch(error){await caches.delete(tempName);send(client,{type:"CLIENT_ERROR",id,folder,message:error&&error.message?error.message:String(error),done,total:paths.length});}
}
async function precacheMonaco(client,id){
 const cache=await caches.open(MONACO_CACHE);
 try{
  const metadata=await fetch("https://data.jsdelivr.com/v1/package/npm/monaco-editor@"+MONACO_VERSION+"/flat",{cache:"no-cache"});
  if(!metadata.ok)throw new Error("Could not retrieve Monaco file manifest (HTTP "+metadata.status+").");
  const data=await metadata.json();
  const files=data.files.filter(f=>f.type==="file"&&f.name.startsWith("/min/vs/"));
  if(!files.length)throw new Error("The Monaco package manifest contained no AMD editor assets.");
  const existing=await cache.keys();if(existing.length===files.length){send(client,{type:"MONACO_CACHE_DONE",id,count:existing.length,version:MONACO_VERSION});return;}
  let done=0,failed=[];
  const queue=files.slice();
  async function runner(){while(queue.length){const file=queue.shift();const relative=file.name.slice("/min/vs/".length);const localUrl=new URL(MONACO_PREFIX+relative,self.location.origin).href;const remoteUrl=MONACO_CDN+file.name;
   try{if(await cache.match(localUrl)){done++;continue;}const response=await fetch(remoteUrl);if(!response.ok)throw new Error("HTTP "+response.status);await cache.put(localUrl,response.clone());}
   catch(error){failed.push(file.name);}
   done++;if(done%10===0||done===files.length)send(client,{type:"MONACO_CACHE_PROGRESS",id,done,total:files.length,failed:failed.length});
  }}
  await Promise.all(Array.from({length:6},runner));
  if(failed.length)throw new Error(failed.length+" of "+files.length+" Monaco files failed to cache. Retry while online.");
  send(client,{type:"MONACO_CACHE_DONE",id,count:done,version:MONACO_VERSION});
 }catch(error){send(client,{type:"MONACO_CACHE_ERROR",id,message:error.message||String(error)});}
}
self.addEventListener("message",event=>{
 const data=event.data||{};const source=event.source;
 if(data.type==="PREPARE_SHELL")event.waitUntil(warmShell(source,data.id));
 if(data.type==="CACHE_CLIENT")event.waitUntil(cacheClient(source,data.id,data.client||{}));
 if(data.type==="CLEAR_CLIENT")event.waitUntil((async()=>{const folder=String(data.folder||"");const removed=await caches.delete(clientCacheName(folder));send(source,{type:"CLIENT_CLEARED",id:data.id,folder,removed});})());
 if(data.type==="PRECACHE_MONACO")event.waitUntil(precacheMonaco(source,data.id));
 if(data.type==="GET_STATUS")event.waitUntil((async()=>{const keys=await caches.keys(),shell=await caches.open(SHELL_CACHE),monaco=await caches.open(MONACO_CACHE);send(source,{type:"STATUS",id:data.id,shellReady:keys.includes(SHELL_CACHE),shellCount:(await shell.keys()).length,monacoReady:(await monaco.keys()).length>0,monacoCount:(await monaco.keys()).length,cachedClients:keys.filter(k=>k.startsWith("gx-client-")).map(k=>k.slice("gx-client-".length))});})());
});
self.addEventListener("fetch",event=>{
 const request=event.request;if(request.method!=="GET")return;const url=new URL(request.url);
 if(url.origin===self.location.origin&&url.pathname.includes(MONACO_PREFIX)){
  event.respondWith((async()=>{const cache=await caches.open(MONACO_CACHE);const cached=await cache.match(request);if(cached)return cached;
   const relative=url.pathname.slice(url.pathname.indexOf(MONACO_PREFIX)+MONACO_PREFIX.length);
   const remote=MONACO_CDN+"/min/vs/"+relative;
   try{const response=await fetch(remote);if(response.ok)await cache.put(request,response.clone());return response;}
   catch(_){return new Response("Monaco asset is not cached yet. Reconnect and choose Cache editor now.",{status:503,headers:{"Content-Type":"text/plain;charset=utf-8"}});}
  })());return;
 }
 if(url.origin!==self.location.origin)return;
 if(request.mode==="navigate"){event.respondWith((async()=>{try{const response=await fetch(request);if(response&&response.ok){const cache=await caches.open(SHELL_CACHE);cache.put(request,response.clone()).catch(()=>{});}return response;}catch(_){const cached=await caches.match(request);if(cached)return cached;const fallback=await caches.match(new URL("index.html",self.registration.scope).href);if(fallback)return fallback;return new Response("GX Launcher is offline and this page has not been cached yet.",{status:503,headers:{"Content-Type":"text/plain;charset=utf-8"}});}})());return;}
 event.respondWith((async()=>{const cached=await caches.match(request);if(cached)return cached;try{return await fetch(request);}catch(_){return new Response("This resource is not available offline.",{status:503,headers:{"Content-Type":"text/plain;charset=utf-8"}});}})());
});