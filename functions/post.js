// Cloudflare Pages Function for /post?p=<slug>
// Puts the story's own headline, excerpt and image into the page before it's sent,
// so links shared on X, iMessage or Discord show that story instead of the generic card.
// Command Center stories are checked first, then the Markdown files in /posts.
// For search engines it also adds the article schema, and writes the headline, byline
// and (Command Center stories) the full text into the page. blog.js then draws the
// story as before. An address with no story answers 404, so it isn't indexed.
import { apiOriginFor, cmsStory, CMS, SITE } from '../lib/cms.js';
import { cleanStoryHtml, esc, imageUrl, isoDate, jsonLd, newsArticle } from '../lib/seo.js';

function parseFM(text) {
  const m = String(text).match(/^﻿?---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: String(text) };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':'); if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    if (k) meta[k] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return { meta, body: m[2] };
}
function firstPara(body) {
  const t = (body || '').replace(/<!--[\s\S]*?-->/g, '').replace(/^#{1,6}\s.*$/gm, '').replace(/[#*_>`]/g, '').trim();
  const p = t.split(/\n\s*\n/)[0] || '';
  return p.length > 200 ? p.slice(0, 200) + '…' : p;
}

class SetAttr {
  constructor(attr, value) { this.attr = attr; this.value = value; }
  element(el) { el.setAttribute(this.attr, this.value); }
}
class SetText {
  constructor(value) { this.value = value; }
  element(el) { el.setInnerContent(this.value); }
}

class SetHtml {
  constructor(html) { this.html = html; }
  element(el) { el.setInnerContent(this.html, { html: true }); }
}
class AppendHtml {
  constructor(html) { this.html = html; }
  element(el) { el.append(this.html, { html: true }); }
}
class Remove {
  element(el) { el.remove(); }
}

const longDate = (day) => new Date(`${day}T20:00:00Z`).toLocaleDateString('en-US',
  { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'long', day: 'numeric' });
const time = (day) => (isoDate(day) ? `<time datetime="${esc(day)}">${esc(longDate(day))}</time>` : esc(day));

// The same byline blog.js draws: section · By author · Published · Updated
const byline = (s) => [
  s.tag ? `<span class="blog-tag">${esc(s.tag)}</span>` : '',
  s.author ? `<span class="post-by">By ${esc(s.author)}</span>` : '',
  s.date ? `Published ${time(s.date)}` : '',
  s.updated && s.updated !== s.date ? `Updated ${time(s.updated)}` : '',
].filter(Boolean).join(' <span class="post-dot">·</span> ');

// No story to show: the same page (blog.js says "Report not found"), but with a real
// 404, or a 503 ("try again later") when the Command Center couldn't be asked.
function noStory(page, status) {
  const rewriter = new HTMLRewriter().on('link[rel="canonical"]', new Remove());
  if (status === 404) rewriter.on('head', new AppendHtml('<meta name="robots" content="noindex" />'));
  return rewriter.transform(new Response(page.body, { status, headers: page.headers }));
}

// Only the explicitly selected Pages preview may emit its own canonical.
function canonicalOrigin(requestUrl, env, api) {
  const request = new URL(requestUrl);
  if (api === CMS.staging && request.protocol === 'https:' && !request.port &&
      /^[a-z0-9-]+\.ocscanner-media\.pages\.dev$/.test(request.hostname) &&
      env.CMS_STAGING_CANONICAL_ORIGIN === request.origin) return request.origin;
  return SITE;
}

export async function onRequestGet(context) {
  const { request, env, next } = context;
  const page = await next();                                   // the normal post.html
  const slug = new URL(request.url).searchParams.get('p') || '';

  let title, desc, image, story;
  const api = apiOriginFor(request.url, env);
  let cc = null;
  let ccDown = false;
  if (api) { try { cc = await cmsStory(api, slug); } catch (e) { cc = null; ccDown = true; } }
  if (cc) {
    title = cc.seoTitle || cc.title;
    desc = cc.seoDescription || cc.excerpt || 'OC Scanner news report.';
    image = cc.image || `${SITE}/og-image.png`;
    story = cc;
  } else {
    if (!/^[A-Za-z0-9._-]{1,120}$/.test(slug) || slug.startsWith('_')) return page;
    let file;
    try {
      const res = await env.ASSETS.fetch(new Request(`${new URL(request.url).origin}/posts/${slug}.md`));
      if (!res.ok) return noStory(page, res.status === 404 && !ccDown ? 404 : 503);
      file = parseFM(await res.text());
    } catch (e) { return page; }
    const m = file.meta;
    if (/^(true|yes|1)$/i.test(m.draft || '')) return noStory(page, 404);
    title = m.title || slug;
    desc = m.excerpt || firstPara(file.body) || 'OC Scanner news report.';
    image = imageUrl(m.image) || `${SITE}/og-image.png`;
    story = { title: m.title || slug, date: m.date, updated: m.updated, tag: m.tag, author: m.author };
  }
  const origin = cc ? canonicalOrigin(request.url, env, api) : SITE;
  const url = `${origin}/post?p=${encodeURIComponent(slug)}`;
  // Optional update tag (?v=…): kept in og:url so X treats an updated story's link as new and re-reads the card.
  const v = (new URL(request.url).searchParams.get('v') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24);
  const shareUrl = v ? `${url}&v=${v}` : url;

  const published = isoDate(story.publishedAt || story.date);
  const modified = isoDate(story.updatedAt || story.updated) || published;
  const article = newsArticle({
    slug, title: story.title, description: desc, image, imageWidth: story.imageWidth, imageHeight: story.imageHeight,
    published, modified, section: story.tag, author: story.author,
  });
  const head = [
    published && `<meta property="article:published_time" content="${published}" />`,
    modified && `<meta property="article:modified_time" content="${modified}" />`,
    story.tag && `<meta property="article:section" content="${esc(story.tag)}" />`,
    '<meta name="robots" content="max-image-preview:large" />',
    `<script type="application/ld+json" id="story-schema">${jsonLd(article)}</script>`,
  ].filter(Boolean).join('\n');
  let body = '';
  if (cc) { try { body = await cleanStoryHtml(cc.bodyHtml); } catch (e) { console.warn('post: ' + e.message); } }

  const rewriter = new HTMLRewriter()
    .on('head', new AppendHtml(head + '\n'))
    .on('#post-title', new SetText(story.title))
    .on('#post-meta', new SetHtml(byline(story)));
  if (body) rewriter.on('#post-body', new SetHtml(body)).on('#post-body', new SetAttr('data-ready', ''));
  // The page's 1200x630 only fits the default card, so use the photo's own size or none.
  if (image !== `${SITE}/og-image.png`) {
    const size = story.imageWidth && story.imageHeight;
    rewriter
      .on('meta[property="og:image:width"]', size ? new SetAttr('content', String(story.imageWidth)) : new Remove())
      .on('meta[property="og:image:height"]', size ? new SetAttr('content', String(story.imageHeight)) : new Remove());
  }

  if (cc?.publicationProof) {
    rewriter.on('head', new AppendHtml(`<meta name="ocs-publication-proof" content="${cc.publicationProof}">`));
  }

  return rewriter
    .on('title', new SetText(`${title} — OC Scanner`))
    .on('meta[name="description"]', new SetAttr('content', desc))
    .on('link[rel="canonical"]', new SetAttr('href', url))
    .on('meta[property="og:title"]', new SetAttr('content', title))
    .on('meta[property="og:description"]', new SetAttr('content', desc))
    .on('meta[property="og:type"]', new SetAttr('content', 'article'))
    .on('meta[property="og:url"]', new SetAttr('content', shareUrl))
    .on('meta[property="og:image"]', new SetAttr('content', image))
    .on('meta[name="twitter:title"]', new SetAttr('content', title))
    .on('meta[name="twitter:description"]', new SetAttr('content', desc))
    .on('meta[name="twitter:image"]', new SetAttr('content', image))
    .transform(page);
}
