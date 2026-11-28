let output;
export function initTerminal(element) { output = element; }
export function log(message, kind = "muted") {
  if (!output) return;
  const line = document.createElement("div"); line.className = "log-line " + kind;
  line.textContent = typeof message === "string" ? message : safeString(message);
  output.appendChild(line); output.scrollTop = output.scrollHeight;
}
function safeString(value) { try { return typeof value === "string" ? value : JSON.stringify(value, null, 2); } catch { return String(value); } }
export async function runSnippet(source) {
  log("› " + source, "muted");
  try {
    // Intentionally a page-context scratchpad; UI warns that snippets run with page privileges.
    const result = (0, eval)(source);
    if (result && typeof result.then === "function") log(await result, "success");
    else if (result !== undefined) log(result, "success");
  } catch (error) { log(error && error.stack ? error.stack : String(error), "error"); }
}
