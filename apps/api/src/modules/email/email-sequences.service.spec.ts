import { BadRequestException } from '@nestjs/common';
import type { AuditService } from '../../common/audit/audit.service';
import type { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import type { ClientsRepository } from '../clients/clients.repository';
import type { ConversationsRepository } from '../comms/comms.repository';
import type { ContactsRepository } from '../contacts/contacts.repository';
import type { LeadsRepository } from '../leads/leads.repository';
import { EmailSequencesService } from './email-sequences.service';
import type { EmailSequenceEnrollmentsRepository, EmailSequencesRepository } from './email-sequences.repository';
import type { EmailTemplatesRepository } from './email-templates.repository';
import type { UnsubscribesRepository } from './email-hub.repository';
import type { EmailService } from './email.service';

const ORG = 'org-1';
const user = { id: 'user-1', organizationId: ORG } as RequestUser;

function sequenceWithSteps() {
  return {
    id: 'seq-1',
    steps: [
      { emailTemplateId: 'tpl-1', order: 1, delayHours: 0 },
      { emailTemplateId: 'tpl-2', order: 2, delayHours: 24 },
    ],
  };
}

function setup() {
  const sequences = {
    findOneOrFail: jest.fn().mockResolvedValue(sequenceWithSteps()),
    findPage: jest.fn().mockResolvedValue({ rows: [], total: 0 }),
    create: jest.fn(),
    update: jest.fn(),
    softDelete: jest.fn(),
    replaceSteps: jest.fn(),
  };
  const enrollments = {
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockImplementation((_orgId: string, data: Record<string, unknown>) => Promise.resolve({ id: 'enr-1', organizationId: ORG, enrolledAt: new Date(), ...data })),
    findMany: jest.fn().mockResolvedValue([]),
    findOneOrFail: jest.fn(),
    update: jest.fn().mockImplementation((_orgId: string, id: string, data: Record<string, unknown>) => Promise.resolve({ id, ...data })),
    findOne: jest.fn(),
    findDue: jest.fn().mockResolvedValue([]),
  };
  const templates = { exists: jest.fn().mockResolvedValue(true) };
  const clients = { findOne: jest.fn().mockResolvedValue(null) };
  const contacts = { findOne: jest.fn().mockResolvedValue(null) };
  const leads = { findOne: jest.fn().mockResolvedValue(null) };
  const conversations = { findFirst: jest.fn().mockResolvedValue(null) };
  const unsubscribes = { isUnsubscribed: jest.fn().mockResolvedValue(false) };
  const email = { queueEmail: jest.fn().mockResolvedValue({ id: 'msg-1' }), dispatch: jest.fn().mockResolvedValue(undefined) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const tx = { run: jest.fn((fn: (db: unknown) => unknown) => fn({})) };
  const service = new EmailSequencesService(
    sequences as unknown as EmailSequencesRepository,
    enrollments as unknown as EmailSequenceEnrollmentsRepository,
    templates as unknown as EmailTemplatesRepository,
    clients as unknown as ClientsRepository,
    contacts as unknown as ContactsRepository,
    leads as unknown as LeadsRepository,
    conversations as unknown as ConversationsRepository,
    unsubscribes as unknown as UnsubscribesRepository,
    email as unknown as EmailService,
    audit as unknown as AuditService,
    tx as unknown as TransactionService,
  );
  return { service, sequences, enrollments, templates, clients, contacts, leads, conversations, unsubscribes, email, audit };
}

describe('EmailSequencesService.enroll', () => {
  it('enrolls with the given email and schedules the first step by its delay', async () => {
    const { service, enrollments } = setup();
    const now = Date.now();
    const result = await service.enroll(user, 'seq-1', { email: 'a@b.com' } as never);
    expect(enrollments.create).toHaveBeenCalledWith(
      ORG,
      expect.objectContaining({ sequenceId: 'seq-1', email: 'a@b.com', status: 'active', currentStep: 0 }),
      expect.anything(),
    );
    expect(result.id).toBe('enr-1');
    const sentAt = (enrollments.create.mock.calls[0][1] as { nextSendAt: Date }).nextSendAt;
    expect(sentAt.getTime()).toBeGreaterThanOrEqual(now);
  });

  it('resolves the email from a contact when no email is given', async () => {
    const { service, contacts, enrollments } = setup();
    contacts.findOne.mockResolvedValue({ email: 'Contact@X.com' });
    await service.enroll(user, 'seq-1', { contactId: 'c1' } as never);
    expect(enrollments.create).toHaveBeenCalledWith(ORG, expect.objectContaining({ email: 'contact@x.com' }), expect.anything());
  });

  it('rejects when no email can be resolved', async () => {
    const { service } = setup();
    await expect(service.enroll(user, 'seq-1', { contactId: 'unknown' } as never)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects enrolling into a sequence with no steps', async () => {
    const { service, sequences } = setup();
    sequences.findOneOrFail.mockResolvedValue({ id: 'seq-1', steps: [] });
    await expect(service.enroll(user, 'seq-1', { email: 'a@b.com' } as never)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns the existing active enrollment instead of duplicating', async () => {
    const { service, enrollments } = setup();
    const existing = { id: 'enr-existing', status: 'active', enrolledAt: new Date() };
    enrollments.findFirst.mockResolvedValue(existing);
    const result = await service.enroll(user, 'seq-1', { email: 'a@b.com' } as never);
    expect(result.id).toBe('enr-existing');
    expect(enrollments.create).not.toHaveBeenCalled();
  });
});

describe('EmailSequencesService.replaceSteps', () => {
  it('rejects duplicate order values', () => {
    const { service } = setup();
    expect(() =>
      service.replaceSteps(user, 'seq-1', { steps: [{ emailTemplateId: 't1', order: 1 }, { emailTemplateId: 't2', order: 1 }] } as never),
    ).toThrow(BadRequestException);
  });

  it('rejects a step referencing an unknown template', async () => {
    const { service, templates } = setup();
    templates.exists.mockResolvedValue(false);
    await expect(
      service.replaceSteps(user, 'seq-1', { steps: [{ emailTemplateId: 'missing', order: 1 }] } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('EmailSequencesService.processOne', () => {
  function enrollment(overrides: Record<string, unknown> = {}) {
    return {
      id: 'enr-1',
      organizationId: ORG,
      sequenceId: 'seq-1',
      status: 'active',
      currentStep: 0,
      nextSendAt: new Date(Date.now() - 1000),
      email: 'a@b.com',
      clientId: null,
      contactId: null,
      leadId: null,
      enrolledAt: new Date(Date.now() - 100_000),
      ...overrides,
    };
  }

  it('does nothing when not due, inactive, or missing', async () => {
    const { service, enrollments } = setup();
    enrollments.findOne.mockResolvedValue(null);
    expect(await service.processOne(ORG, 'enr-1')).toBe(false);

    enrollments.findOne.mockResolvedValue(enrollment({ status: 'stopped' }));
    expect(await service.processOne(ORG, 'enr-1')).toBe(false);

    enrollments.findOne.mockResolvedValue(enrollment({ nextSendAt: new Date(Date.now() + 100_000) }));
    expect(await service.processOne(ORG, 'enr-1')).toBe(false);
  });

  it('stops the enrollment if the address has since unsubscribed', async () => {
    const { service, enrollments, unsubscribes, email } = setup();
    enrollments.findOne.mockResolvedValue(enrollment());
    unsubscribes.isUnsubscribed.mockResolvedValue(true);
    const result = await service.processOne(ORG, 'enr-1');
    expect(result).toBe(false);
    expect(enrollments.update).toHaveBeenCalledWith(ORG, 'enr-1', expect.objectContaining({ status: 'stopped', stoppedReason: 'unsubscribed' }));
    expect(email.queueEmail).not.toHaveBeenCalled();
  });

  it('stops the enrollment if the recipient replied since enrolling', async () => {
    const { service, enrollments, conversations, email } = setup();
    const e = enrollment();
    enrollments.findOne.mockResolvedValue(e);
    conversations.findFirst.mockResolvedValue({ lastInboundAt: new Date() });
    const result = await service.processOne(ORG, 'enr-1');
    expect(result).toBe(false);
    expect(enrollments.update).toHaveBeenCalledWith(ORG, 'enr-1', expect.objectContaining({ status: 'stopped', stoppedReason: 'replied' }));
    expect(email.queueEmail).not.toHaveBeenCalled();
  });

  it('sends the current step and schedules the next one by its delay', async () => {
    const { service, enrollments, email } = setup();
    enrollments.findOne.mockResolvedValue(enrollment());
    const result = await service.processOne(ORG, 'enr-1');
    expect(result).toBe(true);
    expect(email.queueEmail).toHaveBeenCalledWith(
      { organizationId: ORG, userId: null },
      expect.objectContaining({ to: 'a@b.com', templateId: 'tpl-1' }),
      expect.anything(),
    );
    expect(email.dispatch).toHaveBeenCalledWith(ORG, 'msg-1');
    expect(enrollments.update).toHaveBeenCalledWith(ORG, 'enr-1', expect.objectContaining({ currentStep: 1, nextSendAt: expect.any(Date) }));
  });

  it('completes the enrollment after the last step', async () => {
    const { service, enrollments } = setup();
    enrollments.findOne.mockResolvedValue(enrollment({ currentStep: 1 }));
    const result = await service.processOne(ORG, 'enr-1');
    expect(result).toBe(true);
    expect(enrollments.update).toHaveBeenCalledWith(ORG, 'enr-1', expect.objectContaining({ currentStep: 2, nextSendAt: null, status: 'completed' }));
  });

  it('marks completed immediately if currentStep already points past the last step', async () => {
    const { service, enrollments, email } = setup();
    enrollments.findOne.mockResolvedValue(enrollment({ currentStep: 5 }));
    const result = await service.processOne(ORG, 'enr-1');
    expect(result).toBe(false);
    expect(email.queueEmail).not.toHaveBeenCalled();
    expect(enrollments.update).toHaveBeenCalledWith(ORG, 'enr-1', expect.objectContaining({ status: 'completed', nextSendAt: null }));
  });
});

describe('EmailSequencesService.processDue', () => {
  it('advances each due enrollment and counts successes, swallowing per-enrollment errors', async () => {
    const { service, enrollments } = setup();
    enrollments.findDue.mockResolvedValue([
      { id: 'enr-ok', organizationId: ORG },
      { id: 'enr-bad', organizationId: ORG },
    ]);
    jest.spyOn(service, 'processOne').mockImplementation(async (_orgId, id) => {
      if (id === 'enr-bad') throw new Error('boom');
      return true;
    });
    const count = await service.processDue();
    expect(count).toBe(1);
  });
});
