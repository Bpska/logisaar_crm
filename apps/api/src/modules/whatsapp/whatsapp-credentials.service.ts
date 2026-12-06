import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IntegrationsService } from '../integrations/integrations.service';
import type { WhatsappCredentials } from './whatsapp-cloud.client';

interface StoredCredentials {
  accessToken?: string;
  phoneNumberId?: string;
  wabaId?: string;
}

/**
 * Per-tenant WhatsApp credentials: a connected `whatsapp_cloud` integration wins,
 * otherwise the WHATSAPP_* environment variables apply.
 */
@Injectable()
export class WhatsappCredentialsService {
  constructor(
    private readonly integrations: IntegrationsService,
    private readonly config: ConfigService,
  ) {}

  async resolve(orgId: string): Promise<(WhatsappCredentials & { integrationId: string | null }) | null> {
    const integration = await this.integrations.resolve<StoredCredentials>(orgId, 'whatsapp_cloud');
    if (integration?.credentials.accessToken) {
      const phoneNumberId = integration.credentials.phoneNumberId ?? integration.externalAccountId ?? (integration.config.phoneNumberId as string | undefined);
      const wabaId = integration.credentials.wabaId ?? (integration.config.wabaId as string | undefined) ?? this.config.get<string>('WHATSAPP_BUSINESS_ACCOUNT_ID');
      if (phoneNumberId) return { accessToken: integration.credentials.accessToken, phoneNumberId, wabaId, integrationId: integration.id };
    }
    const accessToken = this.config.get<string>('WHATSAPP_ACCESS_TOKEN');
    const phoneNumberId = this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID');
    if (!accessToken || !phoneNumberId) return null;
    return { accessToken, phoneNumberId, wabaId: this.config.get<string>('WHATSAPP_BUSINESS_ACCOUNT_ID') || undefined, integrationId: null };
  }
}
