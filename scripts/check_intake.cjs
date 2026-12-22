const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { pathToFileURL } = require("node:url");
const { chromium, webkit } = require("playwright");

async function report(page) {
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: "検証結果を保存" }).click();
  const download = await event;
  const text = await readFile(await download.path(), "utf8");
  return { name: download.suggestedFilename(), text, data: JSON.parse(text) };
}

for (const engine of [chromium, webkit]) {
  test(`${engine.name()} keeps identifiers out of intake reports unless requested`, async (t) => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const requests = [];
    page.on("request", (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    await page.goto(pathToFileURL(resolve("experiments/intake.html")).href);
    const image = await page.evaluate(() => document.createElement("canvas").toDataURL());
    const files = [
      { name: "家族の旅行.png", mimeType: "image/png", buffer: Buffer.from(image.split(",")[1], "base64") },
      { name: "private-name.txt", mimeType: "text/plain", buffer: Buffer.from("test") },
    ];
    await page.locator("#files").setInputFiles(files);
    await page.getByRole("button", { name: "確認用画像を抽出" }).click();
    await page.locator("img.frame").waitFor();
    const sizes = await page.locator("#assets article p:first-of-type").allTextContents();
    assert.match(sizes[1], /4 B$/);
    assert.doesNotMatch(await page.locator("#summary").innerText(), /0\.00 MB/);
    const saving = page.waitForEvent("download");
    await page.getByRole("link", { name: "JPEGを保存" }).click();
    const frame = await saving;
    assert.equal(frame.suggestedFilename(), "frame-1-1.jpg");
    const bytes = await readFile(await frame.path());
    assert.equal(bytes.readUInt16BE(0), 0xffd8);
    assert.equal(bytes.includes(files[0].name), false);
    const first = await report(page);
    for (const file of files) assert.equal(first.text.includes(file.name), false);
    assert.equal(first.data.userAgent, null);
    assert.equal(first.data.capturedAt, null);
    assert.deepEqual(first.data.assets.map((item) => item.id), [1, 2]);
    assert.equal(first.data.assets[0].extractedFrames.length, 1);
    assert.equal(first.data.assets[1].status, "failed");
    const include = page.getByRole("checkbox", { name: /ファイル名/ });
    await include.check();
    const privateCopy = await report(page);
    assert.deepEqual(privateCopy.data.assets.map((item) => item.name), files.map((file) => file.name));
    assert.match(privateCopy.name, /private/);
    assert.notEqual(first.name, privateCopy.name);
    assert.ok(privateCopy.data.userAgent && privateCopy.data.capturedAt);
    assert.equal(await include.isChecked(), false);
    await include.check();
    await page.locator("#files").setInputFiles(files[0]);
    assert.equal(await include.isChecked(), false);
    const next = await report(page);
    assert.equal(next.text.includes(files[0].name), false);
    await include.check();
    const tooMany = Array.from({ length: 101 }, (_, index) => ({ ...files[0], name: `${index}.png` }));
    await page.locator("#files").setInputFiles(tooMany);
    assert.equal(await page.locator("#assets article").count(), 1);
    assert.match(await page.locator("#notice").textContent(), /100/);
    assert.equal(await include.isChecked(), false);
    assert.equal((await report(page)).text.includes(files[0].name), false);
    await page.getByRole("button", { name: "素材を外す" }).click();
    assert.ok(await page.locator("#files").evaluate((field) => field === document.activeElement));
    assert.equal(await page.locator("#assets article").count(), 0);
    assert.equal(await include.count(), 0);
    assert.equal(await page.locator("#include-details").isEnabled(), false);
    assert.equal(await page.locator("#download").isVisible(), false);
    assert.deepEqual(requests, []);
  });
}
