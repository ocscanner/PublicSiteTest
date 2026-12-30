// Cloudflare Pages Function for /breaking.json
// The banner and ticker lines staff put up in the Command Center (Breaking news).
// The ticker entries include optional correctionNote / correctedAt alongside the line.
// Answers 503 if the Command Center can't be reached: open pages then keep what
// they already show, and the rest of the site carries on as normal.
import { apiOriginFor, cmsBreaking, toBreaking } from '../lib/cms.js';

const reply = (body, status, cache) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache },
});

export async function onRequestGet({ request, env }) {
  const api = apiOriginFor(request.url, env);
  if (!api) return reply(toBreaking(null, null), 200, 'no-store');     // switched off in lib/cms.js
  try {
    return reply(await cmsBreaking(api), 200, 'public, max-age=15, must-revalidate');
  } catch (e) {
    console.warn('breaking.json: ' + e.message);
    return reply({ error: 'unavailable' }, 503, 'no-store');
  }
}
