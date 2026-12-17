import { useAttachmentComposer, type AttachmentComposerOptions } from '../../attachments';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '../../../components/ui/Surface';
import { Button } from '../../../components/ui/Button';
import { useUiLocale } from '../../ui-locale/UiLocaleProvider';
import { useMessageThread } from '../hooks/use-message-thread';
import { useMessageComposer } from '../hooks/use-message-composer';
import { useMessageStream } from '../hooks/use-message-stream';
import { useVisibleMessageRead } from '../hooks/use-visible-message-read';
import { useMessageContexts } from '../hooks/use-message-contexts';
import type { MessagingApiContract, MessageContextApi } from '../messaging.types';
import { ConversationInfo } from './ConversationInfo';
import { MessageComposer } from './MessageComposer';
import { MessageTimeline } from './MessageTimeline';
import styles from './ConversationPanel.module.css';

type StreamOptions = Parameters<typeof useMessageStream>[0];
export interface ConversationPanelProps {
  attachments?: Pick<AttachmentComposerOptions, 'api' | 'enabled' | 'allowedFormats'>;
  api: MessagingApiContract & Partial<MessageContextApi>; id: string; actor: string; actorName?: string;
  streamAuth: StreamOptions['auth']; streamClient?: StreamOptions['client'];
  onConversationChange?: () => Promise<void>;
}
export function ConversationPanel({ api, id, actor, actorName, streamAuth, streamClient, onConversationChange, attachments }: ConversationPanelProps) {
  const { t } = useUiLocale();
  const thread = useMessageThread(api, id, actor);
  const contextQueue = useMessageContexts(api, id, actor, thread.loading);
  const [atLatest, setAtLatest] = useState(true);
  useEffect(() => { if (thread.summary || thread.unavailable) void onConversationChange?.(); },
    [thread.summary?.changeVersion, thread.unavailable, onConversationChange]);
  const enabled = !!thread.summary && !thread.error && !thread.unavailable;
  const attachmentComposer = useAttachmentComposer({ ...attachments, actorKey: actor,
    scope: { kind: 'DIRECT_MESSAGE', conversationId: id },
    // Transient history errors suspend the UI without retiring its local files.
    enabled: Boolean(attachments?.enabled && thread.summary && !thread.unavailable), contextKey: String(thread.unavailable) });
  const composer = useMessageComposer(api, id, actor, enabled, thread.acceptSent,
    { readyIds: attachmentComposer.readyIds, canSubmit: attachmentComposer.canSubmit, onBound: attachmentComposer.reset }, thread.unavailable);
  const stream = useMessageStream({ auth: streamAuth, client: streamClient, conversationId: id, actor,
    enabled: !thread.unavailable, onReconcile: thread.reconcile });
  useVisibleMessageRead({ api, conversationId: id, actor, sequence: thread.readThroughSequence,
    lastRead: thread.summary?.lastReadSequence ?? '0', atLatest, enabled, onFailure: thread.reconcile });
  const submit = async () => { await composer.send(); await thread.reconcile(); };
  return <section className={styles.panel} aria-label={t('exchange.messaging.title')}>
    {thread.loading && <p className={styles.feedback} role='status'>{t('exchange.messaging.loading')}</p>}
    {thread.error && <div className={styles.feedback} role='alert'>
      <p>{t(thread.unavailable ? 'exchange.messaging.unavailable' : 'exchange.messaging.error')}</p>
      <Button variant='secondary' onClick={() => void thread.reconcile()}>{t('exchange.connections.retry')}</Button>
    </div>}
    {thread.summary && <>
      <header className={styles.header}>
        <div className={styles.identity}><span aria-hidden='true'><Avatar name={thread.summary.partner.displayName}/></span><strong>{thread.summary.partner.displayName}</strong></div>
        <div className={styles.actions}><Link className={styles.link} to={'/exchange/profile/' + encodeURIComponent(thread.summary.partner.userId)}>{t('exchange.messaging.profile')}</Link>
          <ConversationInfo key={actor + ':' + id + ':' + thread.summary.partner.userId} partner={thread.summary.partner} actorName={actorName}/></div>
      </header>
      {stream !== 'connected' && <p className={styles.status} role='status'>{t(stream === 'connecting' ? 'exchange.messaging.connecting' : stream === 'unavailable' ? 'exchange.messaging.unavailable' : stream === 'offline' ? 'exchange.messaging.updatesInterrupted' : 'exchange.messaging.reconnecting')}</p>}
      <MessageTimeline messages={thread.messages} actor={actor} partner={thread.summary.partner.displayName}
        onRenderedIdsChange={thread.setRenderedIds}
        accessKey={JSON.stringify([actor,id,thread.summary.partner.userId])}
        attachmentRemoval={{enabled:Boolean(attachments?.enabled&&enabled),api:attachments?.api,onRemoved:thread.reconcile}}
        contextQueue={contextQueue}
        hasOlder={thread.hasOlder} loading={thread.loading} onLoadOlder={thread.loadOlder} onAtLatestChange={setAtLatest}/>
      <MessageComposer composer={composer} attachments={attachmentComposer} enabled={enabled} onSubmit={submit}/>
    </>}
  </section>;
}
