import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AI_PROVIDER } from '../../common/ai/ai-provider';
import { StubAiProvider } from '../../common/ai/stub-ai-provider';
import { AiAssistantService } from './ai-assistant.service';
import { AiCallLogsRepository } from './ai-call-log.repository';
import { AiCallLogService } from './ai-call-log.service';

/**
 * Selects the active `AiProvider` from `AI_PROVIDER` (default: `stub`). Only `stub` exists today;
 * a real provider (e.g. Anthropic) registers here behind the same token later.
 */
@Module({
  providers: [
    StubAiProvider,
    {
      provide: AI_PROVIDER,
      inject: [ConfigService, StubAiProvider],
      useFactory: (config: ConfigService, stub: StubAiProvider) => {
        const selected = config.get<string>('AI_PROVIDER') ?? 'stub';
        switch (selected) {
          case 'stub':
          default:
            return stub;
        }
      },
    },
    AiCallLogsRepository,
    AiCallLogService,
    AiAssistantService,
  ],
  exports: [AiAssistantService, AiCallLogService],
})
export class AiModule {}
