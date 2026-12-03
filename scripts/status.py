"""Run the project tests and generate the portfolio's evidence data."""
import json
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHECKS = {
    "create": "Брон жасалып, қолжетімді дана саны азаяды.",
    "persistence": "Келесі сұрауда брон тізімде сақталады.",
    "duplicate": "Бір сессия кітапты екінші рет брондай алмайды.",
    "unavailable": "Қолда жоқ кітапқа брон жасалмайды.",
    "unknown": "Жоқ кітап идентификаторына 404 қайтарылады.",
    "cancel": "Брон жойылғанда дана саны қалпына келеді.",
    "separate_sessions": "Бір сессия басқа сессияның брондарын өзгерте алмайды.",
    "last_copy": "Соңғы данаға екі сұрау түссе, біреуі ғана сәтті аяқталады.",
}

if __name__ == "__main__":
    result = subprocess.run(
        [sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"],
        cwd=ROOT, capture_output=True, text=True
    )
    if result.returncode:
        sys.stderr.write(result.stderr)
        sys.exit(result.returncode)
    for name in CHECKS:
        if f"test_{name} (" not in result.stderr:
            sys.exit(f"Missing test: {name}")
    books = json.loads((ROOT / "dist" / "books.json").read_text(encoding="utf-8"))
    git_revision = subprocess.run(
        ["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True
    ).stdout.strip() if (ROOT / ".git").exists() else ""
    report = {
        "date": datetime.now(timezone(timedelta(hours=5))).date().isoformat(),
        "books": len(books),
        "checks": list(CHECKS.values()),
        "previous_commit": git_revision or None,
    }
    (ROOT / "dist" / "evidence.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Passed: {len(CHECKS)} API checks")
