import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { NotificationDto } from '@logisaar/shared-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { ListQueryDto, ToBoolean } from '../../../common/pagination/list-query.dto';

export class ListNotificationsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ description: 'true = only unread' })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  unread?: boolean;
}

export class NotificationResponseDto implements NotificationDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() type: string;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) body: string | null;
  @ApiProperty({ nullable: true, type: String }) link: string | null;
  @ApiProperty({ nullable: true, type: String }) entityType: string | null;
  @ApiProperty({ nullable: true, type: String }) entityId: string | null;
  @ApiProperty({ type: Object }) data: Record<string, unknown>;
  @ApiProperty({ nullable: true, type: String }) readAt: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Set once included in an email digest' }) digestedAt: string | null;
  @ApiProperty() createdAt: string;
}

export class UnreadCountDto {
  @ApiProperty() count: number;
}
