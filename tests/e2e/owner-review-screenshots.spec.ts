import { test } from "@playwright/test";

const reviewRoutes = [
  { path: "/dashboard", name: "dashboard" },
  { path: "/community", name: "community" },
  { path: "/reports", name: "reports" },
  { path: "/settings", name: "settings" }
];

for (const route of reviewRoutes) {
  test(`captures ${route.name} owner-review surface`, async ({ page }, testInfo) => {
    await page.goto(route.path);
    await page.screenshot({
      path: `docs/screenshots/owner-review/${route.name}-${testInfo.project.name}.png`,
      fullPage: true
    });
  });
}
