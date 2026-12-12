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
