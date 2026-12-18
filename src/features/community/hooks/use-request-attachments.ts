import { useEffect, useRef } from 'react';
import { useAttachmentComposer, type AttachmentComposerOptions } from '../../attachments';
import type { CommunityRequestApi } from '../corrections.types';
import type { CommunityVisibility } from '../community.types';
import type { LanguageCatalogItem } from '../../languages/languages.types';

export type RequestAttachmentOptions = Pick<AttachmentComposerOptions, 'api' | 'enabled' | 'allowedFormats'>;

export function useRequestAttachments(options: {
  api: CommunityRequestApi;
  actorKey: string | null;
  postType: 'QUESTION' | 'CORRECTION_REQUEST';
  languageCode: string;
  visibility: string;
  languages: readonly LanguageCatalogItem[];
  attachments?: RequestAttachmentOptions;
}) {
  const { api, actorKey, postType, languageCode, visibility, languages, attachments } = options;
  const languageId = languages.find(language => language.active && language.code === languageCode)?.id ?? '';
  const identity = JSON.stringify([actorKey, postType, languageCode, languageId, visibility, attachments?.enabled, attachments?.allowedFormats]);
  const owner = useRef({ api, attachmentApi: attachments?.api, identity, version: 0 });
  if (owner.current.api !== api || owner.current.attachmentApi !== attachments?.api || owner.current.identity !== identity) {
    owner.current = { api, attachmentApi: attachments?.api, identity, version: owner.current.version + 1 };
  }
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const composer = useAttachmentComposer({
    ...attachments, actorKey,
    scope: { kind: 'COMMUNITY', postType, languageId, visibility: visibility as CommunityVisibility },
    contextKey: String(owner.current.version),
    enabled: Boolean(attachments?.enabled && actorKey && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(languageId) && ['PUBLIC', 'PRIVATE'].includes(visibility)),
  });
  return {
    composer, ownerKey: owner.current.version,
    capture() {
      const captured = owner.current;
      return () => alive.current && owner.current === captured;
    },
  };
}
