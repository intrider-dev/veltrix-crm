import { expect, test, type Page } from "@playwright/test";

import {
  createContact,
  currentSession,
  failOnBrowserErrors,
  loginAsDemo,
  scenarioSuffix,
  setAppLanguage,
  waitForAppReady,
} from "./helpers";

test("an enabled automation creates a localized notification and auditable event", async ({
  page,
}, testInfo) => {
  test.slow();
  const assertNoBrowserErrors = failOnBrowserErrors(page);
  await loginAsDemo(page);
  await setAppLanguage(page, "en");
  await page.goto("/automations");
  await waitForAppReady(page);
  const suffix = scenarioSuffix(testInfo.project.name);
  const session = await currentSession(page);
  const ruleName = `Notify contact owner ${suffix}`;
  const notificationTitle = `Automation ${suffix}`;

  await page.getByRole("link", { name: "New rule", exact: true }).click();
  const editor = page.locator("app-automation-editor form");
  await editor.getByLabel("Name", { exact: true }).fill(ruleName);
  await chooseOption(page, "Trigger", "Record created");
  await chooseOption(page, "Record type", "Contact");
  await editor.getByLabel("Condition field 1", { exact: true }).fill("status");
  await chooseOption(page, "Comparator 1", "Equals");
  await editor.getByLabel("Condition value 1", { exact: true }).fill("active");
  await chooseOption(page, "Action 1", "Create notification");
  await editor.getByLabel("Action parameters (JSON)", { exact: true }).fill(
    JSON.stringify({
      recipientId: session.user.id,
      messageKey: "notifications.activity.assigned",
      messageParams: { title: notificationTitle },
    }),
  );
  await editor.getByRole("button", { name: "Save", exact: true }).click();

  const rule = page
    .locator(".rule-table .rule-row")
    .filter({ hasText: ruleName });
  await expect(rule).toBeVisible();
  const ruleSwitch = rule.getByRole("switch", { name: ruleName, exact: true });
  await expect(ruleSwitch).toHaveAttribute("aria-checked", "false");
  const enableResponsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      response.url().includes("/automations/") &&
      response.url().endsWith("/enabled"),
  );
  await ruleSwitch.click();
  expect((await enableResponsePromise).status()).toBe(200);
  await expect(ruleSwitch).toHaveAttribute("aria-checked", "true");

  const contactId = await createContact(
    page,
    { first: "Automated", last: `Contact ${suffix}` },
    `automated-${suffix}@example.invalid`,
  );
  await page.goto("/notifications");
  await waitForAppReady(page);
  const notification = page
    .locator(".notification-list article")
    .filter({ hasText: `Assigned activity: ${notificationTitle}` });
  await expect(notification).toBeVisible({ timeout: 45_000 });
  await notification
    .getByRole("button", { name: "Mark as read", exact: true })
    .click();
  await expect(
    notification.getByRole("button", { name: "Mark as read", exact: true }),
  ).toHaveCount(0);

  await page.goto("/settings/audit");
  await waitForAppReady(page);
  const auditEvent = page
    .locator(".audit-table article")
    .filter({ hasText: "Contact created" })
    .filter({ hasText: contactId });
  await expect(auditEvent).toBeVisible();
  assertNoBrowserErrors();
});

async function chooseOption(
  page: Page,
  combobox: string,
  option: string,
): Promise<void> {
  await page.getByRole("combobox", { name: combobox, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
