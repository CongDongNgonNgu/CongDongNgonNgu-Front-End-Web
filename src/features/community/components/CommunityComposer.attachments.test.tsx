import { ApiClientError } from '../../../services/api-client';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CommunityComposer } from './CommunityComposer';
import { CommunityAttachments } from './CommunityAttachments';
import type { CommunityPost } from '../community.types';
const shared = vi.hoisted(() => ({ reset: vi.fn(), hook: vi.fn(), preview: vi.fn(), ready: true, ids: [] as string[] }));
vi.mock('../../attachments', () => ({
  useAttachmentComposer: (options: unknown) => { shared.hook(options); return { canSubmit: shared.ready, readyIds: shared.ids, reset: shared.reset }; },
  AttachmentComposer: () => null,
  AttachmentPreview: (props: unknown) => { shared.preview(props); return null; },
}));
afterEach(cleanup);
beforeEach(() => { vi.clearAllMocks(); shared.ready = true; shared.ids = []; });
const languageId = '22222222-2222-4222-8222-222222222222';
function setup(extra = {}) {
  const createPost = vi.fn().mockResolvedValue({ id: 'persisted' });
  const props = { open: true, authenticated: true, actorId: 'actor', languages: [{ code: 'en', id: languageId, nativeName: 'English', englishName: 'English' }],
    attachments: { enabled: true }, api: { createPost }, onClose: vi.fn(), onCreated: vi.fn(), onAuthRequired: vi.fn(), ...extra };
  const view = render(<CommunityComposer {...props}/>);
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'QUESTION' } });
  fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: 'en' } });
  fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Question' } });
  return { ...view, props, createPost };
}
it('uses only the actual catalog UUID and keeps legacy code-only catalogs disabled', () => {
  const { unmount } = setup({ languages: [{ code: 'en', nativeName: 'English', englishName: 'English' }] });
  expect(shared.hook).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false, scope: expect.objectContaining({ languageId: '' }) }));
  unmount(); setup();
  expect(shared.hook).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true, scope: { kind: 'COMMUNITY', languageId, postType: 'QUESTION', visibility: 'PUBLIC' } }));
});
it('blocks pending uploads even when form submission bypasses the disabled button', () => {
  shared.ready = false;
  const { container, createPost } = setup();
  fireEvent.submit(container.querySelector('form')!);
  expect(createPost).not.toHaveBeenCalled();
});
it('binds ready IDs in the parent request and resets locally only after success', async () => {
  shared.ids = ['a','b'];
  const { container, createPost } = setup();
  fireEvent.submit(container.querySelector('form')!);
  await waitFor(() => expect(shared.reset).toHaveBeenCalledOnce());
  expect(createPost).toHaveBeenCalledWith(expect.objectContaining({ content: 'Question', attachmentIds: ['a','b'] }));
});
it('suppresses a late create acknowledgement after account change', async () => {
  let resolve!: (post: CommunityPost) => void;
  const api = { createPost: vi.fn(() => new Promise<CommunityPost>(done => { resolve = done; })) };
  const { container, props, rerender } = setup({ api });
  fireEvent.submit(container.querySelector('form')!);
  rerender(<CommunityComposer {...props} actorId='other'/>);
  resolve({ id: 'old' } as CommunityPost);
  await waitFor(() => expect(api.createPost).toHaveBeenCalledOnce());
  expect(props.onCreated).not.toHaveBeenCalled();
  expect(shared.reset).not.toHaveBeenCalled();
});
it('permits anonymous readers only for currently public eligible parents and requires actor identity for protected readers', () => {
  const post = { id: 'p', postType: 'QUESTION', visibility: 'PRIVATE', isShareable: false, updatedAt: 'now', attachments: [{ id: 'a', format: 'IMAGE', caption: '', alt: '' }] } as CommunityPost;
  const view = render(<CommunityAttachments post={post} authenticated={false}/>);
  expect(shared.preview).toHaveBeenLastCalledWith(expect.objectContaining({ allowed: false }));
  view.rerender(<CommunityAttachments post={{ ...post, visibility: 'PUBLIC', isShareable: true }} authenticated={false}/>);
  expect(shared.preview).toHaveBeenLastCalledWith(expect.objectContaining({ allowed: true, authenticated: false }));
  view.rerender(<CommunityAttachments post={post} authenticated={true}/>);
  expect(shared.preview).toHaveBeenLastCalledWith(expect.objectContaining({ allowed: false, authenticated: true }));
});

it('locks every parent payload control while publishing', async () => {
  let resolve!: (post: CommunityPost) => void;
  const api = { createPost: vi.fn(() => new Promise<CommunityPost>(done => { resolve = done; })) };
  const { container } = setup({ api });fireEvent.submit(container.querySelector('form')!);
  for (const field of [...screen.getAllByRole('combobox'), ...screen.getAllByRole('textbox'), ...screen.getAllByRole('radio')]) expect(field).toBeDisabled();
  resolve({ id: 'persisted' } as CommunityPost);
  await waitFor(() => expect(shared.reset).toHaveBeenCalledOnce());
});
it('keeps exact ready IDs on ambiguous binding conflict and asks the author to check the feed', async () => {
  shared.ids = ['a','b'];
  const api = { createPost: vi.fn().mockRejectedValue(new ApiClientError('private binding detail',409,'ATTACHMENT_BINDING_CONFLICT')) };
  const { container } = setup({ api });fireEvent.submit(container.querySelector('form')!);
  await screen.findByRole('alert');
  expect(screen.getByRole('alert').textContent).toMatch(/tin|feed/);
  expect(shared.reset).not.toHaveBeenCalled();
  fireEvent.submit(container.querySelector('form')!);
  await waitFor(() => expect(api.createPost).toHaveBeenCalledTimes(2));
  expect(api.createPost.mock.calls[0][0].attachmentIds).toEqual(['a','b']);
  expect(api.createPost.mock.calls[1][0]).toEqual(api.createPost.mock.calls[0][0]);
});
