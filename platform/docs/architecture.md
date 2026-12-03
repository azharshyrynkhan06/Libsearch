# LibSearch архитектурасы

Next.js беттері мен React компоненттері мәзірді, каталогты және рөлдік панельдерді көрсетеді. Route Handlers әр сұранысты Zod арқылы тексереді, сессия мен рөлді PostgreSQL-ден оқиды және Prisma арқылы деректерге қатынайды. Құпиясөз scrypt арқылы тұздалып хэштеледі. Мерзімі бар мөлдір емес сессия токенінің хэші базада, ал токен HttpOnly cookie-де сақталады.

```mermaid
flowchart LR
  Browser[Next.js және React] --> API[Route Handlers және Zod]
  API --> PG[(PostgreSQL арқылы Prisma)]
  API --> OL[Open Library іздеуі]
  API --> Mail[Resend қосылған жағдайда]
```

## Кестелер арасындағы байланыс

```mermaid
erDiagram
  USER ||--o{ SESSION : authenticates
  USER ||--o{ PASSWORD_RESET : requests
  USER ||--o{ RESERVATION : reserves
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ FAVORITE : saves
  USER ||--o{ WAITLIST : joins
  USER ||--o{ REVIEW : writes
  USER ||--o{ COLLECTION : curates
  COLLECTION ||--o{ COLLECTION_BOOK : contains
  BOOK ||--o{ COLLECTION_BOOK : included_in
  BOOK ||--o{ FAVORITE : saved_as
  BOOK ||--o{ WAITLIST : queued_for
  BOOK ||--o{ REVIEW : reviewed
  BOOK ||--o{ BOOK_COPY : held_as
  BRANCH ||--o{ BOOK_COPY : stores
  BOOK_COPY ||--o{ RESERVATION : reserved_by
  RESERVATION ||--o| LOAN : becomes
  BOOK_COPY ||--o{ LOAN : loaned
```

Book ішінде автор мен санаттың мәтіндік өрістері сақталады. Каталогта Open Library-ден алынған библиографиялық жазбалар және филиалға тіркелген BookCopy даналары бөлек. Seed кітаптың жылы немесе басқа дерегі анықталмаса, оның орнына бос мән қалдырады.

## Брон және беру процесі

```mermaid
stateDiagram-v2
  [*] --> CONFIRMED
  CONFIRMED --> READY
  READY --> ISSUED
  ISSUED --> RETURNED
  CONFIRMED --> CANCELLED
  READY --> CANCELLED
  CONFIRMED --> EXPIRED
  READY --> EXPIRED
```

PostgreSQL транзакциясының ішінде шек, қайталану және бос дана тексеріледі. Бір дананың екі белсенді бронға түсуін ішінара unique индекс те бөгейді. Айналым операциялары ортақ транзакциялық lock арқылы реттеледі. Бұл оқу және шағын филиал жүктемесіне арналған. Бас тарту, мерзімнің аяқталуы және қайтару кезектегі келесі жарамды оқырманға уақытша брон жасай алады. Қолжетімділік пен брон оқылғанда мерзімі өткен жазбалар өңделеді. Белсенді трафик болмаған кезде тазарту үшін бапталған scheduler `/api/maintenance` маршрутын шақыра алады.
