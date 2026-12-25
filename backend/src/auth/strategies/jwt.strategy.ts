import { createHash } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from '../../users/schemas/user.schema.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      passReqToCallback: true,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
      algorithms: ['HS256'],
    });
  }

  async validate(req: any,payload: any) {
    const token=ExtractJwt.fromAuthHeaderAsBearerToken()(req);
    if(!token)throw new UnauthorizedException('No session');
    const tokenHash=createHash('sha256').update(token).digest('hex');
    const [user,revoked]=await Promise.all([this.userModel.findById(payload.sub).select('_id email fullName role accountType isActive authVersion phone avatarUrl').lean().exec(),this.userModel.db.collection('auth_revoked_tokens').findOne({tokenHash},{projection:{_id:1}})]);
    if(revoked)throw new UnauthorizedException('Session has ended. Sign in again.');

    if (!user || !user.isActive || (payload.ver ?? 0) !== (user.authVersion ?? 0)) {
      throw new UnauthorizedException('User not found');
    }

    return {
      id: user._id.toString(),
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      accountType: user.accountType,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
    };
  }
}
