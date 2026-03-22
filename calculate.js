(function () {
  const defaults = { keyword: "", listup: "20", page: "1" };
  const state = { ...defaults, totalItems: 0, headerHtml: "", rows: [] };

  const keywordInput = document.getElementById("keyword");
  const tableHeader = document.getElementById("tableHeader");
  const tableBody = document.getElementById("tableBody");
  const pagination = document.getElementById("pagination1");
  const messageBox = document.getElementById("statusMessage");
  const toggleMenu = document.getElementById("toggleMenu");
  const sideMenu = document.getElementById("sideMenu");
  const container = document.getElementById("container");
  let isBooted = false;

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

  function syncFromSearch() {
    const p = new URLSearchParams(window.location.search);
    Object.keys(defaults).forEach((k) => {
      if (p.has(k)) state[k] = p.get(k) || defaults[k];
    });
  }

  function toSearch() {
    return new URLSearchParams({ keyword: state.keyword, listup: state.listup, page: state.page }).toString();
  }

  function writeUrl(mode = 'replace') {
    const url = `/calculate.html?${toSearch()}`;
    if (mode === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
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

  function patchRows() {
    tableBody.querySelectorAll('a[href^="/page/"]').forEach((a) => {
      const href = a.getAttribute('href');
      if (!href) return;
      a.setAttribute('href', `/subpage.html?target=${encodeURIComponent(href)}`);
    });
  }

  function render() {
    keywordInput.value = state.keyword;
    tableHeader.innerHTML = state.headerHtml || '';
    tableBody.innerHTML = state.rows.length ? state.rows.map((r) => r.html).join('\n') : '<div class="empty-box">조회 결과가 없습니다.</div>';
    patchRows();

    const current = Number(state.page || '1');
    const totalPages = Math.max(1, Math.ceil((state.totalItems || 0) / Number(state.listup || '20')));
    const prev = Math.max(1, current - 1);
    const next = Math.min(totalPages, current + 1);
    pagination.innerHTML = [
      `<button class="page-btn" data-page="1" ${current === 1 ? 'disabled' : ''}>&lt;&lt;</button>`,
      `<button class="page-btn" data-page="${prev}" ${current === 1 ? 'disabled' : ''}>&lt;</button>`,
      `<strong class="page-current">${current}</strong>`,
      `<button class="page-btn" data-page="${next}" ${current === totalPages ? 'disabled' : ''}>&gt;</button>`,
      `<button class="page-btn" data-page="${totalPages}" ${current === totalPages ? 'disabled' : ''}>&gt;&gt;</button>`
    ].join('');
  }

  async function fetchList() {
    const data = await api(`/api/calculate?${toSearch()}`);
    if (data.queryString) Object.assign(state, data.queryString);
    state.totalItems = data.totalItems || 0;
    state.headerHtml = data.headerHtml || '';
    state.rows = data.rows || [];
    if (state.rows.length === 0 && Number(state.page) > 1) {
      state.page = String(Number(state.page) - 1);
      return fetchList();
    }
    render();
    writeUrl('replace');
  }

  async function refresh({ pushHistory = false, retryAuth = true } = {}) {
    try {
      showMessage('');
      if (pushHistory && isBooted) writeUrl('push');
      await fetchList();
    } catch (err) {
      if (err.status === 401 && retryAuth) {
        await ensureLogin(true);
        return refresh({ pushHistory: false, retryAuth: false });
      }
      showMessage(err.message || '요청 실패', 'error');
      alert(err.message || '요청 실패');
    }
  }

  document.getElementById('searchBtn').addEventListener('click', async () => {
    state.keyword = keywordInput.value;
    state.page = '1';
    await refresh({ pushHistory: true });
  });

  keywordInput.addEventListener('keyup', async (e) => {
    if (e.key !== 'Enter') return;
    state.keyword = keywordInput.value;
    state.page = '1';
    await refresh({ pushHistory: true });
  });

  pagination.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-page]');
    if (!btn || btn.disabled) return;
    state.page = String(btn.dataset.page || '1');
    await refresh({ pushHistory: true });
  });

  window.addEventListener('popstate', async () => {
    syncFromSearch();
    await refresh({ pushHistory: false, retryAuth: true });
  });

  (async () => {
    installSidebar();
    syncFromSearch();
    await ensureLogin();
    await refresh();
    isBooted = true;
  })().catch((err) => {
    showMessage(err.message || '초기화 실패', 'error');
    alert(err.message || '초기화 실패');
  });
})();
