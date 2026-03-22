(function () {
  const defaults = {
    keyword: "",
    listup: "10",
    page: "1",
    mip: "Y"
  };

  const state = {
    ...defaults,
    totalItems: 0,
    headerHtml: "",
    rows: []
  };

  const keywordInput = document.getElementById("keyword");
  const headerBox = document.getElementById("materialsHeader");
  const tableBody = document.getElementById("tableBody");
  const pagination = document.getElementById("pagination1");
  const newBtn = document.getElementById("newBtn");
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
    ["keyword", "listup", "page", "mip"].forEach((k) => {
      if (params.has(k)) {
        next[k] = params.get(k) || defaults[k];
      }
    });
    return next;
  }

  function syncState(next) {
    ["keyword", "listup", "page", "mip"].forEach((k) => {
      state[k] = next[k];
    });
  }

  function qs() {
    return new URLSearchParams({
      keyword: state.keyword,
      listup: state.listup,
      page: state.page,
      mip: state.mip
    }).toString();
  }

  function writeUrl(mode = "replace") {
    const url = `/materials.html?${qs()}`;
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

  function toSubpageUrl(path) {
    return `/subpage.html?target=${encodeURIComponent(path)}`;
  }

  function patchRowDom(root) {
    root.querySelectorAll('img[src^="/"]').forEach((img) => {
      img.src = `https://balonaem.com${img.getAttribute("src")}`;
    });

    root.querySelectorAll('a[href^="/page/"]').forEach((a) => {
      const href = a.getAttribute("href");
      if (!href) return;
      a.href = toSubpageUrl(href);
    });
  }

  function renderRows() {
    headerBox.innerHTML = state.headerHtml || "";

    if (!state.rows.length) {
      tableBody.innerHTML = '<div class="empty-box">조회 결과가 없습니다.</div>';
      return;
    }

    tableBody.innerHTML = state.rows.map((r) => r.html).join("\n");
    patchRowDom(tableBody);
  }

  function renderPagination() {
    const current = Number(state.page || "1");
    const totalPages = Math.max(1, Math.ceil((state.totalItems || 0) / Number(state.listup || "10")));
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
      throw error;
    }
    return data;
  }

  async function ensureLogin(forcePrompt = false) {
    const health = await api("/api/health");
    if (!forcePrompt && health.loggedIn) return true;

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
    const data = await api(`/api/materials?${qs()}`);
    if (data.queryString) {
      Object.keys(data.queryString).forEach((k) => {
        if (k in state) state[k] = data.queryString[k];
      });
    }

    state.totalItems = data.totalItems || 0;
    state.headerHtml = data.headerHtml || "";
    state.rows = data.rows || [];

    keywordInput.value = state.keyword;
    newBtn.style.display = state.mip === "Y" ? "none" : "inline-block";
    document.querySelector(".construct-materials")?.classList.toggle("on", state.mip !== "Y");
    document.querySelector(".construct-materials-public")?.classList.toggle("on", state.mip === "Y");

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
      showMessage(err.message || "요청 실패", "error");
      alert(err.message || "요청 실패");
      return false;
    }
  }

  async function mutateAndRefresh(requestFn) {
    try {
      await requestFn();
      await refresh({ pushHistory: false });
    } catch (err) {
      if (err.status === 401) {
        await ensureLogin(true);
        return mutateAndRefresh(requestFn);
      }
      showMessage(err.message || "작업 실패", "error");
      alert(err.message || "작업 실패");
    }
  }

  function toNumberString(val) {
    return String(val || "").replaceAll(",", "").trim();
  }

  tableBody.addEventListener("change", (e) => {
    const input = e.target.closest("input[data-column]");
    if (!input || input.disabled) return;

    const row = input.closest(".item_box, .item-box");
    if (!row) return;

    const mIndex = row.dataset.mi || "";
    const target = input.dataset.column || "";
    let value = input.value;
    if (input.classList.contains("get-change")) value = toNumberString(value);

    mutateAndRefresh(() =>
      api("/api/materials/update", {
        method: "POST",
        body: JSON.stringify({ mIndex, target, value })
      })
    );

    if (["M_AMOUNT_PURCHASE", "M_RATIO_PROFIT", "M_AMOUNT_PRICE"].includes(target)) {
      const purchaseInput = row.querySelector(".M_AMOUNT_PURCHASE");
      const ratioInput = row.querySelector(".M_RATIO_PROFIT");
      const priceInput = row.querySelector(".M_AMOUNT_PRICE");

      let purchase = Number(toNumberString(purchaseInput?.value || 0));
      let ratio = Number(toNumberString(ratioInput?.value || 0));
      let price = Number(toNumberString(priceInput?.value || 0));

      if (target === "M_AMOUNT_PURCHASE" || target === "M_AMOUNT_PRICE") {
        if (purchase > 0) {
          ratio = Math.round((((price - purchase) * 10000) / purchase)) / 100;
          if (ratioInput) ratioInput.value = ratio.toFixed(2);
          mutateAndRefresh(() =>
            api("/api/materials/update", {
              method: "POST",
              body: JSON.stringify({ mIndex, target: "M_RATIO_PROFIT", value: ratio })
            })
          );
        }
      }

      if (target === "M_RATIO_PROFIT") {
        price = purchase + purchase * (ratio / 100);
        if (priceInput) priceInput.value = String(Math.round(price));
        mutateAndRefresh(() =>
          api("/api/materials/update", {
            method: "POST",
            body: JSON.stringify({ mIndex, target: "M_AMOUNT_PRICE", value: price })
          })
        );
      }
    }
  });

  document.getElementById("searchBtn").addEventListener("click", async () => {
    state.keyword = keywordInput.value;
    state.page = "1";
    await refresh({ pushHistory: true });
  });

  keywordInput.addEventListener("keyup", async (e) => {
    if (e.key !== "Enter") return;
    state.keyword = keywordInput.value;
    state.page = "1";
    await refresh({ pushHistory: true });
  });

  pagination.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-page]");
    if (!btn || btn.disabled) return;
    state.page = String(btn.dataset.page || "1");
    await refresh({ pushHistory: true });
  });

  newBtn.addEventListener("click", async () => {
    await mutateAndRefresh(() =>
      api("/api/materials/insert", {
        method: "POST",
        body: JSON.stringify({ mip: state.mip })
      })
    );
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

  window.popup_material_image = function popup_material_image(mIndex) {
    window.open(toSubpageUrl(`/page/popup/construct/material_image.php?mi=${mIndex}`), "_blank");
  };

  window.delete_row = async function delete_row(mIndex) {
    const ok = confirm("자재를 삭제하면 모든 항목에서 해당 자재가 삭제됩니다!\n삭제하시겠습니까?\n(이미 제작된 견적서와는 무관함)");
    if (!ok) return;

    await mutateAndRefresh(() =>
      api("/api/materials/delete", {
        method: "POST",
        body: JSON.stringify({ mIndex })
      })
    );
  };

  window.use_check = async function use_check(mIndex) {
    try {
      const data = await api("/api/materials/use-check", {
        method: "POST",
        body: JSON.stringify({ mIndex })
      });

      if (data.check) {
        await window.delete_row(mIndex);
        return;
      }

      const ok = confirm(`${data.reason || "다른 항목"}\n에서 사용중인 자재입니다.\n삭제를 진행하시겠습니까?`);
      if (!ok) return;

      await mutateAndRefresh(() =>
        api("/api/materials/delete", {
          method: "POST",
          body: JSON.stringify({ mIndex })
        })
      );
    } catch (err) {
      showMessage(err.message || "삭제 확인 실패", "error");
      alert(err.message || "삭제 확인 실패");
    }
  };

  window.insert_row = async function insert_row() {
    await mutateAndRefresh(() =>
      api("/api/materials/insert", {
        method: "POST",
        body: JSON.stringify({ mip: state.mip })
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
      showMessage(err.message || "초기화 실패", "error");
      alert(err.message || "초기화 실패");
    }
  })();
})();
