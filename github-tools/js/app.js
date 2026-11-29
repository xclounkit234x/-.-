import {initLargeFileUploader} from "./large-file-uploader.js";
import {GitHubAPI} from "./github-api.js";
import {unzip,zipFiles} from "./zip-utils.js";
import {loadMonaco, getEditor, setEditorFile, inferLanguage} from "./editor.js";
import {initTerminal, log, runSnippet, getNetworkHistory, getErrorHistory, getExecutionHistory, clearConsole, renderArguments} from "./terminal.js";
import {highlightJavaScript} from "./console/highlight.js";
import {renderValue} from "./console/inspect.js";
import {vaultExists,createVault,unlockVault,lockVault,isVaultUnlocked,saveVaultToken,listVaultTokens,readVaultToken,deleteVaultToken,clearVault,exportVaultBackup,importVaultBackup} from "./token-vault.js";
const $ = id => document.getElementById(id);
let api = null, user = null, activeToken = null, repositories = [], selectedRepo = null, currentFile = null, currentSha = null, dirty = false;
const connectDialog = $("connect-dialog"), commitDialog = $("commit-dialog");
function setNetwork() {
  const online = navigator.onLine; $("network-state").className = "status-dot " + (online ? "online" : "offline");
  $("network-label").textContent = online ? "Online" : "Offline"; $("overview-mode").textContent = online ? "Online" : "Offline";
}
window.addEventListener("online", setNetwork); window.addEventListener("offline", setNetwork); setNetwork();
function view(name) {
  document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+name));
  document.querySelectorAll(".nav").forEach(n=>n.classList.toggle("active",n.dataset.view===name));
  if(name==="editor") ensureEditor().catch(e=>log(e.message,"error"));
}
document.querySelectorAll(".nav").forEach(n=>n.addEventListener("click",()=>view(n.dataset.view)));
document.querySelectorAll("[data-go]").forEach(n=>n.addEventListener("click",()=>view(n.dataset.go)));
function openConnect(){ $("connect-error").textContent=""; connectDialog.showModal(); }
$("connect-open").addEventListener("click",openConnect); $("overview-connect").addEventListener("click",openConnect);
async function connect() {
  const token=$("github-token").value.trim(); if(!token) return;
  $("connect-submit").disabled=true; $("connect-error").textContent="Checking token…";
  try {
    const candidate=new GitHubAPI(token); const me=await candidate.me();
    api=candidate; activeToken=token; user=me; $("github-token").value=""; connectDialog.close();
    $("connect-open").textContent=me.login; $("overview-connection").textContent=me.login;
    log("Connected as @"+me.login,"success"); await loadRepos(); view("repositories");
  } catch(e) { $("connect-error").textContent=e.message; }
  finally {$("connect-submit").disabled=false;}
}
$("connect-form").addEventListener("submit",e=>{e.preventDefault();connect();});
$("connect-form").querySelector('[value="cancel"]').addEventListener("click",()=>connectDialog.close());
async function loadRepos(){
  if(!api) return; $("repo-list").textContent="Loading repositories…";
  try { repositories=await api.repos(); renderRepos(); syncLargeRepoSelect(); log(`Loaded ${repositories.length} repositories.`,"success"); }
  catch(e){$("repo-list").textContent=e.message;log(e.message,"error");}
}
function renderRepos(){
  const filter=$("repo-filter").value.toLowerCase(); const list=$("repo-list"); list.replaceChildren();
  const visible=repositories.filter(r=>(r.full_name+" "+(r.description||"")).toLowerCase().includes(filter));
  if(!visible.length){list.className="repo-list empty-state";list.textContent="No matching repositories.";return;}
  list.className="repo-list";
  for(const repo of visible){
    const card=document.createElement("article");card.className="repo-card";
    const info=document.createElement("div");const name=document.createElement("b");name.textContent=repo.full_name;
    const desc=document.createElement("p");desc.textContent=(repo.description||"No description") + " · "+repo.default_branch+" · "+(repo.private?"Private":"Public");
    info.append(name,desc);const actions=document.createElement("div");actions.className="repo-actions";
    const browse=document.createElement("button");browse.className="button secondary small";browse.textContent="Browse files";browse.addEventListener("click",()=>browseRepo(repo));
    const open=document.createElement("button");open.className="button subtle small";open.textContent="GitHub ↗";open.addEventListener("click",()=>window.open(repo.html_url,"_blank","noopener"));
    actions.append(browse,open);card.append(info,actions);list.append(card);
  }
}
$("repo-filter").addEventListener("input",renderRepos);$("refresh-repos").addEventListener("click",loadRepos);
function syncLargeRepoSelect(){const select=$("large-repo-select");if(!select)return;const keep=selectedRepo?.full_name||select.value;select.replaceChildren();const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Choose a repository…";select.append(placeholder);for(const repo of repositories){const option=document.createElement("option");option.value=repo.full_name;option.textContent=repo.full_name+" · "+repo.default_branch;select.append(option);}select.value=repositories.some(r=>r.full_name===keep)?keep:"";}
$("large-repo-select")?.addEventListener("change",e=>{selectedRepo=repositories.find(r=>r.full_name===e.target.value)||null;if(selectedRepo)log("Large-file destination: "+selectedRepo.full_name,"success");});
async function browseRepo(repo){
  if(!api)return;selectedRepo=repo;const largeRepoSelect=$("large-repo-select");if(largeRepoSelect)largeRepoSelect.value=repo.full_name;view("repositories");
  let panel=document.getElementById("file-browser");if(!panel){panel=document.createElement("div");panel.id="file-browser";panel.className="file-tree";$("repo-list").after(panel);}
  panel.textContent="Loading "+repo.full_name+"…";
  try{const items=await api.contents(repo.owner.login,repo.name,"",repo.default_branch);panel.replaceChildren();const exportZip=document.createElement("button");exportZip.className="button secondary small";exportZip.textContent="Export repository as ZIP";exportZip.onclick=()=>exportFolder(repo,"").catch(e=>log(e.message,"error"));panel.append(exportZip);
    const heading=document.createElement("div");heading.className="file-row";heading.innerHTML="<b>📁 "+repo.full_name+"</b><small>"+repo.default_branch+"</small>";panel.append(heading);
    for(const item of items){const row=document.createElement("div");row.className="file-row";row.style.paddingLeft="18px";const label=document.createElement("span");label.textContent=(item.type==="dir"?"📁 ":"📄 ")+item.name;const meta=document.createElement("small");meta.textContent=item.type==="dir"?"Folder":formatSize(item.size);row.append(label,meta);row.addEventListener("click",()=>item.type==="dir"?browseFolder(repo,item.path,panel):openFile(repo,item.path));panel.append(row);}
  }catch(e){panel.textContent=e.message;log(e.message,"error");}
}
async function browseFolder(repo,path,panel){
  try{const items=await api.contents(repo.owner.login,repo.name,path,repo.default_branch);panel.replaceChildren();const exportZip=document.createElement("button");exportZip.className="button secondary small";exportZip.textContent="Export this folder as ZIP";exportZip.onclick=()=>exportFolder(repo,path).catch(e=>log(e.message,"error"));panel.append(exportZip);const back=document.createElement("button");back.className="button subtle small";back.textContent="← Repository root";back.onclick=()=>browseRepo(repo);panel.append(back);
    for(const item of items){const row=document.createElement("div");row.className="file-row";const label=document.createElement("span");label.textContent=(item.type==="dir"?"📁 ":"📄 ")+item.name;row.append(label);row.onclick=()=>item.type==="dir"?browseFolder(repo,item.path,panel):openFile(repo,item.path);panel.append(row);}
  }catch(e){panel.textContent=e.message;}
}
function formatSize(n){return n<1024?n+" B":(n/1024).toFixed(1)+" KB";}
async function ensureEditor(){const ed=await loadMonaco($("monaco-editor"),()=>{dirty=true;$("editor-message").textContent="Unsaved changes";$("save-file").disabled=!currentFile;});$("overview-editor").textContent="Ready";return ed;}
async function openFile(repo,path){
  try{const file=await api.file(repo.owner.login,repo.name,path,repo.default_branch);selectedRepo=repo;currentFile=path;currentSha=file.sha;dirty=false;
    await ensureEditor();setEditorFile(file.text,inferLanguage(path),`inmemory://${repo.owner.login}/${repo.name}/${path}`);
    $("editor-repo").textContent=repo.full_name;$("editor-path").textContent=path;$("editor-tab").textContent=path.split("/").pop();$("editor-language").textContent=inferLanguage(path);$("editor-message").textContent="Loaded from "+repo.default_branch;$("save-file").disabled=true;view("editor");log("Opened "+repo.full_name+"/"+path,"success");
  }catch(e){log(e.message,"error");alert("Could not open file: "+e.message);}
}
$("save-file").addEventListener("click",()=>{if(!currentFile||!selectedRepo)return;$("commit-error").textContent="";commitDialog.showModal();});
$("commit-form").addEventListener("submit",async e=>{
 e.preventDefault();if(!api||!currentFile||!selectedRepo)return;$("commit-submit").disabled=true;$("commit-error").textContent="Committing…";
 try{const branches=await api.branches(selectedRepo.owner.login,selectedRepo.name);const branch=branches.find(b=>b.name===selectedRepo.default_branch);const result=await api.saveFile(selectedRepo.owner.login,selectedRepo.name,currentFile,getEditor().getValue(),$("commit-message").value,selectedRepo.default_branch,currentSha);currentSha=result.content.sha;dirty=false;$("save-file").disabled=true;$("editor-message").textContent="Committed successfully";commitDialog.close();log("Committed "+currentFile+" to "+selectedRepo.default_branch,"success");}
 catch(err){$("commit-error").textContent=err.message;log(err.message,"error");}
 finally{$("commit-submit").disabled=false;}
});
const consoleInput=$("console-input"), consoleHighlight=$("console-highlight"), consoleGutter=$("console-gutter");
function syncConsoleEditor(){
  if(!consoleInput||!consoleHighlight)return;
  const source=consoleInput.value;
  consoleHighlight.replaceChildren(highlightJavaScript(source+"\\n"));
  consoleHighlight.scrollTop=consoleInput.scrollTop;consoleHighlight.scrollLeft=consoleInput.scrollLeft;
  const lines=Math.max(1,source.split("\\n").length);
  consoleGutter.textContent=Array.from({length:lines},(_,i)=>i+1).join("\\n");
  const before=source.slice(0,consoleInput.selectionStart).split("\\n");
  $("console-cursor").textContent="Ln "+before.length+" · Col "+(before[before.length-1].length+1);
}
consoleInput?.addEventListener("input",syncConsoleEditor);
consoleInput?.addEventListener("click",syncConsoleEditor);
consoleInput?.addEventListener("keyup",syncConsoleEditor);
consoleInput?.addEventListener("scroll",()=>{consoleHighlight.scrollTop=consoleInput.scrollTop;consoleHighlight.scrollLeft=consoleInput.scrollLeft;consoleGutter.scrollTop=consoleInput.scrollTop;});
consoleInput?.addEventListener("keydown",e=>{
  if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();activateConsoleTab("console");runSnippet(e.target.value);return;}
  if(e.key==="Tab"){e.preventDefault();const start=e.target.selectionStart,end=e.target.selectionEnd,value=e.target.value;e.target.value=value.slice(0,start)+"  "+value.slice(end);e.target.selectionStart=e.target.selectionEnd=start+2;syncConsoleEditor();}
});
$("run-snippet").addEventListener("click",()=>{activateConsoleTab("console");runSnippet(consoleInput.value);});
$("console-clear")?.addEventListener("click",clearConsole);
$("console-history")?.addEventListener("click",()=>{
  const panel=$("console-history-panel");panel.hidden=!panel.hidden;
  if(!panel.hidden){panel.replaceChildren();const items=getExecutionHistory().slice().reverse();if(!items.length){panel.textContent="No executions yet.";return;}for(const item of items){const row=document.createElement("div");row.className="gx-history-item";row.tabIndex=0;row.setAttribute("role","button");const label=document.createElement("div");label.textContent="#"+item.id+" · "+item.time;row.append(label,renderValue(item.source,{label:"source"}));const restore=()=>{consoleInput.value=item.source;syncConsoleEditor();consoleInput.focus();};row.addEventListener("click",restore);row.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();restore();}});panel.append(row);}}
});
let savedConsoleView=null, activeConsoleTab="console";
function activateConsoleTab(tab){
  const button=document.querySelector('[data-console-tab="'+tab+'"]');
  if(!button)return;
  if(activeConsoleTab===tab&&tab==="console")return;
  if(activeConsoleTab==="console"&&tab!=="console"){
    savedConsoleView=document.createDocumentFragment();
    while($("console-output").firstChild)savedConsoleView.append($("console-output").firstChild);
  }
  document.querySelectorAll("[data-console-tab]").forEach(x=>x.classList.toggle("active",x.dataset.consoleTab===tab));
  clearConsole();
  activeConsoleTab=tab;
  if(tab==="console"){
    if(savedConsoleView){$("console-output").append(savedConsoleView);savedConsoleView=null;}
    else log("Console view selected. JavaScript context persists for this page session.","success");
  }else if(tab==="network"){
    const items=getNetworkHistory();renderArguments(items.length?items:[{message:"No fetch or XHR requests captured yet. Requests made after the console initializes appear here."}],"network");
  }else if(tab==="errors"){
    const items=getErrorHistory();renderArguments(items.length?items:[{message:"No runtime errors captured."}],"error");
  }else if(tab==="environment"){
    renderArguments([{userAgent:navigator.userAgent,platform:navigator.platform,language:navigator.language,languages:navigator.languages,online:navigator.onLine,secureContext:isSecureContext,cookieEnabled:navigator.cookieEnabled,storage:navigator.storage?{estimate:"navigator.storage.estimate() available",persist:"navigator.storage.persist() available"}:"unavailable",viewport:{width:innerWidth,height:innerHeight,devicePixelRatio},location:location.href,serviceWorker:"serviceWorker" in navigator,performance:{timeOrigin:performance.timeOrigin,now:performance.now()}}],"info");
  }
}
document.querySelectorAll("[data-console-tab]").forEach(button=>button.addEventListener("click",()=>activateConsoleTab(button.dataset.consoleTab)));
syncConsoleEditor();
initTerminal($("console-output"));
function downloadBlob(name,blob){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
function cleanRepoPath(p){p=String(p).split(String.fromCharCode(92)).join("/");while(p.startsWith("/"))p=p.slice(1);const parts=p.split("/");if(!p||parts.some(x=>!x||x==="."||x===".."))throw Error("Invalid repository path.");return parts.join("/");}
async function uploadBatch(files){if(!api||!selectedRepo)throw Error("Connect GitHub and select a repository first.");const rootInput=prompt("Destination folder in the repository (leave blank for root):","");if(rootInput===null)return;const root=rootInput.split("/").filter(Boolean).join("/");if(root)cleanRepoPath(root);let done=0;for(const file of files){const relative=file.relativePath||file.webkitRelativePath||file.name;const suggested=[root,relative].filter(Boolean).join("/");const target=prompt("Confirm or rename this file before upload:",suggested);if(target===null)continue;const path=cleanRepoPath(target);try{log("Uploading "+path+" ("+(file.size/1048576).toFixed(2)+" MiB)…","muted");await api.saveBinary(selectedRepo.owner.login,selectedRepo.name,path,file,"Upload "+path,selectedRepo.default_branch);done++;log("Uploaded "+path,"success");}catch(e){log("Upload failed for "+path+": "+e.message,"error");if(!confirm("Continue with the remaining files?"))break;}}log("Upload finished: "+done+" file(s) committed.","success");if(selectedRepo)browseRepo(selectedRepo);}
$("upload-files").onclick=()=>$("file-picker").click();$("upload-folder").onclick=()=>$("folder-picker").click();$("upload-zip").onclick=()=>$("zip-picker").click();
$("file-picker").onchange=e=>uploadBatch([...e.target.files]).catch(x=>log(x.message,"error")).finally(()=>e.target.value="");
$("folder-picker").onchange=e=>uploadBatch([...e.target.files]).catch(x=>log(x.message,"error")).finally(()=>e.target.value="");
$("zip-picker").onchange=async e=>{try{const file=e.target.files[0];if(!file)return;const entries=await unzip(file);const files=entries.map(x=>({name:x.name.split("/").pop(),relativePath:x.name,size:x.blob.size,arrayBuffer:()=>x.blob.arrayBuffer()}));await uploadBatch(files);}catch(x){log("ZIP import: "+x.message,"error");}finally{e.target.value="";}};
$("download-file").onclick=async()=>{try{if(!api||!selectedRepo||!currentFile)throw Error("Open a repository file first.");const blob=await api.rawBlob(selectedRepo.owner.login,selectedRepo.name,currentFile,selectedRepo.default_branch);downloadBlob(currentFile.split("/").pop(),blob);log("Exported "+currentFile,"success");}catch(e){log(e.message,"error");}};
window.GXToolkit=Object.freeze({
 get connected(){return !!api;},
 get repository(){return selectedRepo?.full_name||null;},
 get currentFile(){return currentFile;},
 authCheck:async()=>{if(!api)throw new Error("GitHub is not connected.");const me=await api.me();return{ok:true,login:me.login,repositoryCount:repositories.length,selectedRepository:selectedRepo?.full_name||null,online:navigator.onLine};},
 rateLimit:async()=>{if(!api)throw new Error("GitHub is not connected.");const data=await api.request("/rate_limit");return{resources:data.resources,rate:data.rate};},
 refreshRepositories:()=>loadRepos(),
 refreshFiles:()=>selectedRepo?browseRepo(selectedRepo):Promise.reject(new Error("No repository selected.")),
 uploadFiles:files=>uploadBatch(Array.from(files||[])),
 exportFolder:(path="")=>selectedRepo?exportFolder(selectedRepo,path):Promise.reject(new Error("No repository selected."))
});
window.GX=Object.freeze({
 inspect:value=>{renderArguments([value],"inspect");},
 network:Object.freeze({history:()=>getNetworkHistory(),lastRequest:()=>getNetworkHistory().at(-1)||null}),
 errors:Object.freeze({history:()=>getErrorHistory()}),
 executions:()=>getExecutionHistory(),
 environment:()=>({userAgent:navigator.userAgent,language:navigator.language,online:navigator.onLine,location:location.href,viewport:{width:innerWidth,height:innerHeight}}),
 performance:Object.freeze({snapshot:()=>({timeOrigin:performance.timeOrigin,now:performance.now(),memory:performance.memory||null,resources:performance.getEntriesByType("resource").slice(-100)})})
});
async function exportFolder(repo,path){const all=[];let totalBytes=0;async function walk(folder){const items=await api.contents(repo.owner.login,repo.name,folder,repo.default_branch);for(const item of items){if(item.type==="dir")await walk(item.path);else if(item.type==="file"){const blob=await api.rawBlob(repo.owner.login,repo.name,item.path,repo.default_branch);totalBytes+=blob.size;if(totalBytes>500*1024*1024)throw Error("Folder ZIP export is limited to 500 MiB to protect browser memory.");all.push({name:item.path.slice(path?path.length+1:0),blob});log("Added to ZIP: "+item.path,"muted");}}}await walk(path);if(!all.length)throw Error("Folder is empty.");const archive=await zipFiles(all);downloadBlob((path.split("/").pop()||repo.name)+".zip",archive);log("Exported "+all.length+" files as ZIP.","success");}

function disconnectGitHub(){api=null;activeToken=null;user=null;repositories=[];selectedRepo=null;currentFile=null;currentSha=null;$("connect-open").textContent="Connect GitHub";$("overview-connection").textContent="Not connected";$("repo-list").textContent="Connect GitHub to load repositories.";$("save-file").disabled=true;}
async function renderVault(){const unlocked=isVaultUnlocked(),exists=await vaultExists();$("vault-state").textContent=unlocked?"Vault unlocked":"Vault locked";$("vault-create").hidden=exists;$("vault-unlock").hidden=!exists||unlocked;$("vault-lock").hidden=!unlocked;$("vault-save-current").disabled=!unlocked||!activeToken;$("vault-clear-all").disabled=!exists;const list=$("vault-list");list.replaceChildren();if(!unlocked){list.className="repo-list empty-state";list.textContent="Unlock the vault to view saved accounts.";return;}const records=await listVaultTokens();list.className=records.length?"repo-list":"repo-list empty-state";if(!records.length){list.textContent="No saved tokens yet.";return;}for(const item of records){const card=document.createElement("article");card.className="repo-card";const info=document.createElement("div"),name=document.createElement("b"),sub=document.createElement("p");name.textContent=item.label;sub.textContent="@"+item.login+" · "+new Date(item.created).toLocaleString();info.append(name,sub);const actions=document.createElement("div");actions.className="repo-actions";const use=document.createElement("button");use.className="button primary small";use.textContent="Connect";use.onclick=async()=>{try{const token=await readVaultToken(item.id),candidate=new GitHubAPI(token),me=await candidate.me();api=candidate;activeToken=token;user=me;$("connect-open").textContent=me.login;$("overview-connection").textContent=me.login;log("Connected from vault as @"+me.login,"success");await loadRepos();view("repositories");}catch(e){log(e.message,"error");alert(e.message);}};const del=document.createElement("button");del.className="button danger small";del.textContent="Delete";del.onclick=async()=>{if(confirm("Delete saved token "+item.label+"?")){await deleteVaultToken(item.id);await renderVault();}};actions.append(use,del);card.append(info,actions);list.append(card);}}
$("vault-create").onclick=async()=>{try{await createVault($("vault-password").value);$("vault-password").value="";$("vault-message").textContent="Vault created and unlocked.";await renderVault();}catch(e){$("vault-message").textContent=e.message;}};
$("vault-unlock").onclick=async()=>{try{await unlockVault($("vault-password").value);$("vault-password").value="";$("vault-message").textContent="Vault unlocked.";await renderVault();}catch(e){$("vault-message").textContent=e.message;}};
$("vault-lock").onclick=()=>{lockVault();disconnectGitHub();$("vault-message").textContent="Vault locked and the active GitHub session disconnected.";renderVault();};
$("vault-save-current").onclick=async()=>{try{if(!activeToken||!user)throw Error("Connect a GitHub account first.");await saveVaultToken(activeToken,user.login,$("vault-label").value.trim()||user.login);$("vault-label").value="";$("vault-message").textContent="Token encrypted and saved.";await renderVault();}catch(e){$("vault-message").textContent=e.message;}};
$("vault-export").onclick=async()=>{try{const backup=await exportVaultBackup(),url=URL.createObjectURL(backup),a=document.createElement("a");a.href=url;a.download="gx-xk-token-vault-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);$("vault-message").textContent="Encrypted backup exported. Keep the password safe."; }catch(e){$("vault-message").textContent=e.message;}};
$("vault-import").onclick=()=>$("vault-import-file").click();
$("vault-import-file").onchange=async e=>{try{const file=e.target.files[0];if(!file)return;const password=prompt("Enter the password used for this encrypted vault backup:");if(password===null)return;if(await vaultExists()&&!confirm("Replace the current token vault and all saved tokens with this backup?"))return;await importVaultBackup(file,password);$("vault-message").textContent="Encrypted backup imported and unlocked.";await renderVault();}catch(err){$("vault-message").textContent=err.message;}finally{e.target.value="";}};
$("vault-clear-all").onclick=async()=>{if(confirm("Permanently delete all saved tokens and vault metadata?")){await clearVault();disconnectGitHub();$("vault-message").textContent="All tokens cleared and the active GitHub session disconnected.";await renderVault();}};
renderVault().catch(e=>log("Vault: "+e.message,"error"));
async function setupServiceWorker(){
 if(!("serviceWorker" in navigator)){ $("editor-cache-state").textContent="Service worker unavailable";return; }
 try{const registration=await navigator.serviceWorker.register(new URL("../../sw.js",import.meta.url));await navigator.serviceWorker.ready;if(navigator.storage?.persist){const persisted=await navigator.storage.persist();log("Browser storage persistence: "+(persisted?"granted":"not granted; browser may evict cached files under storage pressure."),persisted?"success":"muted");}$("editor-cache-state").textContent="Offline cache enabled";log("Service worker active. Preparing Monaco and all bundled language assets for offline use.","success");if(navigator.onLine){const worker=registration.active||navigator.serviceWorker.controller;if(worker)worker.postMessage({type:"PRECACHE_MONACO",id:"auto-"+Date.now()});}}
 catch(e){$("editor-cache-state").textContent="Offline cache unavailable";log("Service worker: "+e.message,"error");}
}
$("cache-editor").addEventListener("click",async()=>{try{const reg=await navigator.serviceWorker.ready;const worker=reg.active;if(!worker)throw new Error("Service worker is not active yet.");worker.postMessage({type:"PRECACHE_MONACO"});$("editor-cache-state").textContent="Caching Monaco…";log("Requested full Monaco editor and language asset cache.","success");}catch(e){log(e.message,"error");}});
navigator.serviceWorker?.addEventListener("message",e=>{const d=e.data||{};if(d.type==="MONACO_CACHE_PROGRESS")$("editor-cache-state").textContent=`Caching editor ${d.done}/${d.total}`;if(d.type==="MONACO_CACHE_DONE"){$("editor-cache-state").textContent="Monaco cached offline";$("overview-editor").textContent="Offline ready";log(`Cached ${d.count} Monaco assets for offline use.`,"success");}if(d.type==="MONACO_CACHE_ERROR"){ $("editor-cache-state").textContent="Editor cache incomplete";log("Monaco cache: "+d.message,"error");}});
setTimeout(setupServiceWorker,0);
log("GX XK GitHub Toolkit initialized. Connect GitHub to begin.","success");

initLargeFileUploader({getContext:()=>({api,repo:selectedRepo}),log});
