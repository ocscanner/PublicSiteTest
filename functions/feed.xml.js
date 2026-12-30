// Cloudflare Pages Function for /feed.xml
// RSS feed of the 30 newest stories, for news readers and apps that follow sites.
import { loadNews } from '../lib/news.js';
import { esc, isoDate, storyUrl } from '../lib/seo.js';
import { SITE } from '../lib/cms.js';

const rfc822 = (iso) => new Date(iso).toUTCString();

export async function onRequestGet({ request, env }) {
  const { list } = await loadNews(request, env);
  const items = list.slice(0, 30).map((p) => {
    const url = esc(storyUrl(p.slug));
    const published = isoDate(p.publishedAt || p.date);
    return `    <item>
      <title>${esc(p.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>${published ? `
      <pubDate>${rfc822(published)}</pubDate>` : ''}${p.tag ? `
      <category>${esc(p.tag)}</category>` : ''}
      <description>${esc(p.excerpt)}</description>
    </item>`;
  });
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>OC Scanner</title>
    <link>${SITE}/news</link>
    <description>Public safety and breaking news from Orange County, Southern California and beyond.</description>
    <language>en-us</language>
    <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml" />
${items.join('\n')}
  </channel>
</rss>
`, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
