# Logisaar CRM — Entity Relationship Diagrams

Source of truth: `apps/api/prisma/schema.prisma` (58 models, PostgreSQL). The diagrams below are split by domain; key columns only.

## Legend & conventions

| Convention | Meaning |
|---|---|
| **PK** | Every table has `id uuid` (default `uuid()`). |
| **Timestamps / soft delete** | Every table has `created_at`, `updated_at`, `deleted_at`. Rows are soft-deleted by setting `deleted_at`; repositories must filter `deleted_at IS NULL`. Unique constraints include soft-deleted rows. |
| **Org scoping** | Every business table has `organization_id → organizations.id` (ON DELETE CASCADE) and an index starting with `organization_id`. Not drawn below to keep diagrams readable. Exceptions: `permissions` (global catalogue), `webhooks_log.organization_id` (nullable). |
| **Polymorphic entities** | `files`, `notes`, `taggables`, `activity_logs`, `audit_logs`, `custom_field_values` (and optional on `notifications`, `automation_runs`) reference any record via `entity_type` (enum `EntityType`) + `entity_id` (uuid), indexed `(organization_id, entity_type, entity_id)`. No DB-level FK. Drawn as dotted lines. |
| **Money** | `Decimal(14,2)` INR. Rates `Decimal(5,2)`. |
| **Delete behaviour** | Children (items, comments, members, stages, messages) CASCADE; optional owners/assignees SET NULL; financial links (invoice→client, payment→invoice/client, project→client, deal→pipeline/stage, client_service→service) RESTRICT. |
| **Search** | `pg_trgm` GIN indexes (migration `search_indexes`) on leads(name, email, company_name, phone), clients(name, email), contacts(full name, email, phone), companies(name), projects(name), tasks(title). |

Cardinality: `||--o{` one-to-many, `|o--o{` optional one-to-many, `||--o|` one-to-optional-one.

---

## 1. Core (tenancy, users, RBAC, teams)

```mermaid
erDiagram
    organizations ||--o{ users : has
    organizations ||--o{ roles : has
    organizations ||--o{ teams : has
    roles ||--o{ users : "assigned to"
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : "granted by"
    teams ||--o{ team_members : has
    users ||--o{ team_members : "member of"
    users |o--o{ teams : "leads (lead_id)"
    clients |o--o{ users : "portal users (client_id)"

    organizations {
        uuid id PK
        string name
        string slug UK
        string gstin
        string state_code
        string place_of_supply
        string invoice_prefix
        json settings
    }
    users {
        uuid id PK
        uuid organization_id FK
        uuid role_id FK
        uuid client_id FK "portal only"
        string email "UK per org"
        string password_hash
        string refresh_token_hash
        bool is_portal_user
        enum status
        timestamptz last_login_at
    }
    roles {
        uuid id PK
        string name "UK per org"
        bool is_system
    }
    permissions {
        uuid id PK
        string key UK "leads:read"
        string resource
        string action
    }
    role_permissions {
        uuid role_id FK
        uuid permission_id FK
    }
    teams {
        uuid id PK
        string name "UK per org"
        uuid lead_id FK
    }
    team_members {
        uuid team_id FK
        uuid user_id FK
    }
```

## 2. Sales (leads, accounts, pipeline, proposals)

```mermaid
erDiagram
    users |o--o{ leads : "owns (LeadOwner)"
    leads ||--o{ lead_activities : has
    leads |o--o| clients : "converted_client_id"
    companies |o--o{ contacts : employs
    companies |o--o{ clients : "is billed as"
    clients |o--o{ contacts : has
    leads |o--o{ contacts : has
    users |o--o{ clients : "account manager"
    pipelines ||--o{ pipeline_stages : has
    pipelines ||--o{ deals : contains
    pipeline_stages ||--o{ deals : "current stage"
    leads |o--o{ deals : ""
    clients |o--o{ deals : ""
    companies |o--o{ deals : ""
    contacts |o--o{ deals : ""
    users |o--o{ deals : "owns (DealOwner)"
    deals |o--o{ proposals : ""
    leads |o--o{ proposals : ""
    clients |o--o{ proposals : ""
    proposals ||--o{ proposal_items : has
    services |o--o{ proposal_items : ""

    leads {
        uuid id PK
        string name
        string email
        string phone
        string company_name
        enum source
        enum_array service_interest
        enum status
        int score
        uuid owner_id FK
        string utm_source
        string utm_medium
        string utm_campaign
        timestamptz next_follow_up_at
        uuid converted_client_id FK
    }
    lead_activities {
        uuid lead_id FK
        uuid user_id FK
        enum type
        timestamptz occurred_at
    }
    companies {
        uuid id PK
        string name "UK per org"
        string gstin
        string state_code
        string place_of_supply
    }
    contacts {
        uuid id PK
        uuid company_id FK
        uuid client_id FK
        uuid lead_id FK
        string first_name
        string email
        string whatsapp_number
        bool is_primary
    }
    clients {
        uuid id PK
        uuid company_id FK
        uuid account_manager_id FK
        string name
        enum status
        enum onboarding_stage
        int health_score
        timestamptz contract_start
        timestamptz contract_end
        string gstin
        string state_code
        string place_of_supply
        bool portal_enabled
    }
    pipelines {
        uuid id PK
        string name
        bool is_default
    }
    pipeline_stages {
        uuid pipeline_id FK
        string name
        int position
        int probability
        bool is_won
        bool is_lost
    }
    deals {
        uuid id PK
        uuid pipeline_id FK
        uuid stage_id FK
        decimal value_inr
        int probability
        timestamptz expected_close
        enum status
        float position
    }
    proposals {
        uuid id PK
        string number "UK per org"
        enum status
        decimal subtotal
        decimal tax_total
        decimal total
        timestamptz valid_until
        string public_token UK
    }
    proposal_items {
        uuid proposal_id FK
        uuid service_id FK
        decimal quantity
        decimal unit_price
        decimal amount
        enum billing_type
    }
```

## 3. Delivery (services, projects, tasks, time)

```mermaid
erDiagram
    services ||--o{ client_services : ""
    clients ||--o{ client_services : subscribes
    clients ||--o{ projects : has
    services |o--o{ projects : ""
    project_templates |o--o{ projects : "created from"
    services |o--o{ project_templates : ""
    project_templates ||--o{ template_tasks : has
    users |o--o{ projects : "manager (ProjectManager)"
    projects ||--o{ project_members : has
    users ||--o{ project_members : ""
    projects ||--o{ milestones : has
    projects ||--o{ tasks : has
    milestones |o--o{ tasks : groups
    tasks |o--o{ tasks : "subtasks (TaskSubtasks)"
    users |o--o{ tasks : "assignee (TaskAssignee)"
    users |o--o{ tasks : "creator (TaskCreatedBy)"
    tasks ||--o{ task_comments : has
    users |o--o{ task_comments : author
    tasks |o--o{ time_entries : ""
    projects |o--o{ time_entries : ""
    users ||--o{ time_entries : logs

    services {
        uuid id PK
        string name "UK per org"
        enum type
        string sac_code
        decimal default_price
        enum billing_type
        uuid default_tax_id FK
    }
    client_services {
        uuid client_id FK
        uuid service_id FK
        enum billing_type
        enum frequency
        decimal amount
        enum status
    }
    projects {
        uuid id PK
        uuid client_id FK
        uuid service_id FK
        uuid manager_id FK
        string name
        string code "UK per org"
        enum status
        enum priority
        timestamptz start_date
        timestamptz due_date
        decimal budget
        int progress_percent
    }
    milestones {
        uuid project_id FK
        string name
        enum status
        enum approval_status
        timestamptz due_date
    }
    tasks {
        uuid id PK
        uuid project_id FK
        uuid milestone_id FK
        uuid parent_task_id FK
        uuid assignee_id FK
        string title
        enum status
        enum priority
        timestamptz due_date
        decimal estimate_hours
        json checklist
        string_array labels
        float position
    }
    task_comments {
        uuid task_id FK
        uuid author_id FK
        string body
    }
    time_entries {
        uuid user_id FK
        uuid task_id FK
        uuid project_id FK
        timestamptz started_at
        int minutes
        bool billable
    }
    project_templates {
        uuid id PK
        string name "UK per org"
        json milestones
    }
    template_tasks {
        uuid template_id FK
        string title
        int due_offset_days
    }
```

## 4. Onboarding

```mermaid
erDiagram
    services |o--o{ onboarding_templates : ""
    onboarding_templates ||--o{ onboarding_template_items : has
    onboarding_templates |o--o{ onboarding_checklists : "instantiated as"
    clients ||--o{ onboarding_checklists : has
    projects |o--o{ onboarding_checklists : ""
    onboarding_checklists ||--o{ onboarding_items : has
    onboarding_template_items |o--o{ onboarding_items : "copied from"
    users |o--o{ onboarding_items : "assignee / completed_by"

    onboarding_templates {
        uuid id PK
        string name "UK per org"
        bool is_default
    }
    onboarding_template_items {
        uuid template_id FK
        string title
        int position
        bool requires_client_input
        int due_offset_days
    }
    onboarding_checklists {
        uuid id PK
        uuid client_id FK
        uuid template_id FK
        enum stage
        int progress_percent
    }
    onboarding_items {
        uuid checklist_id FK
        uuid template_item_id FK
        string title
        enum status
        timestamptz due_date
        timestamptz completed_at
    }
```

## 5. Communication (email, WhatsApp, campaigns, calls)

```mermaid
erDiagram
    clients |o--o{ conversations : ""
    leads |o--o{ conversations : ""
    contacts |o--o{ conversations : ""
    users |o--o{ conversations : assignee
    conversations ||--o{ messages : has
    email_templates |o--o{ messages : ""
    whatsapp_templates |o--o{ messages : ""
    users |o--o{ messages : "sent_by"
    campaigns |o--o{ messages : ""
    email_templates |o--o{ campaigns : ""
    whatsapp_templates |o--o{ campaigns : ""
    campaigns ||--o{ campaign_recipients : targets
    leads |o--o{ campaign_recipients : ""
    contacts |o--o{ campaign_recipients : ""
    clients |o--o{ campaign_recipients : ""
    messages |o--o{ campaign_recipients : "resulting message"
    conversations |o--o{ scheduled_messages : ""
    messages |o--o{ scheduled_messages : "resulting message"
    clients |o--o{ call_logs : ""
    leads |o--o{ call_logs : ""
    users |o--o{ call_logs : ""

    conversations {
        uuid id PK
        enum channel "email|whatsapp|call|note"
        enum status
        string participant_address
        string external_thread_id
        timestamptz last_message_at
        int unread_count
    }
    messages {
        uuid id PK
        uuid conversation_id FK
        enum channel
        enum direction
        enum status
        string provider_message_id "indexed"
        json attachments
        timestamptz sent_at
        timestamptz delivered_at
        timestamptz read_at
        string error
    }
    email_templates {
        uuid id PK
        string name "UK per org"
        string subject
        string body_html
    }
    whatsapp_templates {
        uuid id PK
        string name "UK per org+language"
        string language
        enum category
        enum approval_status
        json components
    }
    campaigns {
        uuid id PK
        enum channel
        enum status
        json audience_filter
        timestamptz scheduled_at
    }
    campaign_recipients {
        uuid campaign_id FK
        string address "UK per campaign"
        enum status
    }
    scheduled_messages {
        uuid id PK
        enum channel
        enum status
        string to_address
        timestamptz scheduled_for
        string job_id
    }
    call_logs {
        uuid id PK
        enum direction
        string phone_number
        enum outcome
        int duration_seconds
    }
```

## 6. Finance (GST invoicing)

```mermaid
erDiagram
    clients ||--o{ invoices : "billed (RESTRICT)"
    projects |o--o{ invoices : ""
    recurring_invoices |o--o{ invoices : generates
    users |o--o{ invoices : "created_by"
    invoices ||--o{ invoice_items : has
    services |o--o{ invoice_items : ""
    taxes |o--o{ invoice_items : ""
    taxes |o--o{ services : "default tax"
    invoices ||--o{ payments : "settled by (RESTRICT)"
    clients ||--o{ payments : "RESTRICT"
    users |o--o{ payments : "recorded_by"
    clients ||--o{ recurring_invoices : "RESTRICT"
    recurring_invoices ||--o{ recurring_invoice_items : has
    services |o--o{ recurring_invoice_items : ""

    taxes {
        uuid id PK
        string name "UK per org"
        decimal rate
        enum type "cgst|sgst|igst|cess"
        string hsn_sac
    }
    invoices {
        uuid id PK
        string invoice_number "UK per org"
        uuid client_id FK
        enum status
        timestamptz issue_date
        timestamptz due_date
        decimal subtotal
        decimal cgst_total
        decimal sgst_total
        decimal igst_total
        decimal tax_total
        decimal total
        decimal amount_paid
        decimal balance_due
        string place_of_supply
        bool is_inter_state
        string billing_gstin "snapshot"
    }
    invoice_items {
        uuid invoice_id FK
        string hsn_sac
        decimal quantity
        decimal unit_price
        decimal taxable_amount
        decimal tax_rate
        decimal cgst_amount
        decimal sgst_amount
        decimal igst_amount
        decimal total
    }
    payments {
        uuid id PK
        uuid invoice_id FK
        decimal amount
        decimal tds_amount
        enum method
        enum status
        string provider_payment_id "UK per org"
        timestamptz paid_at
    }
    recurring_invoices {
        uuid id PK
        enum frequency
        int interval_count
        timestamptz next_run_at
        enum status
        bool auto_send
    }
    recurring_invoice_items {
        uuid recurring_invoice_id FK
        string description
        decimal unit_price
        decimal tax_rate
    }
```

## 7. System (files, notes, tags, logs, automations, integrations, custom fields)

Dotted lines (`..`) are polymorphic references via `entity_type` + `entity_id` — no FK constraint.

```mermaid
erDiagram
    users |o--o{ files : "uploaded_by"
    users |o--o{ notes : author
    tags ||--o{ taggables : applied
    users ||--o{ notifications : receives
    users |o--o{ activity_logs : actor
    users |o--o{ audit_logs : actor
    users |o--o{ automations : "created_by"
    automations ||--o{ automation_runs : has
    users |o--o{ integrations : "connected_by"
    custom_fields ||--o{ custom_field_values : has
    organizations |o--o{ webhooks_log : "resolved org"

    ANY_ENTITY ||..o{ files : "entity_type+entity_id"
    ANY_ENTITY ||..o{ notes : ""
    ANY_ENTITY ||..o{ taggables : ""
    ANY_ENTITY ||..o{ activity_logs : ""
    ANY_ENTITY ||..o{ audit_logs : ""
    ANY_ENTITY ||..o{ custom_field_values : ""

    ANY_ENTITY {
        enum entity_type "lead|client|project|task|invoice|..."
        uuid entity_id
    }
    files {
        uuid id PK
        string original_name
        string mime_type
        int size_bytes
        string bucket
        string storage_key "UK with bucket"
        bool is_client_visible
    }
    notes {
        uuid id PK
        string body
        json body_json
        bool is_pinned
    }
    tags {
        uuid id PK
        string name "UK per org"
        string color
    }
    taggables {
        uuid tag_id FK
        enum entity_type
        uuid entity_id "UK tag+type+id"
    }
    notifications {
        uuid user_id FK
        enum type
        string title
        timestamptz read_at
    }
    activity_logs {
        uuid actor_id FK
        string action
        json metadata
    }
    audit_logs {
        uuid actor_id FK
        string action
        json before
        json after
        string ip
        string user_agent
    }
    automations {
        uuid id PK
        enum trigger
        json conditions
        json actions
        bool is_active
    }
    automation_runs {
        uuid automation_id FK
        enum status
        json result
    }
    integrations {
        uuid id PK
        enum provider "UK org+provider+name"
        enum status
        string credentials_encrypted
        string iv
        string auth_tag
        string external_account_id
    }
    custom_fields {
        uuid id PK
        enum entity_type
        string key "UK org+entity_type+key"
        enum field_type
        json options
    }
    custom_field_values {
        uuid custom_field_id FK
        uuid entity_id "UK field+entity"
        json value
    }
    webhooks_log {
        uuid id PK
        uuid organization_id FK "nullable"
        enum provider
        string event_id "UK provider+event_id"
        json payload
        enum status
        timestamptz processed_at
    }
```
