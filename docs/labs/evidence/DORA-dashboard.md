# Lab 10 · LibSearch DORA дашборды

[DORA метрикалары](DORA-metrics.md) · [Релиз жоспары](release-plan.md) · [Кері қайтару чек-парағы](rollback-checklist.md)

**Орта** — GitHub Pages. **Бақылау кезеңі (UTC)** — 2026-12-03 – 2026-12-09.

| Метрика | Нәтиже | Есептеу тәсілі |
| --- | --- | --- |
| Deployment frequency | **2 жарияланым / 7 күн (0.29 жарияланым/күн)** | Сәтті жарияланымдар саны / күн саны |
| Lead time for changes | **32.5 секунд (n=2)** | Коммиттен Pages build аяқталғанға дейінгі уақыттың медианасы |
| Change failure rate | **Дерек жеткіліксіз** | Инцидент туғызған жарияланымдар / барлық сәтті жарияланымдар |
| Failed deployment recovery time | **Дерек жеткіліксіз** | Инцидент басталғаннан қызмет қалпына келгенге дейінгі уақыттың медианасы |

## Бақыланған жарияланымдар

| Коммит | Pages аяқталған уақыт (UTC) |
| --- | --- |
| [a699655](https://github.com/azharshyrynkhan06/Libsearch/commit/a69965592b95592698945a333632acdde7e0acfb) | 2026-12-03T09:28:44Z |
| [274168b](https://github.com/azharshyrynkhan06/Libsearch/commit/274168ba98affd6d85438ddc2488887ef26342b4) | 2026-12-03T10:18:00Z |

Pages API-дегі build аяқталу уақыты сайт жаңаруының жуық өлшемі ретінде алынды.
Ақау мен қалпына келу метрикалары үшін жарияланымға байланыстырылған инцидент журналы қолданылады. CI тексерістерінің күйі GitHub Actions-те көрсетіледі.

## Дерек, код және қайта есептеу

- [Pages жарияланымдары](dora-deployments.json) · [Инцидент журналы](dora-incidents.json)
- [Дерек жинау коды](collect-dora.sh) · [Метрикаларды есептеу коды](build-dora.py)

Осы бумада `bash collect-dora.sh` орында. Скриптке GitHub CLI (`gh`) және `jq` қажет.
Содан кейін `python3 build-dora.py --start 2026-12-03 --end 2026-12-09` орында.

Инцидент жазбасына `deployment_commit`, `deployment_at`, `started_at` және `restored_at` (қалпына келмесе `null`) енгізіледі. `coverage_complete` бүкіл бақылау кезеңінің инциденттері тексерілгенде ғана `true` болады.
