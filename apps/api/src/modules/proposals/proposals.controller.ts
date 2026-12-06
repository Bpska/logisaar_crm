import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Req, StreamableFile, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiGoneResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  AcceptProposalDto,
  BuildProposalDto,
  CreateProposalDto,
  ListProposalsQueryDto,
  ProposalItemInputDto,
  ProposalResponseDto,
  UpdateProposalDto,
  UpdateProposalItemDto,
  UpdateProposalStatusDto,
  ProposalAcceptResultDto,
  ProposalViewResponseDto,
  PublicProposalDto,
  RejectProposalDto,
} from './dto/proposal.dto';
import { ProposalsPublicService } from './proposals-public.service';
import { ProposalsService } from './proposals.service';

const pdfFile = ({ buffer, filename }: { buffer: Buffer; filename: string }, disposition: 'inline' | 'attachment' = 'inline'): StreamableFile =>
  new StreamableFile(buffer, { type: 'application/pdf', disposition: `${disposition}; filename="${filename.replace(/[^\w.-]/g, '_')}"`, length: buffer.length });

@ApiTags('proposals')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Proposal not found' })
@UseGuards(StaffOnlyGuard)
@Controller('proposals')
export class ProposalsController {
  constructor(private readonly proposals: ProposalsService) {}

  @Get()
  @RequirePermissions('proposals:read')
  @ApiOperation({ summary: 'List proposals (filter by status, clientId, dealId, leadId)' })
  @ApiPaginatedResponse(ProposalResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListProposalsQueryDto): Promise<PaginatedResponse<ProposalResponseDto>> {
    return this.proposals.list(user, query);
  }

  @Post('build')
  @RequirePermissions('proposals:write')
  @ApiOperation({ summary: 'Proposal builder: create from one or more service packages (qty / price / tax overrides) plus custom lines; GST totals computed' })
  @ApiCreatedResponse({ type: ProposalResponseDto })
  build(@CurrentUser() user: RequestUser, @Body() dto: BuildProposalDto): Promise<ProposalResponseDto> {
    return this.proposals.build(user, dto);
  }

  @Get(':id')
  @RequirePermissions('proposals:read')
  @ApiOkResponse({ type: ProposalResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProposalResponseDto> {
    return this.proposals.get(user, id);
  }

  @Post()
  @RequirePermissions('proposals:write')
  @ApiOperation({ summary: 'Create a proposal with line items; the number (PRO-YYYY-NNNN) and totals are computed' })
  @ApiCreatedResponse({ type: ProposalResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateProposalDto): Promise<ProposalResponseDto> {
    return this.proposals.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('proposals:write')
  @ApiOperation({ summary: 'Update a proposal. `items`, when sent, replaces all line items and totals are recomputed.' })
  @ApiConflictResponse({ description: 'Accepted / rejected / expired proposals cannot be edited' })
  @ApiOkResponse({ type: ProposalResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProposalDto): Promise<ProposalResponseDto> {
    return this.proposals.update(user, id, dto);
  }

  @Patch(':id/status')
  @RequirePermissions('proposals:write')
  @ApiOperation({ summary: 'Move through draft > sent > viewed > accepted / rejected / expired' })
  @ApiConflictResponse({ description: 'Transition not allowed' })
  @ApiOkResponse({ type: ProposalResponseDto })
  changeStatus(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProposalStatusDto): Promise<ProposalResponseDto> {
    return this.proposals.changeStatus(user, id, dto);
  }

  @Post(':id/send')
  @RequirePermissions('proposals:write')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark sent (draft / expired -> sent; sent / viewed = re-send) and return the shareToken + public URL' })
  @ApiConflictResponse({ description: 'Accepted / rejected proposals cannot be sent' })
  @ApiOkResponse({ type: ProposalResponseDto })
  send(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProposalResponseDto> {
    return this.proposals.send(user, id);
  }

  @Get(':id/views')
  @RequirePermissions('proposals:read')
  @ApiOperation({ summary: 'Share-link views (latest first, max 100)' })
  @ApiOkResponse({ type: [ProposalViewResponseDto] })
  views(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProposalViewResponseDto[]> {
    return this.proposals.listViews(user, id);
  }

  @Get(':id/pdf')
  @RequirePermissions('proposals:read')
  @ApiOperation({ summary: 'GST-compliant proposal PDF' })
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'application/pdf', schema: { type: 'string', format: 'binary' } })
  async pdf(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<StreamableFile> {
    return pdfFile(await this.proposals.pdf(user, id));
  }

  @Delete(':id')
  @RequirePermissions('proposals:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.proposals.remove(user, id);
  }

  @Post(':id/items')
  @RequirePermissions('proposals:write')
  @ApiOperation({ summary: 'Add a line item; returns the proposal with recomputed totals' })
  @ApiCreatedResponse({ type: ProposalResponseDto })
  addItem(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProposalItemInputDto): Promise<ProposalResponseDto> {
    return this.proposals.addItem(user, id, dto);
  }

  @Patch(':id/items/:itemId')
  @RequirePermissions('proposals:write')
  @ApiOkResponse({ type: ProposalResponseDto })
  updateItem(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateProposalItemDto,
  ): Promise<ProposalResponseDto> {
    return this.proposals.updateItem(user, id, itemId, dto);
  }

  @Delete(':id/items/:itemId')
  @RequirePermissions('proposals:write')
  @ApiOperation({ summary: 'Remove a line item; returns the proposal with recomputed totals' })
  @ApiOkResponse({ type: ProposalResponseDto })
  removeItem(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string): Promise<ProposalResponseDto> {
    return this.proposals.removeItem(user, id, itemId);
  }
}

const viewer = (req: Request) => ({ ip: req.ip ?? req.socket?.remoteAddress ?? null, userAgent: req.headers['user-agent'] ?? null });

/**
 * Unauthenticated share link (/p/:token in the web app). The raw token is the only credential;
 * the global rate limit still applies (these are browser-facing, not webhooks).
 */
@ApiTags('proposals')
@Public()
@ApiNotFoundResponse({ description: 'Invalid link (unknown token, draft or deleted proposal)' })
@Controller('public/proposals')
export class PublicProposalsController {
  constructor(private readonly publicProposals: ProposalsPublicService) {}

  @Get(':token')
  @ApiOperation({ summary: 'View a proposal: records a view (IP + user agent) and moves sent -> viewed' })
  @ApiOkResponse({ type: PublicProposalDto })
  view(@Param('token') token: string, @Req() req: Request): Promise<PublicProposalDto> {
    return this.publicProposals.view(token, viewer(req));
  }

  @Get(':token/pdf')
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'application/pdf', schema: { type: 'string', format: 'binary' } })
  async pdf(@Param('token') token: string): Promise<StreamableFile> {
    return pdfFile(await this.publicProposals.pdf(token), 'attachment');
  }

  @Post(':token/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'E-accept (typed name + email; timestamp and IP captured). Creates the project + first invoice and marks the deal won.' })
  @ApiConflictResponse({ description: 'Already accepted / rejected' })
  @ApiGoneResponse({ description: 'Expired' })
  @ApiOkResponse({ type: ProposalAcceptResultDto })
  accept(@Param('token') token: string, @Body() dto: AcceptProposalDto, @Req() req: Request): Promise<ProposalAcceptResultDto> {
    return this.publicProposals.accept(token, dto, viewer(req));
  }

  @Post(':token/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request changes / decline with a reason' })
  @ApiOkResponse({ type: PublicProposalDto })
  reject(@Param('token') token: string, @Body() dto: RejectProposalDto): Promise<PublicProposalDto> {
    return this.publicProposals.reject(token, dto);
  }
}
