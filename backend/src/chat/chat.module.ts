import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller.js';
import { PublicChatController } from './public-chat.controller.js';
import { ChatService } from './chat.service.js';
import { AiModule } from '../ai/ai.module.js';
import { KnowledgeBaseModule } from '../knowledge-base/knowledge-base.module.js';
import { PrismaService } from '../database/prisma.service.js';
import { AgentModule } from '../agent/agent.module.js';
import { PlanAssistantService } from './plan-assistant.service.js';

@Module({
  imports: [AgentModule, AiModule],
  controllers: [ChatController, PublicChatController],
  providers: [ChatService, PlanAssistantService, PrismaService],
})
export class ChatModule {}
