import { chromium } from "playwright-core";

const BASE = process.env.E2E_URL ?? "http://localhost:4000";
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const PICTURE = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const lendShare = (picture) => {
  const give = (detail) => window.dispatchEvent(new CustomEvent("toolsappshared", { detail }));
  window.ReactNativeWebView = {
    postMessage: (message) => {
      if (JSON.parse(message).type !== "tools-app-share-ready") return;
      give({ kind: "text", text: "from the other app" });
      give({ kind: "file", name: "picture.png", mime: "image/png" });
      window.finishShare = () => {
        give({ kind: "chunk", base64: picture });
        give({ kind: "end" });
      };
    },
  };
};

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome", headless: true });

const expect = (label, right, seen) => {
  if (!right) throw new Error(`${label}: ${JSON.stringify(seen)}`);
  console.log(`ok   ${label}`);
};

try {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.addInitScript(() => localStorage.setItem("parrot.installNudge", "1"));
  await page.addInitScript(lendShare, PICTURE);
  await page.goto(`${BASE}/auth/dev?email=iris.e2e@example.com&client=web`);
  await page.getByTestId("join-voice").waitFor();

  let shares = 0;
  const share = async () => {
    shares += 1;
    await page.evaluate((mark) => {
      window.location.hash = mark;
    }, shares === 1 ? "#share" : `#share=${shares}`);
    await page.getByTestId("share-picker").waitFor();
  };
  const talks = page.locator("[data-testid^=share-to-]");

  await share();
  expect("no conversation can be chosen while the file arrives", await talks.first().isDisabled());
  await page.evaluate(() => window.finishShare());
  await talks.nth(1).tap();
  await page.getByTestId("share-picker").waitFor({ state: "detached" });
  const composer = page.getByTestId("composer");
  await page.locator("[data-testid=attachment-pending].done").waitFor();
  expect("the text waits in the composer", (await composer.inputValue()) === "from the other app", await composer.inputValue());
  expect("nothing was sent by itself", (await page.locator(".messages").getByText("from the other app").count()) === 0);
  await composer.press("Enter");
  await page.locator(".messages").getByText("from the other app").waitFor();
  await page.getByTestId("message-image").waitFor();
  console.log("ok   the message goes out with the picture");

  await share();
  await page.evaluate(() => window.finishShare());
  await talks.first().tap();
  await page.locator("[data-testid=attachment-pending].done").waitFor();
  console.log("ok   the talk of the room takes it too");

  await share();
  await page.evaluate(() => window.finishShare());
  await page.getByRole("button", { name: "Cancelar" }).tap();
  await page.getByTestId("share-picker").waitFor({ state: "detached" });
  console.log("ok   the person can give up");

  await share();
  await page.getByRole("button", { name: "Cancelar" }).tap();
  await page.getByTestId("share-picker").waitFor({ state: "detached" });
  await page.evaluate(() => window.finishShare());
  await page.waitForTimeout(300);
  expect("giving up while the file arrives does not open the question again", (await page.getByTestId("share-picker").count()) === 0);
  expect("the address keeps no mark of the share", (await page.evaluate(() => window.location.hash)) === "");
} finally {
  await browser.close();
}
