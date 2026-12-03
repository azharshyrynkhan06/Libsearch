import { PrismaClient } from '@prisma/client';
const email=process.env.STAFF_EMAIL?.trim().toLowerCase();
const role=process.env.STAFF_ROLE;
if(!email||!['ADMIN','LIBRARIAN'].includes(role)) throw new Error('Set STAFF_EMAIL and STAFF_ROLE (ADMIN or LIBRARIAN).');
const db=new PrismaClient();
try {
  await db.$transaction(async tx=>{
    const user=await tx.user.update({where:{email},data:{role},select:{id:true}});
    await tx.session.deleteMany({where:{userId:user.id}});
    await tx.auditLog.create({data:{actorId:'deployment-operator',action:'provision-'+role,entityId:user.id}});
  });
  console.log('Staff role provisioned. Sign in again.');
} finally {
  await db.$disconnect();
}
