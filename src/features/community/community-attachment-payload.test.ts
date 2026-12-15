import { expect, it } from 'vitest';
import { buildCreatePostPayload, validateComposerInput } from './community-validation';
const draft = { postType: 'QUESTION', languageCode: 'en', content: 'Question', cefrLevel: '', topic: '', visibility: 'PUBLIC' as const };
it('copies the ordered ready IDs into the parent transaction without changing text requirements', () => {
  const ids = ['a', 'b'];
  const payload = buildCreatePostPayload(draft, ids);
  ids.reverse();
  expect(payload.attachmentIds).toEqual(['a', 'b']);
  expect(buildCreatePostPayload(draft)).not.toHaveProperty('attachmentIds');
  expect(validateComposerInput({ ...draft, content: ' ' })).toHaveProperty('content');
});
