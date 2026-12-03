import { Prisma, ReservationStatus } from '@prisma/client';
import { db } from './db';

export async function waitlistRows(userId?:string, reader?:string) {
  const entries = await db.waitlist.findMany({
    where:{userId:userId??reader},
    include:{branch:true,book:{select:{id:true,title:true}},...(!userId?{user:{select:{name:true}}}:{})},
    orderBy:[{createdAt:'asc'},{userId:'asc'}],take:150,
  });
  return Promise.all(entries.map(async entry=>({
    ...entry, status:'QUEUED',
    position:1+await db.waitlist.count({
      where:{bookId:entry.bookId,AND:[
        ...(entry.branchId?[{OR:[{branchId:entry.branchId},{branchId:null}]}]:[]),
        {OR:[{createdAt:{lt:entry.createdAt}},{createdAt:entry.createdAt,userId:{lt:entry.userId}}]},
      ]},
    }),
  })));
}

export async function circulationRows(query:URLSearchParams) {
  const code=query.get('code')?.trim().toUpperCase();
  const state=query.get('status');
  const page=Math.max(1,Math.min(10000,Number.parseInt(query.get('page')??'1',10)||1));
  const where:Prisma.ReservationWhereInput = {
    ...(code?{code}:{}),
    userId:query.get('reader')||undefined,
    ...(state==='OVERDUE'?{loan:{is:{returnedAt:null,dueAt:{lt:new Date()}}}}:
      state==='ACTIVE'?{status:{in:['CONFIRMED','READY']}}:
      state && Object.values(ReservationStatus).includes(state as ReservationStatus)?{status:state as ReservationStatus}:{}),
  };
  const [rows,total] = await db.$transaction([
    db.reservation.findMany({
      where,skip:(page-1)*40,take:40,
      select:{
        id:true,code:true,status:true,createdAt:true,expiresAt:true,
        copy:{select:{inventory:true,branch:true,book:{select:{title:true,slug:true,coverUrl:true,author:true}}}},
        loan:{select:{issuedAt:true,dueAt:true,returnedAt:true}},
        user:{select:{id:true,name:true}},
      },
      orderBy:[{createdAt:'desc'},{id:'desc'}],
    }),
    db.reservation.count({where}),
  ]);
  return {rows,total,page};
}
