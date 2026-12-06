export const QUEUE_NAMES = {
  email: 'email',
  whatsapp: 'whatsapp',
  automations: 'automations',
  scheduledMessages: 'scheduled-messages',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];
export const ALL_QUEUES: QueueName[] = Object.values(QUEUE_NAMES);
