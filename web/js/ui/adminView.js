/**
 * Administrator panel view (rendered strictly when user.role === 'admin').
 * Supports user provisioning, status toggling, password resets, curated global publish, and verified seed import.
 */

import { el, formatFaNumber } from '../core/dom.js';

export function renderAdminView(ctx) {
  const { state, actions } = ctx;
  const users = state.adminUsers || [];

  const createUserForm = el('form', {
    className: 'card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await actions.adminCreateUser({
        username: String(fd.get('username') || '').trim(),
        email: String(fd.get('email') || '').trim() || null,
        displayName: String(fd.get('displayName') || '').trim(),
        password: String(fd.get('password') || ''),
        role: String(fd.get('role') || 'member'),
      });
      e.target.reset();
    },
  },
    el('h3', { className: 'card-title' }, 'افزودن کاربر جدید'),
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', { for: 'au-user' }, 'نام کاربری *'),
        el('input', { id: 'au-user', name: 'username', className: 'input es-text', required: true, minlength: 3, placeholder: 'مثلاً ali.rezai' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-email' }, 'ایمیل (اختیاری)'),
        el('input', { id: 'au-email', name: 'email', type: 'email', className: 'input es-text', placeholder: 'ali@example.com' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-name' }, 'نام نمایشی *'),
        el('input', { id: 'au-name', name: 'displayName', className: 'input', required: true, placeholder: 'علی رضایی' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-pass' }, 'رمز عبور (حداقل ۱۰ کاراکتر) *'),
        el('input', { id: 'au-pass', name: 'password', type: 'password', className: 'input es-text', required: true, minlength: 10 })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'au-role' }, 'نقش'),
        el('select', { id: 'au-role', name: 'role', className: 'select' },
          el('option', { value: 'member' }, 'کاربر عادی (member)'),
          el('option', { value: 'admin' }, 'مدیر سیستم (admin)')
        )
      )
    ),
    el('button', { type: 'submit', className: 'btn btn-primary' }, 'ایجاد حساب کاربری')
  );

  const usersCard = el('div', { className: 'card stack' },
    el('div', { className: 'row-between' },
      el('h3', { className: 'card-title', style: { margin: 0 } }, `کاربران سامانه (${formatFaNumber(users.length)})`),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => actions.loadAdminUsers() }, 'بروزرسانی لیست')
    ),
    users.length === 0
      ? el('p', { className: 'muted' }, 'فهرست کاربران بارگذاری نشده یا خالی است.')
      : el('div', { className: 'table-wrap' },
          el('table', { className: 'data-table' },
            el('thead', {},
              el('tr', {},
                el('th', {}, 'نام نمایشی'),
                el('th', {}, 'نام کاربری / ایمیل'),
                el('th', {}, 'نقش'),
                el('th', {}, 'وضعیت'),
                el('th', {}, 'عملیات')
              )
            ),
            el('tbody', {},
              ...users.map((u) =>
                el('tr', {},
                  el('td', {}, el('strong', {}, u.displayName)),
                  el('td', { className: 'es-text' }, u.email ? `${u.username} (${u.email})` : u.username),
                  el('td', {}, el('span', { className: `badge ${u.role === 'admin' ? 'badge-primary' : ''}` }, u.role)),
                  el('td', {}, el('span', { className: `badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}` }, u.status === 'active' ? 'فعال' : 'غیرفعال')),
                  el('td', {},
                    el('div', { className: 'row' },
                      el('button', {
                        type: 'button',
                        className: 'btn btn-secondary btn-sm',
                        onClick: () => actions.adminToggleUserStatus(u),
                      }, u.status === 'active' ? 'غیرفعال‌سازی' : 'فعال‌سازی'),
                      el('button', {
                        type: 'button',
                        className: 'btn btn-danger btn-sm',
                        onClick: () => actions.openAdminResetPasswordModal(u),
                      }, 'تغییر رمز')
                    )
                  )
                )
              )
            )
          )
        )
  );

  const publishForm = el('form', {
    className: 'card stack',
    onSubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const es = String(fd.get('es') || '').trim();
      const faLines = String(fd.get('fa') || '').split('\n').map((s) => s.trim()).filter(Boolean);
      const entryType = String(fd.get('entryType') || 'WORD');
      const diff = String(fd.get('difficulty') || 'MEDIUM');
      const catId = String(fd.get('categoryId') || '') || null;
      if (!es || faLines.length === 0) return;

      const contents = [
        { languageCode: 'es', text: es, translationIndex: 0 },
        ...faLines.map((line, i) => ({ languageCode: 'fa', text: line, translationIndex: i })),
      ];
      await actions.adminPublishConcept({
        upserts: [{
          entryType,
          defaultDifficulty: diff,
          categoryId: catId,
          categoryIds: catId ? [catId] : [],
          contents,
        }],
        changelogFa: `افزودن واژه عمومی: ${es}`,
      });
      e.target.reset();
    },
  },
    el('h3', { className: 'card-title' }, 'انتشار واژه جدید در بانک عمومی (Global Revision)'),
    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', { for: 'pub-es' }, 'عبارت اسپانیایی *'),
        el('input', { id: 'pub-es', name: 'es', className: 'input es-text', required: true, placeholder: 'مثلاً ¡Enhorabuena!' })
      ),
      el('div', { className: 'field' },
        el('label', { for: 'pub-cat' }, 'دسته‌بندی عمومی'),
        el('select', { id: 'pub-cat', name: 'categoryId', className: 'select' },
          el('option', { value: '' }, 'بدون دسته‌بندی'),
          ...state.categories.filter((c) => c.scope !== 'personal').map((c) =>
            el('option', { value: c.id }, c.name)
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'pub-type' }, 'نوع مدخل'),
        el('select', { id: 'pub-type', name: 'entryType', className: 'select' },
          el('option', { value: 'WORD' }, 'واژه (WORD)'),
          el('option', { value: 'PHRASE' }, 'عبارت (PHRASE)'),
          el('option', { value: 'SENTENCE' }, 'جمله (SENTENCE)')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'pub-diff' }, 'دشواری پیش‌فرض'),
        el('select', { id: 'pub-diff', name: 'difficulty', className: 'select' },
          el('option', { value: 'EASY' }, 'آسان'),
          el('option', { value: 'MEDIUM', selected: true }, 'متوسط'),
          el('option', { value: 'HARD' }, 'سخت'),
          el('option', { value: 'VERY_HARD' }, 'بسیار سخت')
        )
      )
    ),
    el('div', { className: 'field' },
      el('label', { for: 'pub-fa' }, 'ترجمه‌های فارسی (هر ترجمه در یک خط) *'),
      el('textarea', { id: 'pub-fa', name: 'fa', className: 'textarea', required: true, placeholder: 'تبریک می‌گویم\nآفرین' })
    ),
    el('button', { type: 'submit', className: 'btn btn-primary' }, 'انتشار نسخه جدید واژگان عمومی')
  );

  const seedCard = el('div', { className: 'card stack' },
    el('h3', { className: 'card-title' }, 'ورود بسته رسمی ۱۳٬۳۴۲ واژگانی (Canonical Seed)'),
    el('p', { className: 'muted', style: { margin: 0 } },
      'این عملیات بسته تأییدشده با SHA-256 را از مسیر امن سرور به‌صورت Idempotent وارد می‌کند و هیچ واژه شخصی یا پیشرفت کاربری را تغییر نمی‌دهد.'
    ),
    el('div', {},
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: state.adminSeedBusy,
        onClick: () => actions.adminImportSeed(),
      }, state.adminSeedBusy ? 'در حال ورود بسته واژگان...' : 'اجرای ورود رسمی بانک واژگان')
    )
  );

  return el('div', { className: 'stack' }, usersCard, createUserForm, publishForm, seedCard);
}
