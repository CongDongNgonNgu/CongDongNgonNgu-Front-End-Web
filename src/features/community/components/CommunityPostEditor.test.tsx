import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../../services/api-client';
import { translate } from '../../ui-locale/ui-locale';
import { attachmentCopy } from '../../attachments/attachment-copy';
import type { AttachmentApiPort, AttachmentDraft } from '../../attachments';
import type { CommunityPost } from '../community.types';
import { CommunityPostEditor } from './CommunityPostEditor';
afterEach(cleanup);
const actor='11111111-1111-4111-8111-111111111111',languageId='22222222-2222-4222-8222-222222222222';
const ids=['33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444'];
const nextId='55555555-5555-4555-8555-555555555555',copy=attachmentCopy('vi');
const save=translate('vi','community.detail.save.changes'),cancel=translate('vi','community.detail.cancel');
const post:CommunityPost={id:'66666666-6666-4666-8666-666666666666',author:{id:actor,displayName:'Actor'},targetLanguage:{code:'en',slug:'english',nativeName:'English',englishName:'English',vietnameseName:'English',direction:'ltr'},postType:'DISCUSSION',content:'Original text',cefrLevel:null,topic:null,visibility:'PRIVATE',createdAt:'2026-12-15',updatedAt:'2026-12-15',editedAt:null,canonicalPath:null,isShareable:false,isOwner:true,helpfulCount:0,viewerReacted:false,commentCount:0,isSaved:false,attachments:ids.map(id=>({id,format:'TEXT',caption:'',alt:''}))};
function draft(id:string,state:AttachmentDraft['state']='READY'):AttachmentDraft{return{id,state,format:'TEXT',expectedBytes:5,filename:id+'.txt',caption:'',alt:'',metadataVersion:0,expiresAt:'2026-12-16T00:00:00Z'};}
function setup(overrides:Partial<AttachmentApiPort>={}){
 const media:AttachmentApiPort={status:vi.fn(async id=>draft(id)),initiate:vi.fn(async()=>draft(nextId,'TEMPORARY')),upload:vi.fn(async()=>({state:'PENDING' as const})),finalize:vi.fn(async()=>draft(nextId)),remove:vi.fn(async()=>({})),...overrides};
 const api={updatePost:vi.fn(async()=>({...post,content:'Updated text'}))},onSaved=vi.fn(),onCancel=vi.fn();
 const catalogApi={listLanguages:vi.fn(async()=>[{id:languageId,code:'en',slug:'english',nativeName:'English',englishName:'English',vietnameseName:'English',direction:'ltr' as const,active:true,launch:true,sortOrder:1}])};
 const props={post,actorId:actor,api,attachments:{enabled:true,api:media},catalogApi,onSaved,onCancel};
 return{...props,media};
}
it('saves reordered retained files and text atomically without deleting before acknowledgement',async()=>{
 const p=setup();render(<CommunityPostEditor {...p}/>);await screen.findByText(ids[0]+'.txt');
 fireEvent.click(screen.getByRole('button',{name:copy.up+': '+ids[1]+'.txt'}));
 fireEvent.change(screen.getByRole('textbox',{name:translate('vi','community.detail.content')}),{target:{value:' Updated text '}});
 expect(p.media.remove).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:save}));
 await waitFor(()=>expect(p.api.updatePost).toHaveBeenCalledWith(post.id,expect.objectContaining({content:'Updated text',attachmentIds:[ids[1],ids[0]],visibility:'PRIVATE'})));
 expect(p.onSaved).toHaveBeenCalledOnce();expect(p.media.remove).not.toHaveBeenCalled();
});
it('removes retained references locally and sends an explicit empty replacement set only on save',async()=>{
 const p=setup();render(<CommunityPostEditor {...p}/>);await screen.findByText(ids[0]+'.txt');
 for(const id of ids)fireEvent.click(screen.getByRole('button',{name:copy.remove+': '+id+'.txt'}));
 expect(p.api.updatePost).not.toHaveBeenCalled();expect(p.media.remove).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:save}));await waitFor(()=>expect(p.api.updatePost).toHaveBeenCalledWith(post.id,expect.objectContaining({attachmentIds:[]})));
});
it('adds a real File through the shared upload protocol and orders it among retained files',async()=>{
 const p=setup(),view=render(<CommunityPostEditor {...p}/>);await screen.findByText(ids[0]+'.txt');
 fireEvent.change(view.container.querySelector('input[type=file]')!,{target:{files:[new File(['hello'],'new.txt',{type:'text/plain'})]}});
 await waitFor(()=>expect(p.media.finalize).toHaveBeenCalledOnce());
 await waitFor(()=>expect(screen.getByRole('button',{name:save})).toBeEnabled());
 fireEvent.click(screen.getByRole('button',{name:copy.up+': new.txt'}));fireEvent.click(screen.getByRole('button',{name:copy.up+': new.txt'}));
 fireEvent.click(screen.getByRole('button',{name:save}));await waitFor(()=>expect(p.api.updatePost).toHaveBeenCalledWith(post.id,expect.objectContaining({attachmentIds:[nextId,...ids]})));
 expect(p.media.initiate).toHaveBeenCalledWith(expect.objectContaining({scope:{kind:'COMMUNITY',postType:'DISCUSSION',visibility:'PRIVATE',languageId}}),expect.any(AbortSignal));
 expect(p.media.remove).not.toHaveBeenCalled();
});
it('canceling retained edits never deletes the bound files or updates the parent',async()=>{
 const p=setup();render(<CommunityPostEditor {...p}/>);await screen.findByText(ids[0]+'.txt');fireEvent.click(screen.getByRole('button',{name:copy.remove+': '+ids[0]+'.txt'}));fireEvent.click(screen.getByRole('button',{name:cancel}));
 expect(p.onCancel).toHaveBeenCalledOnce();expect(p.media.remove).not.toHaveBeenCalled();expect(p.api.updatePost).not.toHaveBeenCalled();
});
it('clears private editor data and blocks save when fresh metadata loses access',async()=>{
 const p=setup({status:vi.fn(async()=>{throw new ApiClientError('opaque',404,'ATTACHMENT_UNAVAILABLE');})});render(<CommunityPostEditor {...p}/>);
 await screen.findByRole('alert');expect(screen.getByRole('textbox',{name:translate('vi','community.detail.content')})).toHaveValue('');expect(screen.getByRole('button',{name:save})).toBeDisabled();expect(screen.queryByText(ids[0]+'.txt')).not.toBeInTheDocument();expect(p.api.updatePost).not.toHaveBeenCalled();
});
it('ignores an old parent acknowledgement after actor ownership changes',async()=>{
 const p=setup();let finish!:(post:CommunityPost)=>void;p.api.updatePost.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));const view=render(<CommunityPostEditor {...p}/>);await screen.findByText(ids[0]+'.txt');fireEvent.click(screen.getByRole('button',{name:save}));await waitFor(()=>expect(p.api.updatePost).toHaveBeenCalledOnce());
 view.rerender(<CommunityPostEditor {...p} actorId='different-actor'/>);await act(async()=>finish(post));expect(p.onSaved).not.toHaveBeenCalled();expect(view.container).toBeEmptyDOMElement();
});

it('purges editor data when the upload itself loses authorization and cannot save retained IDs',async()=>{
 const p=setup({upload:vi.fn(async()=>{throw new ApiClientError('opaque',401,'AUTH_SESSION_EXPIRED');})}),view=render(<CommunityPostEditor {...p}/>);await screen.findByText(ids[0]+'.txt');
 await waitFor(()=>expect(view.container.querySelector('input[type=file]')).toBeEnabled());
 fireEvent.change(view.container.querySelector('input[type=file]')!,{target:{files:[new File(['hello'],'new.txt',{type:'text/plain'})]}});
 await waitFor(()=>expect(p.media.upload).toHaveBeenCalledOnce());
 await waitFor(()=>expect(screen.getByRole('textbox',{name:translate('vi','community.detail.content')})).toHaveValue(''));expect(screen.getByRole('button',{name:save})).toBeDisabled();expect(screen.queryByText(ids[0]+'.txt')).not.toBeInTheDocument();expect(p.api.updatePost).not.toHaveBeenCalled();
});

it('stages retained caption edits and commits their optimistic versions with the parent once',async()=>{
 const p=setup();render(<CommunityPostEditor {...p}/>);const row=(await screen.findByText(ids[0]+'.txt')).closest('li')!;fireEvent.click(within(row).getByText(copy.metadata));fireEvent.change(within(row).getByLabelText(copy.caption),{target:{value:'New retained caption'}});
 expect(p.api.updatePost).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:save}));await waitFor(()=>expect(p.api.updatePost).toHaveBeenCalledWith(post.id,expect.objectContaining({attachmentIds:ids,attachmentMetadata:[{id:ids[0],expectedMetadataVersion:0,caption:'New retained caption',alt:''}]})));expect(p.onSaved).toHaveBeenCalledOnce();
});
it('rejects invalid retained metadata before attempting a parent mutation',async()=>{
 const p=setup();render(<CommunityPostEditor {...p}/>);const row=(await screen.findByText(ids[0]+'.txt')).closest('li')!;fireEvent.click(within(row).getByText(copy.metadata));fireEvent.change(within(row).getByLabelText(copy.caption),{target:{value:'x'.repeat(501)}});fireEvent.click(screen.getByRole('button',{name:save}));await screen.findByText(copy.invalid);expect(p.api.updatePost).not.toHaveBeenCalled();expect(p.media.remove).not.toHaveBeenCalled();
});
it('retains caption and original IDs after an optimistic parent conflict without replaying automatically',async()=>{
 const p=setup();p.api.updatePost.mockRejectedValue(new ApiClientError('opaque',409,'ATTACHMENT_STATE_CONFLICT'));render(<CommunityPostEditor {...p}/>);const row=(await screen.findByText(ids[0]+'.txt')).closest('li')!;fireEvent.click(within(row).getByText(copy.metadata));fireEvent.change(within(row).getByLabelText(copy.caption),{target:{value:'Keep my caption'}});fireEvent.click(screen.getByRole('button',{name:save}));await screen.findByRole('alert');expect(within(row).getByLabelText(copy.caption)).toHaveValue('Keep my caption');expect(p.api.updatePost).toHaveBeenCalledOnce();expect(p.onSaved).not.toHaveBeenCalled();expect(p.media.remove).not.toHaveBeenCalled();
});
