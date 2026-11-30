import { expect, test } from "@playwright/test";

test("dashboard exposes the live operational state", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Every child accounted for, every room in view." })).toBeVisible();
  await expect(page.getByText("Synthetic preview data")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open check-in" })).toBeVisible();
});

test("staff can switch a check-in method and confirm a synthetic handoff", async ({ page }) => {
  await page.goto("/check-in");
  await page.getByText("Self-service kiosk", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Open kiosk session", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Confirm handoff" }).first().click();
  await expect(page.getByText("Handoff confirmed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmed" })).toBeDisabled();
});

test("classroom confirmation changes physical attendance", async ({ page }) => {
  await page.goto("/classrooms");
  const childRow = page.getByRole("article").filter({ hasText: "Demo Child B" });
  await expect(childRow.getByText("Awaiting handoff")).toBeVisible();
  await page.getByRole("button", { name: "Confirm arrival" }).click();
  await expect(childRow.getByText("Present", { exact: true })).toBeVisible();
  await expect(childRow.getByText("Awaiting handoff")).toHaveCount(0);
});
