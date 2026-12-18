import { Button } from '../../../components/ui/Button';
import { useUiLocale } from '../../ui-locale/UiLocaleProvider';
import { attachmentCopy } from '../attachment-copy';
import { useAttachmentPreview, type AttachmentPreviewOptions } from '../hooks/use-attachment-preview';
import styles from './AttachmentPreview.module.css';
/** allowed must come from current parent eligibility. Anonymous is only for currently public Community content. */
export function AttachmentPreview(props:AttachmentPreviewOptions){
  const {locale}=useUiLocale(),copy=attachmentCopy(locale),view=useAttachmentPreview(props);
  if(!props.allowed||!props.accessKey)return null;
  if(view.error)return <div className={styles.preview}><p className={styles.error} role='status'>{copy.readError}</p><Button variant='secondary' size='sm' onClick={()=>{void view.retry();}}>{copy.retry}</Button></div>;
  return <figure className={styles.preview}>
    {view.loading&&<p role='status'>{copy.loading}</p>}
    {view.url&&(props.attachment.format==='IMAGE'||view.kind==='preview')&&<img src={view.url} alt={props.attachment.alt||copy.preview}/>}
    {view.url&&props.attachment.format==='VIDEO'&&view.kind==='content'&&<video controls playsInline preload='metadata' src={view.url} aria-label={props.attachment.alt||copy.openVideo}/>}
    {props.attachment.format==='TEXT'&&view.url?<a href={view.url} download='attachment.txt'>{copy.download}</a>:props.attachment.format!=='IMAGE'&&view.kind!=='content'&&<Button variant='secondary' size='sm' loading={view.loading} onClick={()=>{void view.loadContent();}}>{props.attachment.format==='VIDEO'?copy.openVideo:copy.load}</Button>}
    {view.url&&props.attachment.caption&&<figcaption>{props.attachment.caption}</figcaption>}
  </figure>;
}
