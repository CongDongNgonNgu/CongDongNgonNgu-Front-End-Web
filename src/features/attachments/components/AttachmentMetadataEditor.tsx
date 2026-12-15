import { useEffect, useId, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { TextInput } from '../../../components/ui/FormControls';
import type { AttachmentCopy } from '../attachment-copy';
import type { ComposerAttachment } from '../attachment.types';
import type { AttachmentComposerController } from '../hooks/use-attachment-composer';
import styles from './AttachmentMetadataEditor.module.css';
export function AttachmentMetadataEditor({item,controller,copy,disabled}:{item:ComposerAttachment;controller:AttachmentComposerController;copy:AttachmentCopy;disabled:boolean}){
  const id=useId(),[caption,setCaption]=useState(item.caption??''),[alt,setAlt]=useState(item.alt??'');
  useEffect(()=>{setCaption(item.caption??'');setAlt(item.alt??'');},[item.key,item.metadataVersion,item.caption,item.alt]);
  return <details className={styles.editor}>
    <summary>{copy.metadata}</summary>
    <div className={styles.fields}>
      <TextInput id={id+'-caption'} label={copy.caption} value={caption} disabled={disabled||item.savingMetadata} onChange={event=>setCaption(event.target.value)} aria-describedby={id+'-hint'}/>
      {item.format!=='TEXT'&&<TextInput id={id+'-alt'} label={copy.alt} value={alt} disabled={disabled||item.savingMetadata} onChange={event=>setAlt(event.target.value)} aria-describedby={id+'-hint'}/>}
      <p id={id+'-hint'} className={styles.hint}>{copy.metadataHint}</p>
      <Button size='sm' variant='secondary' loading={item.savingMetadata} disabled={disabled||caption===(item.caption??'')&&alt===(item.alt??'')} onClick={()=>{void controller.saveMetadata(item.key,{caption,alt});}}>{copy.saveMetadata}</Button>
    </div>
  </details>;
}
