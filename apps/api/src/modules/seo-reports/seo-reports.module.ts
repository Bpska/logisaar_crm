import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { SeoReportsController } from './seo-reports.controller';
import { SeoReportsRepository } from './seo-reports.repository';
import { SeoReportsService } from './seo-reports.service';

@Module({
  imports: [ClientsModule],
  controllers: [SeoReportsController],
  providers: [SeoReportsService, SeoReportsRepository],
  exports: [SeoReportsRepository],
})
export class SeoReportsModule {}
