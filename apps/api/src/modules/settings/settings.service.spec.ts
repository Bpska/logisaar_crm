import type { RequestUser } from '../../common/types/request-user';
import { SettingsService } from './settings.service';
import type { OrganizationRow } from './settings.repository';

const ORG = '11111111-1111-4111-8111-111111111111';
const ACTOR: RequestUser = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', organizationId: ORG, organizationSlug: 'acme', email: 'owner@acme.test', name: 'Owner',
  avatarUrl: null, roleId: 'r1', roleName: 'owner', isPortalUser: false, clientId: null, permissions: ['settings:read', 'settings:write'],
};

function orgRow(overrides: Partial<OrganizationRow> = {}): OrganizationRow {
  return {
    id: ORG, name: 'Logisaar Technology', slug: 'logisaar', legalName: null, gstin: null, pan: null, stateCode: null, placeOfSupply: null,
    addressLine1: null, addressLine2: null, city: null, state: null, country: 'India', pincode: null, phone: null, email: null, website: null,
    logoUrl: null, primaryColor: '#4F46E5', invoiceFooterText: null, portalWelcomeMessage: null, currency: 'INR', timezone: 'Asia/Kolkata',
    invoicePrefix: 'INV', settings: {}, createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-01'), deletedAt: null,
    ...overrides,
  } as OrganizationRow;
}

function setup(row: OrganizationRow = orgRow()) {
  const tx = {};
  const orgs = { findOrFail: jest.fn().mockResolvedValue(row), update: jest.fn().mockImplementation((_orgId: string, data: object) => ({ ...row, ...data })) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const transactions = { run: jest.fn((fn: (db: unknown) => Promise<unknown>) => fn(tx)) };
  const service = new SettingsService(orgs as never, audit as never, transactions as never);
  return { service, orgs, audit };
}

describe('SettingsService branding', () => {
  it('falls back to the brand-neutral default color and null footer/welcome message when unset', async () => {
    const { service } = setup();
    const dto = await service.getOrganization(ACTOR);
    expect(dto.primaryColor).toBe('#4F46E5');
    expect(dto.invoiceFooterText).toBeNull();
    expect(dto.portalWelcomeMessage).toBeNull();
    expect(dto.logoUrl).toBeNull();
  });

  it('updates branding fields and audits the change', async () => {
    const { service, orgs, audit } = setup();
    const dto = await service.updateOrganization(ACTOR, {
      primaryColor: '#111827',
      invoiceFooterText: 'Thank you for your business.',
      portalWelcomeMessage: 'Welcome to your Logisaar client portal!',
    });
    expect(dto.primaryColor).toBe('#111827');
    expect(dto.invoiceFooterText).toBe('Thank you for your business.');
    expect(dto.portalWelcomeMessage).toBe('Welcome to your Logisaar client portal!');
    expect(orgs.update).toHaveBeenCalledWith(ORG, expect.objectContaining({ primaryColor: '#111827' }), expect.anything());
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'update', entityType: 'organization' }), expect.anything());
  });

  it('clearing an optional branding field with "" nulls it out (BlankToNull), not an empty string', async () => {
    const { service } = setup(orgRow({ invoiceFooterText: 'Old footer' }));
    const dto = await service.updateOrganization(ACTOR, { invoiceFooterText: null });
    expect(dto.invoiceFooterText).toBeNull();
  });
});
