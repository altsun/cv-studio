import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'https://cv-studio-phi.vercel.app';

// Known-answer inventory derived from the public example navigation and slugs,
// not from build.js, its page objects, or the generated head tags.
const pairs = [
  ['/mau-cv/', '/en/mau-cv/'],
  ['/mau-cv/cong-nghe/', '/en/mau-cv/cong-nghe/'],
  ['/mau-cv/marketing/', '/en/mau-cv/marketing/'],
  ['/mau-cv/ke-toan/', '/en/mau-cv/ke-toan/'],
];

const routes = pairs.flatMap(([vi, en]) => [
  { path: vi, lang: 'vi', otherPath: en, otherLang: 'en' },
  { path: en, lang: 'en', otherPath: vi, otherLang: 'vi' },
]);

// The generated static head uses literal tag attributes and URLs. This small
// extractor permits attribute reordering, quote styles, spacing and case; it
// is deliberately not an HTML/browser parser or a search-engine simulation.
function attributes(tag) {
  const result = new Map();
  const raw = tag.replace(/^<[^\s>]+/u, '').replace(/>$/u, '');
  const pattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/gu;
  for (const match of raw.matchAll(pattern)) {
    const name = match[1].toLowerCase();
    assert(!result.has(name), 'duplicate attribute: ' + name);
    result.set(name, match[2] ?? match[3] ?? match[4] ?? '');
  }
  return result;
}

function withoutComments(html) {
  let source = '';
  let cursor = 0;
  while (cursor < html.length) {
    const start = html.indexOf('<!--', cursor);
    if (start === -1) {
      source += html.slice(cursor);
      break;
    }
    const end = html.indexOf('-->', start + 4);
    if (end === -1) {
      // An unterminated comment consumes the rest of the document.
      source += html.slice(cursor, start);
      break;
    }
    // Keep a separator instead of deleting the comment so adjacent text cannot
    // merge into a new tag or comment start.
    source += html.slice(cursor, start) + ' ';
    cursor = end + 3;
  }
  return source;
}

function metadata(html, route) {
  // Ignore literal HTML comments: commented-out tags do not count.
  const source = withoutComments(html);
  const htmlTags = [...source.matchAll(/<html\b(?:[^>"']|"[^"]*"|'[^']*')*>/giu)];
  assert.equal(htmlTags.length, 1, route.path + ' one html tag');
  assert.equal(attributes(htmlTags[0][0]).get('lang'), route.lang, route.path + ' HTML lang');

  const heads = [...source.matchAll(/<head\b[^>]*>([\s\S]*?)<\/head\s*>/giu)];
  assert.equal(heads.length, 1, route.path + ' one head');
  const links = [...heads[0][1].matchAll(/<link\b(?:[^>"']|"[^"]*"|'[^']*')*>/giu)]
    .map(([tag]) => attributes(tag));
  const hasRel = (link, rel) => (link.get('rel') ?? '').toLowerCase().split(/\s+/u).includes(rel);
  const canonicals = links.filter(link => hasRel(link, 'canonical'));
  assert.equal(canonicals.length, 1, route.path + ' canonical count');
  const canonical = canonicals[0].get('href');
  assert.equal(canonical, origin + route.path, route.path + ' own canonical');

  const alternates = links.filter(link => hasRel(link, 'alternate') && link.has('hreflang'));
  assert.equal(alternates.length, 2, route.path + ' language alternate count');
  const alternate = new Map();
  for (const link of alternates) {
    const lang = link.get('hreflang');
    assert(!alternate.has(lang), route.path + ' duplicate alternate ' + lang);
    alternate.set(lang, link.get('href'));
  }
  assert.equal(alternate.get(route.lang), canonical, route.path + ' self alternate');
  assert.equal(alternate.get(route.otherLang), origin + route.otherPath,
    route.path + ' other-language alternate');
  return { canonical, alternate };
}

function verifyPages(pages) {
  assert.deepEqual([...pages.keys()].sort(), routes.map(route => route.path).sort(),
    'complete generated example route inventory');
  const observed = new Map(routes.map(route => [route.path, metadata(pages.get(route.path), route)]));
  for (const [vi, en] of pairs) {
    assert.equal(observed.get(vi).alternate.get('en'), observed.get(en).canonical, vi + ' link to EN');
    assert.equal(observed.get(en).alternate.get('vi'), observed.get(vi).canonical, en + ' reciprocal link to VI');
  }
}

async function generatedPages(directory, prefix) {
  const result = new Map();
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      for (const [path, html] of await generatedPages(join(directory, entry.name), prefix + entry.name + '/')) {
        result.set(path, html);
      }
    } else if (entry.name === 'index.html') {
      result.set(prefix, await readFile(join(directory, entry.name), 'utf8'));
    }
  }
  return result;
}

test('comment removal cannot create new markup', () => {
  assert.equal(withoutComments('<!<!-- hidden -->-->'), '<! -->');
  assert(!withoutComments('<!<!-- hidden -->-->').includes('<!--'));
  assert.equal(withoutComments('<ht<!-- hidden -->ml lang="vi">'), '<ht ml lang="vi">');
  assert.equal(withoutComments('<!-- unterminated <html lang="vi">'), '');
});

test('offline example build has correct and reciprocal VI/EN metadata', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'cv-examples-metadata-'));
  t.after(() => rm(directory, { recursive: true, force: true }));

  // Copy only the known public build inputs and installed vendor artifacts.
  // Never copy local drafts/backups, browser state, .env, .git or existing dist.
  const inputs = [
    'build.js', 'examples.js', 'package.json', 'index.html', 'style.css',
    'app.js', 'model.js', 'bullets.js', 'workspace-storage.js', 'pdf-import.js',
    'studio.js', 'translations.js', 'og.png', 'ai-icons/gemini.png',
    'ai-icons/codex.webp', 'ai-icons/claude.png', 'ai-icons/chatgpt.png',
    'node_modules/pdfjs-dist/build/pdf.min.mjs',
    'node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
    'node_modules/pdfjs-dist/LICENSE',
  ];
  for (const file of inputs) {
    const target = join(directory, file);
    await mkdir(dirname(target), { recursive: true });
    await cp(join(root, file), target);
  }
  const env = {};
  // Preserve the Windows system variables if available; omit Vercel analytics
  // settings, credentials and the rest of the parent's environment.
  for (const key of ['SYSTEMROOT', 'WINDIR']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  execFileSync(process.execPath, ['build.js'], {
    cwd: directory,
    env: { ...env, HOME: directory, TEMP: directory, TMP: directory, TMPDIR: directory },
    timeout: 30_000,
  });

  const pages = new Map([
    ...await generatedPages(join(directory, 'dist', 'mau-cv'), '/mau-cv/'),
    ...await generatedPages(join(directory, 'dist', 'en', 'mau-cv'), '/en/mau-cv/'),
  ]);
  verifyPages(pages); // positive control: every real generated page

  const vi = '/mau-cv/cong-nghe/';
  const en = '/en/mau-cv/cong-nghe/';
  const original = pages.get(vi);
  const alternate = '<link rel="alternate" hreflang="en" href="' + origin + en + '">';
  const canonical = '<link rel="canonical" href="' + origin + vi + '">';
  assert(original.includes(alternate), 'mutate an actual other-language head tag');
  assert(original.includes(canonical), 'mutate an actual canonical head tag');
  const self = '<link rel="alternate" hreflang="vi" href="' + origin + vi + '">';
  assert(original.includes(self), 'mutate an actual self-language head tag');
  const reordered = new Map(pages);
  reordered.set(vi, original.replace(alternate,
    "<LINK href='" + origin + en + "' HREFLANG=en REL=Alternate>"));
  verifyPages(reordered); // equivalent metadata, order/quote style/case changed
  function rejects(label, changed, reason) {
    assert.notEqual(changed, original, label + ' changed the observed page');
    const corrupted = new Map(pages);
    corrupted.set(vi, changed);
    assert.throws(() => verifyPages(corrupted), reason, label);
  }
  rejects('crossed alternate', original.replace(alternate,
    alternate.replace(en, '/en/mau-cv/marketing/')), /other-language alternate/u);
  rejects('missing alternate', original.replace(alternate, ''), /language alternate count/u);
  rejects('wrong self alternate', original.replace(self, self.replace(vi, '/mau-cv/marketing/')), /self alternate/u);
  rejects('duplicate alternate language', original.replace(alternate, self), /duplicate alternate/u);
  rejects('duplicate canonical', original.replace(canonical, canonical + canonical), /canonical count/u);
  rejects('wrong canonical', original.replace(canonical, canonical.replace(vi, '/mau-cv/marketing/')), /own canonical/u);
  rejects('wrong page language', original.replace('<html lang="vi">', '<html lang="en">'), /HTML lang/u);
  rejects('commented alternate', original.replace(alternate, '<!--' + alternate + '-->'), /language alternate count/u);
  rejects('comment splitting an html tag', original.replace(
    '<html lang="vi">', '<ht<!-- comment -->ml lang="vi">'), /one html tag/u);
  const missing = new Map(pages);
  missing.delete(en);
  assert.throws(() => verifyPages(missing), /complete generated example route inventory/u);
});
