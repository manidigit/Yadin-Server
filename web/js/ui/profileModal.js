/**
 * Edit Profile & Password Modal (extracted from web/js/ui/views.js).
 */

import { clear, el } from '../core/dom.js';

export function buildEditProfileModal(ctx) {
  const { actions, api } = ctx;
  let busy = false;
  let loadingProfile = true;
  let profileData = null;
  let errorMsg = '';
  let successMsg = '';

  const host = el('div', { className: 'modal-card stack', style: { maxWidth: '520px' } });

  const displayNameInput = el('input', { type: 'text', className: 'input', placeholder: 'نام نمایشی در پروفایل...', disabled: true });
  const firstNameInput = el('input', { type: 'text', className: 'input', placeholder: 'نام کوچک (اختیاری)', disabled: true });
  const lastNameInput = el('input', { type: 'text', className: 'input', placeholder: 'نام خانوادگی (اختیاری)', disabled: true });
  const phoneInput = el('input', { type: 'text', className: 'input', placeholder: '+34612345678 یا +989123456789', disabled: true });
  const birthDateInput = el('input', { type: 'date', className: 'input', disabled: true });
  const countryCodeInput = el('input', { type: 'text', className: 'input', placeholder: 'ES یا IR (دوحرفی)', maxLength: 2, disabled: true });

  const currentPasswordInput = el('input', { type: 'password', className: 'input', placeholder: 'رمز عبور فعلی...', disabled: true });
  const newPasswordInput = el('input', { type: 'password', className: 'input', placeholder: 'رمز عبور جدید (حداقل ۸ کاراکتر)...', disabled: true });

  const currentPwGroup = el('div', { className: 'stack', style: { gap: '6px', display: 'none' } },
    el('label', { className: 'label', style: { fontSize: '0.85rem' } }, 'رمز عبور فعلی (برای تغییر رمز)'),
    currentPasswordInput
  );

  const errorBox = el('div', { className: 'alert alert-danger', style: { display: 'none' } });
  const successBox = el('div', { className: 'alert alert-success', style: { display: 'none' } });

  const submitBtn = el('button', {
    type: 'submit',
    className: 'btn btn-primary',
    style: { minHeight: '46px', flex: 1 },
    disabled: true,
  }, 'ذخیره تغییرات پروفایل');

  async function loadProfile() {
    loadingProfile = true;
    errorMsg = '';
    renderBody();
    try {
      const res = await api.getProfile();
      profileData = res;
      displayNameInput.value = res.user?.displayName || '';
      firstNameInput.value = res.profile?.firstName || '';
      lastNameInput.value = res.profile?.lastName || '';
      phoneInput.value = res.profile?.phone || '';
      birthDateInput.value = res.profile?.birthDate || '';
      countryCodeInput.value = res.profile?.countryCode || '';

      if (res.hasPassword) {
        currentPwGroup.style.display = 'flex';
      } else {
        currentPwGroup.style.display = 'none';
      }
    } catch (err) {
      errorMsg = err.message || 'خطا در بارگذاری پروفایل.';
    } finally {
      loadingProfile = false;
      renderBody();
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy || loadingProfile) return;
    busy = true;
    errorMsg = '';
    successMsg = '';
    renderBody();

    try {
      const payload = {
        displayName: displayNameInput.value.trim(),
        firstName: firstNameInput.value.trim() || null,
        lastName: lastNameInput.value.trim() || null,
        phone: phoneInput.value.trim() || null,
        birthDate: birthDateInput.value.trim() || null,
        countryCode: countryCodeInput.value.trim().toUpperCase() || null,
      };

      const newPw = newPasswordInput.value;
      if (newPw) {
        payload.newPassword = newPw;
        if (profileData?.hasPassword) {
          payload.currentPassword = currentPasswordInput.value;
        }
      }

      const res = await api.updateProfile(payload);
      profileData = res;
      successMsg = 'پروفایل با موفقیت به‌روزرسانی شد.';
      newPasswordInput.value = '';
      currentPasswordInput.value = '';
      if (res.hasPassword) {
        currentPwGroup.style.display = 'flex';
      }
      if (actions?.refreshUserSession) {
        actions.refreshUserSession(res.user);
      }
    } catch (err) {
      errorMsg = err.message || 'خطا در ذخیره اطلاعات پروفایل.';
    } finally {
      busy = false;
      renderBody();
    }
  }

  function renderBody() {
    clear(host);

    if (errorMsg) {
      errorBox.style.display = 'block';
      errorBox.textContent = errorMsg;
    } else {
      errorBox.style.display = 'none';
    }

    if (successMsg) {
      successBox.style.display = 'block';
      successBox.textContent = successMsg;
    } else {
      successBox.style.display = 'none';
    }

    const disabledFlag = busy || loadingProfile;
    displayNameInput.disabled = disabledFlag;
    firstNameInput.disabled = disabledFlag;
    lastNameInput.disabled = disabledFlag;
    phoneInput.disabled = disabledFlag;
    birthDateInput.disabled = disabledFlag;
    countryCodeInput.disabled = disabledFlag;
    currentPasswordInput.disabled = disabledFlag;
    newPasswordInput.disabled = disabledFlag;
    submitBtn.disabled = disabledFlag;
    submitBtn.textContent = busy ? 'در حال ذخیره...' : 'ذخیره تغییرات پروفایل';

    const form = el('form', { className: 'stack', style: { gap: '14px' }, onSubmit: handleSubmit },
      errorBox,
      successBox,
      el('div', { className: 'stack', style: { gap: '6px' } },
        el('label', { className: 'label', style: { fontSize: '0.85rem' } }, 'نام نمایشی (الزامی)'),
        displayNameInput
      ),
      el('div', { className: 'seg-row-2', style: { gap: '10px' } },
        el('div', { className: 'stack', style: { gap: '6px', flex: 1 } },
          el('label', { className: 'label', style: { fontSize: '0.85rem' } }, 'نام کوچک'),
          firstNameInput
        ),
        el('div', { className: 'stack', style: { gap: '6px', flex: 1 } },
          el('label', { className: 'label', style: { fontSize: '0.85rem' } }, 'نام خانوادگی'),
          lastNameInput
        )
      ),
      el('div', { className: 'stack', style: { gap: '6px' } },
        el('label', { className: 'label', style: { fontSize: '0.85rem' } }, 'شماره تلفن (فرمت بین‌المللی E.164)'),
        phoneInput
      ),
      el('div', { className: 'seg-row-2', style: { gap: '10px' } },
        el('div', { className: 'stack', style: { gap: '6px', flex: 1 } },
          el('label', { className: 'label', style: { fontSize: '0.85rem' } }, 'تاریخ تولد'),
          birthDateInput
        ),
        el('div', { className: 'stack', style: { gap: '6px', flex: 1 } },
          el('label', { className: 'label', style: { fontSize: '0.85rem' } }, 'کد کشور (دوحرفی ISO)'),
          countryCodeInput
        )
      ),
      el('hr', { style: { borderColor: 'var(--border-color)', margin: '4px 0' } }),
      el('div', { className: 'stack', style: { gap: '6px' } },
        el('strong', { style: { fontSize: '0.9rem' } }, 'تنظیمات رمز عبور'),
        el('div', { className: 'muted', style: { fontSize: '0.8rem' } },
          profileData?.isGoogleLinked && !profileData?.hasPassword
            ? 'حساب شما با گوگل متصل است و در حال حاضر رمز عبور ندارد. می‌توانید در اینجا یک رمز عبور تعیین کنید تا ورود با نام کاربری/ایمیل نیز فعال شود.'
            : 'برای تغییر رمز عبور، رمز فعلی و رمز جدید (حداقل ۸ کاراکتر) را وارد کنید.'
        )
      ),
      currentPwGroup,
      el('div', { className: 'stack', style: { gap: '6px' } },
        el('label', { className: 'label', style: { fontSize: '0.85rem' } }, 'رمز عبور جدید (اختیاری)'),
        newPasswordInput
      ),
      el('div', { className: 'row-between', style: { marginTop: '8px', gap: '8px' } },
        submitBtn,
        el('button', {
          type: 'button',
          className: 'btn btn-ghost',
          disabled: busy,
          onClick: () => actions.closeModal(),
        }, 'بستن')
      )
    );

    host.appendChild(
      el('div', { className: 'stack', style: { gap: '16px' } },
        el('div', { className: 'row-between' },
          el('h3', { style: { margin: 0, fontSize: '1.1rem' } }, 'ویرایش پروفایل و حساب کاربری'),
          el('button', {
            type: 'button',
            className: 'btn btn-ghost btn-sm',
            onClick: () => actions.closeModal(),
          }, '✕')
        ),
        loadingProfile ? el('div', { className: 'muted', style: { padding: '24px', textAlign: 'center' } }, 'در حال بارگذاری اطلاعات پروفایل...') : form
      )
    );
  }

  loadProfile();
  return host;
}
