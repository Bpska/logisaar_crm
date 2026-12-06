import { Module } from '@nestjs/common';
import { EntityRefsModule } from '../entity-refs/entity-refs.module';
import { TagsController } from './tags.controller';
import { TaggablesRepository, TagsRepository } from './tags.repository';
import { TagsService } from './tags.service';

@Module({
  imports: [EntityRefsModule],
  controllers: [TagsController],
  providers: [TagsService, TagsRepository, TaggablesRepository],
  exports: [TagsRepository, TaggablesRepository],
})
export class TagsModule {}
