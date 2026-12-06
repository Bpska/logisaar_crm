import { Module } from '@nestjs/common';
import { EntityRefsModule } from '../entity-refs/entity-refs.module';
import { NotesController } from './notes.controller';
import { NotesRepository } from './notes.repository';
import { NotesService } from './notes.service';

@Module({
  imports: [EntityRefsModule],
  controllers: [NotesController],
  providers: [NotesService, NotesRepository],
  exports: [NotesRepository],
})
export class NotesModule {}
