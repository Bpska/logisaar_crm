import { toPortalApprovalDto, toPortalFileDto, toPortalInvoiceDto, toPortalProjectDto } from './portal.mapper';

/**
 * Explicit regression test: nothing staff-only (cost/rate fields, internal notes, other clients'
 * data) may ever appear on a portal response, however the upstream row is shaped. Each test feeds
 * a row that WOULD carry an internal field if the repository's include leaked it, and asserts the
 * mapped DTO never surfaces it.
 */
describe('Portal mappers never leak internal-only fields', () => {
  it('toPortalProjectDto has no cost/rate/budget fields, even if present on the row', () => {
    const row = {
      id: 'p1', name: 'Project', code: null, description: null, clientId: 'c1',
      service: null, manager: null, status: 'in_progress', startDate: null, dueDate: null, progressPercent: 40,
      milestones: [{ id: 'm1', projectId: 'p1', name: 'M1', description: null, status: 'pending', approvalStatus: 'not_required', dueDate: null, completedAt: null, amount: '50000.00' }],
      createdAt: new Date('2026-01-01'),
      // Internal-only fields that must never reach the portal, even if a future include adds them to the row:
      budget: '500000.00', estimateHours: '120.00', internalNotes: 'Client is difficult, bill at premium rate',
    } as never;
    const dto = toPortalProjectDto(row);
    const json = JSON.stringify(dto);
    expect(json).not.toMatch(/budget/i);
    expect(json).not.toMatch(/estimateHours|estimate_hours/i);
    expect(json).not.toMatch(/internalNotes|premium rate/i);
    // the milestone's billable `amount` IS meant for the client (it's the sign-off amount) and is intentionally omitted
    // from the current PortalMilestoneDto shape — assert it stays that way unless a future change deliberately adds it.
    expect(Object.keys(dto.milestones[0] as object)).not.toContain('amount');
  });

  it('toPortalFileDto carries only what the portal needs, never uploader internals or storage keys', () => {
    const row = { id: 'f1', originalName: 'brief.pdf', mimeType: 'application/pdf', sizeBytes: 100, folder: null, uploadedBy: null, createdAt: new Date(), storageKey: 'org/secret/path', bucket: 'internal-bucket', checksum: 'abc' } as never;
    const dto = toPortalFileDto(row, 'https://signed.example.test/f1');
    expect(JSON.stringify(dto)).not.toMatch(/storageKey|storage_key|bucket|checksum/i);
  });

  it('toPortalApprovalDto never includes the project\'s manager, client id or other staff-only refs beyond projectName/projectId', () => {
    const row = {
      id: 'm1', name: 'Sign-off', description: null, approvalStatus: 'pending', dueDate: null, approvedAt: null,
      createdAt: new Date(), updatedAt: new Date(), projectId: 'p1',
      project: { id: 'p1', name: 'Project', managerId: 'staff-user-id', clientId: 'c1' },
    } as never;
    const dto = toPortalApprovalDto(row);
    expect(JSON.stringify(dto)).not.toMatch(/managerId|staff-user-id/i);
  });

  it('toPortalInvoiceDto strips payment attribution (recordedBy) a staff response would carry', () => {
    const invoiceDto = {
      id: 'i1', invoiceNumber: 'INV-1', payments: [{ id: 'pay1', amount: '1000.00', recordedBy: { id: 'u1', name: 'Staff Member', email: 's@logisaar.in', firstName: 'Staff', lastName: 'Member', avatarUrl: null } }],
    } as never;
    const dto = toPortalInvoiceDto(invoiceDto);
    expect(dto.payments[0]?.recordedBy).toBeNull();
    expect(JSON.stringify(dto)).not.toMatch(/Staff Member/);
  });
});
