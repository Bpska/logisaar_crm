# Adding an API module "the leads way"

`src/modules/leads` is the reference implementation. Copy its shape exactly; when in doubt, open the matching leads file.

## Checklist

1. **Folder**: `src/modules/<domain>/` containing `<domain>.module.ts`, `.controller.ts`, `.service.ts`, `.repository.ts`, `.mapper.ts`, `dto/*.dto.ts` and `<domain>.service.spec.ts`. Scaffold modules already exist and are registered in `app.module.ts`, so fill them in rather than creating new ones.
2. **Repository** extends `BaseRepository<TRow, WhereInput, UncheckedCreateInput, UncheckedUpdateInput, OrderByWithRelationInput>`.
   - Implement `delegate(db) { return db.<model>; }`, then set `entityName` and an optional `include`.
   - Export `X_INCLUDE`, `type XRow = Prisma.XGetPayload<{ include: typeof X_INCLUDE }>`, `X_SORTABLE` and `X_SEARCH_FIELDS`, each declared with `satisfies` so that a typo fails to compile.
   - The API is `findMany`, `findPage`, `findFirst`, `findOne`, `findOneOrFail` (404), `exists`, `count`, `create`, `update` (scoped, 404) and `softDelete`. Every method takes `orgId` first and `db?` last. They always add `organizationId` and `deletedAt: null`, wrapped in `AND`, so callers can't override them.
   - Custom queries in a repository must scope `organizationId` and `deletedAt: null` themselves, on related models too. See `ClientsRepository.overviewStats`.
   - Join tables (`role_permissions`, `team_members`) may be hard-deleted. Nothing else may.
3. **Service**: every public method has the shape `method(user: RequestUser, ...)`, and the tenant is always `user.organizationId`.
   - Don't inject `PrismaService`. Use repositories, plus `TransactionService.run(async (db) => ...)` for multi-write work, passing `db` to every call.
   - Validate foreign keys from the request against the org, for example with `UsersRepository.isAssignableStaff`, or with `exists()` on another module's exported repository.
   - Call `AuditService.record({ actor: user, action, entityType, entityId, before, after }, db)` on every create, update and delete, inside the transaction. The diff is computed for you and secrets are redacted. If a resource has no `EntityType` value, pass `entityType: null` and prefix the action, as in `role.update`.
   - Use `ActivityLogService.log(...)` for user-visible timeline events. Use `NotificationsService.create(...)` only after the transaction has committed.
   - Enqueue background work with `QueueService.add(QUEUE_NAMES.email, 'send', data)`. It is a no-op when Redis is off.
   - Return mapped DTOs, never Prisma rows.
4. **Mapper** (`toXDto(row)`): list each field explicitly and never spread a row. Use `decimalToString`, `isoOrNull`, `jsonObject` and `toUserRef` from `common/mapping/serialize.ts`. Embed users via `USER_REF_SELECT`.
5. **DTOs**:
   - Input DTOs use class-validator and `@ApiProperty`.
   - `UpdateXDto extends PartialType(CreateXDto)`, imported from `@nestjs/swagger`.
   - Take enum values from `@logisaar/shared-types` constants.
   - Money is a string matching `^\d{1,12}(\.\d{1,2})?$`, converted with `new Prisma.Decimal()` in the service.
   - Dates use `@Type(() => Date) @IsDate()`.
   - Response DTO classes `implements` the shared-types interface. Add that interface to `packages/shared-types/src/index.ts`, because the web app consumes it.
6. **List endpoint**: write `ListXQueryDto extends ListQueryDto` and add filters with `@ToArray()` (multi-value `a,b`), `@ToBoolean()` and `@EmptyToUndefined()`. In the service, use one of these:

   ```ts
   const { rows, total } = await this.repo.findPage(user.organizationId, {
     where: buildXFilters(query),
     ...buildListArgs(query, { sortable: X_SORTABLE, defaultSort: '-createdAt' }),
   });
   return paginate(rows.map(toXDto), total, query);
   ```

   Build `buildXFilters` from `buildSearchWhere(q, X_SEARCH_FIELDS)` and `range(min, max)`. Export it as a pure function so it can be unit-tested.
7. **Controller**: keep it thin.
   - Apply `@ApiTags`, `@ApiBearerAuth` and `@Controller('<plural>')` to the class.
   - Each handler gets `@RequirePermissions('<resource>:read|write|delete')`, `@CurrentUser() user: RequestUser` and `@Param('id', ParseUUIDPipe)`.
   - Annotate lists with `@ApiPaginatedResponse(XResponseDto)`.
   - `DELETE` handlers return `@HttpCode(204)`. Action endpoints (`POST /:id/<verb>`) return `@HttpCode(200)`.
   - Mark unauthenticated routes, such as webhooks, with `@Public()`. Webhooks must verify signatures and be idempotent: store them in `webhooks_log` keyed by `eventId`.
8. **Permissions**: use the `<resource>:<action>` strings from `PERMISSIONS` in shared-types. Seeded roles get them through `prisma/seed.ts`. Portal routes must also scope every query by `user.clientId`, and portal users only ever hold `PORTAL_PERMISSIONS`.
9. **Module**: `providers: [XService, XRepository]`. Export the repository only when another module needs it. Import the modules whose repositories you use. `CommonModule`, `PrismaModule` and `QueueModule` are global.
10. **Tests**:
    - Unit tests mock repositories and pass `tx.run = (fn) => fn(tx)`. See `leads.service.spec.ts`.
    - E2E tests go in `test/*.e2e-spec.ts` and run against the seeded DB. Track the IDs you create and hard-delete them in `afterAll`.
    - Run `pnpm --filter api typecheck lint test test:e2e`.

## Skeleton

```ts
// projects.repository.ts
export const PROJECT_INCLUDE = { client: { select: { id: true, name: true } }, manager: { select: USER_REF_SELECT } } as const satisfies Prisma.ProjectInclude;
export type ProjectRow = Prisma.ProjectGetPayload<{ include: typeof PROJECT_INCLUDE }>;
export const PROJECT_SORTABLE = ['createdAt', 'name', 'dueDate', 'status'] as const satisfies readonly (keyof Prisma.ProjectOrderByWithRelationInput)[];
export const PROJECT_SEARCH_FIELDS = ['name', 'code'] as const satisfies readonly (keyof Prisma.ProjectWhereInput)[];

@Injectable()
export class ProjectsRepository extends BaseRepository<ProjectRow, Prisma.ProjectWhereInput, Prisma.ProjectUncheckedCreateInput, Prisma.ProjectUncheckedUpdateInput, Prisma.ProjectOrderByWithRelationInput> {
  protected readonly entityName = 'Project';
  protected override readonly include = PROJECT_INCLUDE;
  constructor(prisma: PrismaService) { super(prisma); }
  protected delegate(db: Db) { return db.project; }
}

// projects.service.ts
@Injectable()
export class ProjectsService {
  constructor(private readonly projects: ProjectsRepository, private readonly clients: ClientsRepository,
              private readonly audit: AuditService, private readonly tx: TransactionService) {}

  async list(user: RequestUser, query: ListProjectsQueryDto) {
    const { rows, total } = await this.projects.findPage(user.organizationId, {
      where: { AND: [buildSearchWhere(query.q, PROJECT_SEARCH_FIELDS) ?? {}, query.status ? { status: { in: query.status } } : {}] },
      ...buildListArgs(query, { sortable: PROJECT_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toProjectDto), total, query);
  }

  create(user: RequestUser, dto: CreateProjectDto) {
    return this.tx.run(async (db) => {
      if (!(await this.clients.exists(user.organizationId, dto.clientId, db))) throw new BadRequestException({ message: 'clientId not found', details: { field: 'clientId' } });
      const row = await this.projects.create(user.organizationId, { ...dto, budget: money(dto.budget) }, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'project', entityId: row.id, after: row }, db);
      return toProjectDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateProjectDto) {
    return this.tx.run(async (db) => {
      const before = await this.projects.findOneOrFail(user.organizationId, id, db);
      const after = await this.projects.update(user.organizationId, id, dto, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'project', entityId: id, before, after }, db);
      return toProjectDto(after);
    });
  }

  remove(user: RequestUser, id: string) {
    return this.tx.run(async (db) => {
      const before = await this.projects.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'project', entityId: id, before }, db);
    });
  }
}

// projects.controller.ts
@ApiTags('projects') @ApiBearerAuth() @Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}
  @Get() @RequirePermissions('projects:read') @ApiPaginatedResponse(ProjectResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() q: ListProjectsQueryDto) { return this.projects.list(user, q); }
  @Post() @RequirePermissions('projects:write') @ApiCreatedResponse({ type: ProjectResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateProjectDto) { return this.projects.create(user, dto); }
  @Patch(':id') @RequirePermissions('projects:write')
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProjectDto) { return this.projects.update(user, id, dto); }
  @Delete(':id') @RequirePermissions('projects:delete') @HttpCode(204)
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string) { return this.projects.remove(user, id); }
}
```

## Conventions you get for free

- Errors use one envelope: `{ statusCode, error, message, details?, path, timestamp, requestId }`. Throw Nest `HttpException`s with `{ message, details }`. Prisma `P2002` maps to 409, `P2025` to 404 and `P2003` to 409. Validation errors become 400 with `details: [{ field, constraints }]`.
- Global guards run in this order: Throttler, then `JwtAuthGuard` (skipped by `@Public()`), then `PermissionsGuard` (`@RequirePermissions`, all listed permissions required).
- `X-Request-Id` is propagated to the logs (pino), to `audit_logs.request_id` and to error bodies.
- The Prisma 6 client is engine-less, running through `@prisma/adapter-pg`. Configuration lives in `prisma.config.ts` and `DATABASE_URL` in `apps/api/.env`. `@prisma/adapter-pg@6.19.0` is patched (`patches/`) to map the Postgres `name` type, which `prisma migrate deploy` needs.
