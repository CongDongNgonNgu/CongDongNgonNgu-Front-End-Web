import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AttachmentReadApiPort, AttachmentReference } from '../attachment.types';
import { useAttachmentPreview } from './use-attachment-preview';
const reference:AttachmentReference={id:'a1',format:'IMAGE',caption:'private caption',alt:'private alt'};
beforeEach(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:vi.fn(()=> 'blob:private')});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:vi.fn()});});
afterEach(cleanup);
it('loads only explicitly allowed current parent references and purges blob on access changes',async()=>{
  const api:AttachmentReadApiPort={read:vi.fn().mockResolvedValue(new Blob(['x'],{type:'image/webp'}))};
  const {result,rerender}=renderHook(({allowed,accessKey})=>useAttachmentPreview({attachment:reference,api,allowed,authenticated:true,accessKey}),{initialProps:{allowed:true,accessKey:'u1:parent1'}});
  await waitFor(()=>expect(result.current.url).toBe('blob:private'));expect(api.read).toHaveBeenCalledWith('a1','preview',expect.any(AbortSignal),true,'IMAGE');
  rerender({allowed:false,accessKey:'u2:parent1'});expect(result.current.url).toBeUndefined();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:private');
});
it('does not auto-read TXT or denied refs; stale blob completion never creates an object URL',async()=>{
  let finish!:(blob:Blob)=>void;const api:AttachmentReadApiPort={read:vi.fn(()=>new Promise<Blob>(r=>{finish=r;}))};
  const {result,rerender}=renderHook(({attachment,allowed})=>useAttachmentPreview({attachment,api,allowed,authenticated:false,accessKey:'public-parent'}),{initialProps:{attachment:reference,allowed:false}});
  expect(api.read).not.toHaveBeenCalled();rerender({attachment:{...reference,format:'TEXT'},allowed:true});expect(api.read).not.toHaveBeenCalled();
  act(()=>{void result.current.loadContent();});expect(api.read).toHaveBeenCalledTimes(1);rerender({attachment:reference,allowed:false});await act(async()=>finish(new Blob(['old'])));expect(URL.createObjectURL).not.toHaveBeenCalled();expect(result.current.url).toBeUndefined();
});
