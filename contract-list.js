(function () {
  const map = {
    sample: { title: '견적&계약관리 - 샘플관리', menu: 'contract-sample', allowNew: true },
    manage: { title: '견적&계약관리 - 계약관리', menu: 'contract-manage', allowNew: true },
    complete: { title: '견적&계약관리 - 완료계약', menu: 'contract-complete', allowNew: true },
    trash: { title: '견적&계약관리 - 휴지통', menu: 'contract-trash', allowNew: false }
  };

  const params = new URLSearchParams(window.location.search);
  const pageType = map[params.get('pageType')] ? params.get('pageType') : 'sample';
  const pageMeta = map[pageType];

  const now = new Date();
  const yearAgo = new Date(now);
  yearAgo.setFullYear(now.getFullYear() - 1);
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const defaults = { sd: fmt(yearAgo), ed: fmt(now), keyword: '', listup: '20', page: '1' };
  const state = { ...defaults, totalItems: 0, headerHtml: '', rows: [] };

  const titleEl = document.getElementById('pageTitle');
  const sdInput = document.getElementById('sd');
  const edInput = document.getElementById('ed');
  const keywordInput = document.getElementById('keyword');
  const tableHeader = document.getElementById('tableHeader');
  const tableBody = document.getElementById('tableBody');
  const pagination = document.getElementById('pagination1');
  const messageBox = document.getElementById('statusMessage');
  const newBtn = document.getElementById('newBtn');
  const toggleMenu = document.getElementById('toggleMenu');
  const sideMenu = document.getElementById('sideMenu');
  const container = document.getElementById('container');
  let isBooted = false;

  titleEl.textContent = pageMeta.title;
  newBtn.style.display = pageMeta.allowNew ? 'inline-block' : 'none';
  document.querySelectorAll('.sub-menu li').forEach((li) => li.classList.remove('on'));
  document.querySelector(`.${pageMeta.menu}`)?.classList.add('on');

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
    return new URLSearchParams({ pageType, sd: state.sd, ed: state.ed, keyword: state.keyword, listup: state.listup, page: state.page }).toString();
  }

  function writeUrl(mode = 'replace') {
    const url = `/contract.html?${toSearch()}`;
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
      a.href = `/subpage.html?target=${encodeURIComponent(href)}`;
    });
    tableBody.querySelectorAll('[onclick]').forEach((el) => {
      const raw = el.getAttribute('onclick') || '';
      const m = raw.match(/window\.open\('([^']+)'/);
      if (!m || !m[1].startsWith('/page/')) return;
      el.setAttribute('onclick', raw.replace(m[1], `/subpage.html?target=${encodeURIComponent(m[1])}`));
    });
  }

  function render() {
    sdInput.value = state.sd;
    edInput.value = state.ed;
    keywordInput.value = state.keyword;

    const showDate = pageType === 'complete' || pageType === 'trash';
    sdInput.style.display = showDate ? 'inline-block' : 'none';
    edInput.style.display = showDate ? 'inline-block' : 'none';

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
    const data = await api(`/api/contract/list?pageType=${pageType}&sd=${encodeURIComponent(state.sd)}&ed=${encodeURIComponent(state.ed)}&keyword=${encodeURIComponent(state.keyword)}&listup=${encodeURIComponent(state.listup)}&page=${encodeURIComponent(state.page)}`);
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

  async function mutate(fn) {
    try {
      await fn();
      await refresh();
    } catch (err) {
      showMessage(err.message || '작업 실패', 'error');
      alert(err.message || '작업 실패');
    }
  }

  document.getElementById('searchBtn').addEventListener('click', async () => {
    state.sd = sdInput.value || state.sd;
    state.ed = edInput.value || state.ed;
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

  sdInput.addEventListener('change', async () => {
    state.sd = sdInput.value;
    state.page = '1';
    await refresh({ pushHistory: true });
  });

  edInput.addEventListener('change', async () => {
    state.ed = edInput.value;
    state.page = '1';
    await refresh({ pushHistory: true });
  });

  pagination.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-page]');
    if (!btn || btn.disabled) return;
    state.page = String(btn.dataset.page || '1');
    await refresh({ pushHistory: true });
  });

  document.getElementById('newBtn').addEventListener('click', async () => {
    if (!pageMeta.allowNew) return;
    await mutate(() => api('/api/estimate/insert', { method: 'POST', body: '{}' }));
  });

  tableBody.addEventListener('change', (e) => {
    const input = e.target.closest('input[data-column],select[data-column]');
    if (!input) return;
    const row = input.closest('.item_box, .item-box');
    if (!row) return;
    const cIndex = row.dataset.ci || row.dataset.cindex || '';
    const target = input.dataset.column || '';
    const value = input.type === 'checkbox' ? (input.checked ? 'Y' : 'N') : input.value;
    if (!cIndex || !target) return;
    mutate(() => api('/api/estimate/update', { method: 'POST', body: JSON.stringify({ cIndex, target, value }) }));
  });

  window.copy_row = async (cIndex) => mutate(() => api('/api/estimate/copy', { method: 'POST', body: JSON.stringify({ cIndex }) }));
  window.delete_row = async (cIndex) => {
    if (!confirm('삭제하시겠습니까?')) return;
    await mutate(() => api('/api/estimate/delete', { method: 'POST', body: JSON.stringify({ cIndex }) }));
  };
  window.contract_row = async (cIndex) => {
    const includeAmount = confirm('게시글에 금액을 포함할까요?') ? 'Y' : 'N';
    await mutate(() => api('/api/estimate/contract', { method: 'POST', body: JSON.stringify({ cIndex, includeAmount }) }));
  };
  window.update_info = async (cIndex, target, value) => mutate(() => api('/api/estimate/update', { method: 'POST', body: JSON.stringify({ cIndex, target, value }) }));
  window.update_row = window.update_info;
  window.estimate_row = async (cIndex) => mutate(() => api('/api/contract/estimate', { method: 'POST', body: JSON.stringify({ cIndex }) }));
  window.restore_row = async (cIndex) => mutate(() => api('/api/contract/restore', { method: 'POST', body: JSON.stringify({ cIndex }) }));
  window.insert_row = async () => mutate(() => api('/api/estimate/insert', { method: 'POST', body: '{}' }));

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
