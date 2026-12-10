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

test("pickup pass preview supports partial siblings without simulating authorization", async ({ page }) => {
  await page.goto("/pickup");
  await expect(page.getByText("Synthetic preview · actions disabled")).toBeVisible();
  await expect(page.getByText("A matching short code alone never authorizes release.")).toBeVisible();
  await expect(page.getByLabel("Secure scannable pickup credential")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(2);
  await expect(page.getByRole("checkbox").first()).toBeChecked();
  await expect(page.getByRole("checkbox").nth(1)).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Issue selected pickup pass" })).toBeDisabled();
  await expect(page.getByText("The QR below is not a valid release credential.")).toBeVisible();
});

test("classroom confirmation changes physical attendance", async ({ page }) => {
  await page.goto("/classrooms");
  const childRow = page.getByRole("article").filter({ hasText: "Demo Child B" });
  await expect(childRow.getByText("Awaiting handoff")).toBeVisible();
  await page.getByRole("button", { name: "Confirm arrival" }).click();
  await expect(childRow.getByText("Present", { exact: true })).toBeVisible();
  await expect(childRow.getByText("Awaiting handoff")).toHaveCount(0);
});

test("parent onboarding never enumerates existing households", async ({ page }) => {
  await page.goto("/onboarding");
  await expect(page.getByRole("heading", { name: "Complete family registration" })).toBeVisible();
  await expect(page.getByText("Existing households are never shown or searched here.")).toBeVisible();
  await page.getByRole("radio", { name: "Request an existing household" }).check();
  await expect(page.getByLabel("Household reference for staff")).toBeVisible();
  await page.getByRole("button", { name: "Add another child" }).click();
  await expect(page.getByRole("heading", { name: "Child 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit for administrative review" })).toBeDisabled();
});

test("registration review requires explicit child grants", async ({ page }) => {
  await page.goto("/families/registrations");
  await expect(page.getByText("Synthetic preview · actions disabled")).toBeVisible();
  await page.getByRole("button", { name: /Synthetic Guardian/ }).click();
  await expect(page.getByRole("heading", { name: "Child-by-child relationship grants" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Legal guardian" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Pick up" })).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Approve explicit grants" })).toBeDisabled();
});

test("attendance corrections require independent review and cannot bypass checkout", async ({ page }) => {
  await page.goto("/attendance/corrections");
  await expect(page.getByText("Synthetic preview · actions disabled")).toBeVisible();
  await expect(page.getByText("The proposer cannot approve their own correction.")).toBeVisible();
  await expect(page.getByText("This screen cannot mark a child checked out.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit for independent review" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Approve correction" })).toBeDisabled();
});

test("parent assistance keeps notice previews neutral and disables synthetic actions", async ({ page }) => {
  await page.goto("/classrooms/assistance");
  await expect(page.getByText("Synthetic preview", { exact: true })).toBeVisible();
  await expect(page.getByText("Lock-screen and inbox previews say only that classroom assistance is requested.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Request guardian" })).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Synthetic Child", exact: true })).toBeVisible();
  await expect(page.getByText("Awaiting acknowledgment")).toBeVisible();
  await expect(page.getByText("Acknowledged", { exact: true })).toBeVisible();
});

test("incident reporting preserves restricted review and disables synthetic actions", async ({ page }) => {
  await page.goto("/classrooms/incidents");
  await expect(page.getByText("Synthetic preview · actions disabled")).toBeVisible();
  await expect(page.getByText("Restricted safeguarding record")).toBeVisible();
  await expect(page.getByText("Guardian inbox notices remain neutral")).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit restricted report" })).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Synthetic Child", exact: true })).toBeVisible();
  await expect(page.getByText("Parent notice required")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start review" })).toBeDisabled();
  await expect(page.getByText("Restricted attachment uploads are disabled")).toBeVisible();
});

test("emergency preview excludes pre-check-ins and never simulates safety mutations", async ({ page }) => {
  await page.goto("/emergency");

  await expect(page.getByText("Synthetic preview · actions disabled")).toBeVisible();
  await expect(page.getByText("Pre-check-ins are excluded.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Emergency mode active" })).toBeVisible();
  await expect(page.getByText("Children unresolved").locator("..").getByText("1", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Accounted" }).first()).toBeDisabled();
  await expect(page.getByRole("button", { name: "Record headcount" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Resolve emergency" })).toBeDisabled();
  await expect(page.getByText("Parent broadcast is not simulated")).toBeVisible();
  await expect(page.getByText("genuine backend delivery is verified")).toBeVisible();
});

test("community preview requires an isolated connected environment before enabling actions", async ({ page }) => {
  await page.goto("/community");
  await expect(page.getByText("Connect the isolated local emulator or staging Firebase environment to use the private community.")).toBeVisible();
});

test("forms preview states its versioned consent boundary before connection", async ({ page }) => {
  await page.goto("/forms");
  await expect(page.getByText("Connect the isolated local emulator or staging Firebase environment to use digital forms.")).toBeVisible();
});

test("reports preview identifies its connected-data boundary before connection", async ({ page }) => {
  await page.goto("/reports");
  await expect(page.getByText("Connect the isolated local emulator or staging Firebase environment to use reporting.")).toBeVisible();
});
