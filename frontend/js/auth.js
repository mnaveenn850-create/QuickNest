/* =====================================================================
   Logic for login.html, forgot-password.html,
   reset-password.html. Only the matching form on each page will be
   present, so each block below is a no-op on the other pages.
   ===================================================================== */

function redirectForRole(role) {
  const map = {
    resident: '/resident/dashboard.html',
    maintenance_staff: '/staff/dashboard.html',
    admin: '/admin/dashboard.html',
  };
  window.location.href = map[role] || '/login.html';
}

/** Wires a .login-toggle-visibility button to show/hide its paired password input. */
function wirePasswordToggle(toggleId, inputId) {
  const toggleBtn = document.getElementById(toggleId);
  const input = document.getElementById(inputId);
  if (!toggleBtn || !input) return;
  toggleBtn.addEventListener('click', () => {
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    toggleBtn.setAttribute('aria-pressed', String(!showing));
    toggleBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    toggleBtn.querySelector('.icon-eye').hidden = !showing;
    toggleBtn.querySelector('.icon-eye-off').hidden = showing;
  });
}

// If already signed in, skip the auth pages entirely. Only redirect when the
// stored token *and* a valid role are present — a dangling token without a
// usable stored user would otherwise redirect straight back to this same page
// (the fallback target), causing an endless reload loop.
if (Session.isLoggedIn()) {
  const role = Session.user()?.role;
  if (role && document.getElementById('login-form')) {
    redirectForRole(role);
  }
}

// --- Login (email-first: check the email, then choose password or OTP) ---
const emailCheckForm = document.getElementById('email-check-form');
if (emailCheckForm) {
  const REMEMBER_KEY = 'acs_remembered_email';
  const loginEmailInput = document.getElementById('login-email');
  const emailCheckBtn = document.getElementById('email-check-btn');
  const methodStep = document.getElementById('login-method-step');
  const confirmedEmailDisplay = document.getElementById('confirmed-email-display');
  const changeEmailBtn = document.getElementById('change-email-btn');

  const loginForm = document.getElementById('login-form');
  const passwordInput = document.getElementById('password');
  const rememberBox = document.getElementById('remember-me');
  const submitBtn = document.getElementById('submit-btn');
  const submitText = submitBtn.querySelector('.login-submit-text');

  const tabPassword = document.getElementById('tab-password');
  const tabOtp = document.getElementById('tab-otp');
  const passwordPanel = document.getElementById('password-panel');
  const otpPanel = document.getElementById('otp-panel');
  const requestForm = document.getElementById('otp-request-form');
  const verifyForm = document.getElementById('otp-verify-form');
  const otpCodeInput = document.getElementById('otp-code');
  const otpSentTo = document.getElementById('otp-sent-to');
  const otpChangeEmailBtn = document.getElementById('otp-change-email');
  const resendBtn = document.getElementById('otp-resend-btn');
  let resendTimer = null;
  let confirmedEmail = '';

  // Contextual feedback when the browser lands here from elsewhere:
  //   ?session_expired=1  — a stale/expired session was cleared automatically
  if (window.location.search) {
    const params = new URLSearchParams(window.location.search);
    if (params.get('session_expired') === '1') {
      showFlash('flash', 'Your session has expired. Please sign in again.');
    }
    if (params.get('session_expired') === '1') {
      // Drop the marker so a plain refresh doesn't repeat the banner
      history.replaceState(null, '', window.location.pathname);
    }
  }

  // Remember me: only the email is ever persisted, never the password.
  const remembered = localStorage.getItem(REMEMBER_KEY);
  if (remembered) {
    loginEmailInput.value = remembered;
    if (rememberBox) rememberBox.checked = true;
  }

  // Show/hide password
  const toggleBtn = document.getElementById('toggle-password');
  if (toggleBtn && passwordInput) {
    toggleBtn.addEventListener('click', () => {
      const showing = passwordInput.type === 'text';
      passwordInput.type = showing ? 'password' : 'text';
      toggleBtn.setAttribute('aria-pressed', String(!showing));
      toggleBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      toggleBtn.querySelector('.icon-eye').hidden = !showing;
      toggleBtn.querySelector('.icon-eye-off').hidden = showing;
    });
  }

  // Caps Lock warning
  const capsWarning = document.getElementById('caps-warning');
  if (capsWarning && passwordInput) {
    const checkCaps = (e) => {
      capsWarning.hidden = !e.getModifierState || !e.getModifierState('CapsLock');
    };
    passwordInput.addEventListener('keydown', checkCaps);
    passwordInput.addEventListener('keyup', checkCaps);
    passwordInput.addEventListener('blur', () => { capsWarning.hidden = true; });
  }

  // Inline validation, in addition to (not instead of) the server's own
  function fieldError(input, errorId, message) {
    const errorEl = document.getElementById(errorId);
    if (message) {
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
      if (errorEl) { errorEl.textContent = message; errorEl.hidden = false; }
    } else {
      input.classList.remove('is-invalid');
      input.removeAttribute('aria-invalid');
      if (errorEl) { errorEl.hidden = true; }
    }
    return !message;
  }
  function validateLoginEmail() {
    const value = loginEmailInput.value.trim();
    if (!value) return fieldError(loginEmailInput, 'login-email-error', 'Enter your email address');
    if (!/\S+@\S+\.\S+/.test(value)) return fieldError(loginEmailInput, 'login-email-error', 'Enter a valid email address');
    return fieldError(loginEmailInput, 'login-email-error', '');
  }
  function validatePassword() {
    return fieldError(passwordInput, 'password-error', passwordInput.value ? '' : 'Enter your password');
  }
  loginEmailInput.addEventListener('blur', validateLoginEmail);
  loginEmailInput.addEventListener('input', () => { if (loginEmailInput.classList.contains('is-invalid')) validateLoginEmail(); });
  passwordInput.addEventListener('blur', validatePassword);
  passwordInput.addEventListener('input', () => { if (passwordInput.classList.contains('is-invalid')) validatePassword(); });

  function setEmailCheckLoading(isLoading) {
    const text = emailCheckBtn.querySelector('.login-submit-text');
    emailCheckBtn.disabled = isLoading;
    emailCheckBtn.classList.toggle('is-loading', isLoading);
    if (text) text.textContent = isLoading ? 'Checking…' : 'Continue';
  }

  function switchTab(toOtp) {
    tabOtp.classList.toggle('is-active', toOtp);
    tabOtp.setAttribute('aria-selected', String(toOtp));
    tabPassword.classList.toggle('is-active', !toOtp);
    tabPassword.setAttribute('aria-selected', String(!toOtp));
    passwordPanel.hidden = toOtp;
    otpPanel.hidden = !toOtp;
    clearFlash('flash');
  }
  tabPassword.addEventListener('click', () => switchTab(false));
  tabOtp.addEventListener('click', () => switchTab(true));

  // Deliberately not auto-focusing the password field here: doing so right
  // after this programmatic step change reliably triggers Chromium's saved-
  // password suggestion popup, which then swallows the *next* click anywhere
  // on the page (e.g. "Use a different email") instead of delivering it —
  // confirmed via automated click testing. Letting the user's own click
  // focus the field avoids that popup-vs-click race entirely.
  function showMethodStep(email) {
    confirmedEmail = email;
    confirmedEmailDisplay.textContent = email;
    emailCheckForm.hidden = true;
    methodStep.hidden = false;
    switchTab(false);
    passwordInput.value = '';
  }

  function backToEmailStep() {
    confirmedEmail = '';
    methodStep.hidden = true;
    emailCheckForm.hidden = false;
    clearInterval(resendTimer);
    verifyForm.hidden = true;
    requestForm.hidden = false;
    clearFlash('flash');
    loginEmailInput.focus();
  }
  changeEmailBtn.addEventListener('click', backToEmailStep);
  otpChangeEmailBtn.addEventListener('click', backToEmailStep);

  emailCheckForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('flash');
    if (!validateLoginEmail()) return;

    const email = loginEmailInput.value.trim();
    setEmailCheckLoading(true);
    try {
      const { exists } = await Api.checkEmail({ email });
      if (!exists) {
        showFlash('flash', 'We could not find an account for that email address. Please check it, or ask the apartment office.');
        return;
      }
      showMethodStep(email);
    } catch (err) {
      showFlash('flash', err.message);
    } finally {
      setEmailCheckLoading(false);
    }
  });

  function setLoading(isLoading) {
    submitBtn.disabled = isLoading;
    submitBtn.classList.toggle('is-loading', isLoading);
    if (submitText) submitText.textContent = isLoading ? 'Signing in…' : 'Sign in';
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('flash');
    if (!validatePassword()) return;

    setLoading(true);
    try {
      const { token, user } = await Api.login({ email: confirmedEmail, password: passwordInput.value });

      if (rememberBox && rememberBox.checked) {
        localStorage.setItem(REMEMBER_KEY, confirmedEmail);
      } else {
        localStorage.removeItem(REMEMBER_KEY);
      }

      Session.save(token, user);
      redirectForRole(user.role);
    } catch (err) {
      showFlash('flash', err.message);
      setLoading(false);
    }
  });

  // --- Email OTP login (passwordless), for the already-confirmed email ---
  function otpFieldError(input, errorId, message) {
    const errorEl = document.getElementById(errorId);
    input.classList.toggle('is-invalid', Boolean(message));
    if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    if (errorEl) { errorEl.textContent = message || ''; errorEl.hidden = !message; }
    return !message;
  }

  function setButtonLoading(btn, isLoading, idleLabel, loadingLabel) {
    btn.disabled = isLoading;
    btn.classList.toggle('is-loading', isLoading);
    const label = btn.querySelector('.login-submit-text');
    if (label) label.textContent = isLoading ? loadingLabel : idleLabel;
  }

  function startResendCooldown(seconds) {
    let remaining = seconds;
    resendBtn.disabled = true;
    resendBtn.textContent = `Resend code (${remaining}s)`;
    clearInterval(resendTimer);
    resendTimer = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(resendTimer);
        resendBtn.disabled = false;
        resendBtn.textContent = 'Resend code';
      } else {
        resendBtn.textContent = `Resend code (${remaining}s)`;
      }
    }, 1000);
  }

  async function sendOtp() {
    const requestBtn = document.getElementById('otp-request-btn');
    setButtonLoading(requestBtn, true, 'Send code', 'Sending…');
    try {
      await Api.requestLoginOtp({ email: confirmedEmail });
      otpSentTo.textContent = confirmedEmail;
      requestForm.hidden = true;
      verifyForm.hidden = false;
      otpCodeInput.value = '';
      otpFieldError(otpCodeInput, 'otp-code-error', '');
      otpCodeInput.focus();
      startResendCooldown(30);
    } catch (err) {
      showFlash('flash', err.message);
    } finally {
      setButtonLoading(requestBtn, false, 'Send code', 'Sending…');
    }
  }

  requestForm.addEventListener('submit', (e) => {
    e.preventDefault();
    clearFlash('flash');
    sendOtp();
  });

  resendBtn.addEventListener('click', () => {
    if (resendBtn.disabled) return;
    clearFlash('flash');
    sendOtp();
    showFlash('flash', 'A new code is on its way.', 'success');
  });

  verifyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('flash');
    const code = otpCodeInput.value.trim();
    if (!otpFieldError(otpCodeInput, 'otp-code-error', /^\d{6}$/.test(code) ? '' : 'Enter the 6-digit code')) return;

    const verifyBtn = document.getElementById('otp-verify-btn');
    setButtonLoading(verifyBtn, true, 'Verify & sign in', 'Verifying…');
    try {
      const { token, user } = await Api.verifyLoginOtp({ email: confirmedEmail, code });
      Session.save(token, user);
      clearInterval(resendTimer);
      redirectForRole(user.role);
    } catch (err) {
      showFlash('flash', err.message);
      setButtonLoading(verifyBtn, false, 'Verify & sign in', 'Verifying…');
    }
  });

  otpCodeInput.addEventListener('input', () => {
    otpCodeInput.value = otpCodeInput.value.replace(/\D/g, '').slice(0, 6);
    if (otpCodeInput.classList.contains('is-invalid')) otpFieldError(otpCodeInput, 'otp-code-error', '');
  });
}

// --- Forgot password ---
const forgotForm = document.getElementById('forgot-form');
if (forgotForm) {
  const btn = document.getElementById('submit-btn');
  const btnText = btn.querySelector('.login-submit-text');
  function setForgotLoading(isLoading) {
    btn.disabled = isLoading;
    btn.classList.toggle('is-loading', isLoading);
    if (btnText) btnText.textContent = isLoading ? 'Sending…' : 'Send reset link';
  }

  forgotForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('flash');
    setForgotLoading(true);

    try {
      await Api.forgotPassword({ email: document.getElementById('email').value.trim() });
      showFlash('flash', 'If that account exists, a reset link has been sent.', 'success');
      forgotForm.reset();
    } catch (err) {
      showFlash('flash', err.message);
    } finally {
      setForgotLoading(false);
    }
  });
}

// --- Reset password ---
const resetForm = document.getElementById('reset-form');
if (resetForm) {
  resetForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFlash('flash');

    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (!token) {
      showFlash('flash', 'This reset link is missing its token. Request a new one.');
      return;
    }

    const btn = document.getElementById('submit-btn');
    btn.disabled = true;
    btn.textContent = 'Saving…';

    try {
      await Api.resetPassword({ token, password: document.getElementById('password').value });
      showFlash('flash', 'Password updated. You can sign in now.', 'success');
      resetForm.reset();
      setTimeout(() => { window.location.href = '/login.html'; }, 1500);
    } catch (err) {
      showFlash('flash', err.message);
      btn.disabled = false;
      btn.textContent = 'Save new password';
    }
  });
}
