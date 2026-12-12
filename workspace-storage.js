import { validBulletParents } from './bullets.js';

// Private browser storage only. External v1 JSON always contains complete CVs.
const sourcesKey = '__cvStudioLocalPDFs';
const referenceKey = '__cvStudioLocalPDFIndex';
const isPDFSource = value => typeof value === 'string' && value.startsWith('data:application/pdf;base64,');

function mapCVs(doc, visit) {
  return { ...doc, draft: visit(doc.draft),
    versions: doc.versions.map(version => ({ ...version, cv: visit(version.cv) })) };
}

function compactDocument(doc) {
  const counts = new Map();
  for (const { sourcePDF } of [doc.draft, ...doc.versions.map(version => version.cv)]) {
    if (isPDFSource(sourcePDF)) counts.set(sourcePDF, (counts.get(sourcePDF) ?? 0) + 1);
  }
  const shared = [...counts].filter(([, count]) => count > 1).map(([source]) => source);
  if (!shared.length) return doc;
  const indices = new Map(shared.map((source, index) => [source, index]));
  const stored = mapCVs(doc, cv => {
    if (!indices.has(cv.sourcePDF)) return cv;
    const { sourcePDF, ...rest } = cv;
    return { ...rest, [referenceKey]: indices.get(sourcePDF) };
  });
  return { ...stored, [sourcesKey]: shared };
}

function expandDocument(doc) {
  if (!doc || !Object.hasOwn(doc, sourcesKey)) {
    // A dangling reference is not an absent original. Preserve the stored data.
    for (const cv of [doc?.draft, ...(Array.isArray(doc?.versions) ? doc.versions.map(v => v?.cv) : [])]) {
      if (cv && Object.hasOwn(cv, referenceKey)) throw new TypeError('Invalid local PDF reference');
    }
    return doc;
  }
  const { [sourcesKey]: sources, ...rest } = doc;
  if (!Array.isArray(sources) || !sources.length || !sources.every(isPDFSource) || !Array.isArray(doc.versions)) {
    throw new TypeError('Invalid local PDF table');
  }
  return mapCVs(rest, cv => {
    if (!cv || !Object.hasOwn(cv, referenceKey)) return cv;
    const { [referenceKey]: index, ...fields } = cv;
    if (Object.hasOwn(fields, 'sourcePDF') || !Number.isSafeInteger(index) || index < 0 || index >= sources.length) {
      throw new TypeError('Invalid local PDF reference');
    }
    return { ...fields, sourcePDF: sources[index] };
  });
}

export function serializeWorkspace(state) {
  return JSON.stringify({ ...state, documents: state.documents.map(compactDocument) });
}

export function parseWorkspace(serialized) {
  const value = JSON.parse(serialized);
  if (!Array.isArray(value?.documents)) return value;
  return { ...value, documents: value.documents.map(expandDocument) };
}

export const hasPrivatePDFIndex = cv => Boolean(cv) && Object.hasOwn(cv, referenceKey);

// The old build must never see this key. Keep the legacy snapshot intact so
// a rollback can open it, and neither build can overwrite the other's edits.
export const LEGACY_WORKSPACE_KEY = 'cv-studio-v1';
export const WORKSPACE_KEY = 'cv-studio-workspace-v2';

export function readWorkspaceSnapshot(storage) {
  const current = storage.getItem(WORKSPACE_KEY);
  if (current !== null) return { current, legacy: null };
  return { current: null, legacy: storage.getItem(LEGACY_WORKSPACE_KEY) };
}

// The caller holds the same Web Lock used by the legacy app. Before the first
// v2 commit, verify both absence of a v2 writer and the exact legacy bytes read.
export function writeIsolatedWorkspace(storage, expected, next) {
  try {
    const live = storage.getItem(WORKSPACE_KEY);
    if (live !== expected.current) return 'conflict';
    if (live === null && storage.getItem(LEGACY_WORKSPACE_KEY) !== expected.legacy) return 'conflict';
    if (live !== next) storage.setItem(WORKSPACE_KEY, next);
    return 'saved';
  } catch {
    return 'unavailable';
  }
}

// Older clients may have edited v1 bodies without updating optional layout
// links. External backups require an exact witness of the original body.
// Preserve the body even if the links can no longer be trusted.
export function normalizeLegacyBulletParents(value, { requireBulletBasis = false, retainBulletBasis = false } = {}) {
  if (!Array.isArray(value?.documents)) return value;
  for (const doc of value.documents) {
    if (!doc || !Array.isArray(doc.versions)) continue;
    for (const cv of [doc.draft, ...doc.versions.map(version => version?.cv)]) {
      if (!Array.isArray(cv?.sections)) continue;
      for (const section of cv.sections) {
        if (!Array.isArray(section?.entries)) continue;
        for (const entry of section.entries) {
          if (!entry || typeof entry.body !== 'string') continue;
          const hasBasis = Object.hasOwn(entry, 'bulletParentsBody');
          const matchingBasis = entry.bulletParentsBody === entry.body;
          if (!retainBulletBasis || !matchingBasis || !Object.hasOwn(entry, 'bulletParents')) {
            delete entry.bulletParentsBody;
          }
          if (!Object.hasOwn(entry, 'bulletParents')) continue;
          const parents = (requireBulletBasis || hasBasis) && !matchingBasis
            ? [] : validBulletParents(entry.body, entry.bulletParents);
          if (parents.length) entry.bulletParents = parents;
          else {
            delete entry.bulletParents;
            delete entry.bulletParentsBody;
          }
        }
      }
    }
  }
  return value;
}
