import { describe, expect, it } from 'vitest';
import { allowedAttachmentFormats, validateAttachmentFile } from './attachment-validation';
const allowed = ['IMAGE', 'VIDEO', 'TEXT'] as const;
const file = (name: string, type: string, bytes: number) => new File([new Uint8Array(bytes)], name, { type });
describe('client attachment policy (server validation remains authoritative)', () => {
  it('allows exact matching approved declarations at the frozen limits', () => {
    for (const f of [file('ảnh.png', 'image/png', 4194304), file('clip.mp4', 'video/mp4', 3145728), file('notes.txt', 'text/plain', 65536)]) expect(validateAttachmentFile(f, [], allowed)).not.toHaveProperty('error');
  });
  it('rejects renamed files, held formats, empty and overlimit files and unsafe filenames', () => {
    for (const f of [file('photo.png', 'image/jpeg', 2), file('a.gif', 'image/gif', 2), file('a.pdf', 'application/pdf', 2), file('a.txt', 'text/plain', 0), file('a.txt', 'text/plain', 65537), file('../a.txt', 'text/plain', 2), file('a\u202etxt.txt', 'text/plain', 2), file('a'.repeat(181)+'.txt', 'text/plain', 2)]) expect(validateAttachmentFile(f, [], allowed)).toHaveProperty('error');
  });
  it('enforces parent count and one video across the entire selected queue', () => {
    const f = file('a.mp4', 'video/mp4', 2);
    expect(validateAttachmentFile(f, [{ file: f, format: 'VIDEO' }], allowed)).toEqual({ error: 'video-count' });
    expect(validateAttachmentFile(file('a.txt','text/plain',2), Array.from({length:4},()=>({file:f,format:'VIDEO' as const})),allowed)).toEqual({error:'count'});
  });
  it('uses the frozen Community capability matrix rather than widening host eligibility', () => {
    expect(allowedAttachmentFormats({kind:'COMMUNITY',postType:'PRONUNCIATION_REQUEST',languageId:'id',visibility:'PUBLIC'})).toEqual(['VIDEO']);
    expect(allowedAttachmentFormats({kind:'COMMUNITY',postType:'QUESTION',languageId:'id',visibility:'PUBLIC'})).toEqual(['IMAGE','TEXT']);
    expect(allowedAttachmentFormats({kind:'DIRECT_MESSAGE',conversationId:'id'})).toEqual(allowed);
  });
});
