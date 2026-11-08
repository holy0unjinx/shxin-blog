// Dev-only storage for declarative chart documents. A fixed directory and a
// slug-only name keep the browser from writing arbitrary project files.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { renderChartDocument } from "../render/chart/document.mjs";
import { createSources } from "./sources.mjs";

const nameOf = (value) => {
  const name = String(value ?? "");
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(name))
    throw Object.assign(new Error("그림 이름은 영문 소문자·숫자·하이픈만 쓴다"), { status: 400 });
  return name;
};
const hash = (source) => createHash("sha256").update(source).digest("hex");

export function chartDocuments(root) {
  const directory = resolve(root, "data/charts");
  const fileOf = (name) => join(directory, nameOf(name) + ".json");
  async function load(name) {
    let source;
    try { source = await readFile(fileOf(name), "utf8"); }
    catch (error) {
      if (error.code === "ENOENT")
        throw Object.assign(new Error("저장된 그림이 없다"), { status: 404 });
      throw error;
    }
    return { source, revision: hash(source) };
  }
  async function save({ name, source, revision }) {
    const file = fileOf(name);
    if (typeof source !== "string" || source.length > 1024 * 1024)
      throw Object.assign(new Error("그림 문서는 1MB 이하의 JSON이어야 한다"), { status: 400 });
    let parsed;
    try { parsed = JSON.parse(source); }
    catch { throw Object.assign(new Error("그림 문서 JSON을 읽지 못했다"), { status: 400 }); }
    if (parsed?.version !== 1 || !parsed.datasets || !parsed.panels || !parsed.layout)
      throw Object.assign(new Error("그림 문서에 version, datasets, panels, layout이 필요하다"), { status: 400 });
    try {
      renderChartDocument(parsed, String, 0,
        { resolve: createSources(resolve(root)).readText });
    }
    catch (error) {
      throw Object.assign(new Error("그림을 그릴 수 없다: " + error.message), { status: 400 });
    }
    let before = null;
    try { before = await readFile(file, "utf8"); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    if (before !== null && hash(before) !== revision)
      throw Object.assign(new Error("그림이 다른 곳에서 바뀌었다. 다시 불러와야 한다"), { status: 409 });
    if (before === null && revision)
      throw Object.assign(new Error("그림이 이동했거나 삭제됐다. 다시 불러와야 한다"), { status: 409 });
    await mkdir(directory, { recursive: true });
    const temp = file + ".tmp-" + process.pid + "-" + Math.random().toString(36).slice(2);
    try {
      await writeFile(temp, source);
      await rename(temp, file);
    } catch (error) {
      try { await rm(temp, { force: true }); } catch {}
      throw error;
    }
    return { source, revision: hash(source), path: "data/charts/" + nameOf(name) + ".json" };
  }
  return { load, save };
}
