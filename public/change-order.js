(function () {
  const common = window.AppCommon || {};
  const api = common.api;
  const ensureLogin = common.ensureLogin;
  const installSidebar = common.installSidebar;
  const showMessage = common.showMessage;

  const messageBox = document.getElementById("statusMessage");
  const keywordInput = document.getElementById("keyword");
  const statusFilter = document.getElementById("statusFilter");
  const summaryCards = document.getElementById("summaryCards");
  const orderBody = document.getElementById("orderBody");
  const createBtn = document.getElementById("createBtn");
  const toggleMenu = document.getElementById("toggleMenu");
  const sideMenu = document.getElementById("sideMenu");
  const container = document.getElementById("container");

  const contractTitleInput = document.getElementById("contractTitle");
  const customerNameInput = document.getElementById("customerName");
  const reasonInput = document.getElementById("reason");
  const deltaCostInput = document.getElementById("deltaCost");
  const deltaDaysInput = document.getElementById("deltaDays");

  const state = {
    keyword: "",
    status: "all",
    rows: [],
    summary: { approvedDeltaCost: 0, approvedDeltaDays: 0, pendingCount: 0 }
  };

  function statusLabel(status) {
    const map = {
      requested: "요청",
      quoted: "견적제출",
      approved: "승인",
      rejected: "반려",
      applied: "반영완료"
    };
    return map[status] || status;
  }

  function money(value) {
    return `${Number(value || 0).toLocaleString()}원`;
  }

  function dateText(value) {
    if (!value) return "-";
    const dt = new Date(value);
    return Number.isNaN(dt.getTime()) ? String(value) : dt.toLocaleString("ko-KR", { hour12: false });
  }

  function renderSummary() {
    const cards = [
      { label: "승인/반영 금액", value: money(state.summary.approvedDeltaCost) },
      { label: "승인/반영 일정", value: `${Number(state.summary.approvedDeltaDays || 0)}일` },
      { label: "처리 대기", value: `${Number(state.summary.pendingCount || 0)}건` }
    ];
    summaryCards.innerHTML = cards
      .map((card) => `<div class="summary-item"><span>${card.label}</span><strong>${card.value}</strong></div>`)
      .join("");
  }

  function actionButtons(row) {
    const actions = [];
    if (row.status === "requested") actions.push(`<button class="mini-btn" data-status="quoted" data-id="${row.id}">견적제출</button>`);
    if (row.status === "quoted") actions.push(`<button class="mini-btn" data-status="approved" data-id="${row.id}">승인</button>`);
    if (row.status === "quoted") actions.push(`<button class="mini-btn danger" data-status="rejected" data-id="${row.id}">반려</button>`);
    if (row.status === "approved") actions.push(`<button class="mini-btn" data-status="applied" data-id="${row.id}">반영완료</button>`);
    actions.push(`<button class="mini-btn danger" data-delete="1" data-id="${row.id}">삭제</button>`);
    return actions.join(" ");
  }

  function renderRows() {
    if (!state.rows.length) {
      orderBody.innerHTML = '<tr><td colspan="9" class="text-center">조회 결과가 없습니다.</td></tr>';
      return;
    }

    orderBody.innerHTML = state.rows
      .map(
        (row) => `<tr>
      <td>${row.id}</td>
      <td>${row.contractTitle || "-"}</td>
      <td>${row.customerName || "-"}</td>
      <td>${row.reason || "-"}</td>
      <td class="text-right">${money(row.deltaCost)}</td>
      <td class="text-right">${Number(row.deltaDays || 0)}일</td>
      <td>${statusLabel(row.status)}</td>
      <td>${dateText(row.updatedAt)}</td>
      <td>${actionButtons(row)}</td>
    </tr>`
      )
      .join("");
  }

  async function fetchList() {
    const query = new URLSearchParams({
      keyword: state.keyword,
      status: state.status
    }).toString();
    const data = await api(`/api/change-orders?${query}`);
    state.rows = data.rows || [];
    state.summary = data.summary || state.summary;
    renderSummary();
    renderRows();
  }

  async function refresh() {
    try {
      showMessage?.(messageBox, "", "info");
      await fetchList();
      return true;
    } catch (err) {
      if (err.status === 401) {
        await ensureLogin({ forcePrompt: true });
        return refresh();
      }
      showMessage?.(messageBox, err.message || "조회 실패", "error");
      return false;
    }
  }

  async function mutate(requestFn) {
    try {
      await requestFn();
      await refresh();
    } catch (err) {
      if (err.status === 401) {
        await ensureLogin({ forcePrompt: true });
        return mutate(requestFn);
      }
      showMessage?.(messageBox, err.message || "작업 실패", "error");
    }
  }

  document.getElementById("searchBtn").addEventListener("click", async () => {
    state.keyword = keywordInput.value.trim();
    state.status = statusFilter.value || "all";
    await refresh();
  });

  createBtn.addEventListener("click", async () => {
    const payload = {
      contractTitle: contractTitleInput.value.trim(),
      customerName: customerNameInput.value.trim(),
      reason: reasonInput.value.trim(),
      deltaCost: Number(deltaCostInput.value || 0),
      deltaDays: Number(deltaDaysInput.value || 0)
    };

    await mutate(() =>
      api("/api/change-orders", {
        method: "POST",
        body: JSON.stringify(payload)
      })
    );

    reasonInput.value = "";
    deltaCostInput.value = "";
    deltaDaysInput.value = "";
  });

  orderBody.addEventListener("click", async (e) => {
    const statusBtn = e.target.closest("[data-status]");
    if (statusBtn) {
      const id = Number(statusBtn.dataset.id);
      const status = String(statusBtn.dataset.status || "");
      await mutate(() =>
        api(`/api/change-orders/${id}/status`, {
          method: "PUT",
          body: JSON.stringify({ status })
        })
      );
      return;
    }

    const delBtn = e.target.closest("[data-delete]");
    if (!delBtn) return;
    if (!confirm("변경주문을 삭제하시겠습니까?")) return;
    const id = Number(delBtn.dataset.id);
    await mutate(() =>
      api(`/api/change-orders/${id}`, {
        method: "DELETE"
      })
    );
  });

  (async () => {
    installSidebar?.(toggleMenu, sideMenu, container);
    await ensureLogin({ forcePrompt: false });
    await refresh();
  })().catch((err) => {
    showMessage?.(messageBox, err.message || "초기화 실패", "error");
  });
})();

