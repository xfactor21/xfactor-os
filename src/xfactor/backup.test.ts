import { beforeEach, describe, expect, it } from 'vitest';
import { exportWorkspace, freshWorkspace, newAsset, newIncident, saveWorkspace } from './store';
import { applyBackup, buildBackup, parseBackup, MAX_BACKUP_BLOB_BYTES } from './backup';
import { deleteAssetBlobs, getAssetBlob, listAssetBlobKeys, listSnapshots, putAssetBlob } from './assetStore';
import { resetTestStorage } from '../test/setup';

const OFFSET_KEY = 'xfactor-spatial-offset-v1:deck:plasma:incident-1';
const STUDIO_DOC_KEY = 'xfactor-studio-boards-v1';

async function seedWorkspaceWithFiles() {
  const ws = freshWorkspace();
  const incident = { ...newIncident('BACKUP SUBJECT'), id: 'incident-1' };
  ws.incidents = [incident];
  const files = [
    { name: 'photo.png', mime: 'image/png', body: 'fake-png-bytes' },
    { name: 'spec.pdf', mime: 'application/pdf', body: '%PDF-fake' },
    { name: 'notes.txt', mime: 'text/plain', body: 'plain notes' },
  ];
  for (const [index, file] of files.entries()) {
    const blobKey = `file-backup-${index}`;
    await putAssetBlob(blobKey, new Blob([file.body], { type: file.mime }));
    const asset = newAsset(file.name, 'other', undefined, incident.id, 'file');
    asset.id = `asset-${index}`;
    asset.blobKey = blobKey;
    asset.mime = file.mime;
    asset.size = file.body.length;
    ws.assets.push(asset);
  }
  localStorage.setItem(OFFSET_KEY, JSON.stringify({ x: 12, y: 34 }));
  localStorage.setItem(STUDIO_DOC_KEY, JSON.stringify([{ id: 'board-1', name: 'Board', mode: 'draw' }]));
  return ws;
}

beforeEach(async () => {
  resetTestStorage();
  await deleteAssetBlobs(await listAssetBlobKeys());
});

describe('full backup round-trip (B6)', () => {
  it('export -> wipe -> import restores blobs, offsets, and Studio docs', async () => {
    const ws = await seedWorkspaceWithFiles();
    const built = await buildBackup(ws, '0.8.2');
    expect(built.ok).toBe(true);
    if (!built.ok) throw new Error('expected backup to build');

    const parsed = parseBackup(built.json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('expected backup to parse');
    expect(parsed.preview.counts).toEqual({ incidents: 1, assets: 3, piles: 0, signals: 0 });
    expect(parsed.preview.blobCount).toBe(3);
    expect(parsed.preview.legacy).toBe(false);
    expect(parsed.preview.spatialOffsetCount).toBe(1);
    expect(parsed.preview.studioDocCount).toBeGreaterThanOrEqual(1);

    // Wipe everything the backup is supposed to restore, and plant an
    // orphan blob + a different current workspace.
    await deleteAssetBlobs(await listAssetBlobKeys());
    await putAssetBlob('file-orphan', new Blob(['orphan']));
    resetTestStorage();
    const current = freshWorkspace();
    current.incidents = [newIncident('CURRENT WORK')];
    saveWorkspace(current);

    const restored = await applyBackup(parsed.backup, current);
    expect(restored.incidents.map(i => i.id)).toEqual(['incident-1']);
    expect(restored.assets).toHaveLength(3);

    const photo = await getAssetBlob('file-backup-0');
    expect(photo && await photo.text()).toBe('fake-png-bytes');
    const pdf = await getAssetBlob('file-backup-1');
    expect(pdf && await pdf.text()).toBe('%PDF-fake');
    const notes = await getAssetBlob('file-backup-2');
    expect(notes && await notes.text()).toBe('plain notes');

    // Orphan from the replaced workspace is garbage-collected.
    expect(await getAssetBlob('file-orphan')).toBeNull();
    // Offsets and Studio docs came back.
    expect(localStorage.getItem(OFFSET_KEY)).toBe(JSON.stringify({ x: 12, y: 34 }));
    expect(localStorage.getItem(STUDIO_DOC_KEY)).toContain('board-1');
    // A pre-import snapshot of the replaced workspace exists.
    expect((await listSnapshots()).length).toBeGreaterThanOrEqual(1);
  });

  it('over-cap export fails honestly with the largest files named', async () => {
    const ws = await seedWorkspaceWithFiles();
    await putAssetBlob('file-huge', new Blob([new Uint8Array(MAX_BACKUP_BLOB_BYTES + 1024)]));
    const huge = newAsset('huge.bin', 'other', undefined, 'incident-1', 'file');
    huge.id = 'asset-huge';
    huge.blobKey = 'file-huge';
    huge.size = MAX_BACKUP_BLOB_BYTES + 1024;
    ws.assets.push(huge);
    const built = await buildBackup(ws, '0.8.2');
    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.reason).toBe('over-cap');
      expect(built.totalBytes).toBeGreaterThan(built.capBytes);
      expect(built.largest[0].name).toBe('huge.bin');
    }
  });

  it('legacy metadata-only backups parse with an honest legacy preview', () => {
    const ws = freshWorkspace();
    ws.incidents = [newIncident('LEGACY')];
    const parsed = parseBackup(exportWorkspace(ws));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.preview.legacy).toBe(true);
      expect(parsed.preview.blobCount).toBe(0);
      expect(parsed.preview.counts.incidents).toBe(1);
    }
  });

  it('invalid files are rejected with a reason', () => {
    expect(parseBackup('not json at all').ok).toBe(false);
    expect(parseBackup('{"hello":"world"}').ok).toBe(false);
    expect(parseBackup('42').ok).toBe(false);
  });
});
