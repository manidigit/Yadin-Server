import { el, formatFaNumber as number } from '../core/dom.js';

function controlValue(control) {
  if (!control) return '';
  const type = String(control.type || '').toLowerCase();
  if (type === 'checkbox' || type === 'radio') return Boolean(control.checked);
  return String(control.value ?? '');
}

function isAutofilledControl(control) {
  if (!control || typeof control.matches !== 'function') return false;
  try {
    return control.matches(':autofill') || control.matches(':-webkit-autofill');
  } catch {
    return false;
  }
}

export function snapshotFormValues(form) {
  const snapshot = [];
  for (const control of Array.from(form?.elements || [])) {
    if (!control || control.disabled) continue;
    const tag = String(control.tagName || '').toLowerCase();
    const type = String(control.type || '').toLowerCase();
    if (tag === 'button' || tag === 'fieldset' || tag === 'output') continue;
    if (type === 'submit' || type === 'button' || type === 'reset' || type === 'hidden') continue;
    snapshot.push({ control, value: controlValue(control) });
  }
  return snapshot;
}

export function isFormDirty(form, baseline, touchedControls = null) {
  if (!form || !Array.isArray(baseline)) return false;
  for (const { control, value } of baseline) {
    if (!control || control.disabled) continue;
    if (controlValue(control) === value) continue;
    if (touchedControls && !touchedControls.has(control) && isAutofilledControl(control)) continue;
    return true;
  }
  return false;
}

const row = (...children) => el('div', { className:'row-between', style:{flexWrap:'wrap',gap:'8px'} }, children);
const stack = (...children) => el('div', {className:'stack'}, children);
const grid = (...children) => el('div', {style:{display:'grid',gap:'10px',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,160px),1fr))'}}, children);
const button = (label, onClick, active=false, disabled=false) =>
  el('button', { type:'button', className:'btn btn-sm '+(active?'btn-primary':'btn-secondary'), onClick, disabled }, label);
const field = (name,label,value='',attrs={}) => el('label',{className:'field'},label,
  el(name==='privateNote'?'textarea':'input',{name,value:value??'',dir:'auto',className:'input',...attrs}));
const select = (name,label,options,value) => el('label',{className:'field'},label,
  el('select',{name,className:'select'},Object.entries(options).map(([v,t])=>el('option',{value:v,selected:v===value},t))));
const date = value => value ? new Date(value).toLocaleString('fa-IR') : 'ثبت نشده';
const roles = {member:'کاربر عادی',admin:'مدیر'};
const statuses = {active:'فعال',disabled:'غیرفعال'};
const profileFields = [
  ['firstName','نام',{maxlength:120}],['lastName','نام خانوادگی',{maxlength:120}],
  ['phone','موبایل با کد کشور',{type:'tel',placeholder:'+34…'}],['birthDate','تاریخ تولد',{type:'date'}],
  ['countryCode','کد کشور',{maxlength:2,pattern:'[A-Za-z]{2}',placeholder:'ES'}],
  ['privateNote','یادداشت خصوصی پروفایل',{maxlength:2000,rows:3}],
];
export const profileInputs = (data={}) => grid(profileFields.map(([key,label,attrs])=>field(key,label,data[key],attrs)));
export const profileChanges = (fd, data={}) => {
  const values = {};
  for (const [k] of profileFields) {
    const value = String(fd.get(k)??'').trim() || null;
    if (fd.has(k) && value !== (data[k]??null)) values[k] = value;
  }
  return values;
};

function lazySection(label, load, open=false) {
  const body = stack();
  let pending = false;
  async function refresh() {
    if (pending) return;
    pending = true;
    body.replaceChildren('در حال دریافت…');
    try { body.replaceChildren(await load(refresh)); }
    catch { body.replaceChildren(button('دریافت ناموفق، تلاش دوباره',refresh)); }
    finally { pending = false; }
  }
  const section = el('details',{className:'card',open,onToggle:()=> {
    if (section.open && !body.childNodes.length) refresh();
  }},el('summary',{style:{cursor:'pointer',fontWeight:700}},label),body);
  if (open) refresh();
  return section;
}

function editUser(ctx, item, trigger) {
  const {api,actions,openModal} = ctx;
  const path = '/admin/users/'+encodeURIComponent(item.id);
  const title = el('h2',{className:'card-title'},item.displayName);
  const body = stack();
  const dialog = el('div',{className:'modal-card stack',role:'dialog','aria-modal':'true',
    'aria-label':'ویرایش کاربر',style:{maxWidth:'760px',maxHeight:'90dvh',overflowY:'auto'}},
    row(title,button('بستن',()=>actions.closeModal())),body);
  let isDirty = () => false, saving = false;
  dialog.canLeave = () => !saving && (!isDirty() || window.confirm('تغییرات ذخیره نشده کنار گذاشته شوند؟'));
  dialog.restoreFocus = () => {
    const target = trigger.isConnected ? trigger : document.getElementById(trigger.id);
    target?.focus({preventScroll:true});
  };
  dialog.addEventListener('keydown',e=>{
    if (e.key==='Escape') { e.stopPropagation(); actions.closeModal(); }
    if (e.key!=='Tab') return;
    const controls = [...dialog.querySelectorAll('button,input,textarea,select,summary')].filter(n=>!n.disabled && n.getClientRects().length);
    const edge = e.shiftKey ? controls[0] : controls.at(-1);
    if (e.target===edge) { e.preventDefault(); (e.shiftKey?controls.at(-1):controls[0])?.focus(); }
  });
  openModal(dialog);
  dialog.querySelector('button').focus();

  async function reload() {
    body.replaceChildren('در حال دریافت…');
    let u;
    try { u = (await api.request('GET',path)).user; }
    catch { body.replaceChildren(button('دریافت ناموفق، تلاش دوباره',reload)); return; }
    if (!dialog.isConnected) return;
    isDirty = () => false;
    title.textContent = u.displayName;
    const message = el('div',{role:'status'});
    let baseline = [];
    const touched = new Set();
    const form = el('form',{className:'stack',autocomplete:'off',onSubmit:async e=>{
      e.preventDefault();
      if (saving) return;
      const fd = new FormData(form);
      const patch = {};
      for (const key of ['username','displayName','email','status','role']) {
        const value = String(fd.get(key)??'').trim() || null;
        if (value !== (u[key]??null)) patch[key]=value;
      }
      const profile = profileChanges(fd,u.profile);
      if (Object.keys(profile).length) patch.profile=profile;
      if (!Object.keys(patch).length) {
        touched.clear();
        baseline = snapshotFormValues(form);
        message.textContent='تغییری ثبت نشده است.';
        return;
      }
      if ((patch.role||patch.status) && !window.confirm('وضعیت یا نقش این کاربر تغییر کند؟ تغییر نقش یا غیرفعال‌سازی نشست‌ها را می‌بندد.')) return;
      saving=true;
      const controls = [...form.elements];
      controls.forEach(n=>n.disabled=true);
      try {
        await api.adminUpdateUser(u.id,{...patch,expectedProfileVersion:u.profileVersion});
        touched.clear();
        baseline = snapshotFormValues(form);
        actions.showToast('مشخصات ذخیره شد.','success');
        await actions.loadAdminUsers();
        await reload();
      } catch(err) {
        const conflict = err.code==='PROFILE_CONFLICT';
        message.replaceChildren(conflict?'این حساب هم‌زمان تغییر کرده است.':err.status===409?'نام کاربری یا ایمیل تکراری است یا تغییر مدیر مجاز نیست.':'ذخیره انجام نشد. اطلاعات را بررسی کنید.');
        const fieldName = err.details?.field;
        if (typeof fieldName === 'string') {
          const entry = form.elements.namedItem(fieldName);
          if (entry?.parentElement) message.textContent='مقدار نامعتبر برای '+entry.parentElement.firstChild.textContent;
        }
        if (conflict) message.append(button('بازخوانی',()=>{if(dialog.canLeave()) reload();}));
      } finally { saving=false; controls.forEach(n=>n.disabled=false); }
    }},
      grid(field('displayName','نام نمایشی',u.displayName,{required:true,maxlength:120}),
        field('username','نام کاربری',u.username,{required:true,autocomplete:'off'}),
        field('email','ایمیل',u.email,{type:'email',autocomplete:'off'}),
        select('role','نقش',roles,u.role),select('status','وضعیت حساب',statuses,u.status)),
      profileInputs(u.profile), message, el('button',{type:'submit',className:'btn btn-primary'},'ذخیره مشخصات'));
    baseline = snapshotFormValues(form);
    const markTouched = e => {
      if (!e.isTrusted || isAutofilledControl(e.target)) return;
      touched.add(e.target);
    };
    form.addEventListener('input', markTouched);
    form.addEventListener('change', markTouched);
    isDirty = () => isFormDirty(form, baseline, touched);
    const devices = lazySection('دستگاه‌ها و نشست‌ها',async refresh=>{
      const {items} = await api.request('GET',path+'/devices');
      const utc = v=>date(v && v.replace(' ','T')+'Z');
      return stack(items.length ? items.map(d=>stack(
        el('strong',{},d.device_name||d.platform,' · ',d.platform),
        'آخرین مشاهده '+utc(d.last_seen_at)+' • همگام‌سازی '+utc(d.last_sync_at),
        d.revoked_at?'دسترسی لغو شده':button('لغو دسترسی این دستگاه',async e=>{
          if (!window.confirm('نشست‌های این دستگاه بسته شوند؟')) return;
          const control=e.currentTarget;
          control.disabled=true;
          try { await api.request('DELETE',path+'/devices/'+encodeURIComponent(d.id)); await refresh(); }
          catch { control.disabled=false; actions.showToast('لغو دسترسی ناموفق بود.','error'); }
        }))) : 'دستگاهی ثبت نشده است.');
    });
    let direction='NORMAL';
    const stats = lazySection('وضعیت آموزشی',async refresh=>{
      const data = await api.request('GET',path+'/learning-summary',{query:{direction}});
      return stack(row(...['NORMAL','REVERSE'].map(dir=>button(dir==='NORMAL'?'اسپانیایی به فارسی':'فارسی به اسپانیایی',()=>{
        direction=dir; refresh();
      },direction===dir))),grid(Object.entries({practicedCount:'تمرین‌شده',learnedCount:'یادگرفته',streakDays:'روزهای متوالی',achievementCount:'دستاوردها',learningStage:'مرحله یادگیری'})
        .map(([k,t])=>el('span',{},t+' '+(data[k]==null?'ثبت نشده':number(data[k]))))),
        'آخرین تمرین '+date(data.lastActivityAt),'آخرین همگام‌سازی '+date(data.lastSyncAt));
    });
    body.replaceChildren(row('عضویت '+date(u.createdAt),'آخرین ورود '+date(u.lastLoginAt)),
      row(button('اعتبار و اشتراک',()=>{if(dialog.canLeave()) actions.openAdminSubscriptionModal(u);},true),
        button('بازنشانی رمز',()=>{if(dialog.canLeave()) actions.openAdminResetPasswordModal(u);})),
      form,devices,stats);
  }
  reload();
}

export function adminTabs(ctx, parts, options, duration) {
  const {state,actions}=ctx;
  const data=state.adminDirectory;
  const filters=state.adminQuery||{};
  const panels=state.adminPanels??={};
  const section=(key,label,node,initial=false)=>el('details',{
    className:'stack',open:panels[key]??initial,onToggle:e=>{if(e.target.isConnected)panels[key]=e.target.open;}},
    el('summary',{className:'card',style:{fontWeight:700,cursor:'pointer'}},label),node);
  const cards=grid(Object.entries({total:'کل حساب‌ها',activeAccounts:'حساب فعال',expiringSoon:'نزدیک انقضا',expired:'منقضی'})
    .map(([k,t])=>el('div',{className:'card stack'},t,el('strong',{style:{fontSize:'1.4rem'}},number(data.summary[k])))));
  const go=page=>{state.adminQuery={...filters,page};actions.loadAdminUsers();};
  const search=el('form',{className:'card stack',onSubmit:e=>{
    e.preventDefault();
    state.adminQuery={...Object.fromEntries(new FormData(e.target)),page:1};
    actions.loadAdminUsers(state.adminQuery.subscriptionFilter);
  }},field('q','جست‌وجو',filters.q,{placeholder:'نام، نام کاربری، ایمیل یا موبایل',maxlength:150,type:'search'}),
    grid(select('status','حساب',{'':'همه',...statuses},filters.status),
      select('role','نقش',{'':'همه',...roles},filters.role),
      select('subscriptionFilter','اشتراک',Object.fromEntries(options.map(o=>[o.id,o.label])),state.adminUsersSubscriptionFilter),
      select('sort','مرتب‌سازی',{createdAt:'عضویت',lastLoginAt:'آخرین ورود',displayName:'نام',expiresAt:'پایان اعتبار'},filters.sort),
      select('order','ترتیب',{desc:'نزولی',asc:'صعودی'},filters.order)),
    row(el('button',{type:'submit',className:'btn btn-primary'},'اعمال و بازخوانی'),
      button('پاک کردن فیلترها',()=>{state.adminQuery={};actions.loadAdminUsers('all');})));
  const users=stack(parts.migration ? el('div', {className:'card', style:{borderColor:'var(--danger-color)', background:'var(--danger-bg)'}}, parts.migration) : null, cards,section('create','افزودن کاربر',parts.createUserForm),search,
    row('نتایج '+number(data.filteredTotal),button('قبلی',()=>go(data.page-1),false,data.page<=1),
      'صفحه '+number(data.page),button('بعدی',()=>go(data.page+1),false,data.page*data.limit>=data.filteredTotal)),
    data.items.length?data.items.map(u=>{
      const edit=button('ویرایش کاربر',e=>editUser(ctx,u,e.currentTarget),true);
      edit.id='admin-edit-'+u.id;
      return el('div',{className:'card',style:{overflowWrap:'anywhere'}},
        el('div',{className:'admin-user-row'},stack(el('strong',{},u.displayName),el('bdi',{},u.username),u.email||''),
          stack(roles[u.role]+' • '+statuses[u.status],duration(u.subscription,parts.policy)),edit));
    }):'کاربری پیدا نشد.',
    section('policy','تنظیمات عمومی اشتراک • '+(parts.policy.enforcementEnabled?'محدودیت فعال':'محدودیت خاموش'),parts.policyCard));
  const content=stack(section('queue','صف انتشار و ابزارهای واژگان',parts.stagingCard,true),
    parts.persianCatalogCard ? section('persian','مدیریت مستقل کاتالوگ فارسی (مرحله و سختی)',parts.persianCatalogCard,true) : null,
    section('ota','انتشار اندروید',parts.otaCard),section('seed','ورود بسته رسمی',parts.seedCard),
    section('db','نگهداری و گزارش حجم پایگاه داده',stack(parts.snapshotDiagCard, parts.storageCard, parts.migration||'مهاجرت معوقی گزارش نشده است.'),true));
  const tabs=grid();
  const root=stack(tabs,users,content);
  root.classList.add('admin-directory');
  const css = el('style',{},`
    .admin-directory summary:focus-visible {outline:2px solid currentColor}
    .admin-directory details[open] > summary {margin-bottom:10px}
    .admin-directory .admin-user-row {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;align-items:center;gap:12px}
    @media (max-width:640px) {
      .admin-directory .admin-user-row {grid-template-columns:minmax(0,1fr)}
      .admin-directory .admin-user-row button {width:100%}
    }
  `);
  root.prepend(css);
  const formStates=new Map();
  for (const form of root.querySelectorAll('form')) {
    if (form!==search && form.dataset?.adminFilter!=='true') formStates.set(form,{baseline:snapshotFormValues(form),touched:new Set()});
  }
  const trackInteraction=e=>{
    const form=e.target?.form;
    if (!form || form===search || form.dataset?.adminFilter==='true' || !e.isTrusted || isAutofilledControl(e.target)) return;
    const entry=formStates.get(form);
    if (entry) entry.touched.add(e.target);
  };
  root.addEventListener('input',trackInteraction);
  root.addEventListener('change',trackInteraction);
  root.addEventListener('reset',e=>{
    const form=e.target;
    const entry=formStates.get(form);
    if (!entry) return;
    entry.touched.clear();
    queueMicrotask(()=>{ entry.baseline=snapshotFormValues(form); });
  });
  function hasDirtyForm() {
    for (const [form,entry] of formStates.entries()) {
      if (form.isConnected && isFormDirty(form,entry.baseline,entry.touched)) return true;
    }
    return false;
  }
  function activate(key) {
    state.adminTab=key;
    users.style.display=key==='users'?'':'none';
    content.style.display=key==='content'?'':'none';
    tabs.replaceChildren(...[['users','کاربران و اشتراک‌ها'],['content','محتوا و انتشار']].map(([id,t])=>{
      const b=button(t,()=>{
        if(id===key)return;
        if(hasDirtyForm() && !window.confirm('فرم ذخیره‌نشده دارید. تب عوض شود؟'))return;
        activate(id);
        tabs.querySelector('[aria-pressed="true"]').focus();
      },id===key);
      b.setAttribute('aria-pressed',String(id===key));
      return b;
    }));
  }
  activate(state.adminTab||'users');
  return root;
}
