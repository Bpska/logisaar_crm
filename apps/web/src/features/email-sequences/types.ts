export type SequenceStatus = 'active' | 'paused' | 'archived';
export type EnrollmentStatus = 'active' | 'completed' | 'stopped';

export interface SequenceStep {
  id: string;
  order: number;
  delayHours: number;
  emailTemplateId: string;
  condition: Record<string, unknown>;
}

export interface EmailSequence {
  id: string;
  name: string;
  description: string | null;
  status: SequenceStatus;
  steps: SequenceStep[];
  createdAt: string;
  updatedAt: string;
}

export interface SequenceEnrollment {
  id: string;
  sequenceId: string;
  clientId: string | null;
  contactId: string | null;
  leadId: string | null;
  email: string;
  status: EnrollmentStatus;
  currentStep: number;
  nextSendAt: string | null;
  stoppedReason: string | null;
  enrolledAt: string;
  completedAt: string | null;
}
