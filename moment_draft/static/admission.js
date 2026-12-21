const form = document.querySelector("#admission");
const code = document.querySelector("#code");
const button = form.querySelector("button");
const status = document.querySelector("#status");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (button.disabled) return;
  button.disabled = true;
  button.textContent = "確認しています…";
  status.textContent = "";
  code.removeAttribute("aria-invalid");
  try {
    const response = await fetch("/api/admission", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code.value }),
      credentials: "same-origin",
    });
    const result = await response.json();
    if (!response.ok || result.admitted !== true) {
      const retry = response.headers.get("Retry-After");
      status.textContent = retry ? `${retry}秒ほど待ってから、もう一度お試しください。` : result.error || "アクセスコードを確認してください。";
      code.setAttribute("aria-invalid", "true");
      code.focus();
      return;
    }
    code.value = "";
    location.replace("/");
  } catch {
    status.textContent = "接続できません。通信環境を確認し、もう一度お試しください。";
  } finally {
    button.disabled = false;
    button.textContent = "試用をはじめる";
  }
});
