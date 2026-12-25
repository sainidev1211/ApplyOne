'use strict';
const {Module,Controller,Get,Post,UseGuards,Req,Body,Inject,Injectable,ForbiddenException,ConflictException}=require('@nestjs/common');
const {InjectConnection}=require('@nestjs/mongoose');
const {PrismaService}=require('../database/prisma.service.js');
const {JwtAuthGuard}=require('../auth/guards/jwt-auth.guard.js');
const {CompanyIdentityRegistry}=require('./company-identity.js');
Injectable()(CompanyIdentityRegistry);
InjectConnection()(CompanyIdentityRegistry,undefined,0);
Inject(PrismaService)(CompanyIdentityRegistry,undefined,1);
class CompanyIdentityController{
 constructor(service){this.service=service;}
 authorize(req){if(req?.user?.role!=='ADMIN'||!req.user.id)throw new ForbiddenException('Admin access required');return req.user.id;}
 async list(req){this.authorize(req);return this.service.list();}
 async register(req,body){
  const actorId=this.authorize(req);
  try{return await this.service.register({aliasCompanyId:body?.aliasCompanyId,canonicalCompanyId:body?.canonicalCompanyId,confirmed:body?.confirmed,reason:body?.reason,actorId});}
  catch{throw new ConflictException('Company alias mapping rejected. Verify both company IDs, explicit confirmation, existing blocking history and whether the registry is sealed.');}
 }
}
Inject(CompanyIdentityRegistry)(CompanyIdentityController,undefined,0);
Controller('agent/admin/company-identities')(CompanyIdentityController);
UseGuards(JwtAuthGuard)(CompanyIdentityController);
const proto=CompanyIdentityController.prototype;
Get()(proto,'list',Object.getOwnPropertyDescriptor(proto,'list'));Req()(proto,'list',0);
Post('aliases')(proto,'register',Object.getOwnPropertyDescriptor(proto,'register'));Req()(proto,'register',0);Body()(proto,'register',1);
class CompanyIdentityModule{}
Module({controllers:[CompanyIdentityController],providers:[CompanyIdentityRegistry],exports:[CompanyIdentityRegistry]})(CompanyIdentityModule);
module.exports={CompanyIdentityController,CompanyIdentityModule};
