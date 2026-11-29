const MAX_DEPTH = 5;
const MAX_ITEMS = 80;
let seen = new WeakMap();
let nextRef = 1;

export function formatPrimitive(value) {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "bigint") return value + "n";
  if (typeof value === "symbol") return value.toString();
  if (typeof value === "function") return "[Function " + (value.name || "anonymous") + "]";
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  return String(value);
}

function describe(value) {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (typeof value !== "object" && typeof value !== "function") return typeof value;
  try {
    if (value instanceof Window) return "Window";
    if (value instanceof Document) return "Document";
    if (value instanceof Element) return value.tagName.toLowerCase() + (value.id ? "#" + value.id : "");
    if (value instanceof Error) return value.name;
    if (value instanceof Promise) return "Promise";
    if (value instanceof Map) return "Map(" + value.size + ")";
    if (value instanceof Set) return "Set(" + value.size + ")";
    if (Array.isArray(value)) return "Array(" + value.length + ")";
    if (value instanceof Date) return "Date";
    if (value instanceof RegExp) return "RegExp";
    return value.constructor?.name || "Object";
  } catch { return "Object (restricted)"; }
}

export function renderValue(value, options = {}) {
  const depth = options.depth || 0;
  const label = options.label || "";
  const row = document.createElement("div");
  row.className = "gx-inspect-row";
  const type = describe(value);
  const head = document.createElement("div");
  head.className = "gx-inspect-head";
  const name = document.createElement("span");
  name.className = "gx-inspect-name";
  name.textContent = label;
  const kind = document.createElement("span");
  kind.className = "gx-inspect-type";
  kind.textContent = type;
  const preview = document.createElement("span");
  preview.className = "gx-inspect-preview";
  preview.textContent = previewValue(value, type);
  if (typeof value === "string") appendSensitivePreview(preview, value, label);
  head.append(name, kind, preview);
  row.append(head);

  if ((typeof value === "object" && value !== null) || typeof value === "function") {
    if (seen.has(value)) {
      preview.textContent += " ↩ #" + seen.get(value);
      return row;
    }
    seen.set(value, nextRef++);
    if (depth >= MAX_DEPTH) return row;
    const details = document.createElement("details");
    details.className = "gx-inspect-details";
    const summary = document.createElement("summary");
    summary.textContent = "Inspect " + type;
    details.append(summary);
    const body = document.createElement("div");
    body.className = "gx-inspect-children";
    const entries = getEntries(value);
    if (value instanceof Promise) {
      summary.textContent = "Promise · pending";
      const pending = document.createElement("div"); pending.className="gx-inspect-empty"; pending.textContent="Waiting for promise settlement…"; body.append(pending);
      value.then(result=>{summary.textContent="Promise · fulfilled";pending.replaceWith(renderValue(result,{label:"fulfilled value",depth:depth+1}));},error=>{summary.textContent="Promise · rejected";pending.replaceWith(renderValue(error,{label:"rejection reason",depth:depth+1}));});
    }
    if (!entries.length) {
      const empty = document.createElement("div");
      empty.className = "gx-inspect-empty";
      empty.textContent = "No enumerable properties";
      body.append(empty);
    }
    for (const [key, child] of entries.slice(0, MAX_ITEMS)) body.append(renderValue(child, {label:key, depth:depth+1}));
    if (entries.length > MAX_ITEMS) {
      const more = document.createElement("div");
      more.className = "gx-inspect-empty";
      more.textContent = (entries.length - MAX_ITEMS) + " more properties omitted";
      body.append(more);
    }
    details.append(body);
    row.append(details);
  }
  return row;
}

function previewValue(value, type) {
  if (value === null || value === undefined || typeof value !== "object" && typeof value !== "function") return formatPrimitive(value);
  try {
    if (value instanceof Error) return value.message;
    if (value instanceof Element) return "<" + value.tagName.toLowerCase() + (value.id ? " id=\"" + value.id + "\"" : "") + ">";
    if (value instanceof Window) return "WindowProxy · " + value.location.href;
    if (value instanceof Document) return value.URL;
    if (value instanceof Date) return value.toISOString();
    if (value instanceof RegExp) return value.toString();
    if (value instanceof Map || value instanceof Set) return type;
    if (Array.isArray(value)) return "[" + value.slice(0,4).map(formatPrimitive).join(", ") + (value.length > 4 ? ", …" : "") + "]";
    return Object.prototype.toString.call(value);
  } catch { return type + " · access restricted"; }
}

function withPrototype(entries,value) { try { const prototype=Object.getPrototypeOf(value); if(prototype) entries.push(["[[Prototype]]",prototype]); } catch(error) { entries.push(["[[Prototype]]","[Unavailable: "+error.message+"]"]); } return entries; }
function getEntries(value) {
  try {
    if (typeof value === "function") return withPrototype([["name",value.name],["length",value.length],["source",Function.prototype.toString.call(value)],["prototype",value.prototype]],value);
    if (typeof Window !== "undefined" && value instanceof Window) {
      const safe = fn=>{try{return fn();}catch(error){return "[Blocked by browser security: "+error.message+"]";}};
      return withPrototype([["closed",safe(()=>value.closed)],["name",safe(()=>value.name)],["window length",safe(()=>value.length)],["location",safe(()=>value.location.href)],["document",safe(()=>value.document)],["opener",safe(()=>value.opener)],["cross-origin note","Some properties are intentionally inaccessible across origins."]],value);
    }
    if (typeof Element !== "undefined" && value instanceof Element) return withPrototype([["tagName",value.tagName],["id",value.id],["className",value.className],["textContent",value.textContent?.slice(0,2000)],["outerHTML",value.outerHTML?.slice(0,5000)],["attributes",Array.from(value.attributes||[]).map(a=>({name:a.name,value:a.value}))],["children",Array.from(value.children||[])]],value);
    if (value instanceof Map) return withPrototype([...value.entries()].map(([k,v])=>[String(k),v]),value);
    if (value instanceof Set) return withPrototype([...value].map((v,i)=>[String(i),v]),value);
    if (value instanceof Error) return withPrototype([["message",value.message],["stack",value.stack],...Object.entries(value)],value);
    const keys = Reflect.ownKeys(value);
    const entries=keys.map(key => {
      let result;
      try {
        const descriptor = Object.getOwnPropertyDescriptor(value,key);
        if (descriptor && (descriptor.get || descriptor.set)) result = "[Getter" + (descriptor.set ? "/Setter" : "") + " — not invoked]";
        else result = descriptor ? descriptor.value : value[key];
      } catch (error) { result = "[Property unavailable: " + error.message + "]"; }
      return [typeof key === "symbol" ? key.toString() : key, result];
    });
    return withPrototype(entries,value);
  } catch (error) { return [["[inspection error]", error.message]]; }
}

export function renderArguments(args, kind = "log") {
  const wrap = document.createElement("div");
  wrap.className = "gx-output-values " + kind;
  for (const value of args) wrap.append(renderValue(value));
  return wrap;
}function appendSensitivePreview(host, value, label = "") {
  const pattern = /gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|Bearer\\s+[A-Za-z0-9._~+\\/-]{12,}|(?:token|access_token|refresh_token|client_secret|api[_-]?key)\\s*[:=]\\s*["']?[A-Za-z0-9._~+\\/-]{16,}/gi;
  const keyLooksSensitive = /(?:^|[_-])(token|secret|api[_-]?key|authorization|cookie|password|credential|private[_-]?key)(?:$|[_-])/i.test(label);
  const matches = keyLooksSensitive ? [{index:0,0:value}] : [...value.matchAll(pattern)];
  if (!matches.length || value.length < 7) return;
  host.textContent = "";
  let cursor = 0;
  for (const match of matches) {
    if (match.index < cursor) continue;
    host.append(document.createTextNode(value.slice(cursor,match.index)));
    const secret = match[0];
    const masked = document.createElement("span");
    const short = secret.slice(0,5) + "••••••••" + secret.slice(-4);
    masked.textContent = short;
    const button = document.createElement("button");
    button.type = "button"; button.className = "gx-secret-reveal"; button.textContent = "Reveal";
    let shown = false;
    button.addEventListener("click",(event)=>{event.stopPropagation();shown=!shown;masked.textContent=shown?secret:short;button.textContent=shown?"Hide":"Reveal";});
    const wrap = document.createElement("span");
    wrap.className = "gx-secret";
    wrap.title = "Sensitive value detected";
    const warning = document.createElement("span"); warning.className="gx-secret-warning"; warning.textContent="sensitive";
    wrap.append(warning,masked,button);
    host.append(wrap);
    cursor = match.index + secret.length;
  }
  host.append(document.createTextNode(value.slice(cursor)));
}

export function renderArguments(args, kind = "log") {
  const wrap = document.createElement("div");
  wrap.className = "gx-output-values " + kind;
  for (const value of args) wrap.append(renderValue(value));
  return wrap;
}
