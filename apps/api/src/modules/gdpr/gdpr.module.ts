import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { FilesModule } from '../files/files.module';
import { GdprController } from './gdpr.controller';
import { GdprService } from './gdpr.service';

@Module({
  imports: [ClientsModule, FilesModule],
  controllers: [GdprController],
  providers: [GdprService],
})
export class GdprModule {}
