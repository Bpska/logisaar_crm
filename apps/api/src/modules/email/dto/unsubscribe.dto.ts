import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto } from '../../../common/pagination/list-query.dto';

export class CreateUnsubscribeDto {
  @ApiProperty() @IsEmail() email: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() contactId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() leadId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class ListUnsubscribesQueryDto extends ListQueryDto {
  @ApiPropertyOptional() @IsOptional() @EmptyToUndefined() @IsString() @MaxLength(255) email?: string;
}

export class UnsubscribeResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() email: string;
  @ApiProperty({ nullable: true, type: String }) clientId: string | null;
  @ApiProperty({ nullable: true, type: String }) contactId: string | null;
  @ApiProperty({ nullable: true, type: String }) leadId: string | null;
  @ApiProperty({ nullable: true, type: String }) reason: string | null;
  @ApiProperty() source: string;
  @ApiProperty({ format: 'date-time' }) at: string;
}

export class UnsubscribeConfirmationDto {
  @ApiProperty() unsubscribed: boolean;
  @ApiProperty() email: string;
}
