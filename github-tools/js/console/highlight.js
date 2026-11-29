const KEYWORDS = new Set(("await async break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static super switch this throw try typeof var void while with yield true false null undefined").split(" "));
export function highlightJavaScript(source) {
  const fragment = document.createDocumentFragment();
  const text = String(source || "");
  const pattern = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:0x[\da-f]+|\d+(?:\.\d+)?)\b|\b[A-Za-z_$][\w$]*\b)/gi;
  let last = 0, match;
  while ((match = pattern.exec(text))) {
    if (match.index > last) fragment.append(document.createTextNode(text.slice(last, match.index)));
    const token = match[0], span = document.createElement("span");
    let cls = "gx-token";
    if (/^(\/\/|\/\*)/.test(token)) cls += " comment";
    else if (/^["'`]/.test(token)) cls += " string";
    else if (/^\d/.test(token)) cls += " number";
    else if (KEYWORDS.has(token)) cls += " keyword";
    else if (/^[A-Za-z_$]/.test(token) && /\s*\(/.test(text.slice(match.index + token.length))) cls += " function";
    span.className = cls; span.textContent = token; fragment.append(span);
    last = pattern.lastIndex;
  }
  if (last < text.length) fragment.append(document.createTextNode(text.slice(last)));
  return fragment;
}
