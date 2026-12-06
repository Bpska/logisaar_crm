import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { FileResponseDto, ListFilesQueryDto, UploadFileBodyDoc, UploadFileDto } from './dto/file.dto';
import type { UploadedFileLike } from './files.service';
import { FilesService } from './files.service';
import { contentDisposition } from './storage/s3.driver';
import type { FileRow } from './files.repository';

function setDownloadHeaders(res: Response, file: FileRow): void {
  res.set({
    'Content-Type': file.mimeType,
    'Content-Length': String(file.sizeBytes),
    'Content-Disposition': contentDisposition(file.originalName),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=0, no-store',
  });
}

/**
 * Portal users (files:read / files:write) are allowed here but the service scopes them to their
 * own client's visible files, so this controller is intentionally not staff-only.
 */
@ApiTags('files')
@ApiBearerAuth()
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Get()
  @RequirePermissions('files:read')
  @ApiOperation({ summary: 'List files of an entity (entityType + entityId), with search / sort / pagination' })
  @ApiPaginatedResponse(FileResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListFilesQueryDto): Promise<PaginatedResponse<FileResponseDto>> {
    return this.files.list(user, query);
  }

  @Post()
  @RequirePermissions('files:write')
  @ApiOperation({ summary: 'Upload a file (multipart: file, entityType, entityId[, folder, isClientVisible])' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: UploadFileBodyDoc })
  @ApiCreatedResponse({ type: FileResponseDto })
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @CurrentUser() user: RequestUser,
    @UploadedFile() file: UploadedFileLike | undefined,
    @Body() dto: UploadFileDto,
  ): Promise<FileResponseDto> {
    return this.files.upload(user, file, dto);
  }

  // Public + HMAC-signed: this is the `url` of local-disk files (no Authorization header on <a href>).
  @Public()
  @Get(':id/content')
  @ApiOperation({ summary: 'Signed download link target (disk driver). Use `url` from the file DTO.' })
  async content(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('org', ParseUUIDPipe) org: string,
    @Query('expires', ParseIntPipe) expires: number,
    @Query('sig') sig: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { file, stream } = await this.files.contentBySignature(org, id, expires, sig ?? '');
    setDownloadHeaders(res, file);
    return new StreamableFile(stream);
  }

  @Get(':id')
  @RequirePermissions('files:read')
  @ApiOkResponse({ type: FileResponseDto })
  @ApiNotFoundResponse({ description: 'File not found' })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<FileResponseDto> {
    return this.files.get(user, id);
  }

  @Get(':id/download')
  @RequirePermissions('files:read')
  @ApiOperation({ summary: 'Download the file (streams the bytes; use `url` on the DTO for a direct presigned link)' })
  @ApiNotFoundResponse({ description: 'File not found' })
  async download(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { file, stream } = await this.files.download(user, id);
    setDownloadHeaders(res, file);
    return new StreamableFile(stream);
  }

  @Delete(':id')
  @RequirePermissions('files:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Soft-deleted' })
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.files.remove(user, id);
  }
}
