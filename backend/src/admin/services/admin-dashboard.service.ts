import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from '../../users/schemas/user.schema.js';
import { Payment, PaymentDocument } from '../../payments/schemas/payment.schema.js';
import { entitlement } from '../../agent/entitlement.js';
import { Subscription, SubscriptionDocument } from '../../subscriptions/schemas/subscription.schema.js';

@Injectable()
export class AdminDashboardService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(Subscription.name) private readonly subscriptionModel: Model<SubscriptionDocument>,
  ) {}

  async getDashboardMetrics() {
    const [
      totalUsers,
      activeUsers,
      totalAdmins,
      studentsCount,
      freshersCount,
      professionalsCount,
      usersWithResumes,
      recentUsers,
      applicationUsers,
      activeSubscribers,
      revenue,
    ] = await Promise.all([
      this.userModel.countDocuments({role:'USER'}).exec(),
      this.userModel.countDocuments({role:'USER', isActive: true }).exec(),
      this.userModel.countDocuments({ role: 'ADMIN' }).exec(),
      this.userModel.countDocuments({role:'USER', accountType: 'STUDENT' }).exec(),
      this.userModel.countDocuments({role:'USER', accountType: 'FRESHER' }).exec(),
      this.userModel.countDocuments({role:'USER', accountType: 'PROFESSIONAL' }).exec(),
      this.userModel.countDocuments({role:'USER',
        $or: [
          { resumeFileName: { $exists: true, $ne: '' } },
          { 'resumes.0': { $exists: true } },
        ],
      }).exec(),
      this.userModel
        .find({role:'USER'})
        .sort({ createdAt: -1 })
        .limit(5)
        .select('_id email fullName phone accountType role resumeFileName createdAt isActive')
        .lean()
        .exec(),
      this.userModel.db.collection('application_automation_ledgers').aggregate([{$unwind:'$reservations'},{$match:{'reservations.state':'VERIFIED_SUBMITTED','reservations.receipt':{$type:'string',$ne:''}}},{$count:'total'}]).toArray(),
      this.subscriptionModel.distinct('userId',{status:'ACTIVE',expiresAt:{$gt:new Date()}}).exec(),
      this.paymentModel.aggregate([
        { $match: { status: 'SUCCESS',testMode:false,verifiedAt:{$type:'date'},paidAt:{$type:'date'},currency:'INR' } },
        { $group: { _id: null, amount: { $sum: '$amount' } } },
      ]).exec(),
    ]);

    let verifiedPaid=0;
    for(let i=0;i<activeSubscribers.length;i+=40){
      const batch=await Promise.all(activeSubscribers.slice(i,i+40).map(id=>entitlement(this.userModel.db,String(id))));
      verifiedPaid+=batch.filter(a=>a.allowed).length;
    }
    const workflow=await this.userModel.db.collection('application_agent_accounts').aggregate([{$unwind:'$tasks'},{$match:{'tasks.state':'USER_REPORTED'}},{$group:{_id:'$tasks.manualStatus',total:{$sum:1}}}]).toArray();
    const reportedCount=workflow.reduce((n,row)=>n+Number(row.total||0),0),userReported=(name:string)=>workflow.find(row=>row._id===name)?.total||0;
    return {
      overview: {
        totalUsers,
        activeUsers,
        totalAdmins,
        usersWithResumes,
        studentsCount,
        freshersCount,
        professionalsCount,
        activeSubscribers:verifiedPaid,
        applicationsSubmitted:applicationUsers[0]?.total||0,
        userReportedApplications:reportedCount,interviews:userReported('INTERVIEW'),offers:userReported('OFFER'),
        totalRevenue: revenue[0]?.amount || 0,
      },
      recentUsers: recentUsers.map((u: any) => ({
        id: u._id || u.email,
        email: u.email,
        fullName: u.fullName,
        phone: u.phone || null,
        accountType: u.accountType,
        role: u.role,
        hasResume: Boolean(u.resumeFileName),
        resumeFileName: u.resumeFileName || null,
        createdAt: u.createdAt,
        isActive: u.isActive ?? true,
      })),
    };
  }
}
