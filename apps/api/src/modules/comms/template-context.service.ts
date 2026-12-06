import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Db } from '../../common/prisma/prisma.types';
import { ClientsRepository } from '../clients/clients.repository';
import { ContactsRepository } from '../contacts/contacts.repository';
import { LeadsRepository } from '../leads/leads.repository';
import { UsersRepository } from '../users/users.repository';
import type { TemplateVars } from './lib/template-renderer';

export interface ContextRefs {
  clientId?: string | null;
  contactId?: string | null;
  leadId?: string | null;
  userId?: string | null;
}

/** Builds the variable bag templates are rendered against (`client.name`, `contact.firstName`, ...). */
@Injectable()
export class TemplateContextService {
  constructor(
    private readonly clients: ClientsRepository,
    private readonly contacts: ContactsRepository,
    private readonly leads: LeadsRepository,
    private readonly users: UsersRepository,
    private readonly config: ConfigService,
  ) {}

  async build(orgId: string, refs: ContextRefs, extra: TemplateVars = {}, db?: Db): Promise<TemplateVars> {
    const [client, contact, lead, user] = await Promise.all([
      refs.clientId ? this.clients.findOne(orgId, refs.clientId, db) : null,
      refs.contactId ? this.contacts.findOne(orgId, refs.contactId, db) : null,
      refs.leadId ? this.leads.findOne(orgId, refs.leadId, db) : null,
      refs.userId ? this.users.findOne(orgId, refs.userId, db) : null,
    ]);
    const portalUrl = this.config.get<string>('PORTAL_URL') ?? `${(this.config.get<string>('WEB_URL') ?? 'http://localhost:5173').replace(/\/$/, '')}/portal`;
    return {
      client: client ? { id: client.id, name: client.name, email: client.email, phone: client.phone, industry: client.industry, website: client.website } : {},
      contact: contact
        ? { id: contact.id, firstName: contact.firstName, lastName: contact.lastName ?? '', name: [contact.firstName, contact.lastName].filter(Boolean).join(' '), email: contact.email, phone: contact.phone, whatsappNumber: contact.whatsappNumber }
        : {},
      lead: lead ? { id: lead.id, name: lead.name, email: lead.email, phone: lead.phone, whatsappNumber: lead.whatsappNumber, companyName: lead.companyName } : {},
      user: user ? { id: user.id, name: user.name, email: user.email } : {},
      portal: { url: portalUrl },
      ...extra,
    };
  }
}
