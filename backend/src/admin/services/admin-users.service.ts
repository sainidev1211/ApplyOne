import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { User, UserDocument } from '../../users/schemas/user.schema.js';
import { Payment, PaymentDocument } from '../../payments/schemas/payment.schema.js';
import {
  Subscription,
  SubscriptionDocument,
} from '../../subscriptions/schemas/subscription.schema.js';
import { Plan, PlanDocument } from '../../plans/schemas/plan.schema.js';
import { PaginationQueryDto } from '../../users/dto/pagination-query.dto.js';
import { randomUUID } from 'crypto';
import { entitlement } from '../../agent/entitlement.js';
import { UpdateUserDashboardDto } from '../dto/update-dashboard-metrics.dto.js';
import {
  isProtectedAdminAccount,
  PROTECTED_ADMIN_EMAIL,
} from '../../auth/constants/protected-admin.js';

@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,

    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,

    @InjectModel(Subscription.name)
    private readonly subscriptionModel: Model<SubscriptionDocument>,

    @InjectModel(Plan.name)
    private readonly planModel: Model<PlanDocument>,
  ) {}

  private assertNotProtectedAdmin(user: Pick<User, 'email'>): void {
    if (isProtectedAdminAccount(user)) {
      throw new ForbiddenException(
        'The ApplyOne Executive Admin account is protected from candidate management actions.',
      );
    }
  }

  private async getBillingSnapshot(userIds: string[]) {
    const uniqueIds = [
      ...new Set(userIds.filter(Boolean).map((id) => String(id))),
    ];

    if (!uniqueIds.length) {
      return new Map();
    }

    const subscriptions = await this.subscriptionModel
      .find({ userId: { $in: uniqueIds } })
      .sort({ startDate: -1, createdAt: -1 })
      .lean()
      .exec();

    const payments = await this.paymentModel
      .find({ userId: { $in: uniqueIds } })
      .sort({ paidAt: -1, createdAt: -1 })
      .lean()
      .exec();

    const planIds = [
      ...new Set(
        (subscriptions || [])
          .map((item: any) => item.planId)
          .filter(Boolean),
      ),
    ];

    const plans = await this.planModel
      .find({ id: { $in: planIds } })
      .lean()
      .exec();

    const planMap = new Map(
      (plans || []).map((plan: any) => [String(plan.id), plan]),
    );

    const subMap = new Map();
    const paymentMap = new Map();

    for (const sub of subscriptions || []) {
      const key = String(sub.userId);

      if (!subMap.has(key)) {
        subMap.set(key, sub);
      }
    }

    for (const payment of payments || []) {
      const key = String(payment.userId);

      if (!paymentMap.has(key)) {
        paymentMap.set(key, payment);
      }
    }

    const snapshot = new Map();
    await Promise.all(uniqueIds.map(async userId=>{
      const access=await entitlement(this.userModel.db,userId), purchased=await entitlement(this.userModel.db,userId,new Date(),{ignoreServiceTier:true});
      const subscription=purchased.subscriptionId?subscriptions.find(s=>s.id===purchased.subscriptionId)||null:subMap.get(userId)||null;
      const payment=subscription?payments.find(p=>p.subscriptionId===subscription.id&&p.status==='SUCCESS'&&p.testMode===false)||paymentMap.get(userId)||null:paymentMap.get(userId)||null;
      const plan=subscription?planMap.get(String(subscription.planId)):null;
      const pretty=(slug?:string)=>slug?slug[0].toUpperCase()+slug.slice(1):'Free';
      snapshot.set(userId,{
        entitlement:access,purchasedEntitlement:purchased,
        subscriptionInfo:{id:subscription?.id||null,planName:access.allowed?pretty(access.planSlug):'Free',purchasedPlanName:purchased.allowed?pretty(purchased.planSlug):null,recordedPlanName:plan?.name||null,startDate:subscription?.startDate||null,expiresAt:subscription?.expiresAt||null,billingPeriod:subscription?.billingPeriod||'MONTH',status:access.allowed?'ACTIVE_PAID':purchased.allowed?'RESTRICTED':subscription?.status==='ACTIVE'?'UNVERIFIED_OR_EXPIRED':subscription?.status||'FREE',autoRenew:false,amount:payment?.amount??null,currency:payment?.currency||'INR'},
        paymentInfo:{status:payment?.status||'NO_PAYMENT',amount:payment?.amount??null,currency:payment?.currency||'INR',testMode:payment?.testMode===true,paymentId:payment?.razorpayPaymentId||payment?.id||null,gatewayOrderId:payment?.razorpayOrderId||null,paidAt:payment?.paidAt||null,method:payment?.razorpayPaymentId?'RAZORPAY':'DB'}
      });
    }));

    return snapshot;
  }

  async findAll(
    query: PaginationQueryDto & {
      accountType?: string;
      hasResume?: string;
    },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(
      1,
      Math.min(100, Number(query.limit) || 20),
    );

    const skip = (page - 1) * limit;

    const filter: Record<string, any> = {role:'USER'};

    if (query.search?.trim()) {
      const searchRegex = new RegExp(query.search.trim().slice(0,100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

      filter.$or = [
        { email: searchRegex },
        { fullName: searchRegex },
        { phone: searchRegex },
        { companyName: searchRegex },
      ];
    }

    if (query.accountType && query.accountType !== 'ALL') {
      filter.accountType = query.accountType.toUpperCase();
    }

    if (query.hasResume === 'true') {
      filter.$and = [...(filter.$and || []), {$or:[
        {
          resumeFileName: {
            $exists: true,
            $ne: '',
          },
        },
        {
          'resumes.0': {
            $exists: true,
          },
        },
      ]}];
    }

    const [items, total] = await Promise.all([
      this.userModel
        .find(filter)
        .select('_id email fullName phone accountType role hasExperience companyName roleDetails employmentTypes expectedPackageFullTime lastMonthlyPackage resumeFileName resumes.id resumes.fileName resumes.status isActive isVerified dashboardData.recommendedPlan createdAt updatedAt lastLoginAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),

      this.userModel.countDocuments(filter).exec(),
    ]);

    const billingSnapshot = await this.getBillingSnapshot(
      items.map((u: any) => String(u._id || u.email)),
    );

    const formattedItems = items.map((u: any) => {
      const billing =
        billingSnapshot.get(String(u._id || u.email)) || {
          subscriptionInfo: {
            planName: u.dashboardData?.currentPlan || 'Free',
            startDate: null,
            expiresAt: null,
            status: 'TRIAL',
            autoRenew: true,
            amount: null,
            currency: 'INR',
          },

          paymentInfo: {
            status: 'NO_PAYMENT',
            amount: null,
            currency: 'INR',
            paymentId: null,
            gatewayOrderId: null,
            paidAt: null,
            method: 'DB',
          },
        };

      return {
        id: u._id || u.email,
        email: u.email,
        fullName: u.fullName,
        phone: u.phone || null,
        accountType: u.accountType || 'STUDENT',
        role: u.role || 'USER',

        hasExperience: u.hasExperience ?? false,

        companyName: u.companyName || null,
        roleDetails: u.roleDetails || null,

        employmentTypes: u.employmentTypes || [],

        expectedPackageFullTime:
          u.expectedPackageFullTime || null,

        lastMonthlyPackage:
          u.lastMonthlyPackage || null,

        resumeFileName:
          u.resumeFileName ||
          (u.resumes?.[0]?.fileName ?? null),

        resumePath:
          u.resumePath ||
          (u.resumes?.[0]?.storagePath ?? null),

        resumesCount:
          u.resumes?.length ||
          (u.resumeFileName ? 1 : 0),

        isActive: u.isActive ?? true,
        isVerified: u.isVerified ?? false,

        dashboardData:{recommendedPlan:u.dashboardData?.recommendedPlan||null,currentPlan:billing.subscriptionInfo.planName},
        entitlement:billing.entitlement,purchasedEntitlement:billing.purchasedEntitlement,

        notificationCount:
          u.notifications?.length || 0,

        subscriptionInfo: billing.subscriptionInfo,

        paymentInfo: billing.paymentInfo,

        notificationsCount:
          u.notifications?.length || 0,

        createdAt: u.createdAt,
        updatedAt: u.updatedAt,

        lastLoginAt: u.lastLoginAt || null,
      };
    });

    return {
      items: formattedItems,

      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async findOne(id: string) {
    const user = await this.userModel
      .findById(id)
      .select('-passwordHash -resetPasswordTokenHash -resetPasswordExpiresAt -googleId -authVersion -resumes.fileData -resumes.extractedText')
      .lean()
      .exec();

    if (!user) {
      throw new NotFoundException(
        `User with ID or email "${id}" not found`,
      );
    }

    const billingSnapshot = await this.getBillingSnapshot([
      String(user._id || user.email),
    ]);

    const billing =
      billingSnapshot.get(String(user._id || user.email)) || {
        subscriptionInfo: {
          planName: user.dashboardData?.currentPlan || 'Free',
          startDate: null,
          expiresAt: null,
          status: 'TRIAL',
          autoRenew: true,
          amount: null,
          currency: 'INR',
        },

        paymentInfo: {
          status: 'NO_PAYMENT',
          amount: null,
          currency: 'INR',
          paymentId: null,
          gatewayOrderId: null,
          paidAt: null,
          method: 'DB',
        },
      };

    const [billingHistory,adminEvents]=await Promise.all([this.paymentModel.find({userId:id}).sort({createdAt:-1}).limit(30).select("id planId billingPeriod amount currency status testMode paidAt verifiedAt createdAt").lean().exec(),this.userModel.db.collection("admin_candidate_audit").find({userId:id},{projection:{_id:0,action:1,details:1,createdAt:1,actorId:1}}).sort({createdAt:-1}).limit(25).toArray()]);
    return {
      id: user._id || user.email,
      billingHistory,adminEvents,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone || null,
      accountType: user.accountType || 'STUDENT',
      role: user.role || 'USER',

      hasExperience: user.hasExperience ?? false,

      companyName: user.companyName || null,
      roleDetails: user.roleDetails || null,

      employmentTypes: user.employmentTypes || [],

      expectedPackageFullTime:
        user.expectedPackageFullTime || null,

      expectedPackagePartTime:
        user.expectedPackagePartTime || null,

      expectedPackageInternship:
        user.expectedPackageInternship || null,

      lastMonthlyPackage:
        user.lastMonthlyPackage || null,

      bio: user.bio || null,

      linkedinUrl: user.linkedinUrl || null,
      githubUrl: user.githubUrl || null,
      portfolioUrl: user.portfolioUrl || null,
      education:user.education||null,qualifications:user.qualifications||null,skills:user.skills||[],currentCompany:user.currentCompany||null,currentPosition:user.currentPosition||null,experienceYears:user.experienceYears??null,country:user.country||null,city:user.city||null,timezone:user.timezone||null,noticePeriodDays:user.noticePeriodDays??null,workAuthorization:user.workAuthorization||null,profileCompleted:user.profileCompleted===true,

      resumeFileName:
        user.resumeFileName || null,

      resumePath:
        user.resumePath || null,

      resumes: (user.resumes || []).map((r: any) => ({
        id: r.id,

        fileName: r.fileName,

        storagePath:
          r.storagePath || 'database',

        fileSize: r.fileSize,

        mimeType: r.mimeType,

        version: r.version,

        isDefault: r.isDefault,

        status: r.status,

        atsAnalysis:
          r.atsAnalysis || null,

        publicUrl: `/admin/users/${user._id || user.email}/resume/download`,

        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),

      preferences:
        user.preferences || {},

      dashboardData:{currentPlan:billing.subscriptionInfo.planName,recommendedPlan:user.dashboardData?.recommendedPlan||null,adminMessage:user.dashboardData?.adminMessage||''},

      notifications:
        user.notifications || [],

      entitlement:billing.entitlement,purchasedEntitlement:billing.purchasedEntitlement,
      subscriptionInfo:
        billing.subscriptionInfo,

      paymentInfo:
        billing.paymentInfo,

      adminNotes:
        user.adminNotes || '',

      isActive:
        user.isActive ?? true,

      isVerified:
        user.isVerified ?? false,

      createdAt:
        (user as any).createdAt,

      updatedAt:
        (user as any).updatedAt,

      lastLoginAt:
        user.lastLoginAt || null,
    };
  }

  // ──────────────────────────────────────────────────────────────────────────
  // RESUME DOWNLOAD
  // ──────────────────────────────────────────────────────────────────────────

  async getResumeDownload(
    userId: string,
    resumeId?: string,
  ) {
    const user = await this.userModel
      .findById(userId).select("email role resumes")
      .exec();

    if (!user) {
      throw new NotFoundException(
        `User "${userId}" not found`,
      );
    }

    const resumes: any[] =
      user.resumes || [];

    let resume = resumeId
      ? resumes.find(
          (r: any) => r.id === resumeId,
        )
      : null;

    if(resumeId&&!resume)throw new NotFoundException('Requested résumé was not found.');
    if (!resume) {
      resume =
        resumes.find(
          (r: any) => r.isDefault&&r.status==='ACTIVE',
        ) ||
        resumes.find((r:any)=>r.status==='ACTIVE');
    }

    if (!resume) {
      throw new NotFoundException(
        'Candidate has no uploaded resume',
      );
    }

    this.assertNotProtectedAdmin(user);
    if(user.role!=='USER'||resume.status!=='ACTIVE')throw new NotFoundException('Active candidate résumé unavailable.');
    const buffer =
      this._extractResumeBuffer(resume);

    if (buffer && buffer.length > 0) {
      const mime=String(resume.mimeType||'application/octet-stream');
      if(mime==='application/pdf'&&!buffer.subarray(0,5).equals(Buffer.from('%PDF-')))throw new BadRequestException('Stored PDF content is invalid.');
      return {resume,buffer,filePath:null};
    }

    throw new NotFoundException(
      'Resume file data is not available in the database. The user needs to re-upload their resume.',
    );
  }

  /**
   * Extract the actual Node.js Buffer from MongoDB/Mongoose
   * resume fileData.
   *
   * Supported formats:
   *
   * 1. Node.js Buffer
   * 2. BSON Binary containing Uint8Array
   * 3. BSON Binary containing ArrayBuffer
   * 4. JSON Buffer format
   * 5. Direct Uint8Array
   * 6. Direct ArrayBuffer
   * 7. String fallback
   */
  private _extractResumeBuffer(
    resume: any,
  ): Buffer | null {
    const raw: any =
      resume?.fileData;

    if (!raw) {
      return null;
    }

    // 1. Already a Node.js Buffer.
    if (Buffer.isBuffer(raw)) {
      return raw;
    }

    // 2. BSON Binary containing Uint8Array.
    if (
      raw.buffer instanceof Uint8Array
    ) {
      return Buffer.from(raw.buffer);
    }

    // 3. BSON Binary containing ArrayBuffer.
    //
    // Convert ArrayBuffer -> Uint8Array -> Buffer.
    // This avoids the TS2769 Buffer.from overload issue.
    if (
      raw.buffer instanceof ArrayBuffer
    ) {
      const uint8 =
        new Uint8Array(raw.buffer);

      return Buffer.from(uint8);
    }

    // 4. JSON serialized Buffer:
    //
    // {
    //   type: 'Buffer',
    //   data: [...]
    // }
    if (
      raw.data &&
      Array.isArray(raw.data)
    ) {
      return Buffer.from(raw.data);
    }

    // 5. Direct Uint8Array.
    if (
      raw instanceof Uint8Array
    ) {
      return Buffer.from(raw);
    }

    // 6. Direct ArrayBuffer.
    if (
      raw instanceof ArrayBuffer
    ) {
      const uint8 =
        new Uint8Array(raw);

      return Buffer.from(uint8);
    }

    // 7. String fallback.
    if (
      typeof raw === 'string'
    ) {
      return Buffer.from(
        raw,
        'binary',
      );
    }

    return null;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // UPDATE USER
  // ──────────────────────────────────────────────────────────────────────────

  async updateUser(
    id: string,
    data: Record<string, any>,
  ) {
    const user =
      await this.userModel
        .findById(id)
        .exec();

    if (!user) {
      throw new NotFoundException(
        `User with ID "${id}" not found`,
      );
    }

    this.assertNotProtectedAdmin(user);
    if(user.role!=='USER')throw new ForbiddenException('Protected non-candidate account.');
    if(data.role!==undefined&&data.role!=='USER')throw new ForbiddenException('Candidate role cannot be elevated here.');
    if(data.email!==undefined&&data.email!==user.email)throw new BadRequestException('Account email changes require a verified identity workflow.');
    if(data.newPassword)throw new BadRequestException('Use the account password reset process.');
    if(data.isVerified!==undefined&&data.isVerified!==user.isVerified)throw new BadRequestException('Email verification cannot be assigned manually.');
    if(data.isActive!==undefined&&typeof data.isActive!=='boolean')throw new BadRequestException('Invalid account state.');
    for(const key of ['education','qualifications','currentCompany','currentPosition','country','city','timezone','workAuthorization']){
      if(data[key]!==undefined){if(typeof data[key]!=='string'||data[key].length>300)throw new BadRequestException('Invalid '+key);(user as any)[key]=data[key].trim()||undefined;}
    }
    if(data.skills!==undefined){if(!Array.isArray(data.skills)||data.skills.length>100||data.skills.some((x:any)=>typeof x!=='string'||x.length>100))throw new BadRequestException('Invalid skills');user.skills=data.skills;}
    for(const key of ['experienceYears','noticePeriodDays']){
      if(data[key]!==undefined){if(!Number.isFinite(data[key])||data[key]<0||data[key]>(key==='experienceYears'?80:365))throw new BadRequestException('Invalid '+key);(user as any)[key]=data[key];}
    }
    if(data.isActive!==undefined&&data.isActive!==user.isActive)user.authVersion=(user.authVersion??0)+1;
    if (data.fullName !== undefined) {
      user.fullName =
        data.fullName.trim();
    }

    if (data.phone !== undefined) {
      user.phone =
        data.phone?.trim() ||
        undefined;
    }

    if (data.accountType !== undefined) {if(!['STUDENT','FRESHER','PROFESSIONAL'].includes(data.accountType))throw new BadRequestException('Invalid account type');user.accountType=data.accountType;}

    if (data.role !== undefined) {
      user.role =
        data.role;
    }

    if (data.hasExperience !== undefined) {
      user.hasExperience =
        Boolean(data.hasExperience);
    }

    if (data.companyName !== undefined) {
      user.companyName =
        data.companyName?.trim() ||
        undefined;
    }

    if (data.roleDetails !== undefined) {
      user.roleDetails =
        data.roleDetails?.trim() ||
        undefined;
    }

    if (data.employmentTypes !== undefined) {if(!Array.isArray(data.employmentTypes)||data.employmentTypes.some((t:any)=>!['FULL_TIME','PART_TIME','INTERNSHIP','CONTRACT','FREELANCE'].includes(t)))throw new BadRequestException('Invalid employment preference.');user.employmentTypes=data.employmentTypes;}

    if (
      data.expectedPackageFullTime !==
      undefined
    ) {
      user.expectedPackageFullTime =
        data.expectedPackageFullTime;
    }

    if (
      data.expectedPackagePartTime !==
      undefined
    ) {
      user.expectedPackagePartTime =
        data.expectedPackagePartTime;
    }

    if (
      data.expectedPackageInternship !==
      undefined
    ) {
      user.expectedPackageInternship =
        data.expectedPackageInternship;
    }

    if (
      data.lastMonthlyPackage !==
      undefined
    ) {
      user.lastMonthlyPackage =
        data.lastMonthlyPackage;
    }

    if (data.isActive !== undefined) {
      user.isActive =
        Boolean(data.isActive);
    }

    if (data.isVerified !== undefined) {
      user.isVerified =
        Boolean(data.isVerified);
    }

    if (data.adminNotes !== undefined) {
      user.adminNotes =
        data.adminNotes;
    }

    if (data.bio !== undefined) {
      user.bio =
        data.bio;
    }

    if (data.linkedinUrl !== undefined) {
      user.linkedinUrl =
        data.linkedinUrl;
    }

    if (data.githubUrl !== undefined) {
      user.githubUrl =
        data.githubUrl;
    }

    if (data.portfolioUrl !== undefined) {
      user.portfolioUrl =
        data.portfolioUrl;
    }

    if (
      data.newPassword &&
      data.newPassword.length >= 8
    ) {
      if (Buffer.byteLength(data.newPassword)>72 || !/[A-Z]/.test(data.newPassword) || !/[a-z]/.test(data.newPassword) || !/\d/.test(data.newPassword)) throw new BadRequestException('Password must include uppercase, lowercase and a number, at most 72 bytes.');
      user.passwordHash = await bcrypt.hash(data.newPassword, 12);
      user.authVersion = (user.authVersion ?? 0) + 1;
      user.resetPasswordTokenHash = undefined; user.resetPasswordExpiresAt = undefined;
    }

    await user.save();

    this.logger.log(
      `Admin updated user ${id}`,
    );

    return this.findOne(id);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // UPDATE DASHBOARD
  // ──────────────────────────────────────────────────────────────────────────

  async recordAdminEvent(actorId:string|undefined,userId:string,action:string,details:Record<string,unknown>={}){
    if(!actorId)throw new ForbiddenException('Administrator identity required.');
    await this.userModel.db.collection('admin_candidate_audit').insertOne({actorId,userId,action,details,createdAt:new Date()});
  }

  async changeServicePlan(id:string,body:{plan?:string;reason?:string},actorId:string){
    const target=String(body?.plan||'').toLowerCase(), tiers=['free','professional','premium','elite'];
    if(!tiers.includes(target)||typeof body.reason!=='string'||!body.reason.trim()||body.reason.length>400)throw new BadRequestException('Choose a valid plan and enter the reason.');
    const user=await this.userModel.findById(id).select('email role dashboardData').exec();
    if(!user)throw new NotFoundException('Candidate not found');
    this.assertNotProtectedAdmin(user);if(user.role!=='USER')throw new ForbiddenException('Only candidate plans may be changed.');
    const purchased=await entitlement(this.userModel.db,id,new Date(),{ignoreServiceTier:true});
    if(purchased.reason==='ENTITLEMENT_UNAVAILABLE')throw new BadRequestException('Payment entitlement could not be verified.');
    // A higher level is a recommendation for a future purchase, not an activation.
    const canRestrict=purchased.allowed&&purchased.subscriptionId&&tiers.indexOf(target)<=tiers.indexOf(purchased.planSlug);
    await this.recordAdminEvent(actorId,id,'PLAN_SELECTION_REQUESTED',{requested:target,purchased:purchased.planSlug||'free',mode:canRestrict?'SERVICE_RESTRICTION':'RECOMMENDATION',reason:body.reason.trim()});
    if(canRestrict){
      const changed=await this.subscriptionModel.updateOne({id:purchased.subscriptionId,userId:id,status:'ACTIVE',expiresAt:{$gt:new Date()}},{$set:{serviceTier:target,autoRenew:false}});
      if(changed.matchedCount!==1)throw new BadRequestException('Purchased access changed; refresh and retry.');
    }
    await this.userModel.updateOne({_id:id as any,role:'USER'},{$set:{'dashboardData.recommendedPlan':target,'dashboardData.updatedAt':new Date()}});
    await this.recordAdminEvent(actorId,id,'PLAN_SELECTION_SAVED',{requested:target,mode:canRestrict?'SERVICE_RESTRICTION':'RECOMMENDATION'});
    return {message:canRestrict?'Service tier updated within the paid allowance. Payment unchanged.':'Plan recommendation saved. A new verified payment is required to activate a higher plan.',user:await this.findOne(id)};
  }
  async updateUserDashboard(id:string,dashboardData:UpdateUserDashboardDto,actorId?:string){
    const user=await this.userModel.findById(id).select('email role').exec();
    if(!user)throw new NotFoundException('Candidate not found');this.assertNotProtectedAdmin(user);if(user.role!=='USER')throw new ForbiddenException('Candidate account required.');
    // Never synthesize receipts, credits, payment or job counts from an admin form.
    if(Object.keys(dashboardData||{}).some(k=>k!=='adminMessage'))throw new BadRequestException('Plan changes use verified service controls. Application totals and allowances are derived from real records.');
    const message=String(dashboardData.adminMessage||'').trim().slice(0,1000);
    await this.recordAdminEvent(actorId,id,'DASHBOARD_MESSAGE_UPDATED');
    await this.userModel.updateOne({_id:id as any,role:'USER'},{$set:{'dashboardData.adminMessage':message,'dashboardData.updatedAt':new Date()}});
    return {success:true,message:'Dashboard announcement saved',dashboardData:{adminMessage:message}};
  }

  // ──────────────────────────────────────────────────────────────────────────
  // NOTIFICATIONS
  // ──────────────────────────────────────────────────────────────────────────

  async sendUserNotification(
    userId: string,
    notification: {
      title: string;
      message: string;
      type?: string;
      link?: string;
    },
  ) {
    const user =
      await this.userModel
        .findById(userId)
        .exec();

    if (!user) {
      throw new NotFoundException(
        `User with ID "${userId}" not found`,
      );
    }

    this.assertNotProtectedAdmin(user);

    const newNotification = {
      id: randomUUID(),
      title: notification.title,
      message: notification.message,
      type:
        notification.type ||
        'INFO',
      link:
        notification.link ||
        null,
      read: false,
      createdAt: new Date(),
    };

    if (!user.notifications) {
      user.notifications = [];
    }

    user.notifications.unshift(
      newNotification,
    );

    await user.save();

    this.logger.log(
      `Sent notification to user ${userId}: "${notification.title}"`,
    );

    return {
      success: true,
      notification:
        newNotification,
    };
  }

  async broadcastNotification(
    notification: {
      title: string;
      message: string;
      type?: string;
      link?: string;
    },
  ) {
    const newNotification = {
      id: randomUUID(),
      title: notification.title,
      message: notification.message,
      type:
        notification.type ||
        'ANNOUNCEMENT',
      link:
        notification.link ||
        null,
      read: false,
      createdAt: new Date(),
    };

    const users =
      await this.userModel
        .find({
          isActive: true,
          email: {
            $ne: PROTECTED_ADMIN_EMAIL,
          },
        })
        .exec();

    for (const user of users) {
      user.notifications =
        user.notifications || [];

      user.notifications.unshift(
        newNotification,
      );

      await user.save();
    }

    return {
      success: true,
      message: `Broadcast sent to ${users.length} active users`,
      notification:
        newNotification,
    };
  }

  // ──────────────────────────────────────────────────────────────────────────
  // DELETE USER
  // ──────────────────────────────────────────────────────────────────────────

  async deleteUser(id: string) {
    const user =
      await this.userModel
        .findById(id)
        .exec();

    if (!user) {
      throw new NotFoundException(
        `User with ID "${id}" not found`,
      );
    }

    this.assertNotProtectedAdmin(user);

    await user.deleteOne();

    return {
      success: true,
      message: `User ${id} deleted successfully`,
    };
  }

  // ──────────────────────────────────────────────────────────────────────────
  // SEED ADMIN
  // ──────────────────────────────────────────────────────────────────────────

  async seedDefaultAdmin() {
    const email =
      'admin@applyone.co';

    const passwordHash =
      await bcrypt.hash(
        'Admin@ApplyOne2026!',
        12,
      );

    const existing =
      await this.userModel
        .findOne({ email })
        .exec();

    if (existing) {
      return {
        success: true,
        message:
          'Admin already exists',
        user: { email },
      };
    }

    await this.userModel.create({
      email,
      fullName:
        'ApplyOne Admin',
      passwordHash,
      role: 'ADMIN',
      isActive: true,
      isVerified: true,
      accountType:
        'PROFESSIONAL',
    });

    return {
      success: true,
      message:
        'Default admin seeded',
      user: { email },
    };
  }

  // ──────────────────────────────────────────────────────────────────────────
  // APPLICATION MANAGEMENT
  // ──────────────────────────────────────────────────────────────────────────

  async getApplications(
    userId: string,
    filters?: {
      status?: string;
      search?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const user =
      await this.userModel
        .findById(userId)
        .exec();

    if (!user) {
      throw new NotFoundException(
        `User "${userId}" not found`,
      );
    }

    let apps: any[] =
      (user.dashboardData as any)
        ?.applications || [];

    if (
      filters?.status &&
      filters.status !== 'ALL'
    ) {
      apps = apps.filter(
        (a: any) =>
          a.status ===
          filters.status,
      );
    }

    if (filters?.search) {
      const q =
        filters.search.toLowerCase();

      apps = apps.filter(
        (a: any) =>
          a.jobTitle
            ?.toLowerCase()
            .includes(q) ||
          a.company
            ?.toLowerCase()
            .includes(q) ||
          a.campaign
            ?.toLowerCase()
            .includes(q),
      );
    }

    apps = [...apps].sort(
      (a: any, b: any) =>
        new Date(
          b.updatedAt ||
            b.appliedDate ||
            b.createdAt,
        ).getTime() -
        new Date(
          a.updatedAt ||
            a.appliedDate ||
            a.createdAt,
        ).getTime(),
    );

    const page =
      filters?.page || 1;

    const limit =
      filters?.limit || 50;

    const total =
      apps.length;

    const items = apps.slice(
      (page - 1) * limit,
      page * limit,
    );

    return {
      items,

      meta: {
        total,
        page,
        limit,
        totalPages:
          Math.ceil(
            total / limit,
          ),
      },
    };
  }

  async createApplication(
    userId: string,
    data: {
      jobTitle: string;
      company: string;
      location?: string;
      jobType?: string;
      jobUrl?: string;
      jobReference?: string;
      salary?: string;
      status: string;
      appliedDate?: string;
      source?: string;
      campaign?: string;
      notes?: string;
      recruiterContact?: string;
    },
  ) {
    const user =
      await this.userModel
        .findById(userId)
        .exec();

    if (!user) {
      throw new NotFoundException(
        `User "${userId}" not found`,
      );
    }

    this.assertNotProtectedAdmin(user);

    if (!data.jobTitle?.trim()) {
      throw new BadRequestException(
        'Job title is required',
      );
    }

    if (!data.company?.trim()) {
      throw new BadRequestException(
        'Company is required',
      );
    }

    if (!data.status?.trim()) {
      throw new BadRequestException(
        'Status is required',
      );
    }

    this.assertValidApplicationStatus(
      data.status,
    );

    const app = {
      id: randomUUID(),

      jobTitle:
        data.jobTitle.trim(),

      company:
        data.company.trim(),

      location:
        data.location?.trim() ||
        '',

      jobType:
        data.jobType ||
        'Full-time',

      jobUrl:
        data.jobUrl?.trim() ||
        '',

      jobReference:
        data.jobReference?.trim() ||
        '',

      salary:
        data.salary?.trim() ||
        '',

      status:
        data.status,

      appliedDate:
        data.appliedDate ||
        new Date()
          .toISOString()
          .split('T')[0],

      source:
        data.source ||
        'ApplyOne',

      campaign:
        data.campaign?.trim() ||
        '',

      notes:
        data.notes?.trim() ||
        '',

      recruiterContact:
        data.recruiterContact?.trim() ||
        '',

      statusHistory: [
        {
          status: data.status,
          timestamp:
            new Date().toISOString(),
          note:
            'Application created by admin',
        },
      ],

      createdAt:
        new Date().toISOString(),

      updatedAt:
        new Date().toISOString(),
    };

    const dd: any =
      user.dashboardData || {};

    const applications: any[] =
      dd.applications || [];

    applications.unshift(app);

    user.dashboardData = {
      ...dd,
      applications,
      updatedAt: new Date(),
    };

    await user.save();

    this.logger.log(
      `Admin created application "${app.jobTitle}" at "${app.company}" for user ${userId}`,
    );

    return {
      success: true,
      application: app,
    };
  }

  async updateApplication(
    userId: string,
    appId: string,
    data: Partial<{
      jobTitle: string;
      company: string;
      location: string;
      jobType: string;
      jobUrl: string;
      jobReference: string;
      salary: string;
      status: string;
      appliedDate: string;
      source: string;
      campaign: string;
      notes: string;
      recruiterContact: string;
    }>,
  ) {
    const user =
      await this.userModel
        .findById(userId)
        .exec();

    if (!user) {
      throw new NotFoundException(
        `User "${userId}" not found`,
      );
    }

    this.assertNotProtectedAdmin(user);

    const dd: any =
      user.dashboardData || {};

    const applications: any[] =
      dd.applications || [];

    const idx =
      applications.findIndex(
        (a: any) =>
          a.id === appId,
      );

    if (idx === -1) {
      throw new NotFoundException(
        `Application "${appId}" not found`,
      );
    }

    const existing =
      applications[idx];

    if (data.status) {
      this.assertValidApplicationStatus(
        data.status,
      );
    }

    const updated = {
      ...existing,

      ...Object.fromEntries(
        Object.entries(data).filter(
          ([, v]) =>
            v !== undefined,
        ),
      ),

      updatedAt:
        new Date().toISOString(),
    };

    if (
      data.status &&
      data.status !==
        existing.status
    ) {
      updated.statusHistory = [
        ...(existing.statusHistory ||
          []),

        {
          status: data.status,

          timestamp:
            new Date().toISOString(),

          note: `Status changed from ${existing.status} to ${data.status} by admin`,
        },
      ];
    }

    applications[idx] =
      updated;

    user.dashboardData = {
      ...dd,
      applications,
      updatedAt: new Date(),
    };

    await user.save();

    this.logger.log(
      `Admin updated application ${appId} for user ${userId}`,
    );

    return {
      success: true,
      application: updated,
    };
  }

  async deleteApplication(
    userId: string,
    appId: string,
  ) {
    const user =
      await this.userModel
        .findById(userId)
        .exec();

    if (!user) {
      throw new NotFoundException(
        `User "${userId}" not found`,
      );
    }

    this.assertNotProtectedAdmin(user);

    const dd: any =
      user.dashboardData || {};

    const applications: any[] =
      dd.applications || [];

    const idx =
      applications.findIndex(
        (a: any) =>
          a.id === appId,
      );

    if (idx === -1) {
      throw new NotFoundException(
        `Application "${appId}" not found`,
      );
    }

    const archived = {
      ...applications[idx],

      status: 'Withdrawn',

      archivedAt:
        new Date().toISOString(),

      updatedAt:
        new Date().toISOString(),

      statusHistory: [
        ...(applications[idx]
          .statusHistory || []),

        {
          status:
            'Withdrawn',

          timestamp:
            new Date().toISOString(),

          note: `Archived by admin (previous status: ${applications[idx].status})`,
        },
      ],
    };

    applications[idx] =
      archived;

    user.dashboardData = {
      ...dd,
      applications,
      updatedAt: new Date(),
    };

    await user.save();

    this.logger.log(
      `Admin archived application ${appId} for user ${userId}`,
    );

    return {
      success: true,
      message:
        'Application archived',
    };
  }

  async bulkCreateApplications(
    userId: string,
    apps: any[],
  ) {
    const user =
      await this.userModel
        .findById(userId)
        .exec();

    if (!user) {
      throw new NotFoundException(
        `User "${userId}" not found`,
      );
    }

    this.assertNotProtectedAdmin(user);

    const dd: any =
      user.dashboardData || {};

    const existing: any[] =
      dd.applications || [];

    const created = apps
      .map((data: any) => ({
        id: randomUUID(),

        jobTitle: (
          data.jobTitle ||
          data['Job Title'] ||
          ''
        ).trim(),

        company: (
          data.company ||
          data['Company'] ||
          ''
        ).trim(),

        location: (
          data.location ||
          data['Location'] ||
          ''
        ).trim(),

        jobType:
          data.jobType ||
          data['Job Type'] ||
          'Full-time',

        jobUrl: (
          data.jobUrl ||
          data['Job URL'] ||
          ''
        ).trim(),

        jobReference: (
          data.jobReference ||
          data['Job Reference'] ||
          ''
        ).trim(),

        salary: (
          data.salary ||
          data['Salary'] ||
          ''
        ).trim(),

        status:
          data.status ||
          data['Status'] ||
          'Applied',

        appliedDate:
          data.appliedDate ||
          data['Applied Date'] ||
          new Date()
            .toISOString()
            .split('T')[0],

        source:
          data.source ||
          data['Source'] ||
          'ApplyOne',

        campaign: (
          data.campaign ||
          data['Campaign'] ||
          ''
        ).trim(),

        notes: (
          data.notes ||
          data['Notes'] ||
          ''
        ).trim(),

        recruiterContact: (
          data.recruiterContact ||
          data['Recruiter Contact'] ||
          ''
        ).trim(),

        statusHistory: [
          {
            status:
              data.status ||
              'Applied',

            timestamp:
              new Date().toISOString(),

            note:
              'Bulk import by admin',
          },
        ],

        createdAt:
          new Date().toISOString(),

        updatedAt:
          new Date().toISOString(),
      }))
      .filter(
        (a: any) =>
          a.jobTitle &&
          a.company,
      );

    created.forEach(
      (application: any) =>
        this.assertValidApplicationStatus(
          application.status,
        ),
    );

    const merged = [
      ...created,
      ...existing,
    ];

    user.dashboardData = {
      ...dd,
      applications: merged,
      updatedAt: new Date(),
    };

    await user.save();

    this.logger.log(
      `Admin bulk-imported ${created.length} applications for user ${userId}`,
    );

    return {
      success: true,
      created: created.length,
      skipped:
        apps.length -
        created.length,
    };
  }

  private assertValidApplicationStatus(
    status: string,
  ) {
    const allowed = [
      'Preparing',
      'Applied',
      'Under Review',
      'Shortlisted',
      'Interview Scheduled',
      'Interviewing',
      'Offer',
      'Accepted',
      'Rejected',
      'Withdrawn',
    ];

    if (!allowed.includes(status)) {
      throw new BadRequestException(
        `Invalid application status: ${status}`,
      );
    }
  }
}