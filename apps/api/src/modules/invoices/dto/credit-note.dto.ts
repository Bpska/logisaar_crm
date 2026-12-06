import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { IsMoney } from '../../../common/mapping/money';
import { EmptyToUndefined, ListQueryDto } from '../../../common/pagination/list-query.dto';

export class CreateCreditNoteDto {
  @ApiProperty({ description: 'INR decimal string, must not exceed the invoice balance due' }) @IsMoney() amount: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(2000) reason: string;
}

export class ListCreditNotesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() invoiceId?: string;
}

export class CreditNoteResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) invoiceId: string;
  @ApiProperty({ type: Object }) invoice: { id: string; invoiceNumber: string; clientId: string };
  @ApiProperty() number: string;
  @ApiProperty() amount: string;
  @ApiProperty() reason: string;
  @ApiProperty() createdAt: string;
}
