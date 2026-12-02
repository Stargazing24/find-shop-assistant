// server.mjs — 本地演示服务（零依赖）
//
// 浏览器 → 本服务 → OpenRouter。
//   - 静态文件：public/ 目录（学生、商家、管理员页面）
//   - POST /api/llm：替浏览器调用 OpenRouter。OPENROUTER_API_KEY 只在这里读取，
//     不会发给浏览器，也不会写进日志。
//
// 启动：npm start   （key 放在项目根目录的 .env 里，见 README「本地运行」）

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, "public");
const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "llm.json"), "utf8"));
const PORT = Number(process.env.PORT) || 8765;
const HOST = "127.0.0.1"; // 只监听本机
const MAX_BODY = 12 * 1024 * 1024; // 最多 3 张压缩后的菜单照片
const TIMEOUT_MS = 90_000;

// ---- 读取 .env（不打印内容）----
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch { /* 没有 .env 时用系统环境变量 */ }
const KEY = (process.env.OPENROUTER_API_KEY || "").trim();

// ---- 调用 OpenRouter ----
// purpose 决定模型和 max_tokens，浏览器不能自己指定
const PURPOSES = {
  parse:   { model: () => CONFIG.text_model,   maxTokens: CONFIG.max_tokens.parse },
  answer:  { model: () => CONFIG.text_model,   maxTokens: CONFIG.max_tokens.answer },
  extract: { model: () => CONFIG.vision_model, maxTokens: CONFIG.max_tokens.extract },
};

async function callOpenRouter({ purpose, system, user, images }) {
  const p = PURPOSES[purpose];
  const content = images && images.length
    ? [{ type: "text", text: user }, ...images.map((url) => ({ type: "image_url", image_url: { url } }))]
    : user;
  const body = {
    model: p.model(),
    messages: [{ role: "system", content: system }, { role: "user", content }],
    temperature: CONFIG.temperature,
    max_tokens: p.maxTokens,
    stream: false,
  };
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      "X-Title": "MIS3011 find-shop-assistant (local demo)",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.error) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(`OpenRouter ${res.status}: ${String(msg).slice(0, 200)}`);
  }
  // 只返回正文，丢弃 reasoning 等字段
  const text = data.choices?.[0]?.message?.content;
  return { text: typeof text === "string" ? text : "", model: data.model || body.model, usage: data.usage || null };
}

// ---- HTTP ----
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webp": "image/webp",
};

function sendJSON(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error("请求太大"), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function handleLLM(req, res) {
  if (!KEY) return sendJSON(res, 503, { error: "服务端没有配置 OPENROUTER_API_KEY" });
  let args;
  try { args = JSON.parse(await readBody(req)); }
  catch (e) { return sendJSON(res, e.status || 400, { error: e.status ? e.message : "请求格式错误" }); }
  const { purpose, system, user, images } = args || {};
  if (!PURPOSES[purpose] || typeof system !== "string" || typeof user !== "string") return sendJSON(res, 400, { error: "参数错误" });
  if (images !== undefined && (!Array.isArray(images) || images.length > 3 || images.some((u) => typeof u !== "string" || !u.startsWith("data:image/")))) {
    return sendJSON(res, 400, { error: "图片参数错误" });
  }
  if (purpose === "extract" && !(images && images.length)) return sendJSON(res, 400, { error: "菜单识别需要图片" });
  const t0 = Date.now();
  try {
    const r = await callOpenRouter({ purpose, system, user, images });
    console.log(`[llm] ${purpose} ${r.model} ${Date.now() - t0}ms tokens=${r.usage?.total_tokens ?? "?"}`);
    sendJSON(res, 200, { text: r.text, model: r.model });
  } catch (e) {
    console.warn(`[llm] ${purpose} 失败 ${Date.now() - t0}ms: ${e.message}`);
    sendJSON(res, 502, { error: "AI 暂时不可用" });
  }
}

function serveStatic(req, res) {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { res.writeHead(400); return res.end(); }
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(buf);
  });
}

const server = http.createServer((req, res) => {
  const url = req.url || "/";
  if (url.startsWith("/api/llm")) {
    if (req.method !== "POST") { res.writeHead(405); return res.end(); }
    return handleLLM(req, res).catch(() => sendJSON(res, 500, { error: "服务内部错误" }));
  }
  if (url.startsWith("/api/status")) return sendJSON(res, 200, { ai: Boolean(KEY) });
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
  serveStatic(req, res);
});

server.listen(PORT, HOST, () => {
  console.log(`找店助手本地服务已启动：http://${HOST}:${PORT}/`);
  console.log(`  学生版 http://${HOST}:${PORT}/   商家版 /merchant.html   管理员版 /admin.html`);
  console.log(`  文本模型 ${CONFIG.text_model}   读图模型 ${CONFIG.vision_model}`);
  if (KEY) console.log("  已读取 OPENROUTER_API_KEY（不显示内容）");
  else {
    console.warn("\n  ⚠️  没有读到 OPENROUTER_API_KEY：AI 提问和菜单识别不可用，筛选、店铺主页、商家后台、管理员中控台照常可用。");
    console.warn("     请在项目根目录创建 .env，写一行 OPENROUTER_API_KEY=你的key，然后重新 npm start。\n");
  }
});
