import { ApiProperty } from '@nestjs/swagger';
import {
  DIGEST_FREQUENCIES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_TYPES,
  type DigestFrequency,
  type NotificationChannel,
  type NotificationPreferenceDto,
  type NotificationPreferencesResponse,
  type NotificationTypeKey,
} from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, ValidateNested } from 'class-validator';

const PREFERENCE_TYPES = ['all', ...NOTIFICATION_TYPES] as const;

export class NotificationPreferenceItemDto implements NotificationPreferenceDto {
  @ApiProperty({ enum: NOTIFICATION_CHANNELS })
  @IsIn(NOTIFICATION_CHANNELS)
  channel: NotificationChannel;

  @ApiProperty({ enum: PREFERENCE_TYPES, description: "A notification type, or 'all' for the channel-wide default" })
  @IsIn(PREFERENCE_TYPES)
  notificationType: NotificationTypeKey | 'all';

  @ApiProperty()
  @IsBoolean()
  enabled: boolean;

  @ApiProperty({ enum: DIGEST_FREQUENCIES })
  @IsIn(DIGEST_FREQUENCIES)
  digestFrequency: DigestFrequency;
}

/** PUT replaces the user's whole preference set; rows left out fall back to the channel default. */
export class UpdateNotificationPreferencesDto {
  @ApiProperty({ type: [NotificationPreferenceItemDto] })
  @IsArray()
  @ArrayMaxSize(NOTIFICATION_CHANNELS.length * PREFERENCE_TYPES.length)
  @ValidateNested({ each: true })
  @Type(() => NotificationPreferenceItemDto)
  preferences: NotificationPreferenceItemDto[];
}

export class NotificationPreferencesResponseDto implements NotificationPreferencesResponse {
  @ApiProperty({ type: [NotificationPreferenceItemDto] }) channels: NotificationPreferenceItemDto[];
  @ApiProperty({ type: [NotificationPreferenceItemDto] }) overrides: NotificationPreferenceItemDto[];
}
