// Only the immutable G23 delta can reach the ZIP decoder. Merge requires separate confirmation.
const digest = 'ec7871501527c9e05f453abfced4197b3ff2168539eb504398e526a220eb08c4';
const tables = ['concepts', 'translations', 'concept_relations', 'contents'];
const messages = {
  add: 'افزودن پیشنهادی', edit: 'ویرایش پیشنهادی', retire: 'کنارگذاری پیشنهادی',
  same: 'از قبل اعمال شده', conflict: 'تعارض', missing: 'یافت نشد',
  duplicate: 'مشابه با شناسه دیگر', blocked: 'وابسته به تعارض'
};

export async function decodeDelta(file) {
  const invalid = () => { throw new Error('فقط فایل اصلی Yadin-G23-Delta.zip قابل بررسی است.'); };
  if (file.size !== 1528150) invalid();
  const bytes = await file.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') !== digest) invalid();
  const v = new DataView(bytes);
  const u16 = i => v.getUint16(i, true);
  const u32 = i => v.getUint32(i, true);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const entries = new Map();
  let pos = 0;
  while (u32(pos) === 0x04034b50) {
    const start = pos + 30 + u16(pos + 26) + u16(pos + 28);
    const name = decoder.decode(bytes.slice(pos + 30, pos + 30 + u16(pos + 26)));
    const compressed = new Blob([bytes.slice(start, start + u32(pos + 18))]);
    if (u16(pos + 8) !== 8) invalid();
    const stream = compressed.stream().pipeThrough(new DecompressionStream('deflate-raw'));
    entries.set(name, decoder.decode(await new Response(stream).arrayBuffer()));
    pos = start + u32(pos + 18);
  }
  const changes = entries.get('changes.jsonl').trimEnd().split('\n').map(line => JSON.parse(line));
  if (changes.length !== 40545) invalid();
  return { changes, review: JSON.parse(entries.get('review.json')) };
}

function refs(t, r) {
  if (!r) return [];
  if (t === 'contents') return [r.concept_uuid];
  if (t === 'translations') return [r.es_public_id, r.fa_public_id];
  if (t === 'concept_relations') return [r.source_concept_public_id, r.target_concept_public_id];
  return [];
}

function key(t, r) {
  if (t === 'concepts') return JSON.stringify([r.language_code, r.full_text]);
  const pair = refs(t, r);
  if (t === 'contents') return JSON.stringify([...pair, r.language_code, r.content_type, r.content_text]);
  if (['SYNONYM','ANTONYM','CONTRAST','RELATED_TO'].includes(r.relation_type)) pair.sort();
  return JSON.stringify([...pair, r.relation_type]);
}

export function compare(delta, live) {
  const proposed = new Map();
  const manual = new Set(delta.review.concepts);
  for (const [t,id,old,next] of delta.changes) {
    if (t === 'concepts' && !old) proposed.set(id,next);
  }
  const indices = {};
  for (const t of tables) {
    indices[t] = new Map();
    for (const [id,row] of live[t]) {
      const k = key(t,row);
      if (!indices[t].has(k)) indices[t].set(k,new Set());
      indices[t].get(k).add(id);
    }
  }
  const blocked = new Set();
  const rows = delta.changes.map(([t,id,old,next]) => {
    const now = live[t].get(id);
    const merged = {...now,...next};
    const links = t === 'concepts' ? [id] : [...new Set([...refs(t,now),...refs(t,merged)])].filter(Boolean);
    const match = fields => fields && Object.keys(fields).every(k => now[k] === fields[k]);
    const divergent = now && next && old ? Object.keys(next).filter(k => now[k] !== next[k] && now[k] !== old[k]) : [];
    let status;
    if (!now) status = !old ? 'add' : !next ? 'same' : 'missing';
    else if (match(next)) status = 'same';
    else if (!old || divergent.length || (!next && !match(old))) status = 'conflict';
    else status = !next || next.deleted_at || next.active === 0 ? 'retire' : 'edit';
    if (status === 'add' || status === 'edit') {
      const others = indices[t].get(key(t,merged));
      if (others && [...others].some(other => other !== id)) status = 'duplicate';
      if (t !== 'concepts' && links.some(i => !live.concepts.has(i) && !proposed.has(i))) status = 'missing';
    }
    if (['missing','duplicate','conflict'].includes(status)) links.forEach(i => blocked.add(i));
    const fields = Object.keys(next || old);
    return { table:t, id, status, links, fields, divergent,
      hasCard:links.some(i => live.concepts.get(i)?.has_card === 1),
      manual:links.some(i => manual.has(i)),
      educational:fields.some(k => k === 'priority_stage' || k === 'default_difficulty'),
      ...(status === 'conflict' ? {before:old, proposed:next, current:Object.fromEntries(fields.map(k=>[k,now[k]]))} : {}) };
  });
  const counts = {}, byTable = {};
  for (const row of rows) {
    if (['add','edit','retire'].includes(row.status) && row.links.some(i => blocked.has(i))) row.status = 'blocked';
    const bucket = byTable[row.table] ??= {};
    bucket[row.status] = (bucket[row.status] || 0) + 1;
    counts[row.status] = (counts[row.status] || 0) + 1;
  }
  return { counts, byTable, rows, withCard:rows.filter(r=>r.hasCard).length,
    educational:rows.filter(r=>r.educational).length };
}

const panels = new WeakMap();
export function previewCard(api, userId) {
  const last = panels.get(api);
  if (last && last.userId === userId && last.token === api.session?.accessToken) return last.root;
  const root = document.createElement('section');
  root.className = 'card stack';
  const add = (tag,text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    root.append(node);
    return node;
  };
  add('h3','بررسی تغییرات G23');
  add('small','بررسی فقط خواندنی است. فایل فقط با تأیید ادغام یا بازگردانی به سرور ارسال می‌شود. تا پایان بررسی صفحه را باز نگه دارید.');
  const input = add('input','');
  input.type = 'file';
  input.accept = '.zip';
  input.className = 'input';
  input.setAttribute('aria-label','انتخاب Yadin-G23-Delta.zip');
  function button(label) {
    const b = add('button',label);
    b.type = 'button';
    b.className = 'btn';
    return b;
  }
  const run = button('شروع بررسی');
  const bar = add('progress','');
  bar.style.width = '100%';
  bar.max = 40545;
  bar.value = 0;
  const info = add('div','فایل Yadin-G23-Delta.zip را انتخاب کنید.');
  info.setAttribute('role','status');
  info.style.whiteSpace = 'pre-line';
  const list = add('details','');
  list.hidden = true;
  const save = button('دانلود گزارش JSON');
  save.disabled = true;
  let job = null, report = null;
  const apply = button('ادغام G23 و انتشار');
  const undo = button('بازگردانی تغییرات G23');
  apply.disabled = true;
  async function submit(mode) {
    const file = input.files[0];
    if (!file || job) { if (!file) info.textContent='فایل اصلی G23 را انتخاب کنید.'; return; }
    const label = mode==='undo' ? 'بازگردانی محتوای قبل از G23 و انتشار نسخهٔ تازه' : 'اعمال ۴۰٬۵۴۵ تغییر و انتشار برای همهٔ کاربران';
    if (!window.confirm(label+'؟\nقبل از ادامه از دیتابیس هاست نسخهٔ پشتیبان بگیرید.')) return;
    apply.disabled=undo.disabled=run.disabled=input.disabled=true;
    try {
      await decodeDelta(file);
      const zip=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.onerror=()=>reject(reader.error);
        reader.readAsDataURL(file);
      });
      info.textContent='در حال ارسال، بررسی و ثبت یک‌جای تغییرات… صفحه را باز نگه دارید.';
      const res=await api.request('POST','/admin/g23-merge',{body:{zip,mode,confirm:'G23-'+mode}});
      info.textContent='نسخهٔ '+res.revision+' منتشر شد. تعداد تغییرات بررسی‌شده '+res.rows+' است.';
      report=null;
      save.disabled=true;
    } catch(e) {
      info.textContent='نتیجه تأیید نشد. قبل از تکرار، نسخهٔ فعلی را بررسی کنید. '+e.message;
    } finally { undo.disabled=run.disabled=input.disabled=false; }
  }
  apply.onclick=()=>submit('apply');
  undo.onclick=()=>submit('undo');
  input.onchange=()=>{ apply.disabled=true; };
  panels.set(api,{userId,root,token:api.session?.accessToken});
  save.onclick = () => {
    if (!report) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(report)], {type:'application/json'}));
    link.download = 'Yadin-G23-report.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  run.onclick = async () => {
    if (job) {
      job.pause = !job.pause;
      run.textContent = job.pause ? 'ادامهٔ بررسی' : 'توقف موقت';
      return;
    }
    if (!input.files.length) return;
    const token = api.session?.accessToken;
    job = {pause:false};
    apply.disabled=true;
    input.disabled = save.disabled = true;
    report = null;
    list.hidden = true;
    list.replaceChildren();
    bar.value = 0;
    run.textContent = 'توقف موقت';
    try {
      info.textContent = 'بررسی اصالت بسته…';
      const delta = await decodeDelta(input.files[0]);
      const live = {};
      let revision;
      for (const table of tables) {
        const map = live[table] = new Map();
        let cursor = 0;
        const pending = new Set(delta.changes.filter(x=>x[0]===table).map(x=>x[1]));
        do {
          while (job.pause && root.isConnected) await new Promise(resolve=>setTimeout(resolve,300));
          if (!root.isConnected || api.session?.accessToken !== token) throw new Error('نشست یا صفحه تغییر کرد. بررسی را دوباره شروع کنید.');
          const page = await api.request('POST','/admin/g23-preview/page',{body:{table,cursor}});
          revision ??= page.revision;
          if (!Array.isArray(page.rows) || page.revision !== revision || (page.next !== null && !(page.next > cursor))) {
            throw new Error('نسخه یا پاسخ سرور تغییر کرد. بررسی را از ابتدا اجرا کنید.');
          }
          for (const row of page.rows) {
            if (!row.public_id || map.has(row.public_id)) throw new Error('شناسهٔ نامعتبر یا تکراری در سرور');
            map.set(row.public_id,row);
            if (pending.delete(row.public_id)) bar.value++;
          }
          cursor = page.next;
          if (cursor === null) bar.value += pending.size;
          info.textContent = 'دریافت برای مقایسه • '+Math.floor(100*bar.value/bar.max)+'٪ • '+bar.value+' از '+bar.max+' • باقی‌مانده '+(bar.max-bar.value);
        } while (cursor !== null);
      }
      report = { revision, digest, dryRun:true, createdAt:new Date().toISOString(), ...compare(delta,live) };
      const fa = n => n.toLocaleString('fa-IR');
      info.textContent = ['پایان بررسی • نسخهٔ '+revision,
        ...Object.entries(report.counts).map(([k,n])=>messages[k]+' '+fa(n)),
        'دارای کارت مرتبط '+fa(report.withCard)+' • شامل سطح یا مرحله '+fa(report.educational),
        'این آمار ردیف‌هاست. وجود کارت به معنی مرور قطعی نیست. پیش از ادغام، سوابق و تغییرات هم‌زمان بررسی شوند.'].join('\n');
      const summary = document.createElement('summary');
      summary.textContent = 'نمونهٔ موارد نیازمند بررسی (حداکثر ۳۰ مورد)';
      list.append(summary);
      for (const r of report.rows.filter(x=>['conflict','missing','duplicate'].includes(x.status)).slice(0,30)) {
        const item = document.createElement('p');
        item.style.overflowWrap = 'anywhere';
        item.textContent = [messages[r.status],r.table,r.id,...r.divergent].join(' • ');
        list.append(item);
      }
      list.hidden = list.childElementCount < 2;
      save.disabled = false;
      apply.disabled = revision!=="148" || !!report.counts.conflict || !!report.counts.missing || (report.counts.duplicate||0)>7 || (report.counts.blocked||0)>50;
    } catch (e) {
      info.textContent = 'بررسی کامل نشد. '+e.message;
    } finally {
      input.disabled = false;
      job = null;
      run.textContent = 'شروع دوباره';
    }
  };
  return root;
}
