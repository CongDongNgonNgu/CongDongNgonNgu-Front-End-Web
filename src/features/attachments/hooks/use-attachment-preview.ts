import { useEffect, useRef, useState } from 'react';
import { attachmentApi } from '../attachment.api';
import type { AttachmentReadApiPort, AttachmentReference } from '../attachment.types';
export interface AttachmentPreviewOptions {attachment:AttachmentReference;api?:AttachmentReadApiPort;allowed:boolean;authenticated:boolean;accessKey:string;}
export function useAttachmentPreview({attachment,api=attachmentApi,allowed,authenticated,accessKey}:AttachmentPreviewOptions){
  const identity=JSON.stringify([attachment.id,attachment.format,allowed,authenticated,accessKey]);
  const [state,setState]=useState<{identity:string;url?:string;kind:'preview'|'content';loading:boolean;error:boolean}>({identity,kind:'preview',loading:false,error:false});
  const context=useRef(identity),contextApi=useRef(api),latest=useRef(identity),latestApi=useRef(api),active=useRef<AbortController>(),url=useRef<string>();
  latest.current=identity;latestApi.current=api;
  const current=()=>context.current===identity&&contextApi.current===api&&latest.current===identity&&latestApi.current===api;
  const clear=()=>{active.current?.abort();if(url.current)URL.revokeObjectURL(url.current);url.current=undefined;};
  const load=async(kind:'preview'|'content')=>{
    if(!allowed||!accessKey||!current())return;
    clear();const controller=new AbortController();active.current=controller;
    setState({identity,kind,loading:true,error:false});
    try{
      const blob=await api.read(attachment.id,kind,controller.signal,authenticated,attachment.format);
      if(controller.signal.aborted||!current()||active.current!==controller)return;
      url.current=URL.createObjectURL(blob);setState({identity,kind,url:url.current,loading:false,error:false});
    }catch{
      if(!controller.signal.aborted&&current()&&active.current===controller)setState({identity,kind,loading:false,error:true});
    }
  };
  useEffect(()=>{
    context.current=identity;contextApi.current=api;setState({identity,kind:'preview',loading:false,error:false});
    if(allowed&&attachment.format!=='TEXT')void load('preview');
    return clear;
    // The scalar fence includes every authority-bearing prop; no copied private media survives it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[identity,api]);
  const visible=current()&&state.identity===identity&&allowed&&!!accessKey;
  return{url:visible?state.url:undefined,kind:state.kind,loading:visible&&state.loading,error:visible&&state.error,loadContent:()=>load('content'),retry:()=>load(state.kind)};
}
