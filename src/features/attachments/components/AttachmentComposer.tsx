import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Paperclip } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { useUiLocale } from '../../ui-locale/UiLocaleProvider';
import { attachmentCopy } from '../attachment-copy';
import type { AttachmentComposerController } from '../hooks/use-attachment-composer';
import { AttachmentItem } from './AttachmentItem';
import styles from './AttachmentComposer.module.css';
export function AttachmentComposer({composer,disabled=false,retainedCount=0,children}:{composer:AttachmentComposerController;disabled?:boolean;retainedCount?:number;children?:ReactNode}) {
  const {locale}=useUiLocale(),copy=attachmentCopy(locale),id=useId();
  const input=useRef<HTMLInputElement>(null),button=useRef<HTMLButtonElement>(null),list=useRef<HTMLOListElement>(null),removedIndex=useRef<number|null>(null);
  useEffect(()=>{
    if(removedIndex.current===null)return;
    const controls=list.current?.querySelectorAll<HTMLButtonElement>('button[data-remove]');
    const next=controls?.[Math.min(removedIndex.current,(controls?.length??0)-1)];(next??button.current)?.focus();removedIndex.current=null;
  },[composer.items]);
  const accept=composer.allowedFormats.flatMap(format=>format==='IMAGE'?['.jpg','.jpeg','.png','.webp']:format==='VIDEO'?['.mp4']:['.txt']).join(',');
  const limits=[...composer.allowedFormats.map(format=>format==='IMAGE'?copy.imageLimit:format==='VIDEO'?copy.videoLimit:copy.textLimit),copy.parentLimit,...composer.allowedFormats.includes('VIDEO')?[copy.videoCountLimit]:[]].join(' · ');
  return <section className={styles.composer} aria-label={copy.list}>
    <div className={styles.picker}>
      <Button ref={button} variant='secondary' disabled={disabled||!composer.enabled||composer.items.length+retainedCount>=4} onClick={()=>input.current?.click()} aria-describedby={id+'-limits'}><Paperclip size={18} aria-hidden='true'/> {copy.add}</Button>
      <input ref={input} hidden type='file' multiple accept={accept} aria-label={copy.add} disabled={disabled||!composer.enabled} onChange={event=>{composer.addFiles(Array.from(event.currentTarget.files??[]));event.currentTarget.value='';}}/>
      <p id={id+'-limits'} className={styles.hint}>{limits}</p>
    </div>
    <p className={styles.hint}>{copy.privacy}</p>
    {!composer.enabled&&<p className={styles.notice} role='status'>{copy.unavailable}</p>}
    {composer.error&&<p className={styles.error} role='alert'>{copy[composer.error==='video-count'?'videoCount':composer.error==='total-size'?'totalSize':composer.error]}</p>}
    <ol ref={list} className={styles.list} aria-label={copy.list}>
      {children ?? composer.items.map((item,index)=><AttachmentItem key={item.key} item={item} index={index} count={composer.items.length} copy={copy} disabled={disabled} controller={composer} onRemove={()=>{removedIndex.current=index;composer.remove(item.key);}}/>)}
    </ol>
  </section>;
}
