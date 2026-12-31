import { chromium } from "playwright-core";

const BASE = process.env.E2E_URL ?? "http://localhost:4000";
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ["microphone"] };
const BAR_FOOT = 83;

const lendBar = (foot) => {
  const asked = [];
  window.barAsked = asked;
  window.barRefused = [];
  const cover = (height) => document.documentElement.style.setProperty("--tools-app-foot", `${height}px`);
  window.toolsAppBar = {
    version: 2,
    show: (bar) => {
      if (!bar.active || !bar.action) {
        window.barRefused.push(bar);
        return;
      }
      asked.push(bar);
      cover(foot);
    },
    hide: () => {
      asked.push(null);
      cover(34);
    },
  };
  window.touchBar = (id) => {
    const drawn = asked.at(-1);
    if (drawn.items.some((item) => item.id === id)) asked.push({ ...drawn, active: id });
    window.dispatchEvent(new CustomEvent("toolsappbar", { detail: id }));
  };
};

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome", headless: true, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });

const open = async (name, withBar) => {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.addInitScript(() => localStorage.setItem("parrot.installNudge", "1"));
  if (withBar) await page.addInitScript(lendBar, BAR_FOOT);
  await page.goto(`${BASE}/auth/dev?email=${name}.e2e@example.com&client=web`);
  await page.getByTestId("join-voice").waitFor();
  return page;
};

const expectBar = async (page, label, wanted) => {
  const drawn = (bar) => bar && `${bar.items.map((item) => (item.id === bar.active ? `[${item.id}]` : item.id)).join(" ")} (${bar.action.id})`;
  let last;
  for (let attempt = 0; attempt < 50; attempt++) {
    last = drawn(await page.evaluate(() => window.barAsked.at(-1) ?? null));
    if (last === wanted) return console.log(`ok   ${label}: ${wanted ?? "hidden"}`);
    await page.waitForTimeout(100);
  }
  throw new Error(`${label}: expected ${wanted}, got ${last}`);
};

const expect = (label, right, seen) => {
  if (!right) throw new Error(`${label}: ${JSON.stringify(seen)}`);
  console.log(`ok   ${label}`);
};

const closeSearch = async (page) => {
  await page.locator("[data-testid=quick-switcher-input]:focus").waitFor();
  await page.keyboard.press("Escape");
};

const selectionOf = (page, selector) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).webkitUserSelect);

try {
  const [app, web] = await Promise.all([open("nara", true), open("otto", false)]);

  await expectBar(app, "outside the room", "[room] talks (search)");
  expect("the page draws no bar of its own", (await app.locator(".glass-box").count()) === 0);
  const button = await app.getByTestId("join-voice").boundingBox();
  expect("the button to join is above the bar", button.y + button.height <= 844 - BAR_FOOT, button);

  await app.evaluate(() => window.touchBar("talks"));
  await expectBar(app, "in the talks", "room [talks] (search)");
  await app.evaluate(() => window.touchBar("search"));
  await expectBar(app, "with the search open", null);
  await closeSearch(app);
  await expectBar(app, "after the search", "room [talks] (search)");
  await app.locator("[data-testid^=channel-]").first().click();
  await expectBar(app, "with a channel open", null);
  await app.locator(".composer textarea").fill("text to copy");
  await app.keyboard.press("Enter");
  await app.locator(".message-body > p").first().waitFor();
  expect("the text of a message can be copied", (await selectionOf(app, ".message-body > p")) === "text");
  expect("the field takes the cursor", (await selectionOf(app, ".composer textarea")) === "text");
  expect("the title of a channel is not selected", (await selectionOf(app, ".rv-text-head h1")) !== "text");
  expect("the name in a message is not selected", (await selectionOf(app, ".message-meta strong")) !== "text");
  await app.getByTestId("text-back").click();
  await expectBar(app, "back in the talks", "room [talks] (search)");
  await app.evaluate(() => window.touchBar("room"));
  await expectBar(app, "back in the room", "[room] talks (search)");

  await app.getByTestId("join-voice").click();
  await expectBar(app, "inside the room", "[room] talks more (search)");
  const mic = app.getByTestId("toggle-mic");
  await app.locator("[data-testid=toggle-mic].on").waitFor();
  const micBox = await mic.boundingBox();
  expect("the microphone takes the place of the button to join", micBox.y === button.y && micBox.height === button.height && micBox.width === button.width, { button, micBox });
  await app.evaluate(() => window.touchBar("search"));
  await expectBar(app, "with the search open inside the room", null);
  await closeSearch(app);
  await expectBar(app, "after the search inside the room", "[room] talks more (search)");
  expect("the round button leaves the microphone as it was", (await mic.textContent()) === "Desligar o microfone");
  await mic.tap();
  await app.locator("[data-testid=toggle-mic].off").waitFor();
  expect("the page turns the microphone off", (await mic.textContent()) === "Ligar o microfone");
  await app.evaluate(() => window.touchBar("talks"));
  await expectBar(app, "in the talks during the call", "room [talks] more (search)");
  expect("the call above the talks has the only microphone", (await app.locator(".rv-call-now [data-testid=toggle-mic]").count()) === 1 && (await mic.count()) === 1);
  await app.evaluate(() => window.touchBar("room"));
  await expectBar(app, "back in the room during the call", "[room] talks more (search)");
  await app.evaluate(() => window.touchBar("more"));
  await expectBar(app, "with More open", null);
  await app.touchscreen.tap(195, 60);
  await expectBar(app, "after More", "[room] talks more (search)");
  await app.getByTestId("last-message").click();
  await expectBar(app, "with the talk of the room open", null);
  await app.getByTestId("side-close").click();
  await expectBar(app, "after the talk of the room", "[room] talks more (search)");
  await app.getByTestId("leave-voice").click();
  await expectBar(app, "after leaving the room", "[room] talks (search)");
  const refused = await app.evaluate(() => window.barRefused);
  expect("the app refused no bar", refused.length === 0, refused);

  const places = () => web.locator(".glass-bar-row [data-testid^=tab-]").evaluateAll((all) => all.map((one) => (one.ariaCurrent === "page" ? `[${one.dataset.testid.slice(4)}]` : one.dataset.testid.slice(4))).join(" "));
  const expectPlaces = async (label, wanted) => {
    for (let attempt = 0; attempt < 50 && (await places()) !== wanted; attempt++) await web.waitForTimeout(100);
    expect(`${label}: ${wanted}`, (await places()) === wanted, await places());
  };
  const lensRests = async (id) => {
    const boxes = () => web.evaluate((place) => [".glass-bar-lens", `[data-testid=tab-${place}]`].map((selector) => document.querySelector(selector).getBoundingClientRect().x), id);
    for (let attempt = 0; attempt < 30; attempt++) {
      const [lens, place] = await boxes();
      if (Math.abs(lens - place) < 1) return console.log(`ok   the lens rests on ${id}`);
      await web.waitForTimeout(100);
    }
    throw new Error(`the lens is not on ${id}: ${await boxes()}`);
  };
  const middleOf = async (id) => {
    const { x, y, width, height } = await web.getByTestId(id).boundingBox();
    return [x + width / 2, y + height / 2];
  };
  await expectPlaces("without the app the page draws the same places", "[room] talks");
  await lensRests("room");
  const join = await web.getByTestId("join-voice").boundingBox();
  const drawnBar = await web.locator(".glass-bar").boundingBox();
  expect("the button to join is above the bar of the page", join.y + join.height <= drawnBar.y && drawnBar.y + drawnBar.height <= 844, { join, drawnBar });
  await web.mouse.move(...(await middleOf("tab-room")));
  await web.mouse.down();
  await web.mouse.move(...(await middleOf("tab-talks")), { steps: 8 });
  expect("the lens rises under the finger", await web.locator(".glass-bar-lens[data-up]").isVisible());
  await web.mouse.up();
  await expectPlaces("a drag chooses the talks", "room [talks]");
  await lensRests("talks");
  await web.getByTestId("tab-room").tap();
  await expectPlaces("a tap goes back to the room", "[room] talks");
  await web.getByTestId("tab-talks").focus();
  await web.keyboard.press("Enter");
  await expectPlaces("the keyboard chooses too", "room [talks]");
  await web.getByTestId("tab-room").tap();
  await web.getByTestId("bar-search").tap();
  await closeSearch(web);
  await web.locator("[role=dialog]").waitFor({ state: "detached" });
  await web.getByTestId("join-voice").tap();
  await web.getByTestId("toggle-mic").waitFor();
  await expectPlaces("inside the room More comes in", "[room] talks more");
  const pageMic = await web.getByTestId("toggle-mic").boundingBox();
  expect("the microphone takes the place of the button to join in the page too", pageMic.y === join.y && pageMic.width === join.width, { join, pageMic });
  await web.getByTestId("tab-more").tap();
  await web.getByTestId("more-menu").waitFor();
  await lensRests("more");
  const micUnderMore = await web.getByTestId("toggle-mic").boundingBox();
  expect("nothing moves behind More", micUnderMore.y === pageMic.y, { pageMic, micUnderMore });
  expect("the tap that opens More chooses nothing inside it", (await web.locator(".rv-more.panel-list").count()) === 1);
  await web.touchscreen.tap(195, 60);
  await web.getByTestId("more-menu").waitFor({ state: "detached" });
  await lensRests("room");
} finally {
  await browser.close();
}
