"""Download the JEE Main B.Tech shifts of 2020-2026 and NTA's final answer keys.

Papers are NTA's own CBT exports: the master paper for a shift, or a candidate's
response sheet for it (same question and option ids, and the same images). Most
are fetched from jee-main.in, a mirror of NTA's PDFs; April 2026 from NTA itself.
Keys are NTA's final answer keys (one per session, or one per shift in 2026),
from NTA's CDN, the Internet Archive's copy of jeemain.nta.ac.in, or the mirror.

Writes into scripts/pyq/papers/ (gitignored). Re-running skips files already
there. Prints one line per file and a summary. Nothing here reads a PDF.

    scripts/pyq/.venv/bin/python -I scripts/pyq/fetch.py
"""

import json
import pathlib
import sys
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT / "papers"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"

MIRROR = "https://jee-main.in/wp-content/uploads"
NTA_CDN = "https://cdnbbsr.s3waas.gov.in/s3f8e59f4b2fe7c5705bf878bbd494ccdf/uploads"
ARCHIVE = "https://web.archive.org/web/2024id_/https://jeemain.nta.ac.in/images"

MON = {1: "Jan", 2: "Feb", 4: "Apr"}

# (year, month, day, shifts) for every B.Tech paper sat.
SHIFTS = [
    (2024, 1, 27, (1, 2)), (2024, 1, 29, (1, 2)), (2024, 1, 30, (1, 2)), (2024, 1, 31, (1, 2)), (2024, 2, 1, (1, 2)),
    (2024, 4, 4, (1, 2)), (2024, 4, 5, (1, 2)), (2024, 4, 6, (1, 2)), (2024, 4, 8, (1, 2)), (2024, 4, 9, (1, 2)),
    (2025, 1, 22, (1, 2)), (2025, 1, 23, (1, 2)), (2025, 1, 24, (1, 2)), (2025, 1, 28, (1, 2)), (2025, 1, 29, (1, 2)),
    (2025, 4, 2, (1, 2)), (2025, 4, 3, (1, 2)), (2025, 4, 4, (1, 2)), (2025, 4, 7, (1, 2)), (2025, 4, 8, (2,)),
    (2026, 1, 21, (1, 2)), (2026, 1, 22, (1, 2)), (2026, 1, 23, (1, 2)), (2026, 1, 24, (1, 2)), (2026, 1, 28, (1, 2)),
    (2026, 4, 2, (1, 2)), (2026, 4, 4, (1, 2)), (2026, 4, 5, (1, 2)), (2026, 4, 6, (1, 2)), (2026, 4, 8, (2,)),
]

# NTA's own links for April 2026 (jeemain.nta.nic.in, "Question Papers").
NTA_2026_APR = {
    "2026-0402-S1": "2026/04/202604092096865379.pdf",
    "2026-0402-S2": "2026/04/20260409481957146.pdf",
    "2026-0404-S1": "2026/04/202604091916616339.pdf",
    "2026-0404-S2": "2026/04/20260409432593766.pdf",
    "2026-0405-S1": "2026/04/20260409828731207.pdf",
    "2026-0405-S2": "2026/04/20260409829414602.pdf",
    "2026-0406-S1": "2026/04/202604092007095665.pdf",
    "2026-0406-S2": "2026/04/20260409725707538.pdf",
    "2026-0408-S2": "2026/04/20260409932754345.pdf",
}

SESSION_KEYS = {
    "key-2024-s1.pdf": f"{ARCHIVE}/Final_Answer_Key_P1_12022024.pdf",
    "key-2024-s2.pdf": f"{ARCHIVE}/FINAL_ANSWER_KEY_JEE_MAIN_SESSION_2_22.04.2024.pdf",
    "key-2025-s1.pdf": f"{NTA_CDN}/2025/02/2025021039.pdf",
    "key-2025-s2.pdf": f"{NTA_CDN}/2025/04/2025041892.pdf",
}

# 2020-2023, from the same mirror. The file name only says where to look: nta.py
# takes the date and shift from the page of NTA's key the question ids are on.
# January 2020 is absent on purpose: those exports carry no question ids, so
# their answers can't be matched. January 2023 isn't on the mirror.
OLDER = {
    "2020-0902-S1": "BTech-2-Sep-2020-S1.pdf",
    "2020-0902-S2": "BTech-2-Sep-2020-S2.pdf",
    "2020-0903-S1": "BTech-3-Sep-2020-S1.pdf",
    "2020-0903-S2": "BTech-3-Sep-2020-S2.pdf",
    "2020-0904-S1": "BTech-4-Sep-2020-S1.pdf",
    "2020-0904-S2": "BTech-4-Sep-2020-S2.pdf",
    "2020-0905-S1": "BTech-5-Sep-2020-S1.pdf",
    "2020-0905-S2": "BTech-5-Sep-2020-S2.pdf",
    "2020-0906-S1": "BTech-6-Sep-2020-S1.pdf",
    "2020-0906-S2": "BTech-6-Sep-2020-S2.pdf",
    "2021-0224-S1": "BTech-24-Feb-2021-S1.pdf",
    "2021-0224-S2": "BTech-24-Feb-2021-S2.pdf",
    "2021-0225-S1": "BTech-25-Feb-2021-S1.pdf",
    "2021-0225-S2": "BTech-25-Feb-2021-S2.pdf",
    "2021-0226-S1": "BTech-26-Feb-2021-S1.pdf",
    "2021-0226-S2": "BTech-26-Feb-2021-S2.pdf",
    "2021-0316-S1": "BTech-16-Mar-2021-S1.pdf",
    "2021-0316-S2": "BTech-16-Mar-2021-S2.pdf",
    "2021-0317-S1": "BTech-17-Mar-2021-S1.pdf",
    "2021-0317-S2": "BTech-17-Mar-2021-S2.pdf",
    "2021-0318-S1": "BTech-18-Mar-2021-S1.pdf",
    "2021-0318-S2": "BTech-18-Mar-2021-S2.pdf",
    "2021-0722-S2": "BTech-22-Jul-2021-S2.pdf",
    "2021-0725-S1": "BTech-25-Jul-2021-S1.pdf",
    "2021-0725-S2": "BTech-25-Jul-2021-S2.pdf",
    "2021-0727-S1": "BTech-27-Jul-2021-S1.pdf",
    "2021-0727-S2": "BTech-27-Jul-2021-S2.pdf",
    "2021-0803-S1": "BTech-3-Aug-2021-S1.pdf",
    "2021-0803-S2": "BTech-3-Aug-2021-S2.pdf",
    "2021-0804-S1": "BTech-4-Aug-2021-S1.pdf",
    "2021-0804-S2": "BTech-4-Aug-2021-S2.pdf",
    "2021-0826-S1": "BTech-26-Aug-2021-S1.pdf",
    "2021-0826-S2": "BTech-26-Aug-2021-S2.pdf",
    "2021-0827-S1": "BTech-27-Aug-2021-S1.pdf",
    "2021-0827-S2": "BTech-27-Aug-2021-S2.pdf",
    "2021-0831-S1": "BTech-31-Aug-2021-S1.pdf",
    "2021-0831-S2": "BTech-31-Aug-2021-S2.pdf",
    "2021-0901-S2": "BTech-1-Sep-2021-S2.pdf",
    "2022-0624-S1": "BTech-24-June-2022-S1.pdf",
    "2022-0624-S2": "BTech-24-June-2022-S2.pdf",
    "2022-0625-S1": "BTech-25-June-2022-S1.pdf",
    "2022-0625-S2": "BTech-25-June-2022-S2.pdf",
    "2022-0626-S1": "BTech-26-June-2022-S1.pdf",
    "2022-0626-S2": "BTech-26-June-2022-S2.pdf",
    "2022-0627-S1": "BTech-27-June-2022-S1.pdf",
    "2022-0627-S2": "BTech-27-June-2022-S2.pdf",
    "2022-0628-S1": "BTech-28-June-2022-S1.pdf",
    "2022-0628-S2": "BTech-28-June-2022-S2.pdf",
    "2022-0629-S1": "BTech-29-June-2022-S1.pdf",
    "2022-0629-S2": "BTech-29-June-2022-S2.pdf",
    "2022-0630-S1": "BTech-30-June-2022-S1.pdf",
    "2022-0725-S1": "BTech-25-Jul-2022-S1.pdf",
    "2022-0725-S2": "BTech-25-Jul-2022-S2.pdf",
    "2022-0726-S1": "BTech-26-Jul-2022-S1.pdf",
    "2022-0726-S2": "BTech-26-Jul-2022-S2.pdf",
    "2022-0727-S1": "BTech-27-Jul-2022-S1.pdf",
    "2022-0727-S2": "BTech-27-Jul-2022-S2.pdf",
    "2022-0728-S1": "BTech-28-Jul-2022-S1.pdf",
    "2022-0728-S2": "BTech-28-Jul-2022-S2.pdf",
    "2022-0729-S1": "BTech-29-Jul-2022-S1.pdf",
    "2022-0729-S2": "BTech-29-Jul-2022-S2.pdf",
    "2022-0730-S2": "BTech-30-Jul-2022-S2.pdf",
    "2023-0406-S1": "BTech-6-Apr-2023-S1.pdf",
    "2023-0406-S2": "BTech-6-Apr-2023-S2.pdf",
    "2023-0408-S1": "BTech-8-Apr-2023-S1.pdf",
    "2023-0408-S2": "BTech-8-Apr-2023-S2.pdf",
    "2023-0410-S1": "BTech-10-Apr-2023-S1.pdf",
    "2023-0410-S2": "BTech-10-Apr-2023-S2.pdf",
    "2023-0411-S1": "BTech-11-Apr-2023-S1.pdf",
    "2023-0411-S2": "BTech-11-Apr-2023-S2.pdf",
    "2023-0412-S1": "BTech-12-Apr-2023-S1.pdf",
    "2023-0413-S1": "BTech-13-Apr-2023-S1.pdf",
    "2023-0413-S2": "BTech-13-Apr-2023-S2.pdf",
    "2023-0415-S1": "BTech-15-Apr-2023-S1.pdf",
}

WAYBACK = "https://web.archive.org/web"
NTA_NIC = "https://jeemain.nta.nic.in"
# NTA's final keys, one PDF per session, one page per shift (and per medium in early 2021).
OLDER_KEYS = {
    "key-2020-s2.pdf": f"{WAYBACK}/20200912215228id_/{NTA_NIC}/WebInfo/Handler/FileHandler.ashx?i=File&ii=683&iii=Y",
    "key-2021-s1.pdf": f"{WAYBACK}/20210307171330id_/{NTA_NIC}/webinfo2021/File/GetFile?FileId=21&LangId=P",
    "key-2021-s2.pdf": f"{WAYBACK}/20210324154058id_/{NTA_NIC}/webinfo2021/File/GetFile?FileId=31&LangId=P",
    "key-2021-s3.pdf": "https://nta.ac.in/Download/Notice/Notice_20210805201854.pdf",
    "key-2021-s4.pdf": "https://nta.ac.in/Download/Notice/Notice_20210915141450.pdf",
    "key-2022-s1.pdf": f"{NTA_CDN}/2022/07/2022070665.pdf",
    "key-2022-s2.pdf": f"{NTA_CDN}/2022/08/2022080776.pdf",
    "key-2023-s2.pdf": f"{NTA_CDN}/2023/04/2023042419.pdf",
}


def ordinal(d: int) -> str:
    return f"{d}{'th' if 11 <= d % 100 <= 13 else {1: 'st', 2: 'nd', 3: 'rd'}.get(d % 10, 'th')}"


def paper_urls(y: int, m: int, d: int, s: int) -> list:
    pid = f"{y}-{m:02d}{d:02d}-S{s}"
    if pid in NTA_2026_APR:
        return [f"{NTA_CDN}/{NTA_2026_APR[pid]}"]
    if y == 2026:
        month = "Jan" if m == 1 else "April"
        base = f"{MIRROR}/2026/07/JEE-Main-2026-{ordinal(d)}-{month}-Shift-{s}"
        return [f"{base}.pdf", f"{base}-.pdf"]
    return [f"{MIRROR}/2026/01/BTech-{d}-{MON[m]}-{y}-S{s}.pdf"]


def key_urls(y: int, m: int, d: int, s: int) -> list:
    """2026 keys are published one per shift."""
    return [f"{MIRROR}/2026/05/{d}-{MON[m]}-Shift-{s}.pdf"]


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=180) as r:
        return r.read()


def fetch(name: str, urls: list) -> str:
    dest = OUT / name
    if dest.exists() and dest.stat().st_size > 0:
        return "have"
    for url in urls:
        for attempt in range(3):
            try:
                data = get(url)
                if data[:4] != b"%PDF":
                    break
                dest.write_bytes(data)
                return "ok"
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    break
                time.sleep(2 + attempt * 3)
            except Exception:
                time.sleep(2 + attempt * 3)
    return "MISSING"


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    manifest, missing = [], []
    for name, url in {**SESSION_KEYS, **OLDER_KEYS}.items():
        st = fetch(name, [url])
        print(f"{st:7} {name}")
        if st == "MISSING":
            missing.append(name)
    for y, m, d, shifts in SHIFTS:
        for s in shifts:
            pid = f"{y}-{m:02d}{d:02d}-S{s}"
            st = fetch(f"{pid}.pdf", paper_urls(y, m, d, s))
            key = f"key-{pid}.pdf" if y == 2026 else f"key-{y}-s{1 if m <= 2 else 2}.pdf"
            kst = fetch(key, key_urls(y, m, d, s)) if y == 2026 else "session"
            print(f"{st:7} {pid}  key:{kst}")
            if st == "MISSING":
                missing.append(pid)
            if kst == "MISSING":
                missing.append(key)
            manifest.append({"id": pid, "paper": f"{pid}.pdf", "key": key, "year": y, "date": f"{y}-{m:02d}-{d:02d}", "shift": s})
    for pid, file in OLDER.items():
        st = fetch(f"{pid}.pdf", [f"{MIRROR}/2026/01/{file}"])
        print(f"{st:7} {pid}")
        if st == "MISSING":
            missing.append(pid)
        y, md, sh = int(pid[:4]), pid[5:9], int(pid[-1])
        manifest.append({"id": pid, "paper": f"{pid}.pdf", "keys": [k for k in OLDER_KEYS if k.startswith(f"key-{y}")],
                         "year": y, "date": f"{y}-{md[:2]}-{md[2:]}", "shift": sh})
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1))
    print(f"\n{len(manifest)} shifts, {len(missing)} missing: {' '.join(missing) or '-'}")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
