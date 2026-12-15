import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../../services/api-client';
import type { AttachmentApiPort, AttachmentDraft, AttachmentScope } from '../attachment.types';
import { useAttachmentComposer } from './use-attachment-composer';
const scope: AttachmentScope = {kind:'STUDY_GROUP',groupId:'g1'};
const draft = (state:AttachmentDraft['state']='TEMPORARY', id='a1'):AttachmentDraft => ({id,state,format:'IMAGE',expectedBytes:1,filename:'a.png',caption:'',alt:'',metadataVersion:0,expiresAt:'2099-01-01T00:00:00Z'});
const file=()=>new File(['x'],'a.png',{type:'image/png'});
function api():AttachmentApiPort { let next=0;return {initiate:vi.fn().mockImplementation(async()=>draft('TEMPORARY','a'+(++next))),status:vi.fn().mockImplementation(async(id:string)=>draft('PENDING',id)),upload:vi.fn().mockResolvedValue({state:'PENDING'}),finalize:vi.fn().mockImplementation(async(id:string)=>draft('READY',id)),remove:vi.fn().mockResolvedValue({})}; }
beforeEach(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:vi.fn(()=> 'blob:local-preview')});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:vi.fn()});});
afterEach(cleanup);
describe('shared attachment composer lifecycle',()=>{
  it('serializes uploads and never treats transferred bytes as READY',async()=>{
    const port=api();let finish!:(v:{state:'PENDING'})=>void;vi.mocked(port.upload).mockImplementationOnce((_id,_file,_signal,progress)=>{progress(1);return new Promise(r=>{finish=r;});});
    const {result}=renderHook(()=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true}));act(()=>result.current.addFiles([file(),file()]));
    await waitFor(()=>expect(port.upload).toHaveBeenCalledTimes(1));expect(port.initiate).toHaveBeenCalledTimes(1);expect(result.current.items[0].phase).toBe('uploading');expect(result.current.canSubmit).toBe(false);expect(result.current.readyIds).toEqual([]);
    await act(async()=>finish({state:'PENDING'}));await waitFor(()=>expect(result.current.canSubmit).toBe(true));expect(port.upload).toHaveBeenCalledTimes(2);
  });
  it('polls PENDING with bounded GETs only and publishes IDs only after READY',async()=>{
    const port=api();vi.mocked(port.finalize).mockResolvedValueOnce(draft('PENDING'));vi.mocked(port.status).mockResolvedValue(draft('READY'));
    const {result}=renderHook(()=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true}));act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(result.current.items[0].phase).toBe('pending'));expect(result.current.canSubmit).toBe(false);
    await waitFor(()=>expect(result.current.canSubmit).toBe(true),{timeout:3500});expect(port.finalize).toHaveBeenCalledTimes(1);expect(port.status).toHaveBeenCalledTimes(1);expect(port.upload).toHaveBeenCalledTimes(1);
  });
  it('reconciles an ambiguous PUT before retry and keeps initiation identity stable',async()=>{
    const port=api();vi.mocked(port.upload).mockRejectedValueOnce(new Error('network'));
    const {result}=renderHook(()=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true}));act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(result.current.items[0].phase).toBe('error'));
    const identity=result.current.items[0].clientUploadId;act(()=>result.current.retry(result.current.items[0].key));await waitFor(()=>expect(result.current.canSubmit).toBe(true));expect(port.status).toHaveBeenCalledTimes(1);expect(port.upload).toHaveBeenCalledTimes(1);expect(port.initiate).toHaveBeenCalledTimes(1);expect(result.current.items[0].clientUploadId).toBe(identity);
  });
  it('aborts on account/scope changes, purges preview URLs and rejects late completion',async()=>{
    const port=api();let finish!:(v:AttachmentDraft)=>void;vi.mocked(port.finalize).mockImplementation(()=>new Promise(r=>{finish=r;}));
    const {result,rerender}=renderHook(({actorKey})=>useAttachmentComposer({api:port,actorKey,scope,enabled:true}),{initialProps:{actorKey:'u1'}});act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(port.finalize).toHaveBeenCalled());const signal=vi.mocked(port.finalize).mock.calls[0][1];rerender({actorKey:'u2'});expect(signal.aborted).toBe(true);expect(result.current.items).toEqual([]);expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local-preview');await act(async()=>finish(draft('READY')));expect(result.current.items).toEqual([]);expect(port.remove).not.toHaveBeenCalled();
  });
  it('fail-closes and clears local media when status loses domain access',async()=>{
    const port=api();vi.mocked(port.upload).mockRejectedValueOnce(new Error('network'));vi.mocked(port.status).mockRejectedValueOnce(new ApiClientError('opaque',404,'ATTACHMENT_UNAVAILABLE'));
    const {result}=renderHook(()=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true}));act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(result.current.items[0].phase).toBe('error'));act(()=>result.current.retry(result.current.items[0].key));await waitFor(()=>expect(result.current.items).toEqual([]));expect(result.current.error).toBe('auth');expect(URL.revokeObjectURL).toHaveBeenCalled();
  });
});

it('bounds PENDING polling without repeated finalize or a busy queue loop',async()=>{
  vi.useFakeTimers();
  try{
    const port=api();vi.mocked(port.finalize).mockResolvedValue(draft('PENDING'));
    const {result}=renderHook(()=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true}));
    await act(async()=>{result.current.addFiles([file()]);});
    expect(port.finalize).toHaveBeenCalledTimes(1);
    await act(async()=>{await vi.advanceTimersByTimeAsync(18000);});
    expect(port.status).toHaveBeenCalledTimes(12);expect(port.finalize).toHaveBeenCalledTimes(1);expect(result.current.items[0].phase).toBe('error');expect(result.current.canSubmit).toBe(false);
    await act(async()=>{await vi.advanceTimersByTimeAsync(60000);});expect(port.status).toHaveBeenCalledTimes(12);
  }finally{vi.useRealTimers();}
});
it('API replacement invalidates an unresolved initiation before any following HTTP mutation',async()=>{
  const first=api(),second=api();let finish!:(v:AttachmentDraft)=>void;vi.mocked(first.initiate).mockImplementation(()=>new Promise(r=>{finish=r;}));
  const {result,rerender}=renderHook(({port})=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true}),{initialProps:{port:first}});
  act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(first.initiate).toHaveBeenCalled());const oldReset=result.current.reset;
  rerender({port:second});await act(async()=>finish(draft()));expect(first.upload).not.toHaveBeenCalled();expect(second.upload).not.toHaveBeenCalled();expect(result.current.items).toEqual([]);
  act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(result.current.canSubmit).toBe(true));act(()=>oldReset());expect(result.current.items).toHaveLength(1);
});
it('cancels an original upload and retains an honest cancelled state until explicit retry',async()=>{
  const port=api();vi.mocked(port.upload).mockImplementation((_id,_file,signal)=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('cancelled','AbortError')),{once:true})));
  const {result}=renderHook(()=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true}));
  act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(port.upload).toHaveBeenCalled());
  act(()=>result.current.cancel(result.current.items[0].key));await waitFor(()=>expect(result.current.items[0].phase).toBe('cancelled'));
  expect(port.finalize).not.toHaveBeenCalled();expect(port.remove).not.toHaveBeenCalled();expect(result.current.canSubmit).toBe(false);
  act(()=>result.current.remove(result.current.items[0].key));expect(result.current.items).toEqual([]);expect(URL.revokeObjectURL).toHaveBeenCalled();
});
it('saves caption and alt through versioned PATCH without mutating initiation fingerprint',async()=>{
  const port=api();let finish!:(v:AttachmentDraft)=>void;port.updateMetadata=vi.fn(()=>new Promise<AttachmentDraft>(r=>{finish=r;}));
  const {result}=renderHook(()=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true}));act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(result.current.canSubmit).toBe(true));
  const before=JSON.stringify(vi.mocked(port.initiate).mock.calls[0][0]),identity=result.current.items[0].clientUploadId;
  act(()=>{void result.current.saveMetadata(result.current.items[0].key,{caption:'caption',alt:'accessible description'});});expect(result.current.canSubmit).toBe(false);
  expect(port.updateMetadata).toHaveBeenCalledWith('a1',{expectedMetadataVersion:0,caption:'caption',alt:'accessible description'},expect.any(AbortSignal));
  await act(async()=>finish({...draft('READY'),caption:'caption',alt:'accessible description',metadataVersion:1}));
  expect(result.current.canSubmit).toBe(true);expect(result.current.items[0].metadataVersion).toBe(1);expect(result.current.items[0].clientUploadId).toBe(identity);expect(JSON.stringify(vi.mocked(port.initiate).mock.calls[0][0])).toBe(before);
});
it('aborts metadata custody on scope change and rejects its late response',async()=>{
  const port=api();let finish!:(v:AttachmentDraft)=>void;port.updateMetadata=vi.fn(()=>new Promise<AttachmentDraft>(r=>{finish=r;}));
  const {result,rerender}=renderHook(({key})=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true,contextKey:key}),{initialProps:{key:'membership-generation1'}});act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(result.current.canSubmit).toBe(true));
  act(()=>{void result.current.saveMetadata(result.current.items[0].key,{caption:'private',alt:'private'});});const signal=vi.mocked(port.updateMetadata).mock.calls[0][2];
  rerender({key:'membership-generation2'});expect(signal.aborted).toBe(true);await act(async()=>finish({...draft('READY'),caption:'private',alt:'private',metadataVersion:1}));expect(result.current.items).toEqual([]);expect(URL.revokeObjectURL).toHaveBeenCalled();
});

it('counts retained files and their video/byte budgets before initiating another draft',()=>{
  const port=api();
  const {result,rerender}=renderHook(({retainedFiles})=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true,retainedFiles}),{initialProps:{retainedFiles:Array.from({length:4},()=>({format:'IMAGE' as const,bytes:1})) as {format:'IMAGE'|'VIDEO';bytes:number}[]}});
  act(()=>result.current.addFiles([file()]));expect(result.current.error).toBe('count');expect(port.initiate).not.toHaveBeenCalled();
  rerender({retainedFiles:[{format:'VIDEO',bytes:100}]});act(()=>result.current.addFiles([new File(['x'],'second.mp4',{type:'video/mp4'})]));expect(result.current.error).toBe('video-count');expect(port.initiate).not.toHaveBeenCalled();
  rerender({retainedFiles:[{format:'IMAGE',bytes:16*1048576}]});act(()=>result.current.addFiles([file()]));expect(result.current.error).toBe('total-size');expect(port.initiate).not.toHaveBeenCalled();
});

it.each([['saved',1],['concurrent value',2]] as const)('reconciles metadata failure to authoritative %s without repeating the patch or upload',async(caption,metadataVersion)=>{
  const port=api();port.updateMetadata=vi.fn().mockRejectedValue(new TypeError('ack lost'));
  vi.mocked(port.status).mockResolvedValue({...draft('READY'),caption,alt:'latest',metadataVersion});
  const {result}=renderHook(()=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true}));
  act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(result.current.canSubmit).toBe(true));
  const before={...result.current.items[0]};
  await act(()=>result.current.saveMetadata(before.key,{caption:'saved',alt:'latest'}));
  expect(result.current.items[0].phase).toBe('error');expect(result.current.canSubmit).toBe(false);
  act(()=>result.current.retry(before.key));await waitFor(()=>expect(result.current.canSubmit).toBe(true));
  expect(result.current.items[0]).toMatchObject({attachmentId:before.attachmentId,clientUploadId:before.clientUploadId,caption,alt:'latest',metadataVersion});
  expect(port.status).toHaveBeenCalledOnce();expect(port.updateMetadata).toHaveBeenCalledOnce();
  expect(port.initiate).toHaveBeenCalledOnce();expect(port.upload).toHaveBeenCalledOnce();expect(port.finalize).toHaveBeenCalledOnce();
});
it('keeps metadata reconciliation status-only when a response unexpectedly regresses from READY',async()=>{
  const port=api();port.updateMetadata=vi.fn().mockRejectedValue(new Error('network'));vi.mocked(port.status).mockResolvedValue(draft('TEMPORARY'));
  const {result}=renderHook(()=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true}));act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(result.current.canSubmit).toBe(true));
  const key=result.current.items[0].key;await act(()=>result.current.saveMetadata(key,{caption:'wanted',alt:''}));
  act(()=>result.current.retry(key));await waitFor(()=>expect(port.status).toHaveBeenCalledOnce());
  await waitFor(()=>expect(result.current.items[0].phase).toBe('error'));
  expect(result.current.canSubmit).toBe(false);expect(port.upload).toHaveBeenCalledOnce();expect(port.finalize).toHaveBeenCalledOnce();expect(port.updateMetadata).toHaveBeenCalledOnce();
});

it.each(['account','cancel','unmount'] as const)('fences a pending metadata status recovery on %s',async transition=>{
  const port=api();let finish!:(value:AttachmentDraft)=>void;
  port.updateMetadata=vi.fn().mockRejectedValue(new Error('ack lost'));vi.mocked(port.status).mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const view=renderHook(({actor})=>useAttachmentComposer({api:port,actorKey:actor,scope,enabled:true}),{initialProps:{actor:'u1'}});
  act(()=>view.result.current.addFiles([file()]));await waitFor(()=>expect(view.result.current.canSubmit).toBe(true));
  const key=view.result.current.items[0].key;await act(()=>view.result.current.saveMetadata(key,{caption:'wanted',alt:''}));
  act(()=>view.result.current.retry(key));await waitFor(()=>expect(port.status).toHaveBeenCalledOnce());const signal=vi.mocked(port.status).mock.calls[0][1];
  if(transition==='account')view.rerender({actor:'u2'});else if(transition==='cancel')act(()=>view.result.current.cancel(key));else view.unmount();
  expect(signal.aborted).toBe(true);
  await act(async()=>finish({...draft('READY'),caption:'late-private',metadataVersion:1}));
  expect(view.result.current.items.every(item=>item.caption!=='late-private')).toBe(true);
  if(transition==='account')expect(view.result.current.items).toEqual([]);
  if(transition==='cancel')expect(view.result.current.items[0].phase).toBe('cancelled');
  expect(port.updateMetadata).toHaveBeenCalledOnce();expect(port.upload).toHaveBeenCalledOnce();
});
it('clears metadata recovery on fresh authorization denial without retrying a write',async()=>{
  const port=api();port.updateMetadata=vi.fn().mockRejectedValue(new Error('ack lost'));vi.mocked(port.status).mockRejectedValue(new ApiClientError('denied',403,'UNAVAILABLE'));
  const {result}=renderHook(()=>useAttachmentComposer({api:port,actorKey:'u1',scope,enabled:true}));act(()=>result.current.addFiles([file()]));await waitFor(()=>expect(result.current.canSubmit).toBe(true));
  const key=result.current.items[0].key;await act(()=>result.current.saveMetadata(key,{caption:'wanted',alt:''}));act(()=>result.current.retry(key));
  await waitFor(()=>expect(result.current.error).toBe('auth'));expect(result.current.items).toEqual([]);expect(result.current.readyIds).toEqual([]);expect(port.updateMetadata).toHaveBeenCalledOnce();
});
