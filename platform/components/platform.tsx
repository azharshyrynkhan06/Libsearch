'use client';

import Link from 'next/link';
import { ArrowUpRight, Bell, BookOpen, Bookmark, Check, ChevronDown, Heart, Library, List, Menu, Moon, Search, Sun, Users } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { BookAssistant } from './book-assistant';
import { useForm } from 'react-hook-form';
import { Bar, BarChart, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { copyLabel, dateLabel, label, noticeLabel, profileLabel, roleLabel, tr, translated, type Lang, type T } from '@/locales';
import { PasswordField } from './password-field';

type User={id:string;name:string;email:string;role:'READER'|'LIBRARIAN'|'ADMIN'};
type Branch={id:string;name:string;address?:string;hours?:string};
type Review={id:string;rating:number;comment:string};
type Copy={id:string;status:string;shelf?:string;inventory?:string;branch:Branch};
type Book={id:string;slug:string;title:string;author:string;description:string;category:string;language:string;format:string;isbn?:string;publisher?:string;year?:number;pages?:number;coverUrl?:string;sourceUrl?:string;editionUrl?:string;editionTitle?:string;firstPublishedYear?:number;titleRu?:string;titleEn?:string;descriptionRu?:string;descriptionEn?:string;copies?:Copy[];reviews?:Review[];_count?:{copies:number;reviews:number}};
type Stats={books:number;readers:number;available:number;completed:number;holds:number;loans:number;overdue:number};
type Group={category:string;_count:number};
type Hold={id:string;code:string;status:string;expiresAt:string;copy:{book:Book;branch:Branch};loan?:{dueAt:string;returnedAt?:string};user?:{name:string}};
type QueueRow={book:{id:string;title:string};branch?:Branch;position:number;createdAt:string;userId:string;user?:{name:string}};
type Result={items:Book[];total:number;page:number;take:number;fuzzy?:boolean};
const portfolio='https://azharshyrynkhan06.github.io/Libsearch/project.html#materials';
const repo='https://github.com/azharshyrynkhan06/Libsearch';
const errorMessages:Record<string,[string,string,string]>={
  BAD_CREDENTIALS:['Email немесе құпиясөз қате.','Неверный email или пароль.','Incorrect email or password.'],
  ACTIVE_COPIES:['Белсенді брон немесе берілген дана бар.','Есть активная бронь или выданный экземпляр.','There is an active hold or a checked-out copy.'],
  AVAILABLE:['Бос дана бар. Кітапты брондауға болады.','Есть свободный экземпляр. Книгу можно забронировать.','A copy is available to reserve.'],
  TRANSITION:['Бұл әрекетке ағымдағы мәртебе мүмкіндік бермейді.','Операция недоступна для текущего статуса.','This action is unavailable for the current status.'],
  VALIDATION:['Өрістерді тексеріп, қайта енгіз.','Проверьте введённые данные.','Check the entered information.'],
  SIGN_IN:['Алдымен жүйеге кір.','Сначала войдите.','Please sign in first.'],
  FORBIDDEN:['Бұл әрекетке рұқсат жоқ.','Доступ запрещён.','You do not have access.'],
  LIMIT:['Белсенді брон саны шекке жетті.','Достигнут лимит бронирований.','You reached the reservation limit.'],
  DUPLICATE:['Бұл кітап тізімде бар.','Книга уже в списке.','This book is already on your list.'],
  UNAVAILABLE:['Бос дана қалмады.','Свободных экземпляров нет.','No copies are available.'],
  ACCOUNT_EXISTS:['Бұл email тіркелген.','Этот email уже зарегистрирован.','This email is already registered.'],
  RATE_LIMIT:['Тым көп сұрау. Кейін қайтала.','Слишком много запросов.','Too many requests. Try again later.'],
  EMAIL_UNAVAILABLE:['Пошта қызметі бапталмаған.','Почтовая служба не настроена.','Email delivery is not configured.'],
  RESET_TOKEN:['Сілтеменің мерзімі аяқталған немесе ол жарамсыз.','Ссылка недействительна или устарела.','The link is invalid or expired.'],
  NOT_FOUND:['Жазба табылмады.','Запись не найдена.','Record not found.'],
  EXTERNAL_UNAVAILABLE:['Open Library уақытша қолжетімсіз.','Open Library временно недоступна.','Open Library is temporarily unavailable.'],
};
async function api<T>(path:string, options?:RequestInit):Promise<T>{
  const response=await fetch('/api/'+path,{...options,headers:{'Content-Type':'application/json',...options?.headers}});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error || 'SERVER');
  return data.data as T;
}
const change=(path:string, method:string, body?:unknown)=>api(path,{method,body:body===undefined?undefined:JSON.stringify(body)});
function feedback(error:unknown,t:T){
  return t(...(errorMessages[error instanceof Error?error.message:'']??['Әрекетті аяқтау мүмкін болмады. Қайта көр.','Не удалось выполнить действие.','Could not complete the action. Try again.']));
}
function useData<T>(path:string|null,poll=0){
  const [result,setResult]=useState<{path:string;data:T|null;error:unknown}|null>(null);
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    if(!path)return;
    const controller=new AbortController();
    let busy=false;
    const load=()=>{
      if(busy || controller.signal.aborted) return;
      busy=true;
      api<T>(path,{signal:controller.signal}).then(value=>{
        if (!controller.signal.aborted) setResult({path,data:value,error:null});
      }).catch(reason=>{if(!controller.signal.aborted)setResult({path,data:null,error:reason});}).finally(()=>{busy=false;});
    };
    load();
    const timer=poll?setInterval(()=>{if(!document.hidden)load();},poll):undefined;
    if(poll)window.addEventListener('focus',load);
    return ()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',load);};
  },[path,revision,poll]);
  return {data:result?.path===path?result?.data??null:null,error:result?.path===path?result?.error:null,refresh:()=>refresh(v=>v+1)};
}
function Cover({book}:{book:Pick<Book,'title'|'author'|'coverUrl'>}){
  const [failed,setFailed]=useState(false);
  return <div className="cover">
    <div className="cover-fallback" aria-hidden="true"><BookOpen size={26}/><strong>{book.title}</strong><small>{book.author}</small></div>
    {book.coverUrl && !failed && <img src={book.coverUrl} alt="" loading="lazy" onError={()=>setFailed(true)}/>}
  </div>;
}
function Loading(){return <div className="skeletons" aria-busy="true"><i/><i/><i/></div>}
function Empty({children}:{children:ReactNode}){return <div className="empty"><BookOpen aria-hidden="true"/><p>{children}</p></div>}

export function Platform({view,slug}:{view:string;slug?:string}){
  const [lang,setLang]=useState<Lang>('kk');
  const [dark,setDark]=useState(false);
  const [menu,setMenu]=useState(false);
  const [notice,setNotice]=useState('');
  const [user,setUser]=useState<User|null|undefined>();
  const t:T=(kk,ru,en)=>tr(lang,kk,ru,en);
  useEffect(()=>{
    const locale=localStorage.getItem('ls_locale');
    if(locale==='ru'||locale==='en')setLang(locale);
    const theme=localStorage.getItem('ls_theme');
    if(theme==='dark'||(!theme&&matchMedia('(prefers-color-scheme: dark)').matches))setDark(true);
    api<User|null>('me').then(setUser).catch(()=>setUser(null));
  },[]);
  useEffect(()=>{document.documentElement.lang=lang;document.documentElement.dataset.theme=dark?'dark':'light';},[lang,dark]);
  useEffect(()=>{if(!notice)return;const timeout=setTimeout(()=>setNotice(''),4200);return()=>clearTimeout(timeout);},[notice]);
  const notify=(err:unknown)=>setNotice(feedback(err,t));
  const navigation=[
    ['/',t('Басты бет','Главная','Home')],['/catalog',t('Каталог','Каталог','Catalog')],
    ['/#categories',t('Санаттар','Категории','Categories')],['/#new',t('Жаңа кітаптар','Новинки','New arrivals')],
    ['/about',t('Біз туралы','О нас','About')],['/contact',t('Байланыс','Контакты','Contact')],
  ];
  async function logout(){
    try {await change('auth/logout','POST');window.location.assign('/');}
    catch(err){notify(err);}
  }
  return <>
    <a className="skip" href="#content">{t('Мазмұнға өту','К содержанию','Skip to content')}</a>
    <header className="site-header"><div className="wrap nav">
      <Link href="/" className="brand"><img src="/mark.svg" alt="" width="38" height="38"/>LibSearch</Link>
      <button type="button" className="icon menu-toggle" aria-expanded={menu} aria-label={t('Мәзір','Меню','Menu')} onClick={()=>setMenu(!menu)}><Menu/></button>
      <nav className={menu?'nav-links open':'nav-links'} aria-label={t('Негізгі мәзір','Главное меню','Main navigation')}>
        {navigation.map(([href,label])=><Link key={href} href={href} onClick={()=>setMenu(false)} aria-current={href===(view==='home'?'/':'/'+view)?'page':undefined}>{label}</Link>)}
      </nav>
      <div className="nav-tools">
        <Link href="/catalog" className="icon desktop-tool" aria-label={t('Іздеу','Поиск','Search')}><Search size={19}/></Link>
        <Link href="/account#favorites" className="icon desktop-tool" aria-label={t('Таңдаулылар','Избранное','Favorites')}><Heart size={19}/></Link>
                {user&&<Link href="/account#notifications" className="icon desktop-tool" aria-label={t('Хабарландырулар','Уведомления','Notifications')}><Bell size={19}/></Link>}
        <select className="locale"  aria-label={t('Тіл','Язык','Language')} value={lang} onChange={e=>{const value=e.target.value as Lang;setLang(value);localStorage.setItem('ls_locale',value);}}><option value="kk">KZ</option><option value="ru">RU</option><option value="en">EN</option></select>
        <button className="icon" type="button" aria-label={t('Тақырыпты ауыстыру','Сменить тему','Toggle theme')} onClick={()=>{setDark(!dark);localStorage.setItem('ls_theme',dark?'light':'dark');}}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button>
        {user?<details className="profile-menu"><summary className="button outline">{profileLabel(user.name,user.role,t)}<ChevronDown size={15}/></summary><div>
          <Link href="/account">{t('Жеке кабинет','Кабинет','Account')}</Link><Link href="/account#reservations">{t('Брондар','Брони','Reservations')}</Link>
          {user.role!=='READER'&&<Link href="/librarian">{t('Кітапханашы','Библиотекарь','Librarian')}</Link>}
          {user.role==='ADMIN'&&<Link href="/admin">{t('Басқару','Управление','Admin')}</Link>}
          <button onClick={logout}>{t('Шығу','Выйти','Sign out')}</button>
        </div></details>:<><Link href="/login" className="text-button">{t('Кіру','Войти','Sign in')}</Link><Link href="/register" className="button desktop-tool">{t('Тіркелу','Регистрация','Register')}</Link></>}
      </div>
    </div></header>
    <main id="content" className="wrap main">
      {view==='home'&&<Home t={t}/>}
      {view==='catalog'&&<><div className="book-assistant-launcher"><BookAssistant t={t}/></div><Catalog t={t}/></>}
      {view==='books'&&slug&&<BookPage t={t} slug={slug} user={user} announce={setNotice}/>}
      {(view==='login'||view==='register')&&<AuthForm t={t} register={view==='register'}/>}
      {view==='reset-password'&&<ResetForm t={t}/>}
      {view==='account'&&(user===undefined?<Loading/>:user?<Account t={t} user={user}/>:<Gate t={t}/>)}
      {view==='librarian'&&(user===undefined?<Loading/>:user&&user.role!=='READER'?<Librarian t={t}/>:<Gate t={t} denied={!!user}/>)}
      {view==='admin'&&(user===undefined?<Loading/>:user?.role==='ADMIN'?<Admin t={t}/>:<Gate t={t} denied={!!user}/>)}
      {view==='about'&&<section className="measure"><h1>{t('LibSearch туралы','О LibSearch','About LibSearch')}</h1><p>{t('LibSearch — кітапты табуға, бос дананы тексеруге және кітапханаға бармай тұрып брондауға арналған сервис.','LibSearch помогает найти книгу, проверить наличие экземпляра и забронировать его заранее.','LibSearch helps readers find books, check copy availability and reserve a pickup.')}</p><p>{t('Каталог библиографиялық жазбалар мен филиалдың нақты қорын бөлек жүргізеді. Оқу филиалының деректері демо ретінде белгіленген.','Библиографические записи отделены от фонда филиала. Учебный фонд обозначен как демо.','Bibliographic records are distinct from branch inventory. The training branch is marked as demo data.')}</p><FAQ t={t}/></section>}
      {view==='contact'&&<Contact t={t}/>}
    </main>
    <footer className="site-footer"><div className="wrap footer-grid"><div><Link className="brand" href="/"><img src="/mark.svg" alt="" width="38" height="38"/>LibSearch</Link><p>{t('Ізде. Бронда. Оқы.','Найди. Забронируй. Читай.','Find. Reserve. Read.')}</p></div>
      <div><strong>{t('Кітапхана','Библиотека','Library')}</strong><Link href="/catalog">{t('Каталог','Каталог','Catalog')}</Link><Link href="/#categories">{t('Санаттар','Категории','Categories')}</Link></div>
      <div><strong>{t('Көмек','Помощь','Help')}</strong><Link href="/about#faq">FAQ</Link><Link href="/contact">{t('Байланыс','Контакты','Contact')}</Link></div>
      <div><strong>LibSearch</strong><a href={portfolio}>{t('Зертханалық жұмыстар','Лабораторные работы','Course portfolio')}</a><a href={repo}>GitHub</a></div>
    </div><div className="wrap copyright">© {new Date().getFullYear()} LibSearch</div></footer>
    <nav className="mobile-bar" aria-label={t('Жылдам өтулер','Быстрые ссылки','Quick links')}>
      {[[Library,'/',t('Басты бет','Главная','Home')],[Search,'/catalog',t('Іздеу','Поиск','Search')],[Bookmark,'/account#reservations',t('Брондар','Брони','Bookings')],[Heart,'/account#favorites',t('Таңдаулы','Избранное','Favorites')],[Users,'/account',t('Профиль','Профиль','Account')]].map(([Symbol,href,label])=>{const Icon=Symbol as typeof Library;return <Link href={String(href)} key={String(href)}><Icon size={17}/>{String(label)}</Link>;})}
    </nav>
    <div role="status" className={notice?'toast':'sr-only'}>{notice}</div>
  </>;
}

function Card({book,t}:{book:Book;t:T}){
  const available=book._count?.copies??0;
  return <article className="book-card">
    <Link className="cover-stage" href={'/books/'+book.slug} aria-label={displayTitle(book,t)}><Cover book={book}/></Link>
    <div className="book-card-body"><span className="meta">{label(book.category,t)}{book.year?' · '+book.year:''}</span><h3><Link href={'/books/'+book.slug}>{displayTitle(book,t)}</Link></h3><p>{book.author}</p>
      <span className={'pill '+(available?'yes':'neutral')}>{available?t(`${available} бос дана`,`${available} в наличии`,`${available} available`):t('Бос дана жоқ','Нет свободных','No available copies')}</span>
    </div>
  </article>;
}
function SearchBar({t,initial='',onSubmit}:{t:T;initial?:string;onSubmit:(q:string)=>void}){
  const [query,setQuery]=useState(initial);
  const [suggestions,setSuggestions]=useState<Book[]>([]);
  const [open,setOpen]=useState(false);
  useEffect(()=>setQuery(initial),[initial]);
  useEffect(()=>{
    if(!open||query.trim().length<2)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>api<Result>('search?q='+encodeURIComponent(query),{signal:controller.signal}).then(value=>setSuggestions(value.items)).catch(()=>{}),300);
    return()=>{clearTimeout(timer);controller.abort();};
  },[query,open]);
  return <form className="search-box" role="search" onSubmit={event=>{event.preventDefault();setOpen(false);onSubmit(query.trim());}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}} onKeyDown={e=>{if(e.key==='Escape')setOpen(false);}}>
    <Search size={21} aria-hidden="true"/><input type="search" aria-label={t('Кітапты іздеу','Поиск книги','Find a book')} maxLength={120} placeholder={t('Атауы, авторы немесе ISBN','Название, автор или ISBN','Title, author or ISBN')} value={query} onFocus={()=>setOpen(true)} onChange={event=>{setQuery(event.target.value);setSuggestions([]);setOpen(true);}}/>
    <button className="button" type="submit">{t('Іздеу','Найти','Search')}</button>
    {open&&query.trim().length>=2&&suggestions.length>0&&<ul className="suggestions">{suggestions.map(book=><li key={book.id}><Link href={'/books/'+book.slug}><Cover book={book}/><span><strong>{displayTitle(book,t)}</strong><small>{book.author}</small></span></Link></li>)}</ul>}
  </form>;
}

function Home({t}:{t:T}){
  const {data:stats}=useData<Stats>('stats');
  const {data:branches}=useData<Branch[]>('branches');
  const {data:categories}=useData<Group[]>('categories');
  const {data:recent}=useData<Result>('books?sort=newest');
  const {data:local}=useData<Result>('books?availability=yes');
  const {data:popular}=useData<Result>('books?sort=popular&availability=yes');
  const [interest,setInterest]=useState('');
  const {data:recommended}=useData<Result>(interest?'books?'+new URLSearchParams({category:interest,availability:'yes'}):null);
  const metrics=[
    [BookOpen,stats?.books,t('Каталогтағы кітап','Книг в каталоге','Catalog titles')],
    [Users,stats?.readers,t('Тіркелген оқырман','Читателей','Registered readers')],
    [Library,stats?.available,t('Бос дана','Доступных экземпляров','Available copies')],
    [Check,stats?.completed,t('Аяқталған беру','Завершённых выдач','Completed loans')],
  ] as const;
  return <>
    <section className="hero">
      <div className="hero-copy"><p className="overline">{t('Цифрлық кітапхана','Цифровая библиотека','Digital library')}</p>
        <h1>{t('Кітап әлеміне жол аш','Откройте мир книг','Open a world of books')}</h1>
        <p>{t('Қажетті кітапты тап, қолда бар дананы онлайн бронда және кітапханадан алып кет.','Найдите нужную книгу, забронируйте свободный экземпляр и заберите его в библиотеке.','Find your next book, reserve an available copy and pick it up at the library.')}</p>
        <SearchBar t={t} onSubmit={q=>window.location.assign('/catalog?'+new URLSearchParams({q}))}/>
        <Link className="browse-link" href="/catalog">{t('Каталогты қарау','Смотреть каталог','Browse the catalog')} <ArrowUpRight size={17}/></Link>
      </div>
      <div className="hero-visual"><img src="/library.jpg" alt={t('Жылы жарық түскен кітапхана','Библиотека в тёплом свете','A warmly lit library')}/>
        {local?.items[0]&&<Link className="featured" href={'/books/'+local.items[0].slug}><Cover book={local.items[0]}/><span><small>{t('Аптаның кітабы','Книга недели','Book of the week')}</small><strong>{displayTitle(local.items[0],t)}</strong><span className="pill yes">{t('Қолда бар','В наличии','Available')}</span></span></Link>}
      </div>
    </section>
    {branches?.some(branch=>branch.id==='demo')&&<p className="demo-note">{t('Каталогта оқу филиалының демо қоры бар.','В каталоге есть демонстрационный фонд учебного филиала.','The catalog includes the training branch’s demo inventory.')}</p>}
    <section className="stats" aria-label={t('Кітапхана статистикасы','Статистика библиотеки','Library statistics')}>
      {metrics.map(([Icon,value,label])=><div className="metric" key={label}><Icon size={21}/><strong>{value?.toLocaleString()??'—'}</strong><span>{label}</span></div>)}
    </section>
    <section className="section" id="categories"><div className="section-top"><h2>{t('Өзіңе ұнайтын бағытты таңда','Выберите направление','Explore by category')}</h2><Link href="/catalog">{t('Барлық кітаптар','Все книги','All books')} <ArrowUpRight size={15}/></Link></div>
      <div className="category-grid">{categories?.map(row=><Link key={row.category} href={'/catalog?'+new URLSearchParams({category:row.category})}><BookOpen size={18}/><strong>{label(row.category,t)}</strong><span>{row._count}</span></Link>)??<Loading/>}</div>
    </section>
    <Shelf id="popular" title={t('Оқырмандар таңдауы','Выбор читателей','Readers’ picks')} books={popular?.items} t={t}/>
    <Shelf id="new" title={t('Жаңа кітаптар','Новые книги','New arrivals')} books={recent?.items} t={t}/>
    <Shelf id="kazakh" title={t('Қазақ әдебиетінің жауһарлары','Казахская литература','Kazakh literature')} books={local?.items.filter(book=>book.language==='Қазақша')} t={t}/>
    <section className="section panel"><h2>{t('Кітап таңдауға көмектесу','Помочь выбрать книгу','Find a book to read')}</h2><p>{t('Санатты таңда. Ұсыныстар бос данасы бар кітаптардан құралады.','Выберите категорию для рекомендаций из доступного фонда.','Choose a category to see suggestions from available stock.')}</p><select aria-label={t('Ұнайтын санат','Любимая категория','Preferred category')} value={interest} onChange={e=>setInterest(e.target.value)}><option value="">{t('Санатты таңда','Выберите категорию','Choose a category')}</option>{categories?.map(row=><option key={row.category} value={row.category}>{label(row.category,t)}</option>)}</select>
      {!!interest&&recommended&&<div className="book-grid">{recommended.items.length?recommended.items.slice(0,4).map(book=><Card key={book.id} book={book} t={t}/>):<Empty>{t('Бұл санатта бос дана жоқ.','Нет доступных экземпляров.','No available copies in this category.')}</Empty>}</div>}
    </section>
    <section className="section"><h2>{t('Кітапты қалай аламын?','Как получить книгу?','How to borrow a book')}</h2><div className="steps">{[[Search,t('Кітапты ізде','Найдите книгу','Find a book')],[Bookmark,t('Бос дананы бронда','Забронируйте экземпляр','Reserve a copy')],[Library,t('Филиалдан алып кет','Заберите в филиале','Pick it up at the branch')]].map(([Symbol,label])=>{const Icon=Symbol as typeof Search;return <div className="panel" key={String(label)}><Icon size={23}/><strong>{String(label)}</strong></div>;})}</div></section>
    <FAQ t={t}/>
  </>;
}
function Shelf({id,title,books,t}:{id:string;title:string;books?:Book[];t:T}){
  return <section className="section" id={id}><div className="section-top"><h2>{title}</h2><Link href="/catalog">{t('Каталог','Каталог','Catalog')} <ArrowUpRight size={15}/></Link></div>
    {books?<div className="book-grid">{books.slice(0,4).map(book=><Card key={book.id} book={book} t={t}/>)}</div>:<Loading/>}</section>;
}
function FAQ({t}:{t:T}){
  const list=[
    [t('LibSearch дегеніміз не?','Что такое LibSearch?','What is LibSearch?'),t('Кітаптарды іздеу және филиалдағы дананы брондау сервисі.','Сервис поиска и бронирования книг.','A catalog and branch pickup reservation service.')],
    [t('Кітапты қалай іздеймін?','Как найти книгу?','How do I find a book?'),t('Каталогқа атауын, авторын немесе ISBN енгіз.','Введите название, автора или ISBN.','Enter the title, author or ISBN in the catalog.')],
    [t('Брон қанша уақыт сақталады?','Сколько хранится бронь?','How long is a hold kept?'),t('Әдепкі бойынша 1 сағат. Нақты мерзім кабинетте көрсетіледі.','По умолчанию 1 час. Точный срок указан в кабинете.','One hour by default. Your account shows the exact deadline.')],
    [t('Неше кітап брондауға болады?','Сколько книг можно забронировать?','How many books can I reserve?'),t('Әдепкі шек — бір уақытта 3 белсенді брон.','По умолчанию до 3 активных броней.','Up to 3 active holds by default.')],
    [t('Дана босамаса не істеймін?','Что делать, если нет экземпляра?','What if a copy is unavailable?'),t('Филиалда бар кітаптың кезегіне тұр. Кезек келгенде кабинетте хабарлама шығады.','Встаньте в очередь. Уведомление появится в кабинете.','Join the waitlist for a stocked title. Your account will show a notification.')],
    [t('Бронды қалай жоямын?','Как отменить бронь?','How do I cancel a hold?'),t('Кабинеттегі «Брондар» бөлімінде бас тарт.','Отмените бронь в кабинете.','Cancel from Reservations in your account.')],
    [t('Кітапты қалай қайтарамын?','Как вернуть книгу?','How do I return a book?'),t('Филиалға апарып, кітапханашыға тапсыр.','Передайте книгу библиотекарю в филиале.','Bring it to the branch and give it to a librarian.')],
  ];
  return <section className="section faq" id="faq"><h2>{t('Жиі қойылатын сұрақтар','Частые вопросы','Frequently asked questions')}</h2>{list.map(([question,answer])=><details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</section>;
}

function Catalog({t}:{t:T}){
  const [query,setQuery]=useState(new URLSearchParams());
  const [list,setList]=useState(false);
  const [filterOpen,setFilterOpen]=useState(false);
  const [remote,setRemote]=useState<{key:string;title:string;author_name?:string[]}[]|null>(null);
  const [remoteError,setRemoteError]=useState('');
  const [remotePending,setRemotePending]=useState(false);
  useEffect(()=>{
    const sync=()=>setQuery(new URLSearchParams(location.search));
    sync();window.addEventListener('popstate',sync);return()=>window.removeEventListener('popstate',sync);
  },[]);
  const {data,error,refresh}=useData<Result>('books?'+query);
  const {data:categories}=useData<Group[]>('categories');
  const {data:branches}=useData<Branch[]>('branches');
  const filters=[
    ['category',t('Санат','Категория','Category'),categories?.map(row=>[row.category,label(row.category,t)])??[]],
    ['language',t('Тіл','Язык','Language'),[['Қазақша',t('Қазақша','Казахский','Kazakh')],['—',t('Көрсетілмеген','Не указан','Unspecified')]]],
    ['availability',t('Қолжетімділік','Доступность','Availability'),[['yes',t('Бос дана бар','В наличии','Available')],['no',t('Бос дана жоқ','Нет свободных','Unavailable')]]],
    ['branch',t('Филиал','Филиал','Branch'),branches?.map(row=>[row.id,label(row.name,t)])??[]],
    ['format',t('Формат','Формат','Format'),[['Қағаз',t('Қағаз','Печатная книга','Print')]]],
  ] as const;
  function apply(next:URLSearchParams){
    setQuery(next);setRemote(null);setRemoteError('');history.pushState(null,'','/catalog'+(next.size?'?'+next:''));
  }
  function update(key:string,value:string){
    const next=new URLSearchParams(query);
    if(value)next.set(key,value);else next.delete(key);
    if(key!=='page')next.delete('page');
    apply(next);
  }
  async function external(){
    setRemotePending(true);setRemoteError('');
    try{setRemote(await api('external?q='+encodeURIComponent(query.get('q')??'')));}
    catch(err){setRemoteError(feedback(err,t));}
    finally{setRemotePending(false);}
  }
  const titles:Record<string,string>=Object.fromEntries(filters.map(([key,label])=>[key,label]));
  return <>
    <p className="breadcrumb"><Link href="/">{t('Басты бет','Главная','Home')}</Link> / {t('Каталог','Каталог','Catalog')}</p>
    <h1>{t('Кітаптар каталогы','Каталог книг','Book catalog')}</h1>
    <SearchBar initial={query.get('q')||''} t={t} onSubmit={q=>update('q',q)}/>
    <button className="button outline filter-toggle" onClick={()=>setFilterOpen(!filterOpen)} aria-expanded={filterOpen}>{t('Сүзгілер','Фильтры','Filters')}</button>
    <div className="catalog-layout">
      <aside className={'filters panel '+(filterOpen?'open':'')}>
        <h2>{t('Сүзгілер','Фильтры','Filters')}</h2>
        {filters.map(([key,label,options])=><label key={key}>{label}<select value={query.get(key)||''} onChange={e=>update(key,e.target.value)}><option value="">{t('Барлығы','Все','All')}</option>{options.map(([value,name])=><option key={value} value={value}>{name}</option>)}</select></label>)}
        <form key={query.toString()} onSubmit={event=>{
          event.preventDefault();const values=new FormData(event.currentTarget);const next=new URLSearchParams(query);
          for(const field of ['author','publisher','year']){const value=String(values.get(field)||'').trim();if(value)next.set(field,value);else next.delete(field);}
          next.delete('page');apply(next);
        }}>
          <label>{t('Автор','Автор','Author')}<input name="author" defaultValue={query.get('author')||''}/></label>
          <label>{t('Баспа','Издательство','Publisher')}<input name="publisher" defaultValue={query.get('publisher')||''}/></label>
          <label>{t('Шыққан жылы','Год издания','Publication year')}<input name="year" type="number" min="1" max="2100" defaultValue={query.get('year')||''}/></label>
          <button className="button outline">{t('Қолдану','Применить','Apply')}</button>
        </form>
        <button className="text-button" onClick={()=>apply(new URLSearchParams())}>{t('Сүзгілерді тазалау','Сбросить фильтры','Clear filters')}</button>
      </aside>
      <section aria-label={t('Іздеу нәтижелері','Результаты поиска','Search results')}>
        <div className="results-toolbar"><strong aria-live="polite">{data?t(`${data.total} кітап табылды`,`Найдено: ${data.total}`,`${data.total} titles found`):'—'}</strong>
          <div><select aria-label={t('Сұрыптау','Сортировка','Sort order')} value={query.get('sort')||''} onChange={e=>update('sort',e.target.value)}>
            <option value="">{t('Каталог реті','По порядку','Catalog order')}</option><option value="newest">{t('Жаңа кітаптар','Новинки','Newest')}</option><option value="popular">{t('Таңдаулыға қосылуы','По избранному','Most favorited')}</option><option value="rating">{t('Пікір саны','По числу отзывов','Most reviewed')}</option><option value="name">A–Я</option><option value="name-desc">Я–A</option><option value="year">{t('Жылы','По году','Publication year')}</option>
          </select><select aria-label={t('Бет көлемі','На странице','Page size')} value={query.get('size')||'12'} onChange={e=>update('size',e.target.value)}>{[12,24,48].map(size=><option key={size}>{size}</option>)}</select>
            <button type="button" className="icon" aria-pressed={list} aria-label={t('Тізім көрінісі','Список','List view')} onClick={()=>setList(!list)}><List size={21}/></button>
          </div>
        </div>
        {data?.fuzzy&&<p>{t("Ұқсас атаулар немесе авторлар көрсетілді.","Показаны похожие названия или авторы.","Showing similar titles or authors.")}</p>}
        <div className="chips">{[...query].filter(([key])=>!['page','sort','size','q'].includes(key)).map(([key,value])=><button key={key} onClick={()=>update(key,'')}>{titles[key]||key} · {filters.find(([field])=>field===key)?.[2].find(([choice])=>choice===value)?.[1]||value} ×</button>)}</div>
        {error?<Empty>{feedback(error,t)} <button className="text-button" onClick={refresh}>{t('Қайталау','Повторить','Retry')}</button></Empty>:!data?<Loading/>:data.items.length?<div className={'book-grid '+(list?'list-view':'')}>{data.items.map(book=><Card key={book.id} book={book} t={t}/>)}</div>:<Empty>{t('Сұранысың бойынша кітап табылмады. Басқа сөзді немесе авторды ізде.','Книги не найдены. Попробуйте другое слово или автора.','No books matched. Try another word or author.')}</Empty>}
        {data&&data.total>data.take&&<div className="pagination"><button className="button outline" disabled={data.page<=1} onClick={()=>update('page',String(data.page-1))}>{t('Алдыңғы','Назад','Previous')}</button><span>{data.page} / {Math.ceil(data.total/data.take)}</span><button className="button outline" disabled={data.page*data.take>=data.total} onClick={()=>update('page',String(data.page+1))}>{t('Келесі','Далее','Next')}</button></div>}
        {query.get('q')&&<section className="panel section">
          <h2>{t('Сыртқы каталог','Внешний каталог','External catalog')}</h2>
          <p>{t('Open Library жазбалары филиал қорына жатпайды.','Записи Open Library не входят в фонд филиала.','Open Library records do not represent branch inventory.')}</p>
          <button className="button outline" disabled={remotePending} onClick={external}>{remotePending?'…':t('Open Library-де іздеу','Искать в Open Library','Search Open Library')}</button>
          {remoteError&&<p role="alert">{remoteError}</p>}
          {remote&&<ul className="rows">{remote.map(book=><li key={book.key}><a href={'https://openlibrary.org'+book.key}>{book.title}</a><small>{book.author_name?.join(', ')}</small></li>)}</ul>}
        </section>}
      </section>
    </div>
  </>;
}

function Gate({t,denied}:{t:T;denied?:boolean}){
  return <section className="panel measure"><h1>{denied?t('Рұқсат жоқ','Доступ запрещён','Access denied'):t('Жеке кабинет','Личный кабинет','Your account')}</h1>
    {!denied&&<p><Link className="button" href="/login">{t('Кіру','Войти','Sign in')}</Link> <Link className="button outline" href="/register">{t('Тіркелу','Регистрация','Register')}</Link></p>}</section>;
}
function AuthForm({t,register}:{t:T;register:boolean}){
  const [error,setError]=useState('');
  const {register:field,handleSubmit,formState:{isSubmitting}}=useForm<{name:string;email:string;password:string;repeat:string}>();
  return <section className="measure auth-panel panel">
    <h1>{register?t('Тіркелу','Регистрация','Register'):t('Жүйеге кіру','Вход','Sign in')}</h1>
    <form onSubmit={handleSubmit(async ({repeat,...form})=>{
      setError('');
      if(register&&repeat!==form.password){setError(t('Құпиясөздер сәйкес келмейді.','Пароли не совпадают.','Passwords do not match.'));return;}
      try{await change('auth/'+(register?'register':'login'),'POST',form);window.location.assign('/account');}catch(err){setError(feedback(err,t));}
    })}>
      {register&&<label>{t('Аты-жөнің','Имя','Name')}<input {...field('name')} autoComplete="name" required maxLength={90}/></label>}
      <label>Email<input {...field('email')} type="email" autoComplete="email" required maxLength={254}/></label>
      <label>{t('Құпиясөз','Пароль','Password')}<PasswordField t={t} {...field('password')} autoComplete={register?'new-password':'current-password'} minLength={12} maxLength={128} required/></label>
      {register&&<label>{t('Құпиясөзді қайтала','Повторите пароль','Repeat the password')}<PasswordField t={t} {...field('repeat')} autoComplete="new-password" minLength={12} maxLength={128} required/></label>}
      {error&&<p className="error" role="alert">{error}</p>}
      <button className="button" disabled={isSubmitting}>{isSubmitting?'…':register?t('Аккаунт ашу','Создать аккаунт','Create account'):t('Кіру','Войти','Sign in')}</button>
    </form>
    {!register&&<p><Link className="underlined" href="/reset-password">{t('Құпиясөзді ұмыттым','Забыли пароль?','Forgot password?')}</Link></p>}
    <Link className="underlined" href={register?'/login':'/register'}>{register?t('Аккаунтым бар','У меня есть аккаунт','Already have an account?'):t('Аккаунт ашу','Создать аккаунт','Create an account')}</Link>
  </section>;
}
const statusTexts:Record<string,[string,string,string]>={
  CONFIRMED:['Расталды','Подтверждено','Confirmed'],READY:['Алып кетуге дайын','Готово к выдаче','Ready for pickup'],
  ISSUED:['Кітап берілді','Выдано','Checked out'],RETURNED:['Қайтарылды','Возвращено','Returned'],
  ACTIVE:['Белсенді','Активные','Active'],OVERDUE:['Қайтару мерзімі өтті','Просрочено','Overdue'],
  CANCELLED:['Бас тартылды','Отменено','Cancelled'],EXPIRED:['Мерзімі аяқталды','Истекло','Expired'],
};
const statusLabel=(status:string,t:T)=>statusTexts[status]?t(...statusTexts[status]):status;
const displayTitle=(book:Book,t:T)=>translated(t,book.title,book.titleRu,book.titleEn);
const auditLabel=(action:string,t:T)=>action.startsWith('copy-')?copyLabel(action.slice(5),t):action.startsWith('role-')?roleLabel(action.slice(5),t):label(action,t);
const displayDescription=(book:Book,t:T)=>translated(t,book.description,book.descriptionRu,book.descriptionEn);

function BookPage({t,slug,user,announce}:{t:T;slug:string;user:User|null|undefined;announce:(msg:string)=>void}){
  const {data:book,error,refresh}=useData<Book>('books/'+encodeURIComponent(slug));
  const related=useData<Result>(book?'books?'+new URLSearchParams({category:book.category}):null);
  const favorites=useData<{book:Book}[]>(user?'favorites':null);
  const [tab,setTab]=useState('description');
  const [operationError,setOperationError]=useState('');
  const [waitBranch,setWaitBranch]=useState('');
  const [busy,setBusy]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const starred=!!favorites.data?.some(row=>row.book.id===book?.id);
  if(error)return <Empty>{feedback(error,t)} <Link href="/catalog">{t('Каталог','Каталог','Catalog')}</Link></Empty>;
  if(!book)return <Loading/>;
  const available=book.copies?.filter(copy=>copy.status==='AVAILABLE')??[];
  const ownedCopies=(book.copies??[]).filter(copy=>copy.status!=='REMOVED');
  const branches=[...new Map(available.map(copy=>[copy.branch.id,copy.branch])).values()];
  const grouped=new Map<string,{branch:Branch;copies:Copy[]}>();
  for(const copy of ownedCopies){
    const group=grouped.get(copy.branch.id);
    if(group)group.copies.push(copy);
    else grouped.set(copy.branch.id,{branch:copy.branch,copies:[copy]});
  }
  const owned=book.copies?.some(copy=>['AVAILABLE','HELD','ISSUED'].includes(copy.status));
  const reviews=book.reviews??[];
  const rating=reviews.length?(reviews.reduce((sum,row)=>sum+row.rating,0)/reviews.length).toFixed(1):null;
  async function run(path:string,method:string,body:unknown,message:string){
    setBusy(true);setOperationError('');
    try{await change(path,method,body);announce(message);favorites.refresh();refresh();return true;}
    catch(err){setOperationError(feedback(err,t));return false;}
    finally{setBusy(false);}
  }
  const action=(path:string,body:unknown,message:string)=>run(path,'POST',body,message);
  return <>
    <p className="breadcrumb"><Link href="/catalog">{t('Каталог','Каталог','Catalog')}</Link> / {displayTitle(book,t)}</p>
    <section className="book-detail">
      <div className="detail-art"><Cover book={book}/></div>
      <div className="detail-copy"><p className="overline">{label(book.category,t)}</p><h1>{displayTitle(book,t)}</h1><p className="byline">{book.author}</p>
        <p>{[book.year,book.language==='—'?null:label(book.language,t),label(book.format,t)].filter(Boolean).join(' · ')}</p>
        <p>{rating ? t(`Рейтинг ${rating} · ${reviews.length} пікір`,`Рейтинг ${rating} · ${reviews.length} отзывов`,`Rated ${rating} · ${reviews.length} reviews`) : t('Пікірлер әлі жоқ','Отзывов пока нет','No reviews yet')}</p>
        <p>{displayDescription(book,t)||t('Библиографиялық жазба.','Библиографическая запись.','Bibliographic record.')}</p>
        <p className={'pill '+(available.length?'yes':'neutral')}>{available.length?t(`${available.length} бос дана`,`${available.length} в наличии`,`${available.length} available`):t('Бос дана жоқ','Нет свободных','No available copies')}</p>
        <p>{t('Жалпы дана','Всего экземпляров','Total copies')} · {ownedCopies.length} · {copyLabel('HELD',t)} {ownedCopies.filter(copy=>copy.status==='HELD').length} · {copyLabel('ISSUED',t)} {ownedCopies.filter(copy=>copy.status==='ISSUED').length}</p>
        <div className="actions">
          {available.length>0&&(user?<button className="button" onClick={()=>{setOperationError('');dialog.current?.showModal();}}>{t('Кітапты брондау','Забронировать','Reserve this book')}</button>:<Link className="button" href="/login">{t('Брондау үшін кір','Войти для брони','Sign in to reserve')}</Link>)}
          {available.length===0&&owned&&user&&grouped.size>1&&<label>{t('Кезек филиалы','Филиал очереди','Waitlist branch')}<select value={waitBranch} onChange={event=>setWaitBranch(event.target.value)}><option value="">{t('Кез келген филиал','Любой филиал','Any branch')}</option>{[...grouped.values()].filter(group=>group.copies.some(copy=>['HELD','ISSUED'].includes(copy.status))).map(({branch})=><option key={branch.id} value={branch.id}>{label(branch.name,t)}</option>)}</select></label>}
          {available.length===0&&owned&&(user?<button className="button" disabled={busy} onClick={()=>action('waitlist',{bookId:book.id,branchId:waitBranch||undefined},t('Кезекке қосылдың.','Вы в очереди.','You joined the waitlist.'))}>{t('Кезекке тұру','Встать в очередь','Join waitlist')}</button>:<Link className="button" href="/login">{t('Кезекке тұру үшін кір','Войти для очереди','Sign in to join waitlist')}</Link>)}
          {user&&<button className="button outline" aria-pressed={starred} disabled={busy} onClick={()=>run(starred?'favorites/'+book.id:'favorites',starred?'DELETE':'POST',starred?undefined:{bookId:book.id},t('Таңдаулылар жаңарды.','Избранное обновлено.','Favorites updated.'))}><Heart size={18} fill={starred?'currentColor':'none'}/>{t('Таңдаулы','Избранное','Favorite')}</button>}
          <button className="button outline" onClick={async()=>{try{await navigator.clipboard.writeText(location.href);announce(t('Сілтеме көшірілді.','Ссылка скопирована.','Link copied.'));}catch(err){setOperationError(feedback(err,t));}}}>{t('Бөлісу','Поделиться','Share')}</button>
        </div>
        {operationError&&<p className="error" role="alert">{operationError}</p>}
        {!owned&&book.sourceUrl&&<a className="underlined" href={book.sourceUrl}>Open Library</a>}
      </div>
    </section>
    <div className="tabs">{[['description',t('Сипаттама','Описание','Description')],['info',t('Ақпарат','Информация','Details')],['copies',t('Даналар','Экземпляры','Copies')],['reviews',t('Пікірлер','Отзывы','Reviews')]].map(([key,label])=><button aria-pressed={tab===key} onClick={()=>setTab(key)} key={key}>{label}</button>)}</div>
    <section className="panel">
      {tab==='description'&&<p>{displayDescription(book,t)||t('Толық сипаттама қосылмаған.','Описание не добавлено.','A full description is unavailable.')}</p>}
      {tab==='info'&&<><dl className="facts">{[['ISBN',book.isbn], [t('Баспа','Издательство','Publisher'),book.publisher],[t('Жыл','Год','Year'),book.year],[t('Бет саны','Страниц','Pages'),book.pages],[t('Формат','Формат','Format'),label(book.format,t)],[t('Алғаш шыққан жылы','Год первого издания','First published'),book.firstPublishedYear],[t('Басылым','Издание','Edition'),book.editionTitle]].map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value??'—'}</dd></div>)}</dl>{book.editionUrl&&<a className="underlined" href={book.editionUrl}>{t('Басылым дереккөзі','Источник издания','Edition source')}</a>}</>}
      {tab==='copies'&&<ul className="rows">{grouped.size?[...grouped.values()].map(({branch,copies})=><li key={branch.id}>
        <strong>{label(branch.name,t)}</strong><span>{t('Бос дана','Свободно','Available')} · {copies.filter(copy=>copy.status==='AVAILABLE').length} / {copies.length}</span>
        <details><summary>{t('Даналар мен сөрелер','Экземпляры и полки','Copies and shelves')}</summary><ul>{copies.map(copy=><li key={copy.id}>{copy.inventory??'—'} · {copy.shelf??'—'} · {copyLabel(copy.status,t)}</li>)}</ul></details>
      </li>):<li>{t('Филиал қорына қосылмаған.','Нет в фонде филиала.','Not in branch inventory.')}</li>}</ul>}
      {tab==='reviews'&&<>
        <ul className="rows">{reviews.map(row=><li key={row.id}><strong>{row.rating}/5</strong><p>{row.comment}</p></li>)}</ul>
        {!reviews.length&&<p>{t('Пікірлер әлі жоқ.','Отзывов пока нет.','No reviews yet.')}</p>}
        {user&&<form className="measure inline-form" onSubmit={async event=>{
          event.preventDefault();const form=event.currentTarget;const fields=new FormData(form);
          if(await action('reviews',{bookId:book.id,rating:Number(fields.get('rating')),comment:fields.get('comment')},t('Пікір тексеруге жіберілді.','Отзыв отправлен на модерацию.','Review sent for moderation.')))form.reset();
        }}><label>{t('Баға','Оценка','Rating')}<select name="rating" defaultValue="5">{[5,4,3,2,1].map(n=><option key={n}>{n}</option>)}</select></label><label>{t('Пікір','Отзыв','Review')}<textarea name="comment" required maxLength={1000}/></label><button className="button" disabled={busy}>{t('Жіберу','Отправить','Submit')}</button></form>}
      </>}
    </section>
    <Shelf id="related" title={t('Ұқсас кітаптар','Похожие книги','Related titles')} books={related.data?.items.filter(row=>row.id!==book.id)} t={t}/>
    <dialog ref={dialog} aria-labelledby="reserve-title" onClose={()=>setOperationError('')}>
      <div className="dialog-inner"><h2 id="reserve-title">{t('Брондауды растау','Подтвердить бронь','Confirm reservation')}</h2><p>{displayTitle(book,t)} · {book.author}</p>
        <form onSubmit={async event=>{event.preventDefault();const branchId=new FormData(event.currentTarget).get('branchId');if(await action('reservations',{bookId:book.id,branchId},t('Кітап сәтті брондалды!','Книга забронирована!','Book reserved!')))dialog.current?.close();}}>
          <label>{t('Алып кету филиалы','Филиал выдачи','Pickup branch')}<select name="branchId" required>{branches.map(branch=><option key={branch.id} value={branch.id}>{label(branch.name,t)}</option>)}</select></label>
          <p>{t('Брон бүгін басталады. Аяқталатын уақыт пен брон коды жеке кабинетте көрінеді.','Бронь начинается сегодня. Код и точный срок появятся в кабинете.','The hold starts today. Your account shows the code and exact deadline.')}</p>
          {operationError&&<p className="error" role="alert">{operationError}</p>}
          <div className="actions"><button className="button" disabled={busy}>{t('Растау','Подтвердить','Confirm')}</button><button className="button outline" type="button" onClick={()=>dialog.current?.close()}>{t('Бас тарту','Отмена','Cancel')}</button></div>
        </form>
      </div>
    </dialog>
  </>;
}

const queueLabel=(row:QueueRow,t:T)=>[t('Кезекте','В очереди','Queued')+' #'+row.position,row.branch?label(row.branch.name,t):t('Кез келген филиал','Любой филиал','Any branch'),dateLabel(row.createdAt,t)].join(' · ');

function Account({user,t}:{user:User;t:T}){
  const holds=useData<Hold[]>('reservations/me',10000);
  const favorites=useData<{book:Book}[]>('favorites');
  const notices=useData<{id:string;text:string;kind?:string;reference?:string;read:boolean;createdAt:string}[]>('notifications',10000);
  const wait=useData<QueueRow[]>('waitlist',10000);
  const collections=useData<{id:string;name:string;books:{book:Book}[]}[]>('collections');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function run(path:string,method:string,refresh:()=>void,body?:unknown){
    setBusy(true);setError('');
    try {await change(path,method,body);refresh();return true;}catch(err){setError(feedback(err,t));return false;}finally{setBusy(false);}
  }
  return <>
    <h1>{t('Жеке кабинет','Личный кабинет','Your account')}</h1><p className="byline">{profileLabel(user.name,user.role,t)} · {roleLabel(user.role,t)}</p>
    <nav className="tabs"><a href="#reservations">{t('Брондар','Брони','Reservations')}</a><a href="#favorites">{t('Таңдаулылар','Избранное','Favorites')}</a><a href="#notifications">{t('Хабарландырулар','Уведомления','Notifications')}</a></nav>
    {error&&<p className="error" role="alert">{error}</p>}
    <section id="reservations" className="panel section"><h2>{t('Брондар және кітап беру','Брони и выдачи','Reservations and loans')}</h2>
      {holds.error?<p role="alert">{feedback(holds.error,t)}</p>:holds.data?.length?<ul className="rows">{holds.data.map(row=><li key={row.id}>
        <Link href={'/books/'+row.copy.book.slug}><strong>{row.copy.book.title}</strong></Link><span className="pill yes">{statusLabel(row.status,t)}</span>
        <p>{row.code} · {label(row.copy.branch.name,t)} · {dateLabel(row.loan?.dueAt??row.expiresAt,t)}</p>
        {['CONFIRMED','READY'].includes(row.status)&&<button className="button outline" disabled={busy} onClick={()=>run('reservations/'+row.id+'/cancel','PATCH',()=>{holds.refresh();notices.refresh();})}>{t('Броннан бас тарту','Отменить бронь','Cancel hold')}</button>}
      </li>)}</ul>:holds.data?<Empty>{t('Қазіргі уақытта брон жоқ.','Бронирований пока нет.','No reservations yet.')}</Empty>:<Loading/>}
    </section>
    <section className="panel section"><h2>{t('Кезек','Очередь','Waitlist')}</h2>
      {wait.data?.length?<ul className="rows">{wait.data.map(row=><li key={row.book.id}><strong>{row.book.title}</strong> · {queueLabel(row,t)} <button className="text-button" disabled={busy} onClick={()=>run('waitlist/'+row.book.id,'DELETE',wait.refresh)}>{t('Кезектен шығу','Покинуть очередь','Leave waitlist')}</button></li>)}</ul>:<p>{t('Кезек бос.','Очередь пуста.','Your waitlist is empty.')}</p>}
    </section>
    <section className="panel section" id="favorites"><h2>{t('Таңдаулылар','Избранное','Favorites')}</h2>
      {favorites.data?.length?<div className="book-grid">{favorites.data.map(row=><div key={row.book.id}><Card book={row.book} t={t}/><button className="text-button" disabled={busy} onClick={()=>run('favorites/'+row.book.id,'DELETE',favorites.refresh)}>{t('Тізімнен алып тастау','Удалить из избранного','Remove from favorites')}</button></div>)}</div>:<Empty>{t('Әлі таңдаулы кітап қосылған жоқ.','Избранных книг пока нет.','You have not added favorites yet.')}</Empty>}
    </section>
    <section className="panel section"><h2>{t('Коллекциялар','Коллекции','Collections')}</h2>
      <form className="inline-form" onSubmit={async event=>{event.preventDefault();const form=event.currentTarget;const fields=new FormData(form);if(await run('collections','POST',collections.refresh,{name:fields.get('name'),bookId:fields.get('bookId')||undefined}))form.reset();}}>
        <label>{t('Коллекция аты','Название коллекции','Collection name')}<input required name="name" maxLength={80}/></label>
        <label>{t('Таңдаулыдан кітап қосу','Книга из избранного','Add a favorite')}<select name="bookId"><option value="">—</option>{favorites.data?.map(row=><option key={row.book.id} value={row.book.id}>{row.book.title}</option>)}</select></label>
        <button className="button" disabled={busy}>{t('Сақтау','Сохранить','Save')}</button>
      </form>
      <ul className="rows">{collections.data?.map(row=><li key={row.id}><strong>{row.name}</strong><ul>{row.books.map(({book})=><li key={book.id}><Link href={'/books/'+book.slug}>{displayTitle(book,t)}</Link></li>)}</ul></li>)}</ul>
    </section>
    <section className="panel section" id="profile"><h2>{t('Профиль','Профиль','Profile')}</h2>
      <form className="inline-form" onSubmit={async event=>{event.preventDefault();const fields=new FormData(event.currentTarget);if(await run('me','PATCH',()=>{},{name:fields.get('name')}))location.reload();}}>
        <label>{t('Аты-жөнің','Имя','Name')}<input name="name" required maxLength={90} defaultValue={user.name}/></label><button className="button" disabled={busy}>{t('Сақтау','Сохранить','Save')}</button>
      </form>
    </section>
    <section className="panel section" id="notifications"><h2>{t('Хабарландырулар','Уведомления','Notifications')}</h2><ul className="rows">{notices.data?.map(row=><li key={row.id}>{noticeLabel(row,t)}<small>{dateLabel(row.createdAt,t)}</small>{!row.read&&<button className="text-button" disabled={busy} onClick={()=>run('notifications/'+row.id,'PATCH',notices.refresh)}>{t('Оқылды','Прочитано','Mark as read')}</button>}</li>)}</ul></section>
  </>;
}

type StaffHold=Omit<Hold,'copy'|'loan'> & {createdAt:string;copy:{inventory:string;branch:Branch;book:Pick<Book,'title'|'author'|'slug'|'coverUrl'>};loan?:{issuedAt:string;dueAt:string;returnedAt?:string}};
type ReaderRow={id:string;name:string;email:string};
type StaffCopy=Copy & {book:{title:string}};

function Pager({page,total,take,setPage,t}:{page:number;total:number;take:number;setPage:(page:number)=>void;t:T}){
  return <div className="pagination">
    <button className="button outline" disabled={page<=1} onClick={()=>setPage(page-1)}>{t('Алдыңғы','Назад','Previous')}</button>
    <span>{page} / {Math.max(1,Math.ceil(total/take))}</span>
    <button className="button outline" disabled={page*take>=total} onClick={()=>setPage(page+1)}>{t('Келесі','Далее','Next')}</button>
  </div>;
}

function StaffCirculation({t,mode}:{t:T;mode:'admin'|'librarian'}){
  const [code,setCode]=useState('');
  const [status,setStatus]=useState('');
  const [page,setPage]=useState(1);
  const [reader,setReader]=useState<ReaderRow|null>(null);
  const [readerQuery,setReaderQuery]=useState('');
  const [readerPage,setReaderPage]=useState(1);
  const [copyQuery,setCopyQuery]=useState<string|null>(null);
  const readerId=reader?.id??'';
  const rows=useData<{rows:StaffHold[];total:number}>(mode+'/circulation?'+new URLSearchParams({code,status,page:String(page),reader:readerId}),10000);
  const queue=useData<QueueRow[]>(mode+'/waitlist?'+new URLSearchParams({reader:readerId}),10000);
  const readers=useData<{items:ReaderRow[];total:number;take:number}>(mode==='admin'?'admin/readers?'+new URLSearchParams({q:readerQuery,page:String(readerPage)}):null);
  const copies=useData<StaffCopy[]>(mode==='librarian'&&copyQuery!==null?'librarian/copies?'+new URLSearchParams({q:copyQuery}):null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const actions:Record<string,[string,string]>={CONFIRMED:['ready',t('Дайын деп белгіле','Отметить готовым','Mark ready')],READY:['issue',t('Кітапты беру','Выдать книгу','Check out')],ISSUED:['return',t('Қайтаруды тіркеу','Принять возврат','Record return')]};
  async function update(path:string,body?:unknown){
    setBusy(true);setError('');
    try{await change(path,'PATCH',body);rows.refresh();queue.refresh();copies.refresh();}
    catch(err){setError(feedback(err,t));}
    finally{setBusy(false);}
  }
  return <>
    {mode==='admin'&&<section className="panel section">
      <h2>{t('Оқырман тарихы','История читателя','Reader history')}</h2>
      <form className="inline-form" onSubmit={event=>{event.preventDefault();setReaderQuery(String(new FormData(event.currentTarget).get('reader')||'').trim());setReaderPage(1);}}>
        <label>{t('Аты немесе email','Имя или email','Name or email')}<input name="reader" maxLength={100}/></label><button className="button">{t('Іздеу','Поиск','Search')}</button>
      </form>
      {!!readers.error&&<p role="alert">{feedback(readers.error,t)}</p>}
      {readers.data&&<>
        <ul className="rows compact">{readers.data.items.map(item=><li key={item.id}><button className="text-button" aria-pressed={readerId===item.id} onClick={()=>{setReader(item);setPage(1);}}>{item.name} · {item.email}</button></li>)}</ul>
        {!readers.data.total&&<p>{t('Оқырман табылмады.','Читатель не найден.','No reader found.')}</p>}
        {readers.data.total>readers.data.take&&<Pager page={readerPage} total={readers.data.total} take={readers.data.take} setPage={setReaderPage} t={t}/>}
      </>}
      {reader&&<button className="button outline" onClick={()=>{setReader(null);setPage(1);}}>{reader.name} ×</button>}
    </section>}
    <section className="panel section">
      <h2>{t('Брондар және кітап беру','Брони и выдачи','Reservations and loans')}</h2>
      <form className="inline-form" onSubmit={event=>{event.preventDefault();const fields=new FormData(event.currentTarget);setCode(String(fields.get('code')||'').trim());setStatus(String(fields.get('status')||''));setPage(1);}}>
        <label>{t('Брон коды','Код брони','Reservation code')}<input name="code" maxLength={16}/></label>
        <label>{t('Мәртебе','Статус','Status')}<select name="status"><option value="">{t('Барлығы','Все','All')}</option>{['ACTIVE','CONFIRMED','READY','ISSUED','RETURNED','CANCELLED','EXPIRED','OVERDUE'].map(value=><option key={value} value={value}>{statusLabel(value,t)}</option>)}</select></label>
        <button className="button">{t('Іздеу','Поиск','Search')}</button>
      </form>
      {(error||!!rows.error)&&<p className="error" role="alert">{error||feedback(rows.error,t)}</p>}
      {!rows.data&&!rows.error&&<Loading/>}
      {rows.data?.rows.length===0&&<Empty>{t('Жазба табылмады.','Записей нет.','No records found.')}</Empty>}
      <ul className="rows">{rows.data?.rows.map(row=>{
        const action=actions[row.status];
        const overdue=row.loan&&!row.loan.returnedAt&&Date.parse(row.loan.dueAt)<Date.now();
        return <li key={row.id}><div className="staff-record">
          <div className="staff-cover"><Cover key={row.copy.book.slug} book={row.copy.book}/></div>
          <div><Link href={'/books/'+row.copy.book.slug}><strong>{row.copy.book.title}</strong></Link>
          <p>{row.user?.name} · {label(row.copy.branch.name,t)}</p>
          <span>{row.code} · {row.copy.inventory}</span></div>
        </div><span className={'pill '+(overdue?'neutral':'yes')}>{statusLabel(overdue?'OVERDUE':row.status,t)}</span>
          <small>{t('Брондалған','Забронировано','Reserved')} · {dateLabel(row.createdAt,t)}</small>
          <small>{t('Мерзімі','Срок','Deadline')} · {dateLabel(row.loan?.dueAt??row.expiresAt,t)}</small>
          {row.loan&&<small>{t('Берілді','Выдано','Issued')} · {dateLabel(row.loan.issuedAt,t)}</small>}
          {row.loan?.returnedAt&&<small>{t('Қайтарылды','Возвращено','Returned')} · {dateLabel(row.loan.returnedAt,t)}</small>}
          {mode==='librarian'&&action&&<button className="button outline" disabled={busy} onClick={()=>update('librarian/'+row.id+'/'+action[0])}>{action[1]}</button>}
        </li>;
      })}</ul>
      {rows.data&&<Pager page={page} total={rows.data.total} take={40} setPage={setPage} t={t}/>}
    </section>
    <section className="panel section"><h2>{t('Күту кезегі','Очередь ожидания','Waitlist')}</h2>
      {queue.error?<p role="alert">{feedback(queue.error,t)}</p>:!queue.data?<Loading/>:queue.data.length?<ul className="rows">{queue.data.map(row=><li key={row.book.id+'-'+row.userId}><strong>{row.book.title}</strong><span>{row.user?.name} · {queueLabel(row,t)}</span></li>)}</ul>:<p>{t('Кезек бос.','Очередь пуста.','The waitlist is empty.')}</p>}
    </section>
    {mode==='librarian'&&<section className="panel section"><h2>{t('Бос даналар','Свободные экземпляры','Available copies')}</h2>
      <form className="inline-form" onSubmit={event=>{event.preventDefault();setCopyQuery(String(new FormData(event.currentTarget).get('q')||'').trim());}}>
        <label>{t('Кітап атауы','Название книги','Book title')}<input name="q" maxLength={100}/></label><button className="button">{t('Іздеу','Поиск','Search')}</button>
      </form>
      {!!copies.error&&<p role="alert">{feedback(copies.error,t)}</p>}
      {copyQuery!==null&&copies.data&&<ul className="rows">{copies.data.map(copy=><li key={copy.id}><strong>{copy.book.title}</strong><span>{label(copy.branch.name,t)} · {copy.inventory} · {copy.shelf??'—'}</span><form className="inline-form" onSubmit={event=>{event.preventDefault();const status=new FormData(event.currentTarget).get('status');void update('librarian/copies/'+copy.id,{status});}}>
        <label>{t('Мәртебе','Статус','Status')}<select name="status" defaultValue={copy.status}>{['AVAILABLE','REPAIR','REMOVED'].map(status=><option key={status} value={status}>{copyLabel(status,t)}</option>)}</select></label>
        <button className="button outline" disabled={busy}>{t('Сақтау','Сохранить','Save')}</button>
      </form></li>)}</ul>}
      {copyQuery!==null&&copies.data?.length===0&&<p>{t('Бос дана жоқ.','Нет свободных экземпляров.','No available copies.')}</p>}
    </section>}
  </>;
}

function Librarian({t}:{t:T}){
  return <><h1>{t('Кітапханашы панелі','Панель библиотекаря','Librarian desk')}</h1><StaffCirculation t={t} mode="librarian"/></>;
}
type AdminData={favoriteCount:number;collectionCount:number;reviewCount:number;avgRating:number|null;summary:Stats;categories:Group[];reservations:{status:string;_count:number}[];audit:{id:string;action:string;createdAt:string}[];reviews:(Review&{book:{title:string}})[];settings:{key:string;value:number}[];timeline:{day:string;count:number}[]};

function Admin({t}:{t:T}){
  const [tab,setTab]=useState('stats');
  const [days,setDays]=useState('30');
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(1);
  const [editing,setEditing]=useState<Book|null>(null);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [external,setExternal]=useState<{key:string;title:string;author_name?:string[];first_publish_year?:number;cover_i?:number}[]>([]);
  const [imported,setImported]=useState<typeof external[number]|null>(null);
  const [reviewPage,setReviewPage]=useState(1);
  const published=useData<{items:(Review&{book:{title:string};user:{name:string}})[];total:number;take:number}>(tab==='reviews'?'admin/review-history?page='+reviewPage:null);
  const detail=useData<Book>(editing?'books/'+encodeURIComponent(editing.id):null);
  const dashboard=useData<AdminData>('admin/stats?days='+days);
  const catalog=useData<Result>('admin/books?'+new URLSearchParams({q:query,page:String(page)}));
  const branches=useData<Branch[]>('branches');
  const slots=[['circulation',t('Брондар','Бронирования','Reservations')],['inventory',t('Қор және филиал','Фонд и филиалы','Inventory and branches')],['people',t('Пайдаланушылар','Пользователи','Users')],['messages',t('Хабарламалар','Сообщения','Messages')],['stats',t('Шолу','Обзор','Overview')],['books',t('Кітаптар','Книги','Books')],['reviews',t('Пікірлер','Отзывы','Reviews')],['settings',t('Баптаулар','Настройки','Settings')],['audit',t('Журнал','Журнал','Audit log')]];
  async function run(path:string,method:string,body?:unknown){
    setBusy(true);setError('');setMessage('');
    try {await change(path,method,body);setMessage(t('Сақталды.','Сохранено.','Saved.'));dashboard.refresh();catalog.refresh();published.refresh();detail.refresh();return true;}
    catch(err){setError(feedback(err,t));return false;}
    finally{setBusy(false);}
  }
  const settings=Object.fromEntries(dashboard.data?.settings.map(row=>[row.key,row.value])??[]);
  return <>
    <div className="section-top"><h1>{t('Басқару панелі','Панель управления','Administration')}</h1><Link href="/librarian" className="button outline">{t('Кітапханашы панелі','Выдача книг','Librarian desk')}</Link></div>
    <div className="tabs">{slots.map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</div>
    {(error||!!dashboard.error)&&<p className="error" role="alert">{error||feedback(dashboard.error,t)}</p>}
    {message&&<p role="status">{message}</p>}
    {tab==='circulation'&&<StaffCirculation t={t} mode="admin"/>}
    {tab==='stats'&&<>
      <div className="actions"><label>{t('Күн аралығы','Период','Date range')}<select value={days} onChange={event=>setDays(event.target.value)}>{[7,30,90,365].map(n=><option key={n} value={n}>{n} {t('күн','дней','days')}</option>)}</select></label><a className="button outline" href={'/api/admin/export?days='+days}>{t('CSV жүктеу','Скачать CSV','Export CSV')}</a><button className="button outline" onClick={()=>window.print()}>{t('Басып шығару','Печать','Print')}</button></div>
      {dashboard.data?<><div className="stats admin-stats">{Object.entries({...dashboard.data.summary,favoriteCount:dashboard.data.favoriteCount,collectionCount:dashboard.data.collectionCount,reviewCount:dashboard.data.reviewCount,avgRating:dashboard.data.avgRating?.toFixed(1)??'—'}).map(([key,value])=><div key={key} className="metric"><strong>{value}</strong><span>{({
        favoriteCount:t('Таңдаулылар','Избранное','Favorites'),collectionCount:t('Коллекциялар','Коллекции','Collections'),reviewCount:t('Пікірлер','Отзывы','Reviews'),avgRating:t('Орташа баға','Средняя оценка','Average rating'),books:t('Кітаптар','Книги','Titles'),readers:t('Оқырмандар','Читатели','Readers'),available:t('Бос даналар','Свободные','Available'),completed:t('Қайтарылған','Возвращено','Returned'),holds:t('Белсенді брон','Активные брони','Active holds'),loans:t('Берілген кітаптар','Выданные книги','Loans'),overdue:t('Мерзімі өткен','Просрочено','Overdue'),
      } as Record<string,string>)[key]}</span></div>)}</div>
      <section className="panel section"><h2>{t('Брондар динамикасы','Динамика бронирований','Reservation activity')}</h2>
        {dashboard.data.timeline.length?<div className="chart"><ResponsiveContainer width="100%" height={300}><LineChart data={dashboard.data.timeline}><XAxis dataKey="day"/><YAxis allowDecimals={false}/><Tooltip/><Line type="monotone" dataKey="count" name={t('Брон','Брони','Holds')} stroke="#40816c" strokeWidth={3}/></LineChart></ResponsiveContainer></div>:<Empty>{t('Бұл аралықта брондар жоқ.','За период нет броней.','No reservations in this period.')}</Empty>}
      </section>
      <section className="panel section"><h2>{t('Санат бойынша кітаптар','Книги по категориям','Titles by category')}</h2>
        <div className="chart"><ResponsiveContainer width="100%" height={300}><BarChart data={dashboard.data.categories.map(row=>({...row,category:label(row.category,t)}))} layout="vertical" margin={{left:30}}><XAxis type="number"/><YAxis type="category" dataKey="category" width={120} tick={{fontSize:11}}/><Tooltip/><Bar dataKey="_count" name={t('Кітап','Книги','Books')} fill="#40816c"/></BarChart></ResponsiveContainer></div>
        <h3>{t('Брон мәртебелері','Статусы броней','Reservation status')}</h3><ul className="rows">{dashboard.data.reservations.map(row=><li key={row.status}>{statusLabel(row.status,t)} · {row._count}</li>)}</ul>
      </section></>:<Loading/>}
    </>}
    {['inventory','people','messages'].includes(tab)&&<AdminOperations key={tab} t={t} tab={tab}/>}
    {tab==='books'&&<>
      <section className="panel section">
        <h2>{t('Каталогты басқару','Управление каталогом','Manage catalog')}</h2>
        <form className="inline-form" onSubmit={event=>{event.preventDefault();setQuery(String(new FormData(event.currentTarget).get('q')||''));setPage(1);}}>
          <label>{t('Кітапты іздеу','Поиск книги','Find a book')}<input name="q" maxLength={120}/></label><button className="button outline">{t('Іздеу','Поиск','Search')}</button>
        </form>
        <ul className="rows compact">{catalog.data?.items.map(book=><li key={book.id}><strong>{book.title}</strong> · {book.author} <button className="text-button" onClick={()=>{setEditing(book);setImported(null);document.getElementById('editor')?.scrollIntoView();}}>{t('Өңдеу','Изменить','Edit')}</button></li>)}</ul>
        {catalog.data&&<div className="pagination"><button className="button outline" disabled={page<=1} onClick={()=>setPage(page-1)}>{t('Алдыңғы','Назад','Previous')}</button><span>{page}</span><button className="button outline" disabled={page*catalog.data.take>=catalog.data.total} onClick={()=>setPage(page+1)}>{t('Келесі','Далее','Next')}</button></div>}
      </section>
      <section className="panel section" id="editor">
        <h2>{editing?t('Кітапты өңдеу','Изменить книгу','Edit a book'):t('Кітап қосу','Добавить книгу','Add a book')}</h2>
        {editing&&<button className="text-button" onClick={()=>setEditing(null)}>{t('Жаңа кітап қосу','Добавить новую','Add a new title')}</button>}
        {!editing&&<form className="inline-form" onSubmit={async e=>{e.preventDefault();setError('');try{setExternal(await api('external?q='+encodeURIComponent(String(new FormData(e.currentTarget).get('q')))));}catch(err){setError(feedback(err,t));}}}><label>Open Library<input name="q" required maxLength={120}/></label><button className="button outline">{t('Іздеу','Поиск','Search')}</button></form>}
        {!editing&&external.length>0&&<ul className="rows compact">{external.map(row=><li key={row.key}>{row.title} <button className="text-button" onClick={()=>setImported(row)}>{t('Толтыру','Заполнить','Use metadata')}</button></li>)}</ul>}
        <form className="form-grid" key={editing?.id||imported?.key||'new'} onSubmit={async event=>{
          event.preventDefault();const form=event.currentTarget;const values=new FormData(form);const body:Record<string,unknown>={};
          for(const [key,value] of values){
            if(!value)continue;
            body[key]=['year','pages','copyCount','firstPublishedYear'].includes(key)?Number(value):value;
          }
          const archived=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='archive';
          if(archived&&!window.confirm(t('Кітапты каталогтан архивтеу керек пе?','Архивировать книгу?','Archive this title?')))return;
          if(archived)body.archived=true;
          if(imported?.key&&/^\/works\/OL\d+W$/.test(imported.key))body.sourceKey=imported.key;
          if(imported?.cover_i)body.coverId=imported.cover_i;
          if(await run('admin/books'+(editing?'/'+editing.id:''),editing?'PATCH':'POST',body)){
            if(archived)setEditing(null);
            if(!editing){form.reset();setImported(null);}
          }
        }}>
          <label>{t('Атауы','Название','Title')}<input name="title" required maxLength={220} defaultValue={editing?.title||imported?.title}/></label>
          <label>{t('Автор','Автор','Author')}<input name="author" required maxLength={160} defaultValue={editing?.author||imported?.author_name?.join(', ')}/></label>
          <label>{t('Санат','Категория','Category')}<input name="category" required maxLength={80} defaultValue={editing?.category}/></label>
          <label>{t('Тілі','Язык','Language')}<input name="language" required maxLength={50} defaultValue={editing?.language}/></label>
          <label>ISBN<input name="isbn" maxLength={17} defaultValue={editing?.isbn??undefined}/></label>
          <label>{t('Баспа','Издательство','Publisher')}<input name="publisher" maxLength={120} defaultValue={editing?.publisher??undefined}/></label>
          <label>{t('Шыққан жылы','Год','Year')}<input name="year" type="number" min="1" max="2100" defaultValue={editing?.year??imported?.first_publish_year}/></label>
          <label>{t('Бет саны','Страниц','Pages')}<input name="pages" type="number" min="1" max="100000" defaultValue={editing?.pages??undefined}/></label>
          <label>{t('Формат','Формат','Format')}<input name="format" maxLength={50} defaultValue={editing?.format||'Қағаз'}/></label>
          <label>{t('Қосылатын дана','Добавить экземпляры','Copies to add')}<input name="copyCount" type="number" min="0" max="100" defaultValue={0}/></label>
          <label>{t('Филиал','Филиал','Branch')}<select name="branchId">{branches.data?.map(row=><option value={row.id} key={row.id}>{label(row.name,t)}</option>)}</select></label>
          <label>{t('Сөре','Полка','Shelf')}<input name="shelf" maxLength={25}/></label>
          <label>{t('Атауы (орысша)','Название (русский)','Title (Russian)')}<input name="titleRu" maxLength={220} defaultValue={editing?.titleRu}/></label>
          <label>{t('Атауы (ағылшынша)','Название (английский)','Title (English)')}<input name="titleEn" maxLength={220} defaultValue={editing?.titleEn}/></label>
          <label>{t('Алғаш шыққан жылы','Год первого издания','First published')}<input name="firstPublishedYear" type="number" min="1" max="2100" defaultValue={editing?.firstPublishedYear}/></label>
          <label className="wide">{t('Сипаттама (орысша)','Описание (русский)','Description (Russian)')}<textarea name="descriptionRu" maxLength={4000} defaultValue={editing?.descriptionRu}/></label>
          <label className="wide">{t('Сипаттама (ағылшынша)','Описание (английский)','Description (English)')}<textarea name="descriptionEn" maxLength={4000} defaultValue={editing?.descriptionEn}/></label>
          <label className="wide">{t('Сипаттама','Описание','Description')}<textarea name="description" maxLength={4000} defaultValue={editing?.description}/></label>
          <div className="wide actions"><button className="button" disabled={busy}>{t('Сақтау','Сохранить','Save')}</button>{editing&&<button className="button outline" type="submit" value="archive" disabled={busy}>{t('Архивтеу','Архивировать','Archive')}</button>}</div>
        </form>
        {!!detail.data?.copies?.length&&<details><summary>{t('Қордағы даналар мен сөрелер','Экземпляры и полки','Current copies and shelves')}</summary>
          <ul className="rows compact">{detail.data.copies.map(copy=><li key={copy.id}>{label(copy.branch.name,t)} · {copy.shelf??'—'} · {copy.inventory??'—'} · {copyLabel(copy.status,t)}</li>)}</ul>
        </details>}
      </section>
    </>}
    {tab==='settings'&&dashboard.data&&<section className="panel section measure"><h2>{t('Кітапхана ережелері','Настройки выдачи','Circulation policy')}</h2><form className="form-grid" onSubmit={event=>{event.preventDefault();void run('admin/settings','PATCH',Object.fromEntries([...new FormData(event.currentTarget)].map(([key,value])=>[key,Number(value)])));}}>
      <label>{t('Брон, минут','Срок брони, минут','Hold duration, minutes')}<input name="holdMinutes" type="number" min="5" max="1440" required defaultValue={settings.holdMinutes??60}/></label>
      <label>{t('Брон шегі','Лимит броней','Active hold limit')}<input name="maxHolds" type="number" min="1" max="25" required defaultValue={settings.maxHolds??3}/></label>
      <label>{t('Кітап беру, күн','Срок выдачи, дней','Loan period, days')}<input name="loanDays" type="number" min="1" max="90" required defaultValue={settings.loanDays??14}/></label><button className="button" disabled={busy}>{t('Сақтау','Сохранить','Save')}</button>
    </form></section>}
    {tab==='reviews'&&<section className="panel section"><h2>{t('Модерация','Модерация','Moderation')}</h2><ul className="rows">{dashboard.data?.reviews.map(row=><li key={row.id}><strong>{row.book.title} · {row.rating}/5</strong><p>{row.comment}</p><button className="button outline" disabled={busy} onClick={()=>run('admin/reviews/'+row.id,'PATCH')}>{t('Жариялау','Опубликовать','Approve')}</button></li>)}</ul>{dashboard.data?.reviews.length===0&&<p>{t('Тексерілетін пікір жоқ.','Нет отзывов на проверке.','No pending reviews.')}</p>}
      <h3>{t('Жарияланған пікірлер','Опубликованные отзывы','Published reviews')}</h3>
      {published.error?<p role="alert">{feedback(published.error,t)}</p>:!published.data?<Loading/>:published.data.total?<><ul className="rows">{published.data.items.map(row=><li key={row.id}><strong>{row.book.title} · {row.rating}/5 · {row.user.name}</strong><p>{row.comment}</p></li>)}</ul><Pager page={reviewPage} total={published.data.total} take={published.data.take} setPage={setReviewPage} t={t}/></>:<p>{t('Жарияланған пікір жоқ.','Нет опубликованных отзывов.','No published reviews.')}</p>}
    </section>}
    {tab==='audit'&&<section className="panel section"><h2>{t('Әрекеттер журналы','Журнал действий','Activity log')}</h2><ul className="rows">{dashboard.data?.audit.map(row=><li key={row.id}>{auditLabel(row.action,t)} · {dateLabel(row.createdAt,t)}</li>)}</ul></section>}
  </>;
}

function Contact({t}:{t:T}){
  const branches=useData<Branch[]>('branches');
  const [note,setNote]=useState('');
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  return <section className="panel measure"><h1>{t('Байланыс','Контакты','Contact')}</h1><form onSubmit={async event=>{
    event.preventDefault();const form=event.currentTarget;setBusy(true);setNote('');
    try{await change('contact','POST',Object.fromEntries(new FormData(form)));setError(false);setNote(t('Хабарлама сақталды.','Сообщение сохранено.','Your message was saved.'));form.reset();}
    catch(err){setError(true);setNote(feedback(err,t));}finally{setBusy(false);}
  }}>
    <label>{t('Атың','Имя','Name')}<input name="name" maxLength={90} required/></label>
    <label>Email<input name="email" type="email" maxLength={254} required/></label>
    <label>{t('Тақырып','Тема','Subject')}<input name="subject" maxLength={120} required/></label>
    <label>{t('Хабарлама','Сообщение','Message')}<textarea name="message" maxLength={2000} required/></label>
    <button className="button" disabled={busy}>{t('Жіберу','Отправить','Send')}</button>
  </form>{note&&<p role={error?'alert':'status'}>{note}</p>}
  <h2>{t('Филиалдар','Филиалы','Branches')}</h2><ul className="rows">{branches.data?.map(row=><li key={row.id}><strong>{row.name}</strong>{row.address&&<p>{row.address}</p>}{row.hours&&<p>{row.hours}</p>}</li>)}</ul></section>;
}

function ResetForm({t}:{t:T}){
  const {data:status}=useData<{enabled:boolean}>('auth/reset-status');
  const [token,setToken]=useState('');
  const [note,setNote]=useState('');
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  useEffect(()=>setToken(new URLSearchParams(location.search).get('token')||''),[]);
  return <section className="panel measure auth-panel"><h1>{t('Құпиясөзді қалпына келтіру','Восстановление пароля','Reset your password')}</h1>
    {!token&&status?.enabled===false&&<p>{t('Пошта қызметі бапталмаған.','Почтовая служба не настроена.','Email delivery is not configured.')}</p>}
    {(!!token||status?.enabled)&&<form onSubmit={async event=>{
      event.preventDefault();const values=Object.fromEntries(new FormData(event.currentTarget));
      setBusy(true);setError(false);setNote('');
      try{
        await change('auth/'+(token?'reset':'request-reset'),'POST',token?{token,password:values.password}:values);
        if(token){location.assign('/login');return;}
        setNote(t('Аккаунт бар болса, поштаға нұсқаулық жіберіледі.','Если аккаунт существует, проверьте почту.','If the account exists, check your email.'));
      }catch(err){setError(true);setNote(feedback(err,t));}finally{setBusy(false);}
    }}>
      {token?<label>{t('Жаңа құпиясөз','Новый пароль','New password')}<PasswordField t={t} name="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label>:<label>Email<input name="email" type="email" required maxLength={254}/></label>}
      <button className="button" disabled={busy}>{t('Жіберу','Отправить','Submit')}</button>
    </form>}
    {note&&<p role={error?'alert':'status'}>{note}</p>}<Link className="underlined" href="/login">{t('Кіру','Войти','Sign in')}</Link></section>;
}

function AdminOperations({t,tab}:{t:T;tab:string}){
  const [query,setQuery]=useState('');
  const [note,setNote]=useState('');
  const [editingBranch,setEditingBranch]=useState<Branch|null>(null);
  const [busy,setBusy]=useState(false);
  const users=useData<User[]>(tab==='people'?'admin/users?'+new URLSearchParams({q:query}):null);
  const copies=useData<(Copy & {inventory:string;book:{title:string}})[]>(tab==='inventory'?'admin/copies?'+new URLSearchParams({q:query}):null);
  const branches=useData<Branch[]>(tab==='inventory'?'branches':null);
  const messages=useData<{id:string;subject:string;name:string;email:string;message:string}[]>(tab==='messages'?'admin/messages':null);
  async function run(path:string, method:string, body:unknown, refresh:()=>void){
    setBusy(true);setNote('');
    try{await change(path,method,body);setNote(t('Сақталды.','Сохранено.','Saved.'));refresh();return true;}
    catch(err){setNote(feedback(err,t));return false;}
    finally{setBusy(false);}
  }
  return <section className="panel section">
    {tab==='messages'?<><h2>{t('Байланыс хабарламалары','Входящие сообщения','Contact inbox')}</h2>
      {messages.data?.length===0&&<Empty>{t('Хабарламалар жоқ.','Сообщений нет.','No messages.')}</Empty>}
      <ul className="rows">{messages.data?.map(row=><li key={row.id}><strong>{row.subject}</strong><small>{row.name} · {row.email}</small><p>{row.message}</p></li>)}</ul>
    </>:<>
      <form className="inline-form" onSubmit={event=>{event.preventDefault();setQuery(String(new FormData(event.currentTarget).get('q')||''));}}>
        <label>{tab==='people'?'Email':t('Кітап атауы','Название книги','Book title')}<input name="q" maxLength={100}/></label><button className="button outline">{t('Іздеу','Поиск','Search')}</button>
      </form>
      {note&&<p role="status">{note}</p>}
      {tab==='people'&&<ul className="rows">{users.data?.map(row=><li key={row.id}><strong>{row.name}</strong><small>{row.email}</small><form className="inline-form" onSubmit={event=>{
        event.preventDefault();const role=new FormData(event.currentTarget).get('role');if(role!==row.role)void run('admin/users/'+row.id,'PATCH',{role},users.refresh);
      }}><label>{t('Рөл','Роль','Role')}<select name="role" defaultValue={row.role}>{['READER','LIBRARIAN','ADMIN'].map(value=><option key={value} value={value}>{roleLabel(value,t)}</option>)}</select></label><button className="button outline" disabled={busy}>{t('Сақтау','Сохранить','Save')}</button></form></li>)}</ul>}
      {tab==='inventory'&&<>
        <h2>{t('Кітап даналары','Экземпляры','Copies')}</h2>
        <ul className="rows">{copies.data?.map(row=><li key={row.id}><strong>{row.book.title}</strong><small>{label(row.branch.name,t)} · {row.shelf??'—'} · {row.inventory}</small><span>{copyLabel(row.status,t)}</span>
          {!['HELD','ISSUED'].includes(row.status)&&<form className="inline-form" onSubmit={event=>{event.preventDefault();const status=new FormData(event.currentTarget).get('status');if(status!==row.status)void run('librarian/copies/'+row.id,'PATCH',{status},copies.refresh);}}><label>{t('Күйі','Статус','Status')}<select name="status" defaultValue={row.status}>{['AVAILABLE','REPAIR','REMOVED'].map(value=><option key={value} value={value}>{copyLabel(value,t)}</option>)}</select></label><button className="button outline" disabled={busy}>{t('Сақтау','Сохранить','Save')}</button></form>}
        </li>)}</ul>
        <h2>{t('Филиалдар','Филиалы','Branches')}</h2><ul className="rows">{branches.data?.map(row=><li key={row.id}><strong>{row.name}</strong> {row.address} {row.hours}<button className="text-button" onClick={()=>setEditingBranch(row)}>{t('Өңдеу','Изменить','Edit')}</button></li>)}</ul>
        <form className="form-grid" key={editingBranch?.id??'new'} onSubmit={async event=>{
          event.preventDefault();const form=event.currentTarget;const fields=Object.fromEntries([...new FormData(form)].filter(([,value])=>!!value));
          if(await run('admin/branches'+(editingBranch?'/'+editingBranch.id:''),editingBranch?'PATCH':'POST',fields,()=>{branches.refresh();copies.refresh();})) {form.reset();setEditingBranch(null);}
        }}>
          <label>{t('Филиал атауы','Название филиала','Branch name')}<input name="name" required maxLength={90} defaultValue={editingBranch?.name}/></label>
          <label>{t('Мекенжай','Адрес','Address')}<input name="address" maxLength={160} defaultValue={editingBranch?.address??''}/></label>
          <label>{t('Жұмыс уақыты','Часы работы','Opening hours')}<input name="hours" maxLength={120} defaultValue={editingBranch?.hours??''}/></label>
          <div className="actions wide"><button className="button" disabled={busy}>{t('Сақтау','Сохранить','Save')}</button>{editingBranch&&<button type="button" className="button outline" onClick={()=>setEditingBranch(null)}>{t('Бас тарту','Отмена','Cancel')}</button>}</div>
        </form>
      </>}
    </>}
  </section>;
}
