import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import type { FileResponseDto } from '../files/dto/file.dto';
import type { UploadedFileLike } from '../files/files.service';
import {
  CreateChecklistDto,
  CreateOnboardingTemplateDto,
  CreatePublicLinkDto,
  ListOnboardingTemplatesQueryDto,
  OnboardingChecklistResponseDto,
  OnboardingPublicLinkResponseDto,
  OnboardingTemplateResponseDto,
  PublicOnboardingChecklistDto,
  PublicOnboardingSubmitDto,
  UpdateOnboardingItemDto,
  UpdateOnboardingTemplateDto,
} from './dto/onboarding.dto';
import { OnboardingPublicLinkService } from './onboarding-public-link.service';
import { OnboardingTemplatesService } from './onboarding-templates.service';
import { OnboardingService } from './onboarding.service';

@ApiTags('onboarding')
@ApiBearerAuth()
@Controller('onboarding')
export class OnboardingController {
  constructor(
    private readonly onboarding: OnboardingService,
    private readonly publicLinks: OnboardingPublicLinkService,
  ) {}

  // Portal users (onboarding:read) may read their own client's checklist; the service enforces it.
  @Get('checklists/:clientId')
  @RequirePermissions('onboarding:read')
  @ApiOperation({ summary: 'Latest onboarding checklist of a client (empty items + id "" when none exists)' })
  @ApiOkResponse({ type: OnboardingChecklistResponseDto })
  @ApiNotFoundResponse({ description: 'Client not found' })
  getChecklist(@CurrentUser() user: RequestUser, @Param('clientId', ParseUUIDPipe) clientId: string): Promise<OnboardingChecklistResponseDto> {
    return this.onboarding.getForClient(user, clientId);
  }

  @Post('checklists')
  @UseGuards(StaffOnlyGuard)
  @RequirePermissions('onboarding:write')
  @ApiOperation({ summary: 'Create a checklist for a client from a template (default template when omitted)' })
  @ApiCreatedResponse({ type: OnboardingChecklistResponseDto })
  createChecklist(@CurrentUser() user: RequestUser, @Body() dto: CreateChecklistDto): Promise<OnboardingChecklistResponseDto> {
    return this.onboarding.create(user, dto);
  }

  @Patch('items/:id')
  @UseGuards(StaffOnlyGuard)
  @RequirePermissions('onboarding:write')
  @ApiOperation({ summary: 'Set an item status; recomputes checklist progress and client.onboardingStage' })
  @ApiOkResponse({ type: OnboardingChecklistResponseDto })
  @ApiNotFoundResponse({ description: 'Item not found' })
  updateItem(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOnboardingItemDto,
  ): Promise<OnboardingChecklistResponseDto> {
    return this.onboarding.updateItem(user, id, dto);
  }

  @Post('checklists/:clientId/public-link')
  @UseGuards(StaffOnlyGuard)
  @RequirePermissions('onboarding:write')
  @ApiOperation({ summary: 'Generate a secure, no-login link the client can use to submit onboarding info/files themselves' })
  @ApiCreatedResponse({ type: OnboardingPublicLinkResponseDto })
  createPublicLink(
    @CurrentUser() user: RequestUser,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() dto: CreatePublicLinkDto,
  ): Promise<OnboardingPublicLinkResponseDto> {
    return this.publicLinks.create(user, clientId, dto);
  }
}

/** Unauthenticated: the only surface that accepts a raw public-link token. */
@ApiTags('onboarding')
@Public()
@Controller('public/onboarding')
export class PublicOnboardingController {
  constructor(private readonly publicLinks: OnboardingPublicLinkService) {}

  @Get(':token')
  @ApiOperation({ summary: "The client's checklist (no internal notes/assignees); 403/410 for an invalid/expired token" })
  @ApiOkResponse({ type: PublicOnboardingChecklistDto })
  @ApiGoneResponse({ description: 'Link expired' })
  get(@Param('token') token: string): Promise<PublicOnboardingChecklistDto> {
    return this.publicLinks.getByToken(token);
  }

  @Post(':token/submit')
  @ApiOperation({ summary: 'Mark items complete from the public form' })
  @ApiOkResponse({ type: PublicOnboardingChecklistDto })
  submit(@Param('token') token: string, @Body() dto: PublicOnboardingSubmitDto): Promise<PublicOnboardingChecklistDto> {
    return this.publicLinks.submit(token, dto);
  }

  @Post(':token/items/:itemId/upload')
  @ApiOperation({ summary: 'Attach a file to one onboarding item from the public form' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @Param('token') token: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @UploadedFile() file: UploadedFileLike | undefined,
  ): Promise<FileResponseDto> {
    return this.publicLinks.uploadFile(token, itemId, file);
  }
}

@ApiTags('onboarding')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Onboarding template not found' })
@UseGuards(StaffOnlyGuard)
@Controller('onboarding/templates')
export class OnboardingTemplatesController {
  constructor(private readonly templates: OnboardingTemplatesService) {}

  @Get()
  @RequirePermissions('onboarding:read')
  @ApiPaginatedResponse(OnboardingTemplateResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListOnboardingTemplatesQueryDto): Promise<PaginatedResponse<OnboardingTemplateResponseDto>> {
    return this.templates.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('onboarding:read')
  @ApiOkResponse({ type: OnboardingTemplateResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<OnboardingTemplateResponseDto> {
    return this.templates.get(user, id);
  }

  @Post()
  @RequirePermissions('onboarding:write')
  @ApiCreatedResponse({ type: OnboardingTemplateResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateOnboardingTemplateDto): Promise<OnboardingTemplateResponseDto> {
    return this.templates.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('onboarding:write')
  @ApiOperation({ summary: 'Update a template. `items`, when sent, replaces all template items.' })
  @ApiOkResponse({ type: OnboardingTemplateResponseDto })
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOnboardingTemplateDto,
  ): Promise<OnboardingTemplateResponseDto> {
    return this.templates.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('onboarding:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Soft-deleted' })
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.templates.remove(user, id);
  }
}
