const SITE = 'https://ebilet-fatura.turkishairlines.com/';
const EMPTY = { items: [], running: false, currentId: null, tabId: null };

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: 'app.html' }));

const getState = async () => (await chrome.storage.local.get('state')).state || structuredClone(EMPTY);

// Durum değişiklikleri sırayla işlenir ki iki mesaj birbirini ezmesin.
let queue = Promise.resolve();
function change(fn) {
  const run = queue.then(async () => {
    const state = await getState();
    const out = await fn(state);
    await chrome.storage.local.set({ state });
    return out;
  });
  queue = run.catch(() => {});
  return run;
}

function advance(s) {
  const next = s.items.find(i => i.status === 'bekliyor');
  s.currentId = next ? next.id : null;
  if (!next) s.running = false;
}

async function openSite(s) {
  try {
    if (s.tabId === null) throw new Error('sekme yok'); // null, etkin sekme demek olurdu
    await chrome.tabs.update(s.tabId, { url: SITE, active: true });
  } catch {
    s.tabId = (await chrome.tabs.create({ url: SITE })).id;
  }
}

async function savePdf({ dataUrl, filename }) {
  const id = await chrome.downloads.download({ url: dataUrl, filename, conflictAction: 'uniquify', saveAs: false });
  for (let n = 0; n < 200; n++) {
    const [d] = await chrome.downloads.search({ id });
    if (d?.state === 'complete') return d.filename.split(/[\\/]/).pop();
    if (d?.state === 'interrupted') throw new Error('İndirme kesildi: ' + d.error);
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error('İndirme tamamlanmadı');
}

const handlers = {
  load: m => change(s => { Object.assign(s, structuredClone(EMPTY), { items: m.items }); }),
  clear: () => change(s => { Object.assign(s, structuredClone(EMPTY)); }),
  start: () => change(async s => {
    advance(s);
    if (!s.currentId) return;
    s.running = true;
    await openSite(s);
  }),
  pause: () => change(s => { s.running = false; }),
  surname: m => change(s => { const i = s.items.find(x => x.id === m.id); if (i) i.surname = m.surname; }),
  retry: m => change(s => {
    for (const i of s.items) if (m.id ? i.id === m.id : !['bekliyor', 'indirildi'].includes(i.status)) {
      i.status = 'bekliyor'; i.note = '';
    }
  }),
  // Site sekmesinin şu an ne yapması gerektiği
  current: async (m, sender) => {
    const s = await getState();
    if (!s.running || sender.tab?.id !== s.tabId) return null;
    const item = s.items.find(i => i.id === s.currentId);
    return item && { item, done: s.items.filter(i => i.status !== 'bekliyor').length, total: s.items.length };
  },
  result: (m, sender) => change(s => {
    if (sender.tab?.id !== s.tabId || m.id !== s.currentId) return;
    const i = s.items.find(x => x.id === m.id);
    Object.assign(i, { status: m.status, note: m.note || '', files: m.files || [] });
    advance(s);
  }),
  savePdf
};

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const h = handlers[m.type];
  if (!h) return;
  Promise.resolve(h(m, sender)).then(v => reply({ ok: true, value: v }), e => reply({ ok: false, error: e.message }));
  return true;
});
