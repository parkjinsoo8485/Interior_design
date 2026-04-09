(function () {
  function installSidebar(toggleMenu, sideMenu, container) {
    document.querySelectorAll(".gnb > ul > li > a .btn-arrow").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const li = btn.closest("li");
        if (!li) return;
        li.classList.toggle("open");
        btn.textContent = li.classList.contains("open") ? "⌃" : "⌄";
      });
    });

    document.querySelectorAll('.gnb > ul > li > a[href="#"]').forEach((anchor) => {
      anchor.addEventListener("click", (e) => {
        e.preventDefault();
        const li = anchor.closest("li");
        if (!li) return;
        li.classList.toggle("open");
        const arrow = li.querySelector(".btn-arrow");
        if (arrow) arrow.textContent = li.classList.contains("open") ? "⌃" : "⌄";
      });
    });

    if (!toggleMenu || !sideMenu || !container) return;
    toggleMenu.addEventListener("click", () => {
      sideMenu.classList.toggle("on");
      container.classList.toggle("on");
      toggleMenu.textContent = sideMenu.classList.contains("on") ? ">" : "<";
      sessionStorage.setItem("sideMenuIsFolded", String(sideMenu.classList.contains("on")));
    });

    if (JSON.parse(sessionStorage.getItem("sideMenuIsFolded") || "false") === true) {
      sideMenu.classList.add("on");
      container.classList.add("on");
      toggleMenu.textContent = ">";
    }
  }

  function showMessage(messageBox, text, level) {
    if (!messageBox) return;
    messageBox.textContent = text || "";
    messageBox.classList.remove("show", "ok", "error", "info");
    if (!text) return;
    messageBox.classList.add("show", level || "error");
  }

  async function api(url, options) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...(options || {})
    });
    let data = {};
    try {
      data = await res.json();
    } catch (_err) {
      data = {};
    }
    if (!res.ok) {
      const error = new Error(data.reason || data.error || "요청 실패");
      error.status = res.status;
      error.payload = data;
      throw error;
    }
    return data;
  }

  async function ensureLogin(opts) {
    const options = opts || {};
    const forcePrompt = Boolean(options.forcePrompt);
    const health = await api("/api/health");
    if (!forcePrompt && health.loggedIn) return health;

    const id = prompt("바로냄 아이디를 입력하세요", health.userId || "") || "";
    const password = prompt("바로냄 비밀번호를 입력하세요", "") || "";
    if (!id || !password) throw new Error("로그인 정보가 필요합니다.");

    const result = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({ id, password })
    });
    if (!result.check) {
      throw new Error(result.reason || "로그인 실패");
    }
    return { ...health, loggedIn: true, userId: id };
  }

  function toSubpageUrl(path) {
    return `/subpage.html?target=${encodeURIComponent(path)}`;
  }

  window.AppCommon = {
    installSidebar,
    showMessage,
    api,
    ensureLogin,
    toSubpageUrl
  };
})();

