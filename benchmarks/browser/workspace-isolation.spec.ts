import { expect, test } from "@playwright/test";

import {
  createContact,
  currentWorkspace,
  failOnBrowserErrors,
  loginAsDemo,
  openGlobalSearch,
  scenarioSuffix,
  selectWorkspaceByName,
  setAppLanguage,
  waitForAppReady,
} from "./helpers";

test("workspace creation and switching preserve tenant isolation", async ({
  page,
}, testInfo) => {
  const assertNoBrowserErrors = failOnBrowserErrors(page);
  await loginAsDemo(page);
  await setAppLanguage(page, "en");
  await page.goto("/dashboard");
  await waitForAppReady(page);
  const originalWorkspace = await currentWorkspace(page);

  const suffix = scenarioSuffix(testInfo.project.name);
  const firstName = "Isolation";
  const lastName = `Sentinel ${suffix}`;
  const contactId = await createContact(
    page,
    { first: firstName, last: lastName },
    `isolation-${suffix}@example.invalid`,
  );

  const workspaceName = `Isolated ${suffix}`;
  await page.goto("/workspace/new");
  await waitForAppReady(page);
  await page.getByLabel("Company name").fill(workspaceName);
  await page
    .getByLabel("Workspace address")
    .fill(`isolated-${suffix}`.slice(0, 63));
  // Time zone and currency are Material selects with IANA and ISO options.
  await page.getByRole("combobox", { name: "Time zone" }).click();
  await page.getByRole("option", { name: "UTC", exact: true }).click();
  await page.getByRole("combobox", { name: "Main currency" }).click();
  await page.getByRole("option", { name: /^USD\b/ }).click();
  await page
    .getByRole("button", { name: "Done, open Veltrix", exact: true })
    .click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.locator(".workspace-trigger .workspace-name"),
  ).toContainText(workspaceName);

  try {
    const isolatedWorkspace = await currentWorkspace(page);
    const crossTenantRead = await page
      .context()
      .request.get(
        `/api/v1/workspaces/${isolatedWorkspace.id}/contacts/${contactId}`,
      );
    expect(crossTenantRead.status()).toBe(404);

    const palette = await openGlobalSearch(page, `${firstName} ${lastName}`);
    await expect(palette).toContainText("No matching records.");
    await expect(palette.locator(".palette-results a")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(palette).toHaveCount(0);
  } finally {
    await selectWorkspaceByName(page, originalWorkspace.name);
  }
  await page.goto(`/contacts/${contactId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    `${firstName} ${lastName}`,
  );
  assertNoBrowserErrors();
});
