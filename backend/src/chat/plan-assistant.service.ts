import { Injectable, ForbiddenException, Logger } from '@nestjs/common';
import { AgentService } from '../agent/agent.module.js';
import { GroqAiAdapter } from '../ai/adapters/groq-ai.adapter.js';
import { accessView, answer, lastUserMessage } from './plan-assistant.js';
import {
  SAFE_USER_PROJECTION,
  askGroqAssistant,
  buildUserContext,
} from './groq-assistant.js';

@Injectable()
export class PlanAssistantService {
  private readonly logger = new Logger(PlanAssistantService.name);

  constructor(
    private readonly agent: AgentService,
    private readonly groq: GroqAiAdapter,
  ) {}

  private candidate(user: { id: string; role: string }) {
    if (user?.role !== 'USER' || !user.id) {
      throw new ForbiddenException('Candidate account required.');
    }
    return user.id;
  }

  async access(user: { id: string; role: string }) {
    const id = this.candidate(user);
    return accessView(await this.agent.getEntitlement(id), true);
  }

  async publicReply(body: any) {
    const text = lastUserMessage(body);
    const view = accessView(null, false);
    const fallback = answer(text, view);
    return askGroqAssistant({
      groq: this.groq,
      question: text,
      body,
      view,
      userContext: null,
      fallback,
      logger: this.logger,
    });
  }

  async reply(user: { id: string; role: string }, body: any) {
    const id = this.candidate(user);
    const text = lastUserMessage(body);
    const access = await this.agent.getEntitlement(id);
    const view = accessView(access, true);

    let progress: any = null;
    let control: any = null;
    let agentState: any = null;
    let userDoc: any = null;
    let savedJobs: any = null;

    const db = this.agent.connection;
    const [cfgRes, stateRes, userRes, savedRes] = await Promise.allSettled([
      this.agent.getControl(),
      this.agent.get(id),
      db
        ? db
            .collection('users')
            .findOne(
              { _id: id, role: 'USER' },
              { projection: SAFE_USER_PROJECTION },
            )
        : Promise.resolve(null),
      db
        ? Promise.all([
            db
              .collection('candidate_saved_jobs')
              .find({ userId: id }, { projection: { _id: 0, userId: 0 } })
              .sort({ updatedAt: -1, savedAt: -1 })
              .limit(8)
              .toArray(),
            db.collection('candidate_saved_jobs').countDocuments({ userId: id }),
          ]).then(([items, total]) => ({ items, total }))
        : Promise.resolve(null),
    ]);

    if (cfgRes.status === 'fulfilled' && cfgRes.value) {
      const cfg = cfgRes.value;
      control = {
        paused: cfg.paused,
        dryRun: cfg.dryRun,
        ready: cfg.liveAllowed && !cfg.dryRun && !cfg.paused,
      };
    }
    if (stateRes.status === 'fulfilled' && stateRes.value) {
      agentState = stateRes.value;
      const usage = agentState.workflow?.usage;
      if (access.allowed && usage) {
        progress = {
          prepared: agentState.todayPrepared,
          attempted: usage.monthlyAttempted,
          verified: usage.monthlyVerified,
          remaining: Math.max(
            0,
            usage.monthlyLimit - usage.monthlyAttempted - usage.monthlyReserved,
          ),
          period: access.billingPeriod === 'DAY' ? '24-hour pass' : 'month',
        };
      } else if (agentState.lastDayPass) {
        progress = {
          prepared: agentState.lastDayPass.prepared,
          attempted: agentState.lastDayPass.attempted,
          verified: agentState.lastDayPass.verified,
          period: 'last 24-hour pass',
        };
      }
    }
    if (userRes.status === 'fulfilled') userDoc = userRes.value;
    if (savedRes.status === 'fulfilled') savedJobs = savedRes.value;

    const fallback = answer(text, view, progress, control);
    const userContext = buildUserContext(
      userDoc,
      agentState,
      savedJobs,
      access,
      control,
    );

    return askGroqAssistant({
      groq: this.groq,
      question: text,
      body,
      view,
      userContext,
      fallback,
      logger: this.logger,
    });
  }
}
