import type { Prisma } from '@prisma/client';
import { db } from './db';
export const pageSizes = [12,24,48];
export const sorts = ['relevance','newest','name','name-desc','year','popular','rating'] as const;

export async function catalog(query: URLSearchParams, limit?:number) {
  const q = (query.get('q') || '').trim().slice(0,120);
  const take = limit ?? (pageSizes.includes(Number(query.get('size'))) ? Number(query.get('size')) : 12);
  const page = Math.max(1, Math.min(500, parseInt(query.get('page') || '1',10) || 1));
  const year = Number(query.get('year'));
  const isbn = q.replace(/[\s-]/g,'');
  const where:Prisma.BookWhereInput = {
    archivedAt:null,
    AND: q ? q.split(/\s+/).map(term => ({
      OR:[...(['title','titleRu','titleEn','author','publisher','category','description','descriptionRu','descriptionEn'] as const).map(field => ({[field]:{contains:term,mode:'insensitive' as const}})),
          {isbn:{contains:isbn}}, ...(Number.isInteger(Number(term)) ? [{year:Number(term)}] : [])],
    })) : undefined,
    category:query.get('category') || undefined, language:query.get('language') || undefined,
    format:query.get('format') || undefined,
    author:query.get('author') || undefined, publisher:query.get('publisher') || undefined,
    year:Number.isInteger(year) && year >= 1 && year <= 9999 ? year : undefined,
  };
  const availability = query.get('availability');
  const branchId = query.get('branch') || undefined;
  if (availability === 'yes') where.copies = {some:{status:'AVAILABLE',branchId}};
  else if (availability === 'no') {
    where.copies = {none:{status:'AVAILABLE',branchId},...(branchId ? {some:{branchId,status:{not:'REMOVED'}}} : {})};
  } else if (branchId) where.copies = {some:{branchId,status:{not:'REMOVED'}}};
  const order:Prisma.BookOrderByWithRelationInput = ({
    newest:{createdAt:'desc'}, name:{title:'asc'}, 'name-desc':{title:'desc'},
    year:{year:{sort:'desc',nulls:'last'}}, popular:{favorites:{_count:'desc'}},rating:{reviews:{_count:'desc'}},
  } as const)[query.get('sort') as 'name'] ?? {createdAt:'asc'};
  const include = {
    _count:{select:{copies:{where:{status:'AVAILABLE',branchId}},reviews:{where:{approved:true}}}},
  } satisfies Prisma.BookInclude;
  let [items,total] = await db.$transaction([
    db.book.findMany({where,orderBy:[order,{id:'asc'}],skip:(page-1)*take,take,include}),
    db.book.count({where}),
  ]);
  if (!total && q.length >= 3 && !/^\d+$/.test(isbn)) {
    const candidates = await db.$queryRaw<{id:string}[]>`
      SELECT "id" FROM "Book"
      WHERE "archivedAt" IS NULL
        AND (lower("title") % lower(${q}) OR lower("author") % lower(${q}))
      ORDER BY greatest(similarity(lower("title"), lower(${q})), similarity(lower("author"), lower(${q}))) DESC, "id"
      LIMIT 100
    `;
    if (candidates.length) {
      const {AND: _exact, ...filters} = where;
      const matching = await db.book.findMany({where:{...filters,id:{in:candidates.map(row=>row.id)}},include});
      const ranked = new Map(matching.map(row=>[row.id,row]));
      const eligible = candidates.flatMap(({id})=>ranked.has(id)?[ranked.get(id)!]:[]);
      total = eligible.length;
      items = eligible.slice((page-1)*take,page*take);
      return {items,total,page,take,fuzzy:true};
    }
  }
  return {items,total,page,take,fuzzy:false};
}
