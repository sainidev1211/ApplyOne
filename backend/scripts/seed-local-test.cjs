'use strict';
const fs=require('node:fs'), bcrypt=require('bcrypt'), mongoose=require('mongoose');
const {PrismaClient}=require('@prisma/client');const {PrismaPg}=require('@prisma/adapter-pg');
const given=JSON.parse(fs.readFileSync('../.local-dev/test-accounts.json','utf8'));
if(process.env.LOCAL_ONLY!=='true'||process.env.MONGODB_URI!=='mongodb://127.0.0.1:27018/applyone_dev_local'||!/^postgresql:\/\/postgres@127\.0\.0\.1:55432\/postgres/.test(process.env.DATABASE_URL||''))throw Error('Only the dedicated isolated local test DB is permitted.');
const p=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL,max:1})});
(async()=>{
 await p.$connect();const existing=await p.job.findFirst({where:{applyUrl:'https://example.test/local-test-internship'}});
 const x=existing||await p.$transaction(async tx=>{const c=await tx.company.create({data:{name:'Controlled Local Test Company'}});return tx.job.create({data:{companyId:c.id,title:'Software Engineering Intern',location:'India',employmentType:'INTERNSHIP',remoteMode:'REMOTE',description:'Develop React JavaScript frontend components. Python and Kubernetes are reviewable requirements.',skills:['React','JavaScript','Kubernetes'],applyUrl:'https://example.test/local-test-internship',sourceName:'CONTROLLED LOCAL TEST FIXTURE',status:'CLOSED'}})});
 const check=await p.job.findUnique({where:{id:x.id}});
 if(!check||check.title!==x.title)throw Error('SQL persistence check failed');
 console.log('Prisma real SQL transaction, read-back and persistence verified; controlled example fixture only.');
 await mongoose.connect(process.env.MONGODB_URI);const users=mongoose.connection.collection('users');
 const admin=given.admin;await users.updateOne({_id:admin.email},{$setOnInsert:{email:admin.email,fullName:'Local Administrator',role:'ADMIN',accountType:'STUDENT',isActive:true,isVerified:true,profileCompleted:true,authProvider:'PASSWORD',authVersion:0,passwordHash:await bcrypt.hash(admin.password,12),createdAt:new Date(),updatedAt:new Date()}},{upsert:true});
 console.log('Isolated local administrator record exists. Password is in the private project .local-dev/test-accounts.json file.');
})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(async()=>{await p.$disconnect();await mongoose.disconnect();});
