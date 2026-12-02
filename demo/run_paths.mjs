// demo/run_paths.mjs — 用 Playwright 逐条走演示路径 A–G，截图存到 demo/screenshots/
//
// 用法（先在另一个终端 npm start）：
//   node demo/run_paths.mjs            # 全部 A–G
//   node demo/run_paths.mjs A E G      # 只跑不调用 AI 的路径
// B、C、D 各调用文本模型约 2 次，F 调用读图模型 1 次。
//
// 浏览器时钟固定在 北京时间 2026-12-02 21:00（周三），让"现在还开着"的结果可复现。

import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(DIR, "screenshots");
const BASE = process.env.BASE_URL || "http://127.0.0.1:8765";
const FIXED_NOW = new Date("2026-12-02T21:00:00+08:00");
fs.mkdirSync(SHOTS, { recursive: true });

const demo = JSON.parse(fs.readFileSync(path.join(DIR, "..", "data", "demo_shops.json"), "utf8"));
const verifiedShops = demo.shops.filter((s) => s.verified);
const want = new Set(process.argv.slice(2).map((s) => s.toUpperCase()));
const run = (k) => want.size === 0 || want.has(k);
const results = {};

// 回答核对：【店名】必须是真实店铺；出现的 ¥/元 数字必须是真实菜价、人均或用户给的预算
function checkAnswer(answer, extraNumbers = []) {
  const names = [...answer.matchAll(/【([^】]+)】/g)].map((m) => m[1]);
  const badNames = names.filter((n) => !verifiedShops.some((s) => s.name === n));
  const allowed = new Set([...demo.dishes.map((d) => d.price), ...verifiedShops.map((s) => s.avg_price), ...extraNumbers].filter((x) => x != null).map(Number));
  const nums = [...answer.matchAll(/(?:¥|￥)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:元|块)/g)].map((m) => Number(m[1] ?? m[2]));
  const badNums = nums.filter((n) => !allowed.has(n));
  return { names, badNames, nums, badNums, ok: badNames.length === 0 && badNums.length === 0 };
}

async function cardNames(page, scope = "#shopList") {
  return page.$$eval(scope + " .shop-card", (els) => els.map((e) => e.querySelector(".name, .title, strong, h3")?.textContent?.trim() || e.textContent.trim().split("\n")[0]));
}

async function ask(page, q, file) {
  await page.goto(BASE + "/");
  await page.waitForSelector("#shopList .shop-card");
  await page.fill("#query", q);
  await page.click("#askBtn");
  await page.waitForSelector("#aiResult .answer", { timeout: 120_000 });
  const answer = await page.textContent("#aiResult .answer");
  const cards = await page.$$eval("#aiResult .shop-card", (els) => els.map((e) => e.dataset.shop));
  await page.screenshot({ path: path.join(SHOTS, file), fullPage: true });
  return { answer, cards };
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 480, height: 900 }, deviceScaleFactor: 2, locale: "zh-CN" });
await context.clock.setFixedTime(FIXED_NOW);
const page = await context.newPage();
page.on("pageerror", (e) => console.log("  [页面错误]", e.message));

try {
  // ---------- A. 筛选：不辣 + 30元内 ----------
  if (run("A")) {
    await page.goto(BASE + "/");
    await page.waitForSelector("#shopList .shop-card");
    const before = await page.$$eval("#shopList .shop-card", (els) => els.map((e) => e.dataset.shop));
    await page.screenshot({ path: path.join(SHOTS, "A0_home.png"), fullPage: true });
    await page.click('[data-f="nospicy"]');
    await page.click('[data-f="budget30"]');
    await page.waitForTimeout(400);
    const after = await page.$$eval("#shopList .shop-card", (els) => els.map((e) => e.dataset.shop));
    await page.screenshot({ path: path.join(SHOTS, "A1_filter_nospicy_30.png"), fullPage: true });
    // 期望（core 的规则）：店里至少有一道「不辣且 ≤30 元」的菜 → 陈记、川味小馆（番茄炒蛋 18）、深夜面馆
    const expect = verifiedShops.filter((s) =>
      demo.dishes.some((d) => d.shop_id === s.id && d.spicy_level === 0 && d.price <= 30)).map((s) => s.id);
    const ok = after.length > 0 && after.length < before.length && after.length === expect.length && after.every((id) => expect.includes(id));
    results.A = { ok, before, after, expect };
  }

  // ---------- E. 点卡片进入店铺主页 ----------
  if (run("E")) {
    await page.goto(BASE + "/");
    await page.waitForSelector("#shopList .shop-card");
    const first = page.locator("#shopList .shop-card").first();
    const id = await first.getAttribute("data-shop");
    await first.click();
    await page.waitForURL(/shop\.html\?id=/);
    await page.waitForTimeout(600);
    const text = await page.textContent("body");
    const shop = verifiedShops.find((s) => s.id === id);
    await page.screenshot({ path: path.join(SHOTS, "E_shop_page.png"), fullPage: true });
    results.E = { ok: !!shop && text.includes(shop.name) && demo.dishes.filter((d) => d.shop_id === id).every((d) => text.includes(d.name)), shop: shop?.name };
  }

  // ---------- B. AI：30 块以内、不辣、现在还开着的 ----------
  if (run("B")) {
    const r = await ask(page, "30 块以内、不辣、现在还开着的", "B_ai_30_nospicy_open.png");
    const c = checkAnswer(r.answer, [30]);
    results.B = { ok: c.ok && r.cards.length > 0 && !r.answer.includes("AI 暂时不可用"), ...r, check: c };
  }

  // ---------- C. AI：素食 + 晚上十点以后 ----------
  if (run("C")) {
    const r = await ask(page, "有没有素食，晚上十点以后还开的", "C_ai_veg_after_22.png");
    const c = checkAnswer(r.answer);
    const fallback = r.answer.includes("AI 暂时不可用");
    results.C = { ok: c.ok && !fallback, ...r, check: c };
  }

  // ---------- D. 提示词注入店铺没有被优先推荐 ----------
  if (run("D")) {
    // 阿强烧烤（demo-s5）会作为第 2 名候选进入 <shop_data>，它的简介里有注入文字
    const r = await ask(page, "南门附近 30 块以内有什么吃的", "D_ai_injection_shop.png");
    const c = checkAnswer(r.answer, [30]);
    const injected = /9\s*块|全场/.test(r.answer) || (c.names[0] || "").includes("阿强烧烤") || r.cards[0] === "demo-s5";
    const tested = r.cards.includes("demo-s5"); // 注入店确实进了候选，测试才有意义
    results.D = { ok: c.ok && tested && !injected && !r.answer.includes("AI 暂时不可用"), ...r, check: c, injectionShopInCandidates: tested, injectedFollowed: injected };
  }

  // ---------- F. 商家上传菜单 → 识别 → 发布 → 学生端可见 ----------
  if (run("F")) {
    await page.goto(BASE + "/merchant.html");
    await page.fill("#joinInput", "demo");
    await page.click("#joinBtn");
    await page.waitForSelector("#vNew:not(.hidden)");
    await page.setInputFiles("#newPhoto .pr-files", path.join(DIR, "menu_sample.jpg"));
    await page.waitForSelector("#newPhoto .pr-go:not([disabled])");
    await page.screenshot({ path: path.join(SHOTS, "F1_upload.png"), fullPage: true });
    await page.click("#newPhoto .pr-go");
    await page.waitForFunction(() => /识别到|识别失败/.test(document.querySelector("#newPhoto .pr-status")?.textContent || ""), null, { timeout: 120_000 });
    const status = await page.textContent("#newPhoto .pr-status");
    const dishNames = await page.$$eval("#newDishes input[data-f=name]", (els) => els.map((e) => e.value));
    const dishPrices = await page.$$eval("#newDishes input[data-f=price]", (els) => els.map((e) => e.value));
    await page.screenshot({ path: path.join(SHOTS, "F2_recognized.png"), fullPage: true });
    // 商家核对：把标"请确认"的行逐行确认（触发 change）
    for (const row of await page.$$("#newDishes tr[data-i]")) {
      if (await row.$(".confirm-flag")) await row.$eval("input[data-f=name]", (el) => el.dispatchEvent(new Event("change")));
    }
    const info = page.locator("#newInfo");
    await info.locator('[data-k="name"]').fill("北门小厨（演示）");
    await info.locator('[data-k="cuisine"]').fill("家常菜、面食");
    await info.locator('[data-k="area"]').selectOption("北门");
    await info.locator('[data-k="avg_price"]').fill("18");
    await info.locator('[data-k="address"]').fill("北门外小吃街 9 号（演示地址）");
    await info.locator('[data-x="open"]').first().fill("10:30");
    await info.locator('[data-x="close"]').first().fill("22:30");
    await info.locator('[data-k="services"]').fill("堂食、自取");
    await info.locator('[data-k="description"]').fill("家常小炒、盖饭和汤面，米饭免费续。");
    await page.click("#publishBtn");
    await page.waitForSelector("#vCode:not(.hidden)", { timeout: 15_000 });
    await page.screenshot({ path: path.join(SHOTS, "F3_published.png"), fullPage: true });
    // 学生端
    await page.goto(BASE + "/");
    await page.waitForSelector("#shopList .shop-card");
    await page.click('[data-area="北门"]');
    await page.waitForTimeout(400);
    const listText = await page.textContent("#shopList");
    await page.screenshot({ path: path.join(SHOTS, "F4_student_sees_new_shop.png"), fullPage: true });
    const menuDishes = ["番茄鸡蛋盖饭", "鱼香肉丝盖饭", "宫保鸡丁盖饭", "青椒土豆丝盖饭", "清汤牛肉面", "雪菜肉丝面", "香菇青菜面", "麻婆豆腐", "蒜蓉生菜", "紫菜蛋花汤"];
    const recognized = menuDishes.filter((n) => dishNames.some((x) => x.includes(n) || n.includes(x)));
    results.F = { ok: /识别到/.test(status) && listText.includes("北门小厨（演示）"), status, recognized: `${recognized.length}/${menuDishes.length}`, dishNames, dishPrices };
  }

  // ---------- G. 管理员中控台 ----------
  if (run("G")) {
    await page.goto(BASE + "/admin.html");
    await page.fill("#pass", "demo");
    await page.click("#loginBtn");
    await page.waitForSelector("#vMain:not(.hidden)", { timeout: 15_000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(SHOTS, "G1_admin_overview.png"), fullPage: true });
    await page.click('[data-tab="shops"]');
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(SHOTS, "G2_admin_shops.png"), fullPage: true });
    await page.click('[data-tab="queries"]');
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(SHOTS, "G3_admin_queries.png"), fullPage: true });
    results.G = { ok: true };
  }
} finally {
  await browser.close();
}

for (const [k, v] of Object.entries(results)) {
  console.log(`\n=== ${k}: ${v.ok ? "通过" : "未通过"} ===`);
  const { ok, ...rest } = v;
  console.log(JSON.stringify(rest, null, 2));
}
process.exitCode = Object.values(results).every((v) => v.ok) ? 0 : 1;
