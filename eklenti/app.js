const $ = id => document.getElementById(id);
const send = async msg => {
  const r = await chrome.runtime.sendMessage(msg);
  if (!r?.ok) $('error').textContent = r?.error || 'Eklenti yanıt vermedi';
  return r?.value;
};
let parsed = [], state = { items: [] };

// ---- Excel ----
async function openFile(file) {
  $('error').textContent = ''; $('options').hidden = true;
  if (!file) return;
  try {
    const sheets = await readXlsx(await file.arrayBuffer());
    parsed = sheets.map(s => ({ name: s.name, data: extractTickets(s) })).filter(s => s.data);
    if (!parsed.length) throw new Error('“Ticket” ve “Passenger Name” başlıkları hiçbir sayfada bulunamadı.');
  } catch (e) { $('error').textContent = e.message; return; }
  $('sheets').replaceChildren(...parsed.map((s, i) => {
    const l = document.createElement('label'), c = document.createElement('input');
    c.type = 'checkbox'; c.checked = true; c.value = i; c.onchange = summarize;
    l.append(c, ` ${s.name} (${s.data.good.length} satır)`);
    return l;
  }));
  $('options').hidden = false;
  summarize();
}

function selection() {
  const rows = { good: [], bad: [] };
  for (const c of $('sheets').querySelectorAll('input:checked')) {
    for (const k of ['good', 'bad']) rows[k].push(...parsed[c.value].data[k].filter(r => !$('visible').checked || !r.hidden));
  }
  const items = new Map();
  for (const r of rows.good) {
    const old = items.get(r.ticket);
    if (old) { if (!old.sheet.split(', ').includes(r.sheet)) old.sheet += ', ' + r.sheet; continue; }
    items.set(r.ticket, { id: r.ticket, ticket: r.ticket, name: r.name, surname: guessSurname(r.name), sheet: r.sheet, status: 'bekliyor', note: '', files: [] });
  }
  return { items: [...items.values()], repeats: rows.good.length - items.size, bad: rows.bad };
}

function summarize() {
  const { items, repeats, bad } = selection();
  let t = `${items.length} farklı bilet.`;
  if (repeats) t += ` ${repeats} tekrar eden satır birleştirildi.`;
  if (bad.length) t += ` ${bad.length} satır alınmadı (235 ile başlayan 13 haneli numara ya da yolcu adı yok): ${bad.slice(0, 5).map(b => b.ticket || b.name).join(', ')}${bad.length > 5 ? '…' : ''}`;
  $('summary').textContent = t;
  $('add').disabled = !items.length;
}

$('file').onchange = e => openFile(e.target.files[0]);
$('visible').onchange = summarize;
$('drop').ondragover = e => { e.preventDefault(); $('drop').classList.add('over'); };
$('drop').ondragleave = () => $('drop').classList.remove('over');
$('drop').ondrop = e => { e.preventDefault(); $('drop').classList.remove('over'); openFile(e.dataTransfer.files[0]); };
$('add').onclick = async () => {
  if (state.items.length && !confirm('Mevcut listenin yerine yenisi gelsin mi?')) return;
  await send({ type: 'load', items: selection().items });
  $('options').hidden = true; $('file').value = '';
};

// ---- Liste ----
$('start').onclick = () => send({ type: 'start' });
$('pause').onclick = () => send({ type: 'pause' });
$('retry').onclick = () => send({ type: 'retry' });
$('clear').onclick = () => { if (confirm('Liste silinsin mi? İnen PDF’ler kalır.')) send({ type: 'clear' }); };
$('report').onclick = () => {
  // Formül gibi başlayan hücreler Excel'de çalışmasın
  const q = v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const lines = [['Bilet', 'Yolcu', 'Sayfa', 'Durum', 'Not', 'Dosyalar'],
    ...state.items.map(i => ['\t' + i.ticket, i.name, i.sheet, i.status, i.note, i.files.join(', ')])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map(l => l.map(q).join(';')).join('\r\n')], { type: 'text/csv' }));
  a.download = 'fatura-sonuc.csv'; a.click();
};

function render() {
  const { items, running, currentId } = state;
  $('work').hidden = !items.length;
  const count = s => items.filter(i => i.status === s).length;
  const wait = count('bekliyor'), ok = count('indirildi');
  $('progress').textContent = `${items.length} bilet: ${ok} indirildi, ${wait} bekliyor, ${items.length - ok - wait} inmedi veya eksik${running ? ' · çalışıyor' : ''}`;
  $('meter').max = items.length || 1; $('meter').value = items.length - wait;
  $('start').disabled = running || !wait; $('pause').disabled = !running;
  $('retry').disabled = items.length === ok + wait;
  if (document.activeElement?.closest('#rows')?.id && document.activeElement.tagName === 'INPUT') return; // yazarken bozma
  $('rows').replaceChildren(...items.map(i => {
    const tr = document.createElement('tr');
    if (running && i.id === currentId) tr.className = 'now';
    const td = (...c) => { const d = document.createElement('td'); d.append(...c); tr.append(d); return d; };
    td(i.ticket); td(i.name);
    const inp = document.createElement('input');
    inp.value = i.surname; inp.setAttribute('aria-label', `${i.ticket} soyadı`);
    inp.onchange = () => send({ type: 'surname', id: i.id, surname: inp.value.trim() });
    inp.onblur = () => setTimeout(render);
    td(inp); td(i.sheet);
    const note = document.createElement('small'); note.textContent = i.note;
    td(i.status, note).className = 'status ' + (i.status === 'indirildi' ? 'ok' : i.status === 'bekliyor' ? '' : 'bad');
    const act = td();
    if (i.status !== 'bekliyor') {
      const b = document.createElement('button'); b.textContent = 'Tekrar'; b.onclick = () => send({ type: 'retry', id: i.id }); act.append(b);
    }
    return tr;
  }));
}
chrome.storage.onChanged.addListener(c => { if (c.state) { state = c.state.newValue; render(); } });
chrome.storage.local.get('state').then(r => { state = r.state || state; render(); });
