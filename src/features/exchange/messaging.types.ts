import type { AttachmentReference } from '../attachments/attachment.types';
import type { MessageContextCard, MessageContextType } from '../communication/context.types';
export type { MessageContextCard, MessageContextType, MessageContextProjection, MessageContextApi } from '../communication/context.types';

// PostgreSQL bigint values remain decimal strings across the HTTP boundary.
export interface DirectConversationSummary {
  id: string;
  partner: { userId: string; displayName: string };
  headSequence: string;
  changeVersion: string;
  lastReadSequence: string;
  unreadCount: string;
  updatedAt: string;
}
export interface DirectConversationPage {
  items: DirectConversationSummary[];
  nextCursor: string | null;
}
export interface DirectMessage {
  hasRemovedAttachments?:boolean;
  id: string;
  conversationId: string;
  senderUserId: string;
  sequence: string;
  text: string;
  clientMessageId: string;
  createdAt: string;
  context?: MessageContextCard | null;
  attachments?: AttachmentReference[];
}
export interface MessageHistoryInput { renderedIds?: string[]; limit?: number; before?: string; after?: string }
export interface MessageHistoryPage {
  renderedItems?: DirectMessage[];
  items: DirectMessage[];
  nextCursor: string | null;
  beforeCursor: string;
  afterCursor: string;
}
export interface SendMessageInput {
  attachmentIds?: string[];
  clientMessageId: string; text?: string; contextType?: MessageContextType; contextId?: string;
}
export interface MessagingApiContract {
  open(partnerUserId: string, signal?: AbortSignal): Promise<DirectConversationSummary>;
  list(input?: { limit?: number; cursor?: string }, signal?: AbortSignal): Promise<DirectConversationPage>;
  get(id: string, signal?: AbortSignal): Promise<DirectConversationSummary>;
  history(id: string, input?: MessageHistoryInput, signal?: AbortSignal): Promise<MessageHistoryPage>;
  send(id: string, input: SendMessageInput, signal?: AbortSignal): Promise<DirectMessage>;
  markRead(id: string, sequence: string, signal?: AbortSignal): Promise<void>;
}
