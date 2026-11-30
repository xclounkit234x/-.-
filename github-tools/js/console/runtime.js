import {renderArguments as inspectArguments, renderValue} from "./inspect.js";

let output = null;
let sequence = 0;
const history = [];
const network = [];
const errors = [];
const groupStack = [];
const timers = new Map();
const counters = new Map();
const persistentScope = Object.create(null);
const scopeProxy = new Proxy(persistentScope,{has:(target,key)=>key!==Symbol.unscopables,get:(target,key)=>key===Symbol.unscopables?undefined:(key in target?target[key]:globalThis[key]),set:(target,key,value)=>(target[key]=value,true)});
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

function appendNode(node, kind = "log") {
  if (!node) return;
  const target = groupStack.length ? groupStack[groupStack.length - 1] : output;
  if (!target) return;
  if (node.classList && kind) node.dataset.outputKind = kind;
  target.append(node);
  if (target === output) output.scrollTop = output.scrollHeight;
}

function installErrorCapture() {
  if (window.__gxConsoleErrorsInstalled) return;
  window.__gxConsoleErrorsInstalled = true;
  window.addEventListener("error",event=>{
    const record = {message:event.message, file:event.filename, line:event.lineno, column:event.colno, error:event.error};
    errors.push(record);
    renderArguments([record],"error");
  });
  window.addEventListener("unhandledrejection",event=>{
    const record = {type:"unhandledrejection", reason:event.reason, time:new Date().toISOString()};
    errors.push(record);
    renderArguments([record],"error");
  });
}
function describeRequestBody(body){
  if(body==null)return null;
  if(typeof body==="string"){
    let parsed=null,kind="text";
    try{parsed=JSON.parse(body);kind="json";}catch{}
    return {kind,size:new Blob([body]).size,truncated:body.length>6000,preview:kind==="json"?parsed:body.slice(0,6000)};
  }
  if(typeof URLSearchParams!=="undefined"&&body instanceof URLSearchParams)return {kind:"url-search-params",entries:Object.fromEntries(body.entries())};
  if(typeof FormData!=="undefined"&&body instanceof FormData)return {kind:"form-data",entries:[...body.entries()].map(([key,value])=>[key,value instanceof File?{file:value.name,size:value.size,type:value.type}:value])};
  if(typeof Blob!=="undefined"&&body instanceof Blob)return {kind:"blob",size:body.size,type:body.type};
  if(body instanceof ArrayBuffer)return {kind:"array-buffer",size:body.byteLength};
  if(ArrayBuffer.isView(body))return {kind:body.constructor.name,size:body.byteLength};
  return {kind:body.constructor?.name||typeof body,size:body.size||body.byteLength||null};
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
    const requestBody = describeRequestBody(body);
    try {
      const response = await originalFetch(...args);
      const responseHeaders = Object.fromEntries(response.headers.entries());
      const record = {type:"fetch", method, url, requestHeaders, requestBody, status:response.status, statusText:response.statusText, ok:response.ok, durationMs:+(performance.now()-started).toFixed(2), responseType:response.type, redirected:response.redirected, finalUrl:response.url, responseHeaders, githubRequestId:response.headers.get("x-github-request-id"), rateLimit:{limit:response.headers.get("x-ratelimit-limit"),remaining:response.headers.get("x-ratelimit-remaining"),reset:response.headers.get("x-ratelimit-reset")}, time:new Date().toISOString()};
      network.push(record); renderArguments([record],response.ok?"network":"error");
      if(!response.ok){const size=Number(response.headers.get("content-length")||0);if(!size||size<=65536)response.clone().text().then(bodyText=>{record.responseBody=bodyText.slice(0,8000);record.responseBodyTruncated=bodyText.length>8000;renderArguments([{type:"HTTP error response body",url,status:response.status,body:record.responseBody,truncated:record.responseBodyTruncated}],"error");}).catch(error=>renderArguments([{type:"response body inspection failed",message:error.message}],"warning"));}
      return response;
    } catch(error) {
      const record = {type:"fetch",method,url,requestHeaders,requestBody,durationMs:+(performance.now()-started).toFixed(2),error,time:new Date().toISOString()};
      network.push(record); renderArguments([record],"error"); throw error;
    }
  };
  const NativeXHR = window.XMLHttpRequest;
  if (NativeXHR && !NativeXHR.prototype.__gxObserved) {
    const open = NativeXHR.prototype.open, send = NativeXHR.prototype.send, setHeader = NativeXHR.prototype.setRequestHeader;
    NativeXHR.prototype.open = function(method,url,...rest){this.__gxMeta={method,url:String(url),headers:{},started:0};return open.call(this,method,url,...rest);};
    NativeXHR.prototype.setRequestHeader = function(name,value){if(this.__gxMeta)this.__gxMeta.headers[name]=value;return setHeader.call(this,name,value);};
    NativeXHR.prototype.send = function(body){
      const meta=this.__gxMeta||(this.__gxMeta={method:"GET",url:"",headers:{}});meta.started=performance.now();
      meta.body=describeRequestBody(body);
      this.addEventListener("loadend",()=>{
        const record={type:"xhr",method:meta.method,url:meta.url,requestHeaders:meta.headers,requestBody:meta.body,status:this.status,statusText:this.statusText,ok:this.status>=200&&this.status<400,durationMs:+(performance.now()-meta.started).toFixed(2),responseType:this.responseType,responseURL:this.responseURL,responseBody:(()=>{try{return this.responseType===""||this.responseType==="text"?String(this.responseText||"").slice(0,8000):this.responseType==="json"?this.response:null;}catch{return "[Response body unavailable]";}})(),responseHeaders:(()=>{try{return this.getAllResponseHeaders().trim().split(/[\r\n]+/).filter(Boolean).map(x=>{const i=x.indexOf(":");return [x.slice(0,i).trim(),x.slice(i+1).trim()];});}catch{return [];}})(),time:new Date().toISOString()};
        network.push(record);renderArguments([record],record.ok?"network":"error");
      },{once:true});
      return send.call(this,body);
    };
    Object.defineProperty(NativeXHR.prototype,"__gxObserved",{value:true});
  }
}
export function getNetworkHistory(){return network.slice();}
export function getExecutionHistory(){return history.slice();}
export function getErrorHistory(){return errors.slice();}
export function clearConsole(){if(output)output.replaceChildren();groupStack.length=0;}
function openGroup(args,collapsed){
  const details=document.createElement("details");details.className="gx-console-group";details.open=!collapsed;
  const summary=document.createElement("summary");summary.textContent=args.map(value=>typeof value==="string"?value:String(value)).join(" ")||"Console group";
  const body=document.createElement("div");body.className="gx-console-group-body";
  details.append(summary,body);appendNode(details,"group");groupStack.push(body);
}
export async function runSnippet(source) {
  const input = String(source || "").trim();
  if (!input) return;
  const id = ++sequence, started = performance.now();
  history.push({id,source:input,time:new Date().toISOString()});
  const command = document.createElement("div");
  command.className = "gx-command";
  const commandLabel=document.createElement("span");commandLabel.textContent="▶  #"+id+"  ";
  command.append(commandLabel,renderValue(input));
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
    time:(label="default")=>{timers.set(label,performance.now());},
    timeEnd:(label="default")=>{const start=timers.get(label);if(start===undefined){renderArguments(["Timer not found: "+label],"warning");return;}timers.delete(label);renderArguments([label+": "+(performance.now()-start).toFixed(2)+" ms"],"info");},
    group:(...args)=>openGroup(args,false),
    groupCollapsed:(...args)=>openGroup(args,true),
    groupEnd:()=>{groupStack.pop();},
    trace:(...args)=>renderArguments([new Error(args.map(String).join(" ")||"Console trace")],"trace"),
    clear:clearConsole,
    assert:(condition,...args)=>{if(!condition)renderArguments(args.length?args:["Assertion failed"],"error");},
    count:(label="default")=>{const next=(counters.get(label)||0)+1;counters.set(label,next);renderArguments([label+": "+next],"info");},
    countReset:(label="default")=>{counters.delete(label);renderArguments(["Counter reset: "+label],"muted");}
  });
  try {
    const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
    persistentScope.console=consoleProxy;persistentScope.GXToolkit=window.GXToolkit;persistentScope.GX=window.GX;
    const persistentInput=input.replace(/^(\s*)(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm,"$1$3 =");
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
    const title = document.createElement("b"); title.textContent = (error.name || "Error") + ": "; title.append(renderValue(error.message));
    const meta = document.createElement("div"); meta.textContent = "Execution #" + id + " · " + elapsed + " ms";
    const stack = document.createElement("div"); stack.className="gx-error-stack"; stack.append(renderValue(error.stack || String(error)));
    const locationMatch=(error.stack||"").match(/<anonymous>:(\d+):(\d+)/);
    if(locationMatch){const lineNumber=Math.max(1,Number(locationMatch[1])-1),column=Number(locationMatch[2]);const lines=input.split("\n");const frame=document.createElement("div");frame.className="gx-error-frame";frame.append(renderValue(lines.map((line,index)=>(index+1===lineNumber?"❯ ":"  ")+(index+1)+ " │ "+line+(index+1===lineNumber?"\n    │ "+ " ".repeat(Math.max(0,column-1))+"^ error here":"")).join("\n")));panel.append(frame);}
    panel.append(title,meta,stack);
    appendNode(panel,"error");
    errors.push({type:"snippet",id,error,time:new Date().toISOString()});
  }
}
