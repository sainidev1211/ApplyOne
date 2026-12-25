import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AddCreditsDto, DeductCreditsDto } from './dto/credit.dto.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';
import {entitlement} from '../agent/entitlement.js';

@Injectable()
export class CreditsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly subscriptionsService: SubscriptionsService,
  ) {}

  async getCredits(userId: string) {
    try {
      const sub = await this.subscriptionsService.getSubscription(userId);
      return {
        remainingJobCredits: sub.remainingJobCredits || 0,
        remainingAiCredits: sub.remainingAiCredits || 0,
        remainingResumeCredits: sub.remainingResumeCredits || 0,
        remainingAtsCredits: sub.remainingAtsCredits || 0,
      };
    } catch (e) {
      return { remainingJobCredits: 0, remainingAiCredits: 0, remainingResumeCredits: 0, remainingAtsCredits: 0 };
    }
  }

  async getHistory(userId: string) {
    return this.prisma.creditTransaction.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
  }

  async deductCredits(dto: DeductCreditsDto) {
    // Legacy credits must be tied to the exact verified paid subscription,
    // never an expired, trial, manually assigned, or unrelated credit record.
    const model=(this.subscriptionsService as any).subscriptionModel;
    const access=await entitlement(model.db,dto.userId);
    if(!access.allowed||!access.subscriptionId||!Number.isSafeInteger(dto.amount)||dto.amount<=0)throw new BadRequestException('Verified paid entitlement and positive integer credits required');
    const sub=await model.findOne({id:access.subscriptionId,userId:dto.userId,status:'ACTIVE',expiresAt:{$gt:new Date()}}).lean();
    if(!sub)throw new BadRequestException('No current verified subscription found');

    const featureMap: Record<string, string> = {
      resumeCredits: 'remainingResumeCredits',
      atsCredits: 'remainingAtsCredits',
      aiCredits: 'remainingAiCredits',
      jobCredits: 'remainingJobCredits',
    };

    const dbField = featureMap[dto.feature];
    if(!dbField)throw new BadRequestException('Unknown credit feature');
    const currentBalance = (sub as any)[dbField] ?? 0;
    if (currentBalance < dto.amount) throw new BadRequestException(`Insufficient ${dto.feature} credits`);

    const update=await model.updateOne({_id:sub._id,id:access.subscriptionId,userId:dto.userId,status:'ACTIVE',expiresAt:{$gt:new Date()},[dbField]:{$gte:dto.amount}},{$inc:{[dbField]:-dto.amount}});
    if(update.modifiedCount!==1)throw new BadRequestException('Credit allowance or entitlement changed');

    await this.prisma.creditTransaction.create({
      data: { userId: dto.userId, feature: dto.feature, creditsBefore: currentBalance, creditsUsed: dto.amount, creditsAfter: currentBalance - dto.amount, reason: dto.reason },
    });

    return { success: true };
  }

  async addCredits(dto: AddCreditsDto) {
    const sub = await (this.subscriptionsService as any).subscriptionModel.findOne({ userId: dto.userId, status: { $in: ['ACTIVE', 'TRIAL'] } }).sort({ createdAt: -1 }).lean();
    if (!sub) throw new BadRequestException('No active subscription found');
    const featureMap: Record<string, string> = {
      resumeCredits: 'remainingResumeCredits',
      atsCredits: 'remainingAtsCredits',
      aiCredits: 'remainingAiCredits',
      jobCredits: 'remainingJobCredits',
    };
    const dbField = featureMap[dto.feature];
    const currentBalance = (sub as any)[dbField] ?? 0;

    await (this.subscriptionsService as any).subscriptionModel.findByIdAndUpdate(sub._id, { $inc: { [dbField]: dto.amount } });

    await this.prisma.creditTransaction.create({ data: { userId: dto.userId, feature: dto.feature, creditsBefore: currentBalance, creditsUsed: -dto.amount, creditsAfter: currentBalance + dto.amount, reason: dto.reason } });

    return { success: true };
  }
}
