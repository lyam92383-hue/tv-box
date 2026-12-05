/* TV Box — service worker.
 * Envoie de « vrais » clics / touches aux sites (via chrome.debugger) pour que la manette
 * fonctionne partout, y compris dans les lecteurs vidéo intégrés (iframes) et pour lancer la lecture. */
const HOME = chrome.runtime.getURL('home.html');
const attached = new Set();

async function ensureAttached(tabId) {
  if (attached.has(tabId)) return;
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
  } catch (e) {
    if (!/already attached/i.test(String(e && e.message))) throw e;
  }
  attached.add(tabId);
}
chrome.debugger.onDetach.addListener(src => attached.delete(src.tabId));
chrome.tabs.onRemoved.addListener(id => attached.delete(id));

async function cdp(tabId, method, params) {
  await ensureAttached(tabId);
  try {
    return await chrome.debugger.sendCommand({ tabId }, method, params);
  } catch (e) {
    // La page a pu changer : on se rattache une fois
    attached.delete(tabId);
    await ensureAttached(tabId);
    return chrome.debugger.sendCommand({ tabId }, method, params);
  }
}

const KEYS = {
  Enter: { code: 'Enter', vk: 13, text: '\r' },
  Escape: { code: 'Escape', vk: 27 },
  Backspace: { code: 'Backspace', vk: 8 },
  Tab: { code: 'Tab', vk: 9 },
  ' ': { code: 'Space', vk: 32, text: ' ' },
  ArrowLeft: { code: 'ArrowLeft', vk: 37 },
  ArrowUp: { code: 'ArrowUp', vk: 38 },
  ArrowRight: { code: 'ArrowRight', vk: 39 },
  ArrowDown: { code: 'ArrowDown', vk: 40 },
  PageUp: { code: 'PageUp', vk: 33 },
  PageDown: { code: 'PageDown', vk: 34 },
  f: { code: 'KeyF', vk: 70, text: 'f' },
  k: { code: 'KeyK', vk: 75, text: 'k' },
  m: { code: 'KeyM', vk: 77, text: 'm' },
  s: { code: 'KeyS', vk: 83, text: 's' },
  MediaPlayPause: { code: 'MediaPlayPause', vk: 179 }
};

async function key(tabId, name) {
  const k = KEYS[name];
  if (!k) return;
  const base = { key: name, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk };
  await cdp(tabId, 'Input.dispatchKeyEvent', Object.assign({ type: k.text ? 'keyDown' : 'rawKeyDown' }, base, k.text ? { text: k.text, unmodifiedText: k.text } : {}));
  await cdp(tabId, 'Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
}

async function mouse(tabId, m) {
  const x = Math.round(m.x), y = Math.round(m.y);
  if (m.kind === 'move') {
    return cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
  }
  if (m.kind === 'click') {
    await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
    await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    return;
  }
  if (m.kind === 'dblclick') {
    await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
    for (const n of [1, 2]) {
      await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: n });
      await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: n });
    }
    return;
  }
  if (m.kind === 'wheel') {
    return cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: m.dx || 0, deltaY: m.dy || 0, button: 'none', buttons: 0 });
  }
}

async function goHome(tabId) {
  await chrome.tabs.update(tabId, { url: HOME });
}

async function quitAll() {
  for (const tabId of attached) { try { await chrome.debugger.detach({ tabId }); } catch (e) {} }
  const wins = await chrome.windows.getAll();
  for (const w of wins) { try { await chrome.windows.remove(w.id); } catch (e) {} }
}

async function toggleWindowFullscreen(windowId) {
  const w = windowId ? await chrome.windows.get(windowId) : await chrome.windows.getLastFocused();
  await chrome.windows.update(w.id, { state: w.state === 'fullscreen' ? 'maximized' : 'fullscreen' });
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const tabId = sender.tab && sender.tab.id;
  const windowId = sender.tab && sender.tab.windowId;
  (async () => {
    if (String(msg.cmd).startsWith('adblock:')) return handleAdblockMessage(msg, tabId);
    if (msg.cmd === 'power') { remoteReply({ t: 'power', a: msg.a === 'shutdown' ? 'shutdown' : 'cancel', min: +msg.min || 1 }); return; }
    switch (msg.cmd) {
      case 'key': return key(tabId, msg.key);
      case 'text': return cdp(tabId, 'Input.insertText', { text: msg.text });
      case 'mouse': return mouse(tabId, msg);
      case 'home': return goHome(tabId);
      case 'quit': return quitAll();
      case 'reload': return chrome.tabs.reload(tabId);
      case 'toggleWindowFullscreen': return toggleWindowFullscreen(windowId);
      case 'release': if (attached.has(tabId)) { attached.delete(tabId); try { await chrome.debugger.detach({ tabId }); } catch (e) {} } return;
      default: return;
    }
  })().then(r => reply({ ok: true, r }), e => reply({ ok: false, error: String(e && e.message || e) }));
  return true;
});

/* ---------- Au démarrage : afficher l'accueil ----------
 * Edge ouvre parfois la page d'accueil avant d'avoir fini de charger l'extension (page « bloquée ») :
 * dès que l'extension est prête, on (re)charge l'accueil dans l'onglet de départ. */
async function showHomeOnStart() {
  const tabs = await chrome.tabs.query({});
  const blank = /^(about:blank|chrome-error:|edge:\/\/(newtab|welcome)|chrome:\/\/(newtab|startpage|welcome)|opera:|chrome-search:)/;
  let kept = false;
  for (const t of tabs) {
    const u = t.pendingUrl || t.url || '';
    if (!u || u.startsWith(HOME) || blank.test(u)) {
      // Un seul accueil : les autres onglets vides / pages d'accueil du navigateur sont fermés
      if (!kept) { kept = true; await chrome.tabs.update(t.id, { url: HOME, active: true }); }
      else { try { await chrome.tabs.remove(t.id); } catch (e) {} }
    }
  }
}
chrome.runtime.onStartup.addListener(showHomeOnStart);
chrome.runtime.onInstalled.addListener(showHomeOnStart);

/* ---------- Une seule « chaîne » à l'écran : pas d'onglets surprises ----------
 * Les sites (surtout ceux avec pubs) ouvrent parfois des nouveaux onglets invisibles sur une télé.
 * Même site → on l'ouvre à la place de la page actuelle ; autre site (souvent une pub) → fermé. */
const AUTH_HOSTS = /(^|\.)(accounts\.google\.com|appleid\.apple\.com|login\.live\.com|login\.microsoftonline\.com|facebook\.com|amazon\.[a-z.]+|discord\.com|twitch\.tv|id\.twitch\.tv|spotify\.com|netflix\.com|disneyplus\.com|crunchyroll\.com|primevideo\.com)$/i;

function siteOf(url) {
  try {
    const h = new URL(url).hostname.split('.');
    return h.slice(-2).join('.');
  } catch (e) { return ''; }
}

const pending = new Map();
chrome.tabs.onCreated.addListener(tab => {
  if (tab.openerTabId == null) return;
  pending.set(tab.id, tab.openerTabId);
  setTimeout(() => pending.delete(tab.id), 15000);
});
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (!pending.has(tabId) || !info.url && !(tab.pendingUrl || tab.url)) return;
  const url = info.url || tab.pendingUrl || tab.url;
  if (!url || url === 'about:blank') return;
  const opener = pending.get(tabId);
  pending.delete(tabId);
  let openerTab;
  try { openerTab = await chrome.tabs.get(opener); } catch (e) { return; }
  let host = '';
  try { host = new URL(url).hostname; } catch (e) {}
  if (AUTH_HOSTS.test(host) && siteOf(url) !== siteOf(openerTab.url)) return; // fenêtre de connexion : on laisse
  try {
    if (siteOf(url) === siteOf(openerTab.url) || url.startsWith(HOME)) {
      await chrome.tabs.update(opener, { url, active: true });
    }
    await chrome.tabs.remove(tabId);
    await chrome.tabs.update(opener, { active: true });
  } catch (e) {}
});


/* =====================================================================
   Bloqueur de pubs
   ===================================================================== */
/* TV Box — bloqueur de pubs pour Anime-Sama (chargé par background.js).
 * - Bloque les régies de pub / popunders pour tout ce qui se charge dans l'onglet Anime-Sama
 *   (y compris les lecteurs vidéo intégrés), via des règles declarativeNetRequest limitées à cet onglet.
 * - Empêche les pop-ups (window.open) dans la page et ses lecteurs.
 * - Ajoute ici d'autres sites dans AD_SITES si tu veux le bloqueur ailleurs. */

const AD_SITES = /(^|\.)(anime-sama\.[a-z.]+|popflix\.fr)$/i;

const AD_DOMAINS = [
  // Google & grandes régies
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adservice.google.com', 'pagead2.googlesyndication.com',
  'amazon-adsystem.com', 'adnxs.com', 'rubiconproject.com', 'pubmatic.com', 'criteo.com', 'criteo.net', 'openx.net',
  'adform.net', 'smartadserver.com', 'taboola.com', 'outbrain.com', 'mgid.com', 'revcontent.com', 'adskeeper.com', 'adskeeper.co.uk',
  // Popunders / pop-ups / redirections
  'popads.net', 'popcash.net', 'propellerads.com', 'propellerclick.com', 'adsterra.com', 'adsterratools.com', 'a-ads.com',
  'exoclick.com', 'exosrv.com', 'exdynsrv.com', 'juicyads.com', 'trafficjunky.net', 'hilltopads.net', 'hilltopads.com',
  'adcash.com', 'clickadu.com', 'onclickads.net', 'onclickalgo.com', 'onclickperformance.com', 'monetag.com', 'galaksion.com',
  'rollerads.com', 'bidvertiser.com', 'admaven.com', 'ad-maven.com', 'richpush.co', 'pushame.com', 'evadav.com',
  'highperformanceformat.com', 'profitableratecpm.com', 'profitablegatecpm.com', 'effectiveratecpm.com', 'effectivegatecpm.com',
  'displayvertising.com', 'adsco.re', 'aclib.net', 'acscdn.com', 'tsyndicate.com', 'trafficstars.com', 'twinrdengine.com',
  'zeroredirect.com', 'zeropark.com', 'popmyads.com', 'adspyglass.com', 'clickaine.com', 'ylliX.net', 'adxpremium.services',
  'betterads.co', 'dtscout.com', 'dtscdn.com', 'cpmstar.com', 'yieldmo.com', 'adition.com', 'seedtag.com', 'teads.tv',
  // Traqueurs publicitaires courants
  'scorecardresearch.com', 'quantserve.com', 'mc.yandex.ru', 'an.yandex.ru', 'yandexadexchange.net'
].map(d => d.toLowerCase());

const URL_PATTERNS = ['popunder', '/pop.js', 'adsbygoogle'];

const RULE_BASE = 500000; // id des règles = RULE_BASE + tabId * 4 + n
const enabledKey = 'adblockEnabled';
const activeTabs = new Map(); // tabId -> horodatage du chargement

async function isEnabled() {
  const r = await chrome.storage.local.get(enabledKey);
  return r[enabledKey] !== false; // activé par défaut
}

// Les id d'onglet peuvent être énormes (Opera) : chaque onglet reçoit un petit numéro de « case ».
const slots = new Map();
function slotOf(tabId) {
  if (!slots.has(tabId)) {
    const used = new Set(slots.values());
    let s = 1; while (used.has(s)) s++;
    slots.set(tabId, s);
  }
  return slots.get(tabId);
}

function rulesFor(tabId) {
  const base = RULE_BASE + slotOf(tabId) * 4;
  const all = ['main_frame', 'sub_frame', 'script', 'xmlhttprequest', 'image', 'media', 'ping', 'stylesheet', 'websocket', 'other'];
  return [
    { id: base, priority: 3, action: { type: 'block' }, condition: { tabIds: [tabId], requestDomains: AD_DOMAINS, resourceTypes: all } },
    ...URL_PATTERNS.map((p, i) => ({
      id: base + 1 + i, priority: 2, action: { type: 'block' },
      condition: { tabIds: [tabId], urlFilter: p, resourceTypes: all.filter(t => t !== 'main_frame') }
    }))
  ];
}

async function enableForTab(tabId) {
  const ids = rulesFor(tabId).map(r => r.id);
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: ids, addRules: rulesFor(tabId) });
  if (!activeTabs.has(tabId)) activeTabs.set(tabId, Date.now());
}
async function disableForTab(tabId) {
  const ids = rulesFor(tabId).map(r => r.id);
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: ids });
  activeTabs.delete(tabId);
  slots.delete(tabId);
}

function hostOf(url) { try { return new URL(url).hostname; } catch (e) { return ''; } }

async function syncTab(tabId, url) {
  if (AD_SITES.test(hostOf(url)) && await isEnabled()) await enableForTab(tabId);
  else if (activeTabs.has(tabId)) await disableForTab(tabId);
}

// Au réveil du service worker : on repart propre puis on resynchronise les onglets ouverts.
(async () => {
  const old = await chrome.declarativeNetRequest.getSessionRules();
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: old.filter(r => r.id >= RULE_BASE).map(r => r.id) });
  for (const t of await chrome.tabs.query({})) await syncTab(t.id, t.url || '');
})();

// Les règles doivent être en place AVANT que la page charge : on réagit dès le début de la navigation.
chrome.webNavigation?.onBeforeNavigate.addListener(d => { if (d.frameId === 0) syncTab(d.tabId, d.url); });
chrome.tabs.onUpdated.addListener((tabId, info) => { if (info.url) syncTab(tabId, info.url); });
chrome.tabs.onRemoved.addListener(tabId => { if (activeTabs.has(tabId)) disableForTab(tabId); });

/* Anti pop-up dans la page et ses lecteurs (monde « MAIN »), enregistré seulement si le bloqueur est actif */
async function syncPopupGuard() {
  const on = await isEnabled();
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: ['tvbox-popup-guard'] }).catch(() => []);
  if (on && !existing.length) {
    await chrome.scripting.registerContentScripts([{
      id: 'tvbox-popup-guard', js: ['content/popup-guard.js'], matches: ['http://*/*', 'https://*/*'],
      allFrames: true, runAt: 'document_start', world: 'MAIN', persistAcrossSessions: true
    }]).catch(() => {});
  } else if (!on && existing.length) {
    await chrome.scripting.unregisterContentScripts({ ids: ['tvbox-popup-guard'] }).catch(() => {});
  }
}
chrome.runtime.onStartup.addListener(syncPopupGuard);
chrome.runtime.onInstalled.addListener(syncPopupGuard);
syncPopupGuard();

async function blockedCount(tabId) {
  if (!chrome.declarativeNetRequest.getMatchedRules) return null;
  try {
    const since = activeTabs.get(tabId) || 0;
    const r = await chrome.declarativeNetRequest.getMatchedRules({ tabId, minTimeStamp: since });
    return r.rulesMatchedInfo.length;
  } catch (e) { return null; }
}

/** Messages venant des pages : renvoie undefined si le message ne concerne pas le bloqueur. */
async function handleAdblockMessage(msg, tabId) {
  if (msg.cmd === 'adblock:state') {
    const site = AD_SITES.test(msg.host || '');
    return { site, enabled: await isEnabled(), blocked: site ? await blockedCount(tabId) : null };
  }
  if (msg.cmd === 'adblock:set') {
    await chrome.storage.local.set({ [enabledKey]: !!msg.enabled });
    await syncPopupGuard();
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) await syncTab(t.id, t.url || '');
    if (tabId != null) chrome.tabs.reload(tabId);
    return { enabled: !!msg.enabled };
  }
  return undefined;
}

/* =====================================================================
   Télécommande téléphone (via le petit serveur de TV Box.exe)
   ===================================================================== */
const REMOTE_PORTS = [8765, 8766, 8767, 8768, 8769];
let remoteWs = null, remotePortIdx = 0, remotePhones = 0, remoteConnecting = false, remoteQueue = Promise.resolve();

function remoteConnect() {
  if (remoteWs || remoteConnecting) return;
  remoteConnecting = true;
  const port = REMOTE_PORTS[remotePortIdx % REMOTE_PORTS.length];
  let ws;
  try { ws = new WebSocket(`ws://127.0.0.1:${port}/ext`); } catch (e) { remoteConnecting = false; return; }
  ws.onopen = () => { remoteConnecting = false; remoteWs = ws; };
  // Les messages sont traités un par un, dans l'ordre (important pour le texte tapé)
  ws.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch (err) { return; }
    remoteQueue = remoteQueue.then(() => handleRemote(m)).catch(() => {});
  };
  ws.onclose = () => {
    remoteConnecting = false;
    if (remoteWs === ws) { remoteWs = null; } else { remotePortIdx++; }
    setTimeout(remoteConnect, 2500);
  };
  ws.onerror = () => {};
}
chrome.alarms.create('tvbox-remote', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'tvbox-remote') remoteConnect(); });
remoteConnect();

function remoteReply(o) { if (remoteWs && remoteWs.readyState === 1) remoteWs.send(JSON.stringify(o)); }

async function activeTab() {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return t || (await chrome.tabs.query({ active: true }))[0];
}

async function handleRemote(m) {
  if (m.t === 'ping') return;
  if (m.t === 'phones') {
    const was = remotePhones; remotePhones = m.n;
    const msg = { tvRemote: { t: 'phones', n: m.n, joined: m.n > was } };
    chrome.runtime.sendMessage(msg).catch(() => {});
    const tab = await activeTab();
    if (tab && /^https?:/.test(tab.url || '')) chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
    return;
  }
  const tab = await activeTab();
  if (!tab) return;
  const url = tab.url || tab.pendingUrl || '';
  if (url.startsWith(HOME)) {
    chrome.runtime.sendMessage({ tvRemote: m }).catch(() => {});
    return;
  }
  if (!/^https?:/.test(url)) {
    if (m.t === 'btn' && (m.b === 'HOME' || m.b === 'B')) chrome.tabs.update(tab.id, { url: HOME });
    return;
  }
  // Texte tapé sur le téléphone : directement dans le champ actif du site
  try {
    if (m.t === 'text' && typeof m.s === 'string') return await cdp(tab.id, 'Input.insertText', { text: m.s.slice(0, 500) });
    if (m.t === 'key' && (m.k === 'Backspace' || m.k === 'Enter')) return await key(tab.id, m.k);
  } catch (e) { return; }
  chrome.tabs.sendMessage(tab.id, { tvRemote: m }).catch(() => {});
}
