import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { CommunityQuestionRequestPageView } from './CommunityQuestionRequestPage';
import { CommunityCorrectionRequestPageView } from './CommunityCorrectionRequestPage';
import type { CommunityRequestApi } from '../corrections.types';

const shared = vi.hoisted(() => ({ reset: vi.fn(), hook: vi.fn(), ready: true, ids: [] as string[] }));
vi.mock('../../attachments', () => ({
  useAttachmentComposer: (options: unknown) => { shared.hook(options); return { canSubmit: shared.ready, readyIds: shared.ids, reset: shared.reset }; },
  AttachmentComposer: () => null,
}));
afterEach(cleanup);
beforeEach(() => { vi.clearAllMocks(); shared.ready = true; shared.ids = []; });
const languageId = '22222222-2222-4222-8222-222222222222';
const catalog = { listLanguages: vi.fn(async () => [{ id: languageId, code: 'en', slug: 'english', nativeName: 'English', englishName: 'English', vietnameseName: 'English', direction: 'ltr' as const, active: true, launch: true, sortOrder: 1 }]) };
function api(): CommunityRequestApi {
  return { createQuestion: vi.fn(async () => ({ id: 'question-created' }) as never), createCorrectionRequest: vi.fn(async () => ({ post: { id: 'correction-created' } }) as never), getQuestion: vi.fn(), getCorrectionRequest: vi.fn() };
}
function Path() { return <output data-testid='path'>{useLocation().pathname}</output>; }
function element(kind: 'Question' | 'Correction', transport: CommunityRequestApi) {
  const View = kind === 'Question' ? CommunityQuestionRequestPageView : CommunityCorrectionRequestPageView;
  return <MemoryRouter><View api={transport} catalogApi={catalog} actorKey='actor-a' attachments={{ enabled: true }}/><Path/></MemoryRouter>;
}
async function fill(container: HTMLElement, kind: 'Question' | 'Correction') {
  await screen.findByRole('option', { name: /English/ });
  fireEvent.change(container.querySelector('#'+kind.toLowerCase()+'-language')!, { target: { value: 'en' } });
  fireEvent.change(container.querySelector(kind === 'Question' ? '#question-content' : '#correction-original-text')!, { target: { value: '  Original text\n  ' } });
  if (kind === 'Correction') fireEvent.click(container.querySelector('input[name="correction-intent"][value="GRAMMAR"]')!);
}
for (const kind of ['Question', 'Correction'] as const) {
  it(kind+' sends only ordered READY IDs with the unchanged original text', async () => {
    shared.ids = ['33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];
    const transport = api(), view = render(element(kind, transport)); await fill(view.container, kind);
    fireEvent.submit(view.container.querySelector('form')!);
    await waitFor(() => expect(kind === 'Question' ? transport.createQuestion : transport.createCorrectionRequest).toHaveBeenCalledWith(expect.objectContaining({ attachmentIds: shared.ids, [kind === 'Question' ? 'content' : 'originalText']: '  Original text\n  ' })));
    expect(shared.hook).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true, scope: { kind: 'COMMUNITY', postType: kind === 'Question' ? 'QUESTION' : 'CORRECTION_REQUEST', languageId, visibility: 'PUBLIC' } }));
    await waitFor(() => expect(shared.reset).toHaveBeenCalledOnce());
  });
  it(kind+' blocks submission while any selected file is not ready', async () => {
    shared.ready = false;
    const transport = api(), view = render(element(kind, transport)); await fill(view.container, kind);
    expect(view.container.querySelector('button[type="submit"]')).toBeDisabled();
    fireEvent.submit(view.container.querySelector('form')!);
    expect(kind === 'Question' ? transport.createQuestion : transport.createCorrectionRequest).not.toHaveBeenCalled();
  });
}
it('locks parent payload fields while sending and ignores an obsolete API response', async () => {
  let finish!: (value: never) => void;
  const first = api(); first.createQuestion = vi.fn(() => new Promise<never>(resolve => { finish = resolve; }));
  const view = render(element('Question', first)); await fill(view.container, 'Question');
  fireEvent.submit(view.container.querySelector('form')!);
  expect(view.container.querySelector('#question-language')).toBeDisabled();
  expect(view.container.querySelector('#question-content')).toBeDisabled();
  const second = api(); view.rerender(element('Question', second));
  await waitFor(() => expect(view.container.querySelector('#question-content')).not.toBeDisabled());
  await act(async () => { finish({ id: 'obsolete' } as never); });
  expect(screen.getByTestId('path')).toHaveTextContent('/');
  expect(screen.getByTestId('path')).not.toHaveTextContent('obsolete');
  expect(shared.reset).not.toHaveBeenCalled();
});
