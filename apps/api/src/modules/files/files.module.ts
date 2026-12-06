import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { ProjectsModule } from '../projects/projects.module';
import { FilesController } from './files.controller';
import { FilesRepository } from './files.repository';
import { FilesService } from './files.service';
import { StorageService } from './storage/storage.service';

@Module({
  imports: [
    ProjectsModule,
    // Memory storage (buffers are handed to StorageService); the size cap rejects early with 413.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        limits: { fileSize: Math.max(1, Number(config.get('FILE_MAX_SIZE_MB') ?? 25)) * 1024 * 1024, files: 1, fields: 10 },
      }),
    }),
  ],
  controllers: [FilesController],
  providers: [FilesService, FilesRepository, StorageService],
  exports: [FilesService, StorageService, FilesRepository],
})
export class FilesModule {}
