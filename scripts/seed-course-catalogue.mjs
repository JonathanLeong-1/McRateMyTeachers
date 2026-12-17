import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { CATALOGUE_ENTRIES } from '../course-catalogue.js';

const nameKey = name => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const string = stringValue => ({ stringValue });

export function catalogueWrites(root, records) {
  const byName = new Map(records.filter(record => record.fields?.name?.stringValue)
    .map(record => [nameKey(record.fields.name.stringValue), record]));
  const byCatalogueId = new Map(records.filter(record => record.fields?.catalogueId?.stringValue)
    .map(record => [record.fields.catalogueId.stringValue, record]));
  const writes = [];
  for (const entry of CATALOGUE_ENTRIES) {
    if (byCatalogueId.has(entry.catalogueId)) continue;
    const key = nameKey(entry.name);
    const existing = byName.get(key);
    const fields = { catalogueId: string(entry.catalogueId), group: string(entry.group), department: string(entry.department) };
    if (existing) {
      writes.push({
        update: { name: existing.name, fields },
        updateMask: { fieldPaths: Object.keys(fields) },
        currentDocument: { updateTime: existing.updateTime },
      });
    } else {
      const id = 'course-' + createHash('sha256').update(key).digest('hex');
      writes.push({
        update: { name: `${root}/courses/${id}`, fields: { ...fields, name: string(entry.name) } },
        currentDocument: { exists: false },
      });
    }
  }
  return writes;
}

async function seedEmulator() {
  const root = 'projects/demo-mcratemyteachers/databases/(default)/documents';
  const base = `http://127.0.0.1:8080/v1/${root}`;
  const headers = { authorization: 'Bearer owner', 'content-type': 'application/json' };
  const entries = [];
  let next;
  do {
    const params = new URLSearchParams({ pageSize: '300', ...(next ? { pageToken: next } : {}) });
    const response = await fetch(`${base}/courses?${params}`, { headers });
    if (!response.ok) throw new Error('Could not read the Firestore emulator catalogue.');
    const page = await response.json();
    entries.push(...(page.documents ?? []));
    next = page.nextPageToken;
  } while (next);
  const writes = catalogueWrites(root, entries);
  if (!writes.length) return;
  const saved = await fetch(`${base}:commit`, { method: 'POST', headers, body: JSON.stringify({ writes }) });
  if (!saved.ok) throw new Error(`Could not seed the Firestore emulator: ${await saved.text()}`);
  console.log(`Seeded ${writes.length} catalogue entries in the local Firestore emulator.`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await seedEmulator();
}
