import { cp, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { examples } from './examples.js';

const domain = 'https://cv-studio-phi.vercel.app';
const assets = ['style.css', 'app.js', 'model.js', 'bullets.js', 'workspace-storage.js', 'pdf-import.js', 'studio.js', 'translations.js', 'examples.js', 'og.png'];
const accents = ['#214c92', '#a44d32', '#39705b'];
const resumeName = 'Nguyễn Minh Anh';

function examplePreview(content, template, accent, large = false) {
  const experience = `<h3>${content.role}</h3><p>${content.organization} · 2022 – 2025</p><ul>${
    content.body.split('\n').map(line => '<li>' + line.replace(/^-\s*/u, '') + '</li>').join('')
  }</ul>`;
  return `<div class="example-preview${large ? ' large' : ''}" data-template="${template}" style="--example-accent:${accent}">
    <strong>${resumeName}</strong><span>${content.role}</span><small>Hà Nội · minh.anh@example.com</small>
    <p>${content.summary}</p><section>${experience}</section>
  </div>`;
}

function pageHeader({ lang, editor, library, alternate }) {
  const english = lang === 'en';
  return `<header class="bar">
    <a class="brand" href="${editor}"><span aria-hidden="true">CV</span> CV Studio</a>
    <nav class="site-nav" aria-label="${english ? 'Main navigation' : 'Điều hướng chính'}">
      <a href="${editor}">Studio</a><a class="active" href="${library}" aria-current="page">${english ? 'Resume examples' : 'Mẫu theo ngành'}</a>
    </nav>
    <div class="bar-actions"><a class="language-switch" href="${alternate}" hreflang="${english ? 'vi' : 'en'}" lang="${english ? 'vi' : 'en'}">${english ? 'Tiếng Việt' : 'English'}</a></div>
    <details class="static-mobile-menu">
      <summary aria-label="${english ? 'Open menu' : 'Mở menu'}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg></summary>
      <div class="static-menu-panel"><a href="${editor}">Studio</a><a href="${library}">${english ? 'Resume examples' : 'Mẫu theo ngành'}</a><a href="${alternate}" hreflang="${english ? 'vi' : 'en'}">${english ? 'Tiếng Việt' : 'English'}</a></div>
    </details>
  </header>`;
}

function pageFooter(lang) {
  const english = lang === 'en';
  return `<footer class="site-footer"><p>${english ? 'Resume data stays in your browser. Back up important work before switching devices.' : 'Dữ liệu CV được lưu trong trình duyệt của bạn. Hãy sao lưu trước khi đổi thiết bị.'}</p><span>CV Studio</span></footer>`;
}

const pages = ['vi', 'en'].flatMap(lang => {
  const english = lang === 'en';
  const library = english ? '/en/mau-cv/' : '/mau-cv/';
  const alternateLibrary = english ? '/mau-cv/' : '/en/mau-cv/';
  const editor = '/?lang=' + lang;
  const industry = examples.map(example => {
    const content = english ? example.en : example;
    const suffix = example.slug + '/';
    const title = english ? content.title + ' Resume Example' : 'Mẫu CV ' + content.title;
    const experience = english ? 'Experience' : 'Kinh nghiệm';
    const useSample = english ? 'Use this example in CV Studio' : 'Dùng mẫu này trong CV Studio';
    const allSamples = english ? 'See all examples' : 'Xem tất cả mẫu';
    const index = examples.indexOf(example);
    const preview = examplePreview(content, example.template, accents[index], true);
    return {
      lang, path: library + suffix, alternate: alternateLibrary + suffix, editor, library, title, description: content.tips,
      body: `<div class="example-detail">${preview}<div class="example-copy">
        <p class="eyebrow">${content.title}</p><h1>${title}</h1><p class="lead">${content.summary}</p>
        <section class="card"><h2>${experience}</h2><p><strong>${content.role}</strong> · ${content.organization}</p><ul>${
          content.body.split('\n').map(line => '<li>' + line.replace(/^-\s*/u, '') + '</li>').join('')
        }</ul></section>
        <aside class="example-tip"><strong>${english ? 'Writing tip' : 'Mẹo viết CV'}</strong><p>${content.tips}</p></aside>
        <div class="example-actions"><a class="button-link primary" href="${editor}&amp;mau=${example.slug}">${useSample}</a><a href="${library}">${allSamples}</a></div>
      </div></div>`,
    };
  });
  const intro = english ? 'Choose an example to see sample experience and open a copy in the editor.' : 'Chọn một mẫu để xem ví dụ kinh nghiệm và mở bản sao trong trình chỉnh sửa.';
  const openEditor = english ? 'Open the resume editor' : 'Mở trình chỉnh sửa CV';
  return [{
    lang, path: library, alternate: alternateLibrary,
    editor, library,
    title: english ? 'Resume Examples by Industry' : 'Tạo CV theo ngành với CV Studio',
    description: english ? 'Explore technology, marketing, and accounting resume examples. Edit an example and export it as an A4 PDF.' : 'Tham khảo mẫu CV công nghệ, marketing và kế toán. Chỉnh sửa mẫu rồi xuất PDF A4.',
    body: `<section class="library-intro"><div><p class="eyebrow">${english ? 'CV Studio examples' : 'Mẫu CV Studio'}</p><h1>${english ? 'Resume Examples by Industry' : 'Tạo CV theo ngành'}</h1><p class="lead">${intro}</p></div><a class="button-link primary" href="${editor}">${openEditor}</a></section>
      <div class="example-grid">${examples.map((example, index) => {
        const card = english ? example.en : example;
        return `<article class="example-card">${examplePreview(card, example.template, accents[index])}
          <div class="example-card-copy"><span class="tag">${card.title}</span><h2>${english ? card.title + ' Resume Example' : 'Mẫu CV ' + card.title}</h2><p>${card.summary}</p><a href="${library + example.slug + '/'}">${english ? 'View example' : 'Xem mẫu'} →</a></div>
        </article>`;
      }).join('')}</div>`,
  }, ...industry];
});

let analytics = null;
try {
  analytics = JSON.parse(process.env.VERCEL_OBSERVABILITY_CLIENT_CONFIG || '{}').analytics;
} catch {
  // Static builds work without Vercel Analytics configuration.
}
const analyticsPath = path => typeof path === 'string' && /^\/[a-zA-Z0-9_./-]+$/u.test(path) ? path : '';
const production = process.env.VERCEL_ENV === 'production';
const script = production ? analyticsPath(analytics?.scriptSrc) || '/_vercel/insights/script.js' : '';
const endpoint = analyticsPath(analytics?.eventEndpoint);
const viewEndpoint = analyticsPath(analytics?.viewEndpoint);
const html = await readFile('index.html', 'utf8');
await mkdir('dist/vendor', { recursive: true });
await Promise.all([
  writeFile('dist/index.html', html.replace('<html lang="vi">', '<html lang="vi" data-analytics-script="' + script + '" data-analytics-endpoint="' + endpoint + '" data-analytics-view="' + viewEndpoint + '">')),
  cp('ai-icons', 'dist/ai-icons', { recursive: true }),
  ...assets.map(file => copyFile(file, 'dist/' + file)),
  copyFile('node_modules/pdfjs-dist/build/pdf.min.mjs', 'dist/vendor/pdf.mjs'),
  copyFile('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'dist/vendor/pdf.worker.mjs'),
  copyFile('node_modules/pdfjs-dist/LICENSE', 'dist/vendor/LICENSE.txt'),
  ...pages.map(async ({ lang, path, alternate, title, description, body, editor, library }) => {
    const otherLanguage = lang === 'en' ? 'vi' : 'en';
    const directory = 'dist' + path;
    await mkdir(directory, { recursive: true });
    await writeFile(directory + 'index.html', `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | CV Studio</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${domain + path}">
<link rel="alternate" hreflang="${lang}" href="${domain + path}">
<link rel="alternate" hreflang="${otherLanguage}" href="${domain + alternate}">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${domain + path}">
<meta property="og:image" content="${domain}/og.png">
<link rel="icon" href="/og.png" type="image/png">
<link rel="stylesheet" href="/style.css">
</head>
<body>
${pageHeader({ lang, editor, library, alternate })}
<main class="landing">${body}</main>
${pageFooter(lang)}
</body>
</html>`);
  }),
  writeFile('dist/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    + ['/', ...pages.map(page => page.path)].map(path => '<url><loc>' + domain + path + '</loc></url>').join('') + '</urlset>\n'),
  writeFile('dist/robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + domain + '/sitemap.xml\n'),
]);
