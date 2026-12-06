import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { mergePackageLine, newShareToken, PROPOSAL_TRANSITIONS } from './proposals.service';
import type { PackageDefaults } from './proposals.service';

const pkg: PackageDefaults = {
  id: 'pkg-1',
  name: 'SEO Growth',
  description: 'Monthly SEO retainer',
  serviceId: 'svc-seo',
  defaultPriceInr: new Prisma.Decimal('25000'),
  defaultQty: new Prisma.Decimal('3'),
  unit: 'month',
  hsnSac: '998365',
  billingType: 'retainer',
  effectiveGstRate: '18.00',
};

describe('proposal builder: package lines', () => {
  it('takes every default from the service package', () => {
    const line = mergePackageLine({ servicePackageId: 'pkg-1' }, pkg);
    expect(line).toMatchObject({ servicePackageId: 'pkg-1', serviceId: 'svc-seo', description: 'SEO Growth\nMonthly SEO retainer', billingType: 'retainer', unit: 'month', hsnSac: '998365' });
    expect(line.quantity.toFixed(2)).toBe('3.00');
    expect(line.unitPrice.toFixed(2)).toBe('25000.00');
    expect(line.taxRate.toFixed(2)).toBe('18.00');
  });

  it('lets qty / price / tax / discount / description overrides win', () => {
    const line = mergePackageLine({ servicePackageId: 'pkg-1', quantity: 6, unitPrice: '22000', taxRate: 12, discount: '1000', description: 'SEO (6 months)' }, pkg);
    expect(line.quantity.toNumber()).toBe(6);
    expect(line.unitPrice.toFixed(2)).toBe('22000.00');
    expect(line.taxRate.toNumber()).toBe(12);
    expect(line.discount.toFixed(2)).toBe('1000.00');
    expect(line.description).toBe('SEO (6 months)');
  });

  it('custom lines need a description and a price', () => {
    expect(mergePackageLine({ description: 'Hosting', unitPrice: '12000' }, null)).toMatchObject({ servicePackageId: null, billingType: 'one_time' });
    expect(() => mergePackageLine({ unitPrice: '1' }, null)).toThrow(BadRequestException);
    expect(() => mergePackageLine({ description: 'x' }, null)).toThrow(BadRequestException);
  });
});

describe('proposal status + share token', () => {
  it('accepted is final; expired can be re-sent', () => {
    expect(PROPOSAL_TRANSITIONS.accepted).toEqual([]);
    expect(PROPOSAL_TRANSITIONS.expired).toContain('sent');
  });
  it('share tokens are 32 url-safe chars and unique', () => {
    const a = newShareToken();
    expect(a).toMatch(/^[\w-]{32}$/);
    expect(newShareToken()).not.toBe(a);
  });
});
