import { Controller, Post, Get, Body } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { PlanAssistantService } from './plan-assistant.service.js';
import { accessView } from './plan-assistant.js';

@ApiTags('Public Chat')
@Controller('chat/public')
export class PublicChatController {
  constructor(private readonly assistant: PlanAssistantService) {}

  @Get('access')
  access() {
    return accessView(null, false);
  }

  @Post()
  @ApiOperation({ summary: 'Read-only public ApplyOne help and current pricing' })
  handlePublicChat(@Body() body: any) {
    return this.assistant.publicReply(body);
  }
}
