import {renderArguments} from "./inspect.js";

let output = null;
let sequence = 0;
const history = [];
const network = [];
const errors = [];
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
  if (message instanceof Error) { renderArguments([message],kind); return; }
  if (message && typeof message === "object") { renderArguments([message],kind); return; }
  appendTextWithSecrets(safeText(message),kind);
}
export function renderArguments(args, kind = "log") {
  if (!output) return;
  const node = document.createElement("div");
  node.className = "gx-output-values";
  for (const value of args) {
    if (typeof value === "string") {
      const line = document.createElement("div");
      line.className = "log-line";
      line.textContent = value;
      node.append(line);
    } else {
      // Inspector is DOM-only and never evaluates getters in the page UI.
      node.append(import("./inspect.js").then);
    }
  }
  import("./inspect.js").then(({renderArguments:render})=>{
    node.replaceChildren(render(args,kind));
  });
  appendNode(node,kind);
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
    try {
      const response = await originalFetch(...args);
      const record = {type:"fetch", method, url, status:response.status, statusText:response.statusText, ok:response.ok, durationMs:+(performance.now()-started).toFixed(2), responseType:response.type, redirected:response.redirected, finalUrl:response.url, headers:Object.fromEntries(response.headers.entries()), time:new Date().toISOString()};
      network.push(record); appendNode(renderArguments([record],response.ok?"network":"error"),response.ok?"network":"error");
      return response;
    } catch(error) {
      const record = {type:"fetch",method,url,durationMs:+(performance.now()-started).toFixed(2),error,time:new Date().toISOString()};
      network.push(record); appendNode(renderArguments([record],"error"),"error"); throw error;
    }
  };
}
export function getNetworkHistory(){return network.slice();}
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
    const execute = new AsyncFunction("console","GXToolkit","GX", "return await (async()=>{\n"+input+"\n})()");
    const result = await execute(consoleProxy,window.GXToolkit,window.GX);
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
    panel.append(title,meta,stack);
    appendNode(panel,"error");
    errors.push({type:"snippet",id,error,time:new Date().toISOString()});
  }
}
