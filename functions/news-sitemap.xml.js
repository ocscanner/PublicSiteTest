// Cloudflare Pages Function for /news-sitemap.xml (Google News)
// Stories first published in the last two days, which is all Google accepts here.
// It is empty when nothing is that new; Google says that is fine.
import { loadNews } from '../lib/news.js';
import { esc, isoDate, storyUrl, PUBLICATION } from '../lib/seo.js';

const TWO_DAYS = 2 * 24 * 60 * 60 * 1000;

export async function onRequestGet({ request, env }) {
  const { list } = await loadNews(request, env);
  const now = Date.now();
  const urls = list
    .map((p) => ({ p, published: isoDate(p.publishedAt || p.date) }))
    .filter(({ published }) => published && now - Date.parse(published) <= TWO_DAYS)
    .slice(0, 1000)
    .map(({ p, published }) => `  <url>
    <loc>${esc(storyUrl(p.slug))}</loc>
    <news:news>
      <news:publication><news:name>${PUBLICATION}</news:name><news:language>en</news:language></news:publication>
      <news:publication_date>${published}</news:publication_date>
      <news:title>${esc(p.title)}</news:title>
    </news:news>
  </url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${urls.join('\n')}
</urlset>
`, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
