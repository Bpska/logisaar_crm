import type { MessageStatus } from '@prisma/client';

const RANK: Record<MessageStatus, number> = { queued: 0, received: 0, sent: 1, delivered: 2, read: 3, failed: 99 };

/**
 * Delivery receipts can arrive out of order (read before delivered). Status only
 * moves forward; `failed` is only accepted while the message was not yet delivered.
 */
export function nextMessageStatus(current: MessageStatus, incoming: MessageStatus): MessageStatus {
  if (current === incoming) return current;
  if (incoming === 'failed') return current === 'queued' || current === 'sent' ? 'failed' : current;
  if (current === 'failed') return current;
  return RANK[incoming] > RANK[current] ? incoming : current;
}
