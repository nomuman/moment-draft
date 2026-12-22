const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { once } = require("node:events");
const { mkdtempSync, rmSync } = require("node:fs");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { chromium, webkit } = require("playwright");

async function startService(t) {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  const origin = `http://127.0.0.1:${port}`;
  await new Promise((resolve) => socket.close(resolve));
  const dir = mkdtempSync(join(tmpdir(), "moment-editor-"));
  let child, ended;
  t.after(async () => {
    if (child) {
      child.kill("SIGTERM");
      await ended;
    }
    rmSync(dir, { recursive: true, force: true });
  });
  const clip = join(dir, "clip.mp4");
  execFileSync(process.env.MOMENT_FFMPEG || "ffmpeg", [
    "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=160x90:r=30:d=8",
    "-c:v", "libx264", "-threads", "2", clip,
  ]);
  child = spawn("python", ["-m", "moment_draft"], {
    stdio: ["ignore", "pipe", "inherit"],
    env: {
      ...process.env, MOMENT_DATA_DIR: join(dir, "data"), MOMENT_HOST: "127.0.0.1",
      MOMENT_ORIGIN: origin, MOMENT_PORT: port, MOMENT_PUBLIC_TRIAL: "0",
      MOMENT_CONTAINER_LOCAL: "0", MOMENT_TRUSTED_PROXY: "", MOMENT_RETENTION_DAYS: "2",
    },
  });
  ended = once(child, "exit");
  const [line] = await Promise.race([once(child.stdout, "data"), ended]);
  assert.equal(String(line).trim(), `moment draft ${origin}`);
  return { origin, clip, dir };
}

for (const engine of [chromium, webkit]) {
  test(`${engine.name()}: the trial form distinguishes a wait from an incorrect code`, async (t) => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
    const root = "http://127.0.0.1/";
    await page.route("**/*", (route) => route.abort());
    for (const suffix of ["html", "js", "css"]) {
      const file = `admission.${suffix}`;
      await page.route(root + (suffix === "html" ? "" : "static/" + file),
        (route) => route.fulfill({ path: "moment_draft/static/" + file }));
    }
    await page.route(root + "api/admission", (route) => route.fulfill({
      status: 429, headers: { "Retry-After": "30" }, json: {},
    }));
    await page.goto(root);
    const input = page.getByLabel("アクセスコード");
    const submit = page.getByRole("button", { name: "開く" });
    await input.fill("sample");
    await submit.click();
    await page.getByText(/30秒/).waitFor({ timeout: 2500 });
    assert.equal(await input.getAttribute("aria-invalid"), null);
    assert.ok(await submit.isEnabled());
    await page.route(root + "api/admission", (route) => route.fulfill({ status: 401, json: {} }));
    await submit.click();
    await page.locator("#code[aria-invalid=true]").waitFor({ timeout: 2500 });
    assert.ok(await input.evaluate((field) => field === document.activeElement));
    assert.ok(await input.evaluate((field) => field.getBoundingClientRect().right <= innerWidth));
    assert.ok(await submit.isEnabled());
  });

  test(`${engine.name()}: local review, two edits and download`, async (t) => {
    const { origin, clip, dir } = await startService(t);
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const writes = [], errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (!["GET", "HEAD"].includes(request.method())) writes.push(request.method());
    });
    await page.goto(origin);
    const ready = () => page.locator("#files:enabled").waitFor({ state: "attached" });
    await ready();
    const privacy = page.locator("#privacy");
    const retention = page.locator("#expiry");
    assert.ok(await privacy.isHidden());
    assert.ok(await retention.isHidden());
    assert.match(await page.locator("#local-check").innerText(), /送信されません/);
    assert.ok(await page.locator("#formats").isHidden());
    await page.getByText("対応形式と上限", { exact: true }).press("Enter");
    assert.match(await page.locator("#formats").innerText(), /SDR/);
    assert.match(await page.locator("#limits").innerText(), /100点/);
    await page.locator("#files").setInputFiles(clip);
    await page.locator("#staged li").waitFor();
    assert.ok(await privacy.isVisible());
    assert.match(await privacy.innerText(), /撮影場所/);
    assert.ok(await retention.isVisible());
    assert.match(await retention.innerText(), /2日間/);
    await page.locator('a[href="#storage-title"]').click();
    assert.equal(await page.evaluate(() => document.activeElement.id), "storage-title");
    assert.deepEqual(writes, []);
    await page.locator("#clear").click();
    assert.ok(await privacy.isHidden());
    assert.ok(await retention.isHidden());
    await page.locator("#files").setInputFiles(clip);
    await page.locator("#send").waitFor();
    assert.deepEqual(writes, []);
    await page.locator("#send").click();
    const link = page.locator("#download");
    await link.waitFor({ timeout: 90000 });
    assert.ok(await privacy.isHidden());
    assert.ok(await retention.isVisible());
    assert.match(await retention.innerText(), /まで/);
    assert.equal(writes.filter((method) => method === "PUT").length, 1);
    const trims = page.locator(".trim");
    const start = trims.first().locator("input").first();
    const end = trims.last().locator("input").last();
    const saveFirst = trims.first().getByRole("button", { name: /保存/ });
    const saveLast = trims.last().getByRole("button", { name: /保存/ });
    const priorWrites = writes.length;
    assert.equal(await trims.first().locator(".save-trim").isDisabled(), true);
    assert.ok(await saveFirst.isHidden());
    await page.locator('a[href="#editor-title"]').click();
    await start.fill("1");
    await end.fill("7.5");
    assert.ok(await link.isHidden());
    assert.ok(await page.locator("#pending-edit").isVisible());
    await page.locator("#pending-edit").click();
    assert.ok(await start.evaluate((field) => document.activeElement === field));
    await trims.first().getByRole("button", { name: /戻す/ }).click();
    assert.equal(Number(await start.inputValue()), 0);
    assert.equal(Number(await end.inputValue()), 7.5);
    assert.equal(await trims.first().locator(".save-trim").isDisabled(), true);
    assert.ok(await saveFirst.isHidden());
    assert.equal(await page.locator("#music").isDisabled(), true);
    await end.fill("8");
    assert.equal(await page.locator("#music").isDisabled(), false);
    assert.equal(writes.length, priorWrites);
    assert.ok(await link.isVisible());
    assert.equal(await page.locator("#pending-edit").isVisible(), false);
    await start.fill("-0.01");
    await saveFirst.click();
    assert.match(await trims.first().locator(".problem").innerText(), /秒/);
    assert.equal(writes.length, priorWrites);
    await start.fill("1");
    await end.fill("7.5");
    await saveFirst.click();
    await ready();
    assert.equal(Number(await end.inputValue()), 7.5);
    assert.ok(await link.isHidden());
    assert.ok(await page.locator("#render").isDisabled());
    await saveLast.click();
    await ready();
    await page.reload();
    await ready();
    assert.equal(Number(await start.inputValue()), 1);
    assert.equal(Number(await end.inputValue()), 7.5);
    assert.equal(await page.locator("#render").isEnabled(), true);
    await page.locator("#render").click();
    await link.waitFor({ timeout: 90000 });
    assert.ok(await privacy.isHidden());
    assert.ok(await retention.isVisible());
    assert.match(await retention.innerText(), /まで/);
    const pending = page.waitForEvent("download");
    await link.click();
    const output = join(dir, "download.mp4");
    await (await pending).saveAs(output);
    execFileSync("python", ["-c", [
      "import sys",
      "from pathlib import Path",
      "from moment_draft.media import verify_output",
      "verify_output(Path(sys.argv[1]), 195, lambda: True)",
    ].join("\n"), output]);
    const first = page.locator(".scene").first();
    const include = first.getByRole("checkbox");
    await include.focus();
    await page.keyboard.press("Space");
    await ready();
    assert.ok(await first.evaluate((row) => row.classList.contains("excluded")));
    assert.ok(await include.evaluate((box) => document.activeElement === box));
    assert.equal(await page.locator("#duration").textContent(), "1場面 · 1.5秒");
    await page.keyboard.press("Space");
    await ready();
    assert.ok(await include.isChecked());
    const choices = first.getByRole("combobox");
    await choices.selectOption({ index: 1 });
    await ready();
    assert.ok(await choices.evaluate((select) => document.activeElement === select));
    assert.equal(await choices.inputValue(), "");
    assert.deepEqual(errors, []);
  });
}
