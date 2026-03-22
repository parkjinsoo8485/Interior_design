(function () {
  const messageBox = document.getElementById('statusMessage');
  const summaryGrid = document.getElementById('summaryGrid');
  const toggleMenu = document.getElementById('toggleMenu');
  const sideMenu = document.getElementById('sideMenu');
  const container = document.getElementById('container');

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

  async function loadSummary() {
    const data = await api('/api/mypage/summary');
    const s = data.summary || {};
    const entries = [
      ['아이디', s.id || '-'],
      ['이름', s.name || '-'],
      ['연락처', s.phone || '-'],
      ['이메일', s.email || '-'],
      ['회사명', s.company || '-']
    ];
    summaryGrid.innerHTML = entries.map(([k, v]) => `<div class="summary-item"><span>${k}</span><strong>${v}</strong></div>`).join('');
  }

  (async () => {
    installSidebar();
    await ensureLogin();
    await loadSummary();
  })().catch((err) => {
    showMessage(err.message || '초기화 실패', 'error');
    alert(err.message || '초기화 실패');
  });
})();
