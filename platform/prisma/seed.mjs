import { PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
const db = new PrismaClient();
const input = name => readFile(new URL(name, import.meta.url), 'utf8').then(JSON.parse);
try {
  await db.branch.upsert({ where: { id: 'demo' }, update: {}, create: { id: 'demo', name: 'Оқу филиалы · демо' } });
  const initial = await input('initial-books.json');
  const extra = [
    [13,'Ұлпан','Ғабит Мүсірепов','Қазақ әдебиеті',null,2,'Қазақ қоғамындағы Ұлпанның өмірі.'],
    [14,'Бақытсыз Жамал','Міржақып Дулатұлы','Қазақ әдебиеті',null,1,'Жамалдың тағдыры арқылы қоғам мәселелерін қозғайтын роман.'],
  ];
  for (const [id,title,author,category,year,copies,description] of [...initial,...extra]) {
    const slug = `kazakh-${id}`;
    const book = await db.book.upsert({ where: { slug }, update: {}, create: { slug,title,author,category,year,description,language:'Қазақша' } });
    for (let index=1;index<=copies;index++) {
      const inventory = `LS-${id}-${index}`;
      await db.bookCopy.upsert({ where:{inventory},update:{},create:{inventory,bookId:book.id,branchId:'demo',shelf:`A-${id}`} });
    }
  }
  const external = await input('open-library.json');
  await db.book.createMany({ data:external, skipDuplicates:true });
  for (const [role,password] of [['ADMIN',process.env.DEMO_ADMIN_PASSWORD],['LIBRARIAN',process.env.DEMO_LIBRARIAN_PASSWORD]]) {
    if (!password || process.env.VERCEL_ENV === 'production') continue;
    if (password.length<12) throw new Error(`Choose at least 12 characters for ${role}`);
    const salt = randomBytes(16).toString('hex');
    const email = role.toLowerCase()+'@libsearch.test';
    const passwordHash = salt+':'+scryptSync(password,salt,64).toString('hex');
    const user = await db.user.upsert({where:{email},update:{},create:{email,name:role==='ADMIN'?'Демо әкімші':'Демо кітапханашы',role,passwordHash}});
    if (process.env.VERCEL_ENV === 'preview' && user.role === role) {
      const [oldSalt, oldHash] = user.passwordHash.split(':');
      const expected = Buffer.from(oldHash ?? '', 'hex');
      if (expected.length !== 64 || !timingSafeEqual(expected, scryptSync(password, oldSalt, 64))) {
        await db.$transaction([
          db.user.update({where:{id:user.id},data:{passwordHash}}),
          db.session.deleteMany({where:{userId:user.id}}),
        ]);
      }
    }
    console.log(`Demo ${role} account initialized.`);
  }
  console.log(`Seeded ${await db.book.count()} catalog records; availability is counted from local copies.`);
} finally {
  await db.$disconnect();
}
