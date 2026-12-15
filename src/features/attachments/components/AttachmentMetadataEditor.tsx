import { useEffect, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { AttachmentMetadataFields } from './AttachmentMetadataFields';
import type { AttachmentCopy } from '../attachment-copy';
import type { ComposerAttachment } from '../attachment.types';
import type { AttachmentComposerController } from '../hooks/use-attachment-composer';
import styles from './AttachmentMetadataEditor.module.css';
export function AttachmentMetadataEditor({item,controller,copy,disabled}:{item:ComposerAttachment;controller:AttachmentComposerController;copy:AttachmentCopy;disabled:boolean}){
  const [caption,setCaption]=useState(item.caption??''),[alt,setAlt]=useState(item.alt??'');
  useEffect(()=>{setCaption(item.caption??'');setAlt(item.alt??'');},[item.key,item.metadataVersion,item.caption,item.alt]);
  return <details className={styles.editor}>
    <summary>{copy.metadata}</summary>
    <AttachmentMetadataFields caption={caption} alt={alt} format={item.format} copy={copy} disabled={disabled||!!item.savingMetadata} onChange={value=>{setCaption(value.caption);setAlt(value.alt);}}>
      <Button size='sm' variant='secondary' loading={item.savingMetadata} disabled={disabled||caption===(item.caption??'')&&alt===(item.alt??'')} onClick={()=>{void controller.saveMetadata(item.key,{caption,alt});}}>{copy.saveMetadata}</Button>
    </AttachmentMetadataFields>
  </details>;
}
