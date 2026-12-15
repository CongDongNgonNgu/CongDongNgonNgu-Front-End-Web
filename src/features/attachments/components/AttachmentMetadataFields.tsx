import {useId,type ReactNode} from 'react';
import {TextInput} from '../../../components/ui/FormControls';
import type {AttachmentCopy} from '../attachment-copy';
import type {AttachmentFormat} from '../attachment.types';
import styles from './AttachmentMetadataEditor.module.css';
export function AttachmentMetadataFields({caption,alt,format,copy,disabled,onChange,children}:{caption:string;alt:string;format:AttachmentFormat;copy:AttachmentCopy;disabled:boolean;onChange:(value:{caption:string;alt:string})=>void;children?:ReactNode}){
 const id=useId();return <div className={styles.fields}>
  <TextInput id={id+'-caption'} label={copy.caption} value={caption} disabled={disabled} onChange={event=>onChange({caption:event.target.value,alt})} aria-describedby={id+'-hint'}/>
  {format!=='TEXT'&&<TextInput id={id+'-alt'} label={copy.alt} value={alt} disabled={disabled} onChange={event=>onChange({caption,alt:event.target.value})} aria-describedby={id+'-hint'}/>}
  <p id={id+'-hint'} className={styles.hint}>{copy.metadataHint}</p>{children}
 </div>;
}
