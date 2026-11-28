const API_ROOT = "https://api.github.com";
export class GitHubAPI {
  constructor(token) { this.token = token; }
  async request(path, options = {}) {
    if (!navigator.onLine) throw new Error("You're offline. GitHub operations need an internet connection.");
    const url = path.startsWith("https://") ? path : API_ROOT + path;
    if (!url.startsWith(API_ROOT + "/") && url !== API_ROOT) throw new Error("Blocked request outside api.github.com");
    const response = await fetch(url, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + this.token,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(options.body ? {"Content-Type":"application/json"} : {}),
        ...options.headers
      }
    });
    const text = await response.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!response.ok) {
      const message = data && data.message ? data.message : response.statusText;
      throw new Error(`GitHub API ${response.status}: ${message}`);
    }
    return data;
  }
  async me() { return this.request("/user"); }
  async repos() {
    const all = []; let page = 1;
    while (page <= 5) {
      const batch = await this.request(`/user/repos?sort=updated&per_page=100&page=${page}`);
      all.push(...batch); if (batch.length < 100) break; page++;
    }
    return all;
  }
  async contents(owner, repo, path = "", ref = "") {
    const q = ref ? "?ref=" + encodeURIComponent(ref) : "";
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.split("/").map(encodeURIComponent).join("/")}${q}`);
  }
  async file(owner, repo, path, ref = "") {
    const item = await this.contents(owner, repo, path, ref);
    if (Array.isArray(item) || item.type !== "file") throw new Error("That path is not a file.");
    const decoded = atob(item.content.replace(/\s/g, ""));
    const bytes = Uint8Array.from(decoded, c => c.charCodeAt(0));
    return {...item, text: new TextDecoder("utf-8").decode(bytes)};
  }
  async branches(owner, repo) { return this.request(`/repos/${owner}/${repo}/branches?per_page=100`); }
  async saveFile(owner, repo, path, content, message, branch, sha) {
    return this.request(`/repos/${owner}/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method:"PUT",
      body:JSON.stringify({message,content:btoa(unescape(encodeURIComponent(content))),branch,...(sha?{sha}:{})})
    });
  }
}
