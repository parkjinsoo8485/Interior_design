(function () {
  const titleEl = document.getElementById("subTitle");
  const statusEl = document.getElementById("subStatus");
  const contentEl = document.getElementById("subContent");
  const backBtn = document.getElementById("backBtn");
  const reloadBtn = document.getElementById("reloadBtn");

  function showMessage(text, level = "error") {
    statusEl.textContent = text || "";
    statusEl.classList.remove("show", "ok", "error", "info");
    if (!text) return;
    statusEl.classList.add("show", level);
  }

  function apiUrl() {
    const params = new URLSearchParams(window.location.search);
    const target = params.get("target") || "";
    return `/api/subpage?target=${encodeURIComponent(target)}`;
  }

  function patchLocalSubLinks(root) {
    root.querySelectorAll('a[href^="/subpage.html?"]').forEach((a) => {
      a.addEventListener("click", (e) => {
        e.preventDefault();
        const href = a.getAttribute("href");
        if (!href) return;
        window.location.href = href;
      });
    });
  }

  async function fetchSubpage() {
    const res = await fetch(apiUrl(), {
      headers: { "Content-Type": "application/json" }
    });

    let data = {};
    try {
      data = await res.json();
    } catch (_err) {
      data = {};
    }

    if (!res.ok) {
      const err = new Error(data.reason || "서브페이지를 불러오지 못했습니다.");
      err.status = res.status;
      throw err;
    }

    return data;
  }

  async function renderSubpage() {
    try {
      showMessage("", "info");
      const payload = await fetchSubpage();

      document.title = payload.title || "서브페이지";
      titleEl.textContent = payload.title || "서브페이지";
      contentEl.innerHTML = payload.content || "";
      patchLocalSubLinks(contentEl);

      (payload.styleHrefs || []).forEach((href) => {
        if (document.head.querySelector(`link[data-remote-style=\"${href}\"]`)) return;
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = href;
        link.dataset.remoteStyle = href;
        document.head.appendChild(link);
      });
    } catch (err) {
      showMessage(err.message || "서브페이지 로딩 실패", "error");
      contentEl.innerHTML = '<div class="subpage-error">페이지를 불러오지 못했습니다.</div>';
    }
  }

  backBtn.addEventListener("click", () => {
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    window.location.href = "/";
  });

  reloadBtn.addEventListener("click", renderSubpage);

  renderSubpage();
})();
