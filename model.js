export const emptyEntry = () => ({ title: '', date: '', organization: '', location: '', body: '' });
export const emptyCV = () => ({
  name: '', role: '', contacts: '', summary: '',
  sections: ['Work Experience', 'Projects', 'Skills', 'Certifications', 'Education', 'Languages']
    .map(title => ({ title, hidden: false, entries: [] })),
});

export const isLanguageSection = section => section.kind === 'languages'
  || /^(languages?|ngo\u1ea1i ng\u1eef|ng\u00f4n ng\u1eef)$/iu.test(section.title.trim());

function repairLanguages(cv) {
  for (const section of cv.sections.filter(isLanguageSection)) {
    section.entries = section.entries.flatMap(entry => {
      if (!entry.body.trim() || entry.title || entry.date || entry.organization || entry.location) return [entry];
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
  return cv.sections.filter(section => !section.hidden).flatMap(section => {
    const entries = section.entries.map(entry =>
      Object.fromEntries(entryKeys.map(key => [key, entry[key]])))
      .filter(entry => Object.values(entry).some(value => typeof value === 'string' && value.trim()));
    if (!entries.length) return [];
    const visible = { title: section.title, hidden: false, entries };
    if (section.kind === 'languages') visible.kind = 'languages';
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
  return hasStrings(cv, ['name', 'role', 'contacts', 'summary']) && (cv.sourcePDF === undefined || (typeof cv.sourcePDF === 'string'
      && cv.sourcePDF.startsWith('data:application/pdf;base64,'))) && Array.isArray(cv.sections) && (cv.appearance === undefined || (cv.appearance && typeof cv.appearance === 'object' && !Array.isArray(cv.appearance)))
    && cv.sections.every(section => hasStrings(section, ['title']) && typeof section.hidden === 'boolean'
      && Array.isArray(section.entries) && section.entries.every(entry => hasStrings(entry, Object.keys(emptyEntry()))));
}

export function isBackup(backup) {
  return backup?.format === 'cv-studio-v1' && (backup.version === undefined || backup.version === 1) && Array.isArray(backup.documents) && backup.documents.length > 0
    && backup.documents.every(doc => hasStrings(doc, ['label']) && isCV(doc.draft) && Array.isArray(doc.versions)
      && doc.versions.every(v => hasStrings(v, ['label', 'note', 'date']) && Number.isFinite(Date.parse(v.date)) && isCV(v.cv))
      && new Set(doc.versions.map(v => v.label.trim().toLowerCase())).size === doc.versions.length);
}

const pdfDate = /^(?:(?:\p{L}{3,12}\.?\s+|\d{1,2}[./-]))?\d{4}(?:\s*[-–—]\s*(?:(?:\p{L}{3,12}\.?\s+|\d{1,2}[./-])?\d{4}|present|current|now|hi\u1ec7n t\u1ea1i))?$/iu;
const projectHeading = /^(projects|dự án)$/iu;

export function fromText(text, pdfLayout = false) {
  const lines = text.split(/\r?\n/).filter(line => line.trim());
  const cv = emptyCV();
  if (pdfLayout) cv.pdfLayout = true;
  [cv.name, cv.role = ''] = (lines.shift() || '').trim().replace(/^\*\*(.+)\*\*$/u, '$1').split(/\s+[-–|]\s+(.+)/u, 2);
  cv.sections = [];
  const headings = /^(work experience|experience|professional experience|projects|skills|technical skills|certifications|education|languages|awards|kinh nghiệm|dự án|kỹ năng|chứng chỉ|học vấn|ngoại ngữ|kinh nghiệm làm việc)$/iu;
  let section;
  let entry;
  let headerIndent;
  let readOrganization = false;
  const summary = [];
  for (const raw of lines) {
    const line = raw.trim();
    const heading = line.replace(/^\*\*(.+)\*\*$/u, '$1');
    if (headings.test(heading) && (!pdfLayout || raw === raw.trimStart())) {
      section = { title: heading, hidden: false, entries: pdfLayout ? [] : [emptyEntry()] };
      cv.sections.push(section);
      entry = section.entries[0];
      headerIndent = undefined;
      readOrganization = false;
    } else if (section && pdfLayout) {
      const [left, right = ''] = line.split('\t', 2);
      const indent = raw.length - raw.trimStart().length;
      const date = right.trim().replace(/^\*\*(.+)\*\*$/u, '$1');
      const datedHeader = pdfDate.test(date) && !/^[-•]\s/u.test(left);
      const standaloneProject = !right && projectHeading.test(section.title) && /^project\s*:/iu.test(heading)
        && (headerIndent === undefined || indent <= headerIndent);
      if (datedHeader || standaloneProject) {
        entry = { ...emptyEntry(), title: left.trim(), date: datedHeader ? right.trim() : '' };
        section.entries.push(entry);
        headerIndent = indent;
        readOrganization = datedHeader;
      } else if (readOrganization && right && indent === headerIndent && !/^[-•]\s/u.test(left)) {
        entry.organization = left.trim();
        entry.location = right.trim();
        readOrganization = false;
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
