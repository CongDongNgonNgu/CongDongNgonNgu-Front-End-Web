import { attachmentCopy } from '../attachment-copy';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AttachmentReadApiPort, AttachmentReference } from '../attachment.types';
import { AttachmentPreview } from './AttachmentPreview';
const attachment:AttachmentReference={id:'a1',format:'IMAGE',caption:'private caption',alt:'private description'};
beforeEach(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:vi.fn(()=> 'blob:reader')});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:vi.fn()});});
afterEach(cleanup);
it('shows media/alt/caption only after current read succeeds, then clears all on access change',async()=>{
  let finish!:(blob:Blob)=>void;const api:AttachmentReadApiPort={read:vi.fn(()=>new Promise<Blob>(resolve=>{finish=resolve;}))};
  const props={attachment,api,allowed:true,authenticated:true,accessKey:'u1:parent'};const {rerender}=render(<AttachmentPreview {...props}/>);
  expect(screen.queryByText('private caption')).not.toBeInTheDocument();await act(async()=>finish(new Blob(['image'],{type:'image/webp'})));
  expect(screen.getByAltText('private description')).toHaveAttribute('src','blob:reader');expect(screen.getByText('private caption')).toBeInTheDocument();
  rerender(<AttachmentPreview {...props} allowed={false} accessKey='u2:parent'/>);expect(screen.queryByText('private caption')).not.toBeInTheDocument();expect(screen.queryByRole('img')).not.toBeInTheDocument();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:reader');
});
it('never renders text file bytes inline; explicit content read offers a generated safe download',async()=>{
  const user=userEvent.setup(),api:AttachmentReadApiPort={read:vi.fn().mockResolvedValue(new Blob(['SECRET_FILE_BYTES'],{type:'application/octet-stream'}))};
  render(<AttachmentPreview attachment={{...attachment,format:'TEXT'}} api={api} allowed authenticated={false} accessKey='currently-public-parent'/>);expect(api.read).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button',{name:'Xem tệp'}));await waitFor(()=>expect(screen.getByRole('link',{name:'Tải tệp văn bản'})).toHaveAttribute('download','attachment.txt'));expect(screen.queryByText('SECRET_FILE_BYTES')).not.toBeInTheDocument();expect(api.read).toHaveBeenCalledWith('a1','content',expect.any(AbortSignal),false,'TEXT');
});


it.each(['IMAGE','TEXT'] as const)('allows keyboard retry after a failed %s read without switching the requested variant',async format=>{
  const copy=attachmentCopy('vi'),user=userEvent.setup(),read=vi.fn<AttachmentReadApiPort['read']>().mockRejectedValueOnce(new Error('temporary network failure')).mockResolvedValueOnce(new Blob(['synthetic'],{type:format==='TEXT'?'application/octet-stream':'image/webp'}));
  render(<AttachmentPreview attachment={{...attachment,format}} api={{read}} allowed authenticated accessKey='same-actor:same-parent'/>);
  if(format==='TEXT')await user.click(screen.getByRole('button',{name:copy.load}));
  await screen.findByText(copy.readError);
  const retry=screen.getByRole('button',{name:copy.retry});await user.tab();expect(retry).toHaveFocus();await user.keyboard('{Enter}');
  if(format==='TEXT')await screen.findByRole('link',{name:copy.download});else await screen.findByAltText(attachment.alt);
  expect(read).toHaveBeenCalledTimes(2);for(const call of read.mock.calls)expect(call.slice(0,2)).toEqual([attachment.id,format==='TEXT'?'content':'preview']);
  expect(screen.queryByText(copy.readError)).not.toBeInTheDocument();
});

it('retries a failed video content read as content after its preview succeeded',async()=>{
  const copy=attachmentCopy('vi'),user=userEvent.setup(),read=vi.fn<AttachmentReadApiPort['read']>().mockResolvedValueOnce(new Blob(['preview'],{type:'image/jpeg'})).mockRejectedValueOnce(new Error('temporary network failure')).mockResolvedValueOnce(new Blob(['video'],{type:'video/mp4'}));
  const {container}=render(<AttachmentPreview attachment={{...attachment,format:'VIDEO'}} api={{read}} allowed authenticated accessKey='same-actor:same-parent'/>);
  await screen.findByAltText(attachment.alt);await user.click(screen.getByRole('button',{name:copy.openVideo}));
  await screen.findByText(copy.readError);await user.click(screen.getByRole('button',{name:copy.retry}));
  await waitFor(()=>expect(container.querySelector('video')).toHaveAttribute('src','blob:reader'));
  expect(read.mock.calls.map(call=>call[1])).toEqual(['preview','content','content']);expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:reader');
});
