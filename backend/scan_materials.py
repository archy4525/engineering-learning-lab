"""Command line: scan the materials folders and print the analysis report.

Usage:  ..\\.venv\\Scripts\\python.exe scan_materials.py [--force] [--json report.json]
"""
from __future__ import annotations

import argparse
import json
import sys
import time

from app import database
from app.config import ensure_dirs, get_settings
from app.services.materials_service import material_report, scan_materials


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="re-analyse even if cached")
    ap.add_argument("--json", help="write the report to this JSON file")
    args = ap.parse_args()
    ensure_dirs()
    database.init_db()
    print("掃描路徑：", [str(p) for p in get_settings().material_roots])
    t0 = time.time()
    last = [0.0]

    def progress(frac: float, msg: str) -> None:
        if time.time() - last[0] > 3:
            last[0] = time.time()
            print(f"  {frac * 100:5.1f}%  {msg}", flush=True)

    with database.session_scope() as db:
        summary = scan_materials(db, progress, force=args.force)
        report = material_report(db)
    print(f"完成：找到 {summary['found']} 份，新分析 {summary['analysed']} 份，使用快取 {summary['cached']} 份，耗時 {time.time() - t0:.0f} 秒")
    for f in summary["files"]:
        if f.get("error"):
            print("  失敗：", f["file"], f["error"])
    if args.json:
        with open(args.json, "w", encoding="utf-8") as fh:
            json.dump(report, fh, ensure_ascii=False, indent=2)
        print("報告已寫入", args.json)


if __name__ == "__main__":
    main()
