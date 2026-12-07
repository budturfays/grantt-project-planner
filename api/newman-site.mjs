import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const domain = 'plan.newman.co.th';
const home = 'https://' + domain + '/';
const title = 'Project Schedule | Newman Engineering Service';
const description = 'วางแผนและติดตามโครงการด้วย Gantt Chart, WBS, Critical Path และ S-Curve พร้อมนำเข้าและส่งออกแผนงาน Excel';
const assets = new Map([
  ['/', 'home'],
  ['/index.html', 'home'],
  ['/favicon.ico', 'icon'],
  ['/robots.txt', 'robots'],
  ['/sitemap.xml', 'sitemap'],
]);
const seo = [
  '<title>' + title + '</title>',
  '<meta name="description" content="' + description + '">',
  '<link rel="canonical" href="' + home + '">',
  '<link rel="icon" href="/favicon.ico" type="image/x-icon">',
  '<meta property="og:type" content="website">',
  '<meta property="og:title" content="' + title + '">',
  '<meta property="og:description" content="' + description + '">',
  '<meta property="og:url" content="' + home + '">',
].join('\n');

function reply(request, body, type, headers = {}) {
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=3600', ...headers },
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.hostname !== domain) return new Response(null, { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });

    switch (assets.get(url.pathname) ?? url.searchParams.get('resource')) {
      case 'home': {
        const template = await readFile(join(process.cwd(), 'dist/index.html'), 'utf8');
        const html = template.replace(/^[ \t]*<meta name="description"[^>]*>\r?\n/m, '')
          .replace(/<title>[^<]*<\/title>/, seo);
        const headers = { 'Cache-Control': 'no-cache' };
        if (url.searchParams.has('aiDraft')) headers['X-Robots-Tag'] = 'noindex';
        return reply(request, html, 'text/html; charset=utf-8', headers);
      }
      case 'icon': {
        const icon = Buffer.from(process.env.NEWMAN_FAVICON_BASE64 ?? '', 'base64');
        if (icon.length < 6 || icon.readUInt32LE(0) !== 0x00010000)
          return new Response(null, { status: 404 });
        return reply(request, icon, 'image/x-icon');
      }
      case 'robots':
        return reply(request, 'User-agent: *\nAllow: /\nSitemap: ' + home + 'sitemap.xml\n', 'text/plain; charset=utf-8');
      case 'sitemap':
        return reply(request, '<?xml version="1.0" encoding="UTF-8"?>\n' +
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' +
          home + '</loc></url></urlset>\n', 'application/xml; charset=utf-8');
      default:
        return new Response(null, { status: 404 });
    }
  },
};
