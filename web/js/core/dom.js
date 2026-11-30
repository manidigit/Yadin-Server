/**
 * Safe DOM helper utilities. Always uses textContent for dynamic text to prevent XSS.
 */

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  if (attrs && typeof attrs === 'object') {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'className' || k === 'class') {
        node.className = String(v);
      } else if (k === 'dataset' && typeof v === 'object') {
        for (const [dk, dv] of Object.entries(v)) {
          if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
        }
      } else if (k === 'style' && typeof v === 'object') {
        Object.assign(node.style, v);
      } else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'required' || k === 'readOnly') {
        node[k] = Boolean(v);
      } else if (k === 'value') {
        node.value = String(v);
      } else {
        node.setAttribute(k, v === true ? '' : String(v));
      }
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    if (child instanceof Node) {
      node.appendChild(child);
    } else {
      node.appendChild(document.createTextNode(String(child)));
    }
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
  return node;
}

export function formatFaNumber(value) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '۰';
  try {
    return new Intl.NumberFormat('fa-IR').format(num);
  } catch {
    return String(num);
  }
}

export function formatDaysFa(days) {
  const d = Math.max(1, Math.round(Number(days) || 1));
  if (d === 1) return '۱ روز';
  if (d < 30) return `${formatFaNumber(d)} روز`;
  if (d < 365) {
    const months = Math.round((d / 30) * 10) / 10;
    return `${formatFaNumber(months)} ماه`;
  }
  const years = Math.round((d / 365) * 10) / 10;
  return `${formatFaNumber(years)} سال`;
}

export function speakSpanish(text, rateOrSettings = 0.92) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return;
  try {
    if (rateOrSettings && typeof rateOrSettings === 'object') {
      if (rateOrSettings.ttsEnabled === false) return;
    }
    const rawRate =
      typeof rateOrSettings === 'number'
        ? rateOrSettings
        : Number(rateOrSettings?.ttsSpeechRate ?? 1.0);
    const rate = Number.isFinite(rawRate) && rawRate >= 0.5 && rawRate <= 2.0 ? rawRate : 0.95;

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(text));
    utter.lang = 'es-ES';
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const esVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('es'));
    if (esVoice) utter.voice = esVoice;
    window.speechSynthesis.speak(utter);
  } catch {
    // Speech synthesis is optional browser enhancement
  }
}
