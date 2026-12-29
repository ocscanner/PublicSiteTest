import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const read = name => readFileSync(new URL('../'+name, import.meta.url),'utf8');
test('bio link order uses the existing short redirects and Facebook footer URL',()=>{
 const html=read('links.html');
 const list=html.match(/<nav class="hub-list"[\s\S]*?<\/nav>/)[0];
 assert.deepEqual([...list.matchAll(/href="([^"]+)"/g)].map(m=>m[1]),['/news','/tip','/live','/x','/instagram','https://www.facebook.com/ocscanner','/shop','/donate']);
});
test('media kit matches published policy and does not expose unsupported metrics',()=>{
 const kit=read('media-kit.html'),about=read('about.html');
 assert.ok(kit.includes('<b>Sponsored</b> — paid content. It is always labeled and never written to look like news.'));
 assert.ok(about.includes('<b>Sponsored</b> — paid content. It is always labeled and never written to look like news.'));
 assert.ok(kit.includes('105K+')); assert.ok(!about.includes('95K'));
 assert.ok(kit.includes('mailto:news@ocscanner.media')); assert.ok(kit.includes('href="/icon-512.png" download='));
});
test('the standard site footer links the media kit on every page with a footer',()=>{
 for(const f of readdirSync(new URL('../',import.meta.url)).filter(f=>f.endsWith('.html'))){
  const html=read(f);if(!html.includes('<footer>'))continue;
  assert.ok(html.split('<footer>')[1].includes('href="media-kit.html"'),f);
 }
});

test('no OC Scanner video channel is advertised or embedded',()=>{
 for(const file of ['links.html','media-kit.html','live.html','privacy.html','_redirects']){
  assert.doesNotMatch(read(file),/youtube|YT_CHANNEL|YT_VIDEO/i,file);
 }
});
