import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { planRecovery } from './backup-recovery.mjs';

const usage = 'Usage: node tools/recover-backup.mjs check BACKUP.json\n'
  + '       node tools/recover-backup.mjs split BACKUP.json NEW_OUTPUT_DIR';

async function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage);
    return 0;
  }
  const [command, input, output] = args;
  if (!(command === 'check' && args.length === 2 || command === 'split' && args.length === 3)) {
    console.error(usage);
    return 1;
  }
  let bytes;
  try {
    bytes = await readFile(input);
  } catch {
    console.error('Cannot read input file.');
    return 1;
  }
  let plan;
  try {
    plan = planRecovery(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    console.error('Invalid UTF-8, unsupported version, or invalid CV Studio backup.');
    return 1;
  }
  const { importable, oversized, documents, limitBytes } = plan;
  const metadata = ({ file, indices, bytes }) => ({ file, indices, bytes });
  const manifest = {
    limitBytes, documents, importable: importable.map(metadata),
    oversized: oversized.map(metadata),
  };
  const report = JSON.stringify(manifest, null, 2) + '\n';
  if (command === 'split') {
    try {
      // Do not overwrite any existing directory, backup, or split file.
      await mkdir(output, { mode: 0o700 });
    } catch {
      console.error('Cannot create a new output directory. Nothing was written.');
      return 1;
    }
    try {
      for (const file of [...importable, ...oversized]) {
        await writeFile(join(output, file.file), file.serialize(), { flag: 'wx', mode: 0o600 });
      }
      await writeFile(join(output, '.manifest.tmp'), report, { flag: 'wx', mode: 0o600 });
      await rename(join(output, '.manifest.tmp'), join(output, 'manifest.json'));
    } catch {
      console.error('Writing failed. Output may be partial; do not import it. Retry in a new directory.');
      return 1;
    }
  }
  process.stdout.write(report);
  return oversized.length ? 2 : 0;
}

process.exitCode = await main(process.argv.slice(2));
