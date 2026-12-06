import { Module } from '@nestjs/common';
import { EntityRefsService } from './entity-refs.service';

@Module({ providers: [EntityRefsService], exports: [EntityRefsService] })
export class EntityRefsModule {}
