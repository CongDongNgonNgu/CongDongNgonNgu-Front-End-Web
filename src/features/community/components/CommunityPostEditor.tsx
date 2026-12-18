import { AttachmentMetadataFields } from '../../attachments/components/AttachmentMetadataFields';
import { attachmentMetadataIsValid } from '../../attachments/attachment-validation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { ApiClientError } from '../../../services/api-client';
import { languageApi } from '../../languages/api/language-api';
import type { LanguageCatalogItem } from '../../languages/languages.types';
import { useUiLocale } from '../../ui-locale/UiLocaleProvider';
import { AttachmentComposer, AttachmentPreview, attachmentApi, useAttachmentComposer, type AttachmentDraft } from '../../attachments';
import { AttachmentItem } from '../../attachments/components/AttachmentItem';
import { attachmentCopy } from '../../attachments/attachment-copy';
import type { RequestAttachmentOptions } from '../hooks/use-request-attachments';
import type { CommunityPost, CommunityPostUpdateInput } from '../community.types';
import styles from './CommunityPostEditor.module.css';

type Props = {
  post: CommunityPost; actorId: string | null;
  api: {updatePost(id:string,input:CommunityPostUpdateInput):Promise<CommunityPost>};
  attachments?: RequestAttachmentOptions;
  catalogApi?: {listLanguages():Promise<LanguageCatalogItem[]>};
  onSaved(post:CommunityPost):void; onCancel():void;
};
export function CommunityPostEditor({post,actorId,api,attachments,catalogApi=languageApi,onSaved,onCancel}:Props) {
  const {t,locale}=useUiLocale(),copy=attachmentCopy(locale),media=attachments?.api??attachmentApi;
  const permitted=!!actorId&&post.isOwner&&post.author.id===actorId;
  const enabled=permitted&&attachments?.enabled===true;
  const identity=JSON.stringify([actorId,post.id,post.updatedAt,post.visibility,post.postType,enabled,attachments?.allowedFormats]);
  const owner=useRef({identity,api,media,catalogApi});
  if(owner.current.identity!==identity||owner.current.api!==api||owner.current.media!==media||owner.current.catalogApi!==catalogApi)owner.current={identity,api,media,catalogApi};
  const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const [metadataEdits,setMetadataEdits]=useState<Record<string,{caption:string;alt:string}>>({});
  const [content,setContent]=useState(post.content),[retained,setRetained]=useState<AttachmentDraft[]>([]),[languageId,setLanguageId]=useState('');
  const [order,setOrder]=useState<string[]>((post.attachments??[]).map(file=>'b:'+file.id));
  const [loading,setLoading]=useState(enabled),[denied,setDenied]=useState(false),[loadError,setLoadError]=useState(false),[reload,setReload]=useState(0);
  const [saving,setSaving]=useState(false),[error,setError]=useState<string|null>(null);
  const loadedOwner=useRef<typeof owner.current>();
  useEffect(()=>{
    const captured=owner.current,controller=new AbortController();loadedOwner.current=undefined;setMetadataEdits({});setRetained([]);setLanguageId('');setDenied(false);setLoadError(false);setLoading(enabled);
    if(!enabled)return()=>controller.abort();
    const current=()=>alive.current&&owner.current===captured&&!controller.signal.aborted;
    void Promise.all([catalogApi.listLanguages(),Promise.all((post.attachments??[]).map(file=>media.status(file.id,controller.signal)))]).then(([languages,files])=>{
      if(!current())return;
      const language=languages.find(item=>item.active&&item.code===post.targetLanguage.code);
      if(!language?.id||files.some((file,index)=>file.id!==post.attachments?.[index].id||file.state!=='READY'||!Number.isSafeInteger(file.expectedBytes)||file.expectedBytes<1))throw new Error('Unavailable edit attachments');
      setLanguageId(language.id);setRetained(files);setOrder(files.map(file=>'b:'+file.id));loadedOwner.current=captured;
    }).catch(problem=>{if(current()){setRetained([]);setLoadError(true);if(problem instanceof ApiClientError&&[401,403,404].includes(problem.status)){setDenied(true);setMetadataEdits({});setContent('');}}}).finally(()=>{if(current())setLoading(false);});
    return()=>controller.abort();
  // The complete scalar and port identities fence metadata and draft ownership.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[identity,api,media,catalogApi,reload]);
  const editorRef=useRef<HTMLDivElement>(null),removedIndex=useRef<number|null>(null);
  const ready=enabled&&!loading&&!loadError&&!denied&&loadedOwner.current===owner.current;
  const composer=useAttachmentComposer({...attachments,actorKey:permitted?actorId:null,scope:{kind:'COMMUNITY',postType:post.postType,languageId,visibility:post.visibility},enabled:ready,contextKey:identity,retainedFiles:retained.map(file=>({format:file.format,bytes:file.expectedBytes}))});
  const deniedNow=denied||composer.error==='auth';
  useEffect(()=>{if(composer.error==='auth'){setDenied(true);setMetadataEdits({});setContent('');setRetained([]);setLanguageId('');}},[composer.error]);
  const keys=[...retained.map(file=>'b:'+file.id),...composer.items.map(file=>'n:'+file.key)];
  const displayed=[...order.filter(key=>keys.includes(key)),...keys.filter(key=>!order.includes(key))];
  const visibleKey=displayed.join(',');
  useEffect(()=>{if(removedIndex.current===null)return;const controls=editorRef.current?.querySelectorAll<HTMLButtonElement>('button[data-remove]');const next=controls?.[Math.min(removedIndex.current,(controls?.length??0)-1)]??editorRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');next?.focus();removedIndex.current=null;},[visibleKey]);
  const move=(key:string,direction:-1|1)=>{const next=[...displayed],index=next.indexOf(key),target=index+direction;if(index<0||target<0||target>=next.length)return;[next[index],next[target]]=[next[target],next[index]];setOrder(next);};
  const remove=(key:string)=>{removedIndex.current=displayed.indexOf(key);if(key.startsWith('b:'))setRetained(files=>files.filter(file=>file.id!==key.slice(2)));else composer.remove(key.slice(2));setOrder(displayed.filter(item=>item!==key));};
  const submit=async()=>{
    if(!permitted||saving||deniedNow||enabled&&(!ready||!composer.canSubmit))return;
    if(!content.trim()){setError(t('community.detail.post.content.cannot.be.empty'));return;}
    const captured=owner.current,current=()=>alive.current&&owner.current===captured;
    const ids=displayed.map(key=>key.startsWith('b:')?key.slice(2):composer.items.find(item=>item.key===key.slice(2))?.attachmentId);
    if(enabled&&(ids.some(id=>!id)||ids.length>4||new Set(ids).size!==ids.length))return;
    const metadata=retained.filter(file=>metadataEdits[file.id]).map(file=>({id:file.id,expectedMetadataVersion:file.metadataVersion,...metadataEdits[file.id]}));
    if(metadata.some(patch=>!attachmentMetadataIsValid(patch))){setError(copy.invalid);return;}
    setSaving(true);setError(null);
    try{
      const result=await api.updatePost(post.id,{postType:post.postType,languageCode:post.targetLanguage.code,content:content.trim(),cefrLevel:post.cefrLevel,topic:post.topic,visibility:post.visibility,...enabled?{attachmentIds:ids as string[],...(metadata.length?{attachmentMetadata:metadata}: {})}: {}});
      if(current()){composer.reset();onSaved(result);}
    }catch(problem){if(current()){setError(t('community.detail.could.not.update.the.post'));if(problem instanceof ApiClientError&&[401,403,404].includes(problem.status)){setDenied(true);setMetadataEdits({});setContent('');setRetained([]);composer.reset();}}}
    finally{if(current())setSaving(false);}
  };
  if(!permitted)return null;
  return <div ref={editorRef} className={styles.editor}>
    <label htmlFor='community-edit-post'>{t('community.detail.content')}</label>
    <textarea id='community-edit-post' value={deniedNow?'':content} disabled={saving||deniedNow} onChange={event=>setContent(event.target.value)} rows={8} maxLength={50000}/>
    {enabled&&<>
      {loading&&<p role='status'>{copy.loading}</p>}
      {loadError&&<p role='alert'>{denied?copy.auth:copy.failed} {!denied&&<Button variant='secondary' onClick={()=>setReload(value=>value+1)}>{copy.retry}</Button>}</p>}
      {deniedNow&&!loadError&&<p role='alert'>{copy.auth}</p>}
      {ready&&!deniedNow&&<AttachmentComposer composer={composer} retainedCount={retained.length} disabled={saving}>
        {displayed.map((key,index)=>{
          if(key.startsWith('n:')){const item=composer.items.find(file=>file.key===key.slice(2))!;return <AttachmentItem key={key} item={item} index={index} count={displayed.length} copy={copy} disabled={saving} controller={{...composer,move:(id,direction)=>move('n:'+id,direction)}} onRemove={()=>remove(key)}/>;}
          const file=retained.find(item=>item.id===key.slice(2))!;
          return <li key={key} className={styles.retained}><AttachmentPreview attachment={{id:file.id,format:file.format,caption:file.caption,alt:file.alt}} authenticated allowed={ready} accessKey={identity}/><span className={styles.filename}>{file.filename}</span><details><summary>{copy.metadata}</summary><AttachmentMetadataFields format={file.format} caption={metadataEdits[file.id]?.caption??file.caption} alt={metadataEdits[file.id]?.alt??file.alt} copy={copy} disabled={saving} onChange={value=>setMetadataEdits(current=>({...current,[file.id]:value}))}/></details><div className={styles.actions}>
            <Button variant='quiet' disabled={saving||index===0} onClick={()=>move(key,-1)} aria-label={copy.up+': '+file.filename}>{copy.up}</Button>
            <Button variant='quiet' disabled={saving||index===displayed.length-1} onClick={()=>move(key,1)} aria-label={copy.down+': '+file.filename}>{copy.down}</Button>
            <Button variant='quiet' data-remove disabled={saving} onClick={()=>remove(key)} aria-label={copy.remove+': '+file.filename}>{copy.remove}</Button>
          </div></li>;
        })}
      </AttachmentComposer>}
    </>}
    {error&&<p role='alert'>{error}</p>}
    <div className={styles.actions}>
      <Button variant='secondary' disabled={saving} onClick={onCancel}>{t('community.detail.cancel')}</Button>
      <Button disabled={saving||deniedNow||enabled&&(!ready||!composer.canSubmit)} onClick={()=>void submit()}>{saving?t('community.detail.saving'):t('community.detail.save.changes')}</Button>
    </div>
  </div>;
}
