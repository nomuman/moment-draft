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
    await page.locator("#files").setInputFiles(clip);
    await page.locator("#staged li").waitFor();
    assert.match(await page.locator("#expiry").innerText(), /2日間/);
    await page.locator("#clear").click();
    await page.locator("#files").setInputFiles(clip);
    await page.locator("#send").waitFor();
    assert.deepEqual(writes, []);
    await page.locator("#send").click();
    const link = page.locator("#download");
    await link.waitFor({ timeout: 90000 });
    assert.equal(writes.filter((method) => method === "PUT").length, 1);
    const trims = page.locator(".trim");
    const start = trims.first().locator("input").first();
    const end = trims.last().locator("input").last();
    await start.fill("1");
    await end.fill("7.5");
    await trims.first().locator("button").click();
    await ready();
    assert.equal(Number(await end.inputValue()), 7.5);
    assert.ok(await link.isHidden());
    assert.ok(await page.locator("#render").isDisabled());
    await trims.last().locator("button").click();
    await ready();
    await page.reload();
    await ready();
    assert.equal(Number(await start.inputValue()), 1);
    assert.equal(Number(await end.inputValue()), 7.5);
    await page.locator("#render").click();
    await link.waitFor({ timeout: 90000 });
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
    assert.deepEqual(errors, []);
  });
}
