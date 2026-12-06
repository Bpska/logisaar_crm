import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  CreateEmailTemplateDto,
  EmailTemplatePreviewDto,
  EmailTemplateResponseDto,
  ListEmailTemplatesQueryDto,
  PreviewEmailTemplateDto,
  UpdateEmailTemplateDto,
} from './dto/email-template.dto';
import { EmailTemplatesService } from './email-templates.service';

@ApiTags('email-templates')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Template not found' })
@Controller('email-templates')
export class EmailTemplatesController {
  constructor(private readonly templates: EmailTemplatesService) {}

  @Get()
  @RequirePermissions('templates:read')
  @ApiPaginatedResponse(EmailTemplateResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListEmailTemplatesQueryDto): Promise<PaginatedResponse<EmailTemplateResponseDto>> {
    return this.templates.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('templates:read')
  @ApiOkResponse({ type: EmailTemplateResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<EmailTemplateResponseDto> {
    return this.templates.get(user, id);
  }

  @Post()
  @RequirePermissions('templates:write')
  @ApiConflictResponse({ description: 'A template with this name exists' })
  @ApiCreatedResponse({ type: EmailTemplateResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateEmailTemplateDto): Promise<EmailTemplateResponseDto> {
    return this.templates.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('templates:write')
  @ApiOkResponse({ type: EmailTemplateResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEmailTemplateDto): Promise<EmailTemplateResponseDto> {
    return this.templates.update(user, id, dto);
  }

  @Post(':id/preview')
  @HttpCode(200)
  @RequirePermissions('templates:read')
  @ApiOperation({ summary: 'Render the template with sample variables' })
  @ApiOkResponse({ type: EmailTemplatePreviewDto })
  preview(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PreviewEmailTemplateDto): Promise<EmailTemplatePreviewDto> {
    return this.templates.preview(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('templates:delete')
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.templates.remove(user, id);
  }
}
