/* TV Box — anti pop-up pour Anime-Sama et ses lecteurs vidéo (monde MAIN, toutes les frames).
 * Actif seulement si la page OU une page parente est Anime-Sama. */
(function () {
  const SITE = /(^|\.)(anime-sama\.|popflix\.fr)/i;
  let inSite = SITE.test(location.hostname);
  try {
    if (!inSite && location.ancestorOrigins) {
      for (const o of location.ancestorOrigins) { try { if (SITE.test(new URL(o).hostname)) inSite = true; } catch (e) {} }
    }
  } catch (e) {}
  if (!inSite) return;

  // window.open renvoie une fausse fenêtre : les scripts de pub croient avoir réussi, rien ne s'ouvre.
  const fakeWindow = () => ({
    closed: false, opener: null, close() { this.closed = true; }, focus() {}, blur() {}, postMessage() {},
    document: { write() {}, writeln() {}, open() {}, close() {}, body: null },
    location: { href: 'about:blank', replace() {}, assign() {} }
  });
  const guardedOpen = function () { return fakeWindow(); };
  try { Object.defineProperty(window, 'open', { value: guardedOpen, writable: false, configurable: false }); }
  catch (e) { try { window.open = guardedOpen; } catch (err) {} }

  // Liens « nouvel onglet » vers un autre site (pubs déguisées en boutons) : ignorés.
  document.addEventListener('click', e => {
    const a = e.target && e.target.closest ? e.target.closest('a[target="_blank"], a[target="_new"]') : null;
    if (!a || !a.href) return;
    try {
      const h = new URL(a.href, location.href).hostname;
      if (h !== location.hostname && !SITE.test(h)) { e.preventDefault(); e.stopImmediatePropagation(); }
    } catch (err) {}
  }, true);
})();
