import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';

export class GdprDeleteDto {
  @ApiProperty({ description: 'Must be exactly true — an explicit confirmation that this is irreversible.' })
  @IsBoolean()
  confirm: boolean;

  @ApiProperty({ description: 'Why this data-subject deletion is being performed (kept in the audit trail).' })
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason: string;
}

export class GdprDeleteResponseDto {
  @ApiProperty() clientId: string;
  @ApiProperty() anonymizedAt: string;
  @ApiProperty({
    description:
      'Invoices and payments are RETAINED (not deleted or anonymized): Indian tax law (GST/Income Tax Act) requires books of account and tax invoices to be preserved for several years regardless of a data-subject deletion request. Only the client record, its contacts, conversations/messages and files are erased.',
  })
  retentionNote: string;
  @ApiProperty() counts: Record<string, number>;
}
