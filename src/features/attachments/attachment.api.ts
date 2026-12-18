import { authApi, sameOriginCsrfToken, type AuthApi } from '../auth/auth-api';
import { ApiClientError, resolveApiBaseUrl } from '../../services/api-client';
import type { AttachmentApiPort, AttachmentDraft, AttachmentInitiation, AttachmentReadApiPort, AttachmentFormat } from './attachment.types';

export class AttachmentApi implements AttachmentApiPort,AttachmentReadApiPort {
  constructor(private readonly client: Pick<AuthApi,'requestProtected'|'getAccessToken'> = authApi, private readonly options: { xhrFactory?: () => XMLHttpRequest; baseUrl?: string; fetcher?:typeof fetch } = {}) {}
  async read(id:string,variant:'content'|'preview',signal:AbortSignal,authenticated:boolean,format:AttachmentFormat):Promise<Blob> {
    signal.throwIfAborted();const headers=new Headers();
    if(authenticated){const token=this.client.getAccessToken();if(!token)throw new ApiClientError('Authentication required',401,'AUTH_SESSION_EXPIRED');headers.set('Authorization','Bearer '+token);}
    const base=resolveApiBaseUrl(this.options.baseUrl??import.meta.env.VITE_API_BASE_URL);
    const response=await(this.options.fetcher??fetch)(base+'/attachments/'+encodeURIComponent(id)+'/'+variant,{method:'GET',headers,signal,cache:'no-store',credentials:authenticated?'include':'omit',redirect:'error'});
    if(!response.ok)throw new ApiClientError('Attachment unavailable',response.status,'ATTACHMENT_UNAVAILABLE');
    const type=(response.headers.get('content-type')??'').split(';')[0].trim().toLowerCase();
    const expectedType=format==='TEXT'?(variant==='content'?'application/octet-stream':null):format==='IMAGE'?'image/webp':variant==='preview'?'image/jpeg':'video/mp4';
    if(!expectedType||type!==expectedType)throw new ApiClientError('Unsupported attachment response',415,'ATTACHMENT_TYPE_MISMATCH');
    const blob=await response.blob();signal.throwIfAborted();
    if(blob.size>(format==='TEXT'?65536:variant==='preview'?262144:4194304))throw new ApiClientError('Attachment response too large',413,'ATTACHMENT_LIMIT_EXCEEDED');
    return blob;
  }
  initiate(input: AttachmentInitiation, signal: AbortSignal) { return this.client.requestProtected<AttachmentDraft>('/attachments', {method:'POST',body:JSON.stringify(input),signal}); }
  status(id: string, signal: AbortSignal) { return this.client.requestProtected<AttachmentDraft>('/attachments/'+encodeURIComponent(id),{signal,cache:'no-store'}); }
  finalize(id: string, signal: AbortSignal) { return this.client.requestProtected<AttachmentDraft>('/attachments/'+encodeURIComponent(id)+'/finalize',{method:'POST',signal}); }
  remove(id: string, signal: AbortSignal) { return this.client.requestProtected('/attachments/'+encodeURIComponent(id),{method:'DELETE',signal}); }
  updateMetadata(id:string,input:{expectedMetadataVersion:number;caption:string;alt:string},signal:AbortSignal){return this.client.requestProtected<AttachmentDraft>('/attachments/'+encodeURIComponent(id)+'/metadata',{method:'PATCH',body:JSON.stringify(input),signal});}
  async upload(id: string, file: File, signal: AbortSignal, onProgress: (bytes:number)=>void,canContinue:()=>boolean=()=>true): Promise<{state:'PENDING'|'READY'}> {
    signal.throwIfAborted();
    if(!canContinue())throw new DOMException('Attachment context changed','AbortError');
    const token=this.client.getAccessToken();
    if(!token)throw new ApiClientError('Authentication required',401,'AUTH_SESSION_EXPIRED');
    const base = resolveApiBaseUrl(this.options.baseUrl ?? import.meta.env.VITE_API_BASE_URL);
    const sameOriginCookie = sameOriginCsrfToken(base);
    const csrfToken = sameOriginCookie === undefined
      ? (await this.client.requestProtected<{csrfToken:string|null}>('/auth/csrf',{signal,cache:'no-store'})).csrfToken
      : await Promise.resolve(sameOriginCookie);
    signal.throwIfAborted();
    if(!canContinue())throw new DOMException('Attachment context changed','AbortError');
    if(this.client.getAccessToken()!==token)throw new DOMException('Attachment session changed','AbortError');
    return new Promise((resolve,reject) => {
      const xhr = this.options.xhrFactory?.() ?? new XMLHttpRequest();
      let settled = false;
      const finish = (error?:unknown,value?:{state:'PENDING'|'READY'}) => {
        if (settled) return; settled = true;
        signal.removeEventListener('abort',abort);
        xhr.onload = xhr.onerror = xhr.ontimeout = xhr.onabort = null; xhr.upload.onprogress = null;
        if (error) reject(error); else resolve(value!);
      };
      const abort = () => { xhr.abort(); finish(new DOMException('Upload cancelled','AbortError')); };
      xhr.open('PUT',base+'/attachments/'+encodeURIComponent(id)+'/content',true);
      xhr.withCredentials = true; xhr.timeout = 60000;
      xhr.setRequestHeader('Accept','application/json');xhr.setRequestHeader('Content-Type',file.type);
      xhr.setRequestHeader('Authorization','Bearer '+token);
      if (csrfToken) xhr.setRequestHeader('X-CSRF-Token',csrfToken);
      xhr.upload.onprogress = event => {
        if (!settled && !signal.aborted && Number.isFinite(event.loaded)) {
          try { onProgress(Math.max(0,Math.min(file.size,Math.floor(event.loaded)))); } catch { /* Feedback cannot replace the transport result. */ }
        }
      };
      xhr.onload = () => {
        try {
          if (xhr.responseText.length > 102400) throw new Error('Invalid upload response');
          const body = JSON.parse(xhr.responseText);
          if (xhr.status < 200 || xhr.status >= 300) {
            finish(new ApiClientError('Upload failed',xhr.status,typeof body?.error?.code === 'string' ? body.error.code : 'ATTACHMENT_UPLOAD_FAILED'));return;
          }
          const state = body?.success === true ? body.data?.state : undefined;
          if (state !== 'PENDING' && state !== 'READY') throw new Error('Invalid upload response');
          finish(undefined,{state});
        } catch { finish(new ApiClientError('Invalid upload response',xhr.status,'ATTACHMENT_UPLOAD_FAILED')); }
      };
      xhr.onerror = xhr.ontimeout = () => finish(new ApiClientError('Upload did not complete',0,'ATTACHMENT_NETWORK_ERROR'));
      xhr.onabort = () => finish(new DOMException('Upload cancelled','AbortError'));
      signal.addEventListener('abort',abort,{once:true});
      if (signal.aborted||!canContinue()||this.client.getAccessToken()!==token) abort(); else { try { xhr.send(file); } catch(error) { finish(error); } }
    });
  }
}
export const attachmentApi = new AttachmentApi();
