#!/usr/bin/env python3
"""Mirror a curated set of Cyrillic reading fonts from crosspoint-reader/crosspoint-fonts
into docs/fonts/ so the web client can fetch them same-origin (GitHub release assets
send no CORS headers, so a browser cannot download them directly).

Usage: python3 tools/sync-fonts.py [release-tag]   (default: sd-fonts-m1-b4, the rolling tag)
"""
import json, sys, urllib.request, zlib
from pathlib import Path

TAG = sys.argv[1] if len(sys.argv) > 1 else "sd-fonts-m1-b4"
BASE = f"https://github.com/crosspoint-reader/crosspoint-fonts/releases/download/{TAG}/"
OUT = Path(__file__).resolve().parent.parent / "docs" / "fonts"

# name in the manifest -> (title, Google Fonts family for the in-browser sample, description)
CURATED = {
    "Literata": ("Literata", "Literata", "Спокойная антиква, созданная для чтения с экрана. Хороший выбор по умолчанию."),
    "Lora": ("Lora", "Lora", "Мягкая каллиграфическая антиква для художественной прозы."),
    "Merriweather": ("Merriweather", "Merriweather", "Плотная и тёплая, хорошо держится на e-ink в мелком кегле."),
    "Alegreya": ("Alegreya", "Alegreya", "Живая литературная антиква с заметным характером."),
    "Vollkorn": ("Vollkorn", "Vollkorn", "Классический книжный шрифт, как в бумажном издании."),
    "SourceSerif4": ("Source Serif", "Source Serif 4", "Строгая переходная антиква, ровная и собранная."),
    "Bitter": ("Bitter", "Bitter", "Брусковые засечки, сделан с расчётом на e-ink."),
    "Inter": ("Inter", "Inter", "Нейтральный шрифт без засечек для тех, кто любит гротеск."),
}


def get(url):
    with urllib.request.urlopen(url, timeout=120) as response:
        return response.read()


def main():
    manifest = json.loads(get(BASE + "fonts.json"))
    by_name = {f["name"]: f for f in manifest["families"]}
    OUT.mkdir(parents=True, exist_ok=True)
    catalog = []
    for name, (title, web_family, description) in CURATED.items():
        family = by_name[name]
        folder = OUT / name
        folder.mkdir(exist_ok=True)
        files = []
        for entry in sorted(family["files"], key=lambda f: int(f["name"].rsplit("_", 1)[1].split(".")[0])):
            target = folder / entry["name"]
            if not (target.exists() and target.stat().st_size == entry["size"]
                    and zlib.crc32(target.read_bytes()) == entry["crc32"]):
                data = get(BASE + entry["name"])
                if len(data) != entry["size"] or zlib.crc32(data) != entry["crc32"]:
                    raise SystemExit(f"checksum mismatch: {entry['name']}")
                target.write_bytes(data)
                print("downloaded", entry["name"])
            files.append({"name": entry["name"], "size": entry["size"], "crc32": entry["crc32"]})
        catalog.append({"name": name, "title": title, "webFamily": web_family,
                        "description": description, "files": files})
    (OUT / "LICENSE.txt").write_bytes(get(BASE + "LICENSE"))
    (OUT / "catalog.json").write_text(json.dumps({"source": BASE, "families": catalog},
                                                 ensure_ascii=False, indent=1) + "\n")
    print("ok", len(catalog), "families")


if __name__ == "__main__":
    main()
