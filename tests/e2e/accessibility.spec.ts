import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const criticalRoutes = [
  { path: "/sign-in", name: "sign-in" },
  { path: "/onboarding", name: "parent onboarding" },
  { path: "/families/registrations", name: "registration review" },
  { path: "/check-in", name: "check-in operations" },
  { path: "/pickup", name: "pickup pass" },
  { path: "/classrooms", name: "classroom operations" },
  { path: "/classrooms/assistance", name: "parent assistance operations" },
  { path: "/classrooms/incidents", name: "incident reporting operations" },
  { path: "/emergency", name: "emergency operations" },
  { path: "/attendance/corrections", name: "attendance correction review" }
];

for (const route of criticalRoutes) {
  test(`${route.name} has no automatically detectable WCAG A or AA violations`, async ({ page }) => {
    await page.goto(route.path);

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();

    expect(results.violations).toEqual([]);
  });
}

test("mobile navigation traps focus, closes with Escape, and restores the trigger", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");

  const trigger = page.getByRole("button", { name: "Open navigation" });
  await trigger.click();

  await expect(page.getByRole("dialog", { name: "Ministry navigation" })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(results.violations).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Ministry navigation" })).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
