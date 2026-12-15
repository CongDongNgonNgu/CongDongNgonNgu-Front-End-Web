import type { AttachmentFormat } from './attachment.types';

export interface AttachmentBuildEnvironment {
  VITE_ATTACHMENTS_ENABLED?: string;
  VITE_ATTACHMENTS_IMAGE?: string;
  VITE_ATTACHMENTS_VIDEO?: string;
  VITE_ATTACHMENTS_TEXT?: string;
}

/** Public build-time presentation hints only. The API always owns authorization. */
export function resolveAttachmentCapabilities(env: AttachmentBuildEnvironment): {
  enabled: boolean; allowedFormats: readonly AttachmentFormat[];
} {
  const formats: AttachmentFormat[] = [];
  if (env.VITE_ATTACHMENTS_ENABLED === 'true') {
    if (env.VITE_ATTACHMENTS_IMAGE === 'true') formats.push('IMAGE');
    if (env.VITE_ATTACHMENTS_VIDEO === 'true') formats.push('VIDEO');
    if (env.VITE_ATTACHMENTS_TEXT === 'true') formats.push('TEXT');
  }
  return { enabled: formats.length > 0, allowedFormats: formats };
}

export const attachmentCapabilities = resolveAttachmentCapabilities(import.meta.env);
