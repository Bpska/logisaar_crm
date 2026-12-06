/**
 * Logisaar CRM demo seed.
 *
 * Idempotent: TRUNCATEs every application table (CASCADE) and re-inserts.
 * Run: pnpm seed   (prisma db seed -> tsx prisma/seed.ts)
 *
 * Demo logins:
 *   admin@logisaar.in      / Admin@123   (owner)
 *   ananya@logisaar.in     / Staff@123   (manager, sales)
 *   rohit@logisaar.in      / Staff@123   (manager, delivery/PM)
 *   subham@logisaar.in     / Staff@123   (member, developer)
 *   priyanka@logisaar.in   / Staff@123   (member, SEO & marketing)
 *   portal@client-demo.in  / Client@123  (client portal, CarePlus Hospital)
 */
import { randomUUID } from 'node:crypto';
import 'dotenv/config';
import type { Prisma } from '@prisma/client';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date();
const days = (n: number, hour = 10): Date => {
  const d = new Date(NOW.getTime() + n * DAY);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const r2 = (n: number): number => Math.round(n * 100) / 100;
const id = (): string => randomUUID();

// ---------------------------------------------------------------------------
// Permissions catalogue
// ---------------------------------------------------------------------------
export const RESOURCES = [
  'leads', 'clients', 'contacts', 'companies', 'deals', 'proposals', 'projects', 'tasks',
  'time_entries', 'onboarding', 'comms', 'campaigns', 'templates', 'files', 'notes', 'invoices',
  'payments', 'reports', 'automations', 'seo_reports', 'users', 'roles', 'settings', 'integrations', 'audit',
  // AI assistant (module 13): read = generate drafts/suggestions, write = apply them (e.g. create extracted tasks).
  'ai',
] as const;
const ACTIONS = ['read', 'write', 'delete'] as const;
// `leads|projects|tasks:manage` = see every record (record-level scope override).
const MANAGE_RESOURCES = ['settings', 'integrations', 'roles', 'users', 'leads', 'projects', 'tasks'];
const EXTRA_KEYS = ['leads:import', 'clients:merge', 'clients:gdpr'];

function permissionKeys(): string[] {
  const keys: string[] = [];
  for (const r of RESOURCES) for (const a of ACTIONS) keys.push(`${r}:${a}`);
  for (const r of MANAGE_RESOURCES) keys.push(`${r}:manage`);
  keys.push(...EXTRA_KEYS);
  return keys;
}

// ---------------------------------------------------------------------------
// GST helpers
// ---------------------------------------------------------------------------
type LineInput = { description: string; hsnSac: string; quantity: number; unitPrice: number; serviceId?: string };

function computeLines(lines: LineInput[], interState: boolean, taxRate = 18) {
  const items = lines.map((l, i) => {
    const taxable = r2(l.quantity * l.unitPrice);
    const cgst = interState ? 0 : r2((taxable * taxRate) / 200);
    const sgst = interState ? 0 : r2((taxable * taxRate) / 200);
    const igst = interState ? r2((taxable * taxRate) / 100) : 0;
    return {
      ...l,
      position: i,
      taxableAmount: taxable,
      taxRate,
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      total: r2(taxable + cgst + sgst + igst),
    };
  });
  const subtotal = r2(items.reduce((s, i) => s + i.taxableAmount, 0));
  const cgstTotal = r2(items.reduce((s, i) => s + i.cgstAmount, 0));
  const sgstTotal = r2(items.reduce((s, i) => s + i.sgstAmount, 0));
  const igstTotal = r2(items.reduce((s, i) => s + i.igstAmount, 0));
  const taxTotal = r2(cgstTotal + sgstTotal + igstTotal);
  return { items, subtotal, cgstTotal, sgstTotal, igstTotal, taxTotal, total: r2(subtotal + taxTotal) };
}

// ---------------------------------------------------------------------------
// Reset
// ---------------------------------------------------------------------------
async function truncateAll(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename::text AS tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const list = rows.map((r) => `"${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------
export async function seed(prisma: PrismaClient): Promise<void> {
  await truncateAll(prisma);

  // ----- Organization ------------------------------------------------------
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

  // ----- Permissions & roles ----------------------------------------------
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
    { name: 'member', description: 'Team member: read most, work on tasks/time/comms/notes', keys: memberKeys },
    { name: 'client', description: 'Client portal: own projects, files, invoices', keys: clientKeys },
  ];
  // Custom (editable) roles with record-level scope: sales see only owned leads, developers only
  // projects/tasks they manage, are members of or are assigned to (no `:manage` override).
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

  // ----- Users --------------------------------------------------------------
  const [adminHash, staffHash, clientHash] = await Promise.all([
    bcrypt.hash('Admin@123', 10),
    bcrypt.hash('Staff@123', 10),
    bcrypt.hash('Client@123', 10),
  ]);
  const U = {
    chinmay: id(), ananya: id(), rohit: id(), subham: id(), priyanka: id(), portal: id(),
  };
  await prisma.user.createMany({
    data: [
      { id: U.chinmay, ...O, roleId: roleId.owner, email: 'admin@logisaar.in', name: 'Chinmay', designation: 'Co-founder & Director', phone: '+919437000001', passwordHash: adminHash, lastLoginAt: days(-1) },
      { id: U.ananya, ...O, roleId: roleId.manager, email: 'ananya@logisaar.in', name: 'Ananya Mishra', designation: 'Sales Manager', phone: '+919437000002', passwordHash: staffHash, lastLoginAt: days(0, 9) },
      { id: U.rohit, ...O, roleId: roleId.manager, email: 'rohit@logisaar.in', name: 'Rohit Patnaik', designation: 'Project Manager', phone: '+919437000003', passwordHash: staffHash, lastLoginAt: days(0, 9) },
      { id: U.subham, ...O, roleId: roleId.member, email: 'subham@logisaar.in', name: 'Subham Mohanty', designation: 'Full-stack Developer', phone: '+919437000004', passwordHash: staffHash, lastLoginAt: days(-2) },
      { id: U.priyanka, ...O, roleId: roleId.member, email: 'priyanka@logisaar.in', name: 'Priyanka Das', designation: 'SEO & Digital Marketing Lead', phone: '+919437000005', passwordHash: staffHash, lastLoginAt: days(-1) },
    ],
  });

  // ----- Teams ---------------------------------------------------------------
  const T = { sales: id(), delivery: id(), marketing: id() };
  await prisma.team.createMany({
    data: [
      { id: T.sales, ...O, name: 'Sales', description: 'Lead qualification, proposals, closing', leadId: U.ananya },
      { id: T.delivery, ...O, name: 'Delivery', description: 'Project management & engineering', leadId: U.rohit },
      { id: T.marketing, ...O, name: 'Marketing', description: 'SEO, performance & social media', leadId: U.priyanka },
    ],
  });
  await prisma.teamMember.createMany({
    data: [
      { ...O, teamId: T.sales, userId: U.ananya },
      { ...O, teamId: T.sales, userId: U.chinmay },
      { ...O, teamId: T.delivery, userId: U.rohit },
      { ...O, teamId: T.delivery, userId: U.subham },
      { ...O, teamId: T.marketing, userId: U.priyanka },
    ],
  });

  // ----- Taxes & services ------------------------------------------------------
  const TX = { cgst: id(), sgst: id(), igst: id() };
  await prisma.tax.createMany({
    data: [
      { id: TX.cgst, ...O, name: 'CGST 9%', rate: 9, type: 'cgst', hsnSac: '9983' },
      { id: TX.sgst, ...O, name: 'SGST 9%', rate: 9, type: 'sgst', hsnSac: '9983' },
      { id: TX.igst, ...O, name: 'IGST 18%', rate: 18, type: 'igst', hsnSac: '9983' },
    ],
  });
  const S = { ai: id(), web: id(), app: id(), custom: id(), seo: id(), dm: id() };
  const SAC: Record<string, string> = {
    [S.ai]: '998314', [S.web]: '998314', [S.app]: '998314', [S.custom]: '998313', [S.seo]: '998365', [S.dm]: '998361',
  };
  await prisma.service.createMany({
    data: [
      { id: S.ai, ...O, name: 'AI Agent', type: 'ai_agent', sacCode: SAC[S.ai], defaultPrice: 250000, billingType: 'one_time', description: 'Custom AI agents & chatbots (WhatsApp, web, voice)' },
      { id: S.web, ...O, name: 'Website', type: 'website', sacCode: SAC[S.web], defaultPrice: 150000, billingType: 'one_time', description: 'Corporate & e-commerce websites' },
      { id: S.app, ...O, name: 'App', type: 'app', sacCode: SAC[S.app], defaultPrice: 450000, billingType: 'one_time', description: 'Android / iOS / cross-platform apps' },
      { id: S.custom, ...O, name: 'Custom Software', type: 'custom_software', sacCode: SAC[S.custom], defaultPrice: 600000, billingType: 'one_time', description: 'ERP, CRM, portals & integrations' },
      { id: S.seo, ...O, name: 'SEO', type: 'seo', sacCode: SAC[S.seo], defaultPrice: 40000, billingType: 'retainer', description: 'Technical, on-page & local SEO' },
      { id: S.dm, ...O, name: 'Digital Marketing', type: 'digital_marketing', sacCode: SAC[S.dm], defaultPrice: 50000, billingType: 'retainer', description: 'Meta/Google ads, social media management' },
    ],
  });

  // ----- Pipeline -----------------------------------------------------------
  const pipelineId = id();
  await prisma.pipeline.create({ data: { id: pipelineId, ...O, name: 'Default Sales Pipeline', isDefault: true } });
  const ST = { new: id(), discovery: id(), proposal: id(), negotiation: id(), won: id(), lost: id() };
  await prisma.pipelineStage.createMany({
    data: [
      { id: ST.new, ...O, pipelineId, name: 'New', position: 0, probability: 10, color: '#94A3B8' },
      { id: ST.discovery, ...O, pipelineId, name: 'Discovery', position: 1, probability: 25, color: '#60A5FA' },
      { id: ST.proposal, ...O, pipelineId, name: 'Proposal', position: 2, probability: 50, color: '#A78BFA' },
      { id: ST.negotiation, ...O, pipelineId, name: 'Negotiation', position: 3, probability: 75, color: '#F59E0B' },
      { id: ST.won, ...O, pipelineId, name: 'Won', position: 4, probability: 100, isWon: true, color: '#22C55E' },
      { id: ST.lost, ...O, pipelineId, name: 'Lost', position: 5, probability: 0, isLost: true, color: '#EF4444' },
    ],
  });

  // ----- Leads (15) ---------------------------------------------------------
  type L = Prisma.LeadCreateManyInput;
  const leadRows: L[] = [
    { name: 'Sandeep Rath', companyName: 'Rath Constructions', email: 'sandeep@rathconstructions.in', phone: '+919861100101', city: 'Bhubaneswar', state: 'Odisha', industry: 'Real Estate', source: 'website', status: 'new', score: 45, serviceInterest: ['website'], estimatedValue: 180000, utmSource: 'google', utmMedium: 'organic', ownerId: U.ananya, nextFollowUpAt: days(1) },
    { name: 'Smita Panda', companyName: 'Kalinga Organics', email: 'smita@kalingaorganics.com', phone: '+919861100102', city: 'Cuttack', state: 'Odisha', industry: 'Agriculture / FMCG', source: 'meta_ads', status: 'contacted', score: 60, serviceInterest: ['digital_marketing', 'seo'], estimatedValue: 90000, utmSource: 'facebook', utmMedium: 'paid_social', utmCampaign: 'odisha_d2c_oct26', utmContent: 'carousel_v2', ownerId: U.ananya, lastContactedAt: days(-3), nextFollowUpAt: days(2) },
    { name: 'Dr. Amitabh Sahoo', companyName: 'Sahoo Diagnostics', email: 'amitabh@sahoodiagnostics.in', phone: '+919861100103', city: 'Berhampur', state: 'Odisha', industry: 'Healthcare', source: 'google_ads', status: 'qualified', score: 72, serviceInterest: ['website', 'seo'], estimatedValue: 260000, utmSource: 'google', utmMedium: 'cpc', utmCampaign: 'healthcare_websites', utmTerm: 'hospital website design odisha', ownerId: U.ananya, lastContactedAt: days(-2), nextFollowUpAt: days(3) },
    { name: 'Debasish Nayak', companyName: 'Odisha Agro Exports', email: 'debasish@odishaagro.co.in', phone: '+919861100104', city: 'Sambalpur', state: 'Odisha', industry: 'Exports', source: 'referral', status: 'proposal_sent', score: 80, serviceInterest: ['custom_software'], estimatedValue: 1200000, ownerId: U.chinmay, lastContactedAt: days(-1), nextFollowUpAt: days(4) },
    { name: 'Lipsa Behera', companyName: 'Chilika Lagoon Resorts', email: 'lipsa@chilikaresorts.com', phone: '+919861100105', city: 'Puri', state: 'Odisha', industry: 'Hospitality', source: 'linkedin', status: 'negotiation', score: 85, serviceInterest: ['website', 'digital_marketing'], estimatedValue: 320000, utmSource: 'linkedin', utmMedium: 'inmail', ownerId: U.ananya, lastContactedAt: days(-1), nextFollowUpAt: days(1) },
    { name: 'Manoj Jena', companyName: 'Jena Motors', email: 'manoj@jenamotors.in', phone: '+919861100106', city: 'Rourkela', state: 'Odisha', industry: 'Automobile Dealership', source: 'cold_outreach', status: 'lost', score: 30, serviceInterest: ['website'], estimatedValue: 120000, lostReason: 'Budget constraints; revisit next FY', ownerId: U.ananya, lastContactedAt: days(-20) },
    { name: 'Ritu Agarwal', companyName: 'Agarwal Textiles', email: 'ritu@agarwaltextiles.in', phone: '+919831100107', whatsappNumber: '+919831100107', city: 'Kolkata', state: 'West Bengal', industry: 'Textiles', source: 'whatsapp', status: 'new', score: 40, serviceInterest: ['app'], estimatedValue: 500000, ownerId: U.ananya, nextFollowUpAt: days(0, 16) },
    { name: 'Karthik Iyer', companyName: 'FinEdge Advisors', email: 'karthik@finedge.in', phone: '+919845100108', city: 'Bengaluru', state: 'Karnataka', industry: 'Financial Services', source: 'linkedin', status: 'qualified', score: 70, serviceInterest: ['ai_agent'], estimatedValue: 550000, utmSource: 'linkedin', utmMedium: 'organic', ownerId: U.chinmay, lastContactedAt: days(-4), nextFollowUpAt: days(2) },
    { name: 'Neha Kapoor', companyName: 'UrbanNest Interiors', email: 'neha@urbannest.co', phone: '+919822100109', city: 'Pune', state: 'Maharashtra', industry: 'Interior Design', source: 'website', status: 'contacted', score: 55, serviceInterest: ['website', 'seo'], estimatedValue: 210000, utmSource: 'google', utmMedium: 'organic', ownerId: U.ananya, lastContactedAt: days(-5), nextFollowUpAt: days(-1) },
    { name: 'Biswajit Mahapatra', companyName: 'Konark Tours & Travels', email: 'biswajit@konarktours.in', phone: '+919861100110', city: 'Konark', state: 'Odisha', industry: 'Travel & Tourism', source: 'event', status: 'new', score: 50, serviceInterest: ['website', 'digital_marketing'], estimatedValue: 150000, utmCampaign: 'odisha_startup_summit_2026', ownerId: U.priyanka, nextFollowUpAt: days(3) },
    { name: 'Dr. Pooja Senapati', companyName: 'Senapati Dental Care', email: 'pooja@senapatidental.in', phone: '+919861100111', city: 'Bhubaneswar', state: 'Odisha', industry: 'Healthcare', source: 'google_ads', status: 'won', score: 90, serviceInterest: ['website'], estimatedValue: 150000, utmSource: 'google', utmMedium: 'cpc', utmCampaign: 'healthcare_websites', ownerId: U.ananya, lastContactedAt: days(-6) },
    { name: 'Arjun Reddy', companyName: 'HyperLocal Grocers', email: 'arjun@hyperlocalgrocers.in', phone: '+919849100112', city: 'Hyderabad', state: 'Telangana', industry: 'Quick Commerce', source: 'meta_ads', status: 'proposal_sent', score: 75, serviceInterest: ['app', 'ai_agent'], estimatedValue: 900000, utmSource: 'instagram', utmMedium: 'paid_social', utmCampaign: 'app_dev_q4', ownerId: U.chinmay, lastContactedAt: days(-2), nextFollowUpAt: days(5) },
    { name: 'Adv. Swati Pradhan', companyName: 'Pradhan Law Associates', email: 'swati@pradhanlaw.in', phone: '+919861100113', city: 'Cuttack', state: 'Odisha', industry: 'Legal', source: 'referral', status: 'contacted', score: 58, serviceInterest: ['website'], estimatedValue: 90000, ownerId: U.ananya, lastContactedAt: days(-7), nextFollowUpAt: days(-2) },
    { name: 'Rahul Mehta', companyName: 'Mehta Logistics', email: 'rahul@mehtalogistics.com', phone: '+919825100114', city: 'Ahmedabad', state: 'Gujarat', industry: 'Logistics', source: 'cold_outreach', status: 'qualified', score: 65, serviceInterest: ['custom_software', 'ai_agent'], estimatedValue: 800000, utmSource: 'email', utmMedium: 'outreach', utmCampaign: 'logistics_automation', ownerId: U.chinmay, lastContactedAt: days(-3), nextFollowUpAt: days(6) },
    { name: 'Sneha Dash', companyName: 'Utkal Sweets', email: 'sneha@utkalsweets.in', phone: '+919861100115', whatsappNumber: '+919861100115', city: 'Bhubaneswar', state: 'Odisha', industry: 'Food & Beverage', source: 'whatsapp', status: 'new', score: 35, serviceInterest: ['digital_marketing'], estimatedValue: 60000, ownerId: null },
  ].map((l, i) => ({ id: id(), ...O, ...l, createdAt: days(-40 + i * 2) })) as L[];
  await prisma.lead.createMany({ data: leadRows });
  const lead = (company: string) => leadRows.find((l) => l.companyName === company)!.id!;

  const activityTypes = ['call', 'email', 'whatsapp', 'meeting', 'note'] as const;
  const leadActivities: Prisma.LeadActivityCreateManyInput[] = [];
  leadRows.forEach((l, i) => {
    leadActivities.push({ ...O, leadId: l.id!, userId: l.ownerId ?? null, type: 'form_submission', title: `Lead captured via ${l.source}`, occurredAt: l.createdAt as Date, metadata: { utmSource: l.utmSource ?? null } });
    if (l.status !== 'new') {
      const t = activityTypes[i % activityTypes.length];
      leadActivities.push({ ...O, leadId: l.id!, userId: l.ownerId ?? U.ananya, type: t, title: `Discovery ${t} with ${l.name}`, description: `Discussed requirements for ${(l.serviceInterest as string[]).join(', ')}.`, occurredAt: days(-10 + i) });
      leadActivities.push({ ...O, leadId: l.id!, userId: l.ownerId ?? U.ananya, type: 'status_change', title: `Status changed to ${l.status}`, metadata: { to: l.status }, occurredAt: days(-5 + (i % 4)) });
    }
  });
  await prisma.leadActivity.createMany({ data: leadActivities });

  // ----- Companies, clients, contacts --------------------------------------
  const C = { care: id(), swarna: id(), sea: id(), learn: id(), desi: id() };
  const CO = { care: id(), swarna: id(), sea: id(), learn: id(), desi: id() };
  const clientDefs = [
    { key: 'care', name: 'CarePlus Multispeciality Hospital', industry: 'Healthcare', city: 'Bhubaneswar', state: 'Odisha', stateCode: '21', gstin: '21AABCC4321D1Z2', pincode: '751016', addr: 'Plot 7, Jaydev Vihar, Bhubaneswar', email: 'admin@careplushospital.in', phone: '+916742300100', website: 'https://careplushospital.in', status: 'active', stage: 'completed', am: U.rohit, health: 88, cStart: -150, cEnd: 215 },
    { key: 'swarna', name: 'Swarna Jewellers', industry: 'Retail - Jewellery', city: 'Cuttack', state: 'Odisha', stateCode: '21', gstin: '21AAFFS5678K1Z9', pincode: '753002', addr: 'Choudhury Bazar, Cuttack', email: 'accounts@swarnajewellers.in', phone: '+916712300200', website: 'https://swarnajewellers.in', status: 'active', stage: 'completed', am: U.ananya, health: 72, cStart: -90, cEnd: 275 },
    { key: 'sea', name: 'Sea Breeze Hotel & Resort', industry: 'Hospitality', city: 'Puri', state: 'Odisha', stateCode: '21', gstin: '21AAGCS9012L1Z4', pincode: '752001', addr: 'CT Road, Puri', email: 'gm@seabreezepuri.com', phone: '+916752300300', website: 'https://seabreezepuri.com', status: 'onboarding', stage: 'collecting_assets', am: U.rohit, health: 65, cStart: -10, cEnd: 355 },
    { key: 'learn', name: 'LearnLoop Edtech Pvt Ltd', industry: 'Education Technology', city: 'Bengaluru', state: 'Karnataka', stateCode: '29', gstin: '29AAJCL3456M1Z7', pincode: '560034', addr: '3rd Floor, 80 Feet Road, Koramangala, Bengaluru', email: 'finance@learnloop.io', phone: '+918041300400', website: 'https://learnloop.io', status: 'active', stage: 'in_review', am: U.chinmay, health: 80, cStart: -60, cEnd: 305 },
    { key: 'desi', name: 'Desi Roots Naturals', industry: 'D2C - Personal Care', city: 'Bhubaneswar', state: 'Odisha', stateCode: '21', gstin: '21AAKCD7890N1Z3', pincode: '751010', addr: 'Rasulgarh Industrial Estate, Bhubaneswar', email: 'hello@desiroots.in', phone: '+916742300500', website: 'https://desiroots.in', status: 'onboarding', stage: 'kickoff', am: U.priyanka, health: 70, cStart: -3, cEnd: 362 },
  ] as const;
  const stateName: Record<string, string> = { '21': 'Odisha', '29': 'Karnataka' };
  await prisma.company.createMany({
    data: clientDefs.map((c) => ({
      id: CO[c.key], ...O, name: c.name, industry: c.industry, website: c.website, email: c.email, phone: c.phone, gstin: c.gstin,
      pan: c.gstin.slice(2, 12), stateCode: c.stateCode, placeOfSupply: `${c.stateCode}-${stateName[c.stateCode]}`,
      addressLine1: c.addr, city: c.city, state: c.state, pincode: c.pincode, size: '51-200',
    })),
  });
  await prisma.client.createMany({
    data: clientDefs.map((c) => ({
      id: C[c.key], ...O, companyId: CO[c.key], accountManagerId: c.am, name: c.name, industry: c.industry, email: c.email, phone: c.phone,
      website: c.website, status: c.status, onboardingStage: c.stage, healthScore: c.health, contractStart: days(c.cStart), contractEnd: days(c.cEnd),
      gstin: c.gstin, pan: c.gstin.slice(2, 12), stateCode: c.stateCode, placeOfSupply: `${c.stateCode}-${stateName[c.stateCode]}`,
      billingAddress: c.addr, city: c.city, state: c.state, pincode: c.pincode, portalEnabled: c.key === 'care', createdAt: days(c.cStart - 7),
    })),
  });
  // Senapati Dental lead was "won" but not yet converted; keep convertedClientId null.

  const K = {
    careAdmin: id(), careIt: id(), swarnaOwner: id(), swarnaMkt: id(), seaGm: id(), seaSales: id(),
    learnCto: id(), learnOps: id(), desiFounder: id(), desiMkt: id(),
  };
  await prisma.contact.createMany({
    data: [
      { id: K.careAdmin, ...O, clientId: C.care, companyId: CO.care, firstName: 'Rajesh', lastName: 'Agarwal', email: 'portal@client-demo.in', phone: '+919437100201', whatsappNumber: '+919437100201', designation: 'Hospital Administrator', isPrimary: true, whatsappOptIn: true },
      { id: K.careIt, ...O, clientId: C.care, companyId: CO.care, firstName: 'Sasmita', lastName: 'Routray', email: 'it@careplushospital.in', phone: '+919437100202', designation: 'IT Head' },
      { id: K.swarnaOwner, ...O, clientId: C.swarna, companyId: CO.swarna, firstName: 'Prakash', lastName: 'Sahu', email: 'prakash@swarnajewellers.in', phone: '+919437100203', whatsappNumber: '+919437100203', designation: 'Managing Partner', isPrimary: true, whatsappOptIn: true },
      { id: K.swarnaMkt, ...O, clientId: C.swarna, companyId: CO.swarna, firstName: 'Ankita', lastName: 'Sahu', email: 'marketing@swarnajewellers.in', phone: '+919437100204', designation: 'Marketing Head', whatsappOptIn: true },
      { id: K.seaGm, ...O, clientId: C.sea, companyId: CO.sea, firstName: 'Bikash', lastName: 'Pattnaik', email: 'gm@seabreezepuri.com', phone: '+919437100205', whatsappNumber: '+919437100205', designation: 'General Manager', isPrimary: true, whatsappOptIn: true },
      { id: K.seaSales, ...O, clientId: C.sea, companyId: CO.sea, firstName: 'Mamata', lastName: 'Swain', email: 'sales@seabreezepuri.com', phone: '+919437100206', designation: 'Sales & Reservations' },
      { id: K.learnCto, ...O, clientId: C.learn, companyId: CO.learn, firstName: 'Vikram', lastName: 'Rao', email: 'vikram@learnloop.io', phone: '+919845100207', whatsappNumber: '+919845100207', designation: 'CTO', isPrimary: true, whatsappOptIn: true },
      { id: K.learnOps, ...O, clientId: C.learn, companyId: CO.learn, firstName: 'Meera', lastName: 'Nair', email: 'finance@learnloop.io', phone: '+919845100208', designation: 'Finance & Ops' },
      { id: K.desiFounder, ...O, clientId: C.desi, companyId: CO.desi, firstName: 'Ipsita', lastName: 'Mohapatra', email: 'ipsita@desiroots.in', phone: '+919437100209', whatsappNumber: '+919437100209', designation: 'Founder', isPrimary: true, whatsappOptIn: true },
      { id: K.desiMkt, ...O, clientId: C.desi, companyId: CO.desi, firstName: 'Abhishek', lastName: 'Tripathy', email: 'growth@desiroots.in', phone: '+919437100210', designation: 'Growth Manager' },
    ],
  });

  // Portal user (client role) linked to CarePlus
  await prisma.user.create({
    data: { id: U.portal, ...O, roleId: roleId.client, clientId: C.care, email: 'portal@client-demo.in', name: 'Rajesh Agarwal', designation: 'Hospital Administrator', phone: '+919437100201', passwordHash: clientHash, isPortalUser: true, lastLoginAt: days(-3) },
  });

  // ----- Client services ----------------------------------------------------
  await prisma.clientService.createMany({
    data: [
      { ...O, clientId: C.care, serviceId: S.web, billingType: 'one_time', amount: 350000, startDate: days(-150), endDate: days(-60), status: 'completed', scope: '25-page bilingual website with doctor directory & appointment booking' },
      { ...O, clientId: C.care, serviceId: S.seo, billingType: 'retainer', frequency: 'monthly', amount: 45000, startDate: days(-60), status: 'active', scope: 'Local SEO for 12 specialities, GMB, 8 blogs/month' },
      { ...O, clientId: C.swarna, serviceId: S.dm, billingType: 'retainer', frequency: 'monthly', amount: 60000, startDate: days(-90), status: 'active', scope: 'Meta & Google ads, 20 creatives/month, festive campaigns' },
      { ...O, clientId: C.swarna, serviceId: S.app, billingType: 'one_time', amount: 600000, startDate: days(-75), status: 'active', scope: 'Catalogue + gold-rate + booking app (Android & iOS)' },
      { ...O, clientId: C.sea, serviceId: S.web, billingType: 'one_time', amount: 225000, startDate: days(-10), status: 'active', scope: 'Booking-engine integrated resort website' },
      { ...O, clientId: C.sea, serviceId: S.dm, billingType: 'retainer', frequency: 'monthly', amount: 35000, startDate: days(20), status: 'paused', scope: 'Starts after website launch' },
      { ...O, clientId: C.learn, serviceId: S.ai, billingType: 'one_time', amount: 480000, startDate: days(-60), status: 'active', scope: 'AI tutor agent with RAG over course content' },
      { ...O, clientId: C.learn, serviceId: S.custom, billingType: 'one_time', amount: 850000, startDate: days(-45), status: 'paused', scope: 'LMS integration portal' },
      { ...O, clientId: C.desi, serviceId: S.seo, billingType: 'retainer', frequency: 'monthly', amount: 40000, startDate: days(-3), status: 'active', scope: 'E-commerce SEO + content' },
      { ...O, clientId: C.desi, serviceId: S.web, billingType: 'one_time', amount: 180000, startDate: days(-3), status: 'active', scope: 'Shopify storefront revamp' },
    ],
  });

  // ----- Onboarding template & checklists ---------------------------------
  const onbTplId = id();
  await prisma.onboardingTemplate.create({ data: { id: onbTplId, ...O, name: 'Standard Client Onboarding', description: 'Default onboarding for all new clients', isDefault: true } });
  const onbItems = [
    { title: 'Collect brand assets', description: 'Logo (SVG/PNG), brand guidelines, fonts, photos', requiresClientInput: true, dueOffsetDays: 3 },
    { title: 'Domain & hosting access', description: 'Registrar + hosting/cPanel or cloud console access', requiresClientInput: true, dueOffsetDays: 5 },
    { title: 'GA/GSC access', description: 'Add services@logisaar.in to Google Analytics & Search Console', requiresClientInput: true, dueOffsetDays: 5 },
    { title: 'WhatsApp number', description: 'WhatsApp Business number & Meta Business Manager access', requiresClientInput: true, dueOffsetDays: 7 },
    { title: 'Contract signed', description: 'MSA + SOW signed and uploaded', requiresClientInput: false, dueOffsetDays: 1 },
  ];
  const tplItemIds = onbItems.map(() => id());
  await prisma.onboardingTemplateItem.createMany({
    data: onbItems.map((it, i) => ({ id: tplItemIds[i], ...O, templateId: onbTplId, position: i, isRequired: true, ...it })),
  });
  const onbProgress: Record<keyof typeof C, number> = { care: 5, swarna: 5, sea: 2, learn: 4, desi: 1 };
  for (const c of clientDefs) {
    const done = onbProgress[c.key];
    const checklistId = id();
    await prisma.onboardingChecklist.create({
      data: {
        id: checklistId, ...O, clientId: C[c.key], templateId: onbTplId, name: `${c.name} — Onboarding`, stage: c.stage,
        progressPercent: Math.round((done / onbItems.length) * 100), startedAt: days(c.cStart),
        completedAt: done === onbItems.length ? days(c.cStart + 10) : null,
      },
    });
    await prisma.onboardingItem.createMany({
      data: onbItems.map((it, i) => {
        // contract signed first, then the rest in order
        const order = [4, 0, 1, 2, 3];
        const rank = order.indexOf(i);
        const completed = rank < done;
        return {
          ...O, checklistId, templateItemId: tplItemIds[i], title: it.title, description: it.description, position: i,
          isRequired: true, requiresClientInput: it.requiresClientInput, assigneeId: c.am,
          status: completed ? 'completed' : rank === done ? 'in_progress' : 'pending',
          dueDate: days(c.cStart + it.dueOffsetDays), completedAt: completed ? days(c.cStart + it.dueOffsetDays) : null,
          completedById: completed ? c.am : null,
        } satisfies Prisma.OnboardingItemCreateManyInput;
      }),
    });
  }

  // ----- Deals & proposals -------------------------------------------------
  const D = { agro: id(), chilika: id(), finedge: id(), hyper: id(), dental: id(), jena: id() };
  await prisma.deal.createMany({
    data: [
      { id: D.agro, ...O, pipelineId, stageId: ST.proposal, ownerId: U.chinmay, leadId: lead('Odisha Agro Exports'), title: 'Export management ERP', serviceType: 'custom_software', valueInr: 1200000, probability: 50, expectedClose: days(21), position: 1000 },
      { id: D.chilika, ...O, pipelineId, stageId: ST.negotiation, ownerId: U.ananya, leadId: lead('Chilika Lagoon Resorts'), title: 'Resort website + performance marketing', serviceType: 'website', valueInr: 320000, probability: 75, expectedClose: days(7), position: 1000 },
      { id: D.finedge, ...O, pipelineId, stageId: ST.discovery, ownerId: U.chinmay, leadId: lead('FinEdge Advisors'), title: 'WhatsApp AI advisory agent', serviceType: 'ai_agent', valueInr: 550000, probability: 25, expectedClose: days(35), position: 1000 },
      { id: D.hyper, ...O, pipelineId, stageId: ST.proposal, ownerId: U.chinmay, leadId: lead('HyperLocal Grocers'), title: 'Grocery delivery app + AI order bot', serviceType: 'app', valueInr: 900000, probability: 50, expectedClose: days(28), position: 2000 },
      { id: D.dental, ...O, pipelineId, stageId: ST.won, ownerId: U.ananya, leadId: lead('Senapati Dental Care'), title: 'Dental clinic website', serviceType: 'website', valueInr: 150000, probability: 100, status: 'won', wonAt: days(-6), expectedClose: days(-6), position: 1000 },
      { id: D.jena, ...O, pipelineId, stageId: ST.lost, ownerId: U.ananya, leadId: lead('Jena Motors'), title: 'Dealership website', serviceType: 'website', valueInr: 120000, probability: 0, status: 'lost', lostAt: days(-20), lostReason: 'Budget constraints', position: 1000 },
    ],
  });
  const proposalDefs = [
    {
      number: 'PRO-2026-0001', title: 'Export Management ERP — Odisha Agro Exports', dealId: D.agro, leadId: lead('Odisha Agro Exports'), status: 'sent' as const, sentAt: days(-2), validUntil: days(28),
      items: [
        { serviceId: S.custom, description: 'Discovery, process mapping & solution design', quantity: 1, unitPrice: 150000 },
        { serviceId: S.custom, description: 'ERP modules: procurement, inventory, export docs (IEC/LUT), invoicing', quantity: 1, unitPrice: 850000 },
        { serviceId: S.custom, description: 'Annual maintenance & support (12 months)', quantity: 1, unitPrice: 200000, billingType: 'retainer' as const },
      ],
    },
    {
      number: 'PRO-2026-0002', title: 'Website & Growth Marketing — Chilika Lagoon Resorts', dealId: D.chilika, leadId: lead('Chilika Lagoon Resorts'), status: 'viewed' as const, sentAt: days(-5), validUntil: days(10),
      items: [
        { serviceId: S.web, description: 'Resort website with booking engine integration', quantity: 1, unitPrice: 200000 },
        { serviceId: S.dm, description: 'Meta & Google ads management (3 months)', quantity: 3, unitPrice: 40000, billingType: 'retainer' as const },
      ],
    },
  ];
  for (const p of proposalDefs) {
    const lines = p.items.map((i) => ({ ...i, amount: r2(i.quantity * i.unitPrice) }));
    const subtotal = r2(lines.reduce((s, l) => s + l.amount, 0));
    const tax = r2(subtotal * 0.18);
    await prisma.proposal.create({
      data: {
        ...O, number: p.number, title: p.title, dealId: p.dealId, leadId: p.leadId, createdById: U.ananya, status: p.status,
        subtotal, taxTotal: tax, total: r2(subtotal + tax), sentAt: p.sentAt, viewedAt: p.status === 'viewed' ? days(-4) : null,
        validUntil: p.validUntil, publicToken: randomUUID().replace(/-/g, ''),
        introduction: 'Thank you for considering Logisaar Technology. Below is our proposed scope and commercials.',
        terms: '50% advance, 50% on delivery. Prices exclusive of GST @18%. Valid for 30 days.',
        items: {
          create: lines.map((l, idx) => ({
            ...O, serviceId: l.serviceId, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice,
            amount: l.amount, billingType: l.billingType ?? 'one_time', position: idx,
          })),
        },
      },
    });
  }

  // ----- Project template ---------------------------------------------------
  const webTplId = id();
  await prisma.projectTemplate.create({
    data: {
      id: webTplId, ...O, serviceId: S.web, name: 'Website Build', durationDays: 45,
      description: 'Standard 45-day website delivery playbook',
      milestones: [{ name: 'Discovery & Design', offsetDays: 10 }, { name: 'Development', offsetDays: 35 }, { name: 'QA & Launch', offsetDays: 45 }],
      templateTasks: {
        create: [
          { title: 'Kickoff call & requirement gathering', dueOffsetDays: 2, milestoneName: 'Discovery & Design', priority: 'high', estimateHours: 3 },
          { title: 'Sitemap & content plan', dueOffsetDays: 5, milestoneName: 'Discovery & Design', estimateHours: 6 },
          { title: 'Homepage & inner page UI design (Figma)', dueOffsetDays: 10, milestoneName: 'Discovery & Design', priority: 'high', estimateHours: 24, labels: ['design'] },
          { title: 'Frontend development', dueOffsetDays: 25, milestoneName: 'Development', priority: 'high', estimateHours: 60, labels: ['frontend'] },
          { title: 'CMS / backend integration', dueOffsetDays: 32, milestoneName: 'Development', estimateHours: 30, labels: ['backend'] },
          { title: 'On-page SEO setup (meta, schema, sitemap)', dueOffsetDays: 38, milestoneName: 'QA & Launch', estimateHours: 8, labels: ['seo'] },
          { title: 'Cross-browser & mobile QA', dueOffsetDays: 42, milestoneName: 'QA & Launch', estimateHours: 12, labels: ['qa'], checklist: [{ id: 'c1', text: 'Chrome/Safari/Firefox', done: false }, { id: 'c2', text: 'Lighthouse > 90', done: false }] },
          { title: 'Go-live & handover', dueOffsetDays: 45, milestoneName: 'QA & Launch', priority: 'urgent', estimateHours: 4, labels: ['launch'] },
        ].map((t, i) => ({ ...O, position: i, ...t }) as Prisma.TemplateTaskUncheckedCreateWithoutTemplateInput),
      },
    },
  });

  // ----- Projects (8) ------------------------------------------------------
  const P = { careWeb: id(), careSeo: id(), swarnaApp: id(), swarnaDm: id(), seaWeb: id(), learnAi: id(), learnLms: id(), desiSeo: id() };
  type ProjDef = {
    id: string; clientId: string; serviceId: string; name: string; code: string; status: Prisma.ProjectCreateManyInput['status'];
    priority: Prisma.ProjectCreateManyInput['priority']; start: number; due: number; budget: number; progress: number; manager: string; templateId?: string;
    milestones: [string, number, 'pending' | 'in_progress' | 'completed'][]; members: string[];
  };
  const projects: ProjDef[] = [
    { id: P.careWeb, clientId: C.care, serviceId: S.web, name: 'CarePlus Website Revamp', code: 'CPH-WEB', status: 'completed', priority: 'high', start: -150, due: -100, budget: 350000, progress: 100, manager: U.rohit, templateId: webTplId, members: [U.subham, U.priyanka], milestones: [['Discovery & Design', -140, 'completed'], ['Development', -115, 'completed'], ['QA & Launch', -100, 'completed']] },
    { id: P.careSeo, clientId: C.care, serviceId: S.seo, name: 'CarePlus Local SEO Retainer FY26-27', code: 'CPH-SEO', status: 'in_progress', priority: 'medium', start: -60, due: 305, budget: 540000, progress: 55, manager: U.priyanka, members: [U.priyanka], milestones: [['Technical SEO audit & fixes', -45, 'completed'], ['GMB optimisation for 12 specialities', -10, 'completed'], ['Q3 content & link building', 30, 'in_progress']] },
    { id: P.swarnaApp, clientId: C.swarna, serviceId: S.app, name: 'Swarna Jewellers Shopping App', code: 'SWJ-APP', status: 'in_progress', priority: 'high', start: -75, due: 45, budget: 600000, progress: 40, manager: U.rohit, members: [U.subham], milestones: [['UX & UI design', -50, 'completed'], ['Catalogue, gold-rate & booking APIs', 10, 'in_progress'], ['Store release (Play/App Store)', 45, 'pending']] },
    { id: P.swarnaDm, clientId: C.swarna, serviceId: S.dm, name: 'Swarna Festive Campaign — Dhanteras & Diwali', code: 'SWJ-DM', status: 'in_progress', priority: 'urgent', start: -30, due: 10, budget: 180000, progress: 70, manager: U.priyanka, members: [U.priyanka], milestones: [['Creative production', -15, 'completed'], ['Campaign live', 0, 'in_progress'], ['Performance report', 10, 'pending']] },
    { id: P.seaWeb, clientId: C.sea, serviceId: S.web, name: 'Sea Breeze Resort Website', code: 'SBR-WEB', status: 'planning', priority: 'medium', start: -5, due: 40, budget: 225000, progress: 10, manager: U.rohit, templateId: webTplId, members: [U.subham], milestones: [['Discovery & Design', 5, 'in_progress'], ['Development', 30, 'pending'], ['QA & Launch', 40, 'pending']] },
    { id: P.learnAi, clientId: C.learn, serviceId: S.ai, name: 'LearnLoop AI Tutor Agent', code: 'LLE-AI', status: 'in_review', priority: 'high', start: -60, due: 5, budget: 480000, progress: 85, manager: U.chinmay, members: [U.subham], milestones: [['RAG pipeline over course content', -30, 'completed'], ['WhatsApp + web widget channels', -10, 'completed'], ['UAT & client approval', 5, 'in_progress']] },
    { id: P.learnLms, clientId: C.learn, serviceId: S.custom, name: 'LearnLoop LMS Integration Portal', code: 'LLE-LMS', status: 'on_hold', priority: 'low', start: -45, due: 60, budget: 850000, progress: 30, manager: U.rohit, members: [U.subham], milestones: [['Architecture & API contracts', -25, 'completed'], ['SSO + Moodle sync', 30, 'pending'], ['Analytics dashboards', 60, 'pending']] },
    { id: P.desiSeo, clientId: C.desi, serviceId: S.seo, name: 'Desi Roots SEO & Content', code: 'DRN-SEO', status: 'in_progress', priority: 'medium', start: -3, due: 87, budget: 120000, progress: 20, manager: U.priyanka, members: [U.priyanka], milestones: [['SEO audit & keyword research', 7, 'in_progress'], ['Category & PDP optimisation', 40, 'pending'], ['Content calendar execution', 87, 'pending']] },
  ];
  const milestoneIds: Record<string, string[]> = {};
  for (const p of projects) {
    await prisma.project.create({
      data: {
        id: p.id, ...O, clientId: p.clientId, serviceId: p.serviceId, templateId: p.templateId, managerId: p.manager, name: p.name, code: p.code,
        status: p.status, priority: p.priority, startDate: days(p.start), dueDate: days(p.due), budget: p.budget, progressPercent: p.progress,
        completedAt: p.status === 'completed' ? days(p.due) : null, description: `${p.name} for client.`,
      },
    });
    await prisma.projectMember.createMany({ data: [...new Set([p.manager, ...p.members])].map((u) => ({ ...O, projectId: p.id, userId: u, role: u === p.manager ? 'manager' : 'contributor' })) });
    milestoneIds[p.id] = p.milestones.map(() => id());
    await prisma.milestone.createMany({
      data: p.milestones.map(([name, due, status], i) => ({
        id: milestoneIds[p.id][i], ...O, projectId: p.id, name, position: i, dueDate: days(due), status,
        completedAt: status === 'completed' ? days(due) : null,
        approvalStatus: status === 'completed' ? 'approved' : i === p.milestones.length - 1 ? 'pending' : 'not_required',
        approvedAt: status === 'completed' ? days(due + 1) : null,
      }) as Prisma.MilestoneCreateManyInput),
    });
  }

  // ----- Tasks (exactly 40 = 5 per project) --------------------------------
  type TS = 'todo' | 'in_progress' | 'in_review' | 'blocked' | 'done';
  type PR = 'low' | 'medium' | 'high' | 'urgent';
  const taskSpec: Record<string, [string, TS, PR, string, number, number, string[]][]> = {
    // [title, status, priority, assignee, dueOffset, estimateHours, labels]
    [P.careWeb]: [
      ['Finalize doctor directory UI', 'done', 'high', U.subham, -130, 16, ['design', 'frontend']],
      ['Appointment booking integration (HIS API)', 'done', 'urgent', U.subham, -115, 24, ['backend', 'integration']],
      ['Odia language translation review', 'done', 'medium', U.priyanka, -108, 6, ['content']],
      ['Lighthouse performance optimisation', 'done', 'medium', U.subham, -103, 8, ['qa']],
      ['Go-live & DNS cutover', 'done', 'urgent', U.rohit, -100, 3, ['launch']],
    ],
    [P.careSeo]: [
      ['Monthly SEO report — October', 'done', 'medium', U.priyanka, -2, 4, ['report']],
      ['Write 8 speciality blogs for November', 'in_progress', 'medium', U.priyanka, 12, 20, ['content']],
      ['Fix crawl errors flagged in GSC', 'todo', 'high', U.subham, 3, 5, ['technical-seo']],
      ['Build 15 local citations (JustDial, Practo)', 'in_progress', 'low', U.priyanka, 15, 10, ['off-page']],
      ['Schema markup for doctor profiles', 'in_review', 'medium', U.subham, 1, 6, ['technical-seo']],
    ],
    [P.swarnaApp]: [
      ['Gold-rate live API integration', 'in_progress', 'urgent', U.subham, 4, 18, ['backend', 'api']],
      ['Product catalogue sync from Tally', 'blocked', 'high', U.subham, -1, 14, ['integration']],
      ['Video-call booking flow', 'todo', 'medium', U.subham, 20, 16, ['frontend']],
      ['Push notifications (FCM)', 'todo', 'low', U.subham, 30, 8, ['mobile']],
      ['UI review with client', 'done', 'high', U.rohit, -50, 2, ['meeting']],
    ],
    [P.swarnaDm]: [
      ['Dhanteras reel creatives (6)', 'done', 'urgent', U.priyanka, -12, 12, ['creative']],
      ['Meta lead-gen campaign setup', 'done', 'high', U.priyanka, -8, 4, ['ads']],
      ['Google Performance Max setup', 'in_progress', 'high', U.priyanka, 1, 5, ['ads']],
      ['WhatsApp broadcast to past buyers', 'in_review', 'medium', U.ananya, 2, 2, ['whatsapp']],
      ['Campaign performance report', 'todo', 'medium', U.priyanka, 10, 4, ['report']],
    ],
    [P.seaWeb]: [
      ['Kickoff call & requirement gathering', 'done', 'high', U.rohit, -3, 3, ['meeting']],
      ['Collect room photos & videos', 'blocked', 'high', U.rohit, 2, 1, ['client-input']],
      ['Sitemap & content plan', 'in_progress', 'medium', U.priyanka, 4, 6, ['content']],
      ['Homepage UI design (Figma)', 'todo', 'high', U.subham, 8, 24, ['design']],
      ['Booking engine vendor evaluation', 'todo', 'medium', U.rohit, 6, 4, ['research']],
    ],
    [P.learnAi]: [
      ['Embed course PDFs into vector store', 'done', 'high', U.subham, -35, 12, ['ai', 'backend']],
      ['Hallucination guardrails & eval suite', 'done', 'urgent', U.subham, -15, 16, ['ai', 'qa']],
      ['WhatsApp channel via Cloud API', 'done', 'high', U.subham, -10, 10, ['whatsapp', 'integration']],
      ['UAT with 50 pilot students', 'in_review', 'high', U.chinmay, 3, 6, ['uat']],
      ['Cost dashboard (tokens per student)', 'in_progress', 'medium', U.subham, 5, 8, ['analytics']],
    ],
    [P.learnLms]: [
      ['API contract for Moodle sync', 'done', 'medium', U.subham, -25, 8, ['architecture']],
      ['SSO with Google Workspace', 'blocked', 'medium', U.subham, 15, 10, ['auth']],
      ['Data migration plan', 'todo', 'low', U.rohit, 25, 6, ['planning']],
      ['Analytics dashboard wireframes', 'todo', 'low', U.subham, 40, 8, ['design']],
      ['Resume project — client budget approval', 'todo', 'medium', U.chinmay, 7, 1, ['client-input']],
    ],
    [P.desiSeo]: [
      ['Technical SEO audit (Shopify)', 'in_progress', 'high', U.priyanka, 4, 8, ['technical-seo']],
      ['Keyword research — ayurvedic skincare', 'in_progress', 'medium', U.priyanka, 6, 6, ['research']],
      ['Competitor gap analysis', 'todo', 'medium', U.priyanka, 9, 5, ['research']],
      ['Collection page copy rewrite', 'todo', 'low', U.priyanka, 20, 10, ['content']],
      ['Set up GA4 e-commerce events', 'todo', 'high', U.subham, 5, 4, ['analytics']],
    ],
  };
  const taskRows: Prisma.TaskCreateManyInput[] = [];
  const posCounter = new Map<string, number>();
  for (const p of projects) {
    taskSpec[p.id].forEach(([title, status, priority, assigneeId, due, est, labels], i) => {
      const k = `${p.id}:${status}`;
      const pos = (posCounter.get(k) ?? 0) + 1000;
      posCounter.set(k, pos);
      const msIdx = Math.min(Math.floor((i / 5) * p.milestones.length), p.milestones.length - 1);
      const checklist = i % 2 === 0
        ? [
            { id: `ck-${i}-1`, text: 'Requirements confirmed', done: status !== 'todo' },
            { id: `ck-${i}-2`, text: 'Implementation', done: status === 'done' || status === 'in_review' },
            { id: `ck-${i}-3`, text: 'Reviewed by PM', done: status === 'done' },
          ]
        : [];
      taskRows.push({
        id: id(), ...O, projectId: p.id, milestoneId: milestoneIds[p.id][msIdx], assigneeId, createdById: p.manager, title, status, priority,
        startDate: days(due - Math.max(1, Math.ceil(est / 6))), dueDate: days(due, 18), estimateHours: est, labels, checklist, position: pos,
        completedAt: status === 'done' ? days(due - 1, 17) : null, isClientVisible: i % 3 === 0,
        description: `${title} — ${p.name}.`,
      });
    });
  }
  // Two subtasks (still counted in the 40): make them children of sibling tasks
  const byTitle = (t: string) => taskRows.find((r) => r.title === t)!;
  byTitle('Push notifications (FCM)').parentTaskId = byTitle('Video-call booking flow').id;
  byTitle('Data migration plan').parentTaskId = byTitle('API contract for Moodle sync').id;
  // Insert parents before children (safe regardless of FK check timing)
  taskRows.sort((a, b) => Number(!!a.parentTaskId) - Number(!!b.parentTaskId));
  await prisma.task.createMany({ data: taskRows });

  const commentData: Prisma.TaskCommentCreateManyInput[] = [
    ['Gold-rate live API integration', U.rohit, 'Client wants rates refreshed every 5 minutes during market hours.'],
    ['Gold-rate live API integration', U.subham, 'Using IBJA feed with Redis cache; ETA Thursday.'],
    ['Product catalogue sync from Tally', U.subham, 'Blocked: waiting for Tally ODBC credentials from Swarna accounts team.'],
    ['Product catalogue sync from Tally', U.ananya, 'Followed up with Prakash ji on WhatsApp, expecting today.'],
    ['Collect room photos & videos', U.rohit, 'Shoot scheduled for Saturday morning (low tide).'],
    ['UAT with 50 pilot students', U.chinmay, 'Pilot feedback: 92% helpful answers. Two Hindi-medium edge cases to fix.'],
    ['Schema markup for doctor profiles', U.priyanka, 'Please also add MedicalOrganization schema on the homepage.'],
    ['WhatsApp broadcast to past buyers', U.priyanka, 'Template approved by Meta. Ready to schedule for 7 PM.'],
    ['Fix crawl errors flagged in GSC', U.rohit, '43 soft 404s on old doctor URLs — add 301 redirects.'],
    ['SSO with Google Workspace', U.subham, 'On hold until client approves phase-2 budget.'],
    ['Technical SEO audit (Shopify)', U.priyanka, 'Duplicate collection URLs found; will share sheet by EOD.'],
    ['Cost dashboard (tokens per student)', U.subham, 'Current avg cost ₹0.42 per student per day.'],
  ].map(([t, a, body], i) => ({ ...O, taskId: byTitle(t).id!, authorId: a, body, createdAt: days(-6 + i * 0.4) }));
  await prisma.taskComment.createMany({ data: commentData });

  const timeEntryData: Prisma.TimeEntryCreateManyInput[] = [
    ['Gold-rate live API integration', U.subham, -2, 240],
    ['Gold-rate live API integration', U.subham, -1, 180],
    ['Product catalogue sync from Tally', U.subham, -4, 150],
    ['UI review with client', U.rohit, -50, 90],
    ['Embed course PDFs into vector store', U.subham, -36, 420],
    ['Hallucination guardrails & eval suite', U.subham, -16, 480],
    ['WhatsApp channel via Cloud API', U.subham, -11, 360],
    ['Cost dashboard (tokens per student)', U.subham, -1, 120],
    ['Monthly SEO report — October', U.priyanka, -2, 180],
    ['Write 8 speciality blogs for November', U.priyanka, -1, 240],
    ['Dhanteras reel creatives (6)', U.priyanka, -13, 360],
    ['Google Performance Max setup', U.priyanka, 0, 90],
    ['Kickoff call & requirement gathering', U.rohit, -3, 120],
    ['Technical SEO audit (Shopify)', U.priyanka, -1, 150],
    ['Schema markup for doctor profiles', U.subham, -1, 200],
  ].map(([t, u, d, mins]) => {
    const task = byTitle(t as string);
    const start = days(d as number, 11);
    return {
      ...O, taskId: task.id!, projectId: task.projectId!, userId: u as string, startedAt: start,
      endedAt: new Date(start.getTime() + (mins as number) * 60000), minutes: mins as number, billable: true, hourlyRate: 1500,
      description: `Worked on: ${t}`,
    };
  });
  await prisma.timeEntry.createMany({ data: timeEntryData });

  // ----- Templates ------------------------------------------------------------
  const ET = { welcome: id(), invoice: id(), followup: id(), report: id(), audit: id() };
  await prisma.emailTemplate.createMany({
    data: [
      { id: ET.welcome, ...O, name: 'Client Welcome & Onboarding', category: 'onboarding', subject: 'Welcome to Logisaar, {{client.name}}!', bodyHtml: '<p>Hi {{contact.firstName}},</p><p>Welcome aboard! Your onboarding checklist is ready in the client portal: <a href="{{portal.url}}">{{portal.url}}</a>.</p><p>— {{user.name}}, Logisaar Technology</p>', variables: ['client.name', 'contact.firstName', 'portal.url', 'user.name'] },
      { id: ET.invoice, ...O, name: 'Invoice Sent', category: 'billing', subject: 'Invoice {{invoice.number}} from Logisaar Technology', bodyHtml: '<p>Dear {{contact.firstName}},</p><p>Please find invoice {{invoice.number}} for ₹{{invoice.total}} due on {{invoice.dueDate}}.</p>', variables: ['contact.firstName', 'invoice.number', 'invoice.total', 'invoice.dueDate'] },
      { id: ET.followup, ...O, name: 'Proposal Follow-up', category: 'sales', subject: 'Following up on our proposal — {{proposal.title}}', bodyHtml: '<p>Hi {{lead.name}},</p><p>Just checking if you had a chance to review our proposal. Happy to walk you through it.</p>', variables: ['lead.name', 'proposal.title'] },
      { id: ET.report, ...O, name: 'Monthly Performance Report', category: 'reporting', subject: '{{client.name}} — {{month}} performance report', bodyHtml: '<p>Hi {{contact.firstName}},</p><p>Your {{month}} report is attached. Highlights: {{highlights}}</p>', variables: ['client.name', 'contact.firstName', 'month', 'highlights'] },
      { id: ET.audit, ...O, name: 'Free Website Audit Offer', category: 'marketing', subject: '{{lead.name}}, your free website & SEO audit', bodyHtml: '<p>Hi {{lead.name}},</p><p>We ran a quick audit of {{lead.website}} and found 3 quick wins. Reply to get the full report — free.</p>', variables: ['lead.name', 'lead.website'] },
    ],
  });
  const WT = { welcome: id(), reminder: id(), festive: id(), update: id() };
  await prisma.whatsappTemplate.createMany({
    data: [
      { id: WT.welcome, ...O, name: 'lead_welcome', language: 'en', category: 'utility', bodyText: 'Hi {{1}}, thanks for reaching out to Logisaar Technology! {{2}} from our team will call you shortly.', variables: ['lead.name', 'owner.name'], approvalStatus: 'approved', providerTemplateId: '1029384756', submittedAt: days(-60), approvedAt: days(-59), components: [{ type: 'BODY', text: 'Hi {{1}}, thanks for reaching out to Logisaar Technology! {{2}} from our team will call you shortly.' }] },
      { id: WT.reminder, ...O, name: 'invoice_payment_reminder', language: 'en', category: 'utility', bodyText: 'Dear {{1}}, invoice {{2}} of ₹{{3}} is due on {{4}}. Pay via UPI/bank transfer. Ignore if already paid.', variables: ['contact.firstName', 'invoice.number', 'invoice.balanceDue', 'invoice.dueDate'], approvalStatus: 'approved', providerTemplateId: '1029384757', submittedAt: days(-45), approvedAt: days(-44) },
      { id: WT.festive, ...O, name: 'festive_growth_offer', language: 'en', category: 'marketing', bodyText: 'This festive season, grow your business online with Logisaar! Get 20% off on website + SEO packages. Reply YES to know more.', approvalStatus: 'pending', submittedAt: days(-1) },
      { id: WT.update, ...O, name: 'project_status_update', language: 'en', category: 'utility', bodyText: 'Hi {{1}}, your project {{2}} is now {{3}}% complete. Check details: {{4}}', variables: ['contact.firstName', 'project.name', 'project.progress', 'portal.url'], approvalStatus: 'rejected', rejectionReason: 'Variable at end of message without trailing text (INVALID_FORMAT)', submittedAt: days(-12) },
    ],
  });

  // ----- Conversations & messages -----------------------------------------
  const primaryContact: Record<string, string> = { [C.care]: K.careAdmin, [C.swarna]: K.swarnaOwner, [C.sea]: K.seaGm, [C.learn]: K.learnCto, [C.desi]: K.desiFounder };
  const contactAddr: Record<string, { email: string; phone: string; first: string }> = {
    [K.careAdmin]: { email: 'portal@client-demo.in', phone: '+919437100201', first: 'Rajesh' },
    [K.swarnaOwner]: { email: 'prakash@swarnajewellers.in', phone: '+919437100203', first: 'Prakash' },
    [K.seaGm]: { email: 'gm@seabreezepuri.com', phone: '+919437100205', first: 'Bikash' },
    [K.learnCto]: { email: 'vikram@learnloop.io', phone: '+919845100207', first: 'Vikram' },
    [K.desiFounder]: { email: 'ipsita@desiroots.in', phone: '+919437100209', first: 'Ipsita' },
  };
  let msgSeq = 0;
  const providerId = (ch: 'email' | 'whatsapp') => (ch === 'email' ? `<${randomUUID()}@mail.logisaar.in>` : `wamid.HBgMOTE${(++msgSeq).toString().padStart(6, '0')}${randomUUID().slice(0, 12).toUpperCase()}`);
  for (const c of clientDefs) {
    const clientId = C[c.key];
    const contactId = primaryContact[clientId];
    const a = contactAddr[contactId];
    // Email thread
    const emailConvId = id();
    const emailMsgs = [
      { direction: 'outbound', status: 'read', body: `Hi ${a.first}, welcome to Logisaar! Your onboarding checklist is live in the portal.`, subject: `Welcome to Logisaar, ${c.name}!`, t: c.cStart, by: c.am, tpl: ET.welcome },
      { direction: 'inbound', status: 'received', body: 'Thanks! Sharing the brand assets folder link shortly.', subject: `Re: Welcome to Logisaar, ${c.name}!`, t: c.cStart + 1 },
      { direction: 'outbound', status: 'delivered', body: `Hi ${a.first}, sharing this week's progress update. Let us know a good time for a review call.`, subject: 'Weekly progress update', t: -2, by: c.am },
    ] as const;
    await prisma.conversation.create({
      data: {
        id: emailConvId, ...O, channel: 'email', subject: `Welcome to Logisaar, ${c.name}!`, clientId, contactId, assigneeId: c.am,
        participantAddress: a.email, externalThreadId: `thread-${c.key}-email`, lastMessageAt: days(-2), status: 'open',
        messages: {
          create: emailMsgs.map((m) => ({
            ...O, channel: 'email' as const, direction: m.direction, status: m.status, subject: m.subject, body: m.body, bodyHtml: `<p>${m.body}</p>`,
            fromAddress: m.direction === 'outbound' ? 'hello@logisaar.in' : a.email, toAddress: m.direction === 'outbound' ? a.email : 'hello@logisaar.in',
            providerMessageId: providerId('email'), sentById: 'by' in m ? m.by : null, emailTemplateId: 'tpl' in m ? m.tpl : null,
            sentAt: days(m.t), deliveredAt: days(m.t), readAt: m.status === 'read' ? days(m.t, 12) : null, createdAt: days(m.t),
            attachments: m.direction === 'inbound' ? [{ name: 'brand-guidelines.pdf', mimeType: 'application/pdf', size: 2483021 }] : [],
          })),
        },
      },
    });
    // WhatsApp thread
    const waMsgs = [
      { direction: 'outbound', status: 'read', body: `Namaskar ${a.first} ji 🙏 This is ${c.key === 'learn' ? 'Chinmay' : 'your account manager'} from Logisaar. Saving this number for project updates.`, t: c.cStart + 2 },
      { direction: 'inbound', status: 'received', body: 'Sure, thank you. Please share the timeline.', t: c.cStart + 2 },
      { direction: 'outbound', status: c.key === 'desi' ? 'failed' : 'delivered', body: 'Timeline shared on email. Next review call on Friday 4 PM?', t: -1, error: c.key === 'desi' ? '(#131047) Re-engagement message: more than 24 hours since last customer reply' : undefined },
      { direction: 'inbound', status: 'received', body: 'Friday works 👍', t: 0 },
    ] as const;
    await prisma.conversation.create({
      data: {
        id: id(), ...O, channel: 'whatsapp', clientId, contactId, assigneeId: c.am, participantAddress: a.phone,
        externalThreadId: a.phone.replace('+', ''), lastMessageAt: days(0), unreadCount: 1, status: 'open',
        messages: {
          create: waMsgs.map((m) => ({
            ...O, channel: 'whatsapp' as const, direction: m.direction, status: m.status, body: m.body,
            fromAddress: m.direction === 'outbound' ? '+919437099999' : a.phone, toAddress: m.direction === 'outbound' ? a.phone : '+919437099999',
            providerMessageId: providerId('whatsapp'), sentById: m.direction === 'outbound' ? c.am : null,
            sentAt: days(m.t), deliveredAt: m.status === 'failed' ? null : days(m.t), readAt: m.status === 'read' ? days(m.t, 11) : null,
            failedAt: m.status === 'failed' ? days(m.t) : null, error: 'error' in m ? (m.error ?? null) : null, createdAt: days(m.t),
          })),
        },
      },
    });
    void emailConvId;
  }
  // A lead WhatsApp conversation (welcome template from automation)
  const ritu = leadRows.find((l) => l.companyName === 'Agarwal Textiles')!;
  await prisma.conversation.create({
    data: {
      ...O, channel: 'whatsapp', leadId: ritu.id, assigneeId: U.ananya, participantAddress: ritu.phone!, externalThreadId: ritu.phone!.replace('+', ''),
      lastMessageAt: days(-1), status: 'pending',
      messages: {
        create: [
          { ...O, channel: 'whatsapp', direction: 'inbound', status: 'received', body: 'Hi, I want an app for my saree wholesale business.', fromAddress: ritu.phone, toAddress: '+919437099999', providerMessageId: providerId('whatsapp'), createdAt: days(-1, 9) },
          { ...O, channel: 'whatsapp', direction: 'outbound', status: 'read', body: 'Hi Ritu, thanks for reaching out to Logisaar Technology! Ananya Mishra from our team will call you shortly.', whatsappTemplateId: WT.welcome, templateVariables: { '1': 'Ritu', '2': 'Ananya Mishra' }, fromAddress: '+919437099999', toAddress: ritu.phone, providerMessageId: providerId('whatsapp'), sentAt: days(-1, 9), deliveredAt: days(-1, 9), readAt: days(-1, 10), createdAt: days(-1, 9) },
        ],
      },
    },
  });

  // Call logs
  await prisma.callLog.createMany({
    data: [
      { ...O, userId: U.ananya, leadId: lead('Chilika Lagoon Resorts'), direction: 'outbound', phoneNumber: '+919861100105', outcome: 'connected', startedAt: days(-1, 15), durationSeconds: 840, notes: 'Negotiating ad budget; wants 10% discount on website.', followUpAt: days(1) },
      { ...O, userId: U.ananya, leadId: lead('Pradhan Law Associates'), direction: 'outbound', phoneNumber: '+919861100113', outcome: 'no_answer', startedAt: days(-2, 11), durationSeconds: 0, followUpAt: days(0, 12) },
      { ...O, userId: U.rohit, clientId: C.sea, contactId: K.seaGm, direction: 'inbound', phoneNumber: '+919437100205', outcome: 'connected', startedAt: days(-3, 17), durationSeconds: 420, notes: 'Photo shoot scheduled Saturday.' },
      { ...O, userId: U.chinmay, leadId: lead('FinEdge Advisors'), direction: 'outbound', phoneNumber: '+919845100108', outcome: 'callback_requested', startedAt: days(-4, 16), durationSeconds: 95, followUpAt: days(2) },
    ],
  });

  // ----- Campaign ---------------------------------------------------------------
  const campaignId = id();
  const campaignLeads = leadRows.filter((l) => ['new', 'contacted'].includes(l.status as string));
  await prisma.campaign.create({
    data: {
      id: campaignId, ...O, name: 'Free Website Audit — Nov 2026', description: 'Email offer to new/contacted leads', channel: 'email', status: 'sent',
      emailTemplateId: ET.audit, createdById: U.priyanka, audienceFilter: { entity: 'lead', status: ['new', 'contacted'] },
      scheduledAt: days(-2, 11), startedAt: days(-2, 11), completedAt: days(-2, 11), totalRecipients: campaignLeads.length,
      sentCount: campaignLeads.length, deliveredCount: campaignLeads.length - 1, readCount: 3, failedCount: 1,
      recipients: {
        create: campaignLeads.map((l, i) => ({
          ...O, leadId: l.id, name: l.name, address: l.email!, variables: { 'lead.name': l.name },
          status: i === 0 ? 'bounced' : i < 4 ? 'read' : 'delivered',
          sentAt: days(-2, 11), deliveredAt: i === 0 ? null : days(-2, 11), readAt: i > 0 && i < 4 ? days(-2, 14) : null,
          error: i === 0 ? '550 5.1.1 mailbox unavailable' : null,
        }) as Prisma.CampaignRecipientUncheckedCreateWithoutCampaignInput),
      },
    },
  });

  // ----- Invoices, payments, recurring ---------------------------------------
  const ORG_STATE = '21';
  const clientMeta = Object.fromEntries(clientDefs.map((c) => [C[c.key], c]));
  const recurringId = id();
  const seoLine: LineInput = { description: 'Local SEO retainer — monthly', hsnSac: SAC[S.seo], quantity: 1, unitPrice: 45000, serviceId: S.seo };
  const recurCalc = computeLines([seoLine], false);
  const nextMonth = new Date(NOW.getFullYear(), NOW.getMonth() + 1, 1, 9, 0, 0);
  await prisma.recurringInvoice.create({
    data: {
      id: recurringId, ...O, clientId: C.care, title: 'CarePlus SEO retainer (monthly)', frequency: 'monthly', intervalCount: 1,
      startDate: days(-60), nextRunAt: nextMonth, lastRunAt: days(-2), dueInDays: 15, status: 'active', placeOfSupply: '21-Odisha',
      isInterState: false, autoSend: true, subtotal: recurCalc.subtotal, taxTotal: recurCalc.taxTotal, total: recurCalc.total,
      items: { create: [{ ...O, serviceId: S.seo, description: seoLine.description, hsnSac: seoLine.hsnSac, quantity: 1, unitPrice: 45000, taxRate: 18 }] },
    },
  });

  type InvDef = {
    no: string; clientId: string; projectId?: string; recurring?: boolean; status: Prisma.InvoiceCreateManyInput['status'];
    issue: number; due: number; lines: LineInput[]; payments?: { amount: number; method: Prisma.PaymentCreateManyInput['method']; on: number; ref: string; provider?: string; tds?: number }[];
  };
  const invDefs: InvDef[] = [
    { no: 'INV-2026-0001', clientId: C.care, projectId: P.careWeb, status: 'paid', issue: -100, due: -85, lines: [{ description: 'Website revamp — final delivery (25 pages, bilingual)', hsnSac: SAC[S.web], quantity: 1, unitPrice: 350000, serviceId: S.web }], payments: [{ amount: 413000, method: 'bank_transfer', on: -88, ref: 'UTR SBIN226088123456' }] },
    { no: 'INV-2026-0002', clientId: C.care, projectId: P.careSeo, recurring: true, status: 'paid', issue: -32, due: -17, lines: [seoLine], payments: [{ amount: 53100, method: 'upi', on: -20, ref: 'UPI 6283746501' }] },
    { no: 'INV-2026-0003', clientId: C.care, projectId: P.careSeo, recurring: true, status: 'sent', issue: -2, due: 13, lines: [seoLine] },
    { no: 'INV-2026-0004', clientId: C.swarna, projectId: P.swarnaApp, status: 'partially_paid', issue: -45, due: -30, lines: [{ description: 'Shopping app — milestone 1 (design + core APIs), 50%', hsnSac: SAC[S.app], quantity: 1, unitPrice: 300000, serviceId: S.app }], payments: [{ amount: 177000, method: 'razorpay', on: -35, ref: 'Razorpay', provider: 'pay_Nx7Kq2LmT9aB3c' }] },
    { no: 'INV-2026-0005', clientId: C.swarna, projectId: P.swarnaDm, status: 'overdue', issue: -32, due: -17, lines: [{ description: 'Digital marketing retainer — October 2026', hsnSac: SAC[S.dm], quantity: 1, unitPrice: 60000, serviceId: S.dm }, { description: 'Festive creative pack (6 reels)', hsnSac: SAC[S.dm], quantity: 6, unitPrice: 5000, serviceId: S.dm }] },
    { no: 'INV-2026-0006', clientId: C.learn, projectId: P.learnAi, status: 'paid', issue: -58, due: -43, lines: [{ description: 'AI Tutor Agent — 50% advance', hsnSac: SAC[S.ai], quantity: 1, unitPrice: 240000, serviceId: S.ai }], payments: [{ amount: 259200, method: 'bank_transfer', on: -45, ref: 'UTR HDFC226045998877', tds: 24000 }] },
    { no: 'INV-2026-0007', clientId: C.learn, projectId: P.learnAi, status: 'sent', issue: -5, due: 10, lines: [{ description: 'AI Tutor Agent — UAT milestone, 30%', hsnSac: SAC[S.ai], quantity: 1, unitPrice: 144000, serviceId: S.ai }, { description: 'LLM usage pass-through (Oct)', hsnSac: SAC[S.ai], quantity: 1, unitPrice: 18500, serviceId: S.ai }] },
    { no: 'INV-2026-0008', clientId: C.sea, projectId: P.seaWeb, status: 'draft', issue: 0, due: 15, lines: [{ description: 'Resort website — 50% advance', hsnSac: SAC[S.web], quantity: 1, unitPrice: 112500, serviceId: S.web }] },
    { no: 'INV-2026-0009', clientId: C.desi, projectId: P.desiSeo, status: 'sent', issue: -1, due: 14, lines: [{ description: 'SEO retainer — November 2026', hsnSac: SAC[S.seo], quantity: 1, unitPrice: 40000, serviceId: S.seo }, { description: 'Shopify storefront revamp — 50% advance', hsnSac: SAC[S.web], quantity: 1, unitPrice: 90000, serviceId: S.web }] },
  ];
  for (const inv of invDefs) {
    const cm = clientMeta[inv.clientId];
    const interState = cm.stateCode !== ORG_STATE;
    const calc = computeLines(inv.lines, interState);
    // TDS is deducted by client but still settles the invoice (counts towards amountPaid).
    const paid = r2((inv.payments ?? []).reduce((s, p) => s + p.amount + (p.tds ?? 0), 0));
    const invoiceId = id();
    await prisma.invoice.create({
      data: {
        id: invoiceId, ...O, invoiceNumber: inv.no, clientId: inv.clientId, projectId: inv.projectId, recurringInvoiceId: inv.recurring ? recurringId : null,
        createdById: U.chinmay, status: inv.status, issueDate: days(inv.issue), dueDate: days(inv.due),
        subtotal: calc.subtotal, cgstTotal: calc.cgstTotal, sgstTotal: calc.sgstTotal, igstTotal: calc.igstTotal, taxTotal: calc.taxTotal, total: calc.total,
        amountPaid: paid, balanceDue: r2(calc.total - paid), placeOfSupply: `${cm.stateCode}-${stateName[cm.stateCode]}`, isInterState: interState,
        supplierGstin: org.gstin, billingName: cm.name, billingGstin: cm.gstin, billingStateCode: cm.stateCode, billingAddress: `${cm.addr} - ${cm.pincode}`,
        terms: 'Payment due within 15 days. Bank: HDFC Bank, A/c 50200012345678, IFSC HDFC0001234. UPI: logisaar@hdfcbank',
        sentAt: inv.status === 'draft' ? null : days(inv.issue), paidAt: inv.status === 'paid' ? days(inv.payments![inv.payments!.length - 1].on) : null,
        publicToken: randomUUID().replace(/-/g, ''),
        items: {
          create: calc.items.map((it) => ({
            ...O, serviceId: it.serviceId, taxId: interState ? TX.igst : TX.cgst, description: it.description, hsnSac: it.hsnSac, quantity: it.quantity,
            unitPrice: it.unitPrice, taxableAmount: it.taxableAmount, taxRate: it.taxRate, cgstAmount: it.cgstAmount, sgstAmount: it.sgstAmount,
            igstAmount: it.igstAmount, total: it.total, position: it.position,
          })),
        },
      },
    });
    for (const p of inv.payments ?? []) {
      await prisma.payment.create({
        data: {
          ...O, invoiceId, clientId: inv.clientId, recordedById: U.chinmay, amount: p.amount, tdsAmount: p.tds ?? 0, method: p.method,
          status: 'succeeded', paidAt: days(p.on), reference: p.ref, providerPaymentId: p.provider ?? null,
          notes: p.tds ? 'TDS u/s 194J @10% deducted by client' : null,
        },
      });
    }
  }

  // Scheduled messages
  const inv5 = await prisma.invoice.findFirstOrThrow({ where: { organizationId: orgId, invoiceNumber: 'INV-2026-0005' } });
  await prisma.scheduledMessage.createMany({
    data: [
      { ...O, channel: 'whatsapp', toAddress: '+919437100203', whatsappTemplateId: WT.reminder, templateVariables: { '1': 'Prakash', '2': inv5.invoiceNumber, '3': inv5.balanceDue.toString(), '4': inv5.dueDate.toDateString() }, clientId: C.swarna, contactId: K.swarnaOwner, createdById: U.chinmay, scheduledFor: days(1, 10) },
      { ...O, channel: 'email', toAddress: 'vikram@learnloop.io', subject: 'LearnLoop — October AI usage report', emailTemplateId: ET.report, templateVariables: { month: 'October 2026', highlights: '12,400 student queries answered' }, clientId: C.learn, contactId: K.learnCto, createdById: U.subham, scheduledFor: days(2, 9) },
      { ...O, channel: 'email', toAddress: 'debasish@odishaagro.co.in', subject: 'Following up on our proposal — Export Management ERP', emailTemplateId: ET.followup, leadId: lead('Odisha Agro Exports'), createdById: U.chinmay, scheduledFor: days(-1, 10), status: 'sent', sentAt: days(-1, 10), attempts: 1 },
    ],
  });

  // ----- Tags -----------------------------------------------------------------
  const TG = { hot: id(), vip: id(), retainer: id(), health: id(), upsell: id(), outstation: id() };
  await prisma.tag.createMany({
    data: [
      { id: TG.hot, ...O, name: 'Hot', color: '#EF4444' },
      { id: TG.vip, ...O, name: 'VIP', color: '#F59E0B' },
      { id: TG.retainer, ...O, name: 'Retainer', color: '#22C55E' },
      { id: TG.health, ...O, name: 'Healthcare', color: '#06B6D4' },
      { id: TG.upsell, ...O, name: 'Upsell Opportunity', color: '#8B5CF6' },
      { id: TG.outstation, ...O, name: 'Out of State', color: '#64748B' },
    ],
  });
  await prisma.taggable.createMany({
    data: [
      { ...O, tagId: TG.hot, entityType: 'lead', entityId: lead('Chilika Lagoon Resorts') },
      { ...O, tagId: TG.hot, entityType: 'lead', entityId: lead('Odisha Agro Exports') },
      { ...O, tagId: TG.health, entityType: 'lead', entityId: lead('Sahoo Diagnostics') },
      { ...O, tagId: TG.outstation, entityType: 'lead', entityId: lead('FinEdge Advisors') },
      { ...O, tagId: TG.outstation, entityType: 'lead', entityId: lead('Mehta Logistics') },
      { ...O, tagId: TG.vip, entityType: 'client', entityId: C.care },
      { ...O, tagId: TG.health, entityType: 'client', entityId: C.care },
      { ...O, tagId: TG.retainer, entityType: 'client', entityId: C.care },
      { ...O, tagId: TG.retainer, entityType: 'client', entityId: C.swarna },
      { ...O, tagId: TG.upsell, entityType: 'client', entityId: C.sea },
      { ...O, tagId: TG.outstation, entityType: 'client', entityId: C.learn },
      { ...O, tagId: TG.retainer, entityType: 'client', entityId: C.desi },
      { ...O, tagId: TG.hot, entityType: 'deal', entityId: D.chilika },
    ],
  });

  // ----- Notes & files ---------------------------------------------------------
  await prisma.note.createMany({
    data: [
      { ...O, entityType: 'client', entityId: C.care, authorId: U.rohit, body: 'Decision maker: Rajesh (admin). Medical director must approve doctor content.', isPinned: true },
      { ...O, entityType: 'client', entityId: C.swarna, authorId: U.ananya, body: 'Prefers WhatsApp over email. Avoid calls on Tuesdays (market day).' },
      { ...O, entityType: 'lead', entityId: lead('Odisha Agro Exports'), authorId: U.chinmay, body: 'Referred by CarePlus MD. Needs LUT & shipping bill workflow.' },
      { ...O, entityType: 'project', entityId: P.learnAi, authorId: U.subham, body: 'Using gpt-class model with fallback; keep latency < 3s on WhatsApp.', isClientVisible: false },
      { ...O, entityType: 'client', entityId: C.learn, authorId: U.chinmay, body: 'Out-of-state (Karnataka) — invoices carry IGST. TDS 10% deducted.' },
    ],
  });
  await prisma.file.createMany({
    data: [
      { ...O, entityType: 'client', entityId: C.care, uploadedById: U.portal, fileName: 'careplus-brand-guidelines.pdf', originalName: 'CarePlus Brand Guidelines.pdf', mimeType: 'application/pdf', sizeBytes: 2483021, bucket: 'logisaar-crm', storageKey: `${orgId}/clients/${C.care}/careplus-brand-guidelines.pdf`, isClientVisible: true, folder: 'brand-assets' },
      { ...O, entityType: 'client', entityId: C.care, uploadedById: U.rohit, fileName: 'careplus-msa-signed.pdf', originalName: 'MSA - CarePlus (signed).pdf', mimeType: 'application/pdf', sizeBytes: 812331, bucket: 'logisaar-crm', storageKey: `${orgId}/clients/${C.care}/careplus-msa-signed.pdf`, isClientVisible: true, folder: 'contracts' },
      { ...O, entityType: 'project', entityId: P.swarnaApp, uploadedById: U.subham, fileName: 'swarna-app-ui-v3.fig', originalName: 'Swarna App UI v3.fig', mimeType: 'application/octet-stream', sizeBytes: 15422190, bucket: 'logisaar-crm', storageKey: `${orgId}/projects/${P.swarnaApp}/swarna-app-ui-v3.fig`, isClientVisible: false, folder: 'design' },
      { ...O, entityType: 'client', entityId: C.sea, uploadedById: U.rohit, fileName: 'seabreeze-logo.svg', originalName: 'logo.svg', mimeType: 'image/svg+xml', sizeBytes: 18234, bucket: 'logisaar-crm', storageKey: `${orgId}/clients/${C.sea}/seabreeze-logo.svg`, isClientVisible: true, folder: 'brand-assets' },
    ],
  });

  // ----- Custom field: Budget Range on leads --------------------------------
  const cfId = id();
  await prisma.customField.create({
    data: {
      id: cfId, ...O, entityType: 'lead', key: 'budget_range', label: 'Budget Range', fieldType: 'select', position: 0,
      helpText: 'Indicative budget shared by the lead (INR)',
      options: [
        { value: 'lt_1l', label: 'Under ₹1 lakh' }, { value: '1l_3l', label: '₹1–3 lakh' }, { value: '3l_5l', label: '₹3–5 lakh' },
        { value: '5l_10l', label: '₹5–10 lakh' }, { value: 'gt_10l', label: 'Above ₹10 lakh' },
      ],
    },
  });
  const bucket = (v: number) => (v < 100000 ? 'lt_1l' : v < 300000 ? '1l_3l' : v < 500000 ? '3l_5l' : v <= 1000000 ? '5l_10l' : 'gt_10l');
  await prisma.customFieldValue.createMany({
    data: leadRows.filter((l) => l.estimatedValue != null).slice(0, 12).map((l) => ({
      ...O, customFieldId: cfId, entityType: 'lead' as const, entityId: l.id!, value: bucket(Number(l.estimatedValue)),
    })),
  });

  // ----- Automation ---------------------------------------------------------
  const autoId = id();
  await prisma.automation.create({
    data: {
      id: autoId, ...O, createdById: U.chinmay, name: 'New lead → assign owner + WhatsApp welcome', trigger: 'lead_created',
      description: 'Round-robin assign new inbound leads to Sales team and send the approved lead_welcome WhatsApp template.',
      conditions: { all: [{ field: 'source', op: 'in', value: ['website', 'meta_ads', 'google_ads', 'whatsapp'] }, { field: 'ownerId', op: 'is_null' }] },
      actions: [
        { type: 'assign_owner', params: { strategy: 'round_robin', teamId: T.sales } },
        { type: 'send_whatsapp', params: { templateName: 'lead_welcome', language: 'en', to: '{{lead.whatsappNumber || lead.phone}}', variables: ['{{lead.name}}', '{{lead.owner.name}}'] } },
        { type: 'create_task', params: { title: 'Call new lead {{lead.name}}', dueInHours: 4, assignTo: '{{lead.ownerId}}', priority: 'high' } },
      ],
      isActive: true, runCount: 2, lastRunAt: days(-1, 9),
      runs: {
        create: [
          { ...O, status: 'succeeded', entityType: 'lead', entityId: ritu.id, startedAt: days(-1, 9), finishedAt: days(-1, 9), result: { assignedTo: U.ananya, whatsapp: 'sent' } },
          { ...O, status: 'skipped', entityType: 'lead', entityId: lead('Utkal Sweets'), startedAt: days(-12, 9), finishedAt: days(-12, 9), result: { reason: 'round_robin pool empty (all reps on leave)' } },
        ],
      },
    },
  });

  // ----- Notifications ----------------------------------------------------------
  await prisma.notification.createMany({
    data: [
      { ...O, userId: U.subham, type: 'task_assigned', title: 'New task: Gold-rate live API integration', link: `/projects/${P.swarnaApp}`, entityType: 'project', entityId: P.swarnaApp },
      { ...O, userId: U.subham, type: 'task_overdue', title: 'Overdue: Product catalogue sync from Tally', entityType: 'project', entityId: P.swarnaApp },
      { ...O, userId: U.ananya, type: 'lead_assigned', title: 'New lead assigned: Ritu Agarwal (Agarwal Textiles)', entityType: 'lead', entityId: ritu.id, readAt: days(-1, 10) },
      { ...O, userId: U.ananya, type: 'message_received', title: 'WhatsApp from Prakash Sahu', body: 'Friday works 👍', link: `/clients/${C.swarna}?tab=comms`, entityType: 'client', entityId: C.swarna },
      { ...O, userId: U.chinmay, type: 'invoice_overdue', title: 'Invoice INV-2026-0005 is overdue', body: 'Swarna Jewellers — balance due', link: '/invoices', entityType: 'invoice', entityId: inv5.id },
      { ...O, userId: U.chinmay, type: 'invoice_paid', title: 'Payment received for INV-2026-0006', entityType: 'client', entityId: C.learn, readAt: days(-44) },
      { ...O, userId: U.chinmay, type: 'proposal_viewed', title: 'Chilika Lagoon Resorts viewed PRO-2026-0002', entityType: 'deal', entityId: D.chilika, readAt: days(-4) },
      { ...O, userId: U.rohit, type: 'approval_requested', title: 'Milestone awaiting client approval: UAT & client approval', entityType: 'project', entityId: P.learnAi },
      { ...O, userId: U.priyanka, type: 'mention', title: 'Rohit mentioned you on "Fix crawl errors flagged in GSC"', entityType: 'project', entityId: P.careSeo },
      { ...O, userId: U.portal, type: 'invoice_sent', title: 'New invoice INV-2026-0003', link: '/portal/invoices', entityType: 'client', entityId: C.care },
    ],
  });

  // ----- Activity & audit logs, webhook sample ------------------------------
  await prisma.activityLog.createMany({
    data: [
      { ...O, actorId: U.ananya, entityType: 'lead', entityId: lead('Chilika Lagoon Resorts'), action: 'lead.status_changed', description: 'Ananya moved lead to Negotiation', metadata: { from: 'proposal_sent', to: 'negotiation' } },
      { ...O, actorId: U.subham, entityType: 'project', entityId: P.swarnaApp, action: 'task.status_changed', description: 'Subham marked "Product catalogue sync from Tally" as Blocked', metadata: { to: 'blocked' } },
      { ...O, actorId: U.chinmay, entityType: 'client', entityId: C.learn, action: 'payment.recorded', description: 'Payment of ₹2,59,200 recorded (TDS ₹24,000)' },
      { ...O, actorId: U.portal, entityType: 'client', entityId: C.care, action: 'file.uploaded', description: 'Rajesh uploaded CarePlus Brand Guidelines.pdf' },
      { ...O, actorId: U.rohit, entityType: 'client', entityId: C.sea, action: 'onboarding.item_completed', description: 'Contract signed' },
    ],
  });
  await prisma.auditLog.createMany({
    data: [
      { ...O, actorId: U.chinmay, action: 'login', entityType: 'user', entityId: U.chinmay, ip: '103.21.58.10', userAgent: 'Mozilla/5.0 (Macintosh) Chrome/130', requestId: randomUUID() },
      { ...O, actorId: U.chinmay, action: 'update', entityType: 'organization', entityId: orgId, before: { invoicePrefix: 'LT' }, after: { invoicePrefix: 'INV' }, ip: '103.21.58.10', userAgent: 'Mozilla/5.0 (Macintosh) Chrome/130', requestId: randomUUID() },
    ],
  });
  await prisma.webhookLog.create({
    data: {
      ...O, provider: 'whatsapp_cloud', eventId: 'wamid.HBgMOTE000002STATUS-read', eventType: 'message.status',
      payload: { object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { statuses: [{ status: 'read' }] } }] }] },
      signatureValid: true, status: 'processed', attempts: 1, processedAt: days(-1),
    },
  });

  // ----- Summary ----------------------------------------------------------------
  const counts = await Promise.all([
    prisma.client.count(), prisma.lead.count(), prisma.project.count(), prisma.task.count(), prisma.invoice.count(), prisma.user.count(),
  ]);
  console.log(`Seeded: clients=${counts[0]} leads=${counts[1]} projects=${counts[2]} tasks=${counts[3]} invoices=${counts[4]} users=${counts[5]}`);
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set (see apps/api/.env.example)');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    if (process.env.SEED_DEMO_DATA === 'false' || process.env.CLEAN === 'true' || process.argv.includes('--clean')) {
      const { seedClean } = await import('./seed-clean');
      await seedClean(prisma);
    } else {
      await seed(prisma);
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
