import { expect, test } from "@playwright/test";

import {
  createCompany,
  failOnBrowserErrors,
  loginAsDemo,
  scenarioSuffix,
  setAppLanguage,
  waitForAppReady,
} from "./helpers";

test("company, deal, and task lifecycle is usable end to end", async ({
  page,
}, testInfo) => {
  const assertNoBrowserErrors = failOnBrowserErrors(page);
  await loginAsDemo(page);
  await setAppLanguage(page, "en");
  const suffix = scenarioSuffix(testInfo.project.name);

  const companyName = `Northwind ${suffix}`;
  await createCompany(page, {
    name: companyName,
    domain: `${suffix}.example.invalid`,
    industry: "Synthetic testing",
  });
  await expect(
    page.getByRole("heading", { level: 2, name: "Details" }),
  ).toBeVisible();
  const [pageBox, mainBox, asideBox] = await Promise.all([
    page.locator(".record-page").boundingBox(),
    page.locator(".record-main").boundingBox(),
    page.locator(".record-aside").boundingBox(),
  ]);
  expect(pageBox, "company record page box").not.toBeNull();
  expect(mainBox, "company feed column box").not.toBeNull();
  expect(asideBox, "company details column box").not.toBeNull();
  expect(
    mainBox!.x + mainBox!.width,
    "company feed column stays within its page track",
  ).toBeLessThanOrEqual(pageBox!.x + pageBox!.width + 0.5);
  const columnsOverlap =
    Math.min(mainBox!.x + mainBox!.width, asideBox!.x + asideBox!.width) >
      Math.max(mainBox!.x, asideBox!.x) &&
    Math.min(mainBox!.y + mainBox!.height, asideBox!.y + asideBox!.height) >
      Math.max(mainBox!.y, asideBox!.y);
  expect(
    columnsOverlap,
    "company feed and details columns do not overlap",
  ).toBe(false);
  const composer = page.locator("form.composer");
  await composer
    .getByLabel("Call summary, meeting or note…")
    .fill(`Company note ${suffix}`);
  await composer.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".record-main")).toContainText(
    `Company note ${suffix}`,
  );

  await page.goto("/deals");
  await waitForAppReady(page);
  const stages = page.locator("article.stage");
  await expect
    .poll(() => stages.count(), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(2);
  const firstStage = stages.first();
  const secondStage = stages.nth(1);
  const secondStageName = (
    await secondStage.getByRole("heading", { level: 2 }).innerText()
  ).trim();
  const dealName = `Expansion ${suffix}`;
  await page.getByRole("button", { name: "Add deal", exact: true }).click();
  const dealDialog = page.getByRole("dialog", { name: "New deal" });
  await dealDialog.getByLabel("Name", { exact: true }).fill(dealName);
  await dealDialog.getByLabel("Amount", { exact: true }).fill("12500");
  await dealDialog
    .getByRole("button", { name: "Create deal", exact: true })
    .click();
  const dealCard = firstStage
    .locator("article.deal-card")
    .filter({ hasText: dealName });
  await expect(dealCard).toBeVisible();
  const moveResponsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      response.url().endsWith("/stage"),
  );
  // Cards have no stage select: Space picks the card up, the arrow moves it.
  await dealCard.locator(".deal-link").focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  expect((await moveResponsePromise).status()).toBe(200);
  await page.keyboard.press("Escape");
  await expect(
    page.getByText(`Moved to "${secondStageName}".`, { exact: true }),
  ).toBeVisible();
  await expect(
    secondStage.locator("article.deal-card").filter({ hasText: dealName }),
  ).toBeVisible();

  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.locator("section.deal-list")).toBeVisible();
  await expect(page.locator("section.deal-list")).toContainText(dealName);
  await page.getByRole("button", { name: "Gantt", exact: true }).click();
  await expect(page.locator("section.gantt")).toBeVisible();
  await page.getByRole("button", { name: "Kanban", exact: true }).click();
  await expect(page.locator("section.kanban")).toBeVisible();
  await expect(
    secondStage.locator("article.deal-card").filter({ hasText: dealName }),
  ).toBeVisible();

  await page.goto("/activities");
  await waitForAppReady(page);
  const taskName = `Follow up ${suffix}`;
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  const createPanel = page.getByRole("dialog", {
    name: "New task or activity",
  });
  await createPanel.getByRole("combobox", { name: "Activity type" }).click();
  await page.getByRole("option", { name: "Task", exact: true }).click();
  await createPanel.getByLabel("Title").fill(taskName);
  await createPanel
    .getByLabel("Details")
    .fill("Created by the production-like browser acceptance flow.");
  await createPanel.getByRole("combobox", { name: "Priority" }).click();
  await page.getByRole("option", { name: "High", exact: true }).click();
  await createPanel
    .getByRole("button", { name: "Create", exact: true })
    .click();

  const task = page
    .locator(".activity-list article")
    .filter({ hasText: taskName });
  const completeBox = task.getByRole("checkbox", {
    name: `Mark complete: ${taskName}`,
  });
  await expect(completeBox).not.toBeChecked();
  await completeBox.check();
  await expect(completeBox).toBeChecked();
  await expect(task).toContainText("Completed");

  await page.goto("/calendar");
  await waitForAppReady(page);
  const eventName = `Team event ${suffix}`;
  await page.getByRole("button", { name: "New event", exact: true }).click();
  const eventEditor = page.locator("aside.entity-create-drawer");
  await eventEditor.getByLabel("Title", { exact: true }).fill(eventName);
  await eventEditor
    .getByRole("button", { name: "Create", exact: true })
    .click();
  await expect(
    page.locator(".calendar-event").filter({ hasText: eventName }),
  ).toBeVisible();

  await page.goto("/projects");
  await waitForAppReady(page);
  const projectName = `Launch project ${suffix}`;
  await page.getByRole("button", { name: "New project", exact: true }).click();
  const projectDialog = page.getByRole("dialog", { name: "Create project" });
  await projectDialog.getByLabel("Name", { exact: true }).fill(projectName);
  await projectDialog
    .getByLabel("Description", { exact: true })
    .fill("Synthetic project created by the browser acceptance flow.");
  await projectDialog
    .getByRole("button", { name: "Create", exact: true })
    .click();
  await expect(
    page.locator("a.project-row").filter({ hasText: projectName }),
  ).toBeVisible();
  assertNoBrowserErrors();
});
