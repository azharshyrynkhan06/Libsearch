import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { db } from './db';

export class Fault extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
export const active = ['CONFIRMED', 'READY'] as const;
type Tx = Prisma.TransactionClient;

async function policy(tx: Tx, key: string, fallback: number) {
  return (await tx.setting.findUnique({ where: { key } }))?.value ?? fallback;
}

async function hold(tx: Tx, userId: string, copyId: string, fromQueue = false) {
  const minutes = await policy(tx, 'holdMinutes', 60);
  const row = await tx.reservation.create({ data: {
    userId, copyId, code: randomBytes(8).toString('hex').toUpperCase(),
    expiresAt: new Date(Date.now() + minutes * 60_000),
  } });
  await tx.bookCopy.update({ where: { id: copyId }, data: { status: 'HELD' } });
  await tx.notification.create({data:{userId,text:fromQueue?'Кезегіңіз келді · '+row.code:'Брон расталды · '+row.code,kind:fromQueue?'QUEUE_READY':'HOLD_CONFIRMED',reference:row.code}});
  return row;
}

async function promote(tx: Tx, bookId: string, copyId: string, branchId: string) {
  const limit = await policy(tx, 'maxHolds', 3);
  const entries = await tx.waitlist.findMany({where:{bookId,OR:[{branchId},{branchId:null}]},orderBy:[{createdAt:'asc'},{userId:'asc'}]});
  for (const entry of entries) {
    const holds = await tx.reservation.findMany({
      where:{userId:entry.userId,status:{in:[...active,'ISSUED']}},
      select:{status:true,copy:{select:{bookId:true}}},
    });
    if (holds.filter(row=>row.status!=='ISSUED').length >= limit || holds.some(row => row.copy.bookId === bookId)) continue;
    await hold(tx,entry.userId,copyId,true);
    await tx.waitlist.delete({where:{userId_bookId:{userId:entry.userId,bookId}}});
    return;
  }
}

async function release(tx: Tx, copy: {id:string;bookId:string;branchId:string}) {
  await tx.bookCopy.update({where:{id:copy.id},data:{status:'AVAILABLE'}});
  await promote(tx,copy.bookId,copy.id,copy.branchId);
}

async function expire(tx: Tx) {
  const stale = await tx.reservation.findMany({
    where:{status:{in:[...active]},expiresAt:{lte:new Date()}},
    select:{id:true,userId:true,copy:{select:{id:true,bookId:true,branchId:true}}},
  });
  for (const row of stale) {
    await tx.reservation.update({where:{id:row.id},data:{status:'EXPIRED'}});
    await tx.notification.create({data:{userId:row.userId,text:'Бронның мерзімі аяқталды.',kind:'HOLD_EXPIRED'}});
    await release(tx,row.copy);
  }
  return stale.length;
}

export function circulation<T>(operation: (tx: Tx) => Promise<T>) {
  return db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(6027641)`;
    return operation(tx);
  }, { timeout: 15000 });
}

export const cleanExpired = () => circulation(expire);

export async function reserve(userId: string, bookId: string, branchId?: string) {
  await cleanExpired();
  return circulation(async tx => {
    const holds = await tx.reservation.findMany({where:{userId,status:{in:[...active,'ISSUED']}},select:{status:true,copy:{select:{bookId:true}}}});
    if (holds.filter(row=>row.status!=='ISSUED').length >= await policy(tx,'maxHolds',3)) throw new Fault(409,'LIMIT');
    if (holds.some(row => row.copy.bookId === bookId)) throw new Fault(409,'DUPLICATE');
    const copy = await tx.bookCopy.findFirst({
      where:{bookId,branchId,status:'AVAILABLE',book:{archivedAt:null}},orderBy:{inventory:'asc'},
    });
    if (!copy) throw new Fault(409,'UNAVAILABLE');
    const held=await hold(tx,userId,copy.id);
    await tx.waitlist.deleteMany({where:{userId,bookId}});
    return held;
  });
}

export async function transition(actorId:string, id:string, action:'cancel'|'ready'|'issue'|'return', staff:boolean) {
  await cleanExpired();
  return circulation(async tx => {
    const row = await tx.reservation.findUnique({where:{id},include:{copy:true}});
    if (!row || (!staff && row.userId !== actorId)) throw new Fault(404,'NOT_FOUND');
    if (action === 'cancel' && (row.status === 'CONFIRMED' || row.status === 'READY')) {
      await tx.reservation.update({where:{id},data:{status:'CANCELLED'}});
      await release(tx,row.copy);
    } else if (action === 'ready' && row.status === 'CONFIRMED' && staff) {
      await tx.reservation.update({where:{id},data:{status:'READY'}});
      await tx.notification.create({data:{userId:row.userId,text:`Кітап алуға дайын · ${row.code}`,kind:'HOLD_READY',reference:row.code}});
    } else if (action === 'issue' && row.status === 'READY' && staff) {
      const days = await policy(tx,'loanDays',14);
      await tx.loan.create({data:{reservationId:id,userId:row.userId,copyId:row.copyId,dueAt:new Date(Date.now()+days*86_400_000)}});
      await tx.reservation.update({where:{id},data:{status:'ISSUED'}});
      await tx.bookCopy.update({where:{id:row.copyId},data:{status:'ISSUED'}});
    } else if (action === 'return' && row.status === 'ISSUED' && staff) {
      await tx.loan.update({where:{reservationId:id},data:{returnedAt:new Date()}});
      await tx.reservation.update({where:{id},data:{status:'RETURNED'}});
      await release(tx,row.copy);
    } else throw new Fault(409,'TRANSITION');
    if (staff) await tx.auditLog.create({data:{actorId,action,entityId:id}});
  });
}

export function changeCopy(actorId:string, copyId:string, status:'AVAILABLE'|'REPAIR'|'REMOVED') {
  return circulation(async tx => {
    const copy = await tx.bookCopy.findUnique({where:{id:copyId},include:{book:{select:{archivedAt:true}}}});
    if(!copy) throw new Fault(404,'NOT_FOUND');
    if(copy.status==='HELD'||copy.status==='ISSUED'||copy.book.archivedAt) throw new Fault(409,'ACTIVE_COPIES');
    if(status==='AVAILABLE') await release(tx,copy);
    else await tx.bookCopy.update({where:{id:copyId},data:{status}});
    await tx.auditLog.create({data:{actorId,action:'copy-'+status,entityId:copyId}});
  });
}
