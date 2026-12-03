"""Stage the static site and its lab downloads for GitHub Pages."""
import argparse
from pathlib import Path
from shutil import copy2, copytree

ROOT = Path(__file__).resolve().parents[1]
LABS = ROOT / "docs" / "labs"


def package(destination: Path) -> None:
    reports = [Path(f"LibSearch-LZ-{number:02}.docx") for number in range(1, 16)]
    reports.append(Path("LibSearch-Word-LZ-01-15.zip"))
    reports.extend(Path("evidence") / name for name in (
        "financial-model.xlsx", "LibSearch-defense.pptx", "forecast.ipynb", "throughput.csv",
    ))
    for report in reports:
        if not (LABS / report).is_file():
            raise FileNotFoundError(LABS / report)

    copytree(ROOT / "dist", destination)
    (destination / ".nojekyll").touch()
    for report in reports:
        target = destination / "reports" / report
        target.parent.mkdir(parents=True, exist_ok=True)
        copy2(LABS / report, target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="New directory for the deployment files")
    package(parser.parse_args().destination)
