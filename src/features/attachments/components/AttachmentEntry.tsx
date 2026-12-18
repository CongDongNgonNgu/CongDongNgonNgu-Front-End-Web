import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Overlays';
import { ApiClientError } from '../../../services/api-client';
import { useUiLocale } from '../../ui-locale/UiLocaleProvider';
import { attachmentApi } from '../attachment.api';
import { attachmentCopy } from '../attachment-copy';
import type { AttachmentApiPort } from '../attachment.types';
import type { AttachmentPreviewOptions } from '../hooks/use-attachment-preview';
import { AttachmentPreview } from './AttachmentPreview';
import styles from './AttachmentEntry.module.css';

type Props=AttachmentPreviewOptions&{canRemove?:boolean;removeApi?:Pick<AttachmentApiPort,'remove'>;onRemoved?:()=>void|Promise<void>};
type Phase='idle'|'confirm'|'pending'|'removed'|'error'|'denied';
/** Author-only presentation; the existing DELETE route rechecks the exact live parent. */
export function AttachmentEntry({canRemove=false,removeApi=attachmentApi,onRemoved,...preview}:Props){
 const {locale,t}=useUiLocale(),copy=attachmentCopy(locale);
 const identity=JSON.stringify([preview.attachment.id,preview.accessKey,preview.allowed,preview.authenticated,canRemove]);
 const owner=useRef({identity,removeApi});if(owner.current.identity!==identity||owner.current.removeApi!==removeApi)owner.current={identity,removeApi};
 const [state,setState]=useState<{owner:typeof owner.current;phase:Phase}>({owner:owner.current,phase:'idle'});
 const phase=state.owner===owner.current?state.phase:'idle',active=useRef<AbortController>(),trigger=useRef<HTMLButtonElement>(null),status=useRef<HTMLParagraphElement>(null);
 useEffect(()=>()=>{active.current?.abort();},[identity,removeApi]);
 useEffect(()=>{if(phase==='removed'||phase==='denied')status.current?.focus();},[phase]);
 const eligible=preview.allowed&&preview.authenticated&&!!preview.accessKey&&canRemove;
 const reconcile=()=>{try{void Promise.resolve(onRemoved?.()).catch(()=>{});}catch{/* Parent retains its own refresh/error state. */}};
 const setPhase=(next:Phase)=>setState({owner:owner.current,phase:next});
 const remove=async()=>{
  if(!eligible||phase==='pending'||phase==='removed')return;
  const captured=owner.current,controller=new AbortController();active.current=controller;setPhase('pending');
  const current=()=>owner.current===captured&&!controller.signal.aborted;
  try{await removeApi.remove(preview.attachment.id,controller.signal);if(current()){setPhase('removed');reconcile();}}
  catch(error){if(current()){const denied=error instanceof ApiClientError&&[401,403,404].includes(error.status);setPhase(denied?'denied':'error');if(denied)reconcile();}}
  finally{if(active.current===controller)active.current=undefined;}
 };
 if(!preview.allowed||!preview.accessKey)return null;
 if(phase==='removed'||phase==='denied')return <p ref={status} tabIndex={-1} role='status'>{phase==='removed'?copy.removed:copy.readError}</p>;
 return <div className={styles.entry}>
  <AttachmentPreview {...preview}/>
  {eligible&&<Button ref={trigger} variant='quiet' size='sm' onClick={()=>setPhase('confirm')}>{copy.remove}</Button>}
  {phase==='error'&&<p role='alert'>{copy.failed}</p>}
  <Dialog open={eligible&&(phase==='confirm'||phase==='pending')} title={copy.removeConfirm} closeLabel={t('common.close')} returnFocusRef={trigger}
   onClose={()=>{if(phase==='pending'){active.current?.abort();reconcile();}setPhase('idle');}}>
   <div className={styles.actions}><Button variant='secondary' disabled={phase==='pending'} onClick={()=>setPhase('idle')}>{copy.keep}</Button>
    <Button variant='danger' loading={phase==='pending'} onClick={()=>void remove()}>{copy.remove}</Button></div>
  </Dialog>
 </div>;
}
