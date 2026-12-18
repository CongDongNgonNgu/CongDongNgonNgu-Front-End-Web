import type { CommunityPostType } from '../community/community.types';

export type AttachmentFormat = 'IMAGE' | 'VIDEO' | 'TEXT';
export type AttachmentState = 'TEMPORARY' | 'UPLOADING' | 'PENDING' | 'READY' | 'REJECTED' | 'DELETED';
export type AttachmentScope =
  | { kind: 'COMMUNITY'; postType: CommunityPostType; languageId: string; visibility: 'PUBLIC' | 'PRIVATE' }
  | { kind: 'STUDY_GROUP'; groupId: string }
  | { kind: 'DIRECT_MESSAGE'; conversationId: string };

/** The backend's sanitized AttachmentDraftStatus; never a storage URL/key. */
export interface AttachmentDraft {
  id: string; state: AttachmentState; format: AttachmentFormat; expectedBytes: number;
  filename: string; caption: string; alt: string; metadataVersion: number; expiresAt: string;
}
export interface AttachmentInitiation {
  clientUploadId: string; scope: AttachmentScope; filename: string; mime: string; bytes: number;
  caption?: string; alt?: string;
}
export interface AttachmentApiPort {
  initiate(input: AttachmentInitiation, signal: AbortSignal): Promise<AttachmentDraft>;
  upload(id: string, file: File, signal: AbortSignal, onProgress: (transferredBytes: number) => void, canContinue?:()=>boolean): Promise<{ state: 'PENDING' | 'READY' }>;
  finalize(id: string, signal: AbortSignal): Promise<AttachmentDraft>;
  status(id: string, signal: AbortSignal): Promise<AttachmentDraft>;
  remove(id: string, signal: AbortSignal): Promise<unknown>;
  updateMetadata?(id:string,input:{expectedMetadataVersion:number;caption:string;alt:string},signal:AbortSignal):Promise<AttachmentDraft>;
}
export interface AttachmentReference { id:string; format:AttachmentFormat; caption:string; alt:string; }
export interface AttachmentReadApiPort {
  read(id:string,variant:'content'|'preview',signal:AbortSignal,authenticated:boolean,format:AttachmentFormat):Promise<Blob>;
}
export type AttachmentPhase = 'queued' | 'uploading' | 'pending' | 'ready' | 'error' | 'cancelled';
export type AttachmentError = 'type' | 'size' | 'name' | 'count' | 'video-count' | 'total-size' | 'unavailable' | 'auth' | 'rate' | 'invalid' | 'failed';
export interface ComposerAttachment {
  key: string; clientUploadId: string; file: File; format: AttachmentFormat; previewUrl?: string;
  phase: AttachmentPhase; transferredBytes: number; attachmentId?: string; remoteState?: AttachmentState;
  error?: AttachmentError;
  processingRequested?: boolean;
  caption?:string;alt?:string;metadataVersion?:number;savingMetadata?:boolean;
}
