import { describe, expect, it } from 'vitest';
import { resolveAttachmentCapabilities } from './attachment-capabilities';
describe('attachment build capability hints', () => {
  it('requires explicit global and per-format enablement', () => {
    expect(resolveAttachmentCapabilities({})).toEqual({enabled:false,allowedFormats:[]});
    expect(resolveAttachmentCapabilities({VITE_ATTACHMENTS_IMAGE:'true'})).toEqual({enabled:false,allowedFormats:[]});
    expect(resolveAttachmentCapabilities({VITE_ATTACHMENTS_ENABLED:'true'})).toEqual({enabled:false,allowedFormats:[]});
    expect(resolveAttachmentCapabilities({VITE_ATTACHMENTS_ENABLED:'true',VITE_ATTACHMENTS_TEXT:'true',VITE_ATTACHMENTS_VIDEO:'true'})).toEqual({enabled:true,allowedFormats:['VIDEO','TEXT']});
  });
  it('fails closed for malformed values and never infers formats', () => {
    for (const value of ['1','TRUE',' true ','false','']) {
      expect(resolveAttachmentCapabilities({VITE_ATTACHMENTS_ENABLED:value,VITE_ATTACHMENTS_IMAGE:'true'}).enabled).toBe(false);
      expect(resolveAttachmentCapabilities({VITE_ATTACHMENTS_ENABLED:'true',VITE_ATTACHMENTS_IMAGE:value}).allowedFormats).toEqual([]);
    }
  });
});
