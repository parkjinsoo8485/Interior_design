(function () {
  const defaults = { keyword: "", listup: "20", page: "1" };
  const state = { ...defaults, totalItems: 0, headerHtml: "", rows: [], groups: [], activeGi: "" };

  const keywordInput = document.getElementById("keyword");
  const tableHeader = document.getElementById("tableHeader");
  const tableBody = document.getElementById("tableBody");
  const pagination = document.getElementById("pagination1");
  const messageBox = document.getElementById("statusMessage");
  const groupWrap = document.getElementById("groupWrap");
  const groupList = document.getElementById("groupList");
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
    const url = `/vendor.html?${toSearch()}`;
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

  function renderGroups() {
    if (!Array.isArray(state.groups) || !state.groups.length) {
      groupList.innerHTML = '<p class="empty-box">그룹이 없습니다.</p>';
      return;
    }

    groupList.innerHTML = state.groups.map((g) => {
      const vendors = (g.vendorList || []).map((v) => {
        const name = v.SUBCONTRACTOR_INDEX === '0' ? v.V_NAME : v.S_NAME;
        return `<p data-vi="${v.V_INDEX}"><span>${name}</span><button class="mini-btn danger" data-del-vendor="1" data-gi="${g.G_INDEX}" data-vi="${v.V_INDEX}">삭제</button></p>`;
      }).join('');
      return `
        <div class="group-item ${String(state.activeGi) === String(g.G_INDEX) ? 'active' : ''}" data-gi="${g.G_INDEX}">
          <div class="group-item-head">
            <input class="group-title" data-gi="${g.G_INDEX}" value="${g.G_TITLE || ''}">
            <button class="mini-btn" data-select-gi="${g.G_INDEX}">선택</button>
            <button class="mini-btn danger" data-del-group="${g.G_INDEX}">그룹삭제</button>
          </div>
          <div class="group-vendors">${vendors || '<p class="empty-line">등록 업체 없음</p>'}</div>
        </div>
      `;
    }).join('');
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

    renderGroups();
  }

  async function fetchGroups() {
    const data = await api('/api/vendor/groups', { method: 'POST', body: '{}' });
    state.groups = data.row || [];
  }

  async function fetchList() {
    const data = await api(`/api/vendor?${toSearch()}`);
    if (data.queryString) Object.assign(state, data.queryString);
    state.totalItems = data.totalItems || 0;
    state.headerHtml = data.headerHtml || '';
    state.rows = data.rows || [];
    if (state.rows.length === 0 && Number(state.page) > 1) {
      state.page = String(Number(state.page) - 1);
      return fetchList();
    }
    await fetchGroups();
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

  tableBody.addEventListener('change', (e) => {
    const input = e.target.closest('input[data-column],select[data-column]');
    if (!input || input.disabled) return;
    const row = input.closest('.item_box, .item-box');
    if (!row) return;
    const vIndex = row.dataset.vi || '';
    const target = input.dataset.column || '';
    const value = input.type === 'checkbox' ? (input.checked ? 'Y' : 'N') : input.value;
    mutate(() => api('/api/vendor/update', { method: 'POST', body: JSON.stringify({ vIndex, target, value }) }));
  });

  tableBody.addEventListener('click', (e) => {
    const del = e.target.closest('[onclick*="delete_row"], .btn-delete');
    if (!del) return;
    const row = del.closest('.item_box, .item-box');
    const vIndex = row?.dataset?.vi;
    if (!vIndex) return;
    if (!confirm('삭제하시겠습니까?')) return;
    mutate(() => api('/api/vendor/delete', { method: 'POST', body: JSON.stringify({ vIndex }) }));
  });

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

  document.getElementById('newBtn').addEventListener('click', async () => {
    await mutate(() => api('/api/vendor/insert', { method: 'POST', body: '{}' }));
  });

  document.getElementById('toggleGroupBtn').addEventListener('click', () => {
    groupWrap.classList.toggle('hidden');
  });

  document.getElementById('addSubBtn').addEventListener('click', async () => {
    const phone = document.getElementById('S_PHONE').value.trim();
    if (!phone) return alert('전화번호를 입력하세요.');
    try {
      const found = await api('/api/vendor/search-subcontractor', { method: 'POST', body: JSON.stringify({ phone }) });
      if (!found.check) return alert(found.reason || '업체를 찾지 못했습니다.');
      const name = `${found.info?.S_NAME || ''} (${found.info?.S_PHONE || ''})`;
      if (!confirm(`${name} 업체를 리스트에 추가할까요?`)) return;
      await mutate(() => api('/api/vendor/add-subcontractor', { method: 'POST', body: JSON.stringify({ sIndex: found.info?.S_INDEX || '' }) }));
    } catch (err) {
      alert(err.message || '업체 검색 실패');
    }
  });

  document.getElementById('addGroupBtn').addEventListener('click', async () => {
    await mutate(() => api('/api/vendor-group/add', { method: 'POST', body: '{}' }));
  });

  groupList.addEventListener('click', (e) => {
    const selectBtn = e.target.closest('[data-select-gi]');
    if (selectBtn) {
      state.activeGi = String(selectBtn.dataset.selectGi || '');
      renderGroups();
      return;
    }

    const delGroup = e.target.closest('[data-del-group]');
    if (delGroup) {
      const gi = String(delGroup.dataset.delGroup || '');
      if (!confirm('그룹을 삭제하시겠습니까?')) return;
      mutate(() => api('/api/vendor-group/remove', { method: 'POST', body: JSON.stringify({ gi }) }));
      return;
    }

    const delVendor = e.target.closest('[data-del-vendor]');
    if (delVendor) {
      const gi = String(delVendor.dataset.gi || '');
      const vi = String(delVendor.dataset.vi || '');
      mutate(() => api('/api/vendor-group/delete-vendor', { method: 'POST', body: JSON.stringify({ gi, vi }) }));
      return;
    }
  });

  groupList.addEventListener('change', (e) => {
    const titleInput = e.target.closest('.group-title');
    if (!titleInput) return;
    const gi = String(titleInput.dataset.gi || '');
    const value = titleInput.value;
    mutate(() => api('/api/vendor-group/update', { method: 'POST', body: JSON.stringify({ gi, target: 'G_TITLE', value }) }));
  });

  tableBody.addEventListener('dblclick', (e) => {
    const row = e.target.closest('.item_box, .item-box');
    if (!row || !state.activeGi) return;
    const vi = String(row.dataset.vi || '');
    if (!vi) return;
    mutate(() => api('/api/vendor-group/add-vendor', { method: 'POST', body: JSON.stringify({ gi: state.activeGi, vi }) }));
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
