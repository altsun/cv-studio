// The textarea stays plain text. Only an explicit editor action creates a
// parent/child link; imported horizontal positions never imply hierarchy.
const bulletPattern = /^[\t\p{Zs}]*[-•][\t\p{Zs}]+([^\r\n\v\f\u0085\u2028\u2029]+)$/u;
const lineBreaks = text => text.replace(/\r\n?/gu, '\n');
export const bodyLines = text => lineBreaks(text).split('\n');
export const bulletContent = line => {
  const content = bulletPattern.exec(line)?.[1];
  return content?.trim() ? content : null;
};

export function validBulletParents(body, links) {
  if (!Array.isArray(links) || !links.length) return [];
  const candidates = new Map();
  for (const pair of links) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isSafeInteger)) continue;
    const [child, parent] = pair;
    // Duplicate definitions are ambiguous, even when they agree.
    candidates.set(child, candidates.has(child) ? -1 : parent);
  }
  const result = [];
  let parent = -1;
  for (const [line, raw] of bodyLines(body).entries()) {
    if (bulletContent(raw) === null) {
      parent = -1;
    } else if (parent >= 0 && candidates.get(line) === parent) {
      result.push([line, parent]);
    } else {
      parent = line;
    }
  }
  return result;
}

export function changeBulletLevel(body, links, line, deeper) {
  const lines = bodyLines(body);
  const current = validBulletParents(body, links);
  const parents = new Map(current);
  if (bulletContent(lines[line] ?? '') === null) return current;
  if (deeper) {
    if (parents.has(line) || current.some(([, parent]) => parent === line)
        || line < 1 || bulletContent(lines[line - 1]) === null) return current;
    parents.set(line, parents.get(line - 1) ?? line - 1);
  } else {
    if (!parents.has(line)) return current;
    // Moving a child to the root must not silently adopt the parent's
    // remaining children into the promoted item.
    parents.delete(line);
  }
  return validBulletParents(body, [...parents]);
}

function positions(text) {
  let offset = 0;
  return text.split('\n').map(raw => {
    const line = { raw, start: offset, end: offset + raw.length };
    offset = line.end + 1;
    return line;
  });
}

function anchoredEdit(previous, next, selection) {
  if (!selection) return null;
  let { start, end, type } = selection;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0
      || end < start || end > previous.length) return null;
  if (start === end && type === 'deleteContentBackward') start -= previous.length - next.length;
  if (start === end && type === 'deleteContentForward') end += previous.length - next.length;
  const newEnd = next.length - (previous.length - end);
  if (start < 0 || end > previous.length || newEnd < start
      || previous.slice(0, start) !== next.slice(0, start)
      || previous.slice(end) !== next.slice(newEnd)) return null;
  return { start, end, newEnd };
}

function uniqueRows(lines) {
  const index = new Map();
  lines.forEach(({ raw }, i) => index.set(raw, index.has(raw) ? -1 : i));
  return index;
}

export function remapBulletParents(before, after, links, selection) {
  const previous = lineBreaks(before);
  const next = lineBreaks(after);
  const valid = validBulletParents(previous, links);
  if (!valid.length || previous === next) return valid;
  const oldLines = positions(previous);
  const newLines = positions(next);
  const nextByOffset = new Map(newLines.map(({ start }, index) => [start, index]));
  const edit = anchoredEdit(previous, next, selection);
  const mapping = new Map();
  if (edit) {
    const { start, end, newEnd } = edit;
    const delta = newEnd - end;
    const inline = !previous.slice(start, end).includes('\n') && !next.slice(start, newEnd).includes('\n');
    const boldOnly = selection?.type === 'formatBold'
      && start < end && next.slice(start, newEnd) === '**' + previous.slice(start, end) + '**';
    for (const [index, row] of oldLines.entries()) {
      if (row.end <= start && newLines[nextByOffset.get(row.start)]?.raw === row.raw) {
        mapping.set(index, nextByOffset.get(row.start));
      } else if (row.start >= end && newLines[nextByOffset.get(row.start + delta)]?.raw === row.raw) {
        mapping.set(index, nextByOffset.get(row.start + delta));
      } else if (inline && row.start <= start && end <= row.end) {
        const target = nextByOffset.get(row.start);
        const oldText = bulletContent(row.raw);
        const newText = bulletContent(newLines[target]?.raw ?? '');
        const textStart = oldText === null ? row.end : row.end - oldText.length;
        const preserved = previous.slice(textStart, Math.max(textStart, start)).trim()
          || previous.slice(Math.max(textStart, end), row.end).trim();
        if (oldText !== null && newText !== null && (preserved || (boldOnly && start >= textStart))) {
          mapping.set(index, target);
        }
      }
    }
  } else {
    // IME/history/programmatic edits may not identify the exact changed range.
    // Keep only unambiguous, unchanged line identities. Do not guess duplicates.
    const oldUnique = uniqueRows(oldLines);
    const newUnique = uniqueRows(newLines);
    for (const [raw, index] of oldUnique) {
      const target = newUnique.get(raw);
      if (index >= 0 && target >= 0) mapping.set(index, target);
    }
  }
  return validBulletParents(next, valid.flatMap(([child, parent]) =>
    mapping.has(child) && mapping.has(parent) ? [[mapping.get(child), mapping.get(parent)]] : []));
}
