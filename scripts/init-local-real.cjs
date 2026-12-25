'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomBytes}=require('node:crypto');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'.local-dev');
if(fs.existsSync(path.join(root,'.env')))throw Error('A root .env exists. Use this script only in a separate clean local checkout; do not load production variables.');
fs.mkdirSync(dir,{recursive:true,mode:0o700});fs.chmodSync(dir,0o700);fs.mkdirSync(path.join(dir,'mongo'),{recursive:true,mode:0o700});
function newFile(name,value){const target=path.join(dir,name);if(!fs.existsSync(target))fs.writeFileSync(target,value,{mode:0o600,flag:'wx'});}
newFile('backend.env',[
 'PORT=3002','NODE_ENV=development','LOCAL_ONLY=true',
 'MONGODB_URI=mongodb://127.0.0.1:27018/applyone_dev_local','DATABASE_URL=postgresql://postgres@127.0.0.1:55432/postgres?connection_limit=1',
 'FRONTEND_URL=http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://127.0.0.1:3001',
 'JWT_SECRET='+randomBytes(32).toString('hex'),'ENABLE_NEW_CHECKOUT=false','REDIS_URL='
].join('\n')+'\n');
newFile('test-accounts.json',JSON.stringify({candidate:{email:'candidate-local@example.test',password:'LocalA1'+randomBytes(20).toString('base64url')},admin:{email:'admin-local@example.test',password:'LocalA1'+randomBytes(20).toString('base64url')}},null,2));
console.log('Private local configuration created or retained (no credentials printed).');
