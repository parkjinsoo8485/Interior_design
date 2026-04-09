import { chromium } from "playwright";

const baseURL = process.env.BASE_URL || "http://127.0.0.1:4173";
const pages = ["/", "/contract.html?pageType=manage", "/materials.html?mip=Y", "/vendor.html", "/schedule.html", "/calculate.html", "/mypage.html", "/change-order.html"];

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();

const failures = [];

page.on("dialog", async (dialog) => {
  // 로그인 프롬프트/알림이 떠도 스모크 테스트가 중단되지 않게 처리
  await dialog.dismiss();
});

page.on("pageerror", (err) => {
  failures.push(`pageerror: ${err.message}`);
});

page.on("console", (msg) => {
  if (msg.type() === "error") {
    failures.push(`console.error: ${msg.text()}`);
  }
});

for (const path of pages) {
  const url = `${baseURL}${path}`;
  const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  if (!res || !res.ok()) {
    failures.push(`navigation failed: ${url} status=${res ? res.status() : "NO_RESPONSE"}`);
    continue;
  }
  await page.waitForTimeout(400);
  const hasContainer = await page.locator("#container, #content, #subContent").first().isVisible().catch(() => false);
  if (!hasContainer) {
    failures.push(`container not visible: ${url}`);
  }
}

await browser.close();

if (failures.length) {
  console.error("SMOKE_FAIL");
  for (const f of failures) console.error(f);
  process.exit(1);
}

console.log("SMOKE_OK");

