// ==========================================
// CutiKu — Aplikasi Jadwal & Pengajuan Cuti (Supabase)
// ==========================================

const SUPABASE_URL = 'https://mdbmyfxyaayrwcecekzo.supabase.co';
const SUPABASE_KEY = 'sb_publishable_X4-ZeZfrUnE6n2UpaLsolA_2ZsGYBkk';
const db = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

const STORAGE_KEYS = {
  USERS: 'cutiku_users_v1',
  LEAVES: 'cutiku_leaves_v1',
  HOLIDAYS: 'cutiku_holidays_v1',
  SESSION: 'cutiku_session_v1',
};

const ANNUAL_QUOTA = 12;

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const NATIONAL_HOLIDAYS_2026_2027 = [
  { date: '2026-01-01', name: 'Tahun Baru 2026 Masehi' },
  { date: '2026-01-16', name: 'Isra Mikraj Nabi Muhammad SAW' },
  { date: '2026-02-17', name: 'Tahun Baru Imlek 2577 Kongzili' },
  { date: '2026-03-19', name: 'Hari Suci Nyepi (Tahun Baru Saka 1948)' },
  { date: '2026-03-21', name: 'Hari Raya Idul Fitri 1447 Hijriah' },
  { date: '2026-03-22', name: 'Hari Raya Idul Fitri 1447 Hijriah' },
  { date: '2026-04-03', name: 'Wafat Yesus Kristus' },
  { date: '2026-04-05', name: 'Kebangkitan Yesus Kristus (Paskah)' },
  { date: '2026-05-01', name: 'Hari Buruh Internasional' },
  { date: '2026-05-14', name: 'Kenaikan Yesus Kristus' },
  { date: '2026-05-27', name: 'Hari Raya Idul Adha 1447 Hijriah' },
  { date: '2026-05-31', name: 'Hari Raya Waisak 2570 BE' },
  { date: '2026-06-01', name: 'Hari Lahir Pancasila' },
  { date: '2026-06-16', name: '1 Muharam Tahun Baru Islam 1448 Hijriah' },
  { date: '2026-08-17', name: 'Proklamasi Kemerdekaan RI' },
  { date: '2026-08-25', name: 'Maulid Nabi Muhammad SAW' },
  { date: '2026-12-25', name: 'Kelahiran Yesus Kristus (Natal)' },
  { date: '2027-01-01', name: 'Tahun Baru 2027 Masehi' },
  { date: '2027-05-01', name: 'Hari Buruh Internasional' },
  { date: '2027-08-17', name: 'Proklamasi Kemerdekaan RI' },
  { date: '2027-12-25', name: 'Kelahiran Yesus Kristus (Natal)' },
];

// Helper: Format YYYY-MM-DD in local time
function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatReadableDate(iso) {
  const dt = parseISODate(iso);
  return `${dt.getDate()} ${MONTH_NAMES[dt.getMonth()]} ${dt.getFullYear()}`;
}

function countCalendarDays(startIso, endIso) {
  const s = parseISODate(startIso);
  const e = parseISODate(endIso);
  const diff = Math.round((e - s) / (1000 * 60 * 60 * 24));
  return diff >= 0 ? diff + 1 : 0;
}

function countWorkingDays(startIso, endIso) {
  const s = parseISODate(startIso);
  const e = parseISODate(endIso);
  if (e < s) return 0;
  let count = 0;
  const cur = new Date(s);
  while (cur <= e) {
    const day = cur.getDay();
    const iso = toISODate(cur);
    if (day !== 0 && day !== 6 && !getHolidayByDate(iso)) count++;
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

const AVATAR_COLORS = [
  '#4f46e5', '#0891b2', '#059669', '#d97706', '#db2777', '#7c3aed', '#2563eb',
];

function getUserColor(userId) {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = userId.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getInitials(name) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ==========================================
// Application State
// ==========================================
const state = {
  users: [],
  leaves: [],
  holidays: [],
  currentUser: null,
  viewYear: new Date().getFullYear(),
  viewMonth: new Date().getMonth(),
  selectedStart: '',
  selectedEnd: '',
  selectionStep: 0, // 0 = next click starts new range, 1 = next click completes range
  inspectedDate: toISODate(new Date()),
  filterMember: 'all',
  filterStatus: 'active',
  activeTab: 'calendar',
  approvalFilter: 'pending',
  pendingDecision: null, // { leaveId, action: 'approved' | 'rejected' }
};

function mapLeaveFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    startDate: row.start_date,
    endDate: row.end_date,
    type: row.type,
    reason: row.reason,
    status: row.status,
    managerNote: row.manager_note || '',
    reviewedBy: row.reviewed_by || '',
    createdAt: row.created_at,
  };
}

function mapLeaveToDb(lv) {
  return {
    id: lv.id,
    user_id: lv.userId,
    start_date: lv.startDate,
    end_date: lv.endDate,
    type: lv.type,
    reason: lv.reason,
    status: lv.status,
    manager_note: lv.managerNote || '',
    reviewed_by: lv.reviewedBy || '',
    created_at: lv.createdAt,
  };
}

async function loadState() {
  const rawSession = localStorage.getItem(STORAGE_KEYS.SESSION);

  if (db) {
    try {
      const [usersRes, leavesRes, holidaysRes] = await Promise.all([
        db.from('cutiku_users').select('*').order('created_at', { ascending: true }),
        db.from('cutiku_leaves').select('*').order('created_at', { ascending: false }),
        db.from('cutiku_holidays').select('*').order('date', { ascending: true }),
      ]);

      if (usersRes.error || leavesRes.error || holidaysRes.error) {
        const err = usersRes.error || leavesRes.error || holidaysRes.error;
        console.error('Supabase load error:', err);
        showInfoPopup(
          'Database Supabase Belum Siap',
          `Pastikan Anda sudah menjalankan file supabase-schema.sql di Supabase SQL Editor. (${err.message})`,
          'warning'
        );
      } else {
        state.users = usersRes.data || [];
        state.leaves = (leavesRes.data || []).map(mapLeaveFromDb);
        state.holidays = holidaysRes.data || [];

        if (rawSession) {
          const sessionUserId = JSON.parse(rawSession);
          state.currentUser = state.users.find((u) => u.id === sessionUserId) || null;
        }
        return;
      }
    } catch (e) {
      console.error('Supabase connection error:', e);
    }
  }

  // Fallback localStorage jika offline / belum setup tabel
  const rawUsers = localStorage.getItem(STORAGE_KEYS.USERS);
  const rawLeaves = localStorage.getItem(STORAGE_KEYS.LEAVES);
  const rawHolidays = localStorage.getItem(STORAGE_KEYS.HOLIDAYS);

  state.users = rawUsers ? JSON.parse(rawUsers) : [];
  state.leaves = rawLeaves ? JSON.parse(rawLeaves) : [];
  state.holidays = rawHolidays ? JSON.parse(rawHolidays) : [];

  if (rawSession) {
    const sessionUserId = JSON.parse(rawSession);
    state.currentUser = state.users.find((u) => u.id === sessionUserId) || null;
  }
}

function saveUsers() {
  localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(state.users));
}

function saveLeaves() {
  localStorage.setItem(STORAGE_KEYS.LEAVES, JSON.stringify(state.leaves));
}

function saveHolidays() {
  localStorage.setItem(STORAGE_KEYS.HOLIDAYS, JSON.stringify(state.holidays));
}

function saveSession(userId) {
  if (userId) {
    localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(userId));
  } else {
    localStorage.removeItem(STORAGE_KEYS.SESSION);
  }
}

// ==========================================
// Toast Notifications
// ==========================================
function showToast(message, variant = 'default') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${variant}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3200);
}

// ==========================================
// Auth Logic
// ==========================================
function validateNewPassword(newPassword, confirmPassword) {
  if (newPassword.length < 6) {
    return 'Kata sandi baru minimal 6 karakter.';
  }
  if (newPassword !== confirmPassword) {
    return 'Konfirmasi kata sandi baru tidak cocok.';
  }
  return null;
}

async function updateUserPassword(userId, newPassword) {
  if (db) {
    const { error } = await db
      .from('cutiku_users')
      .update({ password: newPassword })
      .eq('id', userId);
    if (error) {
      return `Gagal memperbarui kata sandi di Supabase: ${error.message}`;
    }
  }

  const target = state.users.find((u) => u.id === userId);
  if (target) {
    target.password = newPassword;
  }
  if (state.currentUser && state.currentUser.id === userId) {
    state.currentUser.password = newPassword;
  }
  saveUsers();
  return null;
}

function showAuthMode(mode) {
  document.querySelectorAll('.auth-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.authTab === mode);
  });
  document.getElementById('login-form').classList.toggle('hidden', mode !== 'login');
  document.getElementById('register-form').classList.toggle('hidden', mode !== 'register');
  document.getElementById('reset-password-form').classList.toggle('hidden', mode !== 'reset');
}

function setupAuthListeners() {
  // Tab switch
  document.querySelectorAll('.auth-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      showAuthMode(tab.dataset.authTab);
    });
  });

  // Switch to Reset Password form
  document.getElementById('forgot-password-btn').addEventListener('click', () => {
    const loginEmail = document.getElementById('login-email').value.trim();
    if (loginEmail) {
      document.getElementById('reset-email').value = loginEmail;
    }
    document.getElementById('reset-error').classList.add('hidden');
    showAuthMode('reset');
  });

  // Back to Login form
  document.getElementById('back-to-login-btn').addEventListener('click', () => {
    document.getElementById('reset-error').classList.add('hidden');
    showAuthMode('login');
  });

  // Reset Password submit
  document.getElementById('reset-password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('reset-email').value.trim().toLowerCase();
    const name = document.getElementById('reset-name').value.trim().toLowerCase();
    const newPassword = document.getElementById('reset-new-password').value;
    const confirmPassword = document.getElementById('reset-confirm-password').value;
    const errorEl = document.getElementById('reset-error');

    const user = state.users.find(
      (u) => u.email.toLowerCase() === email && u.name.trim().toLowerCase() === name
    );
    if (!user) {
      errorEl.textContent = 'Email atau nama lengkap tidak cocok dengan akun terdaftar.';
      errorEl.classList.remove('hidden');
      return;
    }

    const validationError = validateNewPassword(newPassword, confirmPassword);
    if (validationError) {
      errorEl.textContent = validationError;
      errorEl.classList.remove('hidden');
      return;
    }

    const updateError = await updateUserPassword(user.id, newPassword);
    if (updateError) {
      errorEl.textContent = updateError;
      errorEl.classList.remove('hidden');
      return;
    }

    errorEl.classList.add('hidden');
    e.target.reset();
    document.getElementById('login-email').value = user.email;
    document.getElementById('login-password').value = '';
    showAuthMode('login');
    document.getElementById('login-password').focus();
    showToast('Kata sandi berhasil direset! Silakan masuk dengan sandi baru.', 'success');
  });

  // Login submit
  document.getElementById('login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim().toLowerCase();
    const password = document.getElementById('login-password').value;
    const errorEl = document.getElementById('login-error');

    const user = state.users.find((u) => u.email.toLowerCase() === email && u.password === password);
    if (!user) {
      errorEl.textContent = 'Email atau kata sandi tidak cocok.';
      errorEl.classList.remove('hidden');
      return;
    }

    errorEl.classList.add('hidden');
    state.currentUser = user;
    saveSession(user.id);
    enterApp();
    showToast(`Selamat datang, ${user.name}!`, 'success');
  });

  // Register submit
  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim().toLowerCase();
    const division = document.getElementById('reg-division').value.trim();
    const role = document.getElementById('reg-role').value;
    const password = document.getElementById('reg-password').value;
    const errorEl = document.getElementById('reg-error');

    if (state.users.some((u) => u.email.toLowerCase() === email)) {
      errorEl.textContent = 'Email tersebut sudah terdaftar.';
      errorEl.classList.remove('hidden');
      return;
    }

    const newUser = {
      id: `u-${Date.now()}`,
      name,
      email,
      password,
      role,
      division,
    };

    if (db) {
      const { error } = await db.from('cutiku_users').insert(newUser);
      if (error) {
        errorEl.textContent = `Gagal menyimpan ke Supabase: ${error.message}`;
        errorEl.classList.remove('hidden');
        return;
      }
    }

    state.users.push(newUser);
    saveUsers();

    errorEl.classList.add('hidden');
    state.currentUser = newUser;
    saveSession(newUser.id);
    enterApp();
    showToast('Akun berhasil dibuat & disimpan ke Supabase!', 'success');
  });

  // Logout & Mobile Menu
  const mainNav = document.getElementById('main-nav');
  const mobileMenuBtn = document.getElementById('mobile-menu-btn');
  const mobileMenuBackdrop = document.getElementById('mobile-menu-backdrop');

  const closeMobileMenu = () => {
    mainNav?.classList.remove('open');
    mobileMenuBackdrop?.classList.add('hidden');
    mobileMenuBtn?.setAttribute('aria-expanded', 'false');
  };

  mobileMenuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = mainNav.classList.toggle('open');
    mobileMenuBackdrop?.classList.toggle('hidden', !isOpen);
    mobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
  });

  mobileMenuBackdrop?.addEventListener('click', closeMobileMenu);

  document.getElementById('logout-btn').addEventListener('click', () => {
    closeMobileMenu();
    state.currentUser = null;
    saveSession(null);
    document.getElementById('app-view').classList.add('hidden');
    document.getElementById('auth-view').classList.remove('hidden');
  });

  // Change Password modal (logged-in user)
  const passwordModal = document.getElementById('password-modal');
  const closePasswordModal = () => {
    passwordModal.classList.add('hidden');
    document.getElementById('change-password-form').reset();
    document.getElementById('change-password-error').classList.add('hidden');
  };

  document.getElementById('change-password-btn').addEventListener('click', () => {
    closeMobileMenu();
    document.getElementById('change-password-form').reset();
    document.getElementById('change-password-error').classList.add('hidden');
    passwordModal.classList.remove('hidden');
  });

  document.getElementById('password-modal-close-btn').addEventListener('click', closePasswordModal);
  document.getElementById('password-modal-cancel-btn').addEventListener('click', closePasswordModal);
  passwordModal.addEventListener('click', (e) => {
    if (e.target.id === 'password-modal') closePasswordModal();
  });

  document.getElementById('change-password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.currentUser) return;

    const currentPassword = document.getElementById('current-password').value;
    const newPassword = document.getElementById('new-password').value;
    const confirmPassword = document.getElementById('confirm-new-password').value;
    const errorEl = document.getElementById('change-password-error');

    if (currentPassword !== state.currentUser.password) {
      errorEl.textContent = 'Kata sandi saat ini tidak cocok.';
      errorEl.classList.remove('hidden');
      return;
    }

    const validationError = validateNewPassword(newPassword, confirmPassword);
    if (validationError) {
      errorEl.textContent = validationError;
      errorEl.classList.remove('hidden');
      return;
    }

    if (newPassword === currentPassword) {
      errorEl.textContent = 'Kata sandi baru tidak boleh sama dengan kata sandi saat ini.';
      errorEl.classList.remove('hidden');
      return;
    }

    const updateError = await updateUserPassword(state.currentUser.id, newPassword);
    if (updateError) {
      errorEl.textContent = updateError;
      errorEl.classList.remove('hidden');
      return;
    }

    closePasswordModal();
    showToast('Kata sandi berhasil diperbarui!', 'success');
  });
}

// ==========================================
// Helpers for Leave Data & Holidays
// ==========================================
function getUserById(userId) {
  return state.users.find((u) => u.id === userId) || { name: 'Pengguna', division: '-', role: 'member' };
}

function getHolidayByDate(isoDate) {
  return state.holidays.find((h) => h.date === isoDate) || null;
}

function getUsedQuotaDays(userId) {
  return state.leaves
    .filter((l) => l.userId === userId && l.status === 'approved' && l.type === 'Cuti Tahunan')
    .reduce((sum, l) => sum + countWorkingDays(l.startDate, l.endDate), 0);
}

function getPendingQuotaDays(userId) {
  return state.leaves
    .filter((l) => l.userId === userId && l.status === 'pending' && l.type === 'Cuti Tahunan')
    .reduce((sum, l) => sum + countWorkingDays(l.startDate, l.endDate), 0);
}

function getRemainingAnnualQuota(userId) {
  return Math.max(0, ANNUAL_QUOTA - getUsedQuotaDays(userId) - getPendingQuotaDays(userId));
}

function getOwnActiveLeaveOnDate(userId, isoDate) {
  return (
    state.leaves.find(
      (l) => l.userId === userId && l.status !== 'rejected' && isoDate >= l.startDate && isoDate <= l.endDate
    ) || null
  );
}

function showInfoPopup(title, message, variant = 'warning') {
  const modal = document.getElementById('info-modal');
  const iconEl = document.getElementById('info-modal-icon');
  document.getElementById('info-modal-title').textContent = title;
  document.getElementById('info-modal-message').textContent = message;

  iconEl.className = `info-modal-icon ${variant}`;
  iconEl.textContent = variant === 'danger' ? '✕' : variant === 'warning' ? '!' : 'i';
  modal.classList.remove('hidden');
}

function closeInfoPopup() {
  document.getElementById('info-modal').classList.add('hidden');
}

function getLeavesOnDate(isoDate, { memberFilter = 'all', statusFilter = 'active' } = {}) {
  return state.leaves.filter((l) => {
    if (isoDate < l.startDate || isoDate > l.endDate) return false;
    if (memberFilter !== 'all' && l.userId !== memberFilter) return false;
    if (statusFilter === 'active' && l.status === 'rejected') return false;
    if (statusFilter === 'approved' && l.status !== 'approved') return false;
    if (statusFilter === 'pending' && l.status !== 'pending') return false;
    return true;
  });
}

function getOverlappingLeaves(startIso, endIso, excludeUserId = null) {
  if (!startIso || !endIso || endIso < startIso) return [];
  return state.leaves.filter((l) => {
    if (l.status === 'rejected') return false;
    if (excludeUserId && l.userId === excludeUserId) return false;
    return l.startDate <= endIso && l.endDate >= startIso;
  });
}

function statusLabel(status) {
  if (status === 'approved') return 'Disetujui';
  if (status === 'pending') return 'Menunggu';
  return 'Ditolak';
}

// ==========================================
// Render App
// ==========================================
function enterApp() {
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');
  state.activeTab = 'calendar';
  renderApp();
}

function renderApp() {
  const user = state.currentUser;
  if (!user) return;

  // Topbar user info
  document.getElementById('user-avatar').textContent = getInitials(user.name);
  document.getElementById('user-name').textContent = user.name;
  const roleBadge = document.getElementById('user-role-badge');
  roleBadge.textContent = user.role === 'manager' ? 'Manager' : 'Member';
  roleBadge.className = `role-badge ${user.role}`;

  // Show/hide Manager approval tab (desktop + mobile)
  const navApprovals = document.getElementById('nav-approvals');
  const mobileNavApprovals = document.getElementById('mobile-nav-approvals');
  navApprovals.classList.toggle('hidden', user.role !== 'manager');
  if (mobileNavApprovals) {
    mobileNavApprovals.classList.toggle('hidden', user.role !== 'manager');
  }

  const pendingCount = state.leaves.filter((l) => l.status === 'pending').length;
  const badge = document.getElementById('pending-badge');
  const mobileBadge = document.getElementById('mobile-pending-badge');
  badge.textContent = pendingCount;
  badge.classList.toggle('hidden', pendingCount === 0);
  if (mobileBadge) {
    mobileBadge.textContent = pendingCount;
    mobileBadge.classList.toggle('hidden', pendingCount === 0);
  }

  // If current user is member and was on approvals tab, switch back
  if (user.role !== 'manager' && state.activeTab === 'approvals') {
    state.activeTab = 'calendar';
  }

  switchTab(state.activeTab);
  populateMemberFilter();
  renderStats();
  renderCalendar();
  renderInspector();
  renderLeaveFormHelpers();
  renderMyLeaves();
  renderHolidays();
  if (user.role === 'manager') {
    renderApprovals();
  }
}

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === tabName);
  });
  document.querySelectorAll('.mobile-nav-btn[data-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === tabName);
  });
  document.getElementById('tab-calendar').classList.toggle('hidden', tabName !== 'calendar');
  document.getElementById('tab-my-leaves').classList.toggle('hidden', tabName !== 'my-leaves');
  document.getElementById('tab-approvals').classList.toggle('hidden', tabName !== 'approvals');
  document.getElementById('tab-holidays').classList.toggle('hidden', tabName !== 'holidays');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function populateMemberFilter() {
  const select = document.getElementById('filter-member');
  const current = state.filterMember;
  select.innerHTML = '<option value="all">Semua Anggota</option>';
  state.users.forEach((u) => {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = `${u.name} (${u.role === 'manager' ? 'Mgr' : 'Mbr'})`;
    select.appendChild(opt);
  });
  select.value = current;
}

function renderStats() {
  const todayIso = toISODate(new Date());
  const onLeaveToday = getLeavesOnDate(todayIso, { statusFilter: 'approved' }).length;
  const pendingAll = state.leaves.filter((l) => l.status === 'pending').length;
  const usedQuota = getUsedQuotaDays(state.currentUser.id);
  const pendingQuota = getPendingQuotaDays(state.currentUser.id);
  const remaining = getRemainingAnnualQuota(state.currentUser.id);
  const myPending = state.leaves.filter(
    (l) => l.userId === state.currentUser.id && l.status === 'pending'
  ).length;

  document.getElementById('quota-pill').textContent = `Sisa: ${remaining} hari`;

  const grid = document.getElementById('stats-grid');
  grid.innerHTML = `
    <div class="stat-card">
      <span class="stat-label">Sisa Cuti Tahunan Anda</span>
      <span class="stat-value">${remaining} Hari</span>
      <span class="stat-sub">${usedQuota} disetujui, ${pendingQuota} menunggu (dari ${ANNUAL_QUOTA})</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Sedang Cuti Hari Ini</span>
      <span class="stat-value">${onLeaveToday} Orang</span>
      <span class="stat-sub">${formatReadableDate(todayIso)}</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Pengajuan Anda Menunggu</span>
      <span class="stat-value">${myPending} Pengajuan</span>
      <span class="stat-sub">Status menunggu persetujuan</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Total Antrean Persetujuan Tim</span>
      <span class="stat-value">${pendingAll} Pengajuan</span>
      <span class="stat-sub">${state.currentUser.role === 'manager' ? 'Perlu tindakan Anda' : 'Menunggu review manager'}</span>
    </div>
  `;
}

// ==========================================
// Calendar Rendering & Selection
// ==========================================
function renderCalendar() {
  const monthLabel = document.getElementById('cal-month-label');
  monthLabel.textContent = `${MONTH_NAMES[state.viewMonth]} ${state.viewYear}`;

  const grid = document.getElementById('calendar-grid');
  grid.innerHTML = '';

  const firstDayOfMonth = new Date(state.viewYear, state.viewMonth, 1);
  const startOffset = firstDayOfMonth.getDay();
  const gridStartDate = new Date(state.viewYear, state.viewMonth, 1 - startOffset);
  const todayIso = toISODate(new Date());

  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(gridStartDate);
    cellDate.setDate(gridStartDate.getDate() + i);
    const iso = toISODate(cellDate);
    const isOtherMonth = cellDate.getMonth() !== state.viewMonth;
    const isWeekend = cellDate.getDay() === 0 || cellDate.getDay() === 6;
    const holiday = getHolidayByDate(iso);

    const cell = document.createElement('div');
    cell.className = 'cal-cell';
    if (isOtherMonth) cell.classList.add('other-month');
    if (isWeekend) cell.classList.add('weekend');
    if (holiday) cell.classList.add('holiday');
    if (iso === todayIso) cell.classList.add('today');
    if (iso === state.inspectedDate) cell.classList.add('inspected');

    if (state.selectedStart && state.selectedEnd) {
      if (iso >= state.selectedStart && iso <= state.selectedEnd) {
        cell.classList.add('in-range');
      }
      if (iso === state.selectedStart || iso === state.selectedEnd) {
        cell.classList.add('range-edge');
      }
    }

    const leaves = getLeavesOnDate(iso, {
      memberFilter: state.filterMember,
      statusFilter: state.filterStatus,
    });

    const hasApproved = leaves.some((lv) => lv.status === 'approved');
    const hasPending = leaves.some((lv) => lv.status === 'pending');
    if (!isWeekend && !holiday) {
      if (hasApproved) cell.classList.add('has-approved');
      if (hasPending) cell.classList.add('has-pending');
    }

    const header = document.createElement('div');
    header.className = 'cal-day-header';
    header.innerHTML = `<span class="cal-day-num">${cellDate.getDate()}</span>`;
    cell.appendChild(header);

    const eventsWrap = document.createElement('div');
    eventsWrap.className = 'cal-events';

    if (holiday) {
      const holPill = document.createElement('div');
      holPill.className = 'cal-pill holiday';
      holPill.title = `Tanggal Merah: ${holiday.name}`;
      holPill.textContent = holiday.name;
      eventsWrap.appendChild(holPill);
    }

    const maxVisible = holiday ? 2 : 3;
    leaves.slice(0, maxVisible).forEach((lv) => {
      const owner = getUserById(lv.userId);
      const pill = document.createElement('div');
      pill.className = `cal-pill ${lv.status}`;
      pill.title = `${owner.name} — ${lv.type} (${statusLabel(lv.status)})`;
      const prefix = lv.status === 'approved' ? '✓ ' : lv.status === 'pending' ? '⏳ ' : '✕ ';
      pill.textContent = `${prefix}${owner.name.split(' ')[0]}`;
      eventsWrap.appendChild(pill);
    });

    if (leaves.length > maxVisible) {
      const more = document.createElement('div');
      more.className = 'cal-more';
      more.textContent = `+${leaves.length - maxVisible} lainnya`;
      eventsWrap.appendChild(more);
    }

    cell.appendChild(eventsWrap);

    // Compact dots for handphone view
    if (holiday || leaves.length > 0) {
      const dotsWrap = document.createElement('div');
      dotsWrap.className = 'cal-dots-mobile';
      if (holiday) {
        const hDot = document.createElement('span');
        hDot.className = 'cal-dot-item holiday';
        dotsWrap.appendChild(hDot);
      }
      leaves.slice(0, 4).forEach((lv) => {
        const dot = document.createElement('span');
        dot.className = `cal-dot-item ${lv.status}`;
        dotsWrap.appendChild(dot);
      });
      cell.appendChild(dotsWrap);
    }

    cell.addEventListener('click', () => handleDateClick(iso));
    grid.appendChild(cell);
  }
}

function handleDateClick(iso) {
  state.inspectedDate = iso;
  renderInspector();

  const dt = parseISODate(iso);
  const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;
  if (isWeekend) {
    renderCalendar();
    showInfoPopup(
      'Libur Kantor (Akhir Pekan)',
      `Tanggal ${formatReadableDate(iso)} adalah hari ${dt.getDay() === 0 ? 'Minggu' : 'Sabtu'} (libur kantor) dan tidak dapat dipilih untuk cuti.`,
      'danger'
    );
    return;
  }

  const holiday = getHolidayByDate(iso);
  if (holiday) {
    renderCalendar();
    showInfoPopup(
      'Tanggal Merah / Hari Libur',
      `Tanggal ${formatReadableDate(iso)} adalah hari libur (${holiday.name}) dan tidak dapat dipilih untuk cuti.`,
      'danger'
    );
    return;
  }

  const ownLeave = getOwnActiveLeaveOnDate(state.currentUser.id, iso);
  if (ownLeave) {
    renderCalendar();
    showInfoPopup(
      'Sudah Ada Pengajuan Cuti',
      `Anda sudah memiliki pengajuan cuti (${ownLeave.type}) pada tanggal ${formatReadableDate(iso)} dengan status "${statusLabel(ownLeave.status)}".`,
      'info'
    );
    return;
  }

  if (state.selectionStep === 0 || !state.selectedStart) {
    state.selectedStart = iso;
    state.selectedEnd = iso;
    state.selectionStep = 1;
  } else {
    if (iso < state.selectedStart) {
      state.selectedEnd = state.selectedStart;
      state.selectedStart = iso;
    } else {
      state.selectedEnd = iso;
    }
    state.selectionStep = 0;
  }

  document.getElementById('leave-start').value = state.selectedStart;
  document.getElementById('leave-end').value = state.selectedEnd;
  renderCalendar();
  renderLeaveFormHelpers();
}

function renderInspector() {
  const label = document.getElementById('inspector-date-label');
  const list = document.getElementById('inspector-list');
  const iso = state.inspectedDate;

  if (!iso) {
    label.textContent = 'Pilih tanggal';
    list.innerHTML = '<p class="empty-hint">Klik tanggal pada kalender untuk melihat detail.</p>';
    return;
  }

  label.textContent = formatReadableDate(iso);
  const holiday = getHolidayByDate(iso);
  const leaves = getLeavesOnDate(iso, { statusFilter: 'active' });

  let html = '';
  if (holiday) {
    html += `
      <div class="inspector-item holiday">
        <div>
          <strong>Tanggal Merah</strong>
          <div class="muted-text">${escapeHtml(holiday.name)}</div>
        </div>
        <span class="status-badge rejected">Libur</span>
      </div>
    `;
  }

  if (leaves.length === 0 && !holiday) {
    list.innerHTML = '<p class="empty-hint">Tidak ada anggota yang cuti pada tanggal ini.</p>';
    return;
  }

  html += leaves
    .map((lv) => {
      const owner = getUserById(lv.userId);
      const color = getUserColor(owner.id || lv.userId);
      return `
        <div class="inspector-item">
          <div class="inspector-user">
            <div class="avatar-sm" style="background: ${color}">${getInitials(owner.name)}</div>
            <div>
              <strong>${escapeHtml(owner.name)}</strong>
              <div class="muted-text">${escapeHtml(lv.type)} &bull; ${formatReadableDate(lv.startDate)} – ${formatReadableDate(lv.endDate)}</div>
            </div>
          </div>
          <span class="status-badge ${lv.status}">${statusLabel(lv.status)}</span>
        </div>
      `;
    })
    .join('');

  list.innerHTML = html;
}

function renderLeaveFormHelpers() {
  const startIso = document.getElementById('leave-start').value;
  const endIso = document.getElementById('leave-end').value;
  const summaryEl = document.getElementById('duration-summary');
  const conflictEl = document.getElementById('conflict-alert');

  if (!startIso || !endIso || endIso < startIso) {
    summaryEl.classList.add('hidden');
    conflictEl.classList.add('hidden');
    return;
  }

  const calDays = countCalendarDays(startIso, endIso);
  const workDays = countWorkingDays(startIso, endIso);
  summaryEl.textContent = `Durasi dipilih: ${calDays} hari kalender (${workDays} hari kerja)`;
  summaryEl.classList.remove('hidden');

  const overlaps = getOverlappingLeaves(startIso, endIso, state.currentUser.id);
  if (overlaps.length > 0) {
    const names = overlaps
      .map((l) => {
        const u = getUserById(l.userId);
        return `${escapeHtml(u.name)} (${statusLabel(l.status)}: ${formatReadableDate(l.startDate)} - ${formatReadableDate(l.endDate)})`;
      })
      .join('<br>');
    conflictEl.innerHTML = `<strong>Perhatian: Ada jadwal cuti tim yang beririsan</strong>${names}`;
    conflictEl.classList.remove('hidden');
  } else {
    conflictEl.classList.add('hidden');
  }
}

// ==========================================
// My Leaves & Manager Approvals
// ==========================================
function renderMyLeaves() {
  const container = document.getElementById('my-leaves-list');
  const myLeaves = state.leaves
    .filter((l) => l.userId === state.currentUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (myLeaves.length === 0) {
    container.innerHTML = '<p class="empty-hint">Anda belum memiliki pengajuan cuti. Pilih tanggal di kalender untuk mengajukan.</p>';
    return;
  }

  container.innerHTML = myLeaves
    .map((lv) => {
      const workDays = countWorkingDays(lv.startDate, lv.endDate);
      return `
        <div class="leave-item-card">
          <div class="leave-item-main">
            <div class="leave-item-top">
              <span class="status-badge ${lv.status}">${statusLabel(lv.status)}</span>
              <span class="leave-item-dates">${formatReadableDate(lv.startDate)} — ${formatReadableDate(lv.endDate)} (${workDays} hari kerja)</span>
              <span class="muted-pill">${escapeHtml(lv.type)}</span>
            </div>
            <p class="leave-item-reason">${escapeHtml(lv.reason)}</p>
            ${lv.managerNote
          ? `<div class="leave-item-note"><strong>Catatan Manager (${escapeHtml(lv.reviewedBy || 'Manager')}):</strong> ${escapeHtml(lv.managerNote)}</div>`
          : ''
        }
          </div>
          <div class="leave-item-actions">
            ${lv.status === 'pending'
          ? `<button type="button" class="btn btn-outline btn-sm" data-cancel-leave="${lv.id}">Batalkan</button>`
          : ''
        }
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-cancel-leave]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.cancelLeave;
      if (db) {
        const { error } = await db.from('cutiku_leaves').delete().eq('id', id);
        if (error) {
          showToast(`Gagal membatalkan: ${error.message}`, 'error');
          return;
        }
      }
      state.leaves = state.leaves.filter((l) => l.id !== id);
      saveLeaves();
      renderApp();
      showToast('Pengajuan cuti dibatalkan.');
    });
  });
}

function renderApprovals() {
  const container = document.getElementById('approvals-list');
  let items = [...state.leaves].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (state.approvalFilter === 'pending') {
    items = items.filter((l) => l.status === 'pending');
  } else if (state.approvalFilter === 'processed') {
    items = items.filter((l) => l.status !== 'pending');
  }

  if (items.length === 0) {
    container.innerHTML = '<p class="empty-hint">Tidak ada pengajuan cuti pada kategori ini.</p>';
    return;
  }

  container.innerHTML = items
    .map((lv) => {
      const owner = getUserById(lv.userId);
      const workDays = countWorkingDays(lv.startDate, lv.endDate);
      const overlaps = getOverlappingLeaves(lv.startDate, lv.endDate, lv.userId);
      const isSelf = lv.userId === state.currentUser.id;

      return `
        <div class="leave-item-card">
          <div class="leave-item-main">
            <div class="leave-item-top">
              <strong>${escapeHtml(owner.name)}</strong>
              <span class="muted-pill">${owner.role === 'manager' ? 'Manager' : 'Member'} &bull; ${escapeHtml(owner.division)}</span>
              ${isSelf ? '<span class="quota-pill">Pengajuan Anda</span>' : ''}
              <span class="status-badge ${lv.status}">${statusLabel(lv.status)}</span>
            </div>
            <div class="leave-item-dates">
              ${formatReadableDate(lv.startDate)} — ${formatReadableDate(lv.endDate)} (${workDays} hari kerja) &bull; ${escapeHtml(lv.type)}
            </div>
            <p class="leave-item-reason">${escapeHtml(lv.reason)}</p>
            ${overlaps.length > 0
          ? `<div class="conflict-alert"><strong>Bentrok Jadwal:</strong> ${overlaps.map((o) => escapeHtml(getUserById(o.userId).name)).join(', ')} juga cuti di rentang tanggal ini.</div>`
          : ''
        }
            ${lv.managerNote
          ? `<div class="leave-item-note"><strong>Catatan (${escapeHtml(lv.reviewedBy || 'Manager')}):</strong> ${escapeHtml(lv.managerNote)}</div>`
          : ''
        }
          </div>
          <div class="leave-item-actions">
            ${lv.status === 'pending'
          ? `
                  <button type="button" class="btn btn-success btn-sm" data-decision="approved" data-leave-id="${lv.id}">Setujui</button>
                  <button type="button" class="btn btn-danger btn-sm" data-decision="rejected" data-leave-id="${lv.id}">Tolak</button>
                `
          : ''
        }
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-decision]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openDecisionModal(btn.dataset.leaveId, btn.dataset.decision);
    });
  });
}

function openDecisionModal(leaveId, action) {
  const lv = state.leaves.find((l) => l.id === leaveId);
  if (!lv) return;
  const owner = getUserById(lv.userId);

  state.pendingDecision = { leaveId, action };
  document.getElementById('modal-title').textContent =
    action === 'approved' ? 'Setujui Pengajuan Cuti' : 'Tolak Pengajuan Cuti';
  document.getElementById('modal-body').innerHTML = `
    <strong>${escapeHtml(owner.name)}</strong> mengajukan <strong>${escapeHtml(lv.type)}</strong><br>
    Tanggal: ${formatReadableDate(lv.startDate)} — ${formatReadableDate(lv.endDate)}<br>
    Alasan: ${escapeHtml(lv.reason)}
  `;
  document.getElementById('decision-note').value = '';

  const confirmBtn = document.getElementById('modal-confirm-btn');
  confirmBtn.textContent = action === 'approved' ? 'Ya, Setujui' : 'Ya, Tolak';
  confirmBtn.className = `btn ${action === 'approved' ? 'btn-success' : 'btn-danger'}`;

  document.getElementById('decision-modal').classList.remove('hidden');
}

function closeDecisionModal() {
  state.pendingDecision = null;
  document.getElementById('decision-modal').classList.add('hidden');
}

// ==========================================
// Event Listeners Setup
// ==========================================
function setupAppListeners() {
  // Navigation tabs (sidebar + hamburger menu)
  document.querySelectorAll('.nav-btn[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.nav);
      document.getElementById('main-nav')?.classList.remove('open');
      document.getElementById('mobile-menu-backdrop')?.classList.add('hidden');
      document.getElementById('mobile-menu-btn')?.setAttribute('aria-expanded', 'false');
    });
  });

  // Calendar navigation
  document.getElementById('prev-month-btn').addEventListener('click', () => {
    if (state.viewMonth === 0) {
      state.viewMonth = 11;
      state.viewYear--;
    } else {
      state.viewMonth--;
    }
    renderCalendar();
  });

  document.getElementById('next-month-btn').addEventListener('click', () => {
    if (state.viewMonth === 11) {
      state.viewMonth = 0;
      state.viewYear++;
    } else {
      state.viewMonth++;
    }
    renderCalendar();
  });

  document.getElementById('today-btn').addEventListener('click', () => {
    const now = new Date();
    state.viewYear = now.getFullYear();
    state.viewMonth = now.getMonth();
    state.inspectedDate = toISODate(now);
    renderCalendar();
    renderInspector();
  });

  // Filters
  document.getElementById('filter-member').addEventListener('change', (e) => {
    state.filterMember = e.target.value;
    renderCalendar();
  });

  document.getElementById('filter-status').addEventListener('change', (e) => {
    state.filterStatus = e.target.value;
    renderCalendar();
  });

  // Date inputs sync with calendar
  const startInput = document.getElementById('leave-start');
  const endInput = document.getElementById('leave-end');

  const syncDatesFromInputs = () => {
    state.selectedStart = startInput.value;
    state.selectedEnd = endInput.value;
    state.selectionStep = 0;
    if (startInput.value) {
      state.inspectedDate = startInput.value;
    }
    renderCalendar();
    renderInspector();
    renderLeaveFormHelpers();
  };

  startInput.addEventListener('change', syncDatesFromInputs);
  endInput.addEventListener('change', syncDatesFromInputs);

  document.getElementById('clear-dates-btn').addEventListener('click', () => {
    state.selectedStart = '';
    state.selectedEnd = '';
    state.selectionStep = 0;
    startInput.value = '';
    endInput.value = '';
    renderCalendar();
    renderLeaveFormHelpers();
  });

  // Leave submission (for both Member and Manager)
  document.getElementById('leave-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const startDate = startInput.value;
    const endDate = endInput.value;
    const type = document.getElementById('leave-type').value;
    const reason = document.getElementById('leave-reason').value.trim();

    if (!startDate || !endDate) {
      showInfoPopup('Tanggal Belum Dipilih', 'Silakan pilih tanggal mulai dan tanggal selesai cuti terlebih dahulu.', 'warning');
      return;
    }
    if (endDate < startDate) {
      showInfoPopup('Rentang Tanggal Tidak Valid', 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.', 'warning');
      return;
    }

    const startDay = parseISODate(startDate).getDay();
    const endDay = parseISODate(endDate).getDay();
    if (startDay === 0 || startDay === 6 || endDay === 0 || endDay === 6) {
      const weekendDate = startDay === 0 || startDay === 6 ? startDate : endDate;
      const weekendName = parseISODate(weekendDate).getDay() === 0 ? 'Minggu' : 'Sabtu';
      showInfoPopup(
        'Libur Kantor (Akhir Pekan)',
        `Tanggal ${formatReadableDate(weekendDate)} adalah hari ${weekendName} (libur kantor) dan tidak dapat dipilih untuk cuti.`,
        'danger'
      );
      return;
    }

    const startHoliday = getHolidayByDate(startDate);
    const endHoliday = getHolidayByDate(endDate);
    if (startHoliday || endHoliday) {
      const h = startHoliday || endHoliday;
      showInfoPopup(
        'Tanggal Merah / Hari Libur',
        `Tanggal ${formatReadableDate(h.date)} adalah hari libur (${h.name}) dan tidak dapat dipilih untuk cuti.`,
        'danger'
      );
      return;
    }

    const workDays = countWorkingDays(startDate, endDate);
    if (workDays === 0) {
      showInfoPopup(
        'Tidak Ada Hari Kerja',
        'Rentang tanggal yang Anda pilih hanya berisi akhir pekan atau tanggal merah/hari libur.',
        'warning'
      );
      return;
    }

    const ownOverlap = state.leaves.find(
      (l) =>
        l.userId === state.currentUser.id &&
        l.status !== 'rejected' &&
        l.startDate <= endDate &&
        l.endDate >= startDate
    );
    if (ownOverlap) {
      showInfoPopup(
        'Jadwal Cuti Bertabrakan',
        `Anda sudah memiliki pengajuan cuti (${ownOverlap.type}) pada ${formatReadableDate(ownOverlap.startDate)} — ${formatReadableDate(ownOverlap.endDate)} dengan status "${statusLabel(ownOverlap.status)}".`,
        'info'
      );
      return;
    }

    if (type === 'Cuti Tahunan') {
      const remaining = getRemainingAnnualQuota(state.currentUser.id);
      if (remaining <= 0) {
        showInfoPopup(
          'Kuota Cuti Tahunan Habis',
          `Seluruh kuota cuti tahunan Anda (${ANNUAL_QUOTA} hari) sudah digunakan atau sedang menunggu persetujuan.`,
          'warning'
        );
        return;
      }
      if (workDays > remaining) {
        showInfoPopup(
          'Kuota Cuti Tidak Mencukupi',
          `Sisa kuota cuti tahunan Anda hanya ${remaining} hari, sedangkan pengajuan ini membutuhkan ${workDays} hari kerja.`,
          'warning'
        );
        return;
      }
    }

    const newLeave = {
      id: `lv-${Date.now()}`,
      userId: state.currentUser.id,
      startDate,
      endDate,
      type,
      reason,
      status: 'pending',
      managerNote: '',
      reviewedBy: '',
      createdAt: new Date().toISOString(),
    };

    if (db) {
      const { error } = await db.from('cutiku_leaves').insert(mapLeaveToDb(newLeave));
      if (error) {
        showToast(`Gagal mengirim ke Supabase: ${error.message}`, 'error');
        return;
      }
    }

    state.leaves.push(newLeave);
    saveLeaves();

    // Reset form
    document.getElementById('leave-reason').value = '';
    state.selectedStart = '';
    state.selectedEnd = '';
    state.selectionStep = 0;
    startInput.value = '';
    endInput.value = '';

    renderApp();
    showToast('Pengajuan cuti berhasil dikirim!', 'success');
  });

  // Approval filter chips
  document.querySelectorAll('[data-approval-filter]').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('[data-approval-filter]').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.approvalFilter = chip.dataset.approvalFilter;
      renderApprovals();
    });
  });

  // Decision modal listeners
  document.getElementById('modal-close-btn').addEventListener('click', closeDecisionModal);
  document.getElementById('modal-cancel-btn').addEventListener('click', closeDecisionModal);
  document.getElementById('decision-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.pendingDecision) return;

    const { leaveId, action } = state.pendingDecision;
    const note = document.getElementById('decision-note').value.trim();
    const lv = state.leaves.find((l) => l.id === leaveId);

    if (lv) {
      if (db) {
        const { error } = await db
          .from('cutiku_leaves')
          .update({ status: action, manager_note: note, reviewed_by: state.currentUser.name })
          .eq('id', leaveId);
        if (error) {
          showToast(`Gagal memperbarui Supabase: ${error.message}`, 'error');
          return;
        }
      }
      lv.status = action;
      lv.managerNote = note;
      lv.reviewedBy = state.currentUser.name;
      saveLeaves();
      renderApp();
      showToast(
        action === 'approved' ? 'Pengajuan cuti disetujui.' : 'Pengajuan cuti ditolak.',
        action === 'approved' ? 'success' : 'error'
      );
    }
    closeDecisionModal();
  });

  // Info popup modal listeners
  document.getElementById('info-modal-ok-btn').addEventListener('click', closeInfoPopup);
  document.getElementById('info-modal').addEventListener('click', (e) => {
    if (e.target.id === 'info-modal') closeInfoPopup();
  });

  // Holiday form listener (Manager: Add & Update)
  document.getElementById('holiday-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.currentUser?.role !== 'manager') return;

    const editId = document.getElementById('holiday-edit-id').value;
    const date = document.getElementById('holiday-date').value;
    const name = document.getElementById('holiday-name').value.trim();
    if (!date || !name) return;

    const duplicate = state.holidays.find((h) => h.date === date && h.id !== editId);
    if (duplicate) {
      showInfoPopup('Tanggal Merah Sudah Ada', `Tanggal ${formatReadableDate(date)} sudah terdaftar sebagai "${duplicate.name}".`, 'info');
      return;
    }

    if (editId) {
      const target = state.holidays.find((h) => h.id === editId);
      if (target) {
        if (db) {
          const { error } = await db.from('cutiku_holidays').update({ date, name }).eq('id', editId);
          if (error) {
            showToast(`Gagal update Supabase: ${error.message}`, 'error');
            return;
          }
        }
        target.date = date;
        target.name = name;
        saveHolidays();
        resetHolidayForm();
        renderApp();
        showToast('Tanggal merah berhasil diperbarui!', 'success');
      }
      return;
    }

    const newHoliday = { id: `hol-${Date.now()}`, date, name };
    if (db) {
      const { error } = await db.from('cutiku_holidays').insert(newHoliday);
      if (error) {
        showToast(`Gagal menyimpan ke Supabase: ${error.message}`, 'error');
        return;
      }
    }
    state.holidays.push(newHoliday);
    saveHolidays();
    resetHolidayForm();
    renderApp();
    showToast('Tanggal merah berhasil ditambahkan!', 'success');
  });

  document.getElementById('holiday-cancel-edit-btn').addEventListener('click', resetHolidayForm);

  document.getElementById('load-national-holidays-btn').addEventListener('click', async () => {
    if (state.currentUser?.role !== 'manager') return;
    let added = 0;
    let updated = 0;

    NATIONAL_HOLIDAYS_2026_2027.forEach((item, idx) => {
      const existing = state.holidays.find((h) => h.date === item.date);
      if (existing) {
        if (existing.name !== item.name) {
          existing.name = item.name;
          updated++;
        }
      } else {
        state.holidays.push({ id: `hol-${Date.now()}-${idx}`, date: item.date, name: item.name });
        added++;
      }
    });

    if (db) {
      const { error } = await db.from('cutiku_holidays').upsert(state.holidays);
      if (error) {
        showToast(`Gagal menyimpan ke Supabase: ${error.message}`, 'error');
        return;
      }
    }
    saveHolidays();
    renderApp();
    showToast(`Libur Nasional 2026–2027 dimuat: ${added} ditambah, ${updated} diperbarui.`, 'success');
  });

  document.getElementById('holiday-bulk-btn').addEventListener('click', async () => {
    if (state.currentUser?.role !== 'manager') return;
    const raw = document.getElementById('holiday-bulk-input').value.trim();
    if (!raw) {
      showToast('Masukkan daftar tanggal merah terlebih dahulu.', 'error');
      return;
    }

    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let added = 0;
    let updated = 0;
    let invalid = 0;

    lines.forEach((line, idx) => {
      const match = line.match(/^(\d{4}-\d{2}-\d{2})\s*[,;\t-]\s*(.+)$/);
      if (!match) {
        invalid++;
        return;
      }
      const date = match[1];
      const name = match[2].trim();
      const existing = state.holidays.find((h) => h.date === date);
      if (existing) {
        existing.name = name;
        updated++;
      } else {
        state.holidays.push({ id: `hol-${Date.now()}-${idx}`, date, name });
        added++;
      }
    });

    if (added === 0 && updated === 0) {
      showToast('Format baris tidak valid. Gunakan: YYYY-MM-DD, Nama Libur', 'error');
      return;
    }

    if (db) {
      const { error } = await db.from('cutiku_holidays').upsert(state.holidays);
      if (error) {
        showToast(`Gagal impor ke Supabase: ${error.message}`, 'error');
        return;
      }
    }

    saveHolidays();
    document.getElementById('holiday-bulk-input').value = '';
    renderApp();
    showToast(
      `Berhasil: ${added} ditambah, ${updated} diperbarui${invalid ? `, ${invalid} baris dilewati` : ''}.`,
      'success'
    );
  });
}

function resetHolidayForm() {
  document.getElementById('holiday-edit-id').value = '';
  document.getElementById('holiday-date').value = '';
  document.getElementById('holiday-name').value = '';
  document.getElementById('holiday-form-title').textContent = 'Tambah Tanggal Merah';
  document.getElementById('holiday-submit-btn').textContent = 'Simpan Tanggal Merah';
  document.getElementById('holiday-cancel-edit-btn').classList.add('hidden');
}

// ==========================================
// Holidays Tab Rendering
// ==========================================
function renderHolidays() {
  const isManager = state.currentUser?.role === 'manager';
  const formCard = document.getElementById('holiday-form-card');
  const workspace = document.querySelector('.holidays-workspace');
  formCard.classList.toggle('hidden', !isManager);
  workspace.classList.toggle('single-col', !isManager);

  const list = document.getElementById('holidays-list');
  const sorted = [...state.holidays].sort((a, b) => a.date.localeCompare(b.date));

  if (sorted.length === 0) {
    list.innerHTML = '<p class="empty-hint">Belum ada tanggal merah yang ditambahkan.</p>';
    return;
  }

  list.innerHTML = sorted
    .map(
      (h) => `
      <div class="leave-item-card">
        <div class="leave-item-main">
          <div class="leave-item-top">
            <span class="status-badge rejected">Tanggal Merah</span>
            <span class="leave-item-dates">${formatReadableDate(h.date)}</span>
          </div>
          <p class="leave-item-reason">${escapeHtml(h.name)}</p>
        </div>
        <div class="leave-item-actions">
          ${isManager
          ? `
                <button type="button" class="btn btn-outline btn-sm" data-edit-holiday="${h.id}">Edit</button>
                <button type="button" class="btn btn-outline btn-sm" data-delete-holiday="${h.id}">Hapus</button>
              `
          : ''
        }
        </div>
      </div>
    `
    )
    .join('');

  if (isManager) {
    list.querySelectorAll('[data-edit-holiday]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const h = state.holidays.find((item) => item.id === btn.dataset.editHoliday);
        if (!h) return;
        document.getElementById('holiday-edit-id').value = h.id;
        document.getElementById('holiday-date').value = h.date;
        document.getElementById('holiday-name').value = h.name;
        document.getElementById('holiday-form-title').textContent = 'Edit Tanggal Merah';
        document.getElementById('holiday-submit-btn').textContent = 'Update Tanggal Merah';
        document.getElementById('holiday-cancel-edit-btn').classList.remove('hidden');
        document.getElementById('holiday-form-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    list.querySelectorAll('[data-delete-holiday]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.deleteHoliday;
        if (db) {
          const { error } = await db.from('cutiku_holidays').delete().eq('id', id);
          if (error) {
            showToast(`Gagal menghapus dari Supabase: ${error.message}`, 'error');
            return;
          }
        }
        state.holidays = state.holidays.filter((h) => h.id !== id);
        saveHolidays();
        if (document.getElementById('holiday-edit-id').value === id) {
          resetHolidayForm();
        }
        renderApp();
        showToast('Tanggal merah dihapus.');
      });
    });
  }
}

// ==========================================
// Bootstrap
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
  await loadState();
  setupAuthListeners();
  setupAppListeners();

  if (state.currentUser) {
    enterApp();
  }
});

// Helpers for Leave Data & Holidays
// ==========================================
function getUserById(userId) {
  return state.users.find((u) => u.id === userId) || { name: 'Pengguna', division: '-', role: 'member' };
}

function getHolidayByDate(isoDate) {
  return state.holidays.find((h) => h.date === isoDate) || null;
}

function getUsedQuotaDays(userId) {
  return state.leaves
    .filter((l) => l.userId === userId && l.status === 'approved' && l.type === 'Cuti Tahunan')
    .reduce((sum, l) => sum + countWorkingDays(l.startDate, l.endDate), 0);
}

function getPendingQuotaDays(userId) {
  return state.leaves
    .filter((l) => l.userId === userId && l.status === 'pending' && l.type === 'Cuti Tahunan')
    .reduce((sum, l) => sum + countWorkingDays(l.startDate, l.endDate), 0);
}

function getRemainingAnnualQuota(userId) {
  return Math.max(0, ANNUAL_QUOTA - getUsedQuotaDays(userId) - getPendingQuotaDays(userId));
}

function getOwnActiveLeaveOnDate(userId, isoDate) {
  return (
    state.leaves.find(
      (l) => l.userId === userId && l.status !== 'rejected' && isoDate >= l.startDate && isoDate <= l.endDate
    ) || null
  );
}

function showInfoPopup(title, message, variant = 'warning') {
  const modal = document.getElementById('info-modal');
  const iconEl = document.getElementById('info-modal-icon');
  document.getElementById('info-modal-title').textContent = title;
  document.getElementById('info-modal-message').textContent = message;

  iconEl.className = `info-modal-icon ${variant}`;
  iconEl.textContent = variant === 'danger' ? '✕' : variant === 'warning' ? '!' : 'i';
  modal.classList.remove('hidden');
}

function closeInfoPopup() {
  document.getElementById('info-modal').classList.add('hidden');
}

function getLeavesOnDate(isoDate, { memberFilter = 'all', statusFilter = 'active' } = {}) {
  return state.leaves.filter((l) => {
    if (isoDate < l.startDate || isoDate > l.endDate) return false;
    if (memberFilter !== 'all' && l.userId !== memberFilter) return false;
    if (statusFilter === 'active' && l.status === 'rejected') return false;
    if (statusFilter === 'approved' && l.status !== 'approved') return false;
    if (statusFilter === 'pending' && l.status !== 'pending') return false;
    return true;
  });
}

function getOverlappingLeaves(startIso, endIso, excludeUserId = null) {
  if (!startIso || !endIso || endIso < startIso) return [];
  return state.leaves.filter((l) => {
    if (l.status === 'rejected') return false;
    if (excludeUserId && l.userId === excludeUserId) return false;
    return l.startDate <= endIso && l.endDate >= startIso;
  });
}

function statusLabel(status) {
  if (status === 'approved') return 'Disetujui';
  if (status === 'pending') return 'Menunggu';
  return 'Ditolak';
}

// ==========================================
// Render App
// ==========================================
function enterApp() {
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');
  state.activeTab = 'calendar';
  renderApp();
}

function renderApp() {
  const user = state.currentUser;
  if (!user) return;

  // Topbar user info
  document.getElementById('user-avatar').textContent = getInitials(user.name);
  document.getElementById('user-name').textContent = user.name;
  const roleBadge = document.getElementById('user-role-badge');
  roleBadge.textContent = user.role === 'manager' ? 'Manager' : 'Member';
  roleBadge.className = `role-badge ${user.role}`;

  // Show/hide Manager approval tab (desktop + mobile)
  const navApprovals = document.getElementById('nav-approvals');
  const mobileNavApprovals = document.getElementById('mobile-nav-approvals');
  navApprovals.classList.toggle('hidden', user.role !== 'manager');
  if (mobileNavApprovals) {
    mobileNavApprovals.classList.toggle('hidden', user.role !== 'manager');
  }

  const pendingCount = state.leaves.filter((l) => l.status === 'pending').length;
  const badge = document.getElementById('pending-badge');
  const mobileBadge = document.getElementById('mobile-pending-badge');
  badge.textContent = pendingCount;
  badge.classList.toggle('hidden', pendingCount === 0);
  if (mobileBadge) {
    mobileBadge.textContent = pendingCount;
    mobileBadge.classList.toggle('hidden', pendingCount === 0);
  }

  // If current user is member and was on approvals tab, switch back
  if (user.role !== 'manager' && state.activeTab === 'approvals') {
    state.activeTab = 'calendar';
  }

  switchTab(state.activeTab);
  populateMemberFilter();
  renderStats();
  renderCalendar();
  renderInspector();
  renderLeaveFormHelpers();
  renderMyLeaves();
  renderHolidays();
  if (user.role === 'manager') {
    renderApprovals();
  }
}

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === tabName);
  });
  document.querySelectorAll('.mobile-nav-btn[data-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === tabName);
  });
  document.getElementById('tab-calendar').classList.toggle('hidden', tabName !== 'calendar');
  document.getElementById('tab-my-leaves').classList.toggle('hidden', tabName !== 'my-leaves');
  document.getElementById('tab-approvals').classList.toggle('hidden', tabName !== 'approvals');
  document.getElementById('tab-holidays').classList.toggle('hidden', tabName !== 'holidays');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function populateMemberFilter() {
  const select = document.getElementById('filter-member');
  const current = state.filterMember;
  select.innerHTML = '<option value="all">Semua Anggota</option>';
  state.users.forEach((u) => {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = `${u.name} (${u.role === 'manager' ? 'Mgr' : 'Mbr'})`;
    select.appendChild(opt);
  });
  select.value = current;
}

function renderStats() {
  const todayIso = toISODate(new Date());
  const onLeaveToday = getLeavesOnDate(todayIso, { statusFilter: 'approved' }).length;
  const pendingAll = state.leaves.filter((l) => l.status === 'pending').length;
  const usedQuota = getUsedQuotaDays(state.currentUser.id);
  const pendingQuota = getPendingQuotaDays(state.currentUser.id);
  const remaining = getRemainingAnnualQuota(state.currentUser.id);
  const myPending = state.leaves.filter(
    (l) => l.userId === state.currentUser.id && l.status === 'pending'
  ).length;

  document.getElementById('quota-pill').textContent = `Sisa: ${remaining} hari`;

  const grid = document.getElementById('stats-grid');
  grid.innerHTML = `
    <div class="stat-card">
      <span class="stat-label">Sisa Cuti Tahunan Anda</span>
      <span class="stat-value">${remaining} Hari</span>
      <span class="stat-sub">${usedQuota} disetujui, ${pendingQuota} menunggu (dari ${ANNUAL_QUOTA})</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Sedang Cuti Hari Ini</span>
      <span class="stat-value">${onLeaveToday} Orang</span>
      <span class="stat-sub">${formatReadableDate(todayIso)}</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Pengajuan Anda Menunggu</span>
      <span class="stat-value">${myPending} Pengajuan</span>
      <span class="stat-sub">Status menunggu persetujuan</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Total Antrean Persetujuan Tim</span>
      <span class="stat-value">${pendingAll} Pengajuan</span>
      <span class="stat-sub">${state.currentUser.role === 'manager' ? 'Perlu tindakan Anda' : 'Menunggu review manager'}</span>
    </div>
  `;
}

// ==========================================
// Calendar Rendering & Selection
// ==========================================
function renderCalendar() {
  const monthLabel = document.getElementById('cal-month-label');
  monthLabel.textContent = `${MONTH_NAMES[state.viewMonth]} ${state.viewYear}`;

  const grid = document.getElementById('calendar-grid');
  grid.innerHTML = '';

  const firstDayOfMonth = new Date(state.viewYear, state.viewMonth, 1);
  const startOffset = firstDayOfMonth.getDay();
  const gridStartDate = new Date(state.viewYear, state.viewMonth, 1 - startOffset);
  const todayIso = toISODate(new Date());

  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(gridStartDate);
    cellDate.setDate(gridStartDate.getDate() + i);
    const iso = toISODate(cellDate);
    const isOtherMonth = cellDate.getMonth() !== state.viewMonth;
    const isWeekend = cellDate.getDay() === 0 || cellDate.getDay() === 6;
    const holiday = getHolidayByDate(iso);

    const cell = document.createElement('div');
    cell.className = 'cal-cell';
    if (isOtherMonth) cell.classList.add('other-month');
    if (isWeekend) cell.classList.add('weekend');
    if (holiday) cell.classList.add('holiday');
    if (iso === todayIso) cell.classList.add('today');
    if (iso === state.inspectedDate) cell.classList.add('inspected');

    if (state.selectedStart && state.selectedEnd) {
      if (iso >= state.selectedStart && iso <= state.selectedEnd) {
        cell.classList.add('in-range');
      }
      if (iso === state.selectedStart || iso === state.selectedEnd) {
        cell.classList.add('range-edge');
      }
    }

    const leaves = getLeavesOnDate(iso, {
      memberFilter: state.filterMember,
      statusFilter: state.filterStatus,
    });

    const hasApproved = leaves.some((lv) => lv.status === 'approved');
    const hasPending = leaves.some((lv) => lv.status === 'pending');
    if (!isWeekend && !holiday) {
      if (hasApproved) cell.classList.add('has-approved');
      if (hasPending) cell.classList.add('has-pending');
    }

    const header = document.createElement('div');
    header.className = 'cal-day-header';
    header.innerHTML = `<span class="cal-day-num">${cellDate.getDate()}</span>`;
    cell.appendChild(header);

    const eventsWrap = document.createElement('div');
    eventsWrap.className = 'cal-events';

    if (holiday) {
      const holPill = document.createElement('div');
      holPill.className = 'cal-pill holiday';
      holPill.title = `Tanggal Merah: ${holiday.name}`;
      holPill.textContent = holiday.name;
      eventsWrap.appendChild(holPill);
    }

    const maxVisible = holiday ? 2 : 3;
    leaves.slice(0, maxVisible).forEach((lv) => {
      const owner = getUserById(lv.userId);
      const pill = document.createElement('div');
      pill.className = `cal-pill ${lv.status}`;
      pill.title = `${owner.name} — ${lv.type} (${statusLabel(lv.status)})`;
      const prefix = lv.status === 'approved' ? '✓ ' : lv.status === 'pending' ? '⏳ ' : '✕ ';
      pill.textContent = `${prefix}${owner.name.split(' ')[0]}`;
      eventsWrap.appendChild(pill);
    });

    if (leaves.length > maxVisible) {
      const more = document.createElement('div');
      more.className = 'cal-more';
      more.textContent = `+${leaves.length - maxVisible} lainnya`;
      eventsWrap.appendChild(more);
    }

    cell.appendChild(eventsWrap);

    // Compact dots for handphone view
    if (holiday || leaves.length > 0) {
      const dotsWrap = document.createElement('div');
      dotsWrap.className = 'cal-dots-mobile';
      if (holiday) {
        const hDot = document.createElement('span');
        hDot.className = 'cal-dot-item holiday';
        dotsWrap.appendChild(hDot);
      }
      leaves.slice(0, 4).forEach((lv) => {
        const dot = document.createElement('span');
        dot.className = `cal-dot-item ${lv.status}`;
        dotsWrap.appendChild(dot);
      });
      cell.appendChild(dotsWrap);
    }

    cell.addEventListener('click', () => handleDateClick(iso));
    grid.appendChild(cell);
  }
}

function handleDateClick(iso) {
  state.inspectedDate = iso;
  renderInspector();

  const dt = parseISODate(iso);
  const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;
  if (isWeekend) {
    renderCalendar();
    showInfoPopup(
      'Libur Kantor (Akhir Pekan)',
      `Tanggal ${formatReadableDate(iso)} adalah hari ${dt.getDay() === 0 ? 'Minggu' : 'Sabtu'} (libur kantor) dan tidak dapat dipilih untuk cuti.`,
      'danger'
    );
    return;
  }

  const holiday = getHolidayByDate(iso);
  if (holiday) {
    renderCalendar();
    showInfoPopup(
      'Tanggal Merah / Hari Libur',
      `Tanggal ${formatReadableDate(iso)} adalah hari libur (${holiday.name}) dan tidak dapat dipilih untuk cuti.`,
      'danger'
    );
    return;
  }

  const ownLeave = getOwnActiveLeaveOnDate(state.currentUser.id, iso);
  if (ownLeave) {
    renderCalendar();
    showInfoPopup(
      'Sudah Ada Pengajuan Cuti',
      `Anda sudah memiliki pengajuan cuti (${ownLeave.type}) pada tanggal ${formatReadableDate(iso)} dengan status "${statusLabel(ownLeave.status)}".`,
      'info'
    );
    return;
  }

  if (state.selectionStep === 0 || !state.selectedStart) {
    state.selectedStart = iso;
    state.selectedEnd = iso;
    state.selectionStep = 1;
  } else {
    if (iso < state.selectedStart) {
      state.selectedEnd = state.selectedStart;
      state.selectedStart = iso;
    } else {
      state.selectedEnd = iso;
    }
    state.selectionStep = 0;
  }

  document.getElementById('leave-start').value = state.selectedStart;
  document.getElementById('leave-end').value = state.selectedEnd;
  renderCalendar();
  renderLeaveFormHelpers();
}

function renderInspector() {
  const label = document.getElementById('inspector-date-label');
  const list = document.getElementById('inspector-list');
  const iso = state.inspectedDate;

  if (!iso) {
    label.textContent = 'Pilih tanggal';
    list.innerHTML = '<p class="empty-hint">Klik tanggal pada kalender untuk melihat detail.</p>';
    return;
  }

  label.textContent = formatReadableDate(iso);
  const holiday = getHolidayByDate(iso);
  const leaves = getLeavesOnDate(iso, { statusFilter: 'active' });

  let html = '';
  if (holiday) {
    html += `
      <div class="inspector-item holiday">
        <div>
          <strong>Tanggal Merah</strong>
          <div class="muted-text">${escapeHtml(holiday.name)}</div>
        </div>
        <span class="status-badge rejected">Libur</span>
      </div>
    `;
  }

  if (leaves.length === 0 && !holiday) {
    list.innerHTML = '<p class="empty-hint">Tidak ada anggota yang cuti pada tanggal ini.</p>';
    return;
  }

  html += leaves
    .map((lv) => {
      const owner = getUserById(lv.userId);
      const color = getUserColor(owner.id || lv.userId);
      return `
        <div class="inspector-item">
          <div class="inspector-user">
            <div class="avatar-sm" style="background: ${color}">${getInitials(owner.name)}</div>
            <div>
              <strong>${escapeHtml(owner.name)}</strong>
              <div class="muted-text">${escapeHtml(lv.type)} &bull; ${formatReadableDate(lv.startDate)} – ${formatReadableDate(lv.endDate)}</div>
            </div>
          </div>
          <span class="status-badge ${lv.status}">${statusLabel(lv.status)}</span>
        </div>
      `;
    })
    .join('');

  list.innerHTML = html;
}

function renderLeaveFormHelpers() {
  const startIso = document.getElementById('leave-start').value;
  const endIso = document.getElementById('leave-end').value;
  const summaryEl = document.getElementById('duration-summary');
  const conflictEl = document.getElementById('conflict-alert');

  if (!startIso || !endIso || endIso < startIso) {
    summaryEl.classList.add('hidden');
    conflictEl.classList.add('hidden');
    return;
  }

  const calDays = countCalendarDays(startIso, endIso);
  const workDays = countWorkingDays(startIso, endIso);
  summaryEl.textContent = `Durasi dipilih: ${calDays} hari kalender (${workDays} hari kerja)`;
  summaryEl.classList.remove('hidden');

  const overlaps = getOverlappingLeaves(startIso, endIso, state.currentUser.id);
  if (overlaps.length > 0) {
    const names = overlaps
      .map((l) => {
        const u = getUserById(l.userId);
        return `${escapeHtml(u.name)} (${statusLabel(l.status)}: ${formatReadableDate(l.startDate)} - ${formatReadableDate(l.endDate)})`;
      })
      .join('<br>');
    conflictEl.innerHTML = `<strong>Perhatian: Ada jadwal cuti tim yang beririsan</strong>${names}`;
    conflictEl.classList.remove('hidden');
  } else {
    conflictEl.classList.add('hidden');
  }
}

// ==========================================
// My Leaves & Manager Approvals
// ==========================================
function renderMyLeaves() {
  const container = document.getElementById('my-leaves-list');
  const myLeaves = state.leaves
    .filter((l) => l.userId === state.currentUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (myLeaves.length === 0) {
    container.innerHTML = '<p class="empty-hint">Anda belum memiliki pengajuan cuti. Pilih tanggal di kalender untuk mengajukan.</p>';
    return;
  }

  container.innerHTML = myLeaves
    .map((lv) => {
      const workDays = countWorkingDays(lv.startDate, lv.endDate);
      return `
        <div class="leave-item-card">
          <div class="leave-item-main">
            <div class="leave-item-top">
              <span class="status-badge ${lv.status}">${statusLabel(lv.status)}</span>
              <span class="leave-item-dates">${formatReadableDate(lv.startDate)} — ${formatReadableDate(lv.endDate)} (${workDays} hari kerja)</span>
              <span class="muted-pill">${escapeHtml(lv.type)}</span>
            </div>
            <p class="leave-item-reason">${escapeHtml(lv.reason)}</p>
            ${lv.managerNote
          ? `<div class="leave-item-note"><strong>Catatan Manager (${escapeHtml(lv.reviewedBy || 'Manager')}):</strong> ${escapeHtml(lv.managerNote)}</div>`
          : ''
        }
          </div>
          <div class="leave-item-actions">
            ${lv.status === 'pending'
          ? `<button type="button" class="btn btn-outline btn-sm" data-cancel-leave="${lv.id}">Batalkan</button>`
          : ''
        }
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-cancel-leave]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.cancelLeave;
      if (db) {
        const { error } = await db.from('cutiku_leaves').delete().eq('id', id);
        if (error) {
          showToast(`Gagal membatalkan: ${error.message}`, 'error');
          return;
        }
      }
      state.leaves = state.leaves.filter((l) => l.id !== id);
      saveLeaves();
      renderApp();
      showToast('Pengajuan cuti dibatalkan.');
    });
  });
}

function renderApprovals() {
  const container = document.getElementById('approvals-list');
  let items = [...state.leaves].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (state.approvalFilter === 'pending') {
    items = items.filter((l) => l.status === 'pending');
  } else if (state.approvalFilter === 'processed') {
    items = items.filter((l) => l.status !== 'pending');
  }

  if (items.length === 0) {
    container.innerHTML = '<p class="empty-hint">Tidak ada pengajuan cuti pada kategori ini.</p>';
    return;
  }

  container.innerHTML = items
    .map((lv) => {
      const owner = getUserById(lv.userId);
      const workDays = countWorkingDays(lv.startDate, lv.endDate);
      const overlaps = getOverlappingLeaves(lv.startDate, lv.endDate, lv.userId);
      const isSelf = lv.userId === state.currentUser.id;

      return `
        <div class="leave-item-card">
          <div class="leave-item-main">
            <div class="leave-item-top">
              <strong>${escapeHtml(owner.name)}</strong>
              <span class="muted-pill">${owner.role === 'manager' ? 'Manager' : 'Member'} &bull; ${escapeHtml(owner.division)}</span>
              ${isSelf ? '<span class="quota-pill">Pengajuan Anda</span>' : ''}
              <span class="status-badge ${lv.status}">${statusLabel(lv.status)}</span>
            </div>
            <div class="leave-item-dates">
              ${formatReadableDate(lv.startDate)} — ${formatReadableDate(lv.endDate)} (${workDays} hari kerja) &bull; ${escapeHtml(lv.type)}
            </div>
            <p class="leave-item-reason">${escapeHtml(lv.reason)}</p>
            ${overlaps.length > 0
          ? `<div class="conflict-alert"><strong>Bentrok Jadwal:</strong> ${overlaps.map((o) => escapeHtml(getUserById(o.userId).name)).join(', ')} juga cuti di rentang tanggal ini.</div>`
          : ''
        }
            ${lv.managerNote
          ? `<div class="leave-item-note"><strong>Catatan (${escapeHtml(lv.reviewedBy || 'Manager')}):</strong> ${escapeHtml(lv.managerNote)}</div>`
          : ''
        }
          </div>
          <div class="leave-item-actions">
            ${lv.status === 'pending'
          ? `
                  <button type="button" class="btn btn-success btn-sm" data-decision="approved" data-leave-id="${lv.id}">Setujui</button>
                  <button type="button" class="btn btn-danger btn-sm" data-decision="rejected" data-leave-id="${lv.id}">Tolak</button>
                `
          : ''
        }
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-decision]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openDecisionModal(btn.dataset.leaveId, btn.dataset.decision);
    });
  });
}

function openDecisionModal(leaveId, action) {
  const lv = state.leaves.find((l) => l.id === leaveId);
  if (!lv) return;
  const owner = getUserById(lv.userId);

  state.pendingDecision = { leaveId, action };
  document.getElementById('modal-title').textContent =
    action === 'approved' ? 'Setujui Pengajuan Cuti' : 'Tolak Pengajuan Cuti';
  document.getElementById('modal-body').innerHTML = `
    <strong>${escapeHtml(owner.name)}</strong> mengajukan <strong>${escapeHtml(lv.type)}</strong><br>
    Tanggal: ${formatReadableDate(lv.startDate)} — ${formatReadableDate(lv.endDate)}<br>
    Alasan: ${escapeHtml(lv.reason)}
  `;
  document.getElementById('decision-note').value = '';

  const confirmBtn = document.getElementById('modal-confirm-btn');
  confirmBtn.textContent = action === 'approved' ? 'Ya, Setujui' : 'Ya, Tolak';
  confirmBtn.className = `btn ${action === 'approved' ? 'btn-success' : 'btn-danger'}`;

  document.getElementById('decision-modal').classList.remove('hidden');
}

function closeDecisionModal() {
  state.pendingDecision = null;
  document.getElementById('decision-modal').classList.add('hidden');
}

// ==========================================
// Event Listeners Setup
// ==========================================
function setupAppListeners() {
  // Navigation tabs (sidebar + hamburger menu)
  document.querySelectorAll('.nav-btn[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.nav);
      document.getElementById('main-nav')?.classList.remove('open');
      document.getElementById('mobile-menu-backdrop')?.classList.add('hidden');
      document.getElementById('mobile-menu-btn')?.setAttribute('aria-expanded', 'false');
    });
  });

  // Calendar navigation
  document.getElementById('prev-month-btn').addEventListener('click', () => {
    if (state.viewMonth === 0) {
      state.viewMonth = 11;
      state.viewYear--;
    } else {
      state.viewMonth--;
    }
    renderCalendar();
  });

  document.getElementById('next-month-btn').addEventListener('click', () => {
    if (state.viewMonth === 11) {
      state.viewMonth = 0;
      state.viewYear++;
    } else {
      state.viewMonth++;
    }
    renderCalendar();
  });

  document.getElementById('today-btn').addEventListener('click', () => {
    const now = new Date();
    state.viewYear = now.getFullYear();
    state.viewMonth = now.getMonth();
    state.inspectedDate = toISODate(now);
    renderCalendar();
    renderInspector();
  });

  // Filters
  document.getElementById('filter-member').addEventListener('change', (e) => {
    state.filterMember = e.target.value;
    renderCalendar();
  });

  document.getElementById('filter-status').addEventListener('change', (e) => {
    state.filterStatus = e.target.value;
    renderCalendar();
  });

  // Date inputs sync with calendar
  const startInput = document.getElementById('leave-start');
  const endInput = document.getElementById('leave-end');

  const syncDatesFromInputs = () => {
    state.selectedStart = startInput.value;
    state.selectedEnd = endInput.value;
    state.selectionStep = 0;
    if (startInput.value) {
      state.inspectedDate = startInput.value;
    }
    renderCalendar();
    renderInspector();
    renderLeaveFormHelpers();
  };

  startInput.addEventListener('change', syncDatesFromInputs);
  endInput.addEventListener('change', syncDatesFromInputs);

  document.getElementById('clear-dates-btn').addEventListener('click', () => {
    state.selectedStart = '';
    state.selectedEnd = '';
    state.selectionStep = 0;
    startInput.value = '';
    endInput.value = '';
    renderCalendar();
    renderLeaveFormHelpers();
  });

  // Leave submission (for both Member and Manager)
  document.getElementById('leave-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const startDate = startInput.value;
    const endDate = endInput.value;
    const type = document.getElementById('leave-type').value;
    const reason = document.getElementById('leave-reason').value.trim();

    if (!startDate || !endDate) {
      showInfoPopup('Tanggal Belum Dipilih', 'Silakan pilih tanggal mulai dan tanggal selesai cuti terlebih dahulu.', 'warning');
      return;
    }
    if (endDate < startDate) {
      showInfoPopup('Rentang Tanggal Tidak Valid', 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.', 'warning');
      return;
    }

    const startDay = parseISODate(startDate).getDay();
    const endDay = parseISODate(endDate).getDay();
    if (startDay === 0 || startDay === 6 || endDay === 0 || endDay === 6) {
      const weekendDate = startDay === 0 || startDay === 6 ? startDate : endDate;
      const weekendName = parseISODate(weekendDate).getDay() === 0 ? 'Minggu' : 'Sabtu';
      showInfoPopup(
        'Libur Kantor (Akhir Pekan)',
        `Tanggal ${formatReadableDate(weekendDate)} adalah hari ${weekendName} (libur kantor) dan tidak dapat dipilih untuk cuti.`,
        'danger'
      );
      return;
    }

    const startHoliday = getHolidayByDate(startDate);
    const endHoliday = getHolidayByDate(endDate);
    if (startHoliday || endHoliday) {
      const h = startHoliday || endHoliday;
      showInfoPopup(
        'Tanggal Merah / Hari Libur',
        `Tanggal ${formatReadableDate(h.date)} adalah hari libur (${h.name}) dan tidak dapat dipilih untuk cuti.`,
        'danger'
      );
      return;
    }

    const workDays = countWorkingDays(startDate, endDate);
    if (workDays === 0) {
      showInfoPopup(
        'Tidak Ada Hari Kerja',
        'Rentang tanggal yang Anda pilih hanya berisi akhir pekan atau tanggal merah/hari libur.',
        'warning'
      );
      return;
    }

    const ownOverlap = state.leaves.find(
      (l) =>
        l.userId === state.currentUser.id &&
        l.status !== 'rejected' &&
        l.startDate <= endDate &&
        l.endDate >= startDate
    );
    if (ownOverlap) {
      showInfoPopup(
        'Jadwal Cuti Bertabrakan',
        `Anda sudah memiliki pengajuan cuti (${ownOverlap.type}) pada ${formatReadableDate(ownOverlap.startDate)} — ${formatReadableDate(ownOverlap.endDate)} dengan status "${statusLabel(ownOverlap.status)}".`,
        'info'
      );
      return;
    }

    if (type === 'Cuti Tahunan') {
      const remaining = getRemainingAnnualQuota(state.currentUser.id);
      if (remaining <= 0) {
        showInfoPopup(
          'Kuota Cuti Tahunan Habis',
          `Seluruh kuota cuti tahunan Anda (${ANNUAL_QUOTA} hari) sudah digunakan atau sedang menunggu persetujuan.`,
          'warning'
        );
        return;
      }
      if (workDays > remaining) {
        showInfoPopup(
          'Kuota Cuti Tidak Mencukupi',
          `Sisa kuota cuti tahunan Anda hanya ${remaining} hari, sedangkan pengajuan ini membutuhkan ${workDays} hari kerja.`,
          'warning'
        );
        return;
      }
    }

    const newLeave = {
      id: `lv-${Date.now()}`,
      userId: state.currentUser.id,
      startDate,
      endDate,
      type,
      reason,
      status: 'pending',
      managerNote: '',
      reviewedBy: '',
      createdAt: new Date().toISOString(),
    };

    if (db) {
      const { error } = await db.from('cutiku_leaves').insert(mapLeaveToDb(newLeave));
      if (error) {
        showToast(`Gagal mengirim ke Supabase: ${error.message}`, 'error');
        return;
      }
    }

    state.leaves.push(newLeave);
    saveLeaves();

    // Reset form
    document.getElementById('leave-reason').value = '';
    state.selectedStart = '';
    state.selectedEnd = '';
    state.selectionStep = 0;
    startInput.value = '';
    endInput.value = '';

    renderApp();
    showToast('Pengajuan cuti berhasil dikirim!', 'success');
  });

  // Approval filter chips
  document.querySelectorAll('[data-approval-filter]').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('[data-approval-filter]').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.approvalFilter = chip.dataset.approvalFilter;
      renderApprovals();
    });
  });

  // Decision modal listeners
  document.getElementById('modal-close-btn').addEventListener('click', closeDecisionModal);
  document.getElementById('modal-cancel-btn').addEventListener('click', closeDecisionModal);
  document.getElementById('decision-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.pendingDecision) return;

    const { leaveId, action } = state.pendingDecision;
    const note = document.getElementById('decision-note').value.trim();
    const lv = state.leaves.find((l) => l.id === leaveId);

    if (lv) {
      if (db) {
        const { error } = await db
          .from('cutiku_leaves')
          .update({ status: action, manager_note: note, reviewed_by: state.currentUser.name })
          .eq('id', leaveId);
        if (error) {
          showToast(`Gagal memperbarui Supabase: ${error.message}`, 'error');
          return;
        }
      }
      lv.status = action;
      lv.managerNote = note;
      lv.reviewedBy = state.currentUser.name;
      saveLeaves();
      renderApp();
      showToast(
        action === 'approved' ? 'Pengajuan cuti disetujui.' : 'Pengajuan cuti ditolak.',
        action === 'approved' ? 'success' : 'error'
      );
    }
    closeDecisionModal();
  });

  // Info popup modal listeners
  document.getElementById('info-modal-ok-btn').addEventListener('click', closeInfoPopup);
  document.getElementById('info-modal').addEventListener('click', (e) => {
    if (e.target.id === 'info-modal') closeInfoPopup();
  });

  // Holiday form listener (Manager: Add & Update)
  document.getElementById('holiday-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.currentUser?.role !== 'manager') return;

    const editId = document.getElementById('holiday-edit-id').value;
    const date = document.getElementById('holiday-date').value;
    const name = document.getElementById('holiday-name').value.trim();
    if (!date || !name) return;

    const duplicate = state.holidays.find((h) => h.date === date && h.id !== editId);
    if (duplicate) {
      showInfoPopup('Tanggal Merah Sudah Ada', `Tanggal ${formatReadableDate(date)} sudah terdaftar sebagai "${duplicate.name}".`, 'info');
      return;
    }

    if (editId) {
      const target = state.holidays.find((h) => h.id === editId);
      if (target) {
        if (db) {
          const { error } = await db.from('cutiku_holidays').update({ date, name }).eq('id', editId);
          if (error) {
            showToast(`Gagal update Supabase: ${error.message}`, 'error');
            return;
          }
        }
        target.date = date;
        target.name = name;
        saveHolidays();
        resetHolidayForm();
        renderApp();
        showToast('Tanggal merah berhasil diperbarui!', 'success');
      }
      return;
    }

    const newHoliday = { id: `hol-${Date.now()}`, date, name };
    if (db) {
      const { error } = await db.from('cutiku_holidays').insert(newHoliday);
      if (error) {
        showToast(`Gagal menyimpan ke Supabase: ${error.message}`, 'error');
        return;
      }
    }
    state.holidays.push(newHoliday);
    saveHolidays();
    resetHolidayForm();
    renderApp();
    showToast('Tanggal merah berhasil ditambahkan!', 'success');
  });

  document.getElementById('holiday-cancel-edit-btn').addEventListener('click', resetHolidayForm);

  document.getElementById('load-national-holidays-btn').addEventListener('click', async () => {
    if (state.currentUser?.role !== 'manager') return;
    let added = 0;
    let updated = 0;

    NATIONAL_HOLIDAYS_2026_2027.forEach((item, idx) => {
      const existing = state.holidays.find((h) => h.date === item.date);
      if (existing) {
        if (existing.name !== item.name) {
          existing.name = item.name;
          updated++;
        }
      } else {
        state.holidays.push({ id: `hol-${Date.now()}-${idx}`, date: item.date, name: item.name });
        added++;
      }
    });

    if (db) {
      const { error } = await db.from('cutiku_holidays').upsert(state.holidays);
      if (error) {
        showToast(`Gagal menyimpan ke Supabase: ${error.message}`, 'error');
        return;
      }
    }
    saveHolidays();
    renderApp();
    showToast(`Libur Nasional 2026–2027 dimuat: ${added} ditambah, ${updated} diperbarui.`, 'success');
  });

  document.getElementById('holiday-bulk-btn').addEventListener('click', async () => {
    if (state.currentUser?.role !== 'manager') return;
    const raw = document.getElementById('holiday-bulk-input').value.trim();
    if (!raw) {
      showToast('Masukkan daftar tanggal merah terlebih dahulu.', 'error');
      return;
    }

    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let added = 0;
    let updated = 0;
    let invalid = 0;

    lines.forEach((line, idx) => {
      const match = line.match(/^(\d{4}-\d{2}-\d{2})\s*[,;\t-]\s*(.+)$/);
      if (!match) {
        invalid++;
        return;
      }
      const date = match[1];
      const name = match[2].trim();
      const existing = state.holidays.find((h) => h.date === date);
      if (existing) {
        existing.name = name;
        updated++;
      } else {
        state.holidays.push({ id: `hol-${Date.now()}-${idx}`, date, name });
        added++;
      }
    });

    if (added === 0 && updated === 0) {
      showToast('Format baris tidak valid. Gunakan: YYYY-MM-DD, Nama Libur', 'error');
      return;
    }

    if (db) {
      const { error } = await db.from('cutiku_holidays').upsert(state.holidays);
      if (error) {
        showToast(`Gagal impor ke Supabase: ${error.message}`, 'error');
        return;
      }
    }

    saveHolidays();
    document.getElementById('holiday-bulk-input').value = '';
    renderApp();
    showToast(
      `Berhasil: ${added} ditambah, ${updated} diperbarui${invalid ? `, ${invalid} baris dilewati` : ''}.`,
      'success'
    );
  });
}

function resetHolidayForm() {
  document.getElementById('holiday-edit-id').value = '';
  document.getElementById('holiday-date').value = '';
  document.getElementById('holiday-name').value = '';
  document.getElementById('holiday-form-title').textContent = 'Tambah Tanggal Merah';
  document.getElementById('holiday-submit-btn').textContent = 'Simpan Tanggal Merah';
  document.getElementById('holiday-cancel-edit-btn').classList.add('hidden');
}

// ==========================================
// Holidays Tab Rendering
// ==========================================
function renderHolidays() {
  const isManager = state.currentUser?.role === 'manager';
  const formCard = document.getElementById('holiday-form-card');
  const workspace = document.querySelector('.holidays-workspace');
  formCard.classList.toggle('hidden', !isManager);
  workspace.classList.toggle('single-col', !isManager);

  const list = document.getElementById('holidays-list');
  const sorted = [...state.holidays].sort((a, b) => a.date.localeCompare(b.date));

  if (sorted.length === 0) {
    list.innerHTML = '<p class="empty-hint">Belum ada tanggal merah yang ditambahkan.</p>';
    return;
  }

  list.innerHTML = sorted
    .map(
      (h) => `
      <div class="leave-item-card">
        <div class="leave-item-main">
          <div class="leave-item-top">
            <span class="status-badge rejected">Tanggal Merah</span>
            <span class="leave-item-dates">${formatReadableDate(h.date)}</span>
          </div>
          <p class="leave-item-reason">${escapeHtml(h.name)}</p>
        </div>
        <div class="leave-item-actions">
          ${isManager
          ? `
                <button type="button" class="btn btn-outline btn-sm" data-edit-holiday="${h.id}">Edit</button>
                <button type="button" class="btn btn-outline btn-sm" data-delete-holiday="${h.id}">Hapus</button>
              `
          : ''
        }
        </div>
      </div>
    `
    )
    .join('');

  if (isManager) {
    list.querySelectorAll('[data-edit-holiday]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const h = state.holidays.find((item) => item.id === btn.dataset.editHoliday);
        if (!h) return;
        document.getElementById('holiday-edit-id').value = h.id;
        document.getElementById('holiday-date').value = h.date;
        document.getElementById('holiday-name').value = h.name;
        document.getElementById('holiday-form-title').textContent = 'Edit Tanggal Merah';
        document.getElementById('holiday-submit-btn').textContent = 'Update Tanggal Merah';
        document.getElementById('holiday-cancel-edit-btn').classList.remove('hidden');
        document.getElementById('holiday-form-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    list.querySelectorAll('[data-delete-holiday]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.deleteHoliday;
        if (db) {
          const { error } = await db.from('cutiku_holidays').delete().eq('id', id);
          if (error) {
            showToast(`Gagal menghapus dari Supabase: ${error.message}`, 'error');
            return;
          }
        }
        state.holidays = state.holidays.filter((h) => h.id !== id);
        saveHolidays();
        if (document.getElementById('holiday-edit-id').value === id) {
          resetHolidayForm();
        }
        renderApp();
        showToast('Tanggal merah dihapus.');
      });
    });
  }
}

// ==========================================
// Bootstrap
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
  await loadState();
  setupAuthListeners();
  setupAppListeners();

  if (state.currentUser) {
    enterApp();
  }
});