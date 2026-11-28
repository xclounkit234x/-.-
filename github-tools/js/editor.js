const MONACO_VERSION = "0.52.2";
const MONACO_BASE = `https://cdn.jsdelivr.net/npm/monaco-editor@${MONACO_VERSION}/min/vs`;
let editorInstance = null;
let monacoPromise = null;
export async function loadMonaco(container, onChange = () => {}) {
  if (editorInstance) return editorInstance;
  if (!monacoPromise) monacoPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-monaco-loader]');
    const start = () => {
      if (!window.require) return reject(new Error("Monaco loader did not initialize."));
      window.MonacoEnvironment = {
        getWorkerUrl: (_moduleId, label) => {
          const worker = label === "json" ? "language/json/jsonWorker.js" :
            label === "css" || label === "scss" || label === "less" ? "language/css/cssWorker.js" :
            label === "html" || label === "handlebars" || label === "razor" ? "language/html/htmlWorker.js" :
            label === "typescript" || label === "javascript" ? "language/typescript/tsWorker.js" :
            "editor/editor.worker.js";
          const code = `importScripts("${MONACO_BASE}/${worker}");`;
          return URL.createObjectURL(new Blob([code], {type:"text/javascript"}));
        }
      };
      window.require.config({paths:{vs:MONACO_BASE}});
      window.require(["vs/editor/editor.main"], () => resolve(window.monaco), reject);
    };
    if (window.require) return start();
    if (existing) { existing.addEventListener("load", start, {once:true}); existing.addEventListener("error",()=>reject(new Error("Could not load Monaco loader.")),{once:true}); return; }
    const script = document.createElement("script");
    script.dataset.monacoLoader = "true";
    script.src = MONACO_BASE + "/loader.js";
    script.onload = start; script.onerror = () => reject(new Error("Could not download Monaco. Connect once to cache the editor for offline use."));
    document.head.appendChild(script);
  });
  const monaco = await monacoPromise;
  const placeholder = container.querySelector(".editor-placeholder"); if (placeholder) placeholder.remove();
  editorInstance = monaco.editor.create(container, {
    value:"// Welcome to GX XK GitHub Toolkit\n// Select a repository and open a file to start editing.\n",
    language:"javascript", theme:"vs-dark", automaticLayout:true, minimap:{enabled:true},
    fontSize:13, fontFamily:"'Cascadia Code', 'Fira Code', Consolas, monospace",
    scrollBeyondLastLine:false, roundedSelection:false, padding:{top:14,bottom:14}
  });
  editorInstance.onDidChangeModelContent(onChange);
  return editorInstance;
}
export function getEditor() { return editorInstance; }
export function setEditorFile(text, language, uri) {
  if (!editorInstance) return;
  const monaco = window.monaco;
  const model = monaco.editor.createModel(text, language || "plaintext", uri ? monaco.Uri.parse(uri) : undefined);
  const old = editorInstance.getModel(); editorInstance.setModel(model); if (old) old.dispose();
}
export function inferLanguage(path) {
  const ext = (path.split(".").pop() || "").toLowerCase();
  return ({js:"javascript",mjs:"javascript",cjs:"javascript",ts:"typescript",tsx:"typescript",jsx:"javascript",html:"html",htm:"html",css:"css",scss:"scss",json:"json",md:"markdown",py:"python",java:"java",c:"c",h:"cpp",cpp:"cpp",cs:"csharp",xml:"xml",yaml:"yaml",yml:"yaml",sh:"shell",bash:"shell",sql:"sql",php:"php",go:"go",rs:"rust",rb:"ruby",swift:"swift",kt:"kotlin",toml:"ini",txt:"plaintext"}[ext] || "plaintext");
}
