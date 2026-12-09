export type Lang = 'kk'|'ru'|'en';
export function tr(lang:Lang, kk:string, ru:string, en:string) {
  return {kk,ru,en}[lang];
}

export type T = (kk:string,ru:string,en:string)=>string;
type Labels = Record<string,[string,string,string]>;
const dictionary:Labels={
  'Ақпараттық технологиялар':['Ақпараттық технологиялар','Информационные технологии','Information Technology'],
  'Қазақ әдебиеті':['Қазақ әдебиеті','Казахская литература','Kazakh Literature'],
  'Әлем әдебиеті':['Әлем әдебиеті','Мировая литература','World Literature'],
  'Балалар әдебиеті':['Балалар әдебиеті','Детская литература','Children’s Literature'],
  'Ғылым және білім':['Ғылым және білім','Наука и образование','Science and Education'],
  'Тарих':['Тарих','История','History'], 'Оқу құралдары':['Оқу құралдары','Учебные пособия','Educational Resources'],
  'Өнер және мәдениет':['Өнер және мәдениет','Искусство и культура','Arts and Culture'],
  'Бизнес және экономика':['Бизнес және экономика','Бизнес и экономика','Business and Economics'],
  'Көркем әдебиет':['Көркем әдебиет','Художественная литература','Fiction'],
  'Психология':['Психология','Психология','Psychology'], 'Детектив':['Детектив','Детектив','Mystery'],
  'Фантастика':['Фантастика','Фантастика','Speculative Fiction'], 'Философия':['Философия','Философия','Philosophy'],
  'Роман':['Роман','Роман','Novel'], 'Жасөспірімдер':['Жасөспірімдер','Для подростков','Young Adult'],
  'Мемуар':['Мемуар','Мемуары','Memoir'], 'Поэзия':['Поэзия','Поэзия','Poetry'],
  'Қазақша':['Қазақша','Казахский','Kazakh'], 'Аударма':['Аударма','Перевод','Translation'],
  'Қағаз':['Қағаз','Печатная книга','Print'],
  'Оқу филиалы · демо':['Оқу филиалы · демо','Учебный филиал · демо','Training branch · demo'],
  'LibSearch — Оқу филиалы':['LibSearch — Оқу филиалы','LibSearch — Учебный филиал','LibSearch — Training Branch'],
  'LibSearch — Орталық кітапхана':['LibSearch — Орталық кітапхана','LibSearch — Центральная библиотека','LibSearch — Central Library'],
  'LibSearch — Ғылыми кітапхана':['LibSearch — Ғылыми кітапхана','LibSearch — Научная библиотека','LibSearch — Research Library'],
  'LibSearch — Қалалық филиал':['LibSearch — Қалалық филиал','LibSearch — Городской филиал','LibSearch — City Branch'],
  READER:['Оқырман','Читатель','Reader'], LIBRARIAN:['Кітапханашы','Библиотекарь','Librarian'], ADMIN:['Әкімші','Администратор','Administrator'],
  AVAILABLE:['Қолжетімді','В наличии','Available'], HELD:['Брондалған','Забронировано','Reserved'],
  COPY_ISSUED:['Оқырманға берілген','Выдано читателю','Borrowed'], BORROWED:['Оқырманға берілген','Выдано читателю','Borrowed'],
  LOANED:['Оқырманға берілген','Выдано читателю','Borrowed'], REPAIR:['Жөндеуде','На ремонте','Under repair'],
  REMOVED:['Қордан шығарылған','Списано','Withdrawn'], QUEUED:['Кезекте','В очереди','In queue'],
  HOLD_CONFIRMED:['Брон расталды','Бронь подтверждена','Reservation confirmed'],
  HOLD_READY:['Кітап алуға дайын','Книга готова к выдаче','Book ready for pickup'],
  HOLD_EXPIRED:['Бронның мерзімі аяқталды.','Срок брони истёк.','The reservation expired.'],
  QUEUE_READY:['Кезегің келді','Подошла ваша очередь','Your turn has arrived'],
  'archive-book':['Кітап архивтелді','Книга архивирована','Book archived'],
  'edit-book':['Кітап өңделді','Книга изменена','Book edited'],
  'add-book':['Кітап қосылды','Книга добавлена','Book added'],
  'branch-save':['Филиал сақталды','Филиал сохранён','Branch saved'],
  ready:['Алып кетуге дайын','Готово к выдаче','Ready for pickup'],
  issue:['Кітап берілді','Книга выдана','Book checked out'],
  return:['Кітап қайтарылды','Книга возвращена','Book returned'],
};
export const label = (value:string,t:T) => Object.hasOwn(dictionary,value)?t(...dictionary[value]):value;
export const copyLabel=(value:string,t:T)=>label(value==='ISSUED'?'COPY_ISSUED':value,t);
export const roleLabel=(value:string,t:T)=>label(value,t);
export const profileLabel=(name:string,role:string,t:T)=>/^Демо (кітапханашы|әкімші)$/iu.test(name)?roleLabel(role,t):name;
export const dateLabel=(value:string,t:T)=>new Date(value).toLocaleString(t('kk-KZ','ru-RU','en-GB'),{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Qyzylorda'});
export const translated=(t:T,kk:string,ru?:string|null,en?:string|null)=>t(kk,ru||kk,en||kk);
export function noticeLabel(row:{text:string;kind?:string|null;reference?:string|null},t:T){
  const [plain,code]=row.text.split(' · ');
  const legacy:Record<string,string>={'Брон расталды':'HOLD_CONFIRMED','Кітап алуға дайын':'HOLD_READY','Бронның мерзімі аяқталды.':'HOLD_EXPIRED','Кезегіңіз келді':'QUEUE_READY'};
  const kind=row.kind ?? (Object.hasOwn(legacy,plain)?legacy[plain]:undefined);
  return kind?[label(kind,t),row.reference||code].filter(Boolean).join(' · '):row.text;
}
