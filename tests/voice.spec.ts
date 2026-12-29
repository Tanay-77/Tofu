import { expect, test, type Page } from "@playwright/test";
import { maxBytes, wav } from "../src/domain/speech";

test("hands-free room denies guests, then reaches review without triggering a call", async ({page})=>{
  let allowed=false, calls=0;
  await page.route("**/api/voice-room",route=>allowed ?
    route.fulfill({json:{url:"wss://offline.livekit.cloud",token:"offline"}}) : route.fulfill({status:403}));
  await page.route("**/api/calls/**",route=>{calls++;return route.abort();});
  await page.goto("/");
  await expect(page.getByRole("textbox")).toHaveCount(0);
  const join=page.getByRole("button",{name:"Talk to Tofu"});
  await page.screenshot({path:test.info().outputPath("home.png")});
  await join.click();
  await expect(page.getByText("Sign in through Test Call Setup first.")).toBeVisible();
  allowed=true;
  await join.click();
  await expect(page.locator("body")).toHaveAttribute("data-mic","running");
  function say(payload:string) {
    return page.evaluate(payload=>(window as unknown as {mockTurn:(input:{callerIdentity:string;payload:string})=>Promise<string>})
      .mockTurn({callerIdentity:"agent",payload}),payload);
  }
  const greeting="Namaste, I'm Tofu. What can I help you with?";
  await page.evaluate(()=>Reflect.get(window,"setMockSpeech")(false));
  expect(await page.evaluate(payload=>Reflect.get(window,"mockReady")({callerIdentity:"agent",payload}),greeting)).toBe("ready");
  await expect(page.getByText("Tofu is speaking")).toHaveCount(0);
  await expect(page.getByText(greeting)).toHaveCount(0);
  await page.evaluate(()=>Reflect.get(window,"setMockSpeech")(true));
  await expect(page.getByText(greeting)).toBeVisible();
  expect(await say(greeting)).toBe("");
  expect(await say("Hello Tofu, what can you do?")).toContain("opening hours");
  expect(await say("Hello Tofu, what can you do?")).toBe("");
  const portrait = page.getByRole("dialog").locator(".voice-portrait");
  await expect(portrait).toHaveAttribute("data-state","speaking");
  await expect(page.getByText("Tofu is speaking")).toBeVisible();
  await page.screenshot({path:test.info().outputPath("talk.png")});
  await page.evaluate(()=>Reflect.get(window,"pauseMockSpeaker")());
  const speaker=page.getByRole("button",{name:"Enable speaker"});
  await speaker.click();
  await expect(speaker).toHaveCount(0);
  await expect(portrait).toHaveAttribute("data-state","speaking");
  await page.evaluate(() => Reflect.get(window,"interruptMock")());
  await expect(portrait).toHaveAttribute("data-state","listening");
  const response = await page.evaluate(()=>Reflect.get(window,"adaptiveTurn")({
    callerIdentity:"agent",payload:JSON.stringify({text:"Rob kon hai?",language:"en-IN"}),
  }));
  expect(JSON.parse(response)).toEqual({language:"hi-IN",speech:"आप किस Rob की बात कर रहे हैं?"});
  await expect(page.getByText("आप किस Rob की बात कर रहे हैं?")).toHaveAttribute("lang","hi-IN");
  const switchReply = await page.evaluate(()=>Reflect.get(window,"adaptiveTurn")({
    callerIdentity:"agent",payload:JSON.stringify({text:"Kya hum Hindi mein baat kar sakte hain?",language:"en-IN"}),
  }));
  expect(JSON.parse(switchReply)).toMatchObject({language:"hi-IN",speech:expect.stringContaining("हाँ, बिल्कुल!")});
  await expect(page.getByText(/Still listening/)).toHaveCount(0);
  await page.route("**/api/plan",route=>route.fulfill({status:503,json:{reason:"access"}}),{times:1});
  await say("Mujhe gym join karni hai.");
  await expect(page.getByRole("alert")).toContainText("Sarvam denied chat access");
  await expect(page.locator("body")).toHaveAttribute("data-mic","running");
  await say("stop");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-mic","stopped");
  await join.click();
  await expect(page.locator("body")).toHaveAttribute("data-mic","running");
  await page.route("**/api/plan",route=>route.fulfill({status:502}),{times:1});
  expect(await say("Find a printer")).toContain("say it again");
  const reviewButton=page.getByRole("button",{name:"Review enquiry",exact:true});
  await expect(reviewButton).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-mic","running");
  const request="I want to buy an Epson printer L5321 in Jalgaon.";
  expect(await say(request)).toContain("Epson L5321 in Jalgaon");
  await expect(reviewButton).toBeVisible();
  expect(await say("Actually in Pune")).toContain("Pune");
  const review=page.waitForRequest("**/api/review");
  await say("हाँ।");
  expect((await review).postDataJSON().brief).toMatchObject({area:"Pune",originalRequest:request});
  await expect(page.locator("body")).toHaveAttribute("data-mic","stopped");
  await expect(page.locator("body")).toHaveAttribute("data-room","closed");
  expect(calls).toBe(0);
});

async function microphone(page: Page, denied = false) {
  await page.addInitScript((denied) => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: async () => {
      if (denied) throw new DOMException("denied", "NotAllowedError");
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const target = context.createMediaStreamDestination();
      oscillator.connect(target);
      oscillator.start();
      await context.resume();
      Object.assign(window, { testTrack: target.stream.getAudioTracks()[0] });
      return target.stream;
    } });
  }, denied);
  await page.goto("/");
  await page.getByRole("button",{name:"Type instead"}).click();
  await expect(page.getByRole("button", { name:"Microphone" })).toBeEnabled();
}

test("denied microphone keeps the typed request and offers a fallback", async ({ page }) => {
  await microphone(page, true);
  const input = page.getByLabel("Your request");
  await input.fill("Tailor in Pune");
  await page.getByRole("button", { name:"Microphone" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("denied");
  await expect(input).toHaveValue("Tailor in Pune");
  await expect(input).toBeEnabled();
});

test("meter, cancel, stop, track cleanup and transcript review are independent of approval", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", request => {
    if (request.method() === "POST") posts.push(new URL(request.url()).pathname);
  });
  await microphone(page);
  const state = () => page.evaluate(() => (window as Window & { testTrack?: MediaStreamTrack }).testTrack?.readyState);
  await page.getByRole("button",{name:"Language settings"}).click();
  await page.getByLabel("Business conversation language").selectOption({ label:"मराठी" });
  await page.getByLabel("Spoken language").selectOption("hi-IN");
  await page.getByRole("button",{name:"Done"}).click();
  const height = await page.locator(".composer").evaluate(el=>el.clientHeight);
  await page.getByRole("button",{name:"Microphone"}).click();
  await expect(page.getByRole("meter")).toHaveJSProperty("value", 1);
  await expect(page.getByText(/^0:0[1-9]$/)).toBeVisible();
  expect(await page.locator(".composer").evaluate(el=>el.clientHeight)).toBeLessThanOrEqual(height);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button",{name:"Cancel recording"}).click();
  expect(await state()).toBe("ended");
  expect(posts).toEqual([]);
  await page.getByRole("button", { name:"Microphone" }).click();
  await expect(page.getByRole("meter")).toHaveJSProperty("value", 1);
  await page.getByRole("button",{name:"Stop and transcribe"}).click();
  await expect(page.getByLabel("Your request")).toHaveValue("Epson L3250 in Jalgaon");
  expect(await state()).toBe("ended");
  expect(posts).toEqual(["/api/speech"]);
  await page.getByLabel("Your request").fill("Epson L3250 in Pune");
  await page.getByLabel("Continue with request").click();
  await expect(page.getByText(/Business conversation in मराठी · Summary in English/)).toBeVisible();
  await expect(page.getByText(/Pune · Up to/)).toBeVisible();
  expect(posts).toEqual(["/api/speech","/api/plan"]);
});

test("speech route requires a same-origin session and rejects unsafe audio", async ({ page, request, baseURL }) => {
  const headers = { Origin: baseURL!, "Sec-Fetch-Site":"same-origin", "Content-Type":"audio/wav",
    "X-Spoken-Language":"hi-IN", "X-Transcription":"mock" };
  const data = Buffer.from(wav(new Int16Array([55,99])));
  expect((await request.post("/api/speech", { headers, data })).status()).toBe(403);
  const result = await request.get("/api/speech", { headers });
  expect(await result.json()).toEqual({ transcription:true, synthesis:false, simulatedTranscript:true });
  for (const [type, body, status] of [
    ["audio/webm", data, 415], ["audio/wav", Buffer.alloc(0), 400],
    ["audio/wav", Buffer.from("fake audio"), 400], ["audio/wav", Buffer.alloc(maxBytes+1), 413],
    ["application/json", Buffer.from('{"approved":false,"text":"hello","language":"en-IN"}'),400],
  ] as const) {
    expect((await request.post("/api/speech", { headers:{ ...headers, "Content-Type":type }, data:body })).status()).toBe(status);
  }
  expect((await request.post("/api/speech", { headers:{ ...headers, Origin:"https://other.invalid" }, data })).status()).toBe(403);
  await page.route("**/api/speech", route => route.fulfill({ status:503 }));
  await page.goto("/");
  await page.getByRole("button",{name:"Type instead"}).click();
  await expect(page.getByLabel("Microphone", { exact:true })).toBeDisabled();
  await expect(page.getByLabel("Your request")).toBeEditable();
});

test("only approved localized text goes to playback, and leaving results stops it", async ({ page }) => {
  const sent: unknown[] = [];
  await page.route("**/api/speech", route => {
    if (route.request().method() === "GET") return route.fulfill({
      json:{ transcription:false, synthesis:true, simulatedTranscript:false },
    });
    sent.push(route.request().postDataJSON());
    return route.fulfill({ contentType:"audio/wav", body:Buffer.from(wav(new Int16Array(160000).fill(100))) });
  });
  await page.addInitScript(() => {
    const pause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause = function () {
      document.body.dataset.stopped = "yes";
      pause.call(this);
    };
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Type instead"}).click();
  await page.getByLabel("Your request").fill("Tailor in Pune");
  await page.getByLabel("Continue with request").click();
  await page.getByText("Review contacts").click();
  await page.getByText("Run simulation").click();
  const button = page.getByRole("button", {name:"Listen to summary"});
  await expect(button).toBeDisabled();
  await page.getByLabel("Send only this summary").check();
  await page.getByLabel("Summary language").selectOption("mr-IN");
  await expect(button).toBeDisabled();
  expect(sent).toEqual([]);
  await page.getByLabel("Send only this summary").check();
  const summary = await page.locator("p[lang=mr-IN]").innerText();
  await button.click();
  await expect(page.getByText("Stop playback")).toBeVisible();
  await expect.poll(() => sent).toEqual([{ approved:true, language:"mr-IN", text:summary }]);
  await page.getByText("Back to plan").click();
  await expect(page.locator("body")).toHaveAttribute("data-stopped","yes");
});


test("Hindi readback, spoken area and confirmation lead only to explicit Marathi call review",async({page})=>{
  const heard:string[]=[];
  const replies=["Epson L3251 price","Jalgaon","हाँ।"];
  let calls=0;
  let reviewCount=0;
  const audio=Buffer.from(wav(new Int16Array(3200).fill(120)));
  await page.route("**/api/speech",async route=>{
    const req=route.request();
    if(req.method()==="GET") return route.fulfill({json:{transcription:true,synthesis:true,simulatedTranscript:false}});
    if(req.headers()["content-type"]==="audio/wav"){
      expect(req.headers()["x-spoken-language"]).toBe("hi-IN");
      return route.fulfill({json:{transcript:replies.shift(),simulated:false}});
    }
    const body=req.postDataJSON();
    expect(body.language).toBe("hi-IN");
    expect(body.approved).toBe(true);
    heard.push(body.text);
    return route.fulfill({contentType:"audio/wav",body:audio});
  });
  await page.route("**/api/calls/**",route=>{calls++;return route.abort();});
  await page.route("**/api/review",route=>{
    reviewCount++;
    const {brief}=route.request().postDataJSON();
    expect(brief.businessLanguage).toBe("मराठी");
    expect(brief.area).toBe("Jalgaon");
    return route.fulfill({json:{
      task:crypto.randomUUID(),revision:1,ticket:crypto.randomUUID(),expiresAt:new Date(Date.now()+600000).toISOString(),
      area:"Jalgaon",limit:1,questions:["Epson L3251 उपलब्ध आहे का?"],disclosures:["Epson L3251"],
      contacts:[{id:"paper",name:"Test phone",category:"product",area:"Jalgaon",language:"Marathi",
        source:"directory",eligibility:"eligible",masked:"•••• 0101",updatedAt:"2026-12-27T00:00:00Z"}],
      live:true,bolna:true,executionId:null,selected:["paper"],result:null,dispatchState:null,canApprove:true,rehearsed:false,
    }});
  });
  await microphone(page);
  await page.getByRole("button",{name:"Language settings"}).click();
  await page.getByLabel("Spoken language").selectOption("hi-IN");
  await page.getByLabel("Business conversation language").selectOption({label:"मराठी"});
  await page.getByRole("button",{name:"Done"}).click();
  async function say(name:string){
    await page.getByRole("button",{name,exact:true}).click();
    await expect(page.getByRole("meter")).toHaveJSProperty("value",1);
    await page.getByRole("button",{name:"Stop and transcribe"}).click();
  }
  await say("Microphone");
  await expect(page.getByLabel("Your request")).toHaveValue("Epson L3251 price");
  await page.getByLabel("Continue with request").click();
  await expect.poll(()=>heard.length).toBe(1);
  expect(heard[0]).toContain("किस शहर");
  expect(heard[0]).toContain("Epson L3251");
  await say("Speak reply");
  await expect(page.getByLabel("Your reply")).toHaveValue("Jalgaon");
  await page.getByLabel("Send reply").click();
  await expect.poll(()=>heard.length).toBe(2);
  expect(heard[1]).toContain("Jalgaon");
  expect(heard[1]).toContain("क्या मैंने सही समझा");
  expect(reviewCount).toBe(0);
  await say("Speak reply");
  await expect(page.getByRole("button",{name:/एक असली कॉल/})).toBeEnabled();
  expect(reviewCount).toBe(1);
  expect(calls).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
