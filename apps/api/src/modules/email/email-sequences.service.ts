import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { ConversationsRepository } from '../comms/comms.repository';
import { ContactsRepository } from '../contacts/contacts.repository';
import { LeadsRepository } from '../leads/leads.repository';
import type {
  CreateEmailSequenceDto,
  EmailSequenceEnrollmentResponseDto,
  EmailSequenceResponseDto,
  EnrollInSequenceDto,
  ListEmailSequencesQueryDto,
  ReplaceSequenceStepsDto,
  UpdateEmailSequenceDto,
} from './dto/email-sequence.dto';
import { toEmailSequenceDto, toEnrollmentDto } from './email-sequences.mapper';
import { EMAIL_SEQUENCE_SEARCH_FIELDS, EMAIL_SEQUENCE_SORTABLE, EmailSequenceEnrollmentsRepository, EmailSequencesRepository } from './email-sequences.repository';
import { EmailTemplatesRepository } from './email-templates.repository';
import { UnsubscribesRepository } from './email-hub.repository';
import { EmailService } from './email.service';

export interface RefInput {
  clientId?: string;
  contactId?: string;
  leadId?: string;
  email?: string;
}

@Injectable()
export class EmailSequencesService {
  private readonly logger = new Logger(EmailSequencesService.name);

  constructor(
    private readonly sequences: EmailSequencesRepository,
    private readonly enrollments: EmailSequenceEnrollmentsRepository,
    private readonly templates: EmailTemplatesRepository,
    private readonly clients: ClientsRepository,
    private readonly contacts: ContactsRepository,
    private readonly leads: LeadsRepository,
    private readonly conversations: ConversationsRepository,
    private readonly unsubscribes: UnsubscribesRepository,
    private readonly email: EmailService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  // ----- Sequence CRUD -------------------------------------------------------

  async list(user: RequestUser, query: ListEmailSequencesQueryDto): Promise<PaginatedResponse<EmailSequenceResponseDto>> {
    const search = buildSearchWhere(query.q, EMAIL_SEQUENCE_SEARCH_FIELDS);
    const and: Prisma.EmailSequenceWhereInput[] = [];
    if (search) and.push(search);
    if (query.status) and.push({ status: query.status });
    const { rows, total } = await this.sequences.findPage(user.organizationId, { where: and.length ? { AND: and } : {}, ...buildListArgs(query, { sortable: EMAIL_SEQUENCE_SORTABLE, defaultSort: 'name' }) });
    return paginate(rows.map(toEmailSequenceDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<EmailSequenceResponseDto> {
    return toEmailSequenceDto(await this.sequences.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateEmailSequenceDto): Promise<EmailSequenceResponseDto> {
    return this.tx.run(async (db) => {
      const row = await this.sequences.create(user.organizationId, { name: dto.name, description: dto.description ?? null, createdById: user.id }, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'email_sequence', entityId: row.id, after: row }, db);
      return toEmailSequenceDto(await this.sequences.findOneOrFail(user.organizationId, row.id, db));
    });
  }

  update(user: RequestUser, id: string, dto: UpdateEmailSequenceDto): Promise<EmailSequenceResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.sequences.findOneOrFail(user.organizationId, id, db);
      const after = await this.sequences.update(user.organizationId, id, dto, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'email_sequence', entityId: id, before, after }, db);
      return toEmailSequenceDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.sequences.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'email_sequence', entityId: id, before }, db);
    });
  }

  replaceSteps(user: RequestUser, id: string, dto: ReplaceSequenceStepsDto): Promise<EmailSequenceResponseDto> {
    const orders = dto.steps.map((s) => s.order);
    if (new Set(orders).size !== orders.length) throw new BadRequestException({ message: 'Step order values must be unique', details: { field: 'steps' } });
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      await this.sequences.findOneOrFail(orgId, id, db);
      for (const step of dto.steps) {
        if (!(await this.templates.exists(orgId, step.emailTemplateId, db))) {
          throw new BadRequestException({ message: `emailTemplateId ${step.emailTemplateId} not found`, details: { field: 'steps' } });
        }
      }
      await this.sequences.replaceSteps(orgId, id, [...dto.steps].sort((a, b) => a.order - b.order), db);
      const after = await this.sequences.findOneOrFail(orgId, id, db);
      await this.audit.record({ actor: user, action: 'email_sequence.replace_steps', entityType: 'email_sequence', entityId: id, after }, db);
      return toEmailSequenceDto(after);
    });
  }

  // ----- Enrollment ----------------------------------------------------------

  async enroll(user: RequestUser, sequenceId: string, dto: EnrollInSequenceDto): Promise<EmailSequenceEnrollmentResponseDto> {
    const orgId = user.organizationId;
    const sequence = await this.sequences.findOneOrFail(orgId, sequenceId);
    if (!sequence.steps.length) throw new BadRequestException({ message: 'The sequence has no steps yet', details: { field: 'steps' } });
    const email = await this.resolveEmail(orgId, dto);
    if (!email) throw new BadRequestException({ message: 'Could not resolve an email address for this enrollment', details: { field: 'email' } });
    return this.tx.run(async (db) => {
      const existing = await this.enrollments.findFirst(orgId, { sequenceId, email: { equals: email, mode: 'insensitive' } } as Prisma.EmailSequenceEnrollmentWhereInput, db);
      if (existing && existing.status === 'active') return toEnrollmentDto(existing);
      const firstStep = sequence.steps[0];
      if (!firstStep) throw new BadRequestException({ message: 'The sequence has no steps yet', details: { field: 'steps' } });
      const row = await this.enrollments.create(
        orgId,
        {
          sequenceId,
          clientId: dto.clientId ?? null,
          contactId: dto.contactId ?? null,
          leadId: dto.leadId ?? null,
          email,
          status: 'active',
          currentStep: 0,
          nextSendAt: new Date(Date.now() + firstStep.delayHours * 3_600_000),
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'email_sequence.enroll', entityType: 'email_sequence', entityId: sequenceId, after: row }, db);
      return toEnrollmentDto(row);
    });
  }

  async listEnrollments(user: RequestUser, sequenceId: string): Promise<EmailSequenceEnrollmentResponseDto[]> {
    await this.sequences.findOneOrFail(user.organizationId, sequenceId);
    const rows = await this.enrollments.findMany(user.organizationId, { where: { sequenceId }, orderBy: [{ enrolledAt: 'desc' }] });
    return rows.map(toEnrollmentDto);
  }

  stopEnrollment(user: RequestUser, enrollmentId: string, reason = 'manually stopped'): Promise<EmailSequenceEnrollmentResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.enrollments.findOneOrFail(user.organizationId, enrollmentId, db);
      const after = await this.enrollments.update(user.organizationId, enrollmentId, { status: 'stopped', stoppedReason: reason, nextSendAt: null }, db);
      await this.audit.record({ actor: user, action: 'email_sequence.stop', entityType: 'email_sequence', entityId: before.sequenceId, before, after }, db);
      return toEnrollmentDto(after);
    });
  }

  private async resolveEmail(orgId: string, dto: RefInput): Promise<string | null> {
    if (dto.email) return dto.email.toLowerCase();
    if (dto.contactId) return (await this.contacts.findOne(orgId, dto.contactId))?.email?.toLowerCase() ?? null;
    if (dto.clientId) return (await this.clients.findOne(orgId, dto.clientId))?.email?.toLowerCase() ?? null;
    if (dto.leadId) return (await this.leads.findOne(orgId, dto.leadId))?.email?.toLowerCase() ?? null;
    return null;
  }

  // ----- Processor -------------------------------------------------------

  /** Poller entry point: advances every enrollment whose `nextSendAt` is due. Never throws. */
  async processDue(now = new Date(), limit = 100): Promise<number> {
    const due = await this.enrollments.findDue(now, limit);
    let advanced = 0;
    for (const enrollment of due) {
      try {
        if (await this.processOne(enrollment.organizationId, enrollment.id, now)) advanced++;
      } catch (e) {
        this.logger.error(`Sequence enrollment ${enrollment.id} failed: ${(e as Error).message}`);
      }
    }
    return advanced;
  }

  async processOne(orgId: string, enrollmentId: string, now = new Date()): Promise<boolean> {
    const enrollment = await this.enrollments.findOne(orgId, enrollmentId);
    if (!enrollment || enrollment.status !== 'active' || !enrollment.nextSendAt || enrollment.nextSendAt > now) return false;

    if (await this.unsubscribes.isUnsubscribed(orgId, enrollment.email)) {
      await this.enrollments.update(orgId, enrollmentId, { status: 'stopped', stoppedReason: 'unsubscribed', nextSendAt: null });
      return false;
    }
    if (await this.hasReplied(orgId, enrollment)) {
      await this.enrollments.update(orgId, enrollmentId, { status: 'stopped', stoppedReason: 'replied', nextSendAt: null });
      return false;
    }

    const sequence = await this.sequences.findOneOrFail(orgId, enrollment.sequenceId);
    const step = sequence.steps[enrollment.currentStep];
    if (!step) {
      await this.enrollments.update(orgId, enrollmentId, { status: 'completed', completedAt: now, nextSendAt: null });
      return false;
    }

    const ctx = { organizationId: orgId, userId: null };
    const refs = { clientId: enrollment.clientId, contactId: enrollment.contactId, leadId: enrollment.leadId };
    const message = await this.tx.run((db) => this.email.queueEmail(ctx, { to: enrollment.email, templateId: step.emailTemplateId, ...refs }, db));
    await this.email.dispatch(orgId, message.id);

    const nextStep = sequence.steps[enrollment.currentStep + 1];
    await this.enrollments.update(orgId, enrollmentId, {
      currentStep: enrollment.currentStep + 1,
      nextSendAt: nextStep ? new Date(now.getTime() + nextStep.delayHours * 3_600_000) : null,
      ...(nextStep ? {} : { status: 'completed', completedAt: now }),
    });
    return true;
  }

  /** Stops the sequence if the recipient has replied by email since enrolling (a later inbound message on their email thread). */
  private async hasReplied(orgId: string, enrollment: { email: string; clientId: string | null; contactId: string | null; leadId: string | null; enrolledAt: Date }): Promise<boolean> {
    const conversation = await this.conversations.findFirst(orgId, {
      channel: 'email',
      participantAddress: { equals: enrollment.email, mode: 'insensitive' },
      ...(enrollment.clientId ? { clientId: enrollment.clientId } : {}),
      ...(enrollment.contactId ? { contactId: enrollment.contactId } : {}),
      ...(enrollment.leadId ? { leadId: enrollment.leadId } : {}),
    } as Prisma.ConversationWhereInput);
    return Boolean(conversation?.lastInboundAt && conversation.lastInboundAt > enrollment.enrolledAt);
  }
}
