// Formu doldurur; "Giriş" düğmesine her zaman kullanıcı basar.
(() => {
  const SUBMITTED = 'fcSubmitted';
  const NOT_FOUND = ['36009', '36015', '36035'];
  const RETRYABLE = ['36000', '36011', '36014', '36025', '36041', '36042'];
  const loadedAt = Date.now();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const norm = t => t.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const send = async msg => {
    const r = await chrome.runtime.sendMessage(msg);
    if (!r?.ok) throw new Error(r?.error || 'Eklenti yanıt vermedi');
    return r.value;
  };

  let busy = false, filledFor = null, detailSince = 0, errors = [];

  // ---- Sayfadaki küçük panel ----
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    div{position:fixed;right:16px;bottom:16px;z-index:2147483647;width:290px;background:#fff;color:#1c2530;
      border:1px solid #c9d1da;border-top:4px solid #c8102e;border-radius:8px;padding:14px;
      font:14px/1.45 "Segoe UI",system-ui,sans-serif;box-shadow:0 6px 24px #0003}
    b,span,p{display:block;margin:0 0 6px} span{color:#55616e;font-size:13px} p{font-weight:600}
    button{font:inherit;padding:5px 12px;margin-right:6px;border:1px solid #c9d1da;border-radius:6px;background:#f5f7f9;color:inherit;cursor:pointer}
  </style><div><b></b><span></span><p role="status"></p><button id="skip">Atla</button><button id="pause">Duraklat</button></div>`;
  const $ = q => root.querySelector(q);
  const say = t => { if ($('p').textContent !== t) $('p').textContent = t; };
  let shown = null;
  $('#skip').onclick = () => { if (shown && !busy) finish(shown, 'atlandı'); };
  $('#pause').onclick = async () => { await send({ type: 'pause' }); host.remove(); };

  function panel(cur) {
    shown = cur.item;
    if (!host.isConnected) document.body.append(host);
    $('b').textContent = `Fatura Çekici · ${cur.done + 1} / ${cur.total}`;
    $('span').textContent = `${cur.item.ticket} · ${cur.item.name}`;
  }

  async function finish(item, status, note, files) {
    busy = true; // sayfa yenilenene kadar başka iş yapma
    await send({ type: 'result', id: item.id, status, note, files });
    sessionStorage.removeItem(SUBMITTED);
    say(`${status[0].toLocaleUpperCase('tr')}${status.slice(1)}. Sıradakine geçiliyor…`);
    await sleep(2500);
    const next = await send({ type: 'current' });
    if (next) location.assign('/');
    else { say('Liste bitti ya da duraklatıldı.'); busy = false; }
  }

  // ---- Form ----
  function setValue(el, v) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('focusout', { bubbles: true }));
  }

  document.addEventListener('submit', () => {
    const el = document.querySelector('#pnrNumberInput');
    if (el) sessionStorage.setItem(SUBMITTED, el.value.trim());
  }, true);

  async function loadErrors() {
    const before = norm(document.body.innerText);
    const codes = [...NOT_FOUND, ...RETRYABLE, '36004', '36010', '36023'];
    for (const lang of ['tr', 'en']) {
      try {
        const j = await (await fetch(`/api/v1/translations?bundle=eticket&language=${lang}`)).json();
        for (const code of codes) {
          const text = norm(j.data.translations.ibs['Error-DS-' + code] || '').slice(0, 60);
          if (text && !before.includes(text)) errors.push({ code, text });
        }
      } catch { /* metinler alınamazsa kullanıcı "Atla" ile ilerler */ }
    }
  }

  async function onForm(item) {
    const s = document.querySelector('#pnrSurnameInput');
    const t = document.querySelector('#pnrNumberInput');
    if (!s || !t) return;
    // reCAPTCHA betiği eklendiyse sayfa etkileşime hazır demektir
    if (!document.getElementById('recaptchaApi') && Date.now() - loadedAt < 6000) return;
    if (filledFor !== item.id) {
      setValue(s, item.surname);
      setValue(t, item.ticket);
      filledFor = item.id;
      document.querySelector('#buttonLogin')?.focus();
      say('Bilgiler dolduruldu. Giriş düğmesine siz basın.');
      return;
    }
    if (sessionStorage.getItem(SUBMITTED) !== item.ticket) return;
    const body = norm(document.body.innerText);
    const err = errors.find(e => body.includes(e.text));
    if (!err) return;
    if (err.code === '36023') return finish(item, 'acente bileti', 'Fatura bileti kesen acenteden istenmeli');
    if (NOT_FOUND.includes(err.code)) return finish(item, 'bulunamadı', err.text);
    if (RETRYABLE.includes(err.code)) return say('Site hata verdi. Biraz bekleyip yeniden Giriş’e basın ya da atlayın.');
    say('Soyadı ya da bilet numarası kabul edilmedi. Düzeltip Giriş’e basın ya da atlayın.');
  }

  // ---- Fatura sayfası ----
  function capture(el) {
    return new Promise(resolve => {
      const end = v => { clearTimeout(timer); removeEventListener('message', on); delete document.documentElement.dataset.fcCapture; resolve(v); };
      const on = e => { if (e.source === window && typeof e.data?.fcPdf === 'string') end(e.data.fcPdf); };
      const timer = setTimeout(() => end(null), 8000);
      addEventListener('message', on);
      document.documentElement.dataset.fcCapture = '1';
      el.click();
    });
  }

  const clean = t => t.replace(/[\\/:*?"<>|~\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  function kind(title) {
    const t = title.toLocaleLowerCase('tr');
    const refund = /iade|refund/.test(t);
    if (/emd/.test(t)) return clean(title.replace(/görüntüle|view/gi, ''));
    return refund ? 'iade' : 'satis';
  }

  async function onDetail(item) {
    if (sessionStorage.getItem(SUBMITTED) !== item.ticket) { busy = true; location.assign('/'); return; }
    detailSince ||= Date.now();
    const find = () => [...document.querySelectorAll('[class*="TicketItem_ticketTitle"]')];
    if (!find().length) {
      say('Fatura bekleniyor…');
      if (Date.now() - detailSince > 15000) await finish(item, 'bulunamadı', 'Sayfada basılmış fatura yok');
      return;
    }
    busy = true;
    await sleep(1000);
    const files = [], failed = [];
    for (const el of find()) {
      const label = kind(el.textContent);
      say(`İndiriliyor: ${label}`);
      const dataUrl = await capture(el);
      if (!dataUrl?.startsWith('data:application/pdf')) { failed.push(label); continue; }
      try {
        files.push(await send({ type: 'savePdf', dataUrl, filename: `THY Faturalar/${item.ticket}_${clean(item.name)}_${label}.pdf` }));
      } catch (e) { failed.push(`${label} (${e.message})`); }
      await sleep(800);
    }
    if (!files.length) await finish(item, 'hata', 'PDF alınamadı: ' + failed.join(', '));
    else await finish(item, failed.length ? 'eksik' : 'indirildi', failed.length ? 'Alınamayan: ' + failed.join(', ') : '', files);
  }

  async function tick() {
    if (busy) return;
    const cur = await send({ type: 'current' });
    if (busy) return;
    if (!cur) { host.remove(); filledFor = null; return; }
    panel(cur);
    if (location.pathname.startsWith('/ticketdetail')) await onDetail(cur.item);
    else { detailSince = 0; await onForm(cur.item); }
  }

  (async () => {
    let ready = false;
    for (;;) {
      try {
        if (!ready && await send({ type: 'current' })) { ready = true; await loadErrors(); }
        await tick();
      } catch (e) {
        if (!chrome.runtime?.id) return; // eklenti yeniden yüklendi
        console.warn('Fatura Çekici:', e);
        busy = false;
      }
      await sleep(700);
    }
  })();
})();
