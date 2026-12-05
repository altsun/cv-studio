import { examples, exampleCV } from './examples.js';
import { createDocument, entryDetailLines, isCV, jobMatch, visibleSections } from './model.js';
import { translate, setLanguage, language } from './translations.js';

const $ = id => document.getElementById(id);
const element = (tag, text) => Object.assign(document.createElement(tag), { textContent: translate(text) });
function button(text, action) {
  const control = element('button', text);
  control.type = 'button';
  control.onclick = action;
  return control;
}

const defaults = { template: 'classic', color: '#214c92', size: 11, spacing: 1.43, margin: 13 };
const templates = { classic: 'Đơn giản', nodeflair: 'NodeFlair (gốc)', modern: 'Hiện đại', columns: 'Hai cột', ats: 'Tối ưu ATS' };
const metrics = { size: [8, 15, 0.1], spacing: [1.1, 1.9, 0.05], margin: [7, 24, 1] };

function templateDefaults(template) {
  return template === 'nodeflair' ? { ...defaults, template, color: '#202c3c', size: 8.4, margin: 9 } : { ...defaults, template };
}

function appearance(cv) {
  const saved = cv?.appearance;
  const template = typeof saved?.template === 'string' && Object.hasOwn(templates, saved.template)
    ? saved.template : defaults.template;
  const base = templateDefaults(template);
  const options = { ...base, ...saved, template };
  if (typeof options.color !== 'string' || !/^#[a-f0-9]{6}$/i.test(options.color)) options.color = base.color;
  for (const [key, [min, max]] of Object.entries(metrics)) {
    if (!Number.isFinite(options[key]) || options[key] < min || options[key] > max) options[key] = base[key];
  }
  return options;
}

export function repairDocumentAppearance(doc) {
  for (const cv of [doc.draft, ...doc.versions.map(version => version.cv)]) {
    if (!cv.appearance) continue;
    const options = appearance(cv);
    for (const key of Object.keys(defaults)) {
      if (cv.appearance[key] !== options[key]) delete cv.appearance[key];
    }
    if (Object.keys(cv.appearance).length === 0) delete cv.appearance;
  }
  return doc;
}

export function applyAppearance(paper, cv) {
  const options = appearance(cv);
  paper.dataset.template = options.template;
  paper.style.setProperty('--accent', options.color);
  paper.style.setProperty('--cv-size', options.size);
  paper.style.setProperty('--cv-spacing', options.spacing);
  paper.style.setProperty('--cv-margin', options.margin);
}

export function addAppearance(cv, update) {
  const panel = element('div', '');
  panel.className = 'card appearance';
  panel.append(element('h2', 'Bố cục CV'));
  let options = appearance(cv);
  const controls = {
    template: ['Mẫu CV', element('select', '')],
    color: ['Màu chủ đạo', Object.assign(element('input', ''), { type: 'color' })],
  };
  for (const [value, name] of Object.entries(templates)) controls.template[1].add(new Option(translate(name), value));
  for (const [key, title] of Object.entries({ size: 'Cỡ chữ (pt)', spacing: 'Giãn dòng', margin: 'Lề (mm)' })) {
    const [min, max, step] = metrics[key];
    controls[key] = [title, Object.assign(element('input', ''), { type: 'number', min, max, step })];
  }
  for (const [key, [title, control]] of Object.entries(controls)) {
    const label = element('label', title);
    control.value = options[key];
    control.onchange = () => {
      if (!control.checkValidity() || !control.value) {
        control.value = options[key];
        return;
      }
      const value = Object.hasOwn(metrics, key) ? control.valueAsNumber : control.value;
      if (value === options[key]) return;
      if (key === 'template') {
        const previous = templateDefaults(options.template);
        const overrides = Object.fromEntries(Object.entries(options)
          .filter(([name, current]) => name !== 'template' && current !== previous[name]));
        cv.appearance = { ...overrides, template: value };
        options = appearance(cv);
        for (const [name, [, input]] of Object.entries(controls)) input.value = options[name];
        track('template');
      } else {
        options[key] = value;
        cv.appearance = { ...options };
      }
      update();
    };
    label.append(control);
    panel.append(label);
  }
  return panel;
}

export function compareCV(saved, draft) {
  const comparison = element('div', '');
  comparison.className = 'comparison';
  const groups = cv => [
    [cv.name, cv.role, cv.contacts, cv.summary].filter(Boolean).join('\n'),
    ...cv.sections.map(section => [
      section.title + (section.hidden ? ' (' + translate('Đã ẩn') + ')' : ''),
      ...section.entries.map(entry => [entry.title, entry.date, entry.organization, entry.location, ...entryDetailLines(entry), entry.body].filter(Boolean).join('\n')),
    ].join('\n')),
    Object.entries(appearance(cv)).map(([key, value]) => key + ': ' + value).join('\n'),
  ];
  const before = groups(saved);
  const after = groups(draft);
  for (const [heading, values, other] of [['Phiên bản đã lưu', before, after], ['Bản nháp', after, before]]) {
    const column = element('section', '');
    column.append(element('h3', heading));
    values.forEach((value, index) => {
      const block = document.createElement('pre');
      block.textContent = value;
      if (value !== other[index]) block.className = 'changed';
      column.append(block);
    });
    comparison.append(column);
  }
  return comparison;
}

const analyticsKey = 'cv-studio-metrics';
const events = ['create', 'export', 'template'];
let analyticsScript;
const hostedAnalytics = Boolean(document.documentElement.dataset.analyticsScript);
function metricsEnabled() {
  try {
    const value = localStorage.getItem(analyticsKey);
    return value === null ? hostedAnalytics : value !== 'false';
  } catch {
    return false;
  }
}

function startAnalytics() {
  if (!hostedAnalytics || analyticsScript || !metricsEnabled()) return;
  const { analyticsScript: source, analyticsEndpoint, analyticsView } = document.documentElement.dataset;
  globalThis.va ??= (...args) => { (globalThis.vaq ??= []).push(args); };
  globalThis.va('beforeSend', entry => metricsEnabled()
    ? { ...entry, url: new URL(location.pathname, location.origin).href }
    : null);
  analyticsScript = document.createElement('script');
  analyticsScript.src = source;
  analyticsScript.defer = true;
  if (analyticsEndpoint) analyticsScript.dataset.eventEndpoint = analyticsEndpoint;
  if (analyticsView) analyticsScript.dataset.viewEndpoint = analyticsView;
  document.head.append(analyticsScript);
}
export function track(event) {
  if (!events.includes(event) || !metricsEnabled()) return;
  startAnalytics();
  if (hostedAnalytics) globalThis.va('event', { name: 'resume_' + event });
  try {
    const metrics = JSON.parse(localStorage.getItem(analyticsKey)) || {};
    metrics[event] = (metrics[event] || 0) + 1;
    localStorage.setItem(analyticsKey, JSON.stringify(metrics));
  } catch {
    // Optional metrics must never interrupt editing.
  }
}

// Keep sharing separate from backup and document/version storage. Allowlist
// fields at every level, rather than spreading a potentially extended CV.
export function sharePayload(cv) {
  const options = appearance(cv);
  return {
    name: cv.name,
    role: cv.role,
    contacts: cv.contacts,
    summary: cv.summary,
    sections: visibleSections(cv),
    appearance: Object.fromEntries(Object.keys(defaults).map(key => [key, options[key]])),
    ...(cv.pdfLayout ? { pdfLayout: true } : {}),
  };
}

export function shareURL(cv, baseURL = location.href) {
  const bytes = new TextEncoder().encode(JSON.stringify(sharePayload(cv)));
  if (bytes.length > 12000) throw new Error(translate('CV quá dài để tạo liên kết. Hãy chia sẻ tệp PDF.'));
  const url = new URL(baseURL);
  url.search = '';
  url.hash = 'cv=' + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return url.href;
}

// Read the original format as well as the new projected payload. Do not
// sanitize old links on import: users may still need their hidden sections.
export function decodeSharedCV(hash) {
  if (!hash.startsWith('#cv=')) throw new Error();
  const shared = hash.slice(4);
  if (shared.length > 16000) throw new Error();
  const bytes = Uint8Array.from(atob(shared.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
  const cv = JSON.parse(new TextDecoder().decode(bytes));
  if (!isCV(cv) || cv.sourcePDF) throw new Error();
  return cv;
}

export function showSharePreview({ cv, original }, showDialog) {
  if (!cv) return;
  if (original) {
    showDialog('Chia sẻ CV', element('p', 'Không thể chia sẻ PDF gốc qua liên kết CV. Hãy chuyển sang Bản chỉnh sửa để xem nội dung có thể chia sẻ.'));
    return;
  }
  // Capture a detached snapshot once. Confirmation cannot pick up later
  // changes to the draft or accidentally select a different version.
  const payload = sharePayload(cv);
  const preview = element('textarea', '');
  Object.assign(preview, {
    readOnly: true,
    rows: 12,
    value: [
      [payload.name, payload.role, payload.contacts, payload.summary].filter(Boolean).join('\n\n'),
      ...payload.sections.map(section => [
        section.title,
        ...section.entries.map(entry => [entry.title, entry.date, entry.organization, entry.location, ...entryDetailLines(entry), entry.body]
          .filter(Boolean).join('\n')),
      ].join('\n\n')),
    ].filter(Boolean).join('\n\n'),
  });
  const previewLabel = element('label', 'Nội dung sẽ được chia sẻ');
  previewLabel.append(preview);

  const details = element('details', '');
  details.append(element('summary', 'Xem dữ liệu chính xác trong liên kết'));
  const raw = element('textarea', '');
  Object.assign(raw, { readOnly: true, rows: 8, value: JSON.stringify(payload, null, 2) });
  const rawLabel = element('label', 'Dữ liệu JSON');
  rawLabel.append(raw);
  details.append(rawLabel);

  const warning = 'Ai có liên kết đều đọc được nội dung CV. Hãy kiểm tra thông tin cá nhân trước khi gửi.';
  const confirm = button('Tạo liên kết chia sẻ', () => {
    try {
      const input = element('input', '');
      Object.assign(input, { value: shareURL(payload), readOnly: true });
      const label = element('label', 'Liên kết CV');
      label.append(input);
      showDialog('Chia sẻ CV', element('p', warning), label);
      input.focus();
      input.select();
    } catch (error) {
      showDialog('Chia sẻ CV', element('p', error.message));
    }
  });
  confirm.className = 'primary';
  showDialog('Xem trước phạm vi chia sẻ', element('p', warning),
    element('p', 'Chỉ bản CV đang xem và bố cục của nó được chia sẻ. Mục ẩn, mục trống, PDF gốc và lịch sử phiên bản không được đưa vào liên kết.'),
    previewLabel, details, confirm);
}

export function installExtras({ active, addDocument, showDialog, render, currentPreview }) {
  startAnalytics();
  for (const id of ['language', 'mobile-language']) {
    const select = $(id);
    select.value = language();
    select.onchange = () => {
      setLanguage(select.value);
      for (const other of ['language', 'mobile-language']) $(other).value = select.value;
      render();
    };
  }
  const layout = $('workspace');
  for (const tab of ['editor', 'preview']) {
    const control = $('tab-' + tab);
    control.onclick = () => {
      layout.dataset.panel = tab;
      for (const name of ['editor', 'preview']) $('tab-' + name).setAttribute('aria-pressed', String(name === tab));
    };
  }
  $('share').onclick = () => {
    if (!active()) return;
    showSharePreview(currentPreview(), showDialog);
  };
  $('mobile-history').onclick = () => {
    $('mobile-menu-close').click();
    $('history').click();
  };

  const example = examples.find(item => item.slug === new URLSearchParams(location.search).get('mau'));
  if (example && !location.hash) {
    const cv = exampleCV(example, language());
    addDocument(createDocument(cv.role, cv));
    history.replaceState(null, '', location.pathname);
  }

  if (location.hash.startsWith('#cv=')) {
    try {
      const cv = decodeSharedCV(location.hash);
      showDialog('Liên kết CV', element('p', cv.name + ' · ' + cv.role), button('Mở bản sao', () => {
        addDocument(createDocument(cv.name || 'CV', cv));
        history.replaceState(null, '', location.pathname);
        $('dialog').close();
      }));
    } catch {
      showDialog('Liên kết CV', element('p', 'Liên kết không hợp lệ.'));
    }
  }

  $('analyze').onclick = () => {
    const cv = active()?.draft;
    if (!cv) return;

    const prompt = element('textarea', '');
    prompt.rows = 10;
    prompt.value = [
      translate('Phân tích CV dưới đây. Nêu điểm mạnh, các vấn đề theo thứ tự ưu tiên và đề xuất cách viết lại cụ thể. Nếu có mô tả công việc, hãy đối chiếu yêu cầu với kinh nghiệm và chỉ ra các từ khóa còn thiếu. Giữ nguyên sự thật, không bịa kinh nghiệm hay số liệu. Trả lời bằng tiếng Việt.'),
      [cv.role, cv.summary].map(value => value.trim()).filter(Boolean).join('\n\n'),
      ...cv.sections.filter(section => !section.hidden).map(section => {
        const entries = section.entries.map(entry =>
          [entry.title, entry.organization, entry.date, entry.location, ...entryDetailLines(entry), entry.body]
            .map(value => value.trim()).filter(Boolean).join('\n')).filter(Boolean);
        return entries.length ? [section.title, ...entries].join('\n\n') : '';
      }),
    ].filter(Boolean).join('\n\n');

    const label = element('label', 'Nội dung gửi cho AI');
    label.append(prompt);
    const status = element('p', '');
    status.setAttribute('role', 'status');
    const copy = button('Sao chép yêu cầu', async () => {
      try {
        await navigator.clipboard.writeText(prompt.value);
        status.textContent = translate('Đã sao chép. Hãy dán nội dung vào công cụ AI bạn chọn.');
      } catch {
        prompt.focus();
        prompt.select();
        status.textContent = translate('Hãy sao chép vùng văn bản đã chọn.');
      }
    });

    const providers = element('div', '');
    providers.className = 'actions ai-providers';
    for (const [name, href, icon] of [
      ['ChatGPT', 'https://chatgpt.com/', 'chatgpt.png'],
      ['Codex', 'https://chatgpt.com/codex/tasks', 'codex.webp'],
      ['Claude', 'https://claude.ai/new', 'claude.png'],
      ['Gemini', 'https://gemini.google.com/app', 'gemini.png'],
    ]) {
      const link = Object.assign(element('a', name), { href, target: '_blank', rel: 'noopener noreferrer' });
      const image = element('img');
      Object.assign(image, { src: './ai-icons/' + icon, alt: '', width: 18, height: 18 });
      link.prepend(image);
      providers.append(link);
    }

    showDialog('Phân tích CV bằng AI',
      element('p', 'Bạn có thể chỉnh nội dung, thêm mô tả công việc và kiểm tra thông tin cá nhân trước khi sao chép, rồi dán vào công cụ AI bạn chọn.'),
      label, copy, providers, status);
  };

  $('job').onclick = () => {
    if (!active()) return;
    const description = element('textarea', '');
    const label = element('label', 'Mô tả công việc');
    label.append(description);
    const result = element('p', '');
    result.setAttribute('role', 'status');
    const score = button('Chấm theo từ khóa', () => {
      const match = jobMatch(active().draft, description.value);
      result.textContent = match.count
        ? match.score + '% · ' + translate('Từ khóa chưa có') + ' ' + (match.missing.slice(0, 20).join(', ') || '—')
        : translate('Nhập mô tả công việc để tính điểm.');
    });
    const role = element('input', '');
    const roleLabel = element('label', 'Vị trí ứng tuyển');
    roleLabel.append(role);
    const content = element('textarea', '');
    content.spellcheck = true;
    const contentLanguage = element('select', '');
    contentLanguage.append(new Option('Tiếng Việt', 'vi'), new Option('English', 'en'));
    contentLanguage.value = language();
    content.lang = contentLanguage.value;
    contentLanguage.onchange = () => { content.lang = contentLanguage.value; };
    const languageLabel = element('label', 'Ngôn ngữ nội dung');
    languageLabel.append(contentLanguage);
    const contentLabel = element('label', 'Gạch đầu dòng cần rà soát');
    contentLabel.append(content);
    const suggestion = element('p', '');
    suggestion.setAttribute('role', 'status');
    const suggest = async (control, api, options, run) => {
      const text = content.value.trim();
      if (!text) { content.focus(); return; }
      rewrite.disabled = proofread.disabled = true;
      suggestion.textContent = translate('Đang tạo gợi ý…');
      let session;
      try {
        if (!api || await api.availability(options) === 'unavailable') {
          suggestion.textContent = translate('AI trên thiết bị chưa hỗ trợ ngôn ngữ hoặc trình duyệt này. Bạn vẫn có thể dùng kiểm tra chính tả của trình duyệt.');
          return;
        }
        session = await api.create({
          ...options,
          monitor(monitor) {
            monitor.addEventListener('downloadprogress', event => {
              suggestion.textContent = translate('Đang tải mô hình AI') + ' ' + Math.round(event.loaded * 100) + '%';
            });
          },
        });
        suggestion.textContent = await run(session, text);
      } catch {
        suggestion.textContent = translate('Không thể tạo gợi ý AI. Hãy thử lại.');
      } finally {
        session?.destroy?.();
        rewrite.disabled = proofread.disabled = false;
        if (control.isConnected) control.focus();
      }
    };
    const rewrite = button('Gợi ý viết lại bằng AI', () => suggest(rewrite, globalThis.Rewriter,
      { expectedInputLanguages: [content.lang], expectedContextLanguages: ['en'], outputLanguage: content.lang, tone: 'more-formal' },
      (session, text) => session.rewrite(text, { context: 'Rewrite as concise resume bullet points. Preserve all facts and do not invent metrics.' })));
    const proofread = button('Kiểm tra chính tả bằng AI', () => suggest(proofread, globalThis.Proofreader,
      { expectedInputLanguages: [content.lang] }, async (session, text) => (await session.proofread(text)).correctedInput));
    const aiActions = element('div', '');
    aiActions.className = 'actions';
    aiActions.append(rewrite, proofread);
    showDialog('Ứng tuyển', label, score, result, roleLabel, button('Tạo CV cho vị trí này', () => {
      if (!role.value.trim()) { role.focus(); return; }
      const cv = { ...active().draft, role: role.value.trim() };
      track('create');
      addDocument(createDocument(cv.role, cv));
      $('dialog').close();
    }), languageLabel, contentLabel, aiActions, suggestion);
  };

  $('metrics').onclick = () => {
    const open = () => {
      try {
        const metrics = metricsEnabled() ? JSON.parse(localStorage.getItem(analyticsKey)) || {} : null;
        const summary = metrics
          ? [translate('Tạo CV') + ' ' + (metrics.create || 0), translate('Xuất PDF') + ' ' + (metrics.export || 0), translate('Đổi mẫu') + ' ' + (metrics.template || 0)].join(' · ')
          : translate('Đo lường đang tắt.');
        showDialog('Đo lường', element('p', document.documentElement.dataset.analyticsScript
          ? 'Khi bật, Vercel Analytics nhận lượt truy cập, tạo CV, đổi mẫu và yêu cầu in. Nội dung CV không được gửi.'
          : 'Bộ đếm ẩn danh chỉ lưu trên trình duyệt này và không ghi nội dung CV.'), element('p', summary), button(metrics ? 'Tắt và xóa số liệu' : 'Bật đo lường', () => {
          localStorage.setItem(analyticsKey, metrics ? 'false' : '{}');
          startAnalytics();
          open();
        }));
      } catch {
        showDialog('Đo lường', element('p', 'Trình duyệt không cho phép lưu số liệu.'));
      }
    };
    open();
  };
}
