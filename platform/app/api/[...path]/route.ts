import { NextRequest, NextResponse } from 'next/server';
import { Prisma, type Role } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/db';
import { catalog } from '@/lib/catalog';
import { recommendBooks } from '@/lib/book-assistant';
import { circulationRows, waitlistRows } from '@/lib/staff-data';
import { cookieName, currentUser, digest, hashPassword, newSession, sessionSeconds, verifyPassword } from '@/lib/auth';
import { active, changeCopy, circulation, cleanExpired, Fault, reserve, transition } from '@/lib/circulation';

const json = (data: unknown, status = 200) => NextResponse.json({ data }, { status });
const id = z.string().min(1).max(100);
const text = (max:number) => z.string().trim().min(1).max(max);
const email = z.email().max(254).transform(value => value.toLowerCase());
const credentials = z.object({email,password:z.string().min(12).max(128)});
const bookInput = z.object({
  title:text(220), author:text(160), category:text(80), language:text(50),
  description:z.string().trim().max(4000).default(''), isbn:z.string().regex(/^[\dX-]{10,17}$/i).optional(),
  titleRu:text(220).optional(), titleEn:text(220).optional(),
  descriptionRu:text(4000).optional(), descriptionEn:text(4000).optional(),
  firstPublishedYear:z.int().min(1).max(2100).optional(),
  publisher:text(120).optional(), year:z.int().min(1).max(2100).optional(),
  pages:z.int().min(1).max(100000).optional(), format:text(50).default('Қағаз'),
});
const validBody = <T>(schema:z.ZodType<T>, body:unknown) => {
  const result = schema.safeParse(body);
  if (!result.success) throw new Fault(400,'VALIDATION');
  return result.data;
};
const requireUser = async (roles?:Role[]) => {
  const user = await currentUser();
  if (!user) throw new Fault(401,'SIGN_IN');
  if (roles && !roles.includes(user.role)) throw new Fault(403,'FORBIDDEN');
  return user;
};
const staff:Role[] = ['ADMIN','LIBRARIAN'];

async function rate(key:string,limit:number) {
  const bucket = Math.floor(Date.now() / 900_000);
  const row = await db.rateLimit.upsert({
    where:{key:digest(key+':'+bucket)},update:{attempts:{increment:1}},
    create:{key:digest(key+':'+bucket),expiresAt:new Date((bucket+1)*900_000)},
  });
  if (row.attempts > limit) throw new Fault(429,'RATE_LIMIT');
}

async function stats() {
  const [books,readers,available,completed,holds,loans,overdue] = await db.$transaction([
    db.book.count({where:{archivedAt:null}}),db.user.count({where:{role:'READER'}}),
    db.bookCopy.count({where:{status:'AVAILABLE',book:{archivedAt:null}}}),
    db.loan.count({where:{returnedAt:{not:null}}}),db.reservation.count({where:{status:{in:[...active]}}}),
    db.loan.count({where:{returnedAt:null}}),db.loan.count({where:{returnedAt:null,dueAt:{lt:new Date()}}}),
  ]);
  return {books,readers,available,completed,holds,loans,overdue};
}

function csv(value:unknown) {
  const str = String(value ?? '');
  return '"' + (/^[\s]*[=+@-]/.test(str) ? "'" + str : str).replaceAll('"','""') + '"';
}

async function get(req:NextRequest,path:string[]) {
  const [area, item, sub] = path;
  const query = req.nextUrl.searchParams;
  switch (area) {
    case 'me': return json(await currentUser());
    case 'book-assistant': return json(await recommendBooks(validBody(text(160),query.get('q'))));
    case 'auth': if (item==='reset-status') return json({enabled:Boolean(process.env.RESEND_API_KEY&&process.env.RESET_FROM&&process.env.APP_ORIGIN)}); break;
    case 'books':
      await cleanExpired();
      if (!item) return json(await catalog(query));
      {
        const book = await db.book.findFirst({where:{archivedAt:null,OR:[{id:item},{slug:item}]},
          include:{copies:{include:{branch:true}},reviews:{where:{approved:true},select:{id:true,rating:true,comment:true,createdAt:true}}}});
        if (!book) throw new Fault(404,'NOT_FOUND');
        return json(book);
      }
    case 'search': return json(await catalog(query,6));
    case 'categories': return json(await db.book.groupBy({by:['category'],where:{archivedAt:null},_count:true,orderBy:{category:'asc'}}));
    case 'authors': return json(await db.book.findMany({where:{archivedAt:null},distinct:['author'],select:{author:true},orderBy:{author:'asc'},take:100}));
    case 'branches': return json(await db.branch.findMany());
    case 'stats': await cleanExpired(); return json(await stats());
    case 'external': {
      const q=query.get('q')?.trim().slice(0,120);
      if (!q) throw new Fault(400,'VALIDATION');
      const remote = await fetch('https://openlibrary.org/search.json?limit=8&fields=key,title,author_name,first_publish_year,cover_i&q='+encodeURIComponent(q),{
        signal:AbortSignal.timeout(4500),next:{revalidate:3600},
      }).catch(() => null);
      if (!remote?.ok) throw new Fault(503,'EXTERNAL_UNAVAILABLE');
      const results = await remote.json();
      return json(results.docs);
    }
    case 'reservations': {
      const user = await requireUser();
      if (item !== 'me') throw new Fault(404,'NOT_FOUND');
      await cleanExpired();
      return json(await db.reservation.findMany({where:{userId:user.id},include:{copy:{include:{book:true,branch:true}},loan:true},orderBy:{createdAt:'desc'},take:100}));
    }
    case 'favorites': {
      const user = await requireUser();
      return json(await db.favorite.findMany({where:{userId:user.id,book:{archivedAt:null}},include:{book:true}}));
    }
    case 'collections': {
      const user = await requireUser();
      return json(await db.collection.findMany({where:{userId:user.id},include:{books:{include:{book:true}}}}));
    }
    case 'notifications': {
      const user = await requireUser();
      return json(await db.notification.findMany({where:{userId:user.id},orderBy:{createdAt:'desc'},take:50}));
    }
    case 'waitlist': {
      const user = await requireUser();
      await cleanExpired();
      return json(await waitlistRows(user.id));
    }
    case 'librarian':
      await requireUser(staff);
      await cleanExpired();
      if (item==='circulation') return json(await circulationRows(query));
      if (item==='waitlist') return json(await waitlistRows());
      if (item==='copies') return json(await db.bookCopy.findMany({
        where:{status:'AVAILABLE',book:{archivedAt:null,title:{contains:query.get('q')?.slice(0,100)??'',mode:'insensitive'}}},
        include:{book:{select:{title:true}},branch:true}, orderBy:{inventory:'asc'}, take:40,
      }));
      return json(await db.reservation.findMany({
        where:{status:{in:['CONFIRMED','READY','ISSUED']},...(query.get('code')?{code:query.get('code')!.trim().toUpperCase()}: {})},
        include:{copy:{include:{book:true,branch:true}},loan:true,user:{select:{name:true}}},orderBy:{createdAt:'desc'},take:120,
      }));
    case 'admin': {
      await requireUser(['ADMIN']);
      if (item==='circulation' || item==='waitlist') {
        await cleanExpired();
        return json(item==='circulation' ? await circulationRows(query) : await waitlistRows(undefined,query.get('reader')||undefined));
      }
      if (item==='stats') {
        await cleanExpired();
        const days = Math.max(1,Math.min(365,Number(query.get('days')) || 30));
        const since = new Date(Date.now()-days*86_400_000);
        const [summary, categories, reservations, audit, reviews, settings, favoriteCount, collectionCount, reviewCount, avgRating, timeline] = await Promise.all([
          stats(),db.book.groupBy({by:['category'],where:{archivedAt:null},_count:true}),
          db.reservation.groupBy({by:['status'],where:{createdAt:{gte:since}},_count:true}),
          db.auditLog.findMany({orderBy:{createdAt:'desc'},take:20}),
          db.review.findMany({where:{approved:false},include:{book:{select:{title:true}}},take:30}),
          db.setting.findMany(),
          db.favorite.count(),db.collection.count(),db.review.count(),
          db.review.aggregate({where:{approved:true},_avg:{rating:true}}),
          db.$queryRaw<{day:string;count:number}[]>`
            SELECT to_char(date_trunc('day', "createdAt"),'YYYY-MM-DD') AS day, count(*)::integer AS count
            FROM "Reservation" WHERE "createdAt" >= ${since}
            GROUP BY 1 ORDER BY 1
          `,
        ]);
        return json({summary,categories,reservations,audit,reviews,settings,timeline,favoriteCount,collectionCount,reviewCount,avgRating:avgRating._avg.rating});
      }
      if (item==='export') {
        const days=Math.max(1,Math.min(365,Number(query.get('days')) || 30));
        const rows=await db.reservation.findMany({
          where:{createdAt:{gte:new Date(Date.now()-days*86_400_000)}},
          include:{copy:{include:{book:true}},loan:true},take:10000,orderBy:{createdAt:'desc'},
        });
        const payload=[['Code','Book','Status','Created','Due','Returned'],...rows.map(r=>[r.code,r.copy.book.title,r.status,r.createdAt.toISOString(),r.loan?.dueAt.toISOString(),r.loan?.returnedAt?.toISOString()])];
        return new Response('\ufeff'+payload.map(r=>r.map(csv).join(',')).join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="libsearch.csv"','Cache-Control':'no-store'}});
      }
      if (item==='books' && !sub) return json(await catalog(query));
      if(item==='review-history') {
        const page=Math.max(1,Math.min(10000,Number.parseInt(query.get('page')??'1',10)||1));
        const where={approved:true};
        const [items,total]=await db.$transaction([
          db.review.findMany({where,select:{id:true,rating:true,comment:true,book:{select:{title:true}},user:{select:{name:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(page-1)*40,take:40}),
          db.review.count({where}),
        ]);
        return json({items,total,take:40});
      }
      if(item==='readers') {
        const search=query.get('q')?.trim().slice(0,100);
        const page=Math.max(1,Math.min(10000,Number.parseInt(query.get('page')??'1',10)||1));
        const where:Prisma.UserWhereInput={role:'READER',...(search?{OR:[{name:{contains:search,mode:'insensitive'}},{email:{contains:search,mode:'insensitive'}}]}:{})};
        const [rows,total]=await db.$transaction([
          db.user.findMany({where,select:{id:true,name:true,email:true,role:true},orderBy:[{name:'asc'},{id:'asc'}],skip:(page-1)*40,take:40}),
          db.user.count({where}),
        ]);
        return json({items:rows,total,page,take:40});
      }
      if(item==='users') return json(await db.user.findMany({
        select:{id:true,name:true,email:true,role:true},
        where:query.get('q')?{email:{contains:query.get('q')!.slice(0,100),mode:'insensitive'}}:{},
        orderBy:{createdAt:'desc'},take:50,
      }));
      if(item==='copies') return json(await db.bookCopy.findMany({
        include:{book:{select:{title:true}},branch:true},orderBy:{inventory:'asc'},
        where:query.get('q')?{book:{title:{contains:query.get('q')!.slice(0,100),mode:'insensitive'}}}:{},
        take:80,
      }));
      if(item==='messages') return json(await db.contact.findMany({orderBy:{createdAt:'desc'},take:50}));
      break;
    }
    case 'maintenance': {
      const secret = process.env.CRON_SECRET;
      if (!secret || req.headers.get('authorization') !== 'Bearer '+secret) throw new Fault(401,'SIGN_IN');
      const expired = await cleanExpired();
      await db.rateLimit.deleteMany({where:{expiresAt:{lt:new Date()}}});
      await db.session.deleteMany({where:{expiresAt:{lt:new Date()}}});
      await db.passwordReset.deleteMany({where:{expiresAt:{lt:new Date()}}});
      return json({expired});
    }
  }
  throw new Fault(404,'NOT_FOUND');
}

async function mutate(req:NextRequest,path:string[]) {
  const [area, item, sub] = path;
  const expectedOrigin = process.env.APP_ORIGIN || req.nextUrl.origin;
  if (req.headers.get('origin') !== expectedOrigin) throw new Fault(403,'FORBIDDEN');
  const raw = await req.text();
  if (raw.length > 16000) throw new Fault(400,'VALIDATION');
  const body: unknown = raw ? JSON.parse(raw) : {};
  if (area==='auth') {
    if (item==='request-reset' && req.method==='POST') {
      const apiKey=process.env.RESEND_API_KEY;
      const sender=process.env.RESET_FROM;
      const appOrigin=process.env.APP_ORIGIN;
      if(!apiKey||!sender||!appOrigin) throw new Fault(503,'EMAIL_UNAVAILABLE');
      const input=validBody(z.object({email}),body);
      await rate('reset:'+input.email,3);
      const user=await db.user.findUnique({where:{email:input.email},select:{id:true,email:true}});
      if(user){
        const token=randomBytes(32).toString('hex');
        const record=await db.passwordReset.create({data:{id:digest(token),userId:user.id,expiresAt:new Date(Date.now()+30*60_000)}});
        const url=new URL('/reset-password',appOrigin);
        url.searchParams.set('token',token);
        const sent=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(5000),
          headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},
          body:JSON.stringify({from:sender,to:[user.email],subject:'LibSearch · Құпиясөзді қалпына келтіру',
            text:'Сілтеме 30 минут жарамды. Егер сұраныс жібермесеңіз, бұл хатты елемеңіз.\n'+url.href}),
        }).catch(()=>null);
        if(!sent?.ok) await db.passwordReset.deleteMany({where:{id:record.id}});
      }
      return json(null,202);
    }
    if (item==='reset' && req.method==='POST') {
      const input=validBody(z.object({token:z.string().regex(/^[a-f0-9]{64}$/),password:credentials.shape.password}),body);
      const resetId=digest(input.token);
      const record=await db.passwordReset.findUnique({where:{id:resetId}});
      if(!record||record.expiresAt<=new Date()) throw new Fault(400,'RESET_TOKEN');
      const passwordHash=await hashPassword(input.password);
      await db.$transaction(async tx=>{
        const consumed=await tx.passwordReset.deleteMany({where:{id:resetId,expiresAt:{gt:new Date()}}});
        if(!consumed.count) throw new Fault(400,'RESET_TOKEN');
        await tx.user.update({where:{id:record.userId},data:{passwordHash}});
        await tx.session.deleteMany({where:{userId:record.userId}});
        await tx.passwordReset.deleteMany({where:{userId:record.userId}});
      });
      return json(null);
    }
    if (item==='logout' && req.method==='POST') {
      const token=req.cookies.get(cookieName)?.value;
      if(token) await db.session.deleteMany({where:{id:digest(token)}});
      const response=json(null);
      response.cookies.delete(cookieName);
      return response;
    }
    if (!['login','register'].includes(item) || req.method!=='POST') throw new Fault(404,'NOT_FOUND');
    const schema = credentials.extend({name:text(90).optional()});
    const input=validBody(schema,body);
    const clientIP = req.headers.get('x-vercel-forwarded-for')?.split(',')[0] || 'local';
    await rate('auth-ip:'+clientIP,80);
    await rate('auth:'+input.email,12);
    let user=await db.user.findUnique({where:{email:input.email}});
    if (item==='register') {
      if (!input.name || input.email.endsWith('@libsearch.test')) throw new Fault(400,'VALIDATION');
      if (user) throw new Fault(409,'ACCOUNT_EXISTS');
      user=await db.user.create({data:{email:input.email,name:input.name,passwordHash:await hashPassword(input.password)}});
    } else {
      const dummy='00000000000000000000000000000000:'+ '0'.repeat(128);
      const valid=await verifyPassword(input.password,user?.passwordHash ?? dummy);
      if (!user || !valid) throw new Fault(401,'BAD_CREDENTIALS');
    }
    const response=json({role:user!.role},item==='register'?201:200);
    response.cookies.set(cookieName,await newSession(user!.id),{
      httpOnly:true,sameSite:'lax',secure:expectedOrigin.startsWith('https:'),path:'/',maxAge:sessionSeconds,
    });
    return response;
  }
  if (area==='contact' && req.method==='POST') {
    const input=validBody(z.object({name:text(90),email,subject:text(120),message:text(2000)}),body);
    await rate('contact:'+input.email,4);
    await db.contact.create({data:input});
    return json(null,201);
  }
  const user=await requireUser(area==='admin'?['ADMIN']:area==='librarian'?staff:undefined);
  const userId=user.id;
  const method=req.method;
  if (area==='me' && method==='PATCH' && !item) {
    const input=validBody(z.object({name:text(90)}),body);
    await db.user.update({where:{id:userId},data:input});
    return json(null);
  }
  if (area==='reservations' && method==='POST' && !item) {
    const input=validBody(z.object({bookId:id,branchId:id.optional()}),body);
    return json(await reserve(userId,input.bookId,input.branchId),201);
  }
  if (area==='reservations' && method==='PATCH' && item && sub==='cancel') {
    await transition(userId,item,'cancel',false); return json(null);
  }
  if (area==='librarian' && method==='PATCH' && item==='copies' && sub) {
    const {status}=validBody(z.object({status:z.enum(['AVAILABLE','REPAIR','REMOVED'])}),body);
    await changeCopy(userId,sub,status);return json(null);
  }
  if (area==='librarian' && method==='PATCH' && sub) {
    const action=validBody(z.enum(['ready','issue','return']),sub);
    await transition(userId,item,action,true); return json(null);
  }
  if (area==='favorites' && method==='POST') {
    const {bookId}=validBody(z.object({bookId:id}),body);
    if (!await db.book.findFirst({where:{id:bookId,archivedAt:null},select:{id:true}})) throw new Fault(404,'NOT_FOUND');
    await db.favorite.upsert({where:{userId_bookId:{userId,bookId}},update:{},create:{userId,bookId}});
    return json(null,201);
  }
  if (area==='favorites' && method==='DELETE' && item) {
    await db.favorite.deleteMany({where:{userId,bookId:item}});return json(null);
  }
  if (area==='waitlist' && method==='POST') {
    const {bookId,branchId}=validBody(z.object({bookId:id,branchId:id.optional()}),body);
    await cleanExpired();
    await circulation(async tx => {
      const book=await tx.book.findFirst({where:{id:bookId,archivedAt:null},include:{copies:{where:{branchId},select:{status:true}}}});
      if (!book || !book.copies.some(copy=>['HELD','ISSUED','AVAILABLE'].includes(copy.status))) throw new Fault(404,'NOT_FOUND');
      if (book.copies.some(copy=>copy.status==='AVAILABLE')) throw new Fault(409,'AVAILABLE');
      if (await tx.reservation.findFirst({where:{userId,status:{in:['CONFIRMED','READY','ISSUED']},copy:{bookId}}})) throw new Fault(409,'DUPLICATE');
      await tx.waitlist.upsert({where:{userId_bookId:{userId,bookId}},update:{},create:{userId,bookId,branchId}});
    });
    return json(null,201);
  }
  if (area==='waitlist' && method==='DELETE' && item) {
    await db.waitlist.deleteMany({where:{userId,bookId:item}});return json(null);
  }
  if (area==='notifications' && method==='PATCH' && item) {
    await db.notification.updateMany({where:{id:item,userId},data:{read:true}});return json(null);
  }
  if (area==='collections' && method==='POST') {
    const input=validBody(z.object({name:text(80),bookId:id.optional()}),body);
    const collection=await db.collection.upsert({where:{userId_name:{userId,name:input.name}},update:{},create:{userId,name:input.name}});
    if(input.bookId) await db.collectionBook.upsert({where:{collectionId_bookId:{collectionId:collection.id,bookId:input.bookId}},update:{},create:{collectionId:collection.id,bookId:input.bookId}});
    return json(null,201);
  }
  if (area==='reviews' && method==='POST') {
    const input=validBody(z.object({bookId:id,rating:z.int().min(1).max(5),comment:text(1000)}),body);
    if (!await db.book.findFirst({where:{id:input.bookId,archivedAt:null},select:{id:true}})) throw new Fault(404,'NOT_FOUND');
    await db.review.upsert({where:{userId_bookId:{userId,bookId:input.bookId}},create:{...input,userId},update:{rating:input.rating,comment:input.comment,approved:false}});
    return json(null,201);
  }
  if (area==='admin') {
    if(item==='users'&&sub&&method==='PATCH'){
      const {role}=validBody(z.object({role:z.enum(['READER','LIBRARIAN','ADMIN'])}),body);
      if(userId===sub)throw new Fault(409,'FORBIDDEN');
      await db.$transaction([
        db.user.update({where:{id:sub},data:{role}}),
        db.session.deleteMany({where:{userId:sub}}),
        db.auditLog.create({data:{actorId:userId,action:'role-'+role,entityId:sub}}),
      ]);
      return json(null);
    }
    if(item==='branches'&&(method==='POST'||method==='PATCH')){
      const input=validBody(z.object({name:text(90),address:text(160).optional(),hours:text(120).optional()}),body);
      const branch=await db.$transaction(async tx=>{
        const row=method==='PATCH'&&sub?await tx.branch.update({where:{id:sub},data:{...input,address:input.address??null,hours:input.hours??null}}):await tx.branch.create({data:{...input,id:randomUUID()}});
        await tx.auditLog.create({data:{actorId:userId,action:'branch-save',entityId:row.id}});
        return row;
      });
      return json(branch,method==='POST'?201:200);
    }
    if (item==='books' && ['POST','PATCH'].includes(method)) {
      const input=validBody(bookInput.extend({
        copyCount:z.int().min(0).max(100).default(0),branchId:id.optional(),shelf:text(25).optional(),
        archived:z.boolean().default(false),coverId:z.int().positive().optional(),sourceKey:z.string().regex(/^\/works\/OL\d+W$/).optional(),
      }),body);
      const {copyCount,branchId,shelf,archived,coverId,sourceKey,...fields}=input;
      const row=await circulation(async tx => {
        if (method==='PATCH' && !sub) throw new Fault(404,'NOT_FOUND');
        if (archived && sub && await tx.bookCopy.count({where:{bookId:sub,status:{in:['HELD','ISSUED']}}})) throw new Fault(409,'ACTIVE_COPIES');
        if (copyCount && (!branchId || !await tx.branch.findUnique({where:{id:branchId}}))) throw new Fault(400,'VALIDATION');
        const data={...fields,isbn:fields.isbn?.replaceAll('-','') || null,publisher:fields.publisher || null,year:fields.year ?? null,
          pages:fields.pages ?? null,archivedAt:archived?new Date():null,
          ...(coverId?{coverUrl:`https://covers.openlibrary.org/b/id/${coverId}-M.jpg?default=false`}:{}),
          ...(sourceKey?{sourceUrl:'https://openlibrary.org'+sourceKey}:{})};
        const current=sub?await tx.book.findUnique({where:{id:sub},select:{isbn:true,publisher:true,year:true,pages:true}}):null;
        const editionChanged=current&&(['isbn','publisher','year','pages'] as const).some(key=>current[key]!==data[key]);
        const book=sub ? await tx.book.update({where:{id:sub},data:{...data,...(editionChanged?{editionTitle:null,editionUrl:null}:{})}}) : await tx.book.create({data:{...data,slug:randomUUID()}});
        if (copyCount && branchId) await tx.bookCopy.createMany({data:Array.from({length:copyCount},()=>({bookId:book.id,branchId,shelf,inventory:randomUUID()}))});
        await tx.auditLog.create({data:{actorId:userId,action:archived?'archive-book':sub?'edit-book':'add-book',entityId:book.id}});
        return book;
      });
      return json(row,sub?200:201);
    }
    if (item==='settings' && method==='PATCH') {
      const input=validBody(z.object({holdMinutes:z.int().min(5).max(1440),maxHolds:z.int().min(1).max(25),loanDays:z.int().min(1).max(90)}),body);
      await db.$transaction(Object.entries(input).map(([key,value])=>db.setting.upsert({where:{key},update:{value},create:{key,value}})));
      return json(null);
    }
    if (item==='reviews' && sub && method==='PATCH') {
      await db.review.update({where:{id:sub},data:{approved:true}});return json(null);
    }
  }
  throw new Fault(404,'NOT_FOUND');
}

type Context = { params:Promise<{path:string[]}> };
async function handle(req:NextRequest,context:Context) {
  try {
    const {path}=await context.params;
    return await (req.method==='GET'?get(req,path):mutate(req,path));
  } catch (error) {
    if (error instanceof Fault) return NextResponse.json({error:error.code},{status:error.status});
    if (error instanceof SyntaxError) return NextResponse.json({error:'VALIDATION'},{status:400});
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002','P2003','P2025'].includes(error.code)) {
      return NextResponse.json({error:error.code==='P2025'?'NOT_FOUND':'CONFLICT'},{status:error.code==='P2025'?404:409});
    }
    console.error('LibSearch request failed',error instanceof Error ? error.name : 'Unknown error');
    return NextResponse.json({error:'SERVER'},{status:500});
  }
}
export {handle as GET,handle as POST,handle as PATCH,handle as DELETE};
