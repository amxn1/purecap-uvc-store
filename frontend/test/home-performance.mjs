// Run sequential fresh-browser-context visits so each measurement starts without a warm browser cache.
import { chromium } from "playwright-core";

const site = process.argv[2] || "https://purecap.cv";
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
try {
  for (const width of [390, 1440]) {
    for (let trial = 1; trial <= 3; trial++) {
      const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 },
        isMobile: width === 390, serviceWorkers: "block" });
      const page = await context.newPage();
      await page.addInitScript(() => {
        new PerformanceObserver(list => {
          const entry = list.getEntries().at(-1);
          window.lastPaint = { time: Math.round(entry.startTime), element: entry.element?.tagName };
        }).observe({ type: "largest-contentful-paint", buffered: true });
      });
      const response = await page.goto(site, { waitUntil: "load", timeout: 60000 });
      if (!response.ok()) throw Error("Homepage HTTP " + response.status());
      await page.locator(".pc-hero h1").waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1800);
      const stats = await page.evaluate(() => {
        const nav = performance.getEntriesByType("navigation")[0];
        const resources = performance.getEntriesByType("resource");
        const bytes = items => Math.round(items.reduce((n, item) => n + item.transferSize, 0) / 1024);
        return {
          ttfb: Math.round(nav.responseStart), fcp: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime),
          lcp: window.lastPaint?.time, element: window.lastPaint?.element,
          kib: bytes([nav, ...resources]), jsKiB: bytes(resources.filter(r => r.name.includes(".js"))),
          images: resources.filter(r => r.name.includes(".webp")).map(r => r.name.split("/").pop()),
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      console.log(JSON.stringify({ width, trial, ...stats }));
      await context.close();
    }
  }
} finally {
  await browser.close();
}
