import { expect, test } from "@playwright/test";

test("preview a local request without contacting a provider", async ({ page, baseURL }) => {
  const external: string[] = [];
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "What can I take off your plate?" })).toBeVisible();
  await expect(page.getByText("Demo", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Microphone" })).toBeDisabled();
  const send = page.getByRole("button", { name: "Send to preview" });
  await expect(send).toBeDisabled();
  await expect(send).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "How it works" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.getByText("Explore gyms").click();
  const draft = page.getByRole("textbox");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue(/gym/);
  await draft.fill("जवळचे जिम शोधा");
  await page.getByRole("combobox").selectOption({ label: "मराठी" });
  await send.click();
  await expect(dialog).toContainText("मराठी");
  await expect(dialog).toContainText("जवळचे जिम शोधा");
  await expect(dialog).toContainText("No calls made");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(send).toBeFocused();
  await page.reload();
  await expect(draft).toHaveValue("");
  expect(external).toEqual([]);
});
