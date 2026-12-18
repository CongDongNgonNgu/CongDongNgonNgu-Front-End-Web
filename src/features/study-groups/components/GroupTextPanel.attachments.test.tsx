import {attachmentCopy} from '../../attachments/attachment-copy';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GroupTextPanel } from './GroupTextPanel';
const shared = vi.hoisted(() => ({ reset: vi.fn(), ready: true, ids: ['a','b'] }));
vi.mock('../../attachments', () => ({
  useAttachmentComposer: () => ({ canSubmit: shared.ready, readyIds: shared.ids, reset: shared.reset }),
  AttachmentComposer: () => null, AttachmentPreview: () => null,
}));
afterEach(cleanup);
beforeEach(() => { vi.clearAllMocks(); shared.ready = true; shared.ids = ['a','b']; });
function setup(onWrite = vi.fn().mockResolvedValue(true)) {
  const view = render(<GroupTextPanel actorKey='actor' groupId='group' role='MEMBER' texts={[]} busy={false} onWrite={onWrite} onAction={vi.fn()}/>);
  return { ...view, onWrite, submit: () => fireEvent.submit(view.container.querySelector('form')!) };
}
it('keeps the nonempty body or valid context requirement even with ready attachments', () => {
  const { submit, onWrite } = setup(); submit(); expect(onWrite).not.toHaveBeenCalled();
});
it('does not publish the parent while an attachment is pending', () => {
  shared.ready = false;
  const { submit, onWrite } = setup();
  fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'hello' } });
  submit(); expect(onWrite).not.toHaveBeenCalled();
});
it('preserves the exact ready attachment attempt on failure and clears only after acknowledgement', async () => {
  const write = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const { submit } = setup(write);
  fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'hello' } });
  submit(); await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
  expect(shared.reset).not.toHaveBeenCalled();
  submit(); await waitFor(() => expect(shared.reset).toHaveBeenCalledOnce());
  expect(write.mock.calls[0][0]).toEqual(write.mock.calls[1][0]);
  expect(write.mock.calls[0][0]).toEqual(expect.objectContaining({ body: 'hello', attachmentIds: ['a','b'] }));
});

it('renders the generic removed-file fallback from a fresh group parent without exposing old metadata',()=>{
 render(<GroupTextPanel actorKey='actor' groupId='group' role='MEMBER' texts={[{id:'text',body:'Original body',author:{userId:'actor',displayName:'Actor'},hidden:false,createdAt:'2026-12-15T00:00:00Z',attachments:[],hasRemovedAttachments:true}]} busy={false} onWrite={vi.fn()} onAction={vi.fn()}/>);
 expect(screen.getByText('Original body')).toBeInTheDocument();expect(screen.getByText(attachmentCopy('vi').removed)).toBeInTheDocument();
});
