const MONACO_VERSION = "0.52.2";
const MONACO_ROOT = new URL("../vendor/monaco/min/", import.meta.url).href;
const MONACO_BASE = MONACO_ROOT + "vs";
let editorInstance = null;
let monacoPromise = null;
export async function loadMonaco(container, onChange = () => {}) {
  if (editorInstance) return editorInstance;
  if (!monacoPromise) monacoPromise = new Promise((resolve, reject) => {
    const start = () => {
      if (!window.require) return reject(new Error("Monaco loader did not initialize."));
      window.MonacoEnvironment = {
        getWorkerUrl: () => {
          const workerMain = MONACO_BASE + "/base/worker/workerMain.js";
          const code = "self.MonacoEnvironment = { baseUrl: " + JSON.stringify(MONACO_ROOT) + " }; importScripts(" + JSON.stringify(workerMain) + ");";
          return URL.createObjectURL(new Blob([code], {type:"text/javascript"}));
        }
      };
      window.require.config({paths:{vs:MONACO_BASE}});
      window.require(["vs/editor/editor.main"], () => resolve(window.monaco), reject);
    };
    if (window.require) return start();
    const script = document.createElement("script");
    script.dataset.monacoLoader = "true";
    script.src = MONACO_BASE + "/loader.js";
    script.onload = start; script.onerror = () => reject(new Error("Could not load Monaco. Connect once and choose Cache editor now."));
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
