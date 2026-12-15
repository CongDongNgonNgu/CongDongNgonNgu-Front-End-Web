import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AttachmentComposer } from './AttachmentComposer';
import type { AttachmentComposerController } from '../hooks/use-attachment-composer';
import { UiLocaleProvider } from '../../ui-locale/UiLocaleProvider';
afterEach(()=>{cleanup();localStorage.removeItem('congdongngonngu.ui-locale.v1');});
function controller():AttachmentComposerController { return {items:[{key:'a',clientUploadId:'a',file:new File(['x'],'ghi_chú.txt',{type:'text/plain'}),format:'TEXT',phase:'pending',transferredBytes:1}],error:null,saveMetadata:vi.fn().mockResolvedValue(undefined),canEditMetadata:false,addFiles:vi.fn(),retry:vi.fn(),cancel:vi.fn(),remove:vi.fn(),move:vi.fn(),reset:vi.fn(),readyIds:[],canSubmit:false,isBusy:true,enabled:true,allowedFormats:['TEXT']}; }
describe('shared composer accessible UI',()=>{
  it('renders pending separately from uploaded bytes and supports keyboard retry/removal',async()=>{
    const composer=controller(),user=userEvent.setup();render(<AttachmentComposer composer={composer}/>);
    expect(screen.getByText('Đang xử lý')).toBeInTheDocument();expect(screen.queryByText('Sẵn sàng')).not.toBeInTheDocument();
    const retry=screen.getByRole('button',{name:/Kiểm tra lại/});retry.focus();await user.keyboard('{Enter}');expect(composer.retry).toHaveBeenCalledWith('a');
    await user.click(screen.getByRole('button',{name:/Xóa tệp/}));expect(composer.remove).toHaveBeenCalledWith('a');
    expect(screen.queryByText('x')).not.toBeInTheDocument();
  });
  it('keeps disabled capability explicit and never opens the file picker',()=>{
    const composer=controller();render(<AttachmentComposer composer={{...composer,enabled:false,items:[]}}/>);expect(screen.getByRole('button',{name:'Thêm tệp'})).toBeDisabled();expect(screen.getByText('Tệp đính kèm hiện chưa khả dụng.')).toBeInTheDocument();
  });
  it('has pointer-independent reorder controls and truthful transfer progress',()=>{
    const composer=controller();composer.items=[{...composer.items[0],phase:'uploading',transferredBytes:0},{...composer.items[0],key:'b',phase:'ready'}];render(<AttachmentComposer composer={composer}/>);expect(screen.getByRole('progressbar')).toHaveAttribute('value','0');expect(screen.getAllByRole('button',{name:/Di chuyển lên/})[0]).toBeDisabled();expect(screen.getByRole('button',{name:/Hủy tải/})).toBeEnabled();
  });
  it('keeps caption and alt separate and saves only an explicit versioned action',async()=>{
    const composer=controller(),user=userEvent.setup();composer.canEditMetadata=true;composer.items=[{...composer.items[0],format:'IMAGE',phase:'ready',metadataVersion:0}];render(<AttachmentComposer composer={composer}/>);
    await user.click(screen.getByText('Chú thích và mô tả'));await user.type(screen.getByLabelText('Chú thích'),'Caption');await user.type(screen.getByLabelText('Mô tả thay thế'),'Description');expect(composer.saveMetadata).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button',{name:'Lưu mô tả'}));expect(composer.saveMetadata).toHaveBeenCalledWith('a',{caption:'Caption',alt:'Description'});
  });
  it('follows the existing English locale and does not advertise a held format',()=>{
    localStorage.setItem('congdongngonngu.ui-locale.v1','en');const composer=controller();render(<UiLocaleProvider><AttachmentComposer composer={composer}/></UiLocaleProvider>);expect(screen.getByRole('button',{name:'Add files'})).toBeInTheDocument();expect(screen.getByText('Processing')).toBeInTheDocument();expect(screen.queryByText(/MP4/)).not.toBeInTheDocument();
  });
  it('reorders with keyboard controls without requiring drag gestures',async()=>{
    const composer=controller(),user=userEvent.setup();composer.items=[composer.items[0],{...composer.items[0],key:'b',file:new File(['x'],'second.txt',{type:'text/plain'})}];render(<AttachmentComposer composer={composer}/>);screen.getAllByRole('button',{name:/Di chuyển xuống/})[0].focus();await user.keyboard('{Enter}');expect(composer.move).toHaveBeenCalledWith('a',1);
  });
});
