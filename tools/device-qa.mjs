/**
 * Device QA — автоматическая проверка портала на разных ширинах тач-устройств.
 * Запуск (через skill browser-automation):
 *   node <browser-automation>/browser.mjs http://localhost:3000/ --script ./tools/device-qa.mjs
 *
 * Скрипт возвращает отчёт по каждому viewport: горизонтальный скролл, размеры
 * кликабельных целей, ошибки консоли, работу мобильного меню и модалки входа.
 */
const VIEWPORTS = [
  { name: "phone-360", width: 360, height: 640, dpr: 2 },
  { name: "phone-390", width: 390, height: 844, dpr: 3 },
  { name: "phone-landscape", width: 844, height: 390, dpr: 3 },
  { name: "tablet-768", width: 768, height: 1024, dpr: 2 },
  { name: "tablet-landscape", width: 1024, height: 768, dpr: 2 },
  { name: "desktop-1440", width: 1440, height: 900, dpr: 1 },
];

export default async function run(page) {
  const report = { viewports: [], consoleErrors: [] };
  page.on("pageerror", (e) => report.consoleErrors.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") report.consoleErrors.push("console: " + m.text());
  });

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(page.url(), { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);

    const info = await page.evaluate(() => {
      const doc = document.documentElement;
      const overflowX = doc.scrollWidth - window.innerWidth;

      // check clickable targets sizes
      const smallTargets = [];
      const clickables = document.querySelectorAll(
        "button, a[href], input, select, textarea, [role='button'], [role='tab']"
      );
      for (const el of clickables) {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.width < 40 || r.height < 40) {
          smallTargets.push({
            tag: el.tagName,
            cls: String(el.className).slice(0, 50),
            w: Math.round(r.width),
            h: Math.round(r.height),
            text: (el.textContent || "").trim().slice(0, 30),
          });
        }
      }

      // hidden overlays must not intercept clicks
      const center = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      const topIds = ["detail-modal", "saved-drawer", "auth-modal", "assistant-panel", "overlay-backdrop"];
      const interceptors = topIds.filter((id) => {
        const el = document.getElementById(id);
        if (!el || el.hidden) return false;
        const cs = getComputedStyle(el);
        return cs.display !== "none" && cs.pointerEvents !== "none";
      });

      return {
        overflowX,
        scrollWidth: doc.scrollWidth,
        innerWidth: window.innerWidth,
        smallTargets: smallTargets.slice(0, 12),
        smallTargetCount: smallTargets.length,
        centerElement: center ? center.tagName + "#" + center.id + "." + String(center.className).slice(0, 40) : null,
        interceptors,
      };
    });

    // Mobile menu check (hamburger visible only on mobile)
    const toggleVisible = await page.evaluate(() => {
      const el = document.getElementById("menu-toggle");
      if (!el) return false;
      const cs = getComputedStyle(el);
      return cs.display !== "none" && el.getBoundingClientRect().width > 0;
    });
    let menuOpens = null;
    if (toggleVisible) {
      await page.evaluate(() => document.getElementById("menu-toggle")?.click());
      await page.waitForTimeout(400);
      menuOpens = await page.evaluate(() => document.getElementById("main-nav")?.classList.contains("is-open"));
      await page.evaluate(() => document.getElementById("menu-toggle")?.click());
      await page.waitForTimeout(400);
    }

    // Auth modal opens and closes via X
    let authOk = null;
    try {
      await page.evaluate(() => document.getElementById("header-account-btn")?.click());
      await page.waitForSelector("#auth-modal.is-open", { timeout: 5000 });
      await page.waitForTimeout(350);
      await page.evaluate(() =>
        document.querySelector("#auth-modal button[aria-label='Закрыть окно']")?.click()
      );
      await page.waitForTimeout(500);
      authOk = await page.evaluate(() => !document.querySelector("#auth-modal").classList.contains("is-open"));
    } catch (e) {
      authOk = "error: " + e.message.slice(0, 80);
      // make sure the modal doesn't stay open for the next viewport
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(300);
    }

    report.viewports.push({ ...vp, ...info, toggleVisible, menuOpens, authOk });
  }

  return report;
}
