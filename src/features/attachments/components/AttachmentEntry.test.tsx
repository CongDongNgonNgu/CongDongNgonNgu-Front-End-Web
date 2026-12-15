import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {ApiClientError} from '../../../services/api-client';
import {attachmentCopy} from '../attachment-copy';
import {AttachmentEntry} from './AttachmentEntry';
const copy=attachmentCopy('vi'),id='11111111-1111-4111-8111-111111111111';
beforeEach(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:vi.fn(()=>'blob:owned-preview')});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:vi.fn()});});afterEach(cleanup);
function props(){return{attachment:{id,format:'IMAGE' as const,caption:'Private caption',alt:'Private alt'},allowed:true,authenticated:true,accessKey:'actor:group:membership',canRemove:true,api:{read:vi.fn(async()=>new Blob(['image'],{type:'image/webp'}))},removeApi:{remove:vi.fn(async(_id:string,_signal:AbortSignal)=>({}))},onRemoved:vi.fn()};}
async function confirm(){fireEvent.click(screen.getByRole('button',{name:copy.remove}));fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:copy.remove}));}
it('never offers removal to a nonauthor and renders nothing after losing parent eligibility',async()=>{
 const p=props(),view=render(<AttachmentEntry {...p} canRemove={false}/>);await screen.findByRole('img');expect(screen.queryByRole('button',{name:copy.remove})).not.toBeInTheDocument();view.rerender(<AttachmentEntry {...p} allowed={false}/>);expect(view.container).toBeEmptyDOMElement();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:owned-preview');expect(p.removeApi.remove).not.toHaveBeenCalled();
});
it('requires explicit confirmation and keeps the file when canceled',async()=>{
 const p=props();render(<AttachmentEntry {...p}/>);await screen.findByRole('img');fireEvent.click(screen.getByRole('button',{name:copy.remove}));fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:copy.keep}));expect(screen.queryByRole('dialog')).not.toBeInTheDocument();expect(p.removeApi.remove).not.toHaveBeenCalled();expect(screen.getByRole('img')).toBeInTheDocument();
});
it('confirmed deletion drops the private preview and reconciles the canonical parent without editing text',async()=>{
 const p=props();render(<AttachmentEntry {...p}/>);await screen.findByRole('img');await confirm();await screen.findByText(copy.removed);expect(p.removeApi.remove).toHaveBeenCalledWith(id,expect.any(AbortSignal));expect(p.removeApi.remove).toHaveBeenCalledOnce();expect(p.onRemoved).toHaveBeenCalledOnce();expect(screen.queryByText('Private caption')).not.toBeInTheDocument();expect(screen.queryByRole('img')).not.toBeInTheDocument();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:owned-preview');
});
it('authorization denial hides the old preview without claiming successful removal',async()=>{
 const p=props();p.removeApi.remove.mockRejectedValue(new ApiClientError('opaque',403,'ATTACHMENT_UNAVAILABLE'));render(<AttachmentEntry {...p}/>);await screen.findByRole('img');await confirm();await screen.findByText(copy.readError);expect(screen.queryByRole('img')).not.toBeInTheDocument();expect(screen.queryByText(copy.removed)).not.toBeInTheDocument();expect(p.onRemoved).toHaveBeenCalledOnce();
});
it('aborts and ignores an old delete acknowledgement after actor or scope changes',async()=>{
 const p=props();let finish!:(value:object)=>void;p.removeApi.remove.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));const view=render(<AttachmentEntry {...p}/>);await screen.findByRole('img');await confirm();await waitFor(()=>expect(p.removeApi.remove).toHaveBeenCalledOnce());const signal=p.removeApi.remove.mock.calls[0][1];view.rerender(<AttachmentEntry {...p} accessKey='different-actor:group:membership' canRemove={false}/>);expect(signal.aborted).toBe(true);await act(async()=>finish({}));expect(p.onRemoved).not.toHaveBeenCalled();expect(screen.queryByText(copy.removed)).not.toBeInTheDocument();
});
it('does not automatically retry an ambiguous failure or expose its internal error',async()=>{
 const p=props();p.removeApi.remove.mockRejectedValue(new Error('private provider details'));render(<AttachmentEntry {...p}/>);await screen.findByRole('img');await confirm();await screen.findByRole('alert');expect(screen.queryByText('private provider details')).not.toBeInTheDocument();expect(p.removeApi.remove).toHaveBeenCalledOnce();expect(screen.getByRole('img')).toBeInTheDocument();
});
