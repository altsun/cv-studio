import {
  LEGACY_WORKSPACE_KEY, normalizeLegacyBulletParents, parseWorkspace, readWorkspaceSnapshot,
  serializeWorkspace, writeIsolatedWorkspace,
} from './workspace-storage.js';
import { bodyLines, bulletContent, changeBulletLevel, remapBulletParents, validBulletParents } from './bullets.js';
import { translate, setLanguage, language } from './translations.js';
import { addAppearance, applyAppearance, compareCV, installExtras, repairDocumentAppearance, track } from './studio.js';
import { extractPDFPage } from './pdf-import.js';
import {
  BACKUP_FORMAT, canImportFileSize, commitBackupImport, commitImportedVersion, createWorkspaceExport, parseBackupJSON, planBackupDownload,
  createDocument, emptyEntry, entryDetails, entryDetailLines, fromText, isBackup, isLanguageSection,
  matchesLatestVersion, matchingSectionIndices, planSectionMove, repairDocumentLanguages, saveVersion, sectionDetailKeys, sectionKind, suggestVersion, visibleSections, workspaceWritePresentation,
} from './model.js';

const $ = id => document.getElementById(id);
const sample = createDocument('CV của tôi');
Object.assign(sample.draft, {
  name: 'Alex Nguyen', role: 'Software Engineer', contacts: 'Hà Nội • alex@example.com',
  summary: 'Software engineer focusing on backend systems and developer tooling.',
});
sample.draft.sections[0].entries.push({
  ...emptyEntry(), title: 'Software Engineer', date: '2022 – Present',
  organization: 'Example Studio', location: 'Hà Nội',
  body: '**Backend Platform**\n- Built APIs and improved automated test coverage.',
});
let state = { documents: [sample], active: sample.id };
let persistedSnapshot;
let storageBasis;
let unreadableWorkspace = false;
try {
  storageBasis = readWorkspaceSnapshot(localStorage);
  persistedSnapshot = storageBasis.current ?? storageBasis.legacy;
  let stored;
  try {
    stored = storageBasis.current !== null
      ? parseWorkspace(persistedSnapshot)
      : normalizeLegacyBulletParents(JSON.parse(persistedSnapshot));
  } catch {
    unreadableWorkspace = true;
  }
  if (stored?.documents?.length === 0 && stored.active === null) state = stored;
  else if (isBackup({ ...stored, format: BACKUP_FORMAT }) && stored.documents.some(doc => doc.id === stored.active)) {
    stored.documents.forEach(doc => repairDocumentLanguages(repairDocumentAppearance(doc)));
    state = stored;
  } else if (persistedSnapshot !== null) unreadableWorkspace = true;
} catch {
  // A storage read failure must not turn an unseen workspace into a new one.
  unreadableWorkspace = true;
}

const undo = [];
const redo = [];
let lastSnapshot = serializeWorkspace(state);

function checkpoint() {
  const snapshot = serializeWorkspace(state);
  if (snapshot === lastSnapshot) return;
  undo.push(lastSnapshot);
  if (undo.length > 30) undo.shift();
  redo.length = 0;
  lastSnapshot = snapshot;
  updateHistoryButtons();
}

function updateHistoryButtons() {
  $('undo').disabled = !undo.length;
  $('redo').disabled = !redo.length;
}

function travel(from, to) {
  if (!from.length) return;
  to.push(lastSnapshot);
  lastSnapshot = from.pop();
  state = parseWorkspace(lastSnapshot);
  updateHistoryButtons();
  persist();
  render();
}

function moveItem(items, from, to, renderMoved) {
  if (from < 0 || to < 0 || from === to || to >= items.length) return;
  items.splice(to, 0, items.splice(from, 1)[0]);
  renderMoved(to);
}

let dragging;
function reorder(handle, target, items, index, renderMoved) {
  handle.draggable = true;
  handle.addEventListener('dragstart', event => {
    event.stopPropagation();
    dragging = { items, index };
    event.dataTransfer.setData('text/plain', String(index));
    event.dataTransfer.effectAllowed = 'move';
  });
  handle.addEventListener('dragend', () => { dragging = undefined; });
  target.addEventListener('dragover', event => {
    if (dragging?.items === items) event.preventDefault();
  });
  target.addEventListener('drop', event => {
    if (dragging?.items !== items) return;
    event.preventDefault();
    event.stopPropagation();
    moveItem(items, dragging.index, index, renderMoved);
    dragging = undefined;
  });
}

const editablePreviews = new WeakSet();
const originalPreviews = new WeakSet();
let displayedCV;
let displayingOriginalPDF = false;
const active = () => state.documents.find(doc => doc.id === state.active);
const node = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = translate(text);
  if (className) element.className = className;
  return element;
};
const button = (text, click, primary = false) => {
  const element = node('button', text, primary ? 'primary' : '');
  element.type = 'button';
  element.addEventListener('click', click);
  return element;
};

const conflictMessage = 'Tab khác đã cập nhật CV. Hãy sao lưu thay đổi của tab này trước khi tải lại trang.';
const autosaveError = 'Không thể tự lưu. Hãy tải tệp sao lưu trước khi đóng trang.';
const workspaceLock = LEGACY_WORKSPACE_KEY + ':write';

function warnBeforeUnload(event) {
  event.preventDefault();
  event.returnValue = true;
}

const pendingWorkspaceWrites = new Map();
let workspaceUnsaved = false;
const workspacePendingLabels = {
  save: 'Đang lưu…',
  import: 'Đang chờ lưu CV nhập…',
  delete: 'Đang chờ xóa CV…',
};

function showWorkspaceActivity() {
  const dialog = $('dialog');
  const versionInputUnsaved = dialog.open && Boolean(dialog.querySelector('[data-version-dirty]'));
  const activity = workspaceWritePresentation([...pendingWorkspaceWrites.values()],
    workspaceUnsaved || versionInputUnsaved);
  const pending = $('workspace-pending');
  pending.textContent = activity.kinds.map(kind => translate(workspacePendingLabels[kind])).join(' ');
  pending.hidden = activity.kinds.length === 0;
  if (activity.warnBeforeUnload) addEventListener('beforeunload', warnBeforeUnload);
  else removeEventListener('beforeunload', warnBeforeUnload);
}

async function withWorkspaceLock(kind, write) {
  const token = Symbol(kind);
  pendingWorkspaceWrites.set(token, kind);
  showWorkspaceActivity();
  try {
    // Never fall back to an unlocked read/compare/write.
    return await navigator.locks?.request(workspaceLock, write) ?? 'unavailable';
  } catch {
    return 'unavailable';
  } finally {
    pendingWorkspaceWrites.delete(token);
    showWorkspaceActivity();
  }
}

function writeLocked(nextState) {
  if (unreadableWorkspace) return 'unreadable';
  const next = serializeWorkspace(nextState);
  const outcome = writeIsolatedWorkspace(localStorage, storageBasis, next);
  if (outcome === 'saved') {
    storageBasis = { current: next, legacy: null };
    persistedSnapshot = next;
    workspaceUnsaved = false;
  }
  return outcome;
}

function showSaveStatus(outcome) {
  if (outcome === 'saved') status(translate('Đã lưu lúc') + ' ' + new Date().toLocaleTimeString(document.documentElement.lang));
  else if (outcome === 'unreadable') status('Không đọc được dữ liệu CV đã lưu. Bản lưu cũ trong trình duyệt chưa bị ghi đè.', true);
  else if (outcome === 'unavailable' && storageBasis?.current === null && storageBasis.legacy !== null) {
    status('Chưa lưu được vào vùng mới. Dữ liệu bản cũ vẫn nguyên. Hãy tải tệp sao lưu trước khi đóng trang.', true);
  } else status(outcome === 'conflict' ? conflictMessage : autosaveError, true);
}

let autosaveRequest = 0;
async function persist() {
  const request = ++autosaveRequest;
  workspaceUnsaved = true;
  status(''); // A previous success does not acknowledge this write.
  // Read the current in-memory state only when this tab holds the write lock.
  const outcome = await withWorkspaceLock('save', () => writeLocked(state));
  if (request === autosaveRequest) showSaveStatus(outcome);
}

function status(message, error = false) {
  $('status').textContent = translate(message);
  $('status').classList.toggle('error', error);
}

function field(label, value, update, multiline = false) {
  const wrapper = node('label', label);
  const count = multiline ? node('small', '', 'muted counter') : null;
  const input = node(multiline ? 'textarea' : 'input');
  input.value = value ?? '';
  input.addEventListener('input', () => {
    update(input.value);
    updateCount();
    if (!wrapper.closest('dialog')) {
      checkpoint();
      persist();
      editablePreviews.add(active().draft);
      originalPreviews.delete(active().draft);
      renderPreview(active().draft);
    }
  });
  const updateCount = () => {
    if (count) count.textContent = input.value.length + (language() === 'vi' ? ' ký tự · ' : ' characters · ') + (input.value ? input.value.split('\n').length : 0) + (language() === 'vi' ? ' dòng' : ' lines');
  };
  wrapper.append(input);
  if (count) wrapper.append(count);
  updateCount();
  return wrapper;
}

function bind(label, object, property, multiline = false) {
  return field(label, object[property], value => { object[property] = value; }, multiline);
}

const entryForms = {
  skills: { title: 'Nhóm kỹ năng', body: 'Danh sách kỹ năng' },
  certifications: { title: 'Tên chứng chỉ', date: 'Ngày cấp', organization: 'Đơn vị cấp', body: 'Ghi chú' },
  projects: { title: 'Tên dự án', date: 'Thời gian', body: 'Mô tả và kết quả' },
  experience: { title: 'Chức danh', date: 'Thời gian', organization: 'Công ty', location: 'Địa điểm', body: 'Trách nhiệm / thành tựu' },
  education: { title: 'Bằng cấp', date: 'Thời gian', organization: 'Trường', location: 'Địa điểm', body: 'Chi tiết học vấn' },
  languages: { title: 'Ngôn ngữ', date: 'Trình độ', body: 'Ghi chú' },
};
const genericEntryForm = { title: 'Tiêu đề', date: 'Thời gian', organization: 'Đơn vị', location: 'Địa điểm', body: 'Nội dung' };

function renderEditor(openSections = []) {
  const doc = active();
  const documents = $('documents');
  const onboarding = $('onboarding');
  onboarding.hidden = Boolean(doc);
  documents.replaceChildren(...state.documents.map(item => new Option(item.label || translate('CV chưa đặt tên'), item.id)));
  for (const id of ['documents', 'duplicate', 'delete', 'backup', 'export-json', 'history', 'save', 'export', 'add-section', 'job', 'analyze', 'share']) {
    $(id).disabled = !doc;
  }
  const fields = $('fields');
  const titleSlot = $('document-title');
  const sectionNav = $('section-nav');
  sectionNav.hidden = !doc;
  if (!doc) {
    documents.add(new Option(translate('Chưa có CV'), ''));
    titleSlot.replaceChildren(node('p', 'Chưa có CV', 'muted'));
    fields.replaceChildren(node('p', 'Tạo CV mới hoặc nhập tệp để bắt đầu.', 'muted'));
    sectionNav.replaceChildren();
    return;
  }
  documents.value = doc.id;
  const cv = doc.draft;
  const basic = node('div', undefined, 'card');
  basic.id = 'editor-info';
  const identity = node('div', undefined, 'row');
  identity.append(bind('Họ tên', cv, 'name'), bind('Vị trí', cv, 'role'));
  basic.append(identity, bind('Liên hệ', cv, 'contacts', true),
    bind('Giới thiệu', cv, 'summary', true));
  const resumeName = bind('Tên CV', doc, 'label');
  resumeName.querySelector('input').addEventListener('input', () => {
    $('documents').selectedOptions[0].textContent = doc.label || 'CV chưa đặt tên';
  });
  titleSlot.replaceChildren(resumeName);
  fields.replaceChildren(addAppearance(cv, () => { checkpoint(); persist(); editablePreviews.add(cv); originalPreviews.delete(cv); renderPreview(cv); }), basic);

  cv.sections.forEach((section, index) => {
    const card = node('details', undefined, 'card');
    card.id = 'editor-section-' + index;
    card.open = openSections.includes(index);
    const heading = node('summary', section.title || undefined);
    heading.textContent = section.title || translate('Mục chưa đặt tên');
    const kind = sectionKind(section);
    const languages = kind === 'languages';
    const form = entryForms[kind] ?? genericEntryForm;
    const title = field('Tên mục', section.title, value => {
      if (kind) section.kind = kind;
      section.title = value;
      heading.textContent = value || translate('Mục chưa đặt tên');
      const navButton = sectionNav.querySelector('[data-target="editor-section-' + index + '"]');
      if (navButton) navButton.textContent = section.title || translate('Mục chưa đặt tên');
    });
    const controls = node('div', undefined, 'actions');
    const move = offset => moveItem(cv.sections, index, index + offset, target => refreshEdit([target]));
    reorder(heading, card, cv.sections, index, target => refreshEdit([target]));
    const up = button('Lên', () => move(-1));
    const down = button('Xuống', () => move(1));
    up.disabled = index === 0;
    down.disabled = index === cv.sections.length - 1;
    controls.append(up, down, button(section.hidden ? 'Hiện mục' : 'Ẩn mục', () => {
      section.hidden = !section.hidden;
      refreshEdit([index]);
    }), button('Xóa mục', () => {
      if (confirm('Xóa mục này khỏi bản nháp?')) {
        cv.sections.splice(index, 1);
        refreshEdit();
      }
    }));
    title.querySelector('input').addEventListener('change', () => {
      if (kind !== sectionKind(section)) refreshEdit([index]);
    });
    card.append(heading, title, controls);
    section.entries.forEach((entry, entryIndex) => {
      const item = node('div', undefined, 'entry');
      const titleRow = node('div', undefined, 'row');
      for (const key of ['title', 'date']) {
        if (form[key] || entry[key]) titleRow.append(bind(form[key] ?? genericEntryForm[key], entry, key));
      }
      const organization = node('div', undefined, 'row');
      for (const key of ['organization', 'location']) {
        if (form[key] || entry[key]) organization.append(bind(form[key] ?? genericEntryForm[key], entry, key));
      }
      const extras = Object.keys(entryDetails).filter(key => sectionDetailKeys[kind]?.includes(key) || entry[key]);
      let selection;
      const saveParents = parents => {
        if (parents.length) entry.bulletParents = parents;
        else delete entry.bulletParents;
      };
      const body = field(form.body, entry.body, value => {
        saveParents(remapBulletParents(entry.body, value, entry.bulletParents, selection));
        selection = undefined;
        entry.body = value;
      }, true);
      const input = body.querySelector('textarea');
      input.addEventListener('beforeinput', event => {
        selection = { start: input.selectionStart, end: input.selectionEnd, type: event.inputType };
      });
      const setLevel = deeper => {
        const line = bodyLines(input.value.slice(0, input.selectionStart)).length - 1;
        const next = changeBulletLevel(entry.body, entry.bulletParents, line, deeper);
        if (JSON.stringify(next) !== JSON.stringify(entry.bulletParents ?? [])) {
          saveParents(next);
          input.dispatchEvent(new Event('input'));
        }
        input.focus();
      };
      const toolbar = node('div', undefined, 'actions');
      const mark = (before, after = '') => {
        const { selectionStart, selectionEnd, value } = input;
        const start = after ? selectionStart : (selectionStart ? value.lastIndexOf('\n', selectionStart - 1) + 1 : 0);
        selection = { start, end: selectionEnd, type: after ? 'formatBold' : 'insertText' };
        input.setRangeText(before + value.slice(start, selectionEnd) + after, start, selectionEnd, 'select');
        input.dispatchEvent(new Event('input'));
        input.focus();
      };
      const earlier = button('Dòng lên', () => moveItem(section.entries, entryIndex, entryIndex - 1, () => refreshEdit([index])));
      const later = button('Dòng xuống', () => moveItem(section.entries, entryIndex, entryIndex + 1, () => refreshEdit([index])));
      earlier.disabled = entryIndex === 0;
      later.disabled = entryIndex === section.entries.length - 1;
      const handle = node('span', '↕', 'drag-handle');
      handle.setAttribute('aria-hidden', 'true');
      reorder(handle, item, section.entries, entryIndex, () => refreshEdit([index]));
      toolbar.append(handle, earlier, later);
      item.append(titleRow);
      if (organization.childElementCount) item.append(organization);
      for (const key of extras) item.append(bind(entryDetails[key], entry, key));
      toolbar.append(button('In đậm', () => mark('**', '**')), button('Gạch đầu dòng', () => mark('- ')),
        button('Thụt vào', () => setLevel(true)), button('Thụt ra', () => setLevel(false)));
      item.append(toolbar, body);
      item.append(button('Xóa dòng', () => {
          if (confirm('Xóa dòng này khỏi bản nháp?')) {
            section.entries.splice(entryIndex, 1);
            refreshEdit([index]);
          }
        }));
      card.append(item);
    });
    if (section.entries.length) card.append(node('p', 'Dùng “- ” cho gạch đầu dòng, **chữ** để in đậm và [tên](https://…) cho liên kết.', 'muted'));
    card.append(button(languages ? '+ Thêm ngôn ngữ' : '+ Thêm dòng', () => { section.entries.push(emptyEntry()); refreshEdit([index]); }));
    fields.append(card);
  });
  renderSectionNavigation(cv);
}

let sectionScrollBound = false;
function renderSectionNavigation(cv) {
  const nav = $('section-nav');
  const items = [
    ['editor-manage', 'Quản lý'],
    ['editor-layout', 'Bố cục'],
    ['editor-info', 'Thông tin'],
    ...cv.sections.map((section, index) => ['editor-section-' + index, section.title || 'Mục chưa đặt tên']),
    ['add-section', '+ Thêm mục'],
  ];
  nav.replaceChildren(button('Mục lục', () => showSectionOutline(cv), true), ...items.map(([target, label]) => {
    const control = node('button', label);
    control.type = 'button';
    control.dataset.target = target;
    if (target === 'add-section') control.setAttribute('aria-label', translate('Đi tới thêm mục'));
    control.addEventListener('click', () => {
      if (target.startsWith('editor-section-')) {
        openEditorSection(Number(target.slice('editor-section-'.length)));
      } else {
        $(target)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        setActiveSection(target);
      }
    });
    return control;
  }));
  nav.firstElementChild.id = 'section-outline';
  setActiveSection('editor-manage');
  if (!sectionScrollBound) {
    sectionScrollBound = true;
    $('editor-panel').addEventListener('scroll', () => requestAnimationFrame(updateActiveSection), { passive: true });
    addEventListener('scroll', () => requestAnimationFrame(updateActiveSection), { passive: true });
  }
}

function openEditorSection(index) {
  const id = 'editor-section-' + index;
  const card = $(id);
  if (!card) return;
  card.open = true;
  card.querySelector('summary')?.focus({ preventScroll: true });
  card.scrollIntoView({ block: 'start', behavior: 'instant' });
  setActiveSection(id);
}

function showSectionOutline(cv) {
  const original = [...cv.sections];
  const titles = original.map(section => section.title || translate('Mục chưa đặt tên'));
  const list = node('ol', undefined, 'outline-list');
  const empty = node('p', 'Không tìm thấy mục phù hợp.', 'muted');
  empty.setAttribute('role', 'status');
  const movePanel = node('div', undefined, 'outline-move-panel');
  const search = node('input');
  search.type = 'search';
  const searchLabel = node('label', 'Tìm mục');
  searchLabel.append(search);

  const unchanged = () => active()?.draft === cv
    && cv.sections.length === original.length
    && cv.sections.every((section, index) => section === original[index]);

  const showMove = from => {
    const select = node('select');
    const label = node('label', 'Vị trí mới cho');
    label.append(document.createTextNode(' ' + titles[from]), select);
    const current = new Option(translate('Chọn vị trí mới'), '');
    current.disabled = true;
    current.selected = true;
    select.add(current);
    for (let to = 0; to < original.length; to++) {
      if (to === from) continue;
      select.add(new Option(`${translate('Số thứ tự')} ${to + 1} · ${titles[to]}`, String(to)));
    }
    const apply = button('Chuyển mục', () => {
      if (!unchanged() || select.value === '') return;
      const to = Number(select.value);
      const open = original.flatMap((_, index) => $('editor-section-' + index)?.open ? [index] : []);
      const plan = planSectionMove(original.length, from, to, open);
      if (!plan) return;
      cv.sections = plan.order.map(index => original[index]);
      $('dialog').close();
      refreshEdit(plan.opened);
      openEditorSection(to);
    }, true);
    apply.disabled = true;
    select.addEventListener('change', () => { apply.disabled = select.value === ''; });
    movePanel.replaceChildren(label, apply);
    select.focus();
  };

  const renderRows = () => {
    movePanel.replaceChildren();
    const matches = matchingSectionIndices(titles, search.value);
    empty.hidden = matches.length !== 0;
    list.replaceChildren(...matches.map(index => {
      const row = node('li', undefined, 'outline-row');
      const jump = button('', () => {
        if (!unchanged()) return;
        $('dialog').close();
        openEditorSection(index);
      });
      jump.textContent = `${index + 1}. ${titles[index]}`;
      if (original[index].hidden) jump.append(node('small', 'Đã ẩn', 'muted'));
      const move = button('Chuyển đến…', () => showMove(index));
      move.setAttribute('aria-label', `${translate('Chuyển đến…')} ${titles[index]} (${index + 1})`);
      move.disabled = original.length < 2;
      row.append(jump, move);
      return row;
    }));
  };
  search.addEventListener('input', renderRows);
  renderRows();
  showDialog('Mục lục', searchLabel, movePanel, empty, list);
  search.focus();
}


function setActiveSection(target) {
  for (const control of $('section-nav').querySelectorAll('button[data-target]')) {
    if (control.dataset.target === target) control.setAttribute('aria-current', 'true');
    else control.removeAttribute('aria-current');
  }
}

function updateActiveSection() {
  const editorTop = $('editor-panel').getBoundingClientRect().top + $('section-nav').offsetHeight + 16;
  let active = 'editor-manage';
  for (const control of $('section-nav').querySelectorAll('button[data-target]')) {
    const target = $(control.dataset.target);
    if (target && target.getBoundingClientRect().top <= editorTop) active = control.dataset.target;
  }
  setActiveSection(active);
}

function inline(element, text) {
  const tokens = /\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)|\*\*([^*\n]+)\*\*|((?:https?:\/\/)[^\s<]+|[\w.%+-]+@[\w.-]+\.[a-z]{2,})/giu;
  let cursor = 0;
  for (const match of text.matchAll(tokens)) {
    element.append(text.slice(cursor, match.index));
    if (match[3]) {
      element.append(node('strong', match[3]));
    } else {
      const link = node('a');
      for (const [index, part] of (match[1] || match[4]).split(/\*\*([^*\n]+)\*\*/gu).entries()) {
        link.append(index % 2 ? node('strong', part) : part);
      }
      link.href = match[2] || (/^https?:/i.test(match[4]) ? match[4] : 'mailto:' + match[4]);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      element.append(link);
    }
    cursor = match.index + match[0].length;
  }
  element.append(text.slice(cursor));
}

let reflowPreview;
let previewScale = 1;
let previewWidth;
new ResizeObserver(() => {
  const width = $('paper').clientWidth;
  if (width !== previewWidth) {
    previewWidth = width;
    reflowPreview?.();
  }
}).observe($('paper'));

function paginatePreview(paper, content) {
  const columns = paper.dataset.template === 'columns';
  const pages = [];
  let lane = -1;
  let pageIndex = -1;
  let page;
  let body;
  let parents;
  let copies;
  const addPage = () => {
    pageIndex++;
    if (!pages[pageIndex]) {
      const sheet = node('div', undefined, 'preview-page');
      const content = node('div', undefined, 'preview-page-content');
      sheet.append(content);
      paper.append(sheet);
      pages.push([sheet, content]);
    }
    const [sheet, content] = pages[pageIndex];
    page = sheet;
    body = content;
    if (lane >= 0) {
      if (!content.lastElementChild?.matches('.cv-column')) {
        content.append(node('div', undefined, 'cv-column'), node('div', undefined, 'cv-column'));
      }
      body = content.children[content.children.length - 2 + lane];
    }
    parents = [];
    copies = [body];
  };
  const append = (path, element) => {
    let depth = 0;
    while (depth < parents.length && parents[depth] === path[depth]) depth++;
    copies.length = depth + 1;
    for (const parent of path.slice(depth)) {
      const copy = parent.cloneNode(false);
      copies.at(-1).append(copy);
      copies.push(copy);
    }
    const copy = element.cloneNode(true);
    copies.at(-1).append(copy);
    parents = path;
    return copy;
  };
  // shortcut: a single oversized text block can grow a page; split inside text if needed.
  const place = parts => {
    const hadContent = body.hasChildNodes();
    const added = parts.map(([path, element]) => append(path, element));
    const pageHeight = page.clientWidth * 297 / 210;
    const usedHeight = lane < 0 ? page.offsetHeight
      : body.getBoundingClientRect().bottom - page.getBoundingClientRect().top
        + parseFloat(page.ownerDocument.defaultView.getComputedStyle(page).paddingBottom);
    if (hadContent && usedHeight > pageHeight + 1) {
      for (const element of added.reverse()) {
        let parent = element.parentNode;
        element.remove();
        while (parent !== body && !parent.hasChildNodes()) {
          const empty = parent;
          parent = empty.parentNode;
          empty.remove();
        }
      }
      addPage();
      for (const [path, element] of parts) append(path, element);
    }
  };

  const placeBlocks = blocks => {
    for (const block of blocks) {
      if (!block.matches('.cv-section')) {
        place([[[], block]]);
        continue;
      }
      if (!columns) {
        const probe = node('div', undefined, 'preview-page');
        const probeBody = node('div', undefined, 'preview-page-content');
        probeBody.append(block.cloneNode(true));
        probe.append(probeBody);
        paper.append(probe);
        const fits = probe.offsetHeight <= probe.clientWidth * 297 / 210 + 1;
        probe.remove();
        if (fits) {
          place([[[], block]]);
          continue;
        }
      }
      let pending = [[[block], block.firstElementChild]];
      for (const entry of Array.from(block.children).slice(1)) {
        for (const child of entry.children) {
          const path = [block, entry];
          if (child.matches('div.cv-line') && child.nextElementSibling) {
            pending.push([path, child]);
            continue;
          }
          for (const part of child.matches('ul') ? child.children : [child]) {
            const partPath = part === child ? path : [...path, child];
            const nested = part.lastElementChild?.matches('.cv-sub-bullets') ? part.lastElementChild : null;
            if (nested?.children.length) {
              const [label] = part.children;
              const rootPath = [...partPath, part];
              const childPath = [...rootPath, nested];
              const [first, ...rest] = nested.children;
              place([...pending, [rootPath, label], [childPath, first]]);
              for (const item of rest) place([[childPath, item]]);
            } else {
              place([...pending, [partPath, part]]);
            }
            pending = [];
          }
        }
      }
    }
  };

  paper.replaceChildren();
  addPage();
  const blocks = Array.from(content.children);
  if (!columns) {
    placeBlocks(blocks);
    return;
  }

  const [head, summary, ...sections] = blocks;
  placeBlocks([head, summary]);
  const firstSectionPage = pageIndex;
  for (lane = 0; lane < 2; lane++) {
    const sectionsInColumn = sections.filter((_, index) => index % 2 === lane);
    if (!sectionsInColumn.length) continue;
    pageIndex = firstSectionPage - 1;
    addPage();
    placeBlocks(sectionsInColumn);
  }
}

function setPageCount(pages) {
  $('page-count').textContent = pages + (language() === 'vi'
    ? ' trang A4' + (pages > 2 ? ' · CV dài hơn 2 trang' : '')
    : ' A4 ' + (pages === 1 ? 'page' : 'pages') + (pages > 2 ? ' · Resume exceeds 2 pages' : ''));
}

function renderPreview(cv, original = Boolean(cv?.sourcePDF) && (originalPreviews.has(cv) || (!cv.pdfLayout && !editablePreviews.has(cv))), paginate = true) {
  reflowPreview = undefined;
  displayedCV = cv;
  displayingOriginalPDF = original;
  const paper = $('paper');
  paper.classList.toggle('paginated-paper', Boolean(cv) && !original && paginate);

  const controls = $('preview-controls');
  controls.replaceChildren();
  const zoomOut = button('−', () => setPreviewScale(previewScale - 0.1));
  zoomOut.setAttribute('aria-label', translate('Thu nhỏ bản xem trước'));
  const zoomFit = button('Vừa', () => setPreviewScale(1));
  zoomFit.setAttribute('aria-label', translate('Vừa chiều rộng'));
  const zoomIn = button('+', () => setPreviewScale(previewScale + 0.1));
  zoomIn.setAttribute('aria-label', translate('Phóng to bản xem trước'));
  zoomOut.disabled = previewScale <= 0.6;
  zoomIn.disabled = previewScale >= 1.1;
  const zoom = node('div', undefined, 'preview-zoom');
  zoom.append(zoomOut, zoomFit, zoomIn);
  controls.append(zoom);
  applyPreviewScale();
  paper.classList.toggle('pdf-paper', original);
  applyAppearance(paper, cv);
  $('page-count').textContent = '';
  if (!cv) {
    paper.replaceChildren(node('p', 'Tạo hoặc nhập CV để xem trước.', 'muted'));
    return;
  }
  if (cv.sourcePDF) {
    controls.append(button(original ? 'Bản chỉnh sửa' : 'PDF gốc', () => {
      if (original) {
        originalPreviews.delete(cv);
        editablePreviews.add(cv);
      } else {
        originalPreviews.add(cv);
      }
      renderPreview(cv);
    }));
  }
  if (original) {
    const download = node('a', 'Tải PDF gốc');
    download.href = cv.sourcePDF;
    download.download = (cv.name || 'CV') + '.pdf';
    controls.append(download);
    const pages = node('div');
    paper.replaceChildren(pages);
    renderPDF(cv.sourcePDF, pages).catch(() => {
      pages.replaceChildren(node('p', 'Không thể hiển thị PDF. Bạn có thể tải PDF gốc để xem.'));
    });
    return;
  }
  const head = node('div', undefined, 'cv-head');
  const contact = node('div', undefined, 'contacts');
  inline(contact, cv.contacts);
  head.append(Object.assign(node('h1'), { textContent: [cv.name, cv.role].filter(Boolean).join(' - ') || translate('Họ tên') }), contact);
  const summary = node('p', undefined, 'summary');
  inline(summary, cv.summary);
  const content = node('div');
  content.append(head, summary);
  for (const section of visibleSections(cv)) {
    const entries = section.entries;
    const block = node('section', undefined, 'cv-section');
    block.append(Object.assign(node('h2'), { textContent: section.title }));
    for (const entry of entries) {
      const item = node('div', undefined, 'cv-entry');
      block.append(item);
      const compactLanguage = isLanguageSection(section) && !entry.organization && !entry.location;
      if (compactLanguage && (entry.title || entry.date)) {
        const line = node('p');
        const name = node('strong');
        inline(name, entry.title);
        line.append(name);
        if (entry.date) {
          if (entry.title) line.append(' (');
          inline(line, entry.date);
          if (entry.title) line.append(')');
        }
        item.append(line);
      }
      const rows = compactLanguage ? [] : [[entry.title, entry.date], [entry.organization, entry.location]];
      for (const [left, right] of rows) {
        if (!left && !right) continue;
        const row = node('div', undefined, 'cv-line');
        const label = node('strong');
        inline(label, left);
        const value = node('span');
        if (cv.pdfLayout) inline(value, right);
        else value.textContent = right;
        row.append(label, value);
        item.append(row);
      }
      for (const line of entryDetailLines(entry)) {
        const paragraph = node('p', undefined, 'item-text');
        inline(paragraph, line);
        item.append(paragraph);
      }
      let list;
      let previousRoot;
      const parents = new Map(validBulletParents(entry.body, entry.bulletParents));
      for (const [lineIndex, line] of bodyLines(entry.body).entries()) {
        const bullet = bulletContent(line);
        if (bullet !== null) {
          if (!list) {
            list = node('ul');
            item.append(list);
          }
          const row = node('li');
          const label = node('span', undefined, 'cv-bullet-text');
          inline(label, bullet);
          row.append(label);
          if (parents.has(lineIndex)) {
            if (!previousRoot.sublist) {
              previousRoot.sublist = node('ul', undefined, 'cv-sub-bullets');
              previousRoot.row.append(previousRoot.sublist);
            }
            previousRoot.sublist.append(row);
          } else {
            list.append(row);
            previousRoot = { row };
          }
          continue;
        }
        list = null;
        previousRoot = undefined;
        if (!line.trim()) continue;
        const paragraph = node('p', undefined, 'item-text');
        const content = line.trimStart();
        const tab = cv.pdfLayout ? content.indexOf('\t') : -1;
        if (tab >= 0) {
          paragraph.classList.add('cv-line', 'pdf-body-line');
          const left = node('span');
          const right = node('span');
          inline(left, content.slice(0, tab).trim());
          inline(right, content.slice(tab + 1));
          paragraph.append(left, right);
        } else {
          inline(paragraph, content);
        }
        item.append(paragraph);
      }
    }
    content.append(block);
  }
  if (paginate) {
    reflowPreview = () => {
      if (!paper.clientWidth) return;
      paginatePreview(paper, content);
      const pages = paper.childElementCount;
      setPageCount(pages);
    };
    reflowPreview();
  } else {
    paper.replaceChildren(...content.children);
  }
}

function setPreviewScale(scale) {
  previewScale = Math.min(1.1, Math.max(0.6, Math.round(scale * 10) / 10));
  applyPreviewScale();
  requestAnimationFrame(() => reflowPreview?.());
}

function applyPreviewScale() {
  const preview = $('preview-panel');
  const style = getComputedStyle(preview);
  const available = preview.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  $('paper').style.setProperty('--preview-width', (Math.max(240, Math.min(794, available)) * previewScale) + 'px');
}

function refreshEdit(openSections) {
  editablePreviews.add(active().draft);
  originalPreviews.delete(active().draft);
  refresh(openSections);
}

function refresh(openSections) {
  checkpoint();
  persist();
  render(openSections);
}

function render(openSections) {
  renderEditor(openSections);
  renderPreview(active()?.draft);
}

function addDocument(doc) {
  state.documents.push(repairDocumentAppearance(doc));
  state.active = doc.id;
  refresh();
}

function showDialogError(message) {
  const body = $('dialog-body');
  let error = $('dialog-feedback');
  if (!error) {
    error = node('p', '', 'error');
    error.id = 'dialog-feedback';
    error.setAttribute('role', 'alert');
    body.append(error);
  }
  error.textContent = translate(message);
}

function reportImportFailure(message) {
  if ($('dialog').open) showDialogError(message);
  else showDialog('Không thể nhập tệp', node('p', message));
  status(message, true);
}

function showDialog(title, ...content) {
  const dialog = $('dialog');
  const wide = ['So sánh với bản nháp', 'Rà soát CV nhập', 'Lịch sử phiên bản', 'Xuất PDF', 'Xem trước phạm vi chia sẻ'];
  const small = ['Lưu phiên bản', 'Chọn loại mục', 'Không thể nhập tệp', 'Đo lường'];
  dialog.dataset.size = wide.includes(title) ? 'wide' : small.includes(title) ? 'small' : 'medium';
  const heading = node('h2', title);
  heading.id = 'dialog-title';
  $('dialog-body').replaceChildren(heading, ...content, button('Đóng', () => $('dialog').close()));
  if (!dialog.open) dialog.showModal();
  showWorkspaceActivity();
}

$('dialog').addEventListener('close', showWorkspaceActivity);

const splitStorageKey = 'cv-studio-split';
const workspace = $('workspace');
const splitter = $('workspace-divider');
const focusEditor = $('focus-editor');
let splitRatio = 0.55;
try {
  const saved = Number(localStorage.getItem(splitStorageKey));
  if (saved >= 0.35 && saved <= 0.75) splitRatio = saved;
} catch {}

function splitBounds() {
  const width = workspace.getBoundingClientRect().width;
  return { width, min: 520, max: Math.floor(Math.max(520, Math.min(760, width - 531))) };
}

function applySplit(width) {
  const bounds = splitBounds();
  const next = Math.round(Math.min(bounds.max, Math.max(bounds.min, width)));
  workspace.style.setProperty('--editor-width', next + 'px');
  splitter.setAttribute('aria-valuemin', String(bounds.min));
  splitter.setAttribute('aria-valuemax', String(bounds.max));
  splitter.setAttribute('aria-valuenow', String(next));
  return next;
}

function restoreSplit() {
  if (innerWidth < 1120) return;
  const bounds = splitBounds();
  applySplit(Math.min(bounds.max, Math.max(bounds.min, splitRatio * bounds.width)));
}

function refitPreview() {
  requestAnimationFrame(() => {
    if (displayedCV && innerWidth >= 1120 && workspace.dataset.mode !== 'editor') {
      renderPreview(displayedCV, displayingOriginalPDF);
    }
  });
}

splitter.addEventListener('pointerdown', event => {
  if (innerWidth < 1120) return;
  splitter.setPointerCapture(event.pointerId);
  const move = moveEvent => {
    const width = applySplit(moveEvent.clientX - workspace.getBoundingClientRect().left);
    splitRatio = width / workspace.getBoundingClientRect().width;
  };
  const finish = () => {
    splitter.removeEventListener('pointermove', move);
    splitter.removeEventListener('pointerup', finish);
    splitter.removeEventListener('pointercancel', finish);
    try { localStorage.setItem(splitStorageKey, String(splitRatio)); } catch {}
    refitPreview();
  };
  splitter.addEventListener('pointermove', move);
  splitter.addEventListener('pointerup', finish);
  splitter.addEventListener('pointercancel', finish);
});
splitter.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const bounds = splitBounds();
  const current = parseFloat(workspace.style.getPropertyValue('--editor-width')) || splitRatio * bounds.width;
  const next = event.key === 'Home' ? bounds.min : event.key === 'End' ? bounds.max
    : current + (event.key === 'ArrowLeft' ? -24 : 24);
  const width = applySplit(next);
  splitRatio = width / bounds.width;
  try { localStorage.setItem(splitStorageKey, String(splitRatio)); } catch {}
  refitPreview();
});

focusEditor.addEventListener('click', () => {
  const focused = workspace.dataset.mode === 'editor';
  if (focused) delete workspace.dataset.mode;
  else workspace.dataset.mode = 'editor';
  focusEditor.setAttribute('aria-pressed', String(!focused));
  refitPreview();
});
addEventListener('resize', restoreSplit);
restoreSplit();

const menuButton = $('mobile-menu');
const menuPanel = $('mobile-menu-panel');
const menuBackdrop = $('mobile-menu-backdrop');
function setMobileMenu(open) {
  menuPanel.hidden = !open;
  menuBackdrop.hidden = !open;
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', translate(open ? 'Đóng menu' : 'Mở menu'));
  if (open) $('mobile-menu-close').focus();
  else if (document.activeElement !== menuButton) menuButton.focus();
  document.body.style.overflow = open ? 'hidden' : '';
}
menuButton.addEventListener('click', () => setMobileMenu(true));
$('mobile-menu-close').addEventListener('click', () => setMobileMenu(false));
menuBackdrop.addEventListener('click', () => setMobileMenu(false));
menuPanel.addEventListener('click', event => {
  if (event.target.closest('a, button:not(#mobile-menu-close)')) setMobileMenu(false);
});
addEventListener('keydown', event => {
  if (event.key === 'Escape' && !menuPanel.hidden) setMobileMenu(false);
});

const actionLocations = {
  document: ['new', 'duplicate', 'delete'],
  file: ['import', 'export-json', 'backup', 'save', 'history', 'export'],
  tools: ['analyze', 'job', 'share', 'metrics'],
  edit: ['undo', 'redo'],
};
const mobileActionTargets = {
  document: 'mobile-doc-actions',
  file: 'mobile-file-actions',
  tools: 'mobile-tool-actions',
  edit: 'mobile-edit-actions',
};
const desktopActionTargets = {
  document: 'desktop-doc-actions',
  file: 'desktop-file-actions',
  tools: 'desktop-tool-actions',
  edit: 'desktop-edit-actions',
};
const mobileQuery = matchMedia('(max-width: 800px)');

function syncActionPlacement() {
  const mobile = mobileQuery.matches;
  if (mobile) {
    for (const id of ['save', 'export']) $('header-primary-actions').append($(id));
    for (const [group, ids] of Object.entries(actionLocations)) {
      const target = $(mobileActionTargets[group]);
      for (const id of ids) {
        if (id === 'save' || id === 'export') continue;
        target.append($(id));
      }
    }
  } else {
    if (!menuPanel.hidden) setMobileMenu(false);
    for (const [group, ids] of Object.entries(actionLocations)) {
      const target = $(desktopActionTargets[group]);
      for (const id of ids) target.append($(id));
    }
  }
}

function addActionIcons() {
  const paths = {
    new: ['M12 5v14', 'M5 12h14'],
    duplicate: ['M8 8h11v11H8z', 'M5 16H4V4h12v1'],
    delete: ['M4 7h16', 'M9 7V4h6v3', 'M7 7l1 13h8l1-13'],
    import: ['M12 3v12', 'M7 10l5 5 5-5', 'M4 20h16'],
    'export-json': ['M6 3h8l4 4v14H6z', 'M12 8v8', 'M9 13l3 3 3-3'],
    backup: ['M4 4h16v6H4z', 'M6 10v10h12V10', 'M9 14h6'],
    save: ['M5 3h12l2 2v16H5z', 'M8 3v6h8V3', 'M8 15h8'],
    history: ['M4 12a8 8 0 1 0 2-5.3', 'M4 4v5h5', 'M12 8v5l3 2'],
    export: ['M12 3v12', 'M8 7l4-4 4 4', 'M4 14v7h16v-7'],
    analyze: ['M12 3l1.4 4.6L18 9l-4.6 1.4L12 15l-1.4-4.6L6 9l4.6-1.4z', 'M5 17l.7 2.3L8 20l-2.3.7L5 23l-.7-2.3L2 20l2.3-.7z'],
    job: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6'],
    share: ['M8 12l8-6', 'M8 12l8 6', 'M6 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', 'M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6', 'M18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6'],
    metrics: ['M3 12h4l2-6 4 12 2-6h6'],
    undo: ['M9 7L4 12l5 5', 'M5 12h9a5 5 0 0 1 0 10'],
    redo: ['M15 7l5 5-5 5', 'M19 12h-9a5 5 0 0 0 0 10'],
  };
  for (const [id, segments] of Object.entries(paths)) {
    const control = $(id);
    control.classList.add('action-with-icon');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('action-icon');
    for (const segment of segments) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', segment);
      svg.append(path);
    }
    control.prepend(svg);
  }
}

addActionIcons();
syncActionPlacement();
mobileQuery.addEventListener('change', syncActionPlacement);

function exportPDF(cv) {
  $('dialog').close();
  track('export');
  const filename = (active().label.trim() || 'CV').replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '-').replace(/[. ]+$/u, '') || 'CV';
  const frame = node('iframe', undefined, 'print-frame');
  frame.title = 'Bản in CV';
  frame.tabIndex = -1;
  renderPreview(cv, false, false);
  const paper = $('paper').cloneNode(true);
  const content = node('div');
  content.append(...paper.children);
  paper.classList.add('paginated-paper');
  renderPreview(active()?.draft);

  frame.addEventListener('load', () => {
    const originalTitle = document.title;
    frame.contentDocument.title = filename;
    frame.contentDocument.querySelector('main').append(paper);
    paginatePreview(paper, content);
    frame.contentWindow.addEventListener('afterprint', () => {
      document.title = originalTitle;
      frame.remove();
    }, { once: true });
    // Chrome uses the top-level title to suggest the PDF filename.
    document.title = filename;
    frame.contentWindow.print();
  }, { once: true });
  frame.srcdoc = '<!doctype html><html lang="vi"><head><meta charset="utf-8">' +
    '<link rel="stylesheet" href="style.css"><title></title></head><body>' +
    '<main class="print-layout"></main></body></html>';
  document.body.append(frame);
}

function versionForm(title, onSave, target = active(), cv = target.draft, pdfImport = false) {
  const form = node('form');
  const label = node('label', 'Số phiên bản');
  const number = node('input');
  number.required = true;
  number.maxLength = 60;
  number.placeholder = translate('Ví dụ v4.7.0');
  number.value = suggestVersion(target.versions);
  label.append(number);
  const noteLabel = node('label', 'Ghi chú');
  const note = node('input');
  noteLabel.append(note);
  const error = node('p', '', 'error');
  error.setAttribute('role', 'alert');
  const save = node('button', title, 'primary');
  save.type = 'submit';
  const unchanged = matchesLatestVersion(target, cv);
  save.formNoValidate = unchanged;
  form.append(label, noteLabel, error, save);
  const suggested = number.value;
  form.addEventListener('input', () => {
    form.toggleAttribute('data-version-dirty', number.value !== suggested || note.value !== '');
    showWorkspaceActivity();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!state.documents.includes(target)) {
      error.textContent = translate('CV đích không còn khả dụng. Nội dung đã nhập vẫn ở đây; hãy sao chép trước khi đóng.');
      return;
    }
    if (unchanged && !window.confirm('Nội dung giống phiên bản lưu gần nhất. Bạn có muốn tạo phiên bản mới không?')) {
      $('dialog').close();
      return;
    }
    if (save.disabled) return;
    save.disabled = true;
    if (pdfImport) number.disabled = note.disabled = true;
    try {
      const label = number.value;
      const memo = note.value.trim();
      if (pdfImport) {
        let validationError;
        const outcome = await withWorkspaceLock('import', () => {
          if (!form.isConnected || !$('dialog').open || active() !== target) return 'cancelled';
          try {
            return commitImportedVersion(state, target, label, memo, cv, writeLocked);
          } catch (error) {
            validationError = error;
            return 'invalid';
          }
        });
        if (validationError) throw validationError;
        if (!form.isConnected || !$('dialog').open) return;
        if (outcome !== 'saved') {
          error.textContent = translate(pdfImportFailure(outcome));
          return;
        }
      }
      const version = pdfImport ? target.versions[0] : saveVersion(target, label, memo, cv);
      $('dialog').close();
      onSave(version);
    } catch (failure) {
      error.textContent = failure.message;
    } finally {
      if (pdfImport) number.disabled = note.disabled = false;
      save.disabled = false;
    }
  });
  return form;
}

function showVersions(print = false) {
  const doc = active();
  const versions = doc.versions.map(version => {
    const item = node('div', undefined, 'entry');
    const date = new Intl.DateTimeFormat(language(), { dateStyle: 'medium' }).format(new Date(version.date));
    item.append(node('strong', version.label), node('p', [date, version.note].filter(Boolean).join(' · '), 'muted'));
    const actions = node('div', undefined, 'actions');
    if (!print) actions.append(button('Xem', () => {
      $('dialog').close();
      tab-preview.click();
      renderPreview(version.cv);
      status('Đang xem ' + version.label);
      $('status').append(' ', button('Về bản nháp', () => {
        renderPreview(doc.draft);
        persist();
      }));
    }), button('So sánh', () => showDialog('So sánh với bản nháp', compareCV(version.cv, doc.draft), button('Về lịch sử', () => showVersions()))), button('Khôi phục', () => {
      const restore = () => {
        if (!state.documents.includes(doc)) {
          showDialogError('Không thể khôi phục vì CV đích không còn khả dụng.');
          return;
        }
        doc.draft = structuredClone(version.cv);
        $('dialog').close();
        refresh();
      };
      const current = JSON.stringify(doc.draft);
      if (doc.versions.some(saved => JSON.stringify(saved.cv) === current)) restore();
      else showDialog('Bản nháp có thay đổi',
        versionForm('Lưu bản nháp rồi khôi phục', restore, doc),
        button('Khôi phục ngay', restore));
    }));
    actions.append(button('Xuất PDF', () => exportPDF(version.cv)));
    item.append(actions);
    return item;
  });
  showDialog(print ? 'Xuất PDF' : 'Lịch sử phiên bản',
    ...(print ? [node('p', 'Chọn “Lưu dưới dạng PDF” trong hộp thoại in và tắt đầu trang, chân trang nếu đang bật.', 'muted'),
      button('Tải PDF bản nháp', () => exportPDF(doc.draft), true),
      versionForm('Lưu phiên bản và xuất PDF', version => { checkpoint(); persist(); exportPDF(version.cv); })] : []),
    ...(versions.length ? versions : [node('p', 'Chưa có phiên bản đã lưu.', 'muted')]));
}

async function loadPDF(data, fontExtraProperties = false) {
  const pdfjs = await import('./vendor/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.mjs', import.meta.url).href;
  return pdfjs.getDocument({ data, isEvalSupported: false, fontExtraProperties });
}

async function renderPDF(source, container) {
  const task = await loadPDF(await (await fetch(source)).arrayBuffer());
  try {
    const pdf = await task.promise;
    if (container.isConnected) setPageCount(pdf.numPages);
    for (let number = 1; number <= pdf.numPages && container.isConnected; number++) {
      const page = await pdf.getPage(number);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = node('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Trang ' + number);
      await page.render({ canvas, viewport }).promise;
      container.append(canvas);
    }
  } finally {
    await task.destroy();
  }
}

function readPDFSource(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve('data:application/pdf;base64,' + reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function pdfText(file) {
  const task = await loadPDF(await file.arrayBuffer(), true);
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      pages.push(await extractPDFPage(page));
    }
    return pages.join('\n');
  } finally {
    await task.destroy();
  }
}

function pdfImportFailure(outcome) {
  if (outcome === 'conflict') return conflictMessage;
  if (outcome === 'cancelled') return 'CV dùng để nhập phiên bản đã thay đổi. Văn bản vẫn ở đây; hãy chọn tạo CV riêng từ tệp.';
  return 'Không lưu được PDF gốc. CV hiện có không đổi. Hãy giữ tệp PDF và thử lại sau khi có đủ dung lượng.';
}

function completePDFImport() {
  checkpoint();
  render();
  showSaveStatus('saved');
}

function reviewImport(file, text, sourcePDF, isPDF = false) {
  if (!text.trim() && !sourcePDF) throw new Error('Không tìm thấy văn bản trong tệp.');
  const importedCV = () => {
    const cv = fromText(source, isPDF && Boolean(source.trim()));
    if (sourcePDF) cv.sourcePDF = sourcePDF;
    return cv;
  };
  let source = text;
  const title = file.name.replace(/\.[^.]+$/u, '');
  const target = active();
  const review = field('Rà soát văn bản trích xuất', source, value => { source = value; }, true);
  const reviewText = review.querySelector('textarea');
  reviewText.rows = 9;
  const create = button('Tạo CV riêng từ tệp', async () => {
    if (create.disabled) return;
    const doc = createDocument(title, importedCV());
    if (!isPDF) {
      $('dialog').close();
      addDocument(doc);
      return;
    }
    create.disabled = reviewText.disabled = true;
    try {
      const outcome = await withWorkspaceLock('import', () => {
        if (!create.isConnected || !$('dialog').open) return 'cancelled';
        let result = 'unavailable';
        const next = commitBackupImport(state, [repairDocumentAppearance(doc)], candidate => {
          result = writeLocked(candidate);
          return result === 'saved';
        });
        if (next) state = next;
        return result;
      });
      if (!create.isConnected || !$('dialog').open) return;
      if (outcome !== 'saved') {
        showDialogError(pdfImportFailure(outcome));
        return;
      }
      $('dialog').close();
      completePDFImport();
    } finally {
      create.disabled = reviewText.disabled = false;
    }
  }, true);
  showDialog('Rà soát CV nhập',
    node('p', isPDF
      ? (text.trim() ? 'Rà soát dấu đầu dòng, chữ đậm và liên kết trước khi lưu thành CV Studio.'
        : 'Ứng dụng giữ bố cục PDF gốc. Tệp này cần OCR để trích văn bản có thể chỉnh sửa.')
      : 'Kiểm tra tiêu đề mục, xuống dòng và ngày tháng. Bạn có thể sắp xếp lại các trường sau khi nhập.', 'muted'),
    review,
    create,
    ...(target ? [button('Thêm phiên bản vào CV đang mở', () => {
      if (create.disabled) return;
      if (active() !== target || !state.documents.includes(target)) {
        showDialogError('CV dùng để nhập phiên bản đã thay đổi. Văn bản vẫn ở đây; hãy chọn tạo CV riêng từ tệp.');
        return;
      }
      showDialog('Đặt số cho phiên bản nhập', versionForm('Lưu phiên bản nhập', isPDF ? completePDFImport : () => refresh(), target, importedCV(), isPDF));
    })] : []));
}

$('documents').addEventListener('change', event => { state.active = event.target.value; refresh(); });
$('new').onclick = () => { track('create'); addDocument(createDocument('CV mới')); };
$('duplicate').onclick = () => addDocument(createDocument((active().label || 'CV') + ' (bản sao)', active().draft, active().versions));
$('delete').onclick = async () => {
  const doc = active();
  const scope = translate('Thao tác này chỉ xóa trong bản hiện tại. Nếu từng dùng bản cũ, bản sao ở đó không bị xóa.');
  if (!confirm('Xóa “' + (doc.label || 'CV chưa đặt tên') + '” và tất cả phiên bản đã lưu?\n\n' + scope)) return;
  const confirmedDocument = JSON.stringify(doc);
  const notice = $('workspace-delete-notice');
  notice.hidden = true;
  notice.textContent = '';
  const outcome = await withWorkspaceLock('delete', () => {
    const index = state.documents.indexOf(doc);
    if (index < 0 || JSON.stringify(doc) !== confirmedDocument) return 'cancelled';
    const documents = state.documents.filter(item => item !== doc);
    const next = { documents, active: active() === doc
      ? (documents[index] ?? documents[index - 1])?.id ?? null : state.active };
    const result = writeLocked(next);
    if (result === 'saved') {
      state = next;
      checkpoint();
      render();
      (active() ? $('documents') : $('new')).focus();
    }
    return result;
  });
  if (outcome === 'saved') status('Đã xóa CV');
  else if (outcome === 'cancelled') {
    notice.textContent = translate('Chưa xóa CV vì CV hoặc danh sách đã thay đổi. Hãy xác nhận lại nếu vẫn muốn xóa.');
    notice.hidden = false;
  } else showSaveStatus(outcome);
};
$('history').onclick = () => showVersions();
$('export').onclick = () => {
  const doc = active();
  if (matchesLatestVersion(doc)) exportPDF(doc.draft);
  else showVersions(true);
};
$('save').onclick = () => showDialog('Lưu phiên bản', versionForm('Lưu phiên bản', () => { checkpoint(); persist(); }));
$('add-section').onclick = () => {
  const target = active();
  const choices = node('div', undefined, 'actions');
  for (const title of ['Kinh nghiệm', 'Học vấn', 'Kỹ năng', 'Dự án', 'Chứng chỉ', 'Ngoại ngữ', 'Mục tùy chỉnh']) {
    choices.append(button(title, () => {
      if (!target || active() !== target || !state.documents.includes(target)) {
        showDialogError('CV đang mở đã thay đổi. Hãy mở lại Thêm mục trên CV muốn chỉnh.');
        return;
      }
      const sections = target.draft.sections;
      sections.push({ title, hidden: false, entries: [emptyEntry()] });
      $('dialog').close();
      refreshEdit([sections.length - 1]);
      $('fields').lastElementChild.querySelector('input').focus();
    }));
  }
  showDialog('Chọn loại mục', choices);
};
function downloadBackup(scope) {
  const exportData = createWorkspaceExport(state, scope, unreadableWorkspace, persistedSnapshot);
  if (!exportData) return;
  const blob = new Blob([exportData.json], { type: 'application/json' });
  const rawRecovery = scope === 'raw';
  const { filename, recoveryOnly } = rawRecovery
    ? { filename: 'cv-studio-workspace-raw-recovery.json', recoveryOnly: false }
    : planBackupDownload(scope, blob.size);
  const url = URL.createObjectURL(blob);
  const link = node('a');
  link.href = url;
  link.download = filename;
  link.click();
  if (rawRecovery) {
    status('Đã tải bản khôi phục thô. Không thể nhập trực tiếp tệp này.', true);
  } else if (recoveryOnly) {
    status('Tệp khôi phục giữ đầy đủ dữ liệu nhưng vượt 24 MB và không thể nhập trực tiếp.', true);
  } else if (unreadableWorkspace) {
    status('Đã xuất nội dung trong phiên này, không gồm dữ liệu cũ chưa đọc được.', true);
  }
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('workspace-raw-recovery').hidden = !unreadableWorkspace;
$('download-raw-recovery').hidden = typeof persistedSnapshot !== 'string';
$('download-raw-recovery').onclick = () => downloadBackup('raw');
$('backup').onclick = () => downloadBackup('all');
$('export-json').onclick = () => downloadBackup('active');
$('import').onclick = () => $('file').click();
$('file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (!canImportFileSize(file.size)) throw new Error('Chọn tệp không quá 24 MB.');
    if (/\.json$/iu.test(file.name)) {
      let raw;
      try {
        raw = parseBackupJSON(await file.text());
      } catch (failure) {
        if (failure instanceof SyntaxError) throw new Error('Tệp sao lưu CV Studio không hợp lệ.');
        throw failure;
      }
      const documents = raw.map(doc => repairDocumentAppearance(createDocument(doc.label, doc.draft, doc.versions)));
      const outcome = await withWorkspaceLock('import', () => {
        let result = 'unavailable';
        const next = commitBackupImport(state, documents, candidate => {
          result = writeLocked(candidate);
          return result === 'saved';
        });
        if (next) {
          state = next;
          checkpoint();
          render();
        }
        return result;
      });
      if (outcome !== 'saved') throw new Error(outcome === 'conflict'
        ? conflictMessage : 'Không thể lưu bản nhập. Các CV hiện có không thay đổi.');
      status('Đã nhập thành bản sao. Các CV cũ được giữ nguyên.');
    } else {
      const isPDF = /\.pdf$/iu.test(file.name);
      status('Đang đọc tệp…');
      if (isPDF) {
        const text = await pdfText(file);
        reviewImport(file, text, await readPDFSource(file), true);
      } else {
        reviewImport(file, await file.text());
      }
      status('Đã đọc tệp. Nội dung sẵn sàng để rà soát.');
    }
  } catch (failure) {
    reportImportFailure(failure.message);
  }
};

$('undo').onclick = () => travel(undo, redo);
$('redo').onclick = () => travel(redo, undo);
updateHistoryButtons();
setLanguage(language());
installExtras({ active, addDocument, showDialog, render,
  currentPreview: () => ({ cv: displayedCV, original: displayingOriginalPDF }),
});
refresh();
