// Locale boot for games/ventnet. Loads RU and EN tables up front so live switching preserves the shift.
(() => {
  const params = new URLSearchParams(location.search);
  const requested = params.get('lang');
  const load = (lang) => fetch(`i18n/${lang}.json`).then((res) => {
    if (!res.ok) throw new Error(`Cannot load locale ${lang}: HTTP ${res.status}`);
    return res.json();
  });

  window.GAI18n = Promise.all([load('ru'), load('en')]).then(([ru, en]) => {
    const tables = { ru, en };
    const I = { lang: requested === 'en' ? 'en' : 'ru' };

    I.t = (key, vars = {}) => {
      const table = tables[I.lang];
      const value = key.split('.').reduce(
        (node, part) => (node && Object.hasOwn(node, part) ? node[part] : undefined),
        table
      );
      if (value === undefined) throw new Error(`Missing ${I.lang} translation: ${key}`);
      if (typeof value !== 'string') return value;
      return value.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`));
    };

    I.other = () => (I.lang === 'ru' ? 'en' : 'ru');
    I.otherName = () => tables[I.other()].lang;

    I.apply = () => {
      document.documentElement.lang = I.lang;
      for (const el of document.querySelectorAll('[data-i18n]')) {
        el.textContent = I.t(el.dataset.i18n);
      }
      for (const el of document.querySelectorAll('[data-i18n-label]')) {
        el.setAttribute('aria-label', I.t(el.dataset.i18nLabel));
      }
    };

    I.set = (lang) => {
      if (!tables[lang]) return;
      I.lang = lang;
      try {
        const url = new URL(location.href);
        url.searchParams.set('lang', lang);
        history.replaceState(null, '', url);
      } catch {
        // Ignore history errors on file:// or sandboxed origins.
      }
      I.apply();
    };

    I.apply();
    return I;
  });
})();
