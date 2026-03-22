(function () {
  const today = new Date();
  const yearAgo = new Date(today);
  yearAgo.setFullYear(today.getFullYear() - 1);

  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const defaults = {
    sd: fmt(yearAgo),
    ed: fmt(today),
    keyword: "",
    listup: "20",
    page: "1",
    cstep: "견적서 작성진행중"
  };

  const state = {
    ...defaults,
    totalItems: 0,
    rows: []
  };

  const keywordInput = document.getElementById("keyword");
  const stepWrap = document.getElementById("stepWrap");
  const tableBody = document.getElementById("tableBody");
  const pagination = document.getElementById("pagination1");
  const toggleMenu = document.getElementById("toggleMenu");
  const sideMenu = document.getElementById("sideMenu");
  const container = document.getElementById("container");
  const messageBox = document.getElementById("statusMessage");

  let isBooted = false;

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

  function readStateFromSearch(search) {
    const params = new URLSearchParams(search);
    const next = { ...defaults };
    ["sd", "ed", "keyword", "listup", "page", "cstep"].forEach((key) => {
      if (params.has(key)) {
        next[key] = params.get(key) || defaults[key];
      }
    });
    return next;
  }

  function qs() {
    return new URLSearchParams({
      sd: state.sd,
      ed: state.ed,
      keyword: state.keyword,
      listup: state.listup,
      page: state.page,
      cstep: state.cstep
    }).toString();
  }

  function syncState(next) {
    ["sd", "ed", "keyword", "listup", "page", "cstep"].forEach((k) => {
      state[k] = next[k];
    });
  }

  function writeUrl(mode = "replace") {
    const url = `/?${qs()}`;
    if (mode === "push") {
      window.history.pushState(null, "", url);
      return;
    }
    window.history.replaceState(null, "", url);
  }

  function showMessage(text, level = "error") {
    if (!messageBox) return;
    messageBox.textContent = text || "";
    messageBox.classList.remove("show", "ok", "error", "info");
    if (!text) return;
    messageBox.classList.add("show", level);
  }

  function renderStepState() {
    [...stepWrap.querySelectorAll(".step-btn")].forEach((btn) => {
      btn.classList.toggle("on", btn.dataset.cstep === state.cstep);
    });
  }

  function toSubpageUrl(path) {
    return `/subpage.html?target=${encodeURIComponent(path)}`;
  }

  function patchSubLinks(root) {
    root.querySelectorAll('a[href^="/page/"]').forEach((a) => {
      const href = a.getAttribute("href");
      if (!href) return;
      a.setAttribute("href", toSubpageUrl(href));
      a.removeAttribute("target");
      a.removeAttribute("rel");
    });

    root.querySelectorAll("[onclick]").forEach((el) => {
      const raw = el.getAttribute("onclick") || "";
      const match = raw.match(/window\.open\('([^']+)'/);
      if (!match || !match[1].startsWith("/page/")) return;
      const replaced = raw.replace(match[1], toSubpageUrl(match[1]));
      el.setAttribute("onclick", replaced);
    });
  }

  function renderRows() {
    if (!state.rows.length) {
      tableBody.innerHTML = '<div class="empty-box">조회 결과가 없습니다.</div>';
      return;
    }
    tableBody.innerHTML = state.rows.map((r) => r.html).join("\n");
    patchSubLinks(tableBody);
  }

  function renderPagination() {
    const current = Number(state.page || "1");
    const totalPages = Math.max(1, Math.ceil((state.totalItems || 0) / Number(state.listup || "20")));

    const prev = Math.max(1, current - 1);
    const next = Math.min(totalPages, current + 1);

    pagination.innerHTML = [
      `<button class="page-btn" data-page="1" ${current === 1 ? "disabled" : ""}>&lt;&lt;</button>`,
      `<button class="page-btn" data-page="${prev}" ${current === 1 ? "disabled" : ""}>&lt;</button>`,
      `<strong class="page-current">${current}</strong>`,
      `<button class="page-btn" data-page="${next}" ${current === totalPages ? "disabled" : ""}>&gt;</button>`,
      `<button class="page-btn" data-page="${totalPages}" ${current === totalPages ? "disabled" : ""}>&gt;&gt;</button>`
    ].join("");
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options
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

  async function ensureLogin(forcePrompt = false) {
    const health = await api("/api/health");
    if (!forcePrompt && health.loggedIn) {
      if (health.userId) showMessage(`${health.userId} 계정으로 연결됨`, "ok");
      return true;
    }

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

    showMessage(`${id} 계정으로 로그인 완료`, "ok");
    return true;
  }

  async function fetchList() {
    const data = await api(`/api/estimate2?${qs()}`);
    if (data.queryString) {
      Object.keys(data.queryString).forEach((k) => {
        if (k in state) state[k] = data.queryString[k];
      });
    }

    state.totalItems = data.totalItems || 0;
    state.rows = data.rows || [];

    keywordInput.value = state.keyword;
    renderStepState();
    renderRows();
    renderPagination();
    writeUrl("replace");

    if (state.rows.length === 0 && Number(state.page) > 1) {
      state.page = String(Math.max(1, Number(state.page) - 1));
      return fetchList();
    }

    return true;
  }

  async function refresh(options = {}) {
    try {
      showMessage("", "info");
      if (options.pushHistory && isBooted) {
        writeUrl("push");
      }
      await fetchList();
      return true;
    } catch (err) {
      if (err.status === 401 && options.retryAuth !== false) {
        await ensureLogin(true);
        return refresh({ ...options, retryAuth: false });
      }
      showMessage(err.message || "요청 중 오류가 발생했습니다.", "error");
      alert(err.message || "요청 중 오류가 발생했습니다.");
      return false;
    }
  }

  async function mutateAndRefresh(requestFn) {
    try {
      await requestFn();
      const ok = await refresh({ pushHistory: false });
      if (!ok) return;
    } catch (err) {
      if (err.status === 401) {
        await ensureLogin(true);
        return mutateAndRefresh(requestFn);
      }
      showMessage(err.message || "작업 중 오류가 발생했습니다.", "error");
      alert(err.message || "작업 중 오류가 발생했습니다.");
    }
  }

  async function searchKeyword() {
    state.keyword = keywordInput.value;
    state.page = "1";
    await refresh({ pushHistory: true });
  }

  document.getElementById("searchBtn").addEventListener("click", searchKeyword);
  keywordInput.addEventListener("keyup", (e) => {
    if (e.key === "Enter") searchKeyword();
  });

  document.getElementById("newBtn").addEventListener("click", async () => {
    await mutateAndRefresh(async () => {
      const data = await api("/api/estimate/insert", { method: "POST", body: "{}" });
      const ci = data?.info?.C_INDEX;
      if (ci) {
        window.open(toSubpageUrl(`/page/contract/detail.php?ci=${ci}`), "_blank");
      }
    });
  });

  stepWrap.addEventListener("click", async (e) => {
    const btn = e.target.closest(".step-btn");
    if (!btn) return;
    state.cstep = btn.dataset.cstep;
    state.page = "1";
    await refresh({ pushHistory: true });
  });

  pagination.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-page]");
    if (!btn || btn.disabled) return;
    state.page = String(btn.dataset.page);
    await refresh({ pushHistory: true });
  });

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

  window.copy_row = async (cIndex) => {
    await mutateAndRefresh(async () => {
      const data = await api("/api/estimate/copy", {
        method: "POST",
        body: JSON.stringify({ cIndex })
      });
      const ci = data?.info?.C_INDEX;
      if (ci) window.open(toSubpageUrl(`/page/contract/detail.php?ci=${ci}`), "_blank");
    });
  };

  window.delete_row = async (cIndex) => {
    if (!confirm("삭제하시겠습니까?")) return;
    await mutateAndRefresh(() =>
      api("/api/estimate/delete", {
        method: "POST",
        body: JSON.stringify({ cIndex })
      })
    );
  };

  window.contract_row = async (cIndex) => {
    const includeAmount = confirm("게시글에 금액을 포함할까요?") ? "Y" : "N";
    await mutateAndRefresh(() =>
      api("/api/estimate/contract", {
        method: "POST",
        body: JSON.stringify({ cIndex, includeAmount })
      })
    );
  };

  window.update_info = async (cIndex, target, value) => {
    await mutateAndRefresh(() =>
      api("/api/estimate/update", {
        method: "POST",
        body: JSON.stringify({ cIndex, target, value })
      })
    );
  };

  window.addEventListener("popstate", async () => {
    syncState(readStateFromSearch(window.location.search));
    await refresh({ pushHistory: false, retryAuth: true });
  });

  (async () => {
    try {
      syncState(readStateFromSearch(window.location.search));
      await ensureLogin();
      await refresh({ pushHistory: false, retryAuth: true });
      isBooted = true;
    } catch (err) {
      showMessage(err.message || "초기화에 실패했습니다.", "error");
      alert(err.message || "초기화에 실패했습니다.");
    }
  })();
})();
