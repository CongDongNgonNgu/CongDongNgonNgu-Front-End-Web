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
