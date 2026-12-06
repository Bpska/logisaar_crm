import { Injectable } from '@nestjs/common';
import type { SearchResponse, SearchResultGroup } from '@logisaar/shared-types';
import type { RequestUser } from '../../common/types/request-user';
import type { SearchQueryDto } from './dto/search.dto';
import { buildSearchPlan, resultUrl, SEARCH_ENTITIES, SEARCH_ORDER } from './search-query.builder';
import { SearchRepository } from './search.repository';

/** `GET /search`: one call, results grouped by entity type, tenant + record-level scoped. */
@Injectable()
export class SearchService {
  constructor(private readonly repo: SearchRepository) {}

  async search(user: RequestUser, query: SearchQueryDto): Promise<SearchResponse> {
    const plan = buildSearchPlan(user, query.q ?? '', query.limit, query.types);
    const groups = await Promise.all(
      plan.queries.map(async (sq): Promise<SearchResultGroup> => {
        const hits = await this.repo.run(user.organizationId, sq, plan.limit);
        return {
          type: sq.type,
          label: SEARCH_ENTITIES[sq.type].label,
          items: hits.map((h) => ({ id: h.id, type: sq.type, title: h.title, subtitle: h.subtitle, url: resultUrl(sq.type, h, user.isPortalUser) })),
        };
      }),
    );
    const nonEmpty = groups.filter((g) => g.items.length > 0).sort((a, b) => SEARCH_ORDER.indexOf(a.type) - SEARCH_ORDER.indexOf(b.type));
    return { q: plan.q, total: nonEmpty.reduce((n, g) => n + g.items.length, 0), groups: nonEmpty };
  }
}
