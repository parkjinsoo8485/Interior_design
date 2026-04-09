(function () {
  const common = window.AppCommon || {};
  const installSidebarCommon = common.installSidebar;
  const showMessageCommon = common.showMessage;
  const commonApi = common.api;
  const ensureLoginCommon = common.ensureLogin;

  const monthInput = document.getElementById('d');
  const contractList = document.getElementById('contractList');
  const eventBody = document.getElementById('eventBody');
  const messageBox = document.getElementById('statusMessage');
  const toggleMenu = document.getElementById('toggleMenu');
  const sideMenu = document.getElementById('sideMenu');
  const container = document.getElementById('container');

  const state = { d: '', byContract: new Map(), visible: new Map() };

  function installSidebar() {
    installSidebarCommon?.(toggleMenu, sideMenu, container);
  }

  function showMessage(text, level = 'error') {
    showMessageCommon?.(messageBox, text, level);
  }

  async function api(url, options = {}) {
    return commonApi(url, options);
  }

  async function ensureLogin(forcePrompt = false) {
    await ensureLoginCommon({ forcePrompt });
  }

  function renderContracts() {
    const items = [...state.byContract.entries()];
    if (!items.length) {
      contractList.innerHTML = '<li class="empty-line">표시할 계약이 없습니다.</li>';
      return;
    }
    contractList.innerHTML = items.map(([key, value]) => {
      const checked = state.visible.get(key) !== false ? 'checked' : '';
      return `<li><label><input type="checkbox" data-contract="${key}" ${checked}> ${value.title}</label></li>`;
    }).join('');
  }

  function renderEvents() {
    const rows = [];
    for (const [key, bucket] of state.byContract.entries()) {
      if (state.visible.get(key) === false) continue;
      for (const ev of bucket.events) {
        const status = ev.CPV_CONFIRM === 'Y' ? '확정' : ev.CPV_CONFIRM === 'W' ? '대기' : '반려';
        rows.push(`<tr>
          <td>${ev.C_TITLE || ''}</td>
          <td>${ev.CP_TITLE || ''}</td>
          <td>${ev.CPV_NAME || ''}</td>
          <td>${ev.CPV_SCHD_START || ''}</td>
          <td>${ev.CPV_SCHD_END || ''}</td>
          <td>${status}</td>
        </tr>`);
      }
    }
    eventBody.innerHTML = rows.length ? rows.join('') : '<tr><td colspan="6" class="text-center">조회 결과가 없습니다.</td></tr>';
  }

  async function loadEvents() {
    const d = state.d || monthInput.value;
    const data = await api('/api/schedule/events', { method: 'POST', body: JSON.stringify({ d }) });
    const rows = data.row || [];
    state.byContract = new Map();

    rows.forEach((r) => {
      const key = String(r.CONTRACT_INDEX || '');
      if (!state.byContract.has(key)) {
        state.byContract.set(key, { title: r.C_TITLE || '(미지정)', events: [] });
      }
      state.byContract.get(key).events.push(r);
      if (!state.visible.has(key)) state.visible.set(key, true);
    });

    renderContracts();
    renderEvents();
  }

  document.getElementById('searchBtn').addEventListener('click', async () => {
    state.d = monthInput.value;
    const p = new URLSearchParams({ d: state.d }).toString();
    window.history.pushState(null, '', `/schedule.html?${p}`);
    await loadEvents().catch((err) => {
      showMessage(err.message || '일정 조회 실패', 'error');
      alert(err.message || '일정 조회 실패');
    });
  });

  contractList.addEventListener('change', (e) => {
    const checkbox = e.target.closest('input[data-contract]');
    if (!checkbox) return;
    state.visible.set(String(checkbox.dataset.contract || ''), checkbox.checked);
    renderEvents();
  });

  window.addEventListener('popstate', async () => {
    const p = new URLSearchParams(window.location.search);
    state.d = p.get('d') || state.d;
    monthInput.value = state.d;
    await loadEvents().catch(() => {});
  });

  (async () => {
    installSidebar();
    const p = new URLSearchParams(window.location.search);
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    state.d = p.get('d') || month;
    monthInput.value = state.d;

    await ensureLogin();
    await loadEvents();
  })().catch((err) => {
    showMessage(err.message || '초기화 실패', 'error');
    alert(err.message || '초기화 실패');
  });
})();
