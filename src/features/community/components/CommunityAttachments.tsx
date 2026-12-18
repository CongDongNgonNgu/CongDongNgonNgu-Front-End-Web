import { AttachmentPreview } from '../../attachments';
import { getCommunityCapabilities } from '../community-capabilities';
import type { CommunityPost } from '../community.types';

/** A reference permits an attempted fresh read; the content endpoint owns authorization. */
export function CommunityAttachments({ post, authenticated, actorId, allowed = true }: {
  post: CommunityPost; authenticated: boolean; actorId?: string | null; allowed?: boolean;
}) {
  const canRead = allowed && (authenticated ? Boolean(actorId) : getCommunityCapabilities(post, false).publicShare);
  const accessKey = JSON.stringify([authenticated,actorId ?? null,post.id,post.visibility,getCommunityCapabilities(post, authenticated).publicShare]);
  return <>{post.attachments?.map(attachment => <AttachmentPreview key={attachment.id} attachment={attachment}
    authenticated={authenticated} allowed={canRead} accessKey={accessKey}/>)}</>;
}
