#!/usr/bin/env python3
"""Automatic Git & local orphan media pruner for Anndlee Block Belt Academy CMS."""
import argparse
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))


def collect_active_paths():
    active = set()
    manifest_path = os.path.join(ROOT, "assets", "cms-manifest.json")
    if os.path.isfile(manifest_path):
        data = json.loads(open(manifest_path, encoding="utf-8").read())
        for p in data.get("managedMedia", []):
            if isinstance(p, str):
                active.add(p.replace("\\", "/"))
        for sec in ("hero", "programmes", "team", "reels", "cards", "wdt7", "gallery", "logos", "personalPhoto"):
            val = data.get(sec)
            if isinstance(val, dict):
                for v in val.values():
                    if isinstance(v, str) and v.startswith("assets/"):
                        active.add(v)
                    elif isinstance(v, list):
                        for item in v:
                            if isinstance(item, dict):
                                for k in ("img", "src", "avatar"):
                                    if isinstance(item.get(k), str) and item[k].startswith("assets/"):
                                        active.add(item[k])
            elif isinstance(val, list):
                for item in val:
                    if isinstance(item, dict):
                        for k in ("img", "src", "avatar"):
                            if isinstance(item.get(k), str) and item[k].startswith("assets/"):
                                active.add(item[k])
    idx_path = os.path.join(ROOT, "index.html")
    if os.path.isfile(idx_path):
        idx_html = open(idx_path, encoding="utf-8").read()
        for m in re.findall(r"assets/(?:photos|videos)/[A-Za-z0-9._-]+", idx_html):
            active.add(m)
    return active


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="Remove unreferenced cms-* or orphaned photos/videos")
    ap.add_argument("--all-unused", action="store_true", help="Include non-cms-* files under assets/photos and assets/videos")
    args = ap.parse_args()

    active = collect_active_paths()
    orphans = []
    for sub in ("photos", "videos"):
        d = os.path.join(ROOT, "assets", sub)
        if not os.path.isdir(d):
            continue
        for fn in sorted(os.listdir(d)):
            rel = f"assets/{sub}/{fn}"
            if rel in active:
                continue
            if args.all_unused or fn.startswith("cms-"):
                orphans.append(rel)

    if not orphans:
        print("[OK] Zero orphaned CMS photos/videos found.")
        return 0

    print(f"Found {len(orphans)} orphaned media file(s):")
    for o in orphans:
        print("  -", o)

    if args.apply:
        for o in orphans:
            full = os.path.join(ROOT, o.replace("/", os.sep))
            if os.path.isfile(full):
                os.remove(full)
        if os.path.isdir(os.path.join(ROOT, ".git")):
            subprocess.run(["git", "add", "-A", "assets/"], cwd=ROOT, check=False)
        print(f"[PRUNED] Removed {len(orphans)} obsolete file(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
