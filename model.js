import { hasPrivatePDFIndex, normalizeLegacyBulletParents } from './workspace-storage.js';
import { validBulletParents } from './bullets.js';
import { translate } from './translations.js';

export const BACKUP_FORMAT = 'cv-studio-v1';
export const BACKUP_MAX_BYTES = 24 * 1024 * 1024;

export const emptyEntry = () => ({ title: '', date: '', organization: '', location: '', body: '' });
export const emptyCV = () => ({
  name: '', role: '', contacts: '', summary: '',
  sections: ['Work Experience', 'Projects', 'Skills', 'Certifications', 'Education', 'Languages']
    .map(title => ({ title, hidden: false, entries: [] })),
});

export const isLanguageSection = section => section.kind === 'languages'
  || (!Object.hasOwn(sectionTitles, section.kind) && /^(languages?|ngo\u1ea1i ng\u1eef|ng\u00f4n ng\u1eef)$/iu.test(section.title.trim()));

const sectionTitles = {
  skills: /^(skills|technical skills|kỹ năng)$/iu,
  certifications: /^(certifications|certificates|chứng chỉ)$/iu,
  projects: /^(projects|dự án)$/iu,
  experience: /^(work experience|experience|professional experience|kinh nghiệm|kinh nghiệm làm việc)$/iu,
  education: /^(education|học vấn)$/iu,
};

export function sectionKind(section) {
  if (isLanguageSection(section)) return 'languages';
  if (Object.hasOwn(sectionTitles, section.kind)) return section.kind;
  return Object.keys(sectionTitles).find(kind => sectionTitles[kind].test(section.title.trim()));
}

export const entryDetails = {
  expires: 'Ngày hết hạn',
  credentialId: 'Mã chứng chỉ',
  credentialUrl: 'Link xác thực',
  projectRole: 'Vai trò trong dự án',
  technologies: 'Công nghệ sử dụng',
  projectUrl: 'Link demo / mã nguồn',
  fieldOfStudy: 'Ngành học',
};

export const sectionDetailKeys = {
  certifications: ['expires', 'credentialId', 'credentialUrl'],
  projects: ['projectRole', 'technologies', 'projectUrl'],
  education: ['fieldOfStudy'],
};

export function entryDetailLines(entry) {
  return Object.entries(entryDetails).flatMap(([key, label]) =>
    entry[key]?.trim() ? [translate(label) + ': ' + entry[key]] : []);
}

function repairLanguages(cv) {
  for (const section of cv.sections.filter(isLanguageSection)) {
    section.entries = section.entries.flatMap(entry => {
      if (!entry.body.trim() || entry.bulletParents?.length || entry.title || entry.date || entry.organization || entry.location
        || Object.keys(entryDetails).some(key => entry[key])) return [entry];
      const parts = entry.body.trim().split(/\s*[\u2022\u25cf]\s*|\r?\n/u);
      const rows = parts.map(part => /^(?:-\s+)?\*\*([^*\n]+)\*\*\s*\(([^()\n]+)\)$/u.exec(part.trim()));
      if (rows.some(row => !row)) return [entry];
      return rows.map(([, title, proficiency]) => ({ ...emptyEntry(), title: title.trim(), date: proficiency.trim() }));
    });
  }
  return cv;
}

export function repairDocumentLanguages(document) {
  repairLanguages(document.draft);
  document.versions.forEach(version => repairLanguages(version.cv));
  return document;
}

// A fresh projection of exactly the editable fields rendered in the CV.
export function visibleSections(cv) {
  const entryKeys = Object.keys(emptyEntry());
  const detailKeys = Object.keys(entryDetails);
  return cv.sections.filter(section => !section.hidden).flatMap(section => {
    const entries = section.entries.map(entry => {
      const projected = Object.fromEntries([...entryKeys, ...detailKeys.filter(key => key in entry)].map(key => [key, entry[key]]));
      const parents = validBulletParents(entry.body, entry.bulletParents);
      if (parents.length) projected.bulletParents = parents;
      return projected;
    })
      .filter(entry => Object.values(entry).some(value => typeof value === 'string' && value.trim()));
    if (!entries.length) return [];
    const visible = { title: section.title, hidden: false, entries };
    if (section.kind === 'languages' || Object.hasOwn(sectionTitles, section.kind)) visible.kind = section.kind;
    return [visible];
  });
}

export function createDocument(label, draft = emptyCV(), versions = []) {
  return repairDocumentLanguages({ id: crypto.randomUUID(), label, draft: structuredClone(draft), versions: structuredClone(versions) });
}

export function matchesLatestVersion(document, cv = document.draft) {
  const latest = document.versions[0];
  if (!latest) return false;
  const sortKeys = (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
    : value;
  return JSON.stringify(cv, sortKeys) === JSON.stringify(latest.cv, sortKeys);
}

export function saveVersion(document, label, note, draft = document.draft) {
  label = label.trim();
  if (!label || label.length > 60) throw new Error('Nhập số phiên bản từ 1 đến 60 ký tự.');
  if (document.versions.some(version => version.label.toLowerCase() === label.toLowerCase())) {
    throw new Error('Số phiên bản này đã có trong CV đang mở.');
  }
  const version = { label, note, date: new Date().toISOString(), cv: structuredClone(draft) };
  document.versions.unshift(version);
  return version;
}

export function suggestVersion(versions) {
  if (!versions.length) return '';
  const match = /^(.*?)(\d+)$/u.exec(versions[0].label);
  if (!match) return '';
  let number = BigInt(match[2]);
  let suggestion;
  do {
    suggestion = match[1] + String(++number).padStart(match[2].length, '0');
  } while (versions.some(version => version.label.toLowerCase() === suggestion.toLowerCase()));
  return suggestion;
}

const hasStrings = (object, keys) => object && keys.every(key => typeof object[key] === 'string');

export function isCV(cv) {
  return !hasPrivatePDFIndex(cv) && hasStrings(cv, ['name', 'role', 'contacts', 'summary']) && (cv.sourcePDF === undefined || (typeof cv.sourcePDF === 'string'
      && cv.sourcePDF.startsWith('data:application/pdf;base64,'))) && Array.isArray(cv.sections) && (cv.appearance === undefined || (cv.appearance && typeof cv.appearance === 'object' && !Array.isArray(cv.appearance)))
    && cv.sections.every(section => hasStrings(section, ['title']) && typeof section.hidden === 'boolean'
      && Array.isArray(section.entries) && section.entries.every(entry => hasStrings(entry, Object.keys(emptyEntry()))
        && Object.keys(entryDetails).every(key => !(key in entry) || typeof entry[key] === 'string')
        && (entry.bulletParents === undefined || (Array.isArray(entry.bulletParents)
          && entry.bulletParents.length <= entry.body.length
          && entry.bulletParents.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(Number.isSafeInteger))
          && validBulletParents(entry.body, entry.bulletParents).length === entry.bulletParents.length))));
}

export function isBackup(backup) {
  return backup?.format === BACKUP_FORMAT && (backup.version === undefined || backup.version === 1) && Array.isArray(backup.documents) && backup.documents.length > 0
    && backup.documents.every(doc => hasStrings(doc, ['label']) && isCV(doc.draft) && Array.isArray(doc.versions)
      && doc.versions.every(v => hasStrings(v, ['label', 'note', 'date']) && Number.isFinite(Date.parse(v.date)) && isCV(v.cv))
      && new Set(doc.versions.map(v => v.label.trim().toLowerCase())).size === doc.versions.length);
}

export function createBackupJSON(state, scope) {
  if (scope !== 'active' && scope !== 'all') throw new TypeError('Unknown backup scope');
  const active = scope === 'active' ? state.documents.find(doc => doc.id === state.active) : null;
  const documents = scope === 'all' ? state.documents : active ? [active] : [];
  if (!documents.length) return null;
  // Older editors retain unknown entry metadata, but do not update bullet links.
  // Attach an exact body witness only to external backups, not local storage.
  return JSON.stringify({ format: BACKUP_FORMAT, version: 1, documents }, (_key, value) =>
    typeof value?.body === 'string' && Array.isArray(value.bulletParents) && value.bulletParents.length
      ? { ...value, bulletParentsBody: value.body } : value);
}

// Recovery bytes and the editable session are independent export scopes.
export function createWorkspaceExport(state, scope, unreadable, rawSnapshot) {
  const json = scope === 'raw'
    ? (unreadable && typeof rawSnapshot === 'string' ? rawSnapshot : null)
    : createBackupJSON(state, scope);
  return json === null ? null : { json };
}

export const canImportFileSize = bytes => bytes <= BACKUP_MAX_BYTES;

export function workspaceWritePresentation(pending, unsaved) {
  return {
    kinds: [...new Set(pending)],
    warnBeforeUnload: unsaved || pending.length > 0,
  };
}

// Called synchronously while the caller holds the shared workspace write lock.
export function writeWorkspaceSnapshot(storage, key, expected, next) {
  try {
    const current = storage.getItem(key);
    if (current !== expected) return 'conflict';
    if (current !== next) storage.setItem(key, next);
    return 'saved';
  } catch {
    return 'unavailable';
  }
}

export function planBackupDownload(scope, bytes) {
  const recoveryOnly = !canImportFileSize(bytes);
  const name = scope === 'all' ? 'cv-studio-backup' : 'cv-studio-cv';
  return { filename: name + (recoveryOnly ? '-recovery.json' : '.json'), recoveryOnly };
}

function parseBackup(text, archive) {
  const raw = JSON.parse(text.replace(/^\uFEFF/u, ''));
  if (raw?.version !== undefined && raw.version !== 1) {
    throw new Error('Phiên bản tệp sao lưu chưa được hỗ trợ.');
  }
  // An archive partitions records; only an editor import normalizes what it loads.
  const checked = normalizeLegacyBulletParents(archive ? structuredClone(raw) : raw,
    { requireBulletBasis: true });
  if (!isBackup(checked)) throw new Error('Tệp sao lưu CV Studio không hợp lệ.');
  return archive ? raw.documents : checked.documents;
}

export const parseBackupJSON = text => parseBackup(text, false);
export const parseBackupArchiveJSON = text => parseBackup(text, true);

// The caller normalizes imported documents and assigns fresh local IDs first.
export function commitBackupImport(state, imported, write) {
  if (!imported.length) return null;
  const documents = state.documents.concat(imported);
  if (new Set(documents.map(doc => doc.id)).size !== documents.length) return null;
  const next = { documents, active: imported[0].id };
  return write(next) ? next : null;
}

const pdfDate = /^(?:(?:\p{L}{3,12}\.?\s+|\d{1,2}[./-]))?\d{4}(?:\s*[-–—]\s*(?:(?:\p{L}{3,12}\.?\s+|\d{1,2}[./-])?\d{4}|present|current|now|hi\u1ec7n t\u1ea1i))?$/iu;

function readEntryDetail(line, kind) {
  const separator = line.indexOf(':');
  if (separator < 0) return [];
  const label = line.slice(0, separator).replace(/\*\*/gu, '').trim();
  const key = (sectionDetailKeys[kind] ?? []).find(key =>
    [entryDetails[key], translate(entryDetails[key], 'en')].includes(label));
  return key ? [key, line.slice(separator + 1).trim()] : [];
}

export function fromText(text, pdfLayout = false) {
  const lines = text.trimStart().split(/\r?\n/);
  const cv = emptyCV();
  if (pdfLayout) cv.pdfLayout = true;
  [cv.name, cv.role = ''] = (lines.shift() || '').trim().replace(/^\*\*(.+)\*\*$/u, '$1').split(/\s+[-–|]\s+(.+)/u, 2);
  cv.sections = [];
  const additionalHeadings = /^(awards|honors and awards|giải thưởng|volunteering|volunteer experience|hoạt động tình nguyện|publications|ấn phẩm)$/iu;
  let section;
  let kind;
  let entry;
  let headerIndent;
  let readOrganization = false;
  const summary = [];
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line) {
      readOrganization = false;
      continue;
    }
    const heading = line.replace(/^\*\*(.+)\*\*$/u, '$1');
    if ((sectionKind({ title: heading }) || additionalHeadings.test(heading)) && (!pdfLayout || raw === raw.trimStart())) {
      section = { title: heading, hidden: false, entries: pdfLayout ? [] : [emptyEntry()] };
      cv.sections.push(section);
      kind = sectionKind(section);
      entry = section.entries[0];
      headerIndent = undefined;
      readOrganization = false;
      continue;
    }
    const [detailKey, detailValue] = readEntryDetail(line, kind);
    if (detailValue && !entry?.[detailKey]) {
      if (!entry) {
        entry = emptyEntry();
        section.entries.push(entry);
      }
      entry[detailKey] = detailValue.replace(/^\[(https?:\/\/[^\]]+)\]\(\1\)$/u, '$1');
      readOrganization = false;
    } else if (section && pdfLayout) {
      const [left, right = ''] = line.split('\t', 2);
      const indent = raw.length - raw.trimStart().length;
      const date = right.trim().replace(/^\*\*(.+)\*\*$/u, '$1');
      const datedHeader = pdfDate.test(date) && !/^[-•]\s/u.test(left);
      const standaloneProject = !right && kind === 'projects' && /^project\s*:/iu.test(heading)
        && (headerIndent === undefined || indent <= headerIndent);
      const undatedHeader = !right && (headerIndent === undefined || indent <= headerIndent)
        && (['projects', 'certifications', 'education'].includes(kind) || (kind === 'skills' && !entry))
        && /^\*\*[^*]+\*\*$/u.test(line);
      const canHaveUndatedOrganization = kind === 'certifications' || kind === 'education';
      // Without a date or location, require a section-specific detail directly after the issuer or school.
      const organizationRow = readOrganization && !datedHeader && indent === headerIndent
        && !/^[-•]\s/u.test(left)
        && (right || (canHaveUndatedOrganization && undatedHeader
          && (entry.date || readEntryDetail(lines[index + 1] ?? '', kind)[1])));
      if (organizationRow) {
        entry.organization = left.trim();
        entry.location = right.trim();
        readOrganization = false;
      } else if (datedHeader || standaloneProject || undatedHeader) {
        entry = { ...emptyEntry(), title: left.trim(), date: datedHeader ? right.trim() : '' };
        section.entries.push(entry);
        headerIndent = indent;
        readOrganization = datedHeader || (canHaveUndatedOrganization && undatedHeader);
      } else {
        if (!entry) {
          entry = emptyEntry();
          section.entries.push(entry);
          headerIndent = undefined;
        }
        entry.body += (entry.body ? '\n' : '') + raw;
        readOrganization = false;
      }
    } else if (section) {
      entry.body += (entry.body ? '\n' : '') + line.replace(/^[•●]\s*/u, '- ');
    } else if (!summary.length && /[@]|(?:https?:\/\/|linkedin\.com|github\.com)|\b\d{8,}\b/u.test(line)) {
      cv.contacts += (cv.contacts ? '\n' : '') + line;
    } else {
      summary.push(line);
    }
  }
  cv.summary = summary.join('\n');
  return repairLanguages(cv);
}

// Keep technology punctuation, but never treat a sentence-ending period as part of a word.
const shortSkills = new Set(['ai', 'c', 'c#', 'cd', 'ci', 'f#', 'go', 'js', 'ml', 'qa', 'r', 'ts', 'ui', 'ux']);
// Bare lowercase "go" (English) and "ai" (Vietnamese) are ordinary words.
// Require their conventional technology spellings before folding case for matching.
const ambiguousShortSkills = new Map([['go', ['Go', 'GO']], ['ai', ['AI']]]);
const words = text => {
  const result = new Set();
  for (const token of text.normalize('NFC').match(/(?:\.net\b|[\p{L}\p{N}]+(?:[.-][\p{L}\p{N}]+)*(?:\+\+|#)?)/giu) ?? []) {
    const word = token.toLowerCase().normalize('NFC');
    const spellings = ambiguousShortSkills.get(word);
    if ((word.length > 2 || shortSkills.has(word)) && (!spellings || spellings.includes(token))) {
      result.add(word);
    }
  }
  return result;
};
const stop = words('and the with for from you your our have about will are this that can các của cho trong một với việc được tại theo cần yêu cầu và hoặc');
export function jobMatch(cv, description) {
  const target = [...words(description)].filter(word => !stop.has(word));
  const source = words([cv.role, cv.summary, ...cv.sections.filter(section => !section.hidden)
    .flatMap(section => [section.title, ...section.entries.flatMap(entry => Object.values(entry))])].join(' '));
  const missing = target.filter(word => !source.has(word));
  return { count: target.length, score: target.length ? Math.round((1 - missing.length / target.length) * 100) : 0, missing };
}

/** Plan one move to a final zero-based position. Open indices follow their sections. */
export function planSectionMove(count, from, to, openSections = []) {
  if (![count, from, to].every(Number.isSafeInteger) || count < 1
      || from < 0 || to < 0 || from >= count || to >= count || from === to) return null;
  const order = Array.from({ length: count }, (_, index) => index);
  order.splice(to, 0, order.splice(from, 1)[0]);
  const opened = new Set(openSections);
  opened.add(from);
  return { order, opened: order.flatMap((source, target) => opened.has(source) ? [target] : []) };
}

export function matchingSectionIndices(titles, query) {
  const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').trim();
  const needle = fold(query);
  return titles.flatMap((title, index) => fold(title).includes(needle) ? [index] : []);
}

// Called under the workspace lock. A failed PDF save cannot poison later edits.
export function commitImportedVersion(state, target, label, note, cv, write) {
  const index = state.documents.indexOf(target);
  if (index < 0 || state.active !== target.id) return 'cancelled';
  const candidate = { ...target, versions: target.versions.slice() };
  saveVersion(candidate, label, note, cv);
  const documents = state.documents.slice();
  documents[index] = candidate;
  const outcome = write({ ...state, documents });
  if (outcome === 'saved') target.versions = candidate.versions;
  return outcome;
}
