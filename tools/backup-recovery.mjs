import { BACKUP_FORMAT, BACKUP_MAX_BYTES, parseBackupJSON } from '../model.js';

const prefix = JSON.stringify({ format: BACKUP_FORMAT, version: 1, documents: [] }).slice(0, -2);
const suffix = ']}';
const envelopeBytes = Buffer.byteLength(prefix + suffix);
const wrap = records => prefix + records.join(',') + suffix;

/**
 * Losslessly partition app-produced backups, never normalizing CVs or versions.
 * A smaller cap is used only by the bounded checker; the CLI always uses
 * the same byte cap as the browser importer.
 */
export function planRecovery(text, cap = BACKUP_MAX_BYTES) {
  if (!Number.isSafeInteger(cap) || cap < envelopeBytes || cap > BACKUP_MAX_BYTES) {
    throw new RangeError('Invalid recovery byte limit.');
  }
  const documents = parseBackupJSON(text, { retainBulletBasis: true });
  const groups = [];
  const blocked = [];
  let part = [];
  let bytes = envelopeBytes;
  for (const [offset, document] of documents.entries()) {
    const record = JSON.stringify(document);
    const size = Buffer.byteLength(record);
    const index = offset + 1;
    if (envelopeBytes + size > cap) {
      blocked.push({ index, bytes: envelopeBytes + size, records: [record] });
      continue;
    }
    if (bytes + Number(part.length > 0) + size > cap) {
      groups.push({ records: part, bytes });
      part = [];
      bytes = envelopeBytes;
    }
    bytes += Number(part.length > 0) + size;
    part.push({ index, record });
  }
  if (part.length > 0) groups.push({ records: part, bytes });

  const name = (kind, n) => kind + '-' + String(n).padStart(4, '0') + '.json';
  return {
    limitBytes: cap,
    documents: documents.length,
    importable: groups.map(({ records, bytes }, i) => ({
      file: name('import', i + 1), indices: records.map(record => record.index), bytes,
      serialize: () => wrap(records.map(record => record.record)),
    })),
    oversized: blocked.map(({ index, records, bytes }) => ({
      file: name('oversized-recovery', index), indices: [index], bytes,
      serialize: () => wrap(records),
    })),
  };
}
