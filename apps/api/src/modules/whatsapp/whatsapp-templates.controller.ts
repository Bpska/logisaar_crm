import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  CreateWhatsappTemplateDto,
  ListWhatsappTemplatesQueryDto,
  UpdateWhatsappTemplateDto,
  WhatsappTemplateResponseDto,
  WhatsappTemplateSyncResultDto,
} from './dto/whatsapp-template.dto';
import { WhatsappTemplatesService } from './whatsapp-templates.service';

@ApiTags('whatsapp-templates')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Template not found' })
@Controller('whatsapp-templates')
export class WhatsappTemplatesController {
  constructor(private readonly templates: WhatsappTemplatesService) {}

  @Get()
  @RequirePermissions('templates:read')
  @ApiPaginatedResponse(WhatsappTemplateResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListWhatsappTemplatesQueryDto): Promise<PaginatedResponse<WhatsappTemplateResponseDto>> {
    return this.templates.list(user, query);
  }

  @Post('sync')
  @HttpCode(200)
  @RequirePermissions('templates:write')
  @ApiOperation({ summary: 'Sync templates and approval statuses from the WhatsApp Business Account (Graph API)' })
  @ApiOkResponse({ type: WhatsappTemplateSyncResultDto })
  sync(@CurrentUser() user: RequestUser): Promise<WhatsappTemplateSyncResultDto> {
    return this.templates.sync(user);
  }

  @Get(':id')
  @RequirePermissions('templates:read')
  @ApiOkResponse({ type: WhatsappTemplateResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<WhatsappTemplateResponseDto> {
    return this.templates.get(user, id);
  }

  @Post()
  @RequirePermissions('templates:write')
  @ApiConflictResponse({ description: 'A template with this name and language exists' })
  @ApiCreatedResponse({ type: WhatsappTemplateResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateWhatsappTemplateDto): Promise<WhatsappTemplateResponseDto> {
    return this.templates.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('templates:write')
  @ApiOkResponse({ type: WhatsappTemplateResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWhatsappTemplateDto): Promise<WhatsappTemplateResponseDto> {
    return this.templates.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('templates:delete')
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.templates.remove(user, id);
  }
}
