import type { UiLocale } from '../ui-locale/ui-locale';
const vi = {
  removed:'T\u1ec7p \u0111\u00e3 \u0111\u01b0\u1ee3c x\u00f3a.',removeConfirm:'X\u00f3a t\u1ec7p kh\u1ecfi n\u1ed9i dung n\u00e0y?',keep:'Gi\u1eef t\u1ec7p',
  add:'Thêm tệp',list:'Tệp đính kèm',imageLimit:'JPG/PNG/WebP ≤ 4 MiB',videoLimit:'MP4 ≤ 3 MiB, 15 giây',textLimit:'TXT ≤ 64 KiB',parentLimit:'Tối đa 4 tệp',videoCountLimit:'1 video',
  privacy:'Tệp tuân theo quyền riêng tư của bài viết, nhóm hoặc tin nhắn này.',local:'Xem trước cục bộ, chưa phải bản đã kiểm tra.',
  unavailable:'Tệp đính kèm hiện chưa khả dụng.',queued:'Đang chờ',uploading:'Đang tải lên',pending:'Đang xử lý',ready:'Sẵn sàng',error:'Chưa hoàn tất',cancelled:'Đã hủy tải',
  retry:'Thử lại',check:'Kiểm tra lại',cancel:'Hủy tải',remove:'Xóa tệp',up:'Di chuyển lên',down:'Di chuyển xuống',progress:'Dung lượng đã truyền',
  type:'Loại tệp không được hỗ trợ trong nội dung này.',size:'Tệp trống hoặc vượt giới hạn dung lượng.',name:'Tên tệp quá dài hoặc có ký tự không hợp lệ.',
  count:'Chỉ được chọn tối đa 4 tệp.',videoCount:'Chỉ được chọn 1 video.',totalSize:'Tổng dung lượng vượt 16 MiB.',
  auth:'Quyền truy cập đã thay đổi. Hãy đăng nhập hoặc kiểm tra lại nội dung.',rate:'Bạn thao tác quá nhanh. Vui lòng thử lại sau.',invalid:'Máy chủ chưa chấp nhận tệp này. Hãy kiểm tra định dạng hoặc trạng thái.',failed:'Không thể hoàn tất thao tác. Vui lòng thử lại.',
  download:'Tải tệp văn bản',load:'Xem tệp',openVideo:'Phát video',loading:'Đang tải tệp',readError:'Tệp hiện không khả dụng.',preview:'Ảnh xem trước',
  metadata:'Chú thích và mô tả',caption:'Chú thích',alt:'Mô tả thay thế',saveMetadata:'Lưu mô tả',metadataHint:'Chỉ lưu khi tệp sẵn sàng. Chú thích tối đa 500 ký tự; mô tả thay thế tối đa 300 ký tự.',
};
const en:Record<keyof typeof vi,string> = {
  removed:'The file has been removed.',removeConfirm:'Remove this file from this content?',keep:'Keep file',
  add:'Add files',list:'Attachments',imageLimit:'JPG/PNG/WebP ≤ 4 MiB',videoLimit:'MP4 ≤ 3 MiB, 15 seconds',textLimit:'TXT ≤ 64 KiB',parentLimit:'Up to 4 files',videoCountLimit:'1 video',
  privacy:'Files follow the privacy of this post, group or message.',local:'Local preview; not yet a validated server copy.',
  unavailable:'Attachments are currently unavailable.',queued:'Queued',uploading:'Uploading',pending:'Processing',ready:'Ready',error:'Not complete',cancelled:'Upload cancelled',
  retry:'Retry',check:'Check again',cancel:'Cancel upload',remove:'Remove file',up:'Move up',down:'Move down',progress:'Bytes transferred',
  type:'This file type is not supported in this content.',size:'The file is empty or exceeds its size limit.',name:'The filename is too long or contains invalid characters.',
  count:'Select up to 4 files.',videoCount:'Select only 1 video.',totalSize:'Total size exceeds 16 MiB.',
  auth:'Access has changed. Sign in or check this content again.',rate:'Too many requests. Please try again later.',invalid:'The server has not accepted this file. Check its format or current state.',failed:'The action did not complete. Please try again.',
  download:'Download text file',load:'View file',openVideo:'Play video',loading:'Loading file',readError:'This file is currently unavailable.',preview:'Attachment preview',
  metadata:'Caption and description',caption:'Caption',alt:'Alternative description',saveMetadata:'Save description',metadataHint:'Save after the file is ready. Caption up to 500 characters; alternative description up to 300 characters.',
};
export const attachmentCopy = (locale:UiLocale) => locale === 'en' ? en : vi;
export type AttachmentCopy = typeof vi;
