import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface WhatsappCredentials {
  accessToken: string;
  phoneNumberId: string;
  wabaId?: string;
}

export class WhatsappCloudError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
  ) {
    super(message);
    this.name = 'WhatsappCloudError';
  }

  /** Network blips, 429 and 5xx are worth retrying; 4xx payload/permission errors are not. */
  get retryable(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

export interface MetaTemplate {
  id?: string;
  name: string;
  language: string;
  category?: string;
  status?: string;
  rejected_reason?: string;
  components?: { type: string; text?: string; [k: string]: unknown }[];
}

/** Thin Graph API client (uses global `fetch`, so it can be stubbed in tests). */
@Injectable()
export class WhatsappCloudClient {
  constructor(private readonly config: ConfigService) {}

  private get base(): string {
    const root = (this.config.get<string>('WHATSAPP_GRAPH_URL') ?? 'https://graph.facebook.com').replace(/\/$/, '');
    return `${root}/${this.config.get<string>('WHATSAPP_GRAPH_VERSION') ?? 'v20.0'}`;
  }

  private async call<T>(url: string, token: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
    } catch (e) {
      throw new WhatsappCloudError(`WhatsApp network error: ${(e as Error).message}`, 0);
    }
    const body = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number } };
    if (!res.ok) throw new WhatsappCloudError(body.error?.message ?? `WhatsApp API error ${res.status}`, res.status, body.error?.code);
    return body;
  }

  /** POST /{phone-number-id}/messages -> wamid of the accepted message. */
  async sendMessage(creds: WhatsappCredentials, payload: Record<string, unknown>): Promise<{ wamid: string }> {
    const body = await this.call<{ messages?: { id: string }[] }>(`${this.base}/${creds.phoneNumberId}/messages`, creds.accessToken, {
      method: 'POST',
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...payload }),
    });
    const wamid = body.messages?.[0]?.id;
    if (!wamid) throw new WhatsappCloudError('WhatsApp API returned no message id', 502);
    return { wamid };
  }

  /** GET /{waba-id}/message_templates (follows cursors). */
  async listTemplates(creds: WhatsappCredentials): Promise<MetaTemplate[]> {
    if (!creds.wabaId) throw new WhatsappCloudError('WhatsApp business account id (wabaId) is not configured', 400);
    const out: MetaTemplate[] = [];
    let url: string | undefined = `${this.base}/${creds.wabaId}/message_templates?limit=100&fields=id,name,language,category,status,components,rejected_reason`;
    for (let page = 0; url && page < 20; page++) {
      const body: { data?: MetaTemplate[]; paging?: { next?: string } } = await this.call(url, creds.accessToken);
      out.push(...(body.data ?? []));
      url = body.paging?.next;
    }
    return out;
  }
}
