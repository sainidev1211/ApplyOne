import { Injectable, NotFoundException, BadRequestException, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CreatePlanDto, UpdatePlanDto } from './dto/plan.dto.js';
import { Plan, PlanDocument } from './schemas/plan.schema.js';
import { PrismaService } from '../database/prisma.service.js';
import { gatewayMode } from '../payments/live-checkout.js';
import { amountForPlan } from '../payments/test-checkout.js';

const DEFAULT_PUBLIC_PLANS = ['professional','premium','elite'].map((id,index)=>({
  id,slug:id,name:id.charAt(0).toUpperCase()+id.slice(1),description:'Proposed monthly package; checkout and paid entitlements are not enabled.',monthlyPrice:[299,399,499][index],currency:'INR',jobCredits:0,aiCredits:0,resumeCredits:0,atsCredits:0,features:['Private workspace','Role and skill matching','Reviewable application queue','Verified receipt history',`Planned daily preparation allowance: ${[3,5,10][index]}`],status:'INACTIVE',displayOrder:index+1,
}));

@Injectable()
export class PlansService implements OnModuleInit {
  private readonly logger = new Logger(PlansService.name);
  private cachedPublicPlans: any[] | null = null;
  private cacheTimestamp = 0;
  private readonly CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes in-memory cache
  private isSeeded = false;

  constructor(
    @InjectModel(Plan.name) private planModel: Model<PlanDocument>,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit() {
    // Seed in the background without blocking server startup
    this.ensureSeeded().catch((err) => {
      this.logger.warn('Background seed notice:', err?.message || err);
    });
  }

  private async ensureSeeded() {
    if (this.isSeeded || !gatewayMode()) return;
    try {
      // Upsert default plans
      for (const plan of DEFAULT_PUBLIC_PLANS) {
        await this.planModel.findOneAndUpdate(
          { id: plan.id },
          { $setOnInsert: { ...plan } },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        );
      }

      const count = await this.planModel.countDocuments();
      if (count <= DEFAULT_PUBLIC_PLANS.length) {
        try {
          const pgPlans = await Promise.race([
            this.prisma.subscriptionPlan.findMany(),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Postgres seed timeout')), 2000)),
          ]);
          for (const p of pgPlans || []) {
            const exists = await this.planModel.findOne({ id: p.id }).lean();
            if (exists) continue;
            await this.planModel.create({
              id: p.id,
              slug: p.slug,
              name: p.name,
              description: p.description as any,
              monthlyPrice: Number(p.monthlyPrice),
              yearlyPrice: p.yearlyPrice ? Number(p.yearlyPrice) : undefined,
              currency: p.currency,
              jobCredits: p.jobCredits,
              aiCredits: p.aiCredits,
              resumeCredits: p.resumeCredits,
              atsCredits: p.atsCredits,
              features: p.features as any,
              status: p.status,
              displayOrder: p.displayOrder,
            } as any);
          }
        } catch (e: any) {
          // Non-blocking postgres seed fallback
        }
      }
      this.isSeeded = true;
    } catch (e: any) {
      this.logger.warn('Plan seeding fallback triggered:', e?.message || e);
    }
  }

  private invalidateCache() {
    this.cachedPublicPlans = null;
    this.cacheTimestamp = 0;
  }

  async getPublicPlans(): Promise<any[]> {
    if (!gatewayMode()) return DEFAULT_PUBLIC_PLANS.map(p=>({...p,preview:true,dailyPriceApprox:Number((p.monthlyPrice/30).toFixed(2))}));
    const now = Date.now();
    if (this.cachedPublicPlans && (now - this.cacheTimestamp < this.CACHE_TTL_MS)) {
      return this.cachedPublicPlans;
    }

    try {
      const plans = (await this.planModel.find({ status: 'ACTIVE' }).sort({ displayOrder: 1 }).lean()).filter(p => amountForPlan(p) !== null);
      if (plans && plans.length > 0) {
        this.cachedPublicPlans = plans;
        this.cacheTimestamp = now;
        return plans;
      }
    } catch (error: any) {
      this.logger.warn('Failed to query Mongo plans, falling back immediately:', error?.message || error);
    }

    // Immediate zero-latency fallback
    return DEFAULT_PUBLIC_PLANS.map(p=>({...p,preview:true,dailyPriceApprox:Number((p.monthlyPrice/30).toFixed(2))}));
  }

  async getAllPlans() {
    await this.ensureSeeded();
    return this.planModel.find().sort({ displayOrder: 1 }).lean();
  }

  async getPlanById(id: string) {
    const plan = await this.planModel.findOne({ id }).lean();
    if (!plan) {
      const defaultPlan = DEFAULT_PUBLIC_PLANS.find((p) => p.id === id);
      if (defaultPlan) return defaultPlan;
      throw new NotFoundException('Plan not found');
    }
    return plan;
  }

  async createPlan(dto: CreatePlanDto) {
    const existing = await this.planModel.findOne({ slug: dto.slug }).lean();
    if (existing) throw new BadRequestException('Plan with this slug already exists');
    const created = await this.planModel.create(dto as any);
    this.invalidateCache();
    return created;
  }

  async updatePlan(id: string, dto: Partial<UpdatePlanDto>) {
    await this.getPlanById(id);
    const updated = await this.planModel.findOneAndUpdate({ id }, dto, { new: true }).lean();
    this.invalidateCache();
    return updated;
  }

  async togglePlanStatus(id: string, status: string) {
    await this.getPlanById(id);
    const updated = await this.planModel.findOneAndUpdate({ id }, { status }, { new: true }).lean();
    this.invalidateCache();
    return updated;
  }

  async getPlanComparison() {
    const plans = await this.getPublicPlans();
    return {
      features: plans.map((p: any) => p.features),
      limits: plans.map((p: any) => ({
        name: p.name,
        aiCredits: p.aiCredits,
        resumeCredits: p.resumeCredits,
        jobCredits: p.jobCredits,
        atsCredits: p.atsCredits,
        maxApplications: p.maxApplications,
      })),
      pricing: plans.map((p: any) => ({ name: p.name, monthly: p.monthlyPrice, yearly: p.yearlyPrice })),
    };
  }
}
