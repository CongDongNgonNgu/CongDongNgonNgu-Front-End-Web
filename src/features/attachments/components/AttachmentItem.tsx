import { ArrowDown, ArrowUp, FileText, X } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import type { AttachmentCopy } from '../attachment-copy';
import type { ComposerAttachment } from '../attachment.types';
import type { AttachmentComposerController } from '../hooks/use-attachment-composer';
import { AttachmentMetadataEditor } from './AttachmentMetadataEditor';
import styles from './AttachmentItem.module.css';
export function AttachmentItem({item,index,count,copy,disabled,controller,onRemove}:{item:ComposerAttachment;index:number;count:number;copy:AttachmentCopy;disabled:boolean;controller:AttachmentComposerController;onRemove:()=>void}) {
  const name=item.file.name,size=item.file.size<1048576?(item.file.size/1024).toFixed(1)+' KiB':(item.file.size/1048576).toFixed(1)+' MiB';
  return <li className={styles.item} data-state={item.phase}>
    <div className={styles.preview}>
      {item.previewUrl&&item.format==='IMAGE'?<img src={item.previewUrl} alt=''/>:item.previewUrl&&item.format==='VIDEO'?<video src={item.previewUrl} aria-label={name} controls preload='metadata' playsInline/>:<FileText aria-hidden='true' size={28}/>}
    </div>
    <div className={styles.body}>
      <p className={styles.filename} title={name}>{name}</p>
      <p className={styles.size}>{size}</p>
      {item.previewUrl&&<p className={styles.local}>{copy.local}</p>}
      <p className={styles.status} role='status'>{copy[item.phase]}</p>
      {item.phase==='uploading'&&<><progress aria-label={copy.progress+': '+name} max={item.file.size} value={item.transferredBytes}/><span className={styles.size}>{Math.floor(item.transferredBytes/item.file.size*100)}% · {copy.progress}</span></>}
      {item.error&&<p className={styles.error} role='alert'>{copy[item.error==='video-count'?'videoCount':item.error==='total-size'?'totalSize':item.error]}</p>}
    </div>
    <div className={styles.actions}>
      {['error','cancelled','pending'].includes(item.phase)&&<Button size='sm' variant='secondary' disabled={disabled} onClick={()=>controller.retry(item.key)} aria-label={(item.phase==='pending'?copy.check:copy.retry)+': '+name}>{item.phase==='pending'?copy.check:copy.retry}</Button>}
      {['queued','uploading'].includes(item.phase)&&<Button size='sm' variant='quiet' disabled={disabled} onClick={()=>controller.cancel(item.key)} aria-label={copy.cancel+': '+name}>{copy.cancel}</Button>}
      <Button size='sm' variant='quiet' disabled={disabled||index===0} onClick={()=>controller.move(item.key,-1)} aria-label={copy.up+': '+name}><ArrowUp size={18} aria-hidden='true'/></Button>
      <Button size='sm' variant='quiet' disabled={disabled||index===count-1} onClick={()=>controller.move(item.key,1)} aria-label={copy.down+': '+name}><ArrowDown size={18} aria-hidden='true'/></Button>
      <Button size='sm' variant='quiet' data-remove disabled={disabled} onClick={onRemove} aria-label={copy.remove+': '+name}><X size={18} aria-hidden='true'/></Button>
    </div>
    {item.phase==='ready'&&controller.canEditMetadata&&<AttachmentMetadataEditor item={item} controller={controller} copy={copy} disabled={disabled}/>}
  </li>;
}
