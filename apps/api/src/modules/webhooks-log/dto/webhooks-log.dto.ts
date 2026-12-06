import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IntegrationProvider } from '@prisma/client';
import { IsIn, IsOptional } from 'class-validator';
import { EmptyToUndefined, ListQueryDto } from '../../../common/pagination/list-query.dto';

const STATUSES = ['received', 'processing', 'processed', 'failed', 'ignored'] as const;
const PROVIDERS = Object.values(IntegrationProvider);

export class ListWebhooksLogQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: PROVIDERS })
  @IsOptional()
  @EmptyToUndefined()
  @IsIn(PROVIDERS)
  provider?: IntegrationProvider;

  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];
}

export class WebhookLogResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() provider: string;
  @ApiProperty() eventId: string;
  @ApiProperty({ nullable: true, type: String }) eventType: string | null;
  @ApiProperty() status: string;
  @ApiProperty() attempts: number;
  @ApiProperty({ nullable: true, type: Boolean }) signatureValid: boolean | null;
  @ApiProperty({ nullable: true, type: String }) error: string | null;
  @ApiProperty({ nullable: true, type: String }) processedAt: string | null;
  @ApiProperty() createdAt: string;
}
