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
      document.querySelectorAll('.auth-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const mode = tab.dataset.authTab;
      document.getElementById('login-form').classList.toggle('hidden', mode !== 'login');
      document.getElementById('register-form').classList.toggle('hidden', mode !== 'register');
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
    @@ -323, 6 + 417, 65 @@function setupAuthListeners() {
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