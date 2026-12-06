import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { SearchQueryDto, SearchResponseDto } from './dto/search.dto';
import { SearchService } from './search.service';

/**
 * Global search (Cmd/Ctrl+K). Open to any authenticated user, including portal users: each entity
 * is only searched when the caller holds its `<resource>:read` permission, and results are scoped
 * to the organization, the caller's record-level visibility and, for portal users, their client.
 */
@ApiTags('search')
@ApiBearerAuth()
@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  @ApiOkResponse({ type: SearchResponseDto })
  find(@CurrentUser() user: RequestUser, @Query() query: SearchQueryDto): Promise<SearchResponseDto> {
    return this.search.search(user, query);
  }
}
