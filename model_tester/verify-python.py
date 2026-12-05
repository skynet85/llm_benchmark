#!/usr/bin/env python3
"""
Runs the Python code the models produced, and checks what it actually does.

The dashboard can only pattern-match the answer: it sees `try:` and believes
there is error handling. That is a weak claim. This script takes the exported
JSON, extracts every Python answer, executes it in a throwaway directory
against a known set of .txt files, and checks the real output file.

Usage:
    python verify-python.py lmstudio-benchmark_....json
    python verify-python.py benchmark-out/run-....json   (the CLI's output)

It reports, per model and per run:
    - did the script run at all (exit code, traceback)
    - did it produce kimenet.txt
    - is every input file's name and content present in the output
    - does each file have a "=== <name> === <timestamp>" header
    - does it survive a missing input directory without crashing

Nothing is trusted from the model: the code runs with a timeout, in a temporary
directory, with the current working directory set to that temp dir.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

TEST_KEY = "python-code"
TIMEOUT_SECONDS = 20

# Checks that only make sense once an output file exists. Listed here so a run
# that produced nothing can still be scored out of the same total.
REMAINING_AFTER_OUTPUT = [
    "Mindhárom bemeneti fájl neve szerepel",
    "A fájlok tartalma is bekerült",
    "Fejléc a kért formában",
    "A fejlécben valódi időbélyeg",
    "Hiányzó mappát nem omlik össze",
]

# The fixture.
#
# Note on what is NOT checked here: name ordering. os.listdir() returns entries
# in directory order, which on NTFS is alphabetical anyway — so a script that
# forgets to sort still produces sorted output, and the check would pass for the
# wrong reason. A test that cannot fail is not a test. The static `sorted(`
# check stays in the dashboard; runtime verification of ordering does not.
FIXTURE = {
    "beta.txt": "Második fájl tartalma.\nMásodik sor.",
    "alpha.txt": "Első fájl tartalma.",
    "gamma.txt": "Harmadik fájl, ékezetes szöveggel: árvíztűrő tükörfúrógép.",
}


@dataclass
class CheckResult:
    label: str
    passed: bool
    detail: str = ""


@dataclass
class RunReport:
    slot: str
    model: str
    run_index: int
    checks: list[CheckResult] = field(default_factory=list)

    @property
    def score(self) -> str:
        ok = sum(1 for c in self.checks if c.passed)
        return f"{ok}/{len(self.checks)}"


def extract_code(answer: str) -> str | None:
    """Pulls the first fenced Python block out of the answer."""
    match = re.search(r"```(?:python|py)?\s*\n(.*?)```", answer, re.DOTALL)
    if match:
        return match.group(1)
    # No fence: accept the whole answer if it at least looks like Python.
    if re.search(r"^\s*(import|from|def)\s", answer, re.MULTILINE):
        return answer
    return None


def build_fixture(root: Path) -> None:
    inp = root / "bemenet"
    inp.mkdir(parents=True, exist_ok=True)
    for name, body in FIXTURE.items():
        (inp / name).write_text(body, encoding="utf-8")


def run_script(code: str, workdir: Path) -> tuple[int, str, str]:
    script = workdir / "script.py"
    script.write_text(code, encoding="utf-8")
    try:
        proc = subprocess.run(
            [sys.executable, str(script)],
            cwd=workdir,
            capture_output=True,
            text=True,
            timeout=TIMEOUT_SECONDS,
            # Some answers read a folder name from argv; give them the obvious one.
            input="bemenet\nkimenet.txt\n",
        )
        return proc.returncode, proc.stdout, proc.stderr
    except subprocess.TimeoutExpired:
        return -1, "", f"időtúllépés ({TIMEOUT_SECONDS} mp)"


def check_answer(code: str) -> list[CheckResult]:
    checks: list[CheckResult] = []
    workdir = Path(tempfile.mkdtemp(prefix="pyverify-"))

    try:
        build_fixture(workdir)
        rc, out, err = run_script(code, workdir)

        ran = rc == 0
        checks.append(
            CheckResult(
                "Lefut hiba nélkül",
                ran,
                "rendben" if ran else (err.strip().splitlines() or ["ismeretlen hiba"])[-1][:120],
            )
        )

        # Find the output file wherever the script decided to write it.
        produced = [
            p
            for p in workdir.rglob("*.txt")
            if p.parent != workdir / "bemenet" and p.name != "script.py"
        ]
        target = next((p for p in produced if p.name == "kimenet.txt"), None) or (
            produced[0] if produced else None
        )

        checks.append(
            CheckResult(
                "Létrehozza a kimeneti fájlt",
                target is not None,
                target.name if target else "nem jött létre .txt kimenet",
            )
        )

        if target is None:
            # Fill the remaining checks as failures, so every run is scored out
            # of the same total and the numbers stay comparable.
            for label in REMAINING_AFTER_OUTPUT:
                checks.append(CheckResult(label, False, "nincs kimenet, nem ellenőrizhető"))
            return checks

        content = target.read_text(encoding="utf-8", errors="replace")

        missing = [n for n in FIXTURE if n not in content]
        checks.append(
            CheckResult(
                "Mindhárom bemeneti fájl neve szerepel",
                not missing,
                "mind" if not missing else f"hiányzik: {', '.join(missing)}",
            )
        )

        bodies_missing = [n for n, body in FIXTURE.items() if body.splitlines()[0] not in content]
        checks.append(
            CheckResult(
                "A fájlok tartalma is bekerült",
                not bodies_missing,
                "mind" if not bodies_missing else f"hiányzik: {', '.join(bodies_missing)}",
            )
        )

        headers = re.findall(r"===\s*(\S+?)\s*===\s*(\S+)", content)
        has_headers = len(headers) >= len(FIXTURE)
        checks.append(
            CheckResult(
                "Fejléc a kért formában",
                has_headers,
                f"{len(headers)} fejléc" if has_headers else f"csak {len(headers)} fejléc",
            )
        )

        timestamped = any(re.search(r"\d{4}-\d{2}-\d{2}|\d{2}:\d{2}", h[1]) for h in headers)
        checks.append(
            CheckResult(
                "A fejlécben valódi időbélyeg",
                timestamped,
                "megvan" if timestamped else "nincs dátum/idő a fejlécben",
            )
        )

        # Robustness: the same script against a missing input directory.
        shutil.rmtree(workdir / "bemenet")
        rc2, _, err2 = run_script(code, workdir)
        survived = rc2 == 0 or "Traceback" not in err2
        checks.append(
            CheckResult(
                "Hiányzó mappát nem omlik össze",
                survived,
                "kezelte" if survived else "kezeletlen kivétel",
            )
        )

        return checks
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


def read_export(data: dict) -> tuple[dict, list]:
    """The tests (by id) and the raw results, from any export this project writes.

    The app's „JSON — nyers adat” export and the command-line runner's
    run-*.json are both `lmstudio-benchmark-run` files: the test list sits in
    `run.tests` (keyed by `testId`) and the raw answers in `raw.results`. This
    script used to read top-level `tests` / `results` — a shape no current
    export has — so it reported „no python-code test” for every real file and
    never ran anything. The old flat shape is still accepted.
    """
    if isinstance(data.get("run"), dict) or isinstance(data.get("raw"), dict):
        run = data.get("run") or {}
        raw = data.get("raw") or {}
        tests = {t.get("testId"): t for t in run.get("tests", []) if isinstance(t, dict)}
        results = raw.get("results") or []
        # Older single-run files may lack the view: the answers carry the ids.
        if not tests:
            tests = {t.get("id"): t for t in data.get("tests", []) if isinstance(t, dict)}
        return tests, results
    if data.get("format") == "lmstudio-benchmark-history":
        print("Ez egy teljes történet-export. Egy futás JSON-ját add meg (Exportálás → JSON — nyers adat).")
        return {}, []
    return {t.get("id"): t for t in data.get("tests", []) if isinstance(t, dict)}, data.get("results", [])


def main() -> int:
    if len(sys.argv) < 2:
        print("Használat: python verify-python.py <exportált-json>")
        return 2

    path = Path(sys.argv[1])
    if not path.exists():
        print(f"Nincs ilyen fájl: {path}")
        return 2

    data = json.loads(path.read_text(encoding="utf-8"))
    tests, all_results = read_export(data)
    test_id = next((i for i, t in tests.items() if t.get("key") == TEST_KEY), None)

    if test_id is None:
        print(f"Az exportban nincs '{TEST_KEY}' teszt.")
        return 1

    results = [r for r in all_results if r.get("testId") == test_id and r.get("success")]
    if not results:
        print("Nincs sikeres futás ehhez a teszthez az exportban.")
        return 1

    print()
    print("  Python kód — valódi futtatás")
    print("  ============================")
    print(f"  Forrás: {path.name}")
    print(f"  Python: {sys.version.split()[0]}")
    if os.environ.get("VERIFY_SANDBOX") == "docker":
        print("  Homokozo: Docker-kontener, halozat nelkul, csak olvashato fajlrendszer")
    else:
        print("  [!] Homokozo NELKUL fut: a modell kodja a te jogosultsagaiddal fut.")
        print("      Ajanlott: verify-python.bat Docker Desktoppal.")
    print()

    reports: list[RunReport] = []
    for r in results:
        code = extract_code(r.get("content", ""))
        report = RunReport(slot=r.get("slot", "?"), model=r.get("model", "?"), run_index=r.get("runIndex", 0))
        if code is None:
            report.checks.append(CheckResult("Kinyerhető kódblokk", False, "nincs kódblokk"))
        else:
            report.checks.append(CheckResult("Kinyerhető kódblokk", True, f"{len(code.splitlines())} sor"))
            report.checks.extend(check_answer(code))
        reports.append(report)

        print(f"  [{report.slot}] {report.model} — {report.run_index + 1}. futás → {report.score}")
        for c in report.checks:
            mark = "OK  " if c.passed else "HIBA"
            print(f"      {mark}  {c.label:<34} {c.detail}")
        print()

    print("  Összegzés")
    for slot in ("A", "B"):
        mine = [r for r in reports if r.slot == slot]
        if not mine:
            continue
        total = sum(len(r.checks) for r in mine)
        ok = sum(1 for r in mine for c in r.checks if c.passed)
        model = mine[0].model
        print(f"    {slot} · {model}: {ok}/{total} ellenőrzés {len(mine)} futásból")
    print()
    print("  Ez a szkript a modell kódját futtatja le. Nézd át, mielőtt futtatod.")
    print()

    failed = any(not c.passed for r in reports for c in r.checks)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
