// Küçük .xlsx okuyucu: dosya tarayıcıdan çıkmaz, dış kütüphane gerekmez.
async function readXlsx(buffer) {
  const v = new DataView(buffer), bytes = new Uint8Array(buffer), dec = new TextDecoder();
  let e = buffer.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Bu dosya .xlsx değil. Excel’de "Farklı Kaydet" ile .xlsx yapın.');
  const entries = new Map();
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0; n--) {
    const nameLen = v.getUint16(p + 28, true);
    entries.set(dec.decode(bytes.subarray(p + 46, p + 46 + nameLen)), {
      method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true)
    });
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  const xml = async name => {
    const f = entries.get(name);
    if (!f) return null;
    const start = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
    const raw = new Blob([bytes.subarray(start, start + f.size)]);
    const text = f.method === 0 ? await raw.text()
      : await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    return new DOMParser().parseFromString(text, 'application/xml');
  };
  const all = (node, tag) => [...node.getElementsByTagNameNS('*', tag)];
  const text = node => all(node, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');

  const wb = await xml('xl/workbook.xml'), rels = await xml('xl/_rels/workbook.xml.rels');
  if (!wb || !rels) throw new Error('Excel dosyası okunamadı (şifreli olabilir).');
  const sst = await xml('xl/sharedStrings.xml');
  const strings = sst ? all(sst, 'si').map(text) : [];
  const target = new Map(all(rels, 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));

  const sheets = [];
  for (const s of all(wb, 'sheet')) {
    const rid = [...s.attributes].find(a => a.localName === 'id' && a.name !== 'id')?.value;
    const t = target.get(rid) || '';
    const doc = await xml(t.startsWith('/') ? t.slice(1) : 'xl/' + t);
    if (!doc) continue;
    const rows = all(doc, 'row').map(r => {
      const cells = [];
      all(r, 'c').forEach((c, i) => {
        const letters = (c.getAttribute('r') || '').replace(/\d+/g, '');
        const col = letters ? [...letters].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : i;
        const type = c.getAttribute('t'), val = all(c, 'v')[0]?.textContent ?? '';
        cells[col] = type === 's' ? strings[+val] ?? '' : type === 'inlineStr' ? text(c) : val;
      });
      return { cells, hidden: ['1', 'true'].includes(r.getAttribute('hidden')) };
    });
    sheets.push({ name: s.getAttribute('name'), rows });
  }
  return sheets;
}

function guessSurname(name) {
  const n = name.trim().replace(/\s+/g, ' ');
  if (n.includes('/')) return n.split('/')[0].trim();
  return n.replace(/ (MR|MRS|MS|MISS|MSTR|CHD|INF)$/i, '').split(' ').pop();
}

// Sayfadan biletleri çıkarır. Başlık satırı bulunamazsa null döner.
function extractTickets(sheet) {
  const find = (cells, re) => cells.findIndex(c => re.test(String(c ?? '').trim()));
  for (let h = 0; h < Math.min(sheet.rows.length, 30); h++) {
    const cells = Array.from(sheet.rows[h].cells, c => c ?? '');
    const ticket = find(cells, /^(e-?)?(ticket|bilet)( ?(no|number|num|numaras[ıi]))?\.?$/i);
    const name = find(cells, /^(passenger|pax|yolcu)( ?(name|ad[ıi].*|[iı]sm[iı]))?$|^ad[ıi]? ?soyad[ıi]?$/i);
    if (ticket < 0 || name < 0) continue;
    const good = [], bad = [];
    for (const r of sheet.rows.slice(h + 1)) {
      let t = String(r.cells[ticket] ?? '').trim();
      const n = String(r.cells[name] ?? '').trim();
      if (!t && !n) continue;
      if (/^\d+(\.\d+)?E\+?\d+$/i.test(t)) t = Number(t).toFixed(0);
      t = t.replace(/[\s-]/g, '').replace(/\.0+$/, '');
      const row = { ticket: t, name: n, hidden: r.hidden, sheet: sheet.name };
      (/^235\d{10}$/.test(t) && n ? good : bad).push(row);
    }
    return { good, bad };
  }
  return null;
}
