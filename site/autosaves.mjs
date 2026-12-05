// Development-only working copies. These do not enter the build or trigger
// nodemon's draft/ watcher; the explicit Save button still writes draft/.
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const ID = /^[a-z0-9][a-z0-9-]{7,79}$/;

export function autosaveTitle(source) {
  const frontmatter = String(source).match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1] || "";
  const match = frontmatter.match(/^title:\s*(.*?)\s*$/m);
  return match?.[1]?.replace(/^["']|["']$/g, "").trim() || "제목 없음";
}

export function autosaveStore(directory) {
  const root = resolve(directory);
  function fileOf(id) {
    if (!ID.test(String(id ?? "")))
      throw Object.assign(new Error("임시저장 ID가 올바르지 않다"), { status: 400 });
    return join(root, id + ".json");
  }

  async function load(id) {
    let source;
    try { source = await readFile(fileOf(id), "utf8"); }
    catch (error) {
      if (error.code === "ENOENT")
        throw Object.assign(new Error("임시저장을 찾지 못했다"), { status: 404 });
      throw error;
    }
    return JSON.parse(source);
  }

  async function save({ id, slug = "", source }) {
    const file = fileOf(id);
    if (typeof source !== "string" || Buffer.byteLength(source, "utf8") > 1024 * 1024)
      throw Object.assign(new Error("원고는 1MB 이하의 글이어야 한다"), { status: 400 });
    if (typeof slug !== "string" || slug.length > 200)
      throw Object.assign(new Error("초안 이름이 올바르지 않다"), { status: 400 });
    const entry = { id, slug, source, updatedAt: new Date().toISOString() };
    await mkdir(root, { recursive: true });
    const temp = file + ".tmp-" + process.pid + "-" + Math.random().toString(36).slice(2);
    try {
      await writeFile(temp, JSON.stringify(entry), "utf8");
      await rename(temp, file);
    } catch (error) {
      await rm(temp, { force: true }).catch(() => {});
      throw error;
    }
    return { id, updatedAt: entry.updatedAt };
  }

  async function list() {
    let files;
    try { files = await readdir(root); }
    catch (error) { if (error.code === "ENOENT") return []; throw error; }
    const entries = await Promise.all(files.filter((name) => name.endsWith(".json"))
      .map(async (name) => {
        try {
          const entry = await load(name.slice(0, -5));
          return { id: entry.id, slug: entry.slug, title: autosaveTitle(entry.source),
            updatedAt: entry.updatedAt };
        } catch { return null; }
      }));
    return entries.filter(Boolean).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async function remove(id) {
    try { await rm(fileOf(id)); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }

  return { load, save, list, remove };
}

export async function listManuscripts(directory) {
  let names;
  try { names = await readdir(directory); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
  const entries = await Promise.all(names.filter((name) => name.endsWith(".md"))
    .map(async (name) => {
      const file = join(directory, name);
      try {
        const [source, info] = await Promise.all([readFile(file, "utf8"), stat(file)]);
        if (!info.isFile()) return null;
        return { slug: name.slice(0, -3), title: autosaveTitle(source),
          updatedAt: info.mtime.toISOString() };
      } catch { return null; }
    }));
  return entries.filter(Boolean).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
