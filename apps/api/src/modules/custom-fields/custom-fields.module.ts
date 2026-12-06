import { Module } from '@nestjs/common';
import { EntityRefsModule } from '../entity-refs/entity-refs.module';
import { CustomFieldsController } from './custom-fields.controller';
import { CustomFieldsRepository, CustomFieldValuesRepository } from './custom-fields.repository';
import { CustomFieldsService } from './custom-fields.service';

@Module({
  imports: [EntityRefsModule],
  controllers: [CustomFieldsController],
  providers: [CustomFieldsService, CustomFieldsRepository, CustomFieldValuesRepository],
  exports: [CustomFieldsRepository],
})
export class CustomFieldsModule {}
