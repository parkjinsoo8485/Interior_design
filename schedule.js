(function () {
  const monthInput = document.getElementById('d');
  const contractList = document.getElementById('contractList');
  const eventBody = document.getElementById('eventBody');
  const messageBox = document.getElementById('statusMessage');
  const toggleMenu = document.getElementById('toggleMenu');
  const sideMenu = document.getElementById('sideMenu');
  const container = document.getElementById('container');

  const state = { d: '', byContract: new Map(), visible: new Map() };

  function installSidebar() {
    document.querySelectorAll('.gnb > ul > li > a .btn-arrow').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const li = btn.closest('li');
        if (!li) return;
        li.classList.toggle('open');
        btn.textContent = li.classList.contains('open') ? '⌃' : '⌄';
      });
    });
    document.querySelectorAll('.gnb > ul > li > a[href="#"]').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const li = a.closest('li');
        if (!li) return;
        li.classList.toggle('open');
        const arrow = li.querySelector('.btn-arrow');
        if (arrow) arrow.textContent = li.classList.contains('open') ? '⌃' : '⌄';
      });
    });
    toggleMenu.addEventListener('click', () => {
      sideMenu.classList.toggle('on');
      container.classList.toggle('on');
      toggleMenu.textContent = sideMenu.classList.contains('on') ? '>' : '<';
      sessionStorage.setItem('sideMenuIsFolded', String(sideMenu.classList.contains('on')));
    });
    if (JSON.parse(sessionStorage.getItem('sideMenuIsFolded') || 'false') === true) {
      sideMenu.classList.add('on');
      container.classList.add('on');
      toggleMenu.textContent = '>';
    }
  }

  function showMessage(text, level = 'error') {
    messageBox.textContent = text || '';
    messageBox.classList.remove('show', 'ok', 'error', 'info');
    if (!text) return;
    messageBox.classList.add('show', level);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...options });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.reason || data.error || '요청 실패');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function ensureLogin(forcePrompt = false) {
    const health = await api('/api/health');
    if (!forcePrompt && health.loggedIn) return;
    const id = prompt('바로냄 아이디를 입력하세요', health.userId || '') || '';
    const password = prompt('바로냄 비밀번호를 입력하세요', '') || '';
    if (!id || !password) throw new Error('로그인 정보가 필요합니다.');
    const result = await api('/api/login', { method: 'POST', body: JSON.stringify({ id, password }) });
    if (!result.check) throw new Error(result.reason || '로그인 실패');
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
