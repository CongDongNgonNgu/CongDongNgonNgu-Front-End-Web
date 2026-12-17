import { afterEach, describe, expect, it, vi } from 'vitest';
import { AttachmentApi } from './attachment.api';
const id = 'a8fe8684-2b52-4397-a9a2-d616d900557f';
afterEach(()=>{document.cookie='cdn_csrf=; Max-Age=0; path=/';});
describe('attachment API adapter', () => {
  it('uses existing protected API and real raw file PUT rather than multipart or a provider URL', async () => {
    document.cookie='cdn_csrf=csrf; path=/';
    const calls: Array<[string, RequestInit]> = [];
    const requestProtected = vi.fn(async (path: string, init: RequestInit = {}) => { calls.push([path, init]); return path === '/auth/csrf' ? { csrfToken: 'csrf' } : { id, state: 'TEMPORARY' }; });
    const xhr = { open: vi.fn(), setRequestHeader: vi.fn(), send: vi.fn(), abort: vi.fn(), upload: {} as XMLHttpRequestUpload, status: 200, responseText: '{"success":true,"data":{"state":"PENDING"}}' };
    const api = new AttachmentApi({ requestProtected, getAccessToken: () => 'token' } as never, { xhrFactory: () => xhr as unknown as XMLHttpRequest, baseUrl: '/api/v1' });
    const signal = new AbortController().signal, file = new File(['note'], 'a.txt', { type: 'text/plain' }), progress = vi.fn();
    await api.initiate({ clientUploadId: id, scope: {kind:'STUDY_GROUP',groupId:id}, filename:file.name,mime:file.type,bytes:file.size }, signal);
    expect(calls[0][0]).toBe('/attachments');expect(calls[0][1].signal).toBe(signal);
    const result = api.upload(id, file, signal, progress);await vi.waitFor(()=>expect(xhr.send).toHaveBeenCalledWith(file));
    expect(xhr.open).toHaveBeenCalledWith('PUT','/api/v1/attachments/'+id+'/content',true);
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('Authorization','Bearer token');expect(xhr.setRequestHeader).toHaveBeenCalledWith('X-CSRF-Token','csrf');
    expect(xhr.setRequestHeader).not.toHaveBeenCalledWith('Content-Length',expect.anything());
    (xhr.upload as unknown as {onprogress:(e:unknown)=>void}).onprogress({loaded:2,lengthComputable:true,total:4});expect(progress).toHaveBeenCalledWith(2);
    (xhr as unknown as {onload:()=>void}).onload();await expect(result).resolves.toEqual({state:'PENDING'});
  });
  it('aborts before opening XHR when original scope expires during CSRF acquisition', async () => {
    let resolve!: (v:unknown)=>void;const client={requestProtected:vi.fn(()=>new Promise(r=>{resolve=r;})),getAccessToken:()=> 'token'},xhrFactory=vi.fn();
    const api=new AttachmentApi(client as never,{xhrFactory,baseUrl:'https://api.example.test/api/v1'}),abort=new AbortController();const pending=api.upload(id,new File(['x'],'a.txt',{type:'text/plain'}),abort.signal,vi.fn());abort.abort();resolve({csrfToken:'csrf'});await expect(pending).rejects.toMatchObject({name:'AbortError'});expect(xhrFactory).not.toHaveBeenCalled();
  });
});

it('never retries an invalid supplied identity as anonymous and uses only canonical blob routes',async()=>{const fetcher=vi.fn().mockResolvedValue(new Response('{}',{status:401})),client={requestProtected:vi.fn(),getAccessToken:()=> 'invalid'};const api=new AttachmentApi(client as never,{fetcher,baseUrl:'/api/v1'});await expect(api.read(id,'content',new AbortController().signal,true,'TEXT')).rejects.toMatchObject({status:401});expect(fetcher).toHaveBeenCalledTimes(1);expect(new Headers(fetcher.mock.calls[0][1].headers).get('Authorization')).toBe('Bearer invalid');const absent=new AttachmentApi({...client,getAccessToken:()=>null} as never,{fetcher});await expect(absent.read(id,'content',new AbortController().signal,true,'TEXT')).rejects.toMatchObject({status:401});expect(fetcher).toHaveBeenCalledTimes(1);});

it('checks the original UI context after CSRF before reading a changed token or dispatching XHR',async()=>{let finish!:(v:unknown)=>void,current=true;const getAccessToken=vi.fn(()=> 'new-account-token'),xhrFactory=vi.fn();const client={requestProtected:vi.fn(()=>new Promise(r=>{finish=r;})),getAccessToken};const api=new AttachmentApi(client as never,{xhrFactory,baseUrl:'https://api.example.test/api/v1'});const pending=api.upload(id,new File(['x'],'a.txt',{type:'text/plain'}),new AbortController().signal,vi.fn(),()=>current);current=false;finish({csrfToken:'csrf'});await expect(pending).rejects.toMatchObject({name:'AbortError'});expect(getAccessToken).toHaveBeenCalledTimes(1);expect(xhrFactory).not.toHaveBeenCalled();});

it('does not dispatch original file bytes under a token replaced during CSRF acquisition',async()=>{let token='original-account-token',finish!:(v:unknown)=>void;const xhrFactory=vi.fn(),client={requestProtected:vi.fn(()=>new Promise(r=>{finish=r;})),getAccessToken:()=>token};const api=new AttachmentApi(client as never,{xhrFactory,baseUrl:'https://api.example.test/api/v1'});const pending=api.upload(id,new File(['private'],'a.txt',{type:'text/plain'}),new AbortController().signal,vi.fn());token='different-account-token';finish({csrfToken:'new-csrf'});await expect(pending).rejects.toMatchObject({name:'AbortError'});expect(xhrFactory).not.toHaveBeenCalled();});


it('uses the current same-origin CSRF cookie and never calls the origin-only CSRF endpoint for upload',async()=>{
 document.cookie='cdn_csrf=proxy-csrf; path=/';
 const requestProtected=vi.fn().mockRejectedValue(new Error('same-origin CSRF GET must not run'));
 const xhr={open:vi.fn(),setRequestHeader:vi.fn(),send:vi.fn(),abort:vi.fn(),upload:{},status:200,responseText:'{"success":true,"data":{"state":"PENDING"}}'};
 const api=new AttachmentApi({requestProtected,getAccessToken:()=> 'token'} as never,{xhrFactory:()=>xhr as unknown as XMLHttpRequest,baseUrl:'/api/v1'});
 const pending=api.upload(id,new File(['note'],'a.txt',{type:'text/plain'}),new AbortController().signal,vi.fn());
 void pending.catch(()=>undefined);
 await vi.waitFor(()=>expect(xhr.send).toHaveBeenCalledTimes(1));
 expect(requestProtected).not.toHaveBeenCalled();expect(xhr.setRequestHeader).toHaveBeenCalledWith('X-CSRF-Token','proxy-csrf');
 (xhr as unknown as {onload:()=>void}).onload();await expect(pending).resolves.toEqual({state:'PENDING'});
 document.cookie='cdn_csrf=rotated-proxy-csrf; path=/';
 const second=api.upload(id,new File(['next'],'b.txt',{type:'text/plain'}),new AbortController().signal,vi.fn());
 await vi.waitFor(()=>expect(xhr.send).toHaveBeenCalledTimes(2));
 expect(requestProtected).not.toHaveBeenCalled();expect(xhr.setRequestHeader).toHaveBeenCalledWith('X-CSRF-Token','rotated-proxy-csrf');
 (xhr as unknown as {onload:()=>void}).onload();await expect(second).resolves.toEqual({state:'PENDING'});
});


it('uses the API-origin CSRF token instead of an apex cookie for cross-origin upload',async()=>{
 document.cookie='cdn_csrf=apex-cookie-must-not-be-sent; path=/';
 const requestProtected=vi.fn().mockResolvedValue({csrfToken:'api-origin-csrf'});
 const xhr={open:vi.fn(),setRequestHeader:vi.fn(),send:vi.fn(),abort:vi.fn(),upload:{},status:200,responseText:'{"success":true,"data":{"state":"PENDING"}}'};
 const api=new AttachmentApi({requestProtected,getAccessToken:()=> 'token'} as never,{xhrFactory:()=>xhr as unknown as XMLHttpRequest,baseUrl:'https://api.example.test/api/v1'});
 const pending=api.upload(id,new File(['note'],'a.txt',{type:'text/plain'}),new AbortController().signal,vi.fn());
 await vi.waitFor(()=>expect(xhr.send).toHaveBeenCalledTimes(1));
 expect(requestProtected).toHaveBeenCalledWith('/auth/csrf',expect.objectContaining({cache:'no-store'}));
 expect(xhr.setRequestHeader).toHaveBeenCalledWith('X-CSRF-Token','api-origin-csrf');
 expect(xhr.setRequestHeader).not.toHaveBeenCalledWith('X-CSRF-Token','apex-cookie-must-not-be-sent');
 (xhr as unknown as {onload:()=>void}).onload();await expect(pending).resolves.toEqual({state:'PENDING'});
});


describe('attachment response contract',()=>{
  it.each([
    ['TEXT','content','application/octet-stream'],
    ['IMAGE','content','image/webp'],
    ['IMAGE','preview','image/webp'],
    ['VIDEO','content','video/mp4'],
    ['VIDEO','preview','image/jpeg'],
  ] as const)('accepts %s %s only with its canonical MIME',async(format,variant,mime)=>{
    const fetcher=vi.fn().mockResolvedValue(new Response('synthetic',{headers:{'Content-Type':mime+'; charset=utf-8'}}));
    const api=new AttachmentApi({getAccessToken:()=>null,requestProtected:vi.fn()} as never,{fetcher,baseUrl:'/api/v1'});
    const blob=await api.read(id,variant,new AbortController().signal,false,format);
    expect(blob.size).toBe(9);expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]).toMatchObject({credentials:'omit',cache:'no-store',redirect:'error'});
  });
  it.each([
    ['TEXT','content','text/plain'],['TEXT','preview','application/octet-stream'],
    ['IMAGE','content','application/octet-stream'],['IMAGE','preview','image/jpeg'],
    ['VIDEO','content','image/webp'],['VIDEO','preview','video/mp4'],
  ] as const)('rejects mismatched %s %s MIME %s',async(format,variant,mime)=>{
    const response=new Response('synthetic',{headers:{'Content-Type':mime}}),body=vi.spyOn(response,'blob');
    const api=new AttachmentApi({getAccessToken:()=>null,requestProtected:vi.fn()} as never,{fetcher:vi.fn().mockResolvedValue(response)});
    await expect(api.read(id,variant,new AbortController().signal,false,format)).rejects.toMatchObject({status:415,code:'ATTACHMENT_TYPE_MISMATCH'});
    expect(body).not.toHaveBeenCalled();
  });
  it.each([65536,65537])('enforces the TEXT byte ceiling for %i bytes',async(size)=>{
    const api=new AttachmentApi({getAccessToken:()=>null,requestProtected:vi.fn()} as never,{fetcher:vi.fn().mockResolvedValue(new Response(new Uint8Array(size),{headers:{'Content-Type':'application/octet-stream'}}))});
    const result=api.read(id,'content',new AbortController().signal,false,'TEXT');
    if(size===65536)expect((await result).size).toBe(size);else await expect(result).rejects.toMatchObject({status:413,code:'ATTACHMENT_LIMIT_EXCEEDED'});
  });
});
