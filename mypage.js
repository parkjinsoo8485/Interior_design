(function () {
  const common = window.AppCommon || {};
  const installSidebarCommon = common.installSidebar;
  const showMessageCommon = common.showMessage;
  const commonApi = common.api;
  const ensureLoginCommon = common.ensureLogin;

  const messageBox = document.getElementById('statusMessage');
  const summaryGrid = document.getElementById('summaryGrid');
  const toggleMenu = document.getElementById('toggleMenu');
  const sideMenu = document.getElementById('sideMenu');
  const container = document.getElementById('container');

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
