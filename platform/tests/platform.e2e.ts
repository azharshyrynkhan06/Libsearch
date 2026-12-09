import { test, expect, type APIRequestContext } from '@playwright/test';
import { db } from '../lib/db';

const origin=process.env.TEST_ORIGIN || 'http://localhost:3000';
const identity=Date.now().toString(36);
const password='test-password-with-12';
const headers={origin};
const send=(context:APIRequestContext,path:string,data?:unknown,method='POST')=>context.fetch('/api/'+path,{method,headers,data});
const payload=async <T>(response:Awaited<ReturnType<APIRequestContext['get']>>)=>((await response.json()) as {data:T}).data;
type TestBook={id:string;slug:string;title:string;description:string;copies:{status:string}[];reviews:unknown[]};
type TestHold={id:string;status:string;code:string};
type TestSearch={items:{id:string}[];total:number};
test.afterAll(()=>db.$disconnect());

test('public pages render at seven widths; language and dark mode persist',async({page})=>{
  await page.route('https://fonts.googleapis.com/**',route=>route.abort());
  await page.route('https://covers.openlibrary.org/**',route=>route.abort());
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Кітап әлеміне жол аш'})).toBeVisible();
  await expect(page.getByText('Каталогтағы кітап')).toBeVisible();
  await page.getByLabel('Тіл',{exact:true}).selectOption('en');
  await expect(page.getByRole('heading',{name:'Open a world of books'})).toBeVisible();
  await page.getByLabel('Toggle theme').click();
  const theme=await page.locator('html').getAttribute('data-theme');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme!);
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  for(const width of [1920,1440,1280,1024,768,390,360]){
    await page.setViewportSize({width,height:900});
    for(const path of ['/','/catalog?q=Абай','/books/kazakh-1']){
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});

test('real circulation and role boundaries',async({playwright})=>{
  test.skip(!process.env.DEMO_ADMIN_PASSWORD||!process.env.DEMO_LIBRARIAN_PASSWORD,'Requires provisioned test staff');
  const root=await playwright.request.newContext({baseURL:origin});
  const admin=await playwright.request.newContext({baseURL:origin});
  const librarian=await playwright.request.newContext({baseURL:origin});
  const reader=await playwright.request.newContext({baseURL:origin});
  const other=await playwright.request.newContext({baseURL:origin});
  const readers=[reader,other];
  expect((await send(reader,'auth/login',{email:`user-${identity}@example.test`,password})).status()).toBe(401);
  for(const [i,context] of readers.entries()){
    expect((await send(context,'auth/register',{name:'Test Reader '+i,email:`user-${i}-${identity}@example.test`,password})).status()).toBe(201);
    expect((await context.get('/api/admin/stats')).status()).toBe(403);
  }
  const login=await send(admin,'auth/login',{email:'admin@libsearch.test',password:process.env.DEMO_ADMIN_PASSWORD});
  expect(login.status()).toBe(200);
  expect(login.headers()['set-cookie']).toContain('HttpOnly');
  expect((await send(librarian,'auth/login',{email:'librarian@libsearch.test',password:process.env.DEMO_LIBRARIAN_PASSWORD})).status()).toBe(200);
  expect((await librarian.get('/api/admin/stats')).status()).toBe(403);
  expect((await root.get('/api/reservations/me')).status()).toBe(401);
  expect((await reader.post('/api/favorites',{data:{bookId:'unused'}})).status()).toBe(403);
  const newBook={title:'Integration Book '+identity,author:'Test Author '+identity,category:'Тарих',language:'Қазақша',year:2024,copyCount:1,branchId:'demo'};
  const created=await send(admin,'admin/books',newBook);
  expect(created.status()).toBe(201);
  const book=await payload<TestBook>(created);
  const edit=await send(admin,'admin/books/'+book.id,{...newBook,copyCount:0,description:'Updated'},'PATCH');
  expect(edit.status()).toBe(200);
  expect((await payload<TestBook>(await root.get('/api/books/'+book.slug))).description).toBe('Updated');
  const search=await payload<TestSearch>(await root.get('/api/books?'+new URLSearchParams({q:newBook.author,category:'Тарих',language:'Қазақша',availability:'yes'})));
  expect(search.items.some((row:{id:string})=>row.id===book.id)).toBe(true);
  const byTitle=await payload<TestSearch>(await root.get('/api/books?'+new URLSearchParams({q:newBook.title})));
  expect(byTitle.total).toBe(1);
  const requests=await Promise.all(readers.map(context=>send(context,'reservations',{bookId:book.id,branchId:'demo'})));
  expect(requests.map(response=>response.status()).sort()).toEqual([201,409]);
  const winner=requests.findIndex(response=>response.status()===201);
  const holder=readers[winner],waiting=readers[1-winner];
  const reserved=await payload<TestHold>(requests[winner]);
  expect((await send(waiting,'reservations/'+reserved.id+'/cancel',{},'PATCH')).status()).toBe(404);
  expect((await send(waiting,'waitlist',{bookId:book.id,branchId:'demo'})).status()).toBe(201);
  expect((await send(waiting,'waitlist',{bookId:book.id,branchId:'demo'})).status()).toBe(201);
  const staffWaitlist=await payload<{bookId:string;branchId:string;status:string;position:number;createdAt:string}[]>(await librarian.get('/api/librarian/waitlist'));
  expect(staffWaitlist.filter(row=>row.bookId===book.id)).toHaveLength(1);
  expect(staffWaitlist.find(row=>row.bookId===book.id)).toMatchObject({branchId:'demo',status:'QUEUED',position:1,createdAt:expect.any(String)});
  for (const [context,mode] of [[admin,'admin'],[librarian,'librarian']] as const) {
    const data=await payload<{rows:TestHold[]}>(await context.get('/api/'+mode+'/circulation?'+new URLSearchParams({code:reserved.code,status:'CONFIRMED'})));
    expect(data.rows).toHaveLength(1);
    expect(data.rows[0]).toMatchObject({id:reserved.id,status:'CONFIRMED'});
  }
  expect((await reader.get('/api/librarian/circulation')).status()).toBe(403);
  expect((await payload<{position:number}[]>(await waiting.get('/api/waitlist')))[0].position).toBe(1);
  expect((await send(holder,'reservations/'+reserved.id+'/cancel',{},'PATCH')).status()).toBe(200);
  const promoted=(await payload<TestHold[]>(await waiting.get('/api/reservations/me')))[0];
  expect(promoted.status).toBe('CONFIRMED');
  expect(await payload<{kind:string}[]>(await waiting.get('/api/notifications'))).toContainEqual(expect.objectContaining({kind:'QUEUE_READY'}));
  expect((await send(librarian,'librarian/'+promoted.id+'/ready',{},'PATCH')).status()).toBe(200);
  expect((await payload<TestHold[]>(await waiting.get('/api/reservations/me')))[0].status).toBe('READY');
  expect((await send(librarian,'librarian/'+promoted.id+'/issue',{},'PATCH')).status()).toBe(200);
  expect((await send(librarian,'librarian/'+promoted.id+'/return',{},'PATCH')).status()).toBe(200);
  expect((await send(holder,'favorites',{bookId:book.id})).status()).toBe(201);
  expect((await payload<unknown[]>(await holder.get('/api/favorites')))).toHaveLength(1);
  expect((await send(holder,'favorites/'+book.id,undefined,'DELETE')).status()).toBe(200);
  expect((await payload<unknown[]>(await holder.get('/api/favorites')))).toHaveLength(0);
  expect((await send(holder,'reviews',{bookId:book.id,rating:5,comment:'A reviewed title'})).status()).toBe(201);
  expect((await payload<TestBook>(await root.get('/api/books/'+book.slug))).reviews).toHaveLength(0);
  const adminStats=await payload<{reviews:{id:string;book:{title:string}}[]}>(await admin.get('/api/admin/stats'));
  const pending=adminStats.reviews.find((row:{book:{title:string}})=>row.book.title===book.title);
  expect((await send(admin,'admin/reviews/'+pending!.id,{},'PATCH')).status()).toBe(200);
  expect((await payload<TestBook>(await root.get('/api/books/'+book.slug))).reviews).toHaveLength(1);
  const expiring=await payload<TestHold>(await send(holder,'reservations',{bookId:book.id}));
  await db.reservation.update({where:{id:expiring.id},data:{expiresAt:new Date(Date.now()-60_000)}});
  const renewed=await payload<TestBook>(await root.get('/api/books/'+book.slug));
  expect(renewed.copies[0].status).toBe('AVAILABLE');
  expect((await payload<TestHold[]>(await holder.get('/api/reservations/me')))[0].status).toBe('EXPIRED');
  expect((await send(holder,'auth/logout')).status()).toBe(200);
  expect((await holder.get('/api/reservations/me')).status()).toBe(401);
});


test('password visibility is independent and keeps the entered values',async({page})=>{
  const exceptions:string[]=[];
  page.on('pageerror',error=>exceptions.push(error.message));
  await page.goto('/register');
  const passwordField=page.locator('input[name=password]');
  const repeatField=page.locator('input[name=repeat]');
  await passwordField.fill(password);
  await repeatField.fill(password);
  await expect(passwordField).toHaveAttribute('type','password');
  await page.getByRole('button',{name:'Құпиясөзді көрсету',exact:true}).first().click();
  await expect(passwordField).toHaveAttribute('type','text');
  await expect(repeatField).toHaveAttribute('type','password');
  await page.getByRole('button',{name:'Құпиясөзді көрсету',exact:true}).click();
  await expect(repeatField).toHaveAttribute('type','text');
  await page.getByRole('button',{name:'Құпиясөзді жасыру',exact:true}).first().click();
  await expect(passwordField).toHaveAttribute('type','password');
  await expect(passwordField).toHaveValue(password);
  await expect(repeatField).toHaveValue(password);
  await expect(page).toHaveURL(/\/register$/);
  expect(exceptions).toEqual([]);
});

test('staff pages render the shared catalogue and reservations',async({page})=>{
  test.skip(!process.env.DEMO_ADMIN_PASSWORD||!process.env.DEMO_LIBRARIAN_PASSWORD,'Requires provisioned test staff');
  const exceptions:string[]=[];
  page.on('pageerror',error=>exceptions.push(error.message));
  await page.route('https://covers.openlibrary.org/**',route=>route.abort());
  await page.route('https://fonts.googleapis.com/**',route=>route.abort());
  const login=await send(page.request,'auth/login',{email:'admin@libsearch.test',password:process.env.DEMO_ADMIN_PASSWORD});
  expect(login.ok()).toBe(true);
  await page.goto('/admin');
  await page.getByRole('button',{name:'Брондар',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Оқырман тарихы'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Күту кезегі'})).toBeVisible();
  await page.getByRole('button',{name:'Кітаптар',exact:true}).click();
  await page.getByRole('textbox',{name:'Кітапты іздеу'}).fill('Абай жолы');
  await page.getByRole('button',{name:'Іздеу',exact:true}).first().click();
  await page.getByRole('listitem').filter({hasText:'Абай жолы'}).getByRole('button',{name:'Өңдеу'}).first().click();
  await expect(page.getByLabel('ISBN')).toHaveValue('9786012001990');
  await expect(page.getByLabel('Бет саны')).toHaveValue('376');
  await expect(page.getByLabel('Баспа',{exact:true})).toHaveValue('Жазушы');
  await send(page.request,'auth/logout');
  expect((await send(page.request,'auth/login',{email:'librarian@libsearch.test',password:process.env.DEMO_LIBRARIAN_PASSWORD})).ok()).toBe(true);
  await page.goto('/librarian');
  await expect(page.locator('.profile-menu summary')).toHaveText('Кітапханашы');
  await page.getByLabel('Тіл',{exact:true}).selectOption('ru');
  await expect(page.locator('.profile-menu summary')).toHaveText('Библиотекарь');
  await page.getByLabel('Язык',{exact:true}).selectOption('en');
  await expect(page.locator('.profile-menu summary')).toHaveText('Librarian');
  await expect(page.getByRole('heading',{name:'Available copies'})).toBeVisible();
  expect(exceptions).toEqual([]);
});
