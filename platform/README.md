# LibSearch Full-Stack

Кітапхана каталогы, оқырман аккаунттары, филиал қоры, кезек және кітап беру. Next.js, React, TypeScript, Tailwind CSS, Prisma, PostgreSQL, Zod, React Hook Form, Lucide және Recharts.

Оқу жұмыстары репозиторийдің [docs/labs](../docs/labs/) бумасында және [GitHub Pages портфолиосында](https://azharshyrynkhan06.github.io/Libsearch/project.html#materials). GitHub Pages статикалық демоны жүргізеді. Серверлік нұсқа Next.js runtime және PostgreSQL қолданады.

## Жергілікті іске қосу

Node.js 22.18+ және PostgreSQL 17 ұсынылады. Барлық пәрмен осы `platform` бумасында орындалады.

```sh
cp .env.example .env
docker compose up -d
npm ci
npx prisma migrate deploy
npm run seed
npm run dev
```

Сайт әдепкіде `http://localhost:3000` мекенжайында. PostgreSQL хосты басқа болса, `DATABASE_URL` ауыстыр. Браузерде ашатын origin `APP_ORIGIN` мәніне дәл сәйкес болсын.

Seed 14 жергілікті оқу атауын және Open Library API-ден сақталған 1 179 библиографиялық жазбаны енгізеді. Бірнеше тақырыптағы қайталанған кітаптар алынып тасталды. Әр импортталған жазбада дереккөз сілтемесі сақталады. Мұқабалар Open Library Covers API-ден келеді, мұқаба жоқ болса интерфейс атауы бар мұқаба көрсетеді. Seed тек оқу филиалына 30 үлгі дана қосады. Шынайы каталог, мекенжай, қойма, оқырман және есеп нәтижесі ретінде қолданба.

## Рөлдер

- **Reader** тіркеледі, брондайды, кезекке тұрады, таңдаулыларын және пікірлерін жүргізеді.
- **Librarian** бронды дайындайды, кітапты береді және қайтаруды тіркейді.
- **Admin** каталогты, филиалдарды, қорды, рөлдерді, пікір модерациясын, ережелерді және есептерді басқарады.

Арнайы локал демода ғана `DEMO_ADMIN_PASSWORD` және `DEMO_LIBRARIAN_PASSWORD` орнатып seed іске қос. Құпиясөздер кемінде 12 таңбалы. Бұл режимде email мекенжайлары `admin@libsearch.test` және `librarian@libsearch.test`. Өндірісте demo айнымалыларын бос қалдыр. Нақты қызметкер тіркелген соң сенімді оператор сервер ортасында `STAFF_EMAIL` және `STAFF_ROLE` орнатып `npm run provision` іске қоса алады.

## Сынақтар мен production build

```sh
npm test
npm run build
npm start
```

E2E үшін бөлек PostgreSQL сынақ базасын дайындап, migration және demo staff seed жүргіз. Серверге және тестке бір `DATABASE_URL` бер. Chromium орнату үшін `npx playwright install chromium`. Содан кейін `npm run test:e2e`. Қосымша `TEST_ORIGIN` (әдепкі localhost:3000) және орнатылған браузерді пайдалану үшін `CHROMIUM_PATH` бар. Тестте жаңа оқу аккаунттары, кітаптар және брондар жасалады.

## Vercel

1. Осы GitHub репозиторийін Vercel-ге импортта. **Root Directory** ретінде `platform`, **Framework** ретінде Next.js таңда.
2. PostgreSQL сервисін қос. PostgreSQL пайдаланушысы migration жасауға және `pg_trgm` кеңейтімін пайдалануға құқылы болсын. Vercel-ге `DATABASE_URL` және нақты HTTPS URL-і бар `APP_ORIGIN` енгіз.
3. Өндіріс дерекқорында `npx prisma migrate deploy` орында. Оқу деректері керек арнайы демода ғана `npm run seed` іске қос. Нақты ортадағы кітаптар мен филиалдарды әкімші панелінен немесе тексерілген каталог дерегінен енгіз.
4. Vercel build пәрмені `npm run build`. Сілтемені ашып, жаңа аккаунт, брон және кітап беру сценарийін тексер.
5. Құпиясөзді қалпына келтіру үшін Resend-те sender доменін тексеріп, `RESEND_API_KEY` және `RESET_FROM` енгіз. Пошта жеткізілімі осы провайдерге тәуелді. Брондарды трафиксіз кезеңде де тазарту үшін `CRON_SECRET` қойып, scheduler арқылы `GET /api/maintenance` шақыр. Authorization тақырыбы `Bearer <CRON_SECRET>`.

[Архитектура, ER-диаграмма және брон айналымы](docs/architecture.md).

## Қолданыстағы каталогты жаңарту

Алдымен нақты нысана базаның PostgreSQL резервтік көшірмесін жасап, оны бөлек базаға қалпына келтіру арқылы тексер. Migration-ды және каталог сценарийін сол оқшауланған базаға тексеріп ал. Сценарийде әдепкі әрекет есеп шығарады, ал `--apply` деректерді жазады.

```sh
npx prisma migrate deploy
node prisma/backfill-catalog.mjs
LIBSEARCH_BACKUP_VERIFIED=1 node prisma/backfill-catalog.mjs --apply
```

Демонстрациялық филиалдар мен дана санын есептеу үшін дайын демо дерекқорында сол пәрмендерге `--demo-stock` жалаушасын қос. Есептің `incomplete` бөлімі қолда бар дереккөздерден қай библиографиялық өрістерді толықтыру керегін көрсетеді. Жаңа көшірмелер жеке жазба ретінде қосылады. Қолданыстағы броны немесе берілімі бар даналарды сценарий өңдемейді.
