const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../moment_draft/static/app.js"), "utf8");
const apiSource = source.slice(source.indexOf("async function api("), source.indexOf("function path("));

function client(response) {
  const context = vm.createContext({ fetch: async () => response, Blob, session: { csrf: "test" } });
  vm.runInContext(apiSource, context);
  return context.api;
}

for (const status of [413, 502]) {
  test(`non-JSON HTTP ${status} retains status without reading the server body`, async () => {
    let cancelled = false;
    const api = client({
      ok: false,
      status,
      headers: new Headers({ "Content-Type": "text/html" }),
      json: () => { throw new Error("private server details"); },
      body: { cancel: async () => { cancelled = true; } },
    });
    await assert.rejects(api("/api/projects"), (error) => {
      assert.equal(error.status, status);
      assert.ok(error.message.includes("処理を完了できませんでした"));
      assert.ok(!error.message.includes("private server details"));
      return true;
    });
    assert.ok(cancelled);
  });
}

test("JSON API errors preserve the message and HTTP status", async () => {
  const api = client(new Response(JSON.stringify({ error: "画面を更新してください。" }), {
    status: 409, headers: { "Content-Type": "application/json" },
  }));
  await assert.rejects(api("/api/projects"), (error) => {
    assert.equal(error.message, "画面を更新してください。");
    assert.equal(error.status, 409);
    return true;
  });
});

test("malformed JSON errors retain the HTTP status", async () => {
  const api = client(new Response("private server details", {
    status: 503, headers: { "Content-Type": "application/json" },
  }));
  await assert.rejects(api("/api/projects"), (error) => {
    assert.equal(error.status, 503);
    assert.ok(!error.message.includes("private server details"));
    return true;
  });
});

test("successful JSON responses remain available to callers", async () => {
  const api = client(new Response(JSON.stringify({ offset: 8388608 }), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  }));
  assert.equal((await api("/api/projects")).offset, 8388608);
});

function clientRules() {
  const context = vm.createContext({});
  vm.runInContext(source.slice(0, source.indexOf("async function api(")), context);
  return context;
}

const limits = { max_assets: 2, asset_bytes: 8, project_bytes: 12 };
const clip = { name: "clip.mov", size: 6, type: "video/quicktime" };

test("each original resumes at most one incomplete asset, even with matching names and sizes", () => {
  const { planUploads } = clientRules();
  const first = { ...clip, state: "receiving", id: "one" };
  const items = planUploads([clip, { ...clip }], [first], limits);
  assert.equal(items.length, 2);
  assert.equal(items[0].resume, first);
  assert.equal(items[1].resume, undefined);
  assert.notEqual(items[0].file, items[1].file);
});

test("reserved space counts once on resume and complete assets still occupy slots", () => {
  const { planUploads } = clientRules();
  const assets = [{ ...clip, state: "ready" }, { ...clip, state: "receiving" }];
  assert.equal(planUploads([clip], assets, limits)[0].resume, assets[1]);
  assert.throws(() => planUploads([clip, clip], assets, limits), /2点/);
  assert.throws(() => planUploads([{ ...clip, size: 7 }], [assets[0]], limits), /12 B/);
});

test("unsupported files, empty inputs, invalid names and oversized files are declined before sending", () => {
  const { planUploads } = clientRules();
  for (const override of [{ name: "notes.txt", type: "text/plain" }, { size: 0 }, { name: "a\nb.mp4" }, { size: 9 }]) {
    assert.throws(() => planUploads([{ ...clip, ...override }], [], limits));
  }
  assert.equal(planUploads([{ ...clip, type: "" }], [], limits).length, 1);
});

test("empty or rounded-away trim intervals never turn into edits", () => {
  const { trimFrames } = clientRules();
  for (const range of [["", "1"], ["0", ""], ["2", "1"], ["0", "2.04"], ["0.1", "0.11"], ["-0.01", "1"]]) {
    assert.throws(() => trimFrames(...range, 60), /秒/);
  }
  const change = trimFrames("0.17", "1.97", 59);
  assert.equal(change.start_frame, 5);
  assert.equal(change.end_frame, 59);
});
