"""Build the Lab 10 dashboard from GitHub Pages and reviewed incident records."""
import argparse
import json
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parent


def timestamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def load(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def build(start, end, source, incident_log):
    lower = datetime.combine(start, time.min, timezone.utc)
    upper = datetime.combine(end + timedelta(days=1), time.min, timezone.utc)
    days = (end - start).days + 1
    if days < 1:
        raise ValueError("The end date must be on or after the start date.")

    deployed = [
        row for row in source["deployments"]
        if row["status"] == "built" and lower <= timestamp(row["updated_at"]) < upper
    ]
    deployed_keys = {(row["commit"], row["updated_at"]) for row in deployed}
    incidents = [
        row for row in incident_log["incidents"]
        if (row["deployment_commit"], row["deployment_at"]) in deployed_keys
    ]
    failed = {(row["deployment_commit"], row["deployment_at"]) for row in incidents}
    lead = [
        (timestamp(row["updated_at"]) - timestamp(row["committed_at"])).total_seconds()
        for row in deployed
        if row.get("committed_at") and timestamp(row["updated_at"]) >= timestamp(row["committed_at"])
    ]
    recovery = [
        (timestamp(row["restored_at"]) - timestamp(row["started_at"])).total_seconds()
        for row in incidents
        if row.get("restored_at") and timestamp(row["restored_at"]) >= timestamp(row["started_at"])
    ]
    count = len(deployed)
    frequency = f"{count} жарияланым / {days} күн ({count / days:.2f} жарияланым/күн)"
    lead_display = f"{median(lead):g} секунд (n={len(lead)})" if lead else "Дерек жеткіліксіз"
    failure_rate = (
        f"{100 * len(failed) / count:.1f}% ({len(failed)}/{count})"
        if count and incident_log["coverage_complete"] else "Дерек жеткіліксіз"
    )
    recovery_display = f"{median(recovery):g} секунд (n={len(recovery)})" if recovery else "Дерек жеткіліксіз"
    lines = [
        "# Lab 10 · LibSearch DORA дашборды", "",
        "[DORA метрикалары](DORA-metrics.md) · [Релиз жоспары](release-plan.md) · [Кері қайтару чек-парағы](rollback-checklist.md)", "",
        f"**Орта** — GitHub Pages. **Бақылау кезеңі (UTC)** — {start} – {end}.", "",
        "| Метрика | Нәтиже | Есептеу тәсілі |",
        "| --- | --- | --- |",
        f"| Deployment frequency | **{frequency}** | Сәтті жарияланымдар саны / күн саны |",
        f"| Lead time for changes | **{lead_display}** | Коммиттен Pages build аяқталғанға дейінгі уақыттың медианасы |",
        f"| Change failure rate | **{failure_rate}** | Инцидент туғызған жарияланымдар / барлық сәтті жарияланымдар |",
        f"| Failed deployment recovery time | **{recovery_display}** | Инцидент басталғаннан қызмет қалпына келгенге дейінгі уақыттың медианасы |",
        "", "## Бақыланған жарияланымдар", "",
        "| Коммит | Pages аяқталған уақыт (UTC) |",
        "| --- | --- |",
    ]
    for row in deployed:
        sha = row["commit"]
        lines.append(f"| [{sha[:7]}](https://github.com/{source['repository']}/commit/{sha}) | {row['updated_at']} |")
    lines += [
        "", "Pages API-дегі build аяқталу уақыты сайт жаңаруының жуық өлшемі ретінде алынды.",
        "Ақау мен қалпына келу метрикалары үшін жарияланымға байланыстырылған инцидент журналы қолданылады. CI тексерістерінің күйі GitHub Actions-те көрсетіледі.",
        "", "## Дерек, код және қайта есептеу", "",
        "- [Pages жарияланымдары](dora-deployments.json) · [Инцидент журналы](dora-incidents.json)",
        "- [Дерек жинау коды](collect-dora.sh) · [Метрикаларды есептеу коды](build-dora.py)", "",
        'Осы бумада `bash collect-dora.sh` орында. Скриптке GitHub CLI (`gh`) және `jq` қажет.',
        f'Содан кейін `python3 build-dora.py --start {start} --end {end}` орында.', "",
        'Инцидент жазбасына `deployment_commit`, `deployment_at`, `started_at` және `restored_at` (қалпына келмесе `null`) енгізіледі. `coverage_complete` бүкіл бақылау кезеңінің инциденттері тексерілгенде ғана `true` болады.', "",
    ]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", required=True, type=date.fromisoformat)
    parser.add_argument("--end", required=True, type=date.fromisoformat)
    args = parser.parse_args()
    result = build(args.start, args.end, load("dora-deployments.json"), load("dora-incidents.json"))
    (ROOT / "DORA-dashboard.md").write_text(result, encoding="utf-8")
