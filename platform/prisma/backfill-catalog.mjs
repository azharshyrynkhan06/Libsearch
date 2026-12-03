import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const db = new PrismaClient();
const apply = process.argv.includes('--apply');
const demo = process.argv.includes('--demo-stock');
if (apply && process.env.LIBSEARCH_BACKUP_VERIFIED !== '1') {
  throw new Error('Verify the target database backup and set LIBSEARCH_BACKUP_VERIFIED=1 before applying.');
}
const input = name => readFile(new URL(name, import.meta.url), 'utf8').then(JSON.parse);
const records = new Map((await input('edition-metadata.json')).map(item => [item.slug,item]));
const originals = new Map((await input('initial-books.json')).map(row => ['kazakh-'+row[0],{category:row[3],year:row[4]}]));
for (const row of await input('open-library.json')) originals.set(row.slug,row);

const defaultBranches = [
  {id:'demo',name:'LibSearch — Оқу филиалы'},
  {id:'demo-central',name:'LibSearch — Орталық кітапхана'},
  {id:'demo-research',name:'LibSearch — Ғылыми кітапхана'},
  {id:'demo-city',name:'LibSearch — Қалалық филиал'},
];
const ranges = {
  'Қазақ әдебиеті':[40,80], 'Әлем әдебиеті':[30,70], 'Ғылым және білім':[20,50],
  'Ақпараттық технологиялар':[30,60], 'Оқу құралдары':[40,80], 'Психология':[25,60], 'Тарих':[25,50],
};
const popular = new Set(['kazakh-1','kazakh-2','kazakh-3','kazakh-5','kazakh-6','ol362427w']);
const checksum = s => createHash('sha256').update(s).digest().readUInt32BE(0);
const normalizeIsbn = value => value?.replace(/[^0-9X]/gi,'').toUpperCase();
function comparableIsbn(value) {
  const isbn = normalizeIsbn(value);
  if (isbn?.length !== 10) return isbn;
  const prefix = '978'+isbn.slice(0,9);
  const sum = [...prefix].reduce((total,digit,i)=>total+Number(digit)*(i%2===0?1:3),0);
  return prefix+(10-sum%10)%10;
}

function editionChanges(book, usedIsbn) {
  const found = records.get(book.slug);
  if (!found) return {};
  const old = originals.get(book.slug);
  const updates = {};
  for (const field of ['titleRu','titleEn','descriptionRu','descriptionEn','description','coverUrl']) {
    if (!book[field] && found[field]) updates[field] = found[field];
  }
  if (found.category && old?.category === book.category) updates.category = found.category;
  if (found.language && (!book.language || book.language==='—' || book.language==='Аударма')) updates.language = found.language;
  const candidate = comparableIsbn(found.isbn);
  const existing = comparableIsbn(book.isbn);
  // Existing editorial choices take precedence unless the edition is identifiable.
  const matchingIsbn = candidate && existing === candidate;
  const seedYear = book.year == null || book.year === old?.year;
  const blankEdition = !book.isbn && !book.publisher && !book.pages && seedYear;
  const conflictingValue = (book.publisher && found.publisher && book.publisher.trim() !== found.publisher.trim())
    || (book.pages && found.pages && book.pages !== found.pages)
    || (book.year && found.year && book.year !== found.year && !seedYear);
  if ((matchingIsbn || blankEdition) && !conflictingValue && !book.editionUrl) {
    if (!book.isbn && candidate && !usedIsbn.has(candidate)) updates.isbn = found.isbn;
    if (!book.publisher && found.publisher) updates.publisher = found.publisher;
    if (!book.pages && found.pages) updates.pages = found.pages;
    if (found.year && seedYear && found.year !== book.year && !book.firstPublishedYear && old?.year && book.year === old.year) {
      updates.firstPublishedYear = book.year;
    }
    if (found.year && seedYear && (updates.isbn || matchingIsbn || found.publisher || found.pages)) updates.year = found.year;
    if (found.editionUrl) updates.editionUrl = found.editionUrl;
    if (found.editionTitle) updates.editionTitle = found.editionTitle;
  }
  return Object.fromEntries(Object.entries(updates).filter(([key,value])=>value!==book[key]));
}

function targets(book, branches) {
  const [min,max] = popular.has(book.slug) || book._count.favorites>=5 ? [60,100] : ranges[book.category] ?? [20,50];
  const total=Math.max(branches.length, min + checksum(book.slug)%(max-min+1));
  return branches.map((branch,index)=>[branch,Math.floor(total/branches.length)+(index<total%branches.length?1:0)]);
}

try {
  const summary = { mode:apply?'apply':'dry-run', books:0, metadataUpdated:0, booksReceivingCopies:0, copiesAdded:0, branches:{}, completeMetadata:0, incomplete:[] };
  const branches = await db.branch.findMany({orderBy:{id:'asc'}});
  if (demo && !branches.some(branch=>branch.id==='demo')) throw new Error('The seeded demo branch is required for generating demo copies.');
  if (demo && branches.every(branch=>defaultBranches.some(item=>item.id===branch.id))) {
    for (const branch of defaultBranches) if (!branches.some(row=>row.id===branch.id)) {
      if (apply) await db.branch.upsert({where:{id:branch.id},create:branch,update:{}});
      branches.push(branch);
    }
  }
  branches.sort((a,b)=>a.id.localeCompare(b.id));
  const counts = new Map();
  for (const branch of branches) counts.set(branch.name.trim().toLowerCase(),1+(counts.get(branch.name.trim().toLowerCase())??0));
  const seen = new Map();
  if (demo) for (const branch of branches) {
    const key=branch.name.trim().toLowerCase();
    const seq=(seen.get(key)??0)+1;
    seen.set(key,seq);
    const name=branch.id==='demo'&&/^Оқу филиалы\s*·\s*демо$/iu.test(branch.name)
      ? defaultBranches[0].name : (counts.get(key)>1&&seq>1?branch.name.trim()+' · '+seq:branch.name);
    if (apply && name!==branch.name) await db.branch.update({where:{id:branch.id},data:{name}});
    branch.name=name;
    summary.branches[branch.id]={name,added:0};
  }

  const books = await db.book.findMany({where:{archivedAt:null},include:{_count:{select:{favorites:true}}},orderBy:{slug:'asc'}});
  const known=new Set((await db.book.findMany({where:{isbn:{not:null}},select:{isbn:true}})).map(row=>comparableIsbn(row.isbn)));
  summary.books=books.length;
  for (let index=0;index<books.length;index+=30) {
    const current=books.slice(index,index+30);
    const work=async tx=>{
      if (apply) await tx.$executeRaw`SELECT pg_advisory_xact_lock(6027641)`;
      const inventory = demo ? await tx.bookCopy.findMany({where:{bookId:{in:current.map(book=>book.id)}},select:{bookId:true,branchId:true,inventory:true,status:true}}) : [];
      const copyRows=[];
      for (const book of current) {
        const updates=editionChanges(book,known);
        if (Object.keys(updates).length) {
          if (apply) await tx.book.update({where:{id:book.id},data:updates});
          summary.metadataUpdated++;
          if (updates.isbn) known.add(comparableIsbn(updates.isbn));
        }
        const result={...book,...updates};
        const missing=['isbn','publisher','year','pages'].filter(field=>!result[field]);
        if (!missing.length && result.editionUrl) summary.completeMetadata++;
        else summary.incomplete.push({slug:book.slug,title:book.title,missing,source:result.editionUrl??result.sourceUrl});
        if (!demo) continue;
        const before=copyRows.length;
        const owned=inventory.filter(row=>row.bookId===book.id);
        for (const [branch,target] of targets(result,branches)) {
          const copies=owned.filter(row=>row.branchId===branch.id);
          const deficit=Math.max(0,target-copies.filter(row=>row.status!=='REMOVED').length);
          const used=new Set(copies.map(row=>row.inventory));
          const prefix='DEMO-'+checksum(book.id+':'+branch.id).toString(36)+'-'+book.id+'-'+branch.id+'-';
          const shelf='D-'+String(checksum(result.category)%24+1).padStart(2,'0');
          for(let slot=1,added=0;added<deficit;slot++){
            const inventory=prefix+String(slot).padStart(3,'0');
            if(used.has(inventory)) continue;
            copyRows.push({bookId:book.id,branchId:branch.id,inventory,shelf,status:'AVAILABLE'});
            summary.branches[branch.id].added++;
            added++;
          }
        }
        if(copyRows.length>before) summary.booksReceivingCopies++;
      }
      if(apply && copyRows.length) {
        const created=await tx.bookCopy.createMany({data:copyRows,skipDuplicates:true});
        if(created.count!==copyRows.length)throw new Error('Unexpected duplicate inventory code in backfill batch.');
      }
      summary.copiesAdded+=copyRows.length;
    };
    if (apply) await db.$transaction(work,{timeout:30000,maxWait:15000});
    else await work(db);
  }
  console.log(JSON.stringify(summary,null,2));
} finally {
  await db.$disconnect();
}
