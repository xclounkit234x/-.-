let output;
export function initTerminal(element) { output = element; }
export function log(message, kind = "muted") {
  if (!output) return;
  const line = document.createElement("div"); line.className = "log-line " + kind;
  line.textContent = typeof message === "string" ? message : safeString(message);
  output.appendChild(line); output.scrollTop = output.scrollHeight;
}
function safeString(value) {
  try { return typeof value === "string" ? value : JSON.stringify(value, null, 2); }
  catch { return String(value); }
}
export async function runSnippet(source) {
  const input = String(source || "").trim();
  if (!input) return;
  log("› " + input, "muted");
  const consoleProxy = Object.freeze({
    log: (...args) => log(args.map(safeString).join(" "), "success"),
    info: (...args) => log(args.map(safeString).join(" "), "success"),
    debug: (...args) => log(args.map(safeString).join(" "), "muted"),
    warn: (...args) => log(args.map(safeString).join(" "), "warning"),
    error: (...args) => log(args.map(safeString).join(" "), "error"),
    table: value => log(value, "success"),
    clear: () => { if (output) output.replaceChildren(); },
    dir: value => log(value, "success")
  });
  try {
    // Direct eval inside this function can see the console proxy, so console.log()
    // is routed into the toolkit console instead of the browser developer console.
    const execute = new Function("console", "source", "return (async function(){ return eval(source); }).call(undefined);");
    const result = await execute(consoleProxy, input);
    if (result !== undefined) log(result, "success");
  } catch (error) {
    log(error && error.stack ? error.stack : String(error), "error");
  }
}
