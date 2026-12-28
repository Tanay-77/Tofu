import { expect, test } from "@playwright/test";

test("simulate a local request without contacting a provider", async ({ page, baseURL }) => {
  const external: string[] = [];
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Type instead"}).click();
  await expect(page.getByRole("heading", { name: "What can I take off your plate?" })).toBeVisible();
  await expect(page.getByText("Demo", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Microphone" })).toBeEnabled();
  const send = page.getByRole("button", { name: "Continue with request" });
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
  await page.getByRole("button",{name:"Language settings"}).click();
  await page.getByLabel("Business conversation language").selectOption({ label: "मराठी" });
  await page.getByRole("button",{name:"Done"}).click();
  await page.getByText("Check stock").click();
  await send.click();
  await expect(page.getByText(/Preferred language/)).toContainText("मराठी");
  const review = page.getByRole("button", { name: "Review plan" });
  await expect(review).toBeDisabled();
  await page.getByText("Today", { exact: true }).click();
  await review.click();
  await expect(page.getByText("Can I pick it up today?")).toBeVisible();
  const start = page.getByRole("button", { name: "Run simulation" });
  const boxes = page.getByRole("checkbox");
  for (const box of await boxes.all()) await box.uncheck();
  await expect(start).toBeDisabled();
  for (const box of await boxes.all()) await box.check();
  await start.click();
  await expect(page.getByRole("status")).toContainText("0 of 3");
  await expect(page.getByRole("heading", { name: "Partial results" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Unknown")).toBeVisible();
  await expect(page.getByText("unanswered")).toBeVisible();
  await expect(page.getByText(/· Simulated$/)).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByText("Edit requirements").click();
  await page.getByRole("button", { name: "Tomorrow" }).click();
  await review.click();
  await expect(page.getByText("Can I pick it up tomorrow?")).toBeVisible();
  await boxes.last().uncheck();
  await start.click();
  await page.getByText("Cancel pending").click();
  await expect(page.getByText("Simulation cancelled")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("2 cancelled");
  await page.getByText("Reset").click();
  await page.getByRole("button",{name:"Type instead"}).click();
  await expect(draft).toHaveValue("");
  await page.getByText("Find a court").click();
  await send.click();
  await page.getByRole("button", { name: "2 hours" }).click();
  await review.click();
  await boxes.last().uncheck();
  await boxes.nth(1).uncheck();
  await start.click();
  await expect(page.getByText("Simulation complete", { exact: true })).toBeVisible();
  await expect(page.getByText("₹1,200", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button",{name:"Type instead"}).click();
  await expect(draft).toHaveValue("");
  expect(external).toEqual([]);
});

test("plan one enquiry and correct the window", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button",{name:"Type instead"}).click();
  await page.getByLabel("Your request").fill("Kal subah slot hai kya, check kar do.");
  await page.getByLabel("Continue with request").click();
  await page.getByLabel(/Which service/).fill("Dr Mehta");
  await page.getByText("Update plan").click();
  await page.getByLabel(/What time/).fill("Actually Friday, after six in the evening");
  await page.getByText("Update plan").click();
  await expect(page.getByText(/after 18:00/)).toBeVisible();
  await expect(page.getByText(/availability · Dr Mehta/)).toBeVisible();
  await page.getByText("Edit details").click();
  await page.getByLabel("City or area").fill("Pune");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByText("Save details").click();
  await expect(page.getByText(/Pune · Up to/)).toBeVisible();
});

test("invalid response preserves the request and allows manual recovery", async ({ page }) => {
  await page.route("**/api/plan", route => route.fulfill({ json: { allowedActions: ["buy"] } }), { times: 1 });
  await page.goto("/");
  await page.getByRole("button",{name:"Type instead"}).click();
  await page.getByLabel("Your request").fill("Find a tailor");
  await page.getByLabel("Continue with request").click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.getByText("Find a tailor")).toBeVisible();
  await page.getByLabel("Looking for").fill("Tailor");
  await page.getByText("Save details").click();
  await expect(page.getByText(/Edited by you/)).toBeVisible();
});

test("review, narrow the selection, change area and simulate", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button",{name:"Type instead"}).click();
  await page.getByLabel("Your request").fill("Epson L3250 in Jalgaon");
  await page.getByLabel("Continue with request").click();
  await page.getByRole("button", { name: "Review contacts" }).click();
  await expect(page.getByText("What Tofu may share")).toBeVisible();
  await expect(page.getByText(/I approve one real/)).toHaveCount(0);
  await expect(page.getByText("Is the exact model in stock?")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve one test call" })).toBeDisabled();
  const boxes = page.getByRole("checkbox");
  await expect(boxes).toHaveCount(3);
  await boxes.last().uncheck();
  await expect(page.getByText(/2 selected/)).toBeVisible();
  const area = page.getByLabel("Search area");
  await area.fill("No such area");
  const run = page.getByRole("button", { name: "Run simulation" });
  await expect(run).toBeDisabled();
  await page.getByText("Change area").click();
  await expect(page.getByText(/No matches/)).toBeVisible();
  await area.fill("Pune");
  await page.getByText("Change area").click();
  await expect(boxes).toHaveCount(3);
  await expect(run).toBeDisabled();
  await boxes.first().check();
  await run.click();
  await expect(page.getByText("Simulated replies")).toBeVisible();
  await expect(page.locator(".reply")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByText("Back to plan").click();
  await expect(page.getByText(/Pune · Up to/)).toBeVisible();
});

test("mocked live confirmation waits through disconnection and shows only actual results", async ({ page }) => {
  const id = "30bdc1b7-5525-4134-a7d1-ce8be9f76377";
  const view = {
    task:crypto.randomUUID(), revision:2, ticket:crypto.randomUUID(), expiresAt:new Date(Date.now()+600000).toISOString(),
    area:"Pune",limit:1, questions:["What is the fee?"], disclosures:["Tailor"],
    contacts:[{id:"paper", name:"Fictional tailor", category:"general",area:"Pune",language:"Hindi",
      source:"directory", eligibility:"eligible", masked:"•••• 0101", updatedAt:"2026-12-27T00:00:00Z"}],
    live:true, bolna:true, executionId:null, selected:["paper"], result:null, dispatchState:null,
    canApprove:true, rehearsed:false,
  };
  let starts = 0;
  let reads = 0;
  await page.route("**/api/review", route => route.fulfill({json:view}));
  await page.route("**/api/calls/start", route => {
    starts++;
    expect(route.request().postDataJSON()).toEqual({
      type:"approve-live",confirm:true, task:view.task,revision:2,ticket:view.ticket,
    });
    return route.fulfill({json:{...view,canApprove:false,executionId:id,dispatchState:"submitted"}});
  });
  await page.route("**/api/calls/"+id, route => {
    reads++;
    return route.fulfill({ json:{
      id,status:reads === 1 ? "call-disconnected" : "completed",answers:[],
      summary:null,transcript:reads === 1 ? null : "The fee depends on the fabric.",duration:reads === 1 ? null : 12,
    } });
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Type instead"}).click();
  await page.getByLabel("Your request").fill("Tailor in Pune");
  await page.getByLabel("Continue with request").click();
  await page.getByText("Review contacts").click();
  const button = page.getByRole("button",{name:"Approve & Call My Number"});
  await expect(button).toBeDisabled();
  await page.getByLabel(/I approve one real/).check();
  await button.click();
  await expect(page.getByText(/Waiting for Bolna/)).toBeVisible({timeout:7000});
  await expect(page.getByText("The fee depends on the fabric.")).toBeVisible({timeout:7000});
  await expect(page.getByText(/No usable extraction/)).toBeVisible();
  await expect(page.getByText("Simulated replies")).toHaveCount(0);
  expect({starts,reads}).toEqual({starts:1,reads:2});
  await page.getByText("Back to plan").click();
  await page.getByText("Review contacts").click();
  await expect(page.getByLabel(/I approve one real/)).not.toBeChecked();
  await expect(button).toBeDisabled();
  expect(starts).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a failed plan suggests editable product details and waits for manual confirmation",async({page})=>{
  await page.route("**/api/plan",route=>route.fulfill({status:502}),{times:1});
  await page.goto("/");
  await page.getByRole("button",{name:"Type instead"}).click();
  await page.getByLabel("Your request").fill("Epson ka L3251 printer lena hai Jalgaon mein, kya bhav hai?");
  await page.getByLabel("Continue with request").click();
  await expect(page.getByText(/suggestions from local rules/)).toBeVisible();
  await expect(page.getByLabel("Exact model")).toHaveValue("Epson L3251");
  await expect(page.getByLabel("City or area")).toHaveValue("Jalgaon");
  await expect(page.getByLabel("Goal")).toHaveValue("price");
  await expect(page.getByText("Review contacts")).toHaveCount(0);
  await page.getByText("Save details").click();
  await expect(page.getByText("Review contacts")).toBeEnabled();
});
