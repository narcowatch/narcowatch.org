// NarcoWatch: elige el idioma inicial de la página raíz según el país de la conexión.
// Solo se ejecuta en "/" (ver run_worker_first en wrangler.jsonc); el resto del sitio son archivos estáticos.
// El país lo da Cloudflare (request.cf.country). No se guarda ni se registra.
const BY_COUNTRY = {
  // neerlandés: Surinam, Países Bajos y el Caribe neerlandés
  SR: 'nl', NL: 'nl', AW: 'nl', CW: 'nl', SX: 'nl', BQ: 'nl',
  // portugués
  BR: 'pt', PT: 'pt',
  // francés: Guayana Francesa, Antillas francesas, Haití, Francia
  GF: 'fr', GP: 'fr', MQ: 'fr', BL: 'fr', MF: 'fr', HT: 'fr', FR: 'fr',
  // inglés: Guyana y el Caribe anglófono
  GY: 'en', TT: 'en', JM: 'en', BB: 'en', BS: 'en', BZ: 'en', AG: 'en', DM: 'en', GD: 'en', KN: 'en', LC: 'en', VC: 'en',
  AI: 'en', MS: 'en', VG: 'en', VI: 'en', KY: 'en', TC: 'en', GB: 'en',
  // español
  VE: 'es', CO: 'es', MX: 'es', GT: 'es', HN: 'es', SV: 'es', NI: 'es', CR: 'es', PA: 'es', CU: 'es', DO: 'es', PR: 'es',
  EC: 'es', PE: 'es', BO: 'es', CL: 'es', AR: 'es', UY: 'es', PY: 'es', ES: 'es', GQ: 'es',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'GET' || (url.pathname !== '/' && url.pathname !== '/index.html')) return env.ASSETS.fetch(request);
    // sin cabeceras condicionales: la respuesta depende del país y no debe salir de una copia guardada
    const res = await env.ASSETS.fetch(new Request(url.toString(), { method: 'GET' }));
    if (res.status !== 200 || !(res.headers.get('content-type') || '').includes('text/html')) return res;
    const country = String((request.cf && request.cf.country) || '').toUpperCase();
    const lang = BY_COUNTRY[country] || null;
    const html = (await res.text()).replace('var C=null;', `var C=${JSON.stringify(lang)};`);
    const headers = new Headers(res.headers);
    headers.set('Cache-Control', 'private, no-store');
    headers.delete('ETag');
    headers.delete('Content-Length');
    return new Response(html, { status: 200, headers });
  },
};
