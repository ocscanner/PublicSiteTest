// OC Scanner — search and discovery helpers (P11)
// Shared by the story page, the Google News sitemap and the RSS feed.
import { SITE } from './cms.js';

export const PUBLICATION = 'OC Scanner';

const PUBLISHER = {
  '@type': 'NewsMediaOrganization',
  '@id': `${SITE}/#organization`,
  name: PUBLICATION,
  url: `${SITE}/`,
  logo: { '@type': 'ImageObject', url: `${SITE}/icon-512.png`, width: 512, height: 512 },
};

export const storyUrl = (slug) => `${SITE}/post?p=${encodeURIComponent(slug)}`;

export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Full address of a story photo; story files use paths on this site.
export function imageUrl(image) {
  if (!image) return '';
  return /^https?:/i.test(image) ? image : `${SITE}/${image.replace(/^\//, '')}`;
}

// A date with its time zone, as Google asks. A story file only has a day
// (YYYY-MM-DD), so it is read as noon Pacific, which keeps the right day.
export function isoDate(value) {
  if (!value) return '';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = new Date(day ? `${value}T20:00:00Z` : value);
  return isNaN(d) ? '' : d.toISOString();
}

// The byline as schema.org authors. OC Scanner's own bylines are the
// organization; anyone else credited on the story is a person.
//   "OC Scanner and J. Mesh, AMS (@handle)" → OC Scanner, J. Mesh
export function authorsOf(byline) {
  const names = String(byline || '')
    .replace(/^\s*by\s+/i, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/,\s*[A-Z][A-Z.]{1,5}(?=\s|,|$)/g, '')             // letters after a name: AMS, CBM
    .split(/\s+and\s+|\s*[,&]\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
  const authors = names.map((name) => (/^oc\s*scanner\b/i.test(name)
    ? { '@type': 'Organization', name, url: `${SITE}/about` }
    : { '@type': 'Person', name }));
  return authors.length ? authors : [{ '@type': 'Organization', name: PUBLICATION, url: `${SITE}/about` }];
}

// story: { slug, title, description, image, imageWidth, imageHeight, published, modified, section, author }
export function newsArticle(story) {
  const url = storyUrl(story.slug);
  const published = isoDate(story.published);
  const modified = isoDate(story.modified) || published;
  const image = { '@type': 'ImageObject', url: story.image || `${SITE}/og-image.png` };
  if (story.imageWidth && story.imageHeight) { image.width = story.imageWidth; image.height = story.imageHeight; }
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    url,
    headline: story.title,
    description: story.description || undefined,
    image: [image],
    datePublished: published || undefined,
    dateModified: modified || undefined,
    articleSection: story.section || undefined,
    inLanguage: 'en-US',
    isAccessibleForFree: true,
    author: authorsOf(story.author),
    publisher: PUBLISHER,
  };
}

// JSON that is safe inside a <script> tag.
export const jsonLd = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

// Story text from the Command Center for the page itself. It is already cleaned
// there; this keeps the same plain markup as storyFragment() in blog.js, and
// photos only from the Command Center. Keep the two lists the same.
const TAGS = new Set(['p', 'h2', 'h3', 'h4', 'strong', 'em', 's', 'u', 'blockquote', 'ul', 'ol', 'li', 'pre', 'code',
  'a', 'br', 'hr', 'figure', 'figcaption', 'img']);
// Removed with everything inside. Includes the tags whose contents the parser
// doesn't look into, so nothing in them can slip through unchecked.
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'form', 'input',
  'textarea', 'title', 'xmp', 'noscript', 'noembed', 'noframes', 'plaintext', 'select', 'button']);
const STORY_IMG = /^https:\/\/(staging-)?admin\.ocscanner\.media\/api\/v1\/media\/[0-9a-f-]{36}$/i;
const LINK = /^(https?:\/\/|mailto:|\/|#)/i;

export async function cleanStoryHtml(html) {
  const cleaned = new HTMLRewriter()
    .on('*', {
      element(el) {
        const tag = el.tagName.toLowerCase();
        if (DROP.has(tag)) { el.remove(); return; }
        if (!TAGS.has(tag)) { el.removeAndKeepContent(); return; }
        const src = el.getAttribute('src') || '', alt = el.getAttribute('alt') || '', href = el.getAttribute('href') || '';
        for (const [name] of [...el.attributes]) el.removeAttribute(name);
        if (tag === 'img') {
          if (!STORY_IMG.test(src)) { el.remove(); return; }
          el.setAttribute('src', src);
          el.setAttribute('alt', alt);
          el.setAttribute('loading', 'lazy');
        }
        if (tag === 'a' && LINK.test(href)) el.setAttribute('href', href);
      },
    })
    .onDocument({ comments(c) { c.remove(); } })
    .transform(new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  return cleaned.text();
}
