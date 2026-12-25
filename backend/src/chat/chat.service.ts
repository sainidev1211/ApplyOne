import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { PlanAssistantService } from './plan-assistant.service.js';
import { CreateChatSessionDto, SendMessageDto } from './dto/chat.dto.js';

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assistant:PlanAssistantService,
  ) {}

  async getConversations(userId: string) {
    return this.prisma.chatSession.findMany({
      where: { userId, isArchived: false },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getConversation(userId: string, id: string) {
    const session = await this.prisma.chatSession.findFirst({
      where: { id, userId, isArchived: false },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!session) throw new NotFoundException('Conversation not found');
    return session;
  }

  async createConversation(userId: string, dto: CreateChatSessionDto) {
    return this.prisma.chatSession.create({
      data: {
        userId,
        title: dto.title || 'New Conversation',
      },
    });
  }

  async deleteConversation(userId: string, id: string) {
    const session = await this.prisma.chatSession.findFirst({
      where: { id, userId },
    });
    if (!session) throw new NotFoundException('Conversation not found');

    return this.prisma.chatSession.update({
      where: { id },
      data: { isArchived: true },
    });
  }

  async sendMessage(user:{id:string;role:string},sessionId:string,dto:SendMessageDto) {
    const reply=await this.assistant.reply(user,{content:dto.content});
    await this.getConversation(user.id,sessionId);
    const [userMessage,assistantMessage]=await this.prisma.$transaction([
      this.prisma.chatMessage.create({data:{sessionId,role:'USER',content:dto.content.slice(0,1500)}}),
      this.prisma.chatMessage.create({data:{sessionId,role:'ASSISTANT',content:reply.content}}),
    ]);
    return {userMessage,assistantMessage};
  }

  async submitFeedback(userId: string, messageId: string, feedback: number) {
    const message = await this.prisma.chatMessage.findUnique({
      where: { id: messageId },
      include: { session: true },
    });

    if (!message || message.session.userId !== userId) {
      throw new NotFoundException('Message not found');
    }

    return this.prisma.chatMessage.update({
      where: { id: messageId },
      data: { feedback },
    });
  }
}
