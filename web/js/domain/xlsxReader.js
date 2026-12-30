/**
 * Pure-JS ZIP Central Directory + DeflateStream + SpreadsheetML XML extraction for XLSX files.
 * Extracted from web/js/domain/fileReaders.js for modular reuse.
 */

const MAX_XLSX_ENTRY_BYTES = 20 * 1024 * 1024;

function decodeXmlEntities(str) {
  if (!str || !str.includes('&')) return str || '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

async function decompressDeflateRaw(compressedBytes, maxBytes = MAX_XLSX_ENTRY_BYTES) {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('مرورگر از خواندن مستقیم اکسل (DecompressionStream) پشتیبانی نمی‌کند؛ فایل را به CSV تبدیل کنید.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(compressedBytes).catch(() => {});
  writer.close().catch(() => {});
  const reader = ds.readable.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      throw new Error('حجم برگه فایل اکسل بیش از سقف مجاز است');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function readZipCentralEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Search backwards for EOCD signature 0x06054b50
  const minPos = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('ساختار ZIP فایل اکسل معتبر نیست');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries = [];

  let ptr = cdOffset;
  for (let idx = 0; idx < totalEntries && ptr + 46 <= bytes.length; idx++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const uncompressedSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));

    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function extractZipEntryText(bytes, entry) {
  if (entry.uncompressedSize > MAX_XLSX_ENTRY_BYTES) {
    throw new Error('حجم برگه فایل اکسل بیش از سقف مجاز است');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lh = entry.localHeaderOffset;
  if (lh + 30 > bytes.length || view.getUint32(lh, true) !== 0x04034b50) {
    throw new Error('هدر فایل فشرده نامعتبر است');
  }
  const lfNameLen = view.getUint16(lh + 26, true);
  const lfExtraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + lfNameLen + lfExtraLen;
  const compSlice = bytes.subarray(dataStart, dataStart + entry.compressedSize);

  let rawBytes;
  if (entry.compressionMethod === 0) {
    if (compSlice.byteLength > MAX_XLSX_ENTRY_BYTES) {
      throw new Error('حجم برگه فایل اکسل بیش از سقف مجاز است');
    }
    rawBytes = compSlice;
  } else if (entry.compressionMethod === 8) {
    rawBytes = await decompressDeflateRaw(compSlice, MAX_XLSX_ENTRY_BYTES);
  } else {
    throw new Error(`الگوریتم فشرده‌سازی پشتیبانی نمی‌شود: ${entry.compressionMethod}`);
  }
  return new TextDecoder('utf-8').decode(rawBytes);
}

function parseSharedStringsXml(xmlText) {
  const list = [];
  const siRegex = /<(?:[a-z0-9_]+:)?si\b[^>]*>([\s\S]*?)<\/(?:[a-z0-9_]+:)?si>/gi;
  const tRegex = /<(?:[a-z0-9_]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[a-z0-9_]+:)?t>/gi;
  let siMatch;
  while ((siMatch = siRegex.exec(xmlText)) !== null) {
    const inner = siMatch[1];
    let combined = '';
    tRegex.lastIndex = 0;
    let tMatch;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    list.push(combined);
  }
  return list;
}

function colLettersToIndex(letters) {
  let result = 0;
  const upper = String(letters || '').toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    const code = upper.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      result = result * 26 + (code - 64);
    }
  }
  return Math.max(0, result - 1);
}

function getXmlAttr(attrStr, attrName) {
  const m = attrStr.match(new RegExp(`\\b${attrName}\\s*=\\s*["']([^"']*)["']`, 'i'));
  return m ? m[1] : null;
}

function parseWorksheetXml(xmlText, sharedStrings) {
  const rows = [];
  const rowRegex = /<(?:[a-z0-9_]+:)?row\b[^>]*>([\s\S]*?)<\/(?:[a-z0-9_]+:)?row>/gi;
  const cellRegex = /<(?:[a-z0-9_]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[a-z0-9_]+:)?c>)/gi;
  const valRegex = /<(?:[a-z0-9_]+:)?v\b[^>]*>([\s\S]*?)<\/(?:[a-z0-9_]+:)?v>/i;
  const tAllRegex = /<(?:[a-z0-9_]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[a-z0-9_]+:)?t>/gi;

  let rowMatch;
  while ((rowMatch = rowRegex.exec(xmlText)) !== null) {
    const currentRow = [];
    cellRegex.lastIndex = 0;
    let cellMatch;
    while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
      const attrs = cellMatch[1] || '';
      const body = cellMatch[2] || '';
      const cellType = getXmlAttr(attrs, 't');
      const cellRef = getXmlAttr(attrs, 'r');

      let rawVal = '';
      if (cellType === 'inlineStr') {
        tAllRegex.lastIndex = 0;
        let tMatch;
        while ((tMatch = tAllRegex.exec(body)) !== null) {
          rawVal += decodeXmlEntities(tMatch[1]);
        }
      } else {
        const vm = body.match(valRegex);
        if (vm) rawVal = decodeXmlEntities(vm[1]);
      }

      const trimmedVal = rawVal.trim();
      let resolved = trimmedVal;
      if (cellType === 's') {
        const idx = parseInt(trimmedVal, 10);
        if (Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length) {
          resolved = sharedStrings[idx];
        }
      }

      if (cellRef) {
        const lettersMatch = cellRef.match(/^[A-Za-z]+/);
        if (lettersMatch) {
          const colIdx = colLettersToIndex(lettersMatch[0]);
          while (currentRow.length < colIdx) {
            currentRow.push('');
          }
        }
      }
      currentRow.push(resolved);
    }
    if (currentRow.some((c) => c !== '')) {
      rows.push(currentRow);
    }
  }
  return rows;
}

/**
 * Extracts the primary worksheet from an `.xlsx` buffer as CSV-formatted text (or returns warning object).
 */
export async function extractXlsxAsCsvText(inputBuffer) {
  const bytes = inputBuffer instanceof Uint8Array
    ? inputBuffer
    : new Uint8Array(inputBuffer);
  const entries = readZipCentralEntries(bytes);
  const sharedEntry = entries.find((e) => e.name === 'xl/sharedStrings.xml');
  const sheetEntry = entries.find((e) => e.name === 'xl/worksheets/sheet1.xml')
    || entries.find((e) => e.name.startsWith('xl/worksheets/sheet') && e.name.endsWith('.xml'));

  if (!sheetEntry) {
    return {
      missingSheetWarning: {
        type: 'UNKNOWN_FORMAT',
        lineNumber: 1,
        rawText: '',
        message: 'هیچ برگه‌ای (Worksheet) در فایل اکسل یافت نشد.',
      },
      csvText: '',
    };
  }

  const sharedStrings = sharedEntry
    ? parseSharedStringsXml(await extractZipEntryText(bytes, sharedEntry))
    : [];
  const sheetXml = await extractZipEntryText(bytes, sheetEntry);
  const sheetRows = parseWorksheetXml(sheetXml, sharedStrings);
  if (sheetRows.length === 0) {
    return { missingSheetWarning: null, csvText: '' };
  }

  const csvText = sheetRows
    .map((row) => row.map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  return { missingSheetWarning: null, csvText };
}
