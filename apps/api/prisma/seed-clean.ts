/**
 * Logisaar CRM — Clean Production Seed (No Dummy / Demo Data).
 *
 * Seeds only essential foundational records:
 * - 1 Organization (Logisaar Technology)
 * - All permissions & system/custom roles (owner, admin, manager, member, client, sales, developer)
 * - 1 Administrator user (admin@logisaar.in / Admin@123)
 * - Default Teams (Sales, Delivery, Marketing)
 * - Indian GST Taxes (CGST 9%, SGST 9%, IGST 18%)
 * - Logisaar Core Service Catalogue (AI Agent, Website, App, Custom Software, SEO, Digital Marketing)
 * - Default Sales Pipeline & Stages
 * - Standard Client Onboarding Template
 *
 * 0 dummy leads, 0 dummy clients, 0 dummy projects, 0 dummy tasks, 0 dummy invoices.
 */
import { randomUUID } from 'node:crypto';
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';

const id = (): string => randomUUID();

export const RESOURCES = [
  'leads', 'clients', 'contacts', 'companies', 'deals', 'proposals', 'projects', 'tasks',
  'time_entries', 'onboarding', 'comms', 'campaigns', 'templates', 'files', 'notes', 'invoices',
  'payments', 'reports', 'automations', 'seo_reports', 'users', 'roles', 'settings', 'integrations', 'audit',
  'ai',
] as const;
const ACTIONS = ['read', 'write', 'delete'] as const;
const MANAGE_RESOURCES = ['settings', 'integrations', 'roles', 'users', 'leads', 'projects', 'tasks'];
const EXTRA_KEYS = ['leads:import', 'clients:merge', 'clients:gdpr'];

function permissionKeys(): string[] {
  const keys: string[] = [];
  for (const r of RESOURCES) for (const a of ACTIONS) keys.push(`${r}:${a}`);
  for (const r of MANAGE_RESOURCES) keys.push(`${r}:manage`);
  keys.push(...EXTRA_KEYS);
  return keys;
}

async function truncateAll(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename::text AS tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const list = rows.map((r) => `"${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export async function seedClean(prisma: PrismaClient): Promise<void> {
  console.log('Cleaning all existing data (truncating tables)...');
  await truncateAll(prisma);

  // 1. Organization
  console.log('Creating organization Logisaar Technology...');
  const org = await prisma.organization.create({
    data: {
      name: 'Logisaar Technology',
      slug: 'logisaar',
      legalName: 'Logisaar Technology Private Limited',
      gstin: '21AAACL1234A1Z5',
      pan: 'AAACL1234A',
      stateCode: '21',
      placeOfSupply: '21-Odisha',
      addressLine1: 'Plot 42, Infocity Road, Patia',
      city: 'Bhubaneswar',
      state: 'Odisha',
      country: 'India',
      pincode: '751024',
      phone: '+91 674 400 1234',
      email: 'contact@logisaar.in',
      website: 'https://logisaar.in',
      invoicePrefix: 'INV',
      settings: { fiscalYearStartMonth: 4, defaultPaymentTermsDays: 15, brandColor: '#4F46E5' },
    },
  });
  const orgId = org.id;
  const O = { organizationId: orgId };

  // 2. Permissions & Roles
  console.log('Seeding permissions catalog and system roles...');
  const keys = permissionKeys();
  await prisma.permission.createMany({
    data: keys.map((key) => {
      const [resource, action] = key.split(':');
      return { key, resource, action, description: `${action} ${resource.replace(/_/g, ' ')}` };
    }),
    skipDuplicates: true,
  });
  const perms = await prisma.permission.findMany({ select: { id: true, key: true } });
  const permId = new Map(perms.map((p) => [p.key, p.id]));

  const managerDenied = new Set([
    'roles:write', 'roles:delete', 'roles:manage',
    'integrations:write', 'integrations:delete', 'integrations:manage',
    'audit:delete', 'settings:manage', 'clients:gdpr',
  ]);
  const memberReadable = RESOURCES.filter((r) => !['audit', 'roles', 'integrations', 'settings'].includes(r));
  const memberKeys = [
    ...memberReadable.map((r) => `${r}:read`),
    'tasks:write', 'time_entries:write', 'comms:write', 'notes:write', 'files:write',
  ];
  const clientKeys = ['projects:read', 'files:read', 'invoices:read', 'onboarding:read', 'seo_reports:read'];

  const roleDefs: { name: string; description: string; keys: string[] }[] = [
    { name: 'owner', description: 'Full access, billing owner', keys },
    { name: 'admin', description: 'Full administrative access', keys },
    { name: 'manager', description: 'Manage sales & delivery; no role/integration admin', keys: keys.filter((k) => !managerDenied.has(k)) },
    { name: 'member', description: 'Team member: work on tasks/time/comms/notes', keys: memberKeys },
    { name: 'client', description: 'Client portal: own projects, files, invoices', keys: clientKeys },
  ];
  const customRoleDefs: { name: string; description: string; keys: string[] }[] = [
    {
      name: 'sales',
      description: 'Sales executive: works own leads, deals and proposals',
      keys: ['leads:read', 'leads:write', 'leads:import', 'contacts:read', 'contacts:write', 'companies:read', 'companies:write', 'deals:read', 'deals:write', 'proposals:read', 'proposals:write', 'clients:read', 'comms:read', 'comms:write', 'templates:read', 'notes:read', 'notes:write', 'files:read', 'files:write'],
    },
    {
      name: 'developer',
      description: 'Developer: assigned projects and tasks only',
      keys: ['projects:read', 'tasks:read', 'tasks:write', 'time_entries:read', 'time_entries:write', 'files:read', 'files:write', 'notes:read', 'notes:write', 'comms:read'],
    },
  ];

  const roleId: Record<string, string> = {};
  for (const def of roleDefs) {
    const role = await prisma.role.create({ data: { ...O, name: def.name, description: def.description, isSystem: true } });
    roleId[def.name] = role.id;
    await prisma.rolePermission.createMany({
      data: def.keys.map((k) => ({ ...O, roleId: role.id, permissionId: permId.get(k)! })),
    });
  }
  for (const def of customRoleDefs) {
    const role = await prisma.role.create({ data: { ...O, name: def.name, description: def.description, isSystem: false } });
    roleId[def.name] = role.id;
    await prisma.rolePermission.createMany({
      data: def.keys.map((k) => ({ ...O, roleId: role.id, permissionId: permId.get(k)! })),
    });
  }

  // 3. Admin User
  console.log('Creating primary administrator (admin@logisaar.in)...');
  const adminPasswordHash = await bcrypt.hash('Admin@123', 10);
  const adminId = id();
  await prisma.user.create({
    data: {
      id: adminId,
      ...O,
      roleId: roleId.owner,
      email: 'admin@logisaar.in',
      name: 'Logisaar Admin',
      designation: 'Director',
      phone: '+919437000001',
      passwordHash: adminPasswordHash,
      status: 'active',
      isPortalUser: false,
      twoFactorEnabled: false,
    },
  });

  // 4. Teams
  console.log('Creating core teams...');
  const salesTeamId = id();
  const deliveryTeamId = id();
  const marketingTeamId = id();
  await prisma.team.createMany({
    data: [
      { id: salesTeamId, ...O, name: 'Sales', description: 'Lead qualification, proposals, closing', leadId: adminId },
      { id: deliveryTeamId, ...O, name: 'Delivery', description: 'Project management & engineering', leadId: adminId },
      { id: marketingTeamId, ...O, name: 'Marketing', description: 'SEO, performance & social media', leadId: adminId },
    ],
  });
  await prisma.teamMember.createMany({
    data: [
      { ...O, teamId: salesTeamId, userId: adminId },
      { ...O, teamId: deliveryTeamId, userId: adminId },
      { ...O, teamId: marketingTeamId, userId: adminId },
    ],
  });

  // 5. Taxes (GST)
  console.log('Seeding GST taxes (CGST 9%, SGST 9%, IGST 18%)...');
  await prisma.tax.createMany({
    data: [
      { id: id(), ...O, name: 'CGST 9%', rate: 9, type: 'cgst', hsnSac: '9983' },
      { id: id(), ...O, name: 'SGST 9%', rate: 9, type: 'sgst', hsnSac: '9983' },
      { id: id(), ...O, name: 'IGST 18%', rate: 18, type: 'igst', hsnSac: '9983' },
    ],
  });

  // 6. Service Catalogue
  console.log('Seeding service catalogue...');
  await prisma.service.createMany({
    data: [
      { id: id(), ...O, name: 'AI Agent', type: 'ai_agent', sacCode: '998314', defaultPrice: 250000, billingType: 'one_time', description: 'Custom AI agents & chatbots (WhatsApp, web, voice)' },
      { id: id(), ...O, name: 'Website', type: 'website', sacCode: '998314', defaultPrice: 150000, billingType: 'one_time', description: 'Corporate & e-commerce websites' },
      { id: id(), ...O, name: 'App', type: 'app', sacCode: '998314', defaultPrice: 450000, billingType: 'one_time', description: 'Android / iOS / cross-platform apps' },
      { id: id(), ...O, name: 'Custom Software', type: 'custom_software', sacCode: '998313', defaultPrice: 600000, billingType: 'one_time', description: 'ERP, CRM, portals & integrations' },
      { id: id(), ...O, name: 'SEO', type: 'seo', sacCode: '998365', defaultPrice: 40000, billingType: 'retainer', description: 'Technical, on-page & local SEO' },
      { id: id(), ...O, name: 'Digital Marketing', type: 'digital_marketing', sacCode: '998361', defaultPrice: 50000, billingType: 'retainer', description: 'Meta/Google ads, social media management' },
    ],
  });

  // 7. Pipeline & Stages
  console.log('Seeding default sales pipeline...');
  const pipelineId = id();
  await prisma.pipeline.create({ data: { id: pipelineId, ...O, name: 'Default Sales Pipeline', isDefault: true } });
  await prisma.pipelineStage.createMany({
    data: [
      { id: id(), ...O, pipelineId, name: 'New', position: 0, probability: 10, color: '#94A3B8' },
      { id: id(), ...O, pipelineId, name: 'Discovery', position: 1, probability: 25, color: '#60A5FA' },
      { id: id(), ...O, pipelineId, name: 'Proposal', position: 2, probability: 50, color: '#A78BFA' },
      { id: id(), ...O, pipelineId, name: 'Negotiation', position: 3, probability: 75, color: '#F59E0B' },
      { id: id(), ...O, pipelineId, name: 'Won', position: 4, probability: 100, isWon: true, color: '#22C55E' },
      { id: id(), ...O, pipelineId, name: 'Lost', position: 5, probability: 0, isLost: true, color: '#EF4444' },
    ],
  });

  // 8. Onboarding Template
  console.log('Seeding standard onboarding template...');
  const onbTplId = id();
  await prisma.onboardingTemplate.create({
    data: { id: onbTplId, ...O, name: 'Standard Client Onboarding', description: 'Default onboarding checklist for new clients', isDefault: true },
  });
  const onbItems = [
    { title: 'Collect brand assets', description: 'Logo (SVG/PNG), brand guidelines, fonts, colors', requiresClientInput: true, dueOffsetDays: 3 },
    { title: 'Domain & hosting access', description: 'Registrar, DNS, cloud or cPanel access', requiresClientInput: true, dueOffsetDays: 5 },
    { title: 'Analytics & Search Console', description: 'Access to Google Analytics & Google Search Console', requiresClientInput: true, dueOffsetDays: 5 },
    { title: 'WhatsApp Business Number', description: 'WhatsApp Business number & Meta Business Manager access', requiresClientInput: true, dueOffsetDays: 7 },
    { title: 'Contract signed', description: 'MSA and SOW signed by client', requiresClientInput: false, dueOffsetDays: 1 },
  ];
  await prisma.onboardingTemplateItem.createMany({
    data: onbItems.map((it, i) => ({ id: id(), ...O, templateId: onbTplId, position: i, isRequired: true, ...it })),
  });

  console.log('Clean seed complete!');
  console.log('  Organization: Logisaar Technology');
  console.log('  Admin User: admin@logisaar.in (Password: Admin@123)');
  console.log('  Dummy leads: 0');
  console.log('  Dummy clients: 0');
  console.log('  Dummy projects: 0');
  console.log('  Dummy invoices: 0');
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const adapter = new PrismaPg({ connectionString: url });
  const prisma = new PrismaClient({ adapter });
  try {
    await prisma.$connect();
    await seedClean(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Clean seed failed:', err);
  process.exit(1);
});
