'use strict';
const {belongsToBoard}=require('./provider-core.js');
const {plainDescription}=require('./plain-description.js');
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Single source of truth for candidate detail/ATS: only fresh official imported
// rows, same employer source, current role. No generated or fallback JD.
async function currentOfficialListing(prisma,id,now=new Date()){
  if(typeof id!=='string'||!ID.test(id))return null;
  const job=await prisma.job.findFirst({where:{id,status:'ACTIVE',deletedAt:null,expiresAt:{gt:now},sourceName:{in:['GREENHOUSE','LEVER']},importSourceId:{not:null},company:{isActive:true}},select:{id:true,title:true,description:true,location:true,employmentType:true,remoteMode:true,sourceName:true,applyUrl:true,lastSeenAt:true,updatedAt:true,companyId:true,importSourceId:true,company:{select:{name:true,industry:true}}}});
  if(!job||!job.importSourceId)return null;
  const source=await prisma.jobImportSource.findFirst({where:{id:job.importSourceId,isActive:true,companyId:job.companyId,provider:job.sourceName,lastSuccessAt:{gt:new Date(now.getTime()-36*60*60*1000)}},select:{boardUrl:true,lastSuccessAt:true}});
  if(!source||!belongsToBoard(job.sourceName,source.boardUrl,job.applyUrl))return null;
  const description=plainDescription(typeof job.description==='string'?job.description:'');
  const {companyId,importSourceId,...publicJob}=job;
  return {...publicJob,description:description.slice(0,12000)||null,descriptionAvailable:!!description,descriptionTruncated:description.length>12000,sourceRefreshedAt:source.lastSuccessAt};
}
module.exports={currentOfficialListing};
