const $ = (id) => document.getElementById(id);
let session;
let project;
let uploading = false;
let polling = false;
let busy = true;
let generation = 0;
let catalog = [];
let versionConflict = false;
const statuses = new Map();
const waiting = new Map();
const assetRows = new Map();
const trims = new Map();

function notice(message = "") { $("notice").textContent = message; }
function node(tag, text, className) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  if (className) result.className = className;
  return result;
}
function bytes(value) {
  if (value < 1024) return `${value} B`;
  const [base, unit] = value >= 1024 ** 3 ? [1024 ** 3, "GiB"] : value >= 1024 ** 2 ? [1024 ** 2, "MiB"] : [1024, "KiB"];
  return `${Number((value / base).toFixed(2))} ${unit}`;
}
function seconds(frame) { return (frame / 30).toFixed(1); }

function planUploads(files, assets, limits) {
  const pending = assets.filter((asset) => asset.state === "receiving");
  let total = assets.reduce((sum, item) => sum + item.size, 0);
  let count = assets.length;
  return files.map((file) => {
    if (!file.name.trim() || file.name.length > 255 || /[\x00-\x1f/\\]/.test(file.name)) {
      throw new Error("ファイル名を短くし、区切り記号や改行を取り除いてください。");
    }
    if (!/\.(?:jpe?g|png|webp|mp4|mov|m4v)$/i.test(file.name) ||
        (file.type && !/^(?:image\/(?:jpeg|png|webp)|video\/(?:mp4|quicktime|x-m4v)|application\/octet-stream)$/i.test(file.type))) {
      throw new Error(`${file.name} は選べません。JPEG・PNG・WebP・MP4・MOV・M4V を選んでください。`);
    }
    if (!file.size || file.size > limits.asset_bytes) {
      throw new Error(`${file.name} の容量を確認してください。空でなく、${bytes(limits.asset_bytes)} 以内の素材を選んでください。`);
    }
    const index = pending.findIndex((asset) => asset.name === file.name && asset.size === file.size);
    if (index >= 0) return { file, resume: pending.splice(index, 1)[0] };
    if (++count > limits.max_assets) throw new Error(`送信済みの分を含め、1作品に使える素材は${limits.max_assets}点までです。`);
    total += file.size;
    if (total > limits.project_bytes) throw new Error(`作品の合計が ${bytes(limits.project_bytes)} を超えます。素材を減らしてください。`);
    return { file };
  });
}

function trimFrames(start, end, duration) {
  const from = Number(start), to = Number(end);
  const first = Math.round(from * 30), last = Math.round(to * 30);
  if (!start.trim() || !end.trim() || !Number.isFinite(from) || !Number.isFinite(to) ||
      from < 0 || first >= last || last > duration) {
    throw new Error(`0〜${Number((duration / 30).toFixed(2))}秒の範囲で、開始とそれより後の終了時刻を入力してください。`);
  }
  return { start_frame: first, end_frame: last };
}

async function api(path, data, method = "POST", headers = {}) {
  const options = { method: data === undefined ? "GET" : method, headers: { ...headers } };
  if (data !== undefined) {
    options.headers["X-CSRF-Token"] = session.csrf;
    if (data instanceof Blob) {
      options.headers["Content-Type"] = "application/octet-stream";
      options.body = data;
    } else {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(data);
    }
  }
  let response;
  try { response = await fetch(path, options); }
  catch { throw new Error("接続が途切れました。通信を確認し、もう一度お試しください。"); }
  let value;
  if (response.headers.get("Content-Type")?.split(";")[0].trim() === "application/json") {
    try { value = await response.json(); } catch {}
  } else {
    await response.body?.cancel();
  }
  if (!response.ok || value === undefined) {
    const error = new Error(value?.error || "処理を完了できませんでした。少し待って再試行してください。");
    error.status = response.status;
    throw error;
  }
  return value;
}
function path(suffix = "") { return `/api/projects/${project.id}${suffix}`; }
function button(text, action, secondary = false) {
  const result = node("button", text, secondary ? "secondary" : "");
  result.type = "button";
  result.addEventListener("click", async () => {
    result.disabled = true;
    try { await action(); } catch (error) { notice(error.message); }
    finally { if (result.isConnected) result.disabled = busy; }
  });
  return result;
}
const volatileStorage = new Map();
function remember(key, value) {
  volatileStorage.set(key, value);
  try { localStorage.setItem(key, value); } catch {}
}
function recall(key) {
  if (volatileStorage.has(key)) return volatileStorage.get(key);
  try { return localStorage.getItem(key); } catch { return null; }
}
function dateTime(seconds) {
  return new Date(seconds * 1000).toLocaleString("ja-JP", {
    year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
}
function displayProjects(values) {
  $("library").hidden = values.length === 0;
  $("project-count").textContent = `(${values.length})`;
  $("projects").replaceChildren(...values.map((item) => {
    const result = button(dateTime(item.created), () => switchProject(item.id), true);
    result.setAttribute("aria-current", String(project?.id === item.id));
    result.disabled = busy;
    return result;
  }));
}
function setBusy(value) {
  busy = value;
  if (value) generation++;
  for (const control of document.querySelectorAll("#files, #clear, #new-project, #send, #resume-draft, #projects button, #staged button, #jobs button, #assets button")) {
    control.disabled = busy;
  }
  lockEditor();
}
function clearSelection() {
  for (const { url } of waiting.values()) URL.revokeObjectURL(url);
  waiting.clear();
  $("staged").replaceChildren();
  $("files").value = "";
}
function openProject(value, keepSelection = false) {
  if (!keepSelection) clearSelection();
  statuses.clear(); assetRows.clear(); trims.clear();
  versionConflict = false;
  project = value;
  remember("moment-project", project?.id || "");
  $("new-assets").hidden = true;
  $("assets").replaceChildren();
  $("jobs").replaceChildren();
  $("library").open = false;
  $("upload-details").open = !project?.plan;
  $("edit-status").textContent = "";
  notice(); draw();
}
async function switchProject(id) {
  if (busy) return;
  $("library").open = false;
  if (project?.id === id) return;
  if ((waiting.size || trims.size) && !confirm("まだ送っていない素材の選択と、保存前の調整を破棄して移動しますか？")) return;
  setBusy(true);
  try {
    const value = id ? await api(`/api/projects/${id}`) : null;
    openProject(value);
    displayProjects((await api("/api/projects")).projects);
    if (project) await initialDraft();
  } finally { setBusy(false); }
  (project?.plan ? $("output-title") : $("files")).focus();
}
function drawIntro() {
  const compact = Boolean(project || waiting.size);
  $("intro").classList.toggle("compact", compact);
  if (compact) $("title").textContent = project ? `${dateTime(project.created)} の作品` : "新しい作品";
  else if (!$("title").querySelector("br")) $("title").replaceChildren("旅の写真と動画を", node("br"), "一本にまとめる");
  $("choose-label").textContent = compact ? "素材を追加" : "写真・動画を選ぶ";
  $("selection").hidden = $("send-actions").hidden = uploading || !waiting.size;
  $("selection-summary").textContent = `${waiting.size}点 · ${bytes([...waiting.keys()].reduce((sum, file) => sum + file.size, 0))}`;
  $("send").textContent = project?.plan ? "この作品に送信する" : "送信して初案を作る";
  $("cookie").hidden = compact && !waiting.size;
  $("storage-title").parentElement.classList.toggle("deadline", Boolean(project && !waiting.size));
  $("privacy").hidden = compact && !waiting.size;
  $("storage-title").textContent = project && !waiting.size ? "保存期限" : "素材の保存";
  const { max_assets, asset_bytes, project_bytes, retention_seconds } = session.limits;
  $("limits").textContent = `1作品${max_assets}点まで · 1点 ${bytes(asset_bytes)} · 合計 ${bytes(project_bytes)}`;
  $("expiry").textContent = project
    ? `${dateTime(project.expires)}まで。編集で延長されません。`
    : `作成日から${retention_seconds / 86400}日間保存します。編集しても期限は延びません。`;
}
function stage(files) {
  if (busy || !files.length) return;
  try {
    const plan = planUploads([...waiting.keys(), ...files], project?.assets || [], session.limits);
    for (const { file, resume } of plan) {
      if (waiting.has(file)) continue;
      const url = URL.createObjectURL(file);
      const row = node("li");
      const movie = /\.(mov|mp4|m4v)$/i.test(file.name);
      const preview = node(movie ? "video" : "img");
      if (movie) {
        preview.preload = "metadata"; preview.controls = true; preview.playsInline = true;
        preview.setAttribute("aria-label", file.name);
      } else {
        preview.alt = ""; preview.loading = "lazy";
      }
      preview.addEventListener("error", () => preview.replaceWith(node("span", "このブラウザでは表示できません", "unavailable")));
      preview.src = url;
      const info = node("div");
      const error = node("p", "", "problem");
      info.append(node("strong", file.name), node("span", `${movie ? "動画" : "写真"} · ${bytes(file.size)}${resume ? " · 途中から再開" : ""}`), error);
      const remove = button("外す", () => {
        if (busy) return;
        const next = row.nextElementSibling || row.previousElementSibling;
        unstage(file); notice(); drawIntro();
        (next?.querySelector("button") || $("files")).focus();
      }, true);
      remove.setAttribute("aria-label", `${file.name} を外す`);
      row.append(preview, info, remove);
      waiting.set(file, { url, row, error });
      $("staged").append(row);
    }
    notice(); drawIntro();
    $("selection-title").focus({ preventScroll: true });
    $("selection-title").scrollIntoView({ block: "nearest" });
  } catch (error) { notice(error.message); }
}
function unstage(file) {
  const preview = waiting.get(file);
  preview.row.remove();
  URL.revokeObjectURL(preview.url);
  waiting.delete(file);
}

function thumbnail(slot, name) {
  const frame = node("div", undefined, "thumbnail");
  frame.dataset.slot = slot;
  const image = node("img"); image.alt = name; image.hidden = true;
  const label = node("span", "画像を準備中");
  image.addEventListener("error", () => { image.hidden = true; label.hidden = false; label.textContent = "画像を表示できません"; });
  frame.append(image, label);
  return frame;
}
function updateThumbnails() {
  for (const frame of document.querySelectorAll(".thumbnail[data-slot]")) {
    const item = project?.thumbnails[frame.dataset.slot];
    const image = frame.querySelector("img"), label = frame.querySelector("span");
    if (item?.url) {
      if (image.getAttribute("src") !== item.url) { image.src = item.url; image.hidden = false; label.hidden = true; }
    } else {
      image.hidden = true; label.hidden = false;
      label.textContent = item?.state === "failed" ? "画像を表示できません" : "画像を準備中";
    }
  }
  $("retry-thumbnails").hidden = !Object.values(project?.thumbnails || {}).some((item) => item.retryable);
}
function assetRow(key, file) {
  if (assetRows.has(key)) return assetRows.get(key);
  const row = node("div", undefined, "asset");
  const visual = node("div", undefined, "asset-visual");
  visual.append(node("span", "素材"));

  const detail = node("div");
  detail.append(node("strong", file.name), node("p", bytes(file.size), "asset-meta"), node("p", "", "asset-status"));
  const progress = node("progress"); progress.setAttribute("aria-label", `${file.name} の確認済み送信量`);
  detail.append(progress, node("div", undefined, "asset-actions"));
  row.append(visual, detail);
  assetRows.set(key, row); $("assets").append(row);
  return row;
}
function drawAssets() {
  $("upload-section").hidden = !project?.assets.length;
  $("resume-draft").hidden = uploading || Boolean(project?.plan) || !project?.assets.some((asset) => asset.state === "ready");
  const retained = new Set();
  let total = 0, confirmed = 0, ready = 0;
  for (const asset of project?.assets || []) {
    retained.add(asset.id); total += asset.size; confirmed += asset.offset; ready += Number(asset.state === "ready");
    const row = assetRow(asset.id, asset);
    const labels = { ready: "確認済み", verifying: "形式を確認しています", failed: asset.error, receiving: asset.offset === asset.size ? "送信完了 · 形式の確認を再試行できます" : "同じ原本を選ぶと送信を再開できます" };
    row.querySelector(".asset-status").textContent = statuses.get(asset.id) || labels[asset.state];
    row.querySelector(".asset-meta").textContent = `${bytes(asset.size)}${asset.source ? ` · ${asset.source.width} × ${asset.source.height}${asset.source.kind === "video" ? ` · ${seconds(asset.source.duration_frames)}秒` : " · 写真"}` : ""}`;
    const progress = row.querySelector("progress"); progress.max = asset.size; progress.value = asset.offset; progress.hidden = asset.state !== "receiving";
    const visual = row.querySelector(".asset-visual");
    if (asset.state === "ready" && !visual.querySelector(".thumbnail")) visual.replaceChildren(thumbnail(`asset-${asset.id}`, asset.name));
    const actions = row.querySelector(".asset-actions"); actions.replaceChildren();
    if (!uploading && asset.state === "receiving" && asset.offset === asset.size) {
      actions.append(button("確認を再試行", () => exclusive(async () => {
        statuses.delete(asset.id);
        try { await api(path(`/assets/${asset.id}/finish`), {}); }
        catch (error) { statuses.set(asset.id, error.message); throw error; }
        finally { await refresh(); }
        await initialDraft();
      }), true));
    }
    if (!uploading && ["receiving", "failed"].includes(asset.state)) {
      actions.append(button("一覧から取り除く", () => exclusive(async () => {
        if (!confirm("この素材の送信済みデータを削除しますか？ 端末の原本は残ります。")) return;
        await api(path(`/assets/${asset.id}`), {}, "DELETE");
        statuses.delete(asset.id);
        await refresh();
      }), true));
    }
  }
  for (const [key, row] of assetRows) if (!retained.has(key)) { row.remove(); assetRows.delete(key); }
  const count = project?.assets.length || 0;
  $("upload-summary").textContent = ready === count
    ? `${ready}点 · ${bytes(total)}`
    : `${ready} / ${count}点確認済み · ${bytes(confirmed)} / ${bytes(total)}送信済み`;
  updateThumbnails();
}
function editStatus() {
  const frames = project?.plan?.scenes.reduce((sum, scene) => {
    if (!scene.included) return sum;
    return sum + (scene.kind === "image" ? scene.duration_frames : scene.end_frame - scene.start_frame);
  }, 0) || 0;
  const hint = !frames ? "1場面以上を選ぶと動画を作れます。" : frames > 3600 ? "書き出せるのは120秒までです。場面を外すか、前後を短くしてください。" : "";
  return { frames, hint };
}
function lockEditor() {
  for (const control of $("editor").querySelectorAll("button,select,input")) {
    const locked = trims.size > 0 && !control.closest(".trim");
    control.disabled = busy || versionConflict || locked || control.matches(".trim:not(.dirty) .save-trim");
  }
  const pending = $("pending-edit");
  pending.hidden = versionConflict || trims.size === 0;
  pending.disabled = busy || pending.hidden;
  if (!pending.hidden) pending.textContent = `未保存の場面へ（${trims.size}件）`;
  $("show-output").hidden = versionConflict || !pending.hidden || !$("render").hidden;
  $("show-output").textContent = project?.artifact ? "プレビューに戻る" : "書き出し状況へ";
  $("download").hidden = !project?.artifact || versionConflict || trims.size > 0;
  $("output-format").hidden = $("download").hidden;
  $("render").disabled ||= Boolean(editStatus().hint) ||
    project?.jobs.some((job) => job.revision === project.revision && ["queued", "running", "succeeded"].includes(job.state));
  $("reload-edit").disabled = busy;
  $("reload-edit").hidden = !versionConflict;
  $("send").disabled = busy || versionConflict || trims.size > 0;
}
function editNotice(message) {
  $("edit-status").textContent = message;
}
async function exclusive(task) {
  if (busy) return;
  setBusy(true);
  try { await task(); }
  finally { setBusy(false); }
}
async function edit(change) {
  if (busy) return;
  if (versionConflict) throw new Error("別の画面で編集されました。最新の内容を読み直してください。");
  if (trims.size && change.kind !== "trim") throw new Error("入力中の前後調整を先に保存してください。");
  setBusy(true);
  try {
    project = await api(path("/edits"), { revision: project.revision, change });
    trims.delete(change.scene_id);
    notice();
    editNotice(trims.size ? `あと${trims.size}場面に未保存の変更があります。` : editStatus().hint || "編集を保存しました。動画に反映するには、もう一度書き出してください。");
    draw();
  } catch (error) {
    if (error.status === 409) {
      versionConflict = true;
      drawJobs();
    }
    throw error;
  } finally {
    setBusy(false);
    if (project?.plan && !versionConflict && document.activeElement === document.body) {
      const row = project.plan.scenes.findIndex((item) => item.id === change.scene_id);
      const card = $("scenes").children[row];
      const control = change.kind === "music" ? $("music")
        : change.kind === "trim" ? card?.querySelector(".trim input")
        : change.kind === "replace" ? card?.querySelector("select") : card?.querySelector("input");
      control?.focus({ preventScroll: true });
    }
  }
}
function trimControl(scene, index, duration) {
  const trim = node("div", undefined, "trim");
  const saved = trims.get(scene.id);
  const error = node("p", "", "problem");
  error.setAttribute("role", "status");
  const time = (text, frame, value) => {
    const label = node("label", text);
    const input = node("input");
    input.type = "number"; input.inputMode = "decimal";
    input.min = "0"; input.max = (duration / 30).toFixed(2); input.step = "0.01";
    input.value = value ?? (frame / 30).toFixed(2);
    input.setAttribute("aria-label", `場面${index + 1}の${text}`);
    label.append(input); trim.append(label);
    return input;
  };
  const start = time("開始（秒）", scene.start_frame, saved?.start);
  const end = time("終了（秒）", scene.end_frame, saved?.end);
  const save = button("範囲を保存", async () => {
    try {
      const frames = trimFrames(start.value, end.value, duration);
      await edit({ kind: "trim", scene_id: scene.id, ...frames });
    } catch (problem) {
      error.textContent = problem.message;
      if (versionConflict) editNotice(problem.message);
    }
  }, true);
  for (const input of [start, end]) input.addEventListener("input", () => {
    error.textContent = "";
    const changed = start.value === "" || end.value === "" || Number(start.value) < 0 ||
      Math.round(Number(start.value) * 30) !== scene.start_frame ||
      Math.round(Number(end.value) * 30) !== scene.end_frame;
    if (changed) trims.set(scene.id, { start: start.value, end: end.value });
    else trims.delete(scene.id);
    showChanges();
  });
  save.classList.add("save-trim");
  save.setAttribute("aria-label", `場面${index + 1}の範囲を保存`);
  const undo = button("元に戻す", () => {
    start.value = (scene.start_frame / 30).toFixed(2);
    end.value = (scene.end_frame / 30).toFixed(2);
    error.textContent = "";
    trims.delete(scene.id);
    showChanges();
    start.focus({ preventScroll: true });
  }, true);
  undo.setAttribute("aria-label", `場面${index + 1}の範囲を元に戻す`);
  function showChanges() {
    markPending();
    editNotice(trims.size ? `${trims.size}場面の範囲が未保存です。` : editStatus().hint);
    lockEditor();
  }
  function markPending() {
    undo.hidden = save.hidden = !trims.has(scene.id);
    trim.classList.toggle("dirty", !undo.hidden);
  }
  markPending();
  trim.append(save, undo, error);
  return trim;
}

function candidateLabel(candidate) {
  const asset = project.assets.find((item) => item.id === candidate.source_id);
  return `${asset.name} · ${candidate.kind === "image" ? "写真 3秒" : `${seconds(candidate.start_frame)}〜${seconds(candidate.end_frame)}秒`}`;
}
function drawScenes() {
  $("editor").hidden = !project?.plan;
  if (!project?.plan) { $("scenes").replaceChildren(); return; }
  const { frames, hint } = editStatus();
  if (hint) editNotice(hint);

  $("duration").textContent = `${project.plan.scenes.filter((scene) => scene.included).length}場面 · ${seconds(frames)}秒`;
  $("music").value = project.music.id;
  $("music-description").textContent = catalog.find((track) => track.id === project.music.id)?.description || "元の動画の音だけを残します。写真・無音動画の場面は無音です。";
  $("scenes").replaceChildren(...project.plan.scenes.map((scene, index) => {
    const card = node("div", undefined, `scene${scene.included ? "" : " excluded"}`);
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", `場面${index + 1}`);
    const asset = project.assets.find((item) => item.id === scene.source_id);
    card.append(thumbnail(`scene-${scene.id}`, `${asset.name} の${scene.kind === "video" ? `${seconds(scene.start_frame)}秒` : "写真"}`));
    const label = node("label");
    const included = node("input"); included.type = "checkbox"; included.checked = scene.included;
    included.addEventListener("change", () => edit({ kind: included.checked ? "include" : "exclude", scene_id: scene.id }).catch((error) => { included.checked = scene.included; editNotice(error.message); }));
    label.append(included, document.createTextNode(` 場面 ${index + 1} を採用`)); card.append(label);
    card.append(node("p", `${asset.name} · ${scene.kind === "image" ? `${seconds(scene.duration_frames)}秒表示` : `${seconds(scene.start_frame)}〜${seconds(scene.end_frame)}秒を使用`}`, "source-caption"));
    const alternatives = project.candidates.filter((candidate) => candidate.id !== scene.candidate_id);
    if (alternatives.length) {
      const select = node("select");
      select.setAttribute("aria-label", `場面${index + 1}を差し替える`);
      const prompt = node("option", "別の場面に差し替える");
      prompt.value = "";
      prompt.disabled = prompt.selected = true;
      select.append(prompt);
      for (const candidate of alternatives) {
        const option = node("option", candidateLabel(candidate));
        option.value = candidate.id;
        select.append(option);
      }
      select.addEventListener("change", () => {
        edit({ kind: "replace", scene_id: scene.id, candidate_id: select.value }).catch((error) => {
          select.value = "";
          editNotice(error.message);
        });
      });
      card.append(select);
    }
    if (scene.kind === "video") card.append(trimControl(scene, index, asset.source.duration_frames));

    return card;
  }));
  updateThumbnails();
}
function drawJobs() {
  $("output-section").hidden = !project?.plan && !project?.jobs.length;
  $("output-version").textContent = project?.plan ? `${seconds(editStatus().frames)}秒 · 第${project.revision}版` : "";
  $("edit-link").hidden = !project?.plan;
  const active = project?.jobs.find((job) => job.revision === project.revision && ["queued", "running"].includes(job.state));
  const { hint } = editStatus();
  const message = versionConflict ? "別の画面に保存された編集内容を確認してください。"
    : hint || (project?.artifact || active ? ""
      : "編集中です。下の「この内容で動画を作る」で書き出せます。");
  if ($("output-status").textContent !== message) $("output-status").textContent = message;

  const jobs = (project?.jobs || []).filter((job) =>
    job.state === "queued" || job.state === "running" || (job.revision === project.revision && job.state !== "succeeded" && !project.artifact && !active)
  );
  $("jobs").replaceChildren(...jobs.map((job) => {
    const row = node("div", undefined, "job");
    const labels = { queued: "順番を待っています", running: job.progress >= .95 ? "映像と音声を確認しています" : `動画を作成中 ${Math.floor(job.progress * 100)}%`, failed: job.error, cancelled: "中止しました" };
    row.append(node("span", `第${job.revision}版 · ${labels[job.state]}`));
    if (["queued", "running"].includes(job.state)) row.append(button("中止", () => exclusive(async () => { await api(path(`/jobs/${job.id}/cancel`), {}); await refresh(); }), true));
    if (["failed", "cancelled"].includes(job.state) && job.attempt < 3 && job.revision === project.revision) row.append(button("再試行", () => exclusive(async () => { await api(path(`/jobs/${job.id}/retry`), {}); await refresh(); }), true));
    return row;
  }));
  const artifact = !versionConflict && project?.artifact;
  $("output").hidden = !artifact;
  $("render").hidden = Boolean(versionConflict || active || artifact);
  $("output-title").textContent = artifact ? "プレビュー" : active ? "書き出し中" : "動画の確認";
  if (artifact) {
    if ($("output").getAttribute("src") !== artifact) $("output").src = artifact;
    $("download").href = `${artifact}?download=1`;
  } else {
    $("download").removeAttribute("href");
    if ($("output").hasAttribute("src")) { $("output").removeAttribute("src"); $("output").load(); }
  }
  lockEditor();
}
function draw() {
  drawIntro(); drawAssets(); drawScenes(); drawJobs();
}
async function refresh() {
  if (!project) return;
  const current = project, epoch = generation;
  let latest;
  try { latest = await api(path()); }
  catch (error) {
    if (generation !== epoch || project !== current) return;
    if (error.status !== 404 || uploading) throw error;
    openProject(null, true);
    notice("作品が見つからないか、保存期限が切れています。新しい作品を作れます。");
    displayProjects((await api("/api/projects")).projects);
    return;
  }
  if (generation !== epoch || project !== current) return;

  const revisionChanged = latest.revision !== current.revision;
  if (versionConflict || (revisionChanged && trims.size)) {
    versionConflict = true;
    editNotice("別の画面で編集されました。入力中の値は残しています。最新の内容を読み直すと未保存の調整は消えます。");
    drawJobs();
    return;
  }
  const added = latest.assets.filter((item) => item.state === "ready").length > current.assets.filter((item) => item.state === "ready").length;
  project = latest;
  if (added && project.plan) $("new-assets").hidden = false;
  if (JSON.stringify(current.assets) !== JSON.stringify(project.assets)) drawAssets();
  else updateThumbnails();
  if (revisionChanged || added) drawScenes();
  if (revisionChanged || added || latest.artifact !== current.artifact || JSON.stringify(current.jobs) !== JSON.stringify(project.jobs)) drawJobs();
  if (revisionChanged) editNotice(editStatus().hint || "別の画面で保存した変更を反映しました。");
}

async function hash(blob) {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}
async function sendFile(file, resume) {
  let asset = resume;
  if (!asset) {
    asset = await api(path("/assets"), { name: file.name, size: file.size });
    project.assets.push(asset);
  }
  unstage(file);

  const endpoint = path(`/assets/${asset.id}`);
  try {
    let state = await api(endpoint);
    statuses.set(asset.id, "原本を照合しています"); drawAssets();
    for (const receipt of state.receipts) {
      if (await hash(file.slice(receipt.offset, receipt.offset + receipt.length)) !== receipt.digest) throw new Error("以前送信した原本と異なります。同じ原本を選び直してください。");
    }
    let failures = 0;
    while (state.offset < file.size) {
      const chunk = file.slice(state.offset, state.offset + session.limits.chunk_bytes);
      try {
        const result = await api(`${endpoint}/chunks`, chunk, "PUT", { "Upload-Offset": String(state.offset), "X-Chunk-SHA256": await hash(chunk) });
        state.offset = result.offset; failures = 0;
      } catch (error) {
        if (++failures > 2) throw error;
        state = await api(endpoint);
        const receipt = state.receipts.at(-1);
        if (receipt && await hash(file.slice(receipt.offset, receipt.offset + receipt.length)) !== receipt.digest) throw new Error("再送内容が一致しません。原本を確認してください。");
      }
      asset.offset = state.offset;
      statuses.set(asset.id, `送信中 ${Math.floor(state.offset / file.size * 100)}% · 確認済み ${bytes(state.offset)}`); drawAssets();
    }
    statuses.set(asset.id, "形式を確認しています"); drawAssets();
    Object.assign(asset, await api(`${endpoint}/finish`, {}));
    statuses.delete(asset.id);
    if (asset.state === "failed") throw new Error(asset.error);
  } catch (error) {
    statuses.set(asset.id, error.message);
    throw new Error(`${file.name} · ${error.message}`);
  } finally { drawAssets(); }
}
async function render() {
  if (trims.size || versionConflict) throw new Error("入力中の変更を保存してから動画を作ってください。");
  const previous = project.jobs.find((job) => job.revision === project.revision);
  if (previous && ["failed", "cancelled"].includes(previous.state)) {
    await api(path(`/jobs/${previous.id}/retry`), {});
    await refresh(); return;
  }
  const storageKey = `moment-render-${project.id}-${project.revision}`;
  const key = recall(storageKey) || crypto.randomUUID();
  remember(storageKey, key);
  await api(path("/jobs"), { revision: project.revision, request_key: key });
  await refresh();
}
async function initialDraft() {
  if (!project?.assets.some((asset) => asset.state === "ready")) return;
  if (!project.plan) {
    try { project = await api(path("/draft"), { revision: project.revision }); }
    catch (error) { if (error.status !== 409) throw error; await refresh(); }
    draw();
  }
  if (project.revision === 1 && !project.jobs.length) await render();
}
async function submitSelection() {
  if (busy || !waiting.size) return;
  if (trims.size || versionConflict) {
    notice("場面の前後調整を保存するか、最新の内容を読み直してから送信してください。");
    return;
  }
  setBusy(true);
  uploading = true;
  $("upload-details").open = true;
  const hadPlan = Boolean(project?.plan);
  const errors = [];
  try {
    const batch = planUploads([...waiting.keys()], project?.assets || [], session.limits);
    notice("作品の保存先を確認しています…");
    if (!project) {
      project = await api("/api/projects", {});
      remember("moment-project", project.id);
      drawIntro();
      displayProjects((await api("/api/projects")).projects);
    }
    $("selection").hidden = $("send-actions").hidden = true;
    for (const [index, { file, resume }] of batch.entries()) {
      notice(`${index + 1} / ${batch.length}点目を送信しています。この画面を開いたままお待ちください。`);
      try { await sendFile(file, resume); }
      catch (error) {
        errors.push(error.message);
        if (waiting.has(file)) waiting.get(file).error.textContent = error.message;
      }
    }
    await refresh(); drawScenes();
    if (hadPlan) $("new-assets").hidden = false;
    await initialDraft();
    if (!errors.length) {
      $("upload-details").open = false;
      if (project.plan) $("output-title").focus();
    }
    notice(errors.length ? errors.join(" ") : hadPlan ? "素材を追加しました。各場面の候補から選べます。" : "");
  } catch (error) { notice([...errors, error.message].join(" ")); }
  finally {
    uploading = false;
    drawIntro(); drawAssets(); setBusy(false);
  }
}

$("pending-edit").addEventListener("click", () => {
  $("scenes").querySelector(".trim.dirty input")?.focus();
});
$("files").addEventListener("change", (event) => {
  const files = [...event.target.files];
  event.target.value = "";
  stage(files);
});
for (const name of ["dragover", "drop"]) {
  document.addEventListener(name, (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    if (busy) return;
    $("intro").classList.toggle("dropping", name === "dragover");
    if (name === "drop") stage([...event.dataTransfer.files]);
  });
}
document.addEventListener("dragleave", (event) => {
  if (!event.relatedTarget) $("intro").classList.remove("dropping");
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && $("library").open) {
    $("library").open = false;
    $("library").querySelector("summary").focus();
  }
});
document.addEventListener("click", (event) => {
  if (!$("library").contains(event.target)) $("library").open = false;
});
window.addEventListener("beforeunload", (event) => {
  if (waiting.size || trims.size || uploading) {
    event.preventDefault();
    event.returnValue = true;
  }
});
$("clear").addEventListener("click", () => {
  clearSelection(); notice(); drawIntro(); $("files").focus();
});
$("send").addEventListener("click", submitSelection);
$("new-project").addEventListener("click", () => switchProject(null).catch((error) => notice(error.message)));
$("resume-draft").addEventListener("click", () => exclusive(initialDraft).catch((error) => notice(error.message)));
$("render").addEventListener("click", () => exclusive(async () => {
  await render();
  editNotice(""); $("output-title").focus();
}).catch((error) => editNotice(error.message)));
$("draft").addEventListener("click", () => exclusive(async () => {
  if (trims.size || versionConflict || !confirm("場面の選択と前後の調整を置き換えて、全素材から初案を作り直しますか？")) return;
  project = await api(path("/draft"), { revision: project.revision });
  $("new-assets").hidden = true;
  editNotice("全素材から初案を作り直しました。内容を確認して動画を作ってください。");
  draw();
}).catch((error) => editNotice(error.message)));
$("music").addEventListener("change", () => edit({ kind: "music", id: $("music").value }).catch((error) => {
  $("music").value = project.music.id;
  editNotice(error.message);
}));
$("reload-edit").addEventListener("click", () => exclusive(async () => {
  if (trims.size && !confirm("保存していない前後の調整を破棄し、最新の内容を読み直しますか？")) return;
  const latest = await api(path());
  trims.clear(); versionConflict = false; project = latest;
  editNotice("最新の編集内容を読み直しました。"); draw();
}).catch((error) => editNotice(error.message)));
$("retry-thumbnails").addEventListener("click", () => exclusive(async () => {
  await api(path("/thumbnails/retry"), {}); await refresh();
}).catch((error) => editNotice(error.message)));

async function boot() {
  $("reconnect").hidden = true;
  setBusy(true);
  try {
    session = await api("/api/session");
    catalog = (await api("/api/music")).tracks;
    const saved = recall("moment-project");
    const id = saved === "" ? null : session.projects.find((item) => item.id === saved)?.id || session.projects[0]?.id;
    const next = id ? await api(`/api/projects/${id}`) : null;
    $("music").replaceChildren(...[{ id: "off", name: "BGMなし" }, ...catalog].map((track) => {
      const option = node("option", track.name); option.value = track.id; return option;
    }));
    openProject(next);
    displayProjects(session.projects);
  } catch (error) {
    $("limits").textContent = "保存先を確認できません。";
    notice(error.message);
    $("reconnect").hidden = false;
    return;
  }
  try { await initialDraft(); }
  catch (error) { notice(error.message); }
  finally { setBusy(false); }
  setInterval(async () => {
    if (polling || busy || versionConflict || !project || document.hidden) return;
    polling = true;
    try { await refresh(); } catch (error) { notice(error.message); }
    finally { polling = false; }
  }, 1800);
}
$("reconnect").addEventListener("click", boot);
boot();
