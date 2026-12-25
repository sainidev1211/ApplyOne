'use strict';
const fs=require('node:fs'),bcrypt=require('bcrypt'),mongoose=require('mongoose');
if(process.env.LOCAL_ONLY!=='true'||process.env.MONGODB_URI!=='mongodb://127.0.0.1:27018/applyone_dev_local')throw Error('Local isolated development DB required.');
(async()=>{
 const {admin}=JSON.parse(fs.readFileSync('../.local-dev/test-accounts.json','utf8'));
 await mongoose.connect(process.env.MONGODB_URI);
 const users=mongoose.connection.collection('users');
 await users.updateOne({_id:admin.email},{$setOnInsert:{email:admin.email,fullName:'Local Administrator',role:'ADMIN',accountType:'STUDENT',isActive:true,isVerified:true,profileCompleted:true,authProvider:'PASSWORD',authVersion:0,passwordHash:await bcrypt.hash(admin.password,12),createdAt:new Date(),updatedAt:new Date()}},{upsert:true});
 console.log('Local admin available; credential remains in the private local file. Existing account password not overwritten.');
})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>mongoose.disconnect());
