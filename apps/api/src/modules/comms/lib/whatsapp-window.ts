export const WHATSAPP_SESSION_WINDOW_HOURS = 24;

/**
 * Meta's "customer service window": free-form WhatsApp text can only be sent within 24h of the
 * customer's last inbound message; outside it, only an approved template may be sent.
 */
export function isWhatsappWindowOpen(lastInboundAt: Date | null | undefined, now: Date = new Date()): boolean {
  if (!lastInboundAt) return false;
  return now.getTime() - lastInboundAt.getTime() < WHATSAPP_SESSION_WINDOW_HOURS * 3_600_000;
}
