import {renderArguments as inspectArguments} from "./inspect.js";

let output = null;
let sequence = 0;
const history = [];
const network = [];
const errors = [];
const persistentScope = Object.create(null);
const scopeProxy = new Proxy(persistentScope,{has:(target,key)=>key!==Symbol.unscopables,get:(target,key)=>key===Symbol.unscopables?undefined:(key in target?target[key]:globalThis[key]),set:(target,key,value)=>(target[key]=value,true)});
const secretPatterns = [
  /\b(gh[pousr]_[A-Za-z0-9_]{20,})\b/g,
  /\b(github_pat_[A-Za-z0-9_]{20,})\b/g,
  /\b(Bearer\s+)[A-Za-z0-9._~+\/-]{12,}/gi,
  /\b(token|access_token|refresh_token|client_secret|api[_-]?key)\s*[:=]\s*["']?([A-Za-z0-9._~+\/-]{16,})/gi
];

function appendNode(node, kind = "log") {
  if (!output) return;
  const line = document.createElement("article");
  line.className = "gx-console-entry " + kind;
  line.append(node);
  output.append(line);
  output.scrollTop = output.scrollHeight;
}
function textNode(text, kind) {
  const node = document.createElement("div");
  node.className = "log-line " + (kind || "muted");
  node.textContent = String(text);
  appendNode(node, kind);
}
function safeText(value) {
  try { return typeof value === "string" ? value : String(value); } catch { return "[unprintable]"; }
}
function appendTextWithSecrets(text, kind = "warning") {
  const host = document.createElement("div");
  host.className = "gx-secret-line";
  let remaining = String(text), found = false;
  const matches = [];
  for (const regex of secretPatterns) {
    regex.lastIndex = 0;
    let m;
    while ((m = regex.exec(remaining))) {
      const value = m[2] || m[1];
      if (value && value.length > 12) matches.push({start:m.index + (m[1] && m[2] ? m[1].length - value.length : 0), value});
      if (!regex.global) break;
    }
  }
  matches.sort((a,b)=>a.start-b.start);
  let cursor = 0;
  for (const item of matches) {
    if (item.start < cursor) continue;
    host.append(document.createTextNode(remaining.slice(cursor,item.start)));
    const wrap = document.createElement("span");
    wrap.className = "gx-secret";
    const masked = document.createElement("span");
    masked.textContent = item.value.slice(0,5) + "••••••••" + item.value.slice(-4);
    const reveal = document.createElement("button");
    reveal.type = "button"; reveal.className = "gx-secret-reveal"; reveal.textContent = "Reveal";
    let visible = false;
    reveal.addEventListener("click",()=>{
      visible = !visible;
      masked.textContent = visible ? item.value : item.value.slice(0,5) + "••••••••" + item.value.slice(-4);
      reveal.textContent = visible ? "Hide" : "Reveal";
      wrap.classList.toggle("revealed", visible);
    });
    wrap.append(masked,reveal);
    host.append(wrap);
    cursor = item.start + item.value.length;
    found = true;
  }
  host.append(document.createTextNode(remaining.slice(cursor)));
  if (found) {
    const flag = document.createElement("span");
    flag.className = "gx-sensitive-flag";
    flag.textContent = "Sensitive value detected · reveal only if needed";
    host.prepend(flag);
  }
  appendNode(host, kind);
}

export function initTerminal(element) {
  output = element;
  installNetworkCapture();
  installErrorCapture();
}
export function log(message, kind = "muted") {
  renderArguments([message],kind);
}
export function renderArguments(args, kind = "log") {
  if (!output) return;
  appendNode(inspectArguments(args,kind),kind);
}

function installErrorCapture() {
  if (window.__gxConsoleErrorsInstalled) return;
  window.__gxConsoleErrorsInstalled = true;
  window.addEventListener("error",event=>{
    const record = {message:event.message, file:event.filename, line:event.lineno, column:event.colno, error:event.error};
    errors.push(record);
    appendNode(renderArguments([record],"error"),"error");
  });
  window.addEventListener("unhandledrejection",event=>{
    const record = {type:"unhandledrejection", reason:event.reason, time:new Date().toISOString()};
    errors.push(record);
    appendNode(renderArguments([record],"error"),"error");
  });
}
function installNetworkCapture() {
  if (window.__gxConsoleNetworkInstalled) return;
  window.__gxConsoleNetworkInstalled = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const started = performance.now(), request = args[0], init = args[1] || {};
    const url = typeof request === "string" ? request : request?.url || String(request);
    const method = init.method || request?.method || "GET";
    const requestHeaders = Object.fromEntries(new Headers(init.headers || request?.headers || {}).entries());
    const body = init.body;
    const requestBody = body == null ? null : {type:typeof body,constructor:body?.constructor?.name||typeof body,size:typeof body==="string"?new Blob([body]).size:body?.size||body?.byteLength||null};
    try {
      const response = await originalFetch(...args);
      const responseHeaders = Object.fromEntries(response.headers.entries());
      const record = {type:"fetch", method, url, requestHeaders, requestBody, status:response.status, statusText:response.statusText, ok:response.ok, durationMs:+(performance.now()-started).toFixed(2), responseType:response.type, redirected:response.redirected, finalUrl:response.url, responseHeaders, githubRequestId:response.headers.get("x-github-request-id"), rateLimit:{limit:response.headers.get("x-ratelimit-limit"),remaining:response.headers.get("x-ratelimit-remaining"),reset:response.headers.get("x-ratelimit-reset")}, time:new Date().toISOString()};
      network.push(record); appendNode(renderArguments([record],response.ok?"network":"error"),response.ok?"network":"error");
      return response;
    } catch(error) {
      const record = {type:"fetch",method,url,requestHeaders,requestBody,durationMs:+(performance.now()-started).toFixed(2),error,time:new Date().toISOString()};
      network.push(record); appendNode(renderArguments([record],"error"),"error"); throw error;
    }
  };
}
  const NativeXHR = window.XMLHttpRequest;
  if (NativeXHR && !NativeXHR.prototype.__gxObserved) {
    const open = NativeXHR.prototype.open, send = NativeXHR.prototype.send, setHeader = NativeXHR.prototype.setRequestHeader;
    NativeXHR.prototype.open = function(method,url,...rest){this.__gxMeta={method,url:String(url),headers:{},started:0};return open.call(this,method,url,...rest);};
    NativeXHR.prototype.setRequestHeader = function(name,value){if(this.__gxMeta)this.__gxMeta.headers[name]=value;return setHeader.call(this,name,value);};
    NativeXHR.prototype.send = function(body){
      const meta=this.__gxMeta||(this.__gxMeta={method:"GET",url:"",headers:{}});meta.started=performance.now();
      meta.body=body==null?null:{type:typeof body,constructor:body?.constructor?.name||typeof body,size:typeof body==="string"?new Blob([body]).size:body?.size||body?.byteLength||null};
      this.addEventListener("loadend",()=>{
        const record={type:"xhr",method:meta.method,url:meta.url,requestHeaders:meta.headers,requestBody:meta.body,status:this.status,statusText:this.statusText,ok:this.status>=200&&this.status<400,durationMs:+(performance.now()-meta.started).toFixed(2),responseType:this.responseType,responseURL:this.responseURL,responseHeaders:(()=>{try{return this.getAllResponseHeaders().trim().split(/[\\r\\n]+/).filter(Boolean).map(x=>{const i=x.indexOf(":");return [x.slice(0,i).trim(),x.slice(i+1).trim()];});}catch{return [];}})(),time:new Date().toISOString()};
        network.push(record);appendNode(renderArguments([record],record.ok?"network":"error"),record.ok?"network":"error");
      },{once:true});
      return send.call(this,body);
    };
    Object.defineProperty(NativeXHR.prototype,"__gxObserved",{value:true});
  }
export function getNetworkHistory(){return network.slice();}
export function getExecutionHistory(){return history.slice();}
export function getErrorHistory(){return errors.slice();}
export function clearConsole(){if(output)output.replaceChildren();}
export async function runSnippet(source) {
  const input = String(source || "").trim();
  if (!input) return;
  const id = ++sequence, started = performance.now();
  history.push({id,source:input,time:new Date().toISOString()});
  const command = document.createElement("pre");
  command.className = "gx-command";
  command.textContent = "▶  #" + id + "  " + input;
  appendNode(command,"command");
  const consoleProxy = Object.freeze({
    log:(...args)=>renderArguments(args,"log"),
    info:(...args)=>renderArguments(args,"info"),
    debug:(...args)=>renderArguments(args,"debug"),
    warn:(...args)=>renderArguments(args,"warning"),
    error:(...args)=>renderArguments(args,"error"),
    table:value=>renderArguments([value],"table"),
    dir:value=>renderArguments([value],"dir"),
    dirxml:value=>renderArguments([value],"dir"),
    time:(label="default")=>console.time(label),
    timeEnd:(label="default")=>console.timeEnd(label),
    clear:clearConsole,
    assert:(condition,...args)=>{if(!condition)renderArguments(args.length?args:["Assertion failed"],"error");},
    count:(label="default")=>console.count(label)
  });
  try {
    const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
    persistentScope.console=consoleProxy;persistentScope.GXToolkit=window.GXToolkit;persistentScope.GX=window.GX;
    const persistentInput=input.replace(/^(\\s*)(const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=/gm,"$1$3 =");
    const execute = new AsyncFunction("scope", "with(scope){ return await (async()=>{\n"+persistentInput+"\n})() }");
    const result = await execute(scopeProxy);
    const elapsed = +(performance.now()-started).toFixed(2);
    if (result !== undefined) renderArguments([result],"result");
    const meta = document.createElement("div");
    meta.className = "gx-execution-meta success";
    meta.textContent = "✓ Completed · " + elapsed + " ms · execution #" + id + (result === undefined ? " · no return value" : " · returned " + (result?.constructor?.name || typeof result));
    appendNode(meta,"success");
  } catch(error) {
    const elapsed = +(performance.now()-started).toFixed(2);
    const panel = document.createElement("div");
    panel.className = "gx-error-panel";
    const title = document.createElement("b"); title.textContent = (error.name || "Error") + ": " + error.message;
    const meta = document.createElement("div"); meta.textContent = "Execution #" + id + " · " + elapsed + " ms";
    const stack = document.createElement("pre"); stack.textContent = error.stack || String(error);
    const locationMatch=(error.stack||"").match(/<anonymous>:(\d+):(\d+)/);
    if(locationMatch){const lineNumber=Math.max(1,Number(locationMatch[1])-2),column=Number(locationMatch[2]);const lines=input.split("\n");const frame=document.createElement("pre");frame.className="gx-error-frame";frame.textContent=lines.map((line,index)=>(index+1===lineNumber?"❯ ":"  ")+(index+1)+ " │ "+line+(index+1===lineNumber?"\n    │ "+ " ".repeat(Math.max(0,column-1))+"^ error here":"")).join("\n");panel.append(frame);}
    panel.append(title,meta,stack);
    appendNode(panel,"error");
    errors.push({type:"snippet",id,error,time:new Date().toISOString()});
  }
}
