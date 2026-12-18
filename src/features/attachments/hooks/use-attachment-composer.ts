import { useEffect, useRef, useState } from 'react';
import { ApiClientError } from '../../../services/api-client';
import { attachmentApi } from '../attachment.api';
import { allowedAttachmentFormats, validateAttachmentFile, attachmentMetadataIsValid } from '../attachment-validation';
import type { AttachmentApiPort, AttachmentDraft, AttachmentError, AttachmentFormat, AttachmentScope, ComposerAttachment } from '../attachment.types';

export interface AttachmentComposerOptions {
  api?: AttachmentApiPort; actorKey: string | null; scope: AttachmentScope; enabled: boolean;
  allowedFormats?: readonly AttachmentFormat[];
  /** Change when an access generation/session changes without changing the actor or scope ID. */
  contextKey?: string;
  /** Current retained parent files count toward the same client-side limits. */
  retainedFiles?: readonly { format: AttachmentFormat; bytes: number }[];
}
function errorKind(error: unknown): AttachmentError {
  if (error instanceof ApiClientError) {
    if ([401,403,404].includes(error.status)) return 'auth';
    if (error.status === 429) return 'rate';
    if (error.status === 503) return 'unavailable';
    if ([400,409,413,415].includes(error.status)) return 'invalid';
  }
  return 'failed';
}
function processingDelay(signal:AbortSignal):Promise<void> {
  return new Promise((resolve,reject)=>{
    const abort=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);reject(new DOMException('Cancelled','AbortError'));};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},1500);
    signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
  });
}
export function useAttachmentComposer(options: AttachmentComposerOptions) {
  const { api = attachmentApi, actorKey, scope, enabled, contextKey = '' } = options;
  const formats = allowedAttachmentFormats(scope).filter(format => !options.allowedFormats || options.allowedFormats.includes(format));
  const identity = JSON.stringify([actorKey,scope,contextKey,enabled,formats]);
  const [items,setItems] = useState<ComposerAttachment[]>([]), [error,setError] = useState<AttachmentError|null>(null);
  const entries = useRef<ComposerAttachment[]>([]), generation = useRef(0), context = useRef(identity);
  const contextApi=useRef(api),latestIdentity=useRef(identity),latestApi=useRef(api);
  latestIdentity.current=identity;latestApi.current=api;
  const sameContext=()=>latestIdentity.current===identity&&latestApi.current===api&&context.current===identity&&contextApi.current===api;
  const active = useRef<{key:string;controller:AbortController}>(), denied = useRef(false);
  const retirement = useRef(new Set<AbortController>());
  const metadataRecovery = useRef(new Set<string>());
  const publish = (next:ComposerAttachment[]) => { entries.current = next; setItems(next); };
  const update = (key:string,patch:Partial<ComposerAttachment>) => publish(entries.current.map(item => item.key === key ? {...item,...patch} : item));
  const release = (item:ComposerAttachment) => { if (item.previewUrl) URL.revokeObjectURL(item.previewUrl); };
  const dispose = (render:boolean) => {
    generation.current++; active.current?.controller.abort();active.current = undefined;
    for (const controller of retirement.current) controller.abort();retirement.current.clear();
    metadataRecovery.current.clear();
    entries.current.forEach(release);entries.current = [];if (render) setItems([]);
  };
  useEffect(() => {
    context.current = identity;contextApi.current=api;denied.current = false;setError(null);setItems([]);
    return () => dispose(false);
    // Identity is the complete scalar fence. Unstable host scope objects cannot reset a draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[identity,api]);

  useEffect(() => {
    if (active.current || !enabled || !actorKey || denied.current || context.current !== identity) return;
    const item = entries.current.find(entry => entry.phase === 'queued');if (!item) return;
    const controller = new AbortController(),epoch = generation.current;
    const metadataOnly = metadataRecovery.current.has(item.key);
    let remoteId=item.attachmentId;
    active.current = {key:item.key,controller};
    const current = () => sameContext() && generation.current === epoch && !controller.signal.aborted && entries.current.some(entry => entry.key === item.key);
    const accept = (draft:AttachmentDraft) => {
      if (!current()) return false;
      if (remoteId && draft.id !== remoteId) throw new ApiClientError('Invalid attachment response',409,'ATTACHMENT_STATE_CONFLICT');
      remoteId=draft.id;
      update(item.key,{attachmentId:draft.id,remoteState:draft.state,caption:draft.caption,alt:draft.alt,metadataVersion:draft.metadataVersion});
      if (draft.state === 'REJECTED' || draft.state === 'DELETED') throw new ApiClientError('Attachment rejected',415,'ATTACHMENT_INVALID_CONTENT');
      return true;
    };
    void (async () => {
      try {
        // A retry always reconciles durable status first; never blindly replay an ambiguous PUT.
        const draft = item.attachmentId ? await api.status(item.attachmentId,controller.signal) : await api.initiate({
          clientUploadId:item.clientUploadId,scope,filename:item.file.name.normalize('NFC').trim(),mime:item.file.type,bytes:item.file.size,
        },controller.signal);
        // A failed metadata acknowledgement can only reconcile the same READY draft.
        if (metadataOnly && (draft.state !== 'READY' || draft.format !== item.format || draft.expectedBytes !== item.file.size || !Number.isSafeInteger(draft.metadataVersion) || draft.metadataVersion < (item.metadataVersion ?? 0)))
          throw new ApiClientError('Invalid metadata status',409,'ATTACHMENT_STATE_CONFLICT');
        if (!accept(draft)) return;
        if (draft.state === 'READY') { metadataRecovery.current.delete(item.key);update(item.key,{phase:'ready',error:undefined});return; }
        if (draft.state === 'TEMPORARY' || draft.state === 'UPLOADING') {
          update(item.key,{phase:'uploading',transferredBytes:0,error:undefined});
          const uploaded = await api.upload(draft.id,item.file,controller.signal,bytes => {
            if (current() && Number.isFinite(bytes)) update(item.key,{transferredBytes:Math.max(0,Math.min(item.file.size,Math.floor(bytes)))});
          },current);
          if (!current()) return;
          update(item.key,{remoteState:uploaded.state});
          if (uploaded.state === 'READY') { update(item.key,{phase:'ready',error:undefined});return; }
        }
        update(item.key,{phase:'pending',error:undefined});
        if (!item.processingRequested) {
          const finalized = await api.finalize(draft.id,controller.signal);
          if (!accept(finalized)) return;
          if (finalized.state === 'READY') { update(item.key,{phase:'ready',error:undefined});return; }
          update(item.key,{processingRequested:true});
        }
        // Bounded status-only polling. Never re-run finalize in an automatic loop.
        for (let attempt=0;attempt<12;attempt++) {
          await processingDelay(controller.signal);if(!current())return;
          const status=await api.status(draft.id,controller.signal);if(!accept(status))return;
          if(status.state==='READY'){update(item.key,{phase:'ready',error:undefined});return;}
        }
        throw new ApiClientError('Processing has not completed',408,'ATTACHMENT_PROCESSING_PENDING');
      } catch (problem) {
        if (!current()) return;
        const kind = errorKind(problem);
        if (kind === 'auth') { denied.current = true;dispose(true);setError('auth'); }
        else update(item.key,{phase:'error',error:kind});
      } finally {
        if (sameContext()&&generation.current === epoch && active.current?.controller === controller) {
          active.current = undefined;setItems([...entries.current]);
        }
      }
    })();
    // Queue and the complete context fence are the lifecycle dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[items,identity,api,enabled,actorKey]);

  const available = enabled && !!actorKey && !denied.current && sameContext() && formats.length > 0;
  const addFiles = (files:readonly File[]) => {
    if (!available||!sameContext()) return;let next = [...entries.current];setError(null);
    for (const file of files) {
      const validation = validateAttachmentFile(file,[...(options.retainedFiles ?? []).map(item => ({format:item.format,file:{size:item.bytes}})),...next],formats);
      if ('error' in validation) { setError(validation.error);continue; }
      let previewUrl:string|undefined;
      if (validation.format !== 'TEXT') { try { previewUrl = URL.createObjectURL(file); } catch { /* A local preview is optional. */ } }
      next.push({key:crypto.randomUUID(),clientUploadId:crypto.randomUUID(),file,format:validation.format,previewUrl,phase:'queued',transferredBytes:0});
    }
    publish(next);
  };
  const retry = (key:string) => {
    if (!available||!sameContext()) return;const item = entries.current.find(entry => entry.key === key);
    if (item && ['error','cancelled','pending'].includes(item.phase) && active.current?.key !== key) update(key,{phase:'queued',error:undefined});
  };
  const cancel = (key:string) => {
    if(!sameContext())return;
    if (active.current?.key === key) active.current.controller.abort();
    update(key,{phase:'cancelled'});
    // Cancellation ends local work; it does not claim remote rollback/deletion. Retry reconciles first.
  };
  const remove = (key:string) => {
    if(!sameContext())return;
    const item = entries.current.find(entry => entry.key === key);if (!item) return;
    if (active.current?.key === key) active.current.controller.abort();
    metadataRecovery.current.delete(key);
    release(item);publish(entries.current.filter(entry => entry.key !== key));
    if (!item.attachmentId || !available) return;
    const controller = new AbortController(),epoch = generation.current;retirement.current.add(controller);
    void api.remove(item.attachmentId,controller.signal).catch(problem => {
      if (!sameContext()||epoch !== generation.current || controller.signal.aborted) return;
      if (errorKind(problem) === 'auth') { denied.current = true;dispose(true);setError('auth'); }
      else setError(errorKind(problem));
    }).finally(() => retirement.current.delete(controller));
  };
  const move = (key:string,direction:-1|1) => {
    if(!sameContext())return;
    const next = [...entries.current],index = next.findIndex(item => item.key === key),target = index + direction;
    if (index < 0 || target < 0 || target >= next.length) return;
    [next[index],next[target]] = [next[target],next[index]];publish(next);
  };
  const saveMetadata=async(key:string,input:{caption:string;alt:string})=>{
    if(!available||!sameContext()||!api.updateMetadata)return;
    const item=entries.current.find(entry=>entry.key===key);
    if(!item?.attachmentId||item.phase!=='ready'||item.savingMetadata||item.metadataVersion===undefined)return;
    if(!attachmentMetadataIsValid(input)){update(key,{error:'invalid'});return;}
    const controller=new AbortController(),epoch=generation.current;retirement.current.add(controller);
    const current=()=>sameContext()&&epoch===generation.current&&!controller.signal.aborted&&entries.current.some(entry=>entry.key===key);
    update(key,{savingMetadata:true,error:undefined});
    try{
      // Metadata has its own versioned PATCH. Never mutate/replay the original initiation fingerprint.
      const draft=await api.updateMetadata(item.attachmentId,{expectedMetadataVersion:item.metadataVersion,...input},controller.signal);
      if(current())update(key,{caption:draft.caption,alt:draft.alt,metadataVersion:draft.metadataVersion});
    }catch(problem){
      if(current()){
        if(errorKind(problem)==='auth'){denied.current=true;dispose(true);setError('auth');}
        else { metadataRecovery.current.add(key);update(key,{phase:'error',error:errorKind(problem)}); }
      }
    }finally{retirement.current.delete(controller);if(current())update(key,{savingMetadata:false});}
  };
  const visible = sameContext() ? items : [];
  const canSubmit = visible.every(item => item.phase === 'ready' && !!item.attachmentId&&!item.savingMetadata&&!item.error)&&new Set(visible.map(item=>item.attachmentId)).size===visible.length;
  return {
    items:visible,error:sameContext()?error:null,addFiles,retry,cancel,remove,move,saveMetadata,canEditMetadata:!!api.updateMetadata,
    /** Local reset after a successful parent bind/close. Never delete a newly bound attachment. */
    reset:() => {if(sameContext())dispose(true);},readyIds:canSubmit ? visible.map(item => item.attachmentId!) : [],
    canSubmit,isBusy:visible.some(item => ['queued','uploading','pending'].includes(item.phase)),
    enabled:available,allowedFormats:formats,
  };
}
export type AttachmentComposerController = ReturnType<typeof useAttachmentComposer>;
