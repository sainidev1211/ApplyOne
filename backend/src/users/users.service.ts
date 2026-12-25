import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { Model } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { PrismaService } from '../database/prisma.service.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdatePreferencesDto } from './dto/update-preferences.dto.js';
import { PaginationQueryDto } from './dto/pagination-query.dto.js';
import { ActivityLoggerService } from '../common/services/activity-logger.service.js';
import { entitlement } from '../agent/entitlement.js';
import { summarizeAgentTasks } from '../agent/dashboard-activity.js';
import {loadArchivedTasks,merge} from '../agent/task-archive.js';
import { User, UserDocument } from './schemas/user.schema.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLogger: ActivityLoggerService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  private async markSheetDirty() {
    if(process.env.OPERATIONAL_SHEETS_ENABLED!=='true')return;
    // Mongo is authoritative; if marking fails the periodic full reconciliation repairs.
    await this.userModel.db.collection<{_id:string;nextAt:Date;generation:number}>('operational_sheets_outbox').updateOne({_id:'authoritative-operational-projection'},{$set:{nextAt:new Date()},$inc:{generation:1}},{upsert:true}).catch(()=>undefined);
  }

  async getMe(userId: string) {
    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return {
      id: user._id.toString(),
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      role: user.role,
      accountType: user.accountType,
      hasExperience: user.hasExperience,
      isActive: user.isActive,
      isVerified: user.isVerified,
      resumeFileName: user.resumeFileName,
      createdAt: (user as any).createdAt,
      updatedAt: (user as any).updatedAt,
    };
  }

  async updateMe(userId: string, data: UpdateUserDto) {
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (data.email) user.email = data.email;
    if (data.fullName) user.fullName = data.fullName;
    await user.save();
    await this.markSheetDirty();

    await this.activityLogger.log(
      userId,
      'USER_UPDATED',
      'users',
      'User core details updated',
    );

    return {
      id: user._id.toString(),
      email: user.email,
      fullName: user.fullName,
    };
  }

  async getProfile(userId: string) {
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException('User profile not found');
    }

    const userObj = user.toObject();
    delete userObj.passwordHash; delete userObj.resetPasswordTokenHash; delete userObj.resetPasswordExpiresAt; delete (userObj as any).googleId; delete (userObj as any).authVersion; delete (userObj as any).adminNotes;
    userObj.resumes = (userObj.resumes || []).map((resume: any) => { const {fileData, extractedText, ...metadata}=resume; return metadata; });
    (userObj as any).id = user._id.toString();

    const {
      completionPercentage,
      completedFields,
      missingFields,
      suggestions,
    } = this.calculateProfileCompletion(userObj);

    return {
      ...userObj,
      completionPercentage,
      completedFields,
      missingFields,
      suggestions,
    };
  }

  async updateProfile(userId: string, data: UpdateProfileDto) {
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException('User profile not found');
    }

    const patch = Object.fromEntries(Object.entries(data).filter(([,value])=>value!==undefined));
    if (Object.hasOwn(patch,"fullName")&&(typeof patch.fullName!=="string"||!patch.fullName.trim()))throw new BadRequestException("Full name cannot be blank.");
    if (Object.hasOwn(patch,"accountType")&&!["STUDENT","FRESHER","PROFESSIONAL"].includes(String(patch.accountType)))throw new BadRequestException("Valid account type required.");
    Object.assign(user, patch);
    if (Array.isArray(data.skills)) user.skills = [...new Set(data.skills.map(x=>x.trim()).filter(Boolean))];
    await user.save();
    await this.markSheetDirty();

    await this.activityLogger.log(
      userId,
      'PROFILE_UPDATED',
      'users',
      'User profile updated',
    );

    const userObj = user.toObject();
    delete userObj.passwordHash; delete userObj.resetPasswordTokenHash; delete userObj.resetPasswordExpiresAt; delete (userObj as any).googleId; delete (userObj as any).authVersion; delete (userObj as any).adminNotes;
    userObj.resumes = (userObj.resumes || []).map((resume: any) => { const {fileData, extractedText, ...metadata}=resume; return metadata; });
    (userObj as any).id = user._id.toString();
    const completionData = this.calculateProfileCompletion(userObj);

    return {
      ...userObj,
      ...completionData,
    };
  }

  async deleteAccount(userId: string) {
    const user = await this.userModel.findById(userId).exec();
    if (user) {
      user.isActive = false;
      await user.save();
    await this.markSheetDirty();
    }

    await this.activityLogger.log(
      userId,
      'ACCOUNT_DELETED',
      'users',
      'User account deactivated',
    );

    return { message: 'Account successfully deactivated' };
  }

  async getDashboard(userId: string) {
    const [mUser, agentRecord, access] = await Promise.all([
      this.userModel.findById(userId).select('-passwordHash -resetPasswordTokenHash -resetPasswordExpiresAt -resumes.fileData -resumes.extractedText').exec(),
      this.userModel.db.collection('application_agent_accounts').findOne({userId},{projection:{tasks:1}}).catch(()=>null),
      entitlement(this.userModel.db,userId),
    ]);
    if (!mUser) throw new NotFoundException('User not found');
    const user = {id:String(mUser._id),email:mUser.email,fullName:mUser.fullName,phone:mUser.phone,accountType:mUser.accountType,role:mUser.role,hasExperience:mUser.hasExperience};
    const defaultResume = (mUser?.resumes || []).find((r: any) => r.isDefault) || mUser?.resumes?.[0];
    const resumeStatus = defaultResume || mUser?.resumeFileName ? 'Active' : 'Missing';
    const activeResume = defaultResume
      ? {
          id: defaultResume.id,
          userId,
          fileName: defaultResume.fileName,
          storagePath: defaultResume.storagePath || 'database',
          fileSize: defaultResume.fileSize,
          mimeType: defaultResume.mimeType || 'application/pdf',
          version: defaultResume.version || 1,
          isDefault: defaultResume.isDefault ?? true,
          status: defaultResume.status || 'ACTIVE',
          atsAnalysis: defaultResume.atsAnalysis || null,
          publicUrl: `/resume/${defaultResume.id}/download`,
          createdAt: (defaultResume as any).createdAt || new Date().toISOString(),
        }
      : mUser && mUser.resumeFileName
        ? {
            id: 'resume-1',
            userId,
            fileName: mUser.resumeFileName,
            storagePath: mUser.resumePath || 'database',
            fileSize: 1000,
            mimeType: 'application/pdf',
            version: 1,
            isDefault: true,
            status: 'ACTIVE',
            atsAnalysis: null,
            publicUrl: '/resume',
            createdAt: new Date().toISOString(),
          }
        : null;

    const dbData = (mUser as any)?.dashboardData || {};
    const notifications = (mUser as any)?.notifications || [];

    // A single account's submitted/manual records are the source of truth.
    // Historical admin-entered counters are preserved in storage but never displayed
    // as real submissions. Legacy manually recorded applications stay distinguishable.
    const applications:any[]=Array.isArray(dbData.applications)?dbData.applications:[];
    const agentActivity=summarizeAgentTasks(merge(agentRecord?.tasks||[],await loadArchivedTasks(this.userModel.db,userId)));
    const outcomes=new Map<string,string>();
    const key=(company:unknown,title:unknown)=>String(company||'').trim().toLowerCase()+'|'+String(title||'').trim().toLowerCase();
    for(const app of applications)if(app.company&&app.jobTitle&&['Applied','Under Review','Shortlisted','Interview Scheduled','Interviewing','Offer','Accepted','Rejected','Withdrawn'].includes(app.status))outcomes.set(key(app.company,app.jobTitle),app.status);
    for(const row of agentActivity.rows)if(row.state==='VERIFIED_SUBMITTED'||row.state==='USER_REPORTED'){
      const status=row.state==='VERIFIED_SUBMITTED'?'Applied':({SUBMITTED:'Applied',INTERVIEW:'Interview Scheduled',OFFER:'Offer',REJECTED:'Rejected',WITHDRAWN:'Withdrawn'} as Record<string,string>)[row.manualStatus||'SUBMITTED']||'Applied';
      const k=key(row.company,row.title);if(!outcomes.has(k)||status!=='Applied')outcomes.set(k,status);
    }
    const statuses=[...outcomes.values()], count=(values:string[])=>statuses.filter(s=>values.includes(s)).length;
    const dashboardMetrics={applications:statuses.length,responses:count(['Under Review','Shortlisted','Interview Scheduled','Interviewing','Offer','Accepted','Rejected']),interviews:count(['Interview Scheduled','Interviewing']),offers:count(['Offer','Accepted']),rejected:count(['Rejected']),shortlisted:count(['Shortlisted'])};

    return {
      userInfo: user,
      currentPlan:access.allowed&&access.planSlug?access.planSlug[0].toUpperCase()+access.planSlug.slice(1):'Free',
      entitlement:access,recommendedPlan:dbData.recommendedPlan||null,
      remainingCredits:{job:0,ai:0,resume:0,ats:0},
      resumeStatus,
      activeResume,
      dashboardMetrics,
      // Compatibility aliases derive from actual application records.
      applicationsCount: dashboardMetrics.applications,
      responsesCount: dashboardMetrics.responses,
      interviewCount: dashboardMetrics.interviews,
      offerCount: dashboardMetrics.offers,
      rejectedCount: dashboardMetrics.rejected,
      shortlistedCount: dashboardMetrics.shortlisted,
      jobsInProgress: agentActivity.pending,
      adminMessage: dbData.adminMessage || '',
      applications, // legacy admin-managed array for dashboard table
      agentActivity,
      recentActivity: dbData.recentActivity || [],
      notifications,
      profileCompletion: this.calculateProfileCompletion(
        mUser ? mUser.toObject() : {},
      ).completionPercentage,
    };
  }


  async getActivity(userId: string, query: PaginationQueryDto) {
    return {
      items: [],
      meta: {
        total: 0,
        page: query.page || 1,
        limit: query.limit || 10,
        totalPages: 0,
      },
    };
  }

  async getPreferences(userId: string) {
    const user = await this.userModel.findById(userId).exec();
    if (!user) throw new NotFoundException('User not found');
    const saved = user.preferences || {};
    const agent = await this.userModel.db.collection('application_agent_accounts').findOne({userId},{projection:{settings:1}}).catch(()=>null);
    return {
      id: 'prefs-1',
      userId,
      preferredRoles: [],
      preferredLocations: [],
      preferredIndustries: [],
      preferredCompanySize: [],
      openToRemote: true,
      openToHybrid: true,
      openToOnsite: true,
      employmentTypes: user?.employmentTypes || [],
      minimumSalary: user?.expectedPackageFullTime || null,
      maximumSalary: null,
      salaryCurrency: 'INR',
      visaSponsorshipNeeded: null,
      dailyEmailAlerts: true,
      applicationAlerts: true,
      ...saved,
      automationEnabled: Boolean(agent?.settings?.enabled && agent?.settings?.consent),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }

  async updatePreferences(userId: string, data: UpdatePreferencesDto) {
    const user = await this.userModel.findById(userId).exec();
    if (!user) throw new NotFoundException('User not found');
    if (data.employmentTypes) user.employmentTypes = data.employmentTypes;
    user.preferences = { ...(user.preferences || {}), ...Object.fromEntries(Object.entries(data).filter(([,value])=>value!==undefined)) };
    await user.save();
    await this.markSheetDirty();
    return { ...(user.preferences || {}), employmentTypes: user.employmentTypes };
  }

  async updateAvatar(userId: string, file: Express.Multer.File) {
    const bytes = file.buffer;
    if (!bytes || bytes.length > 512 * 1024 || bytes.length < 12) throw new BadRequestException('Avatar must be an image of at most 512 KB.');
    const mime = file.mimetype;
    const valid = mime === 'image/png' ? bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))
      : mime === 'image/jpeg' ? bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff
      : mime === 'image/webp' ? bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WEBP' : false;
    if (!valid) throw new BadRequestException('Only valid PNG, JPG or WebP avatars are accepted.');
    const avatarUrl = `data:${mime};base64,${bytes.toString('base64')}`;
    const user = await this.userModel.findById(userId).exec();
    if (user) {
      user.avatarUrl = avatarUrl;
      await user.save();
    await this.markSheetDirty();
    }

    await this.activityLogger.log(
      userId,
      'AVATAR_UPDATED',
      'users',
      'User avatar updated',
    );

    return { avatarUrl };
  }

  async deleteAvatar(userId: string) {
    const user = await this.userModel.findById(userId).exec();
    if (user) {
      user.avatarUrl = undefined;
      await user.save();
    await this.markSheetDirty();
    }

    await this.activityLogger.log(
      userId,
      'AVATAR_DELETED',
      'users',
      'User avatar removed',
    );

    return { message: 'Avatar deleted successfully' };
  }

  async getStatistics(userId: string) {
    return { applications: 0, interviews: 0, offers: 0 };
  }

  private calculateProfileCompletion(user: any) {
    const fields = [
      { key: 'fullName', label: 'Full Name' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone Number' },
    ];

    if (user.hasExperience) {
      fields.push(
        { key: 'companyName', label: 'Company Name' },
        { key: 'roleDetails', label: 'Role Details' },
      );
    }

    const completedFields: string[] = [];
    const missingFields: string[] = [];
    const suggestions: string[] = [];

    fields.forEach((field) => {
      if (
        user[field.key] !== null &&
        user[field.key] !== undefined &&
        user[field.key] !== ''
      ) {
        completedFields.push(field.label);
      } else {
        missingFields.push(field.label);
        suggestions.push(
          `Add your ${field.label.toLowerCase()} to improve your profile visibility.`,
        );
      }
    });

    const completionPercentage = Math.round(
      (completedFields.length / fields.length) * 100,
    );

    return {
      completionPercentage,
      completedFields,
      missingFields,
      suggestions,
    };
  }
}
