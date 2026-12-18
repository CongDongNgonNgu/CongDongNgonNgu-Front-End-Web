import type { AttachmentError, AttachmentFormat, AttachmentScope } from './attachment.types';
export const ATTACHMENT_LIMITS = { count: 4, videos: 1, totalBytes: 16 * 1048576, IMAGE: 4 * 1048576, VIDEO: 3 * 1048576, TEXT: 65536 } as const;
const all = ['IMAGE', 'VIDEO', 'TEXT'] as const;
export function allowedAttachmentFormats(scope: AttachmentScope): readonly AttachmentFormat[] {
  if (scope.kind === 'STUDY_GROUP' || scope.kind === 'DIRECT_MESSAGE') return all;
  if (scope.kind !== 'COMMUNITY') return [];
  if (scope.postType === 'PRONUNCIATION_REQUEST') return ['VIDEO'];
  if (['QUESTION', 'RESOURCE', 'CORRECTION_REQUEST', 'CHALLENGE'].includes(scope.postType)) return ['IMAGE', 'TEXT'];
  return ['DISCUSSION', 'LEARNING_JOURNAL', 'CULTURE'].includes(scope.postType) ? all : [];
}
export function validateAttachmentFile(file: File, existing: readonly { file: Pick<File, 'size'>; format: AttachmentFormat }[], allowed: readonly AttachmentFormat[]): { format: AttachmentFormat } | { error: AttachmentError } {
  if (existing.length >= ATTACHMENT_LIMITS.count) return { error: 'count' };
  const name = file.name.normalize('NFC').trim();
  if (!name || Array.from(name).length > 180 || new Blob([name]).size > 720 || /[\p{Cc}\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\uD800-\uDFFF\\/:]/u.test(file.name)) return { error: 'name' };
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  const types: Record<string, readonly [AttachmentFormat, string]> = { jpg: ['IMAGE','image/jpeg'], jpeg: ['IMAGE','image/jpeg'], png: ['IMAGE','image/png'], webp: ['IMAGE','image/webp'], mp4: ['VIDEO','video/mp4'], txt: ['TEXT','text/plain'] };
  const pair = extension ? types[extension] : undefined;
  if (!pair || file.type !== pair[1] || !allowed.includes(pair[0])) return { error: 'type' };
  const format = pair[0];
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > ATTACHMENT_LIMITS[format]) return { error: 'size' };
  if (format === 'VIDEO' && existing.some(item => item.format === 'VIDEO')) return { error: 'video-count' };
  if (existing.reduce((sum, item) => sum + item.file.size, file.size) > ATTACHMENT_LIMITS.totalBytes) return { error: 'total-size' };
  return { format };
}

export function attachmentMetadataIsValid(input:{caption:string;alt:string}):boolean {
 const forbidden=/[\p{Cc}\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\uD800-\uDFFF]/u;
 return !forbidden.test(input.caption)&&!forbidden.test(input.alt)&&Array.from(input.caption.normalize('NFC').trim()).length<=500&&Array.from(input.alt.normalize('NFC').trim()).length<=300;
}
