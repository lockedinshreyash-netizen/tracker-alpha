"""Turn NTA's JEE Main shift PDFs into question bundles. No AI anywhere.

NTA's papers are exports of its CBT system: every question stem and every option
is its own image, labelled with NTA's Question ID and option IDs. NTA's final
answer key maps Question ID -> correct Option ID (or the numerical value). So a
question is NTA's own images plus an answer matched by ID, never read by eye.

Four layouts are understood:
  A. the master paper ("Question Number : 1 Question Id : 6911211 ...")
  B. a candidate's response sheet ("Q.1", "Question ID :", "Option 1 ID :").
     Only the images and the ids are taken; the candidate's name, roll number,
     chosen options and typed answers are never read into the output.

  C. the 2022 item papers ("Item No: 1 / Question ID: ..." or "Q: 1 / ItemCode:
     ..."), options labelled A-D. Their ids are short and could repeat between
     shifts, so they are stored as 22 + MMDD + shift + NTA's id.

  D. January 2026, printed scans of response sheets with no text in them: scan.py.

2020-2023 keys have one page per shift. A paper is matched to the page its ids
are on, and that page, not the file name, says which shift it is.

Every paper must pass its self-checks or no bundle is written:
  - the question count per subject matches the pattern (header counts when given),
  - every MCQ has four option images and four option ids,
  - every key answer resolves to one of the question's own options.
A dropped, bonus or multi-answer question keeps its images but gets no answer,
so it can never be put in a paper.

    scripts/pyq/.venv/bin/python -I scripts/pyq/nta.py            # every shift in papers/manifest.json
    scripts/pyq/.venv/bin/python -I scripts/pyq/nta.py 2026-0402-S1

Writes scripts/pyq/out/<paper>/bundle.json and its WebP figures. Prints one line
per paper and a summary.
"""

from __future__ import annotations

import hashlib
import io
import json
import pathlib
import re
import sys

import fitz  # PyMuPDF
from PIL import Image, ImageChops

fitz.TOOLS.mupdf_display_errors(False)  # broken mirrors would print thousands of lines

ROOT = pathlib.Path(__file__).resolve().parent
sys.path.append(str(ROOT))  # `python -I` leaves this folder out; scan.py is beside us
PAPERS = ROOT / "papers"
OUT = ROOT / "out"

SUBJECT = {"Mathematics": "Maths", "Physics": "Physics", "Chemistry": "Chemistry"}
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
WEBP_QUALITY = 62
MIN_IMAGE_PX = 4  # a lone digit option can be 11×14 px


class PaperError(Exception):
    pass


# ── Keys ────────────────────────────────────────────────────────────────────

_key_cache: dict = {}


def key_cells(path: pathlib.Path) -> dict:
    """Every number cell in a key PDF mapped to the cell to its right on the same line.

    Keys are tables of (Question ID, Correct Option ID) pairs, three pairs a row.
    Cells are split on horizontal gaps, so "38 OR -38" or "DROPPED" stay one cell.
    Only the paper's own question ids are ever looked up, so stray cells (a
    wrapped second option id, a page number) cost nothing.
    """
    if path in _key_cache:
        return _key_cache[path]
    right: dict = {}
    doc = fitz.open(path)
    for page in doc:
        words = page.get_text("words")
        lines: list = []
        for w in sorted(words, key=lambda w: ((w[1] + w[3]) / 2, w[0])):
            yc = (w[1] + w[3]) / 2
            if lines and abs(lines[-1][0] - yc) < 3:
                lines[-1][1].append(w)
            else:
                lines.append([yc, [w]])
        for _, ws in lines:
            ws.sort(key=lambda w: w[0])
            # One token is one cell, except "38 OR -38" and "4, 5", which stay whole.
            # (Spacing can't split cells: some keys set the two columns 3 pt apart.)
            cells: list = []
            for w in ws:
                tok = w[4]
                if cells and (tok.upper() == "OR" or cells[-1][-1].upper() == "OR" or cells[-1][-1].endswith(",")):
                    cells[-1].append(tok)
                else:
                    cells.append([tok])
            texts = [" ".join(c) for c in cells]
            # A row is (question id, answer) pairs. Question and option ids share
            # one number space, so a cell is a question id only by its column:
            # pair from the left, and only on rows that are nothing but pairs.
            if len(texts) % 2 or not all(re.fullmatch(r"\d{6,}", t) for t in texts[::2]):
                continue
            for qid, ans in zip(texts[::2], texts[1::2]):
                right.setdefault(qid, ans)
    _key_cache[path] = right
    return right


_block_cache: dict = {}


def key_blocks(path: pathlib.Path) -> dict:
    """A 2020-2023 key as {(date, shift): rows of cells}, one page a shift.
    Early 2021 keys repeat every shift per medium: only English pages are read."""
    if path in _block_cache:
        return _block_cache[path]
    out: dict = {}
    for page in fitz.open(path):
        text = " ".join(page.get_text().split())
        dates = set(re.findall(r"Exam Date ?: ?(\d\d)[.-](\d\d)[.-](\d{4})", text))
        shifts = set(re.findall(r"Shift ?: ?(First|Second|1|2)\b", text))
        medium = re.search(r"Medium ?: ?(\w+)", text)
        if medium and medium.group(1) != "English":
            continue
        if len(dates) != 1 or len(shifts) != 1:
            raise PaperError(f"{path.name}: a page is not exactly one shift")
        d, m, y = dates.pop()
        block = out.setdefault((f"{y}-{m}-{d}", 1 if shifts.pop() in ("First", "1") else 2), [])
        lines: list = []
        for w in sorted(page.get_text("words"), key=lambda w: ((w[1] + w[3]) / 2, w[0])):
            yc = (w[1] + w[3]) / 2
            if lines and abs(lines[-1][0] - yc) < 3:
                lines[-1][1].append(w)
            else:
                lines.append([yc, [w]])
        for _, ws in lines:
            cells: list = []
            for w in sorted(ws, key=lambda w: w[0]):
                if cells and (w[4].upper() == "OR" or cells[-1].upper().endswith((" OR", ",")) or w[4].startswith(",")):
                    cells[-1] += " " + w[4]
                else:
                    cells.append(w[4])
            block.append(cells)
    _block_cache[path] = out
    return out


def resolve(rows: list, ids: set, short: bool) -> dict:
    """{question id: answer} for one paper. A cell is a question id only if the
    paper has that id; everything up to the next one is its answer, so a wrapped
    "x, y" reads as two answers and never shifts its neighbours. 2022's short ids
    can equal a numerical answer (1750), so there only strict pairs count."""
    out: dict = {}
    for cells in rows:
        if short:
            if len(cells) % 2 or not all(re.fullmatch(r"\d{3,}", c) for c in cells[::2]):
                continue
            pairs = list(zip(cells[::2], cells[1::2]))
        else:
            at = [i for i, c in enumerate(cells) if c in ids]
            pairs = [(cells[i], " ".join(cells[i + 1:j])) for i, j in zip(at, at[1:] + [len(cells)])]
        for qid, ans in pairs:
            if out.setdefault(qid, ans) != ans:
                out[qid] = "CONFLICT"  # reads as dropped: never guess
    return out


def read_answer(raw: str | None, kind: str, option_ids: list) -> tuple:
    """(answer, problem). answer is {"option": i} / {"value": x} / None."""
    if raw is None:
        return None, "not in key"
    s = raw.strip()
    if option_ids == list("ABCD"):  # 2022: the key names the option by its letter or place
        if s.upper() in option_ids:
            return {"option": option_ids.index(s.upper())}, None
        if re.fullmatch(r"[1-4]", s):
            return {"option": int(s) - 1}, None
    if re.search(r"[A-Za-z]", s.replace("OR", "").replace("or", "")) or not s:
        return None, "dropped"
    if "," in s or re.search(r"\bOR\b", s, re.I) or len(s.split()) > 1:
        return None, "more than one answer"
    if kind == "mcq":
        if s in option_ids:
            return {"option": option_ids.index(s)}, None
        return None, f"key option {s} is not one of this question's options"
    try:
        v = float(s)
    except ValueError:
        return None, f"numerical answer {s!r} is not a number"
    return {"value": int(v) if v.is_integer() else v}, None


# ── Images ──────────────────────────────────────────────────────────────────

def to_webp(data: bytes) -> bytes:
    im = Image.open(io.BytesIO(data))
    im = im.convert("RGBA") if im.mode in ("P", "LA") else im
    if im.mode == "RGBA":
        bg = Image.new("RGB", im.size, "white")
        bg.paste(im, mask=im.split()[3])
        im = bg
    im = im.convert("RGB")
    grey = im.convert("L")
    # Trim the white margin the CBT leaves around every image.
    diff = ImageChops.difference(grey, Image.new("L", grey.size, 255)).point(lambda p: 255 if p > 24 else 0)
    box = diff.getbbox()
    if box:
        pad = 4
        box = (max(0, box[0] - pad), max(0, box[1] - pad), min(im.width, box[2] + pad), min(im.height, box[3] + pad))
        im = im.crop(box)
    # Most of NTA's art is black on white: store it as greyscale unless it has real colour.
    r, g, b = im.split()
    colourful = ImageChops.difference(r, g).getextrema()[1] > 40 or ImageChops.difference(g, b).getextrema()[1] > 40
    out = io.BytesIO()
    (im if colourful else im.convert("L")).save(out, "WEBP", quality=WEBP_QUALITY, method=6)
    return out.getvalue()


# ── Papers ──────────────────────────────────────────────────────────────────

def stream(doc: fitz.Document):
    """Text and image blocks in the PDF's own order, page by page."""
    for page in doc:
        for b in page.get_text("dict")["blocks"]:
            if b["type"] == 0:
                t = " ".join(s["text"] for l in b["lines"] for s in l["spans"])
                t = re.sub(r"\s+", " ", t).strip()
                if t:
                    yield ("T", t, b["bbox"])
            elif b.get("image") and min(b.get("width", 0), b.get("height", 0)) >= MIN_IMAGE_PX:
                yield ("I", b["image"], b["bbox"])


def new_q(subject, section, number):
    return {"subject": subject, "section": section, "number": number, "ntaId": None, "kind": None,
            "stem": [], "opts": [], "optIds": [None, None, None, None]}


def parse_master(doc) -> tuple:
    """Layout A. Returns (questions, expected counts per subject)."""
    qs, expected = [], {}
    subject = section = None
    q, mode = None, None
    want_count_for = None
    for kind, val, _ in stream(doc):
        if kind == "T":
            m = re.search(r"\b(Mathematics|Physics|Chemistry) Section (II|I|A|B)\b", val)
            if m:
                subject, section = SUBJECT[m.group(1)], {"I": "A", "II": "B"}.get(m.group(2), m.group(2))
                want_count_for = (subject, section)
            m = re.search(r"\b(Mathematics|Physics|Chemistry) Section Id :", val)
            if m:  # 2020: one section a subject, MCQs then numericals
                subject, section = SUBJECT[m.group(1)], None
            m = re.search(r"Number of Questions : (\d+)", val)
            if m and want_count_for and int(m.group(1)) <= 30:  # 75 or 90 is the whole paper's count
                expected[want_count_for] = int(m.group(1))
                want_count_for = None
            m = re.search(r"Question Number : (\d+) Question Id : (\d+) Question Type : (\w+)", val)
            if m:
                q = new_q(subject, section, int(m.group(1)))
                q["ntaId"], q["kind"] = m.group(2), {"MCQ": "mcq", "SA": "numerical"}.get(m.group(3), m.group(3))
                q["section"] = section or ("A" if q["kind"] == "mcq" else "B")
                qs.append(q)
                mode = "stem"
                continue
            if q is None:
                continue
            if val.startswith("Options :") or val == "Options":
                mode = "opts"
                continue
            m = re.fullmatch(r"(\d{6,})\.", val)
            if m and mode in ("opts", "opt"):
                q["opts"].append({"id": m.group(1), "imgs": []})
                mode = "opt"
                continue
        else:
            if q is None:
                continue
            if mode == "stem":
                q["stem"].append(val)
            elif mode == "opt":
                q["opts"][-1]["imgs"].append(val)
    for q in qs:
        q["optIds"] = [o["id"] for o in q["opts"]]
        q["opts"] = [o["imgs"] for o in q["opts"]]
    return qs, expected


def parse_sheet(doc) -> tuple:
    """Layout B, a response sheet. Option order is as displayed to that candidate;
    the ids say which is which, so the key still matches."""
    qs = []
    subject = section = None
    q, mode = None, None
    for kind, val, bbox in stream(doc):
        if kind == "T":
            m = re.search(r"Section : (Mathematics|Physics|Chemistry) Section ([AB])", val)
            if m:
                subject, section = SUBJECT[m.group(1)], m.group(2)
                continue
            m = re.fullmatch(r"Q\.(\d+)", val)
            if m:
                q = new_q(subject, section, int(m.group(1)))
                q["opts"] = [[], [], [], []]
                qs.append(q)
                mode = "stem"
                continue
            if q is None:
                continue
            if val == "Options":
                mode = "opts"
                continue
            m = re.fullmatch(r"([1-4])\.", val)
            if m and mode in ("opts", "opt"):
                mode = ("opt", int(m.group(1)) - 1)
                continue
            m = re.search(r"Question Type : (\w+)", val)
            if m:
                q["kind"] = {"MCQ": "mcq", "SA": "numerical"}.get(m.group(1), m.group(1))
                mode = "meta"
            m = re.search(r"Question ID : (\d+)", val)
            if m:
                q["ntaId"] = m.group(1)
            for k, oid in re.findall(r"Option ([1-4]) ID : (\d+)", val):
                q["optIds"][int(k) - 1] = oid
            if "Given Answer" in val or val.startswith("Given"):
                mode = "meta"
        else:
            if q is None or bbox[0] > 380:  # the right column is metadata only
                continue
            if mode == "stem":
                q["stem"].append(val)
            elif isinstance(mode, tuple):
                q["opts"][mode[1]].append(val)
    for q in qs:
        if q["kind"] == "numerical":
            q["opts"], q["optIds"] = [], []
    return qs, {}


def parse_items(doc) -> tuple:
    """Layout C, 2022. One image for the question and one per option, each beside its label."""
    qs = []
    q, slot, label, number = None, None, None, 0
    subject = section = None
    for kind, val, bbox in stream(doc):
        if kind == "T":
            m = re.search(r"Topic(?: Name)? ?: ?(Mathematics|Physics|Chemistry) ?- ?Section ?-? ?([AB])", val)
            if m:
                subject, section = SUBJECT[m.group(1)], m.group(2)
                q = None
            m = re.search(r"(?:ItemCode|Question ID) ?: ?(\d+)", val)
            if m:
                number += 1
                q = new_q(subject, section, number)
                q["ntaId"], q["kind"] = m.group(1), "mcq" if section == "A" else "numerical"
                q["opts"] = [[], [], [], []] if section == "A" else []
                q["optIds"] = list("ABCD") if section == "A" else []
                qs.append(q)
                slot = None
            m = re.search(r"Question Type ?: ?(\w+)", val)
            if m and q and (m.group(1) == "MCQ") != (q["kind"] == "mcq"):
                q["kind"] = f"{m.group(1)} in section {section}"
            if val.endswith("Question:"):
                slot, label = "stem", bbox
            m = re.fullmatch(r"([A-D]) ?:?", val)
            if m:
                slot, label = "ABCD".index(m.group(1)), bbox
        elif q is not None and slot is not None:
            if slot == "stem":
                q["stem"].append(val)
            elif q["kind"] == "mcq":
                # The picture must sit on its own label's line, or the letters can't be trusted.
                mid = (label[1] + label[3]) / 2
                if not bbox[1] - 14 <= mid <= bbox[3] + 14:
                    q["kind"] = "option image off its label"
                q["opts"][slot].append(val)
    return qs, {}


def match_block(entry: dict, ids: list, short: bool) -> tuple:
    """The key page this paper's ids are on: (date, shift, answers)."""
    best = (0, None, None)
    for name in entry["keys"]:
        for where, block in key_blocks(PAPERS / name).items():
            if short and where != (entry["date"], entry["shift"]):
                continue
            block = resolve(block, set(ids), short)
            n = sum(1 for i in ids if i in block)
            if n > best[0]:
                best = (n, where, block)
    if best[0] < len(ids) - 2:
        raise PaperError(f"no key page has this paper's ids (best {best[0]}/{len(ids)})")
    return best[1][0], best[1][1], best[2]


def build(entry: dict) -> dict:
    pid = entry["id"]
    doc = fitz.open(PAPERS / entry["paper"])
    head = " ".join(" ".join(doc[i].get_text().split()) for i in range(min(3, len(doc))))
    scanned, left_out = None, {}
    if pid.startswith("2026-01"):
        import scan
        try:
            qs, scanned, left_out, count = scan.parse(PAPERS / entry["paper"], PAPERS / entry["key"], new_q)
        except scan.ScanError as err:
            raise PaperError(str(err))
        if count != 75 or len(left_out) > 5:
            raise PaperError(f"{count} questions read, {len(left_out)} unusable: {list(left_out.values())[:2]}")
        expected, layout = None, "scan"
    elif "Question Number :" in head or "Question Paper Name" in head:
        qs, expected = parse_master(doc)
        layout = "master"
    elif re.search(r"\bQ\.1\b", head) and "Question ID" in head:
        qs, expected = parse_sheet(doc)
        layout = "sheet"
    elif re.search(r"ItemCode ?:|Item No ?: ?1\b", head):
        qs, expected = parse_items(doc)
        layout = "items"
    else:
        raise PaperError("not an NTA CBT export")
    # Bilingual papers print every question twice, English first and then Hindi,
    # under the same id. Keep the first.
    seen_ids, unique = set(), []
    for q in qs:
        if q["ntaId"] and q["ntaId"] in seen_ids:
            continue
        seen_ids.add(q["ntaId"])
        unique.append(q)
    qs = unique
    if entry["year"] == 2020:  # one export lost its first heading; Physics is always 1-25
        for q in qs:
            if q["subject"] is None and q["number"] <= 25:
                q["subject"] = "Physics"
    if expected:
        expected = {k: v for k, v in expected.items()}

    # The paper's own header says which shift it is; a mirror's file name can be wrong.
    block = None
    if entry["year"] <= 2023:
        if layout == "items":
            h = re.search(r"(?:Test|Exam) Date ?:? ?(\d\d)-(\d\d)-(\d{4})", head)
            if h and f"{h.group(3)}-{h.group(2)}-{h.group(1)}" != entry["date"]:
                raise PaperError(f"the paper says {h.group(0)}")
        date, sh, block = match_block(entry, [q["ntaId"] for q in qs if q["ntaId"]], layout == "items")
        actual = f"{date[:4]}-{date[5:7]}{date[8:]}-S{sh}"
        if actual != pid:
            entry = {**entry, "id": actual, "date": date, "shift": sh, "relabelled": pid}
            pid = actual
    m = None if block else re.search(r"Question Paper Name : B ?Tech (\d+)(?:st|nd|rd|th)? (\w{3})\w* (\d{4}) Shift (\d)", head)
    if block:
        actual = pid
    elif m:
        actual = f"{m.group(3)}-{MONTHS.index(m.group(2)[:3].title()) + 1:02d}{int(m.group(1)):02d}-S{m.group(4)}"
    else:
        m = re.search(r"Test Date (\d{2})/(\d{2})/(\d{4}) Test Time (\d+):\d+ (AM|PM)", head)
        actual = f"{m.group(3)}-{m.group(2)}{m.group(1)}-S{1 if m.group(5) == 'AM' else 2}" if m else pid
    if actual != pid:
        y_, md = actual.split("-")[0], actual.split("-")[1]
        entry = {**entry, "id": actual, "year": int(y_), "date": f"{y_}-{md[:2]}-{md[2:]}", "shift": int(actual[-1]),
                 "key": f"key-{actual}.pdf" if y_ == "2026" else f"key-{y_}-s{1 if int(md[:2]) <= 2 else 2}.pdf",
                 "relabelled": pid}
        pid = actual

    problems = []
    # Pattern: 20 MCQ + 5 numericals a subject from 2025; 20 + 10 (attempt 5) before.
    per_subject = {}
    for q in qs:
        per_subject.setdefault(q["subject"], {"mcq": 0, "numerical": 0})
        if q["kind"] in ("mcq", "numerical"):
            per_subject[q["subject"]][q["kind"]] += 1
        else:
            problems.append(f"Q{q['number']}: unknown type {q['kind']}")
    nums = 10 if 2021 <= entry["year"] <= 2024 else 5
    if expected:
        for (subj, sec), n in expected.items():
            got = sum(1 for q in qs if q["subject"] == subj and q["section"] == sec)
            if got != n:
                problems.append(f"{subj} {sec}: header says {n}, found {got}")
    for subj in ("Physics", "Chemistry", "Maths"):
        got = per_subject.get(subj, {"mcq": 0, "numerical": 0})
        if layout == "scan":  # what was left out is already counted; it may not fall on one subject
            if got["mcq"] not in (18, 19, 20) or got["numerical"] not in (4, 5):
                problems.append(f"{subj}: only {got['mcq']} + {got['numerical']} readable")
        elif got != {"mcq": 20, "numerical": nums}:
            problems.append(f"{subj}: expected 20 MCQ + {nums} numerical, found {got['mcq']} + {got['numerical']}")
    seen, broken = set(), {}
    for q in qs:
        tag = f"Q{q['number']} ({q['ntaId']})"
        if not q["ntaId"]:
            problems.append(f"Q{q['number']}: no question id")
        elif q["ntaId"] in seen:
            problems.append(f"{tag}: id repeated")
        seen.add(q["ntaId"])
        if not q["stem"]:
            broken[q["ntaId"]] = "no question image"
        if q["kind"] == "mcq":
            if len(q["opts"]) != 4 or any(not o for o in q["opts"]):
                broken[q["ntaId"]] = "options are not four images"
            if len(q["optIds"]) != 4 or not all(q["optIds"]):
                broken[q["ntaId"]] = "options are not four ids"
    # One or two questions the PDF itself damaged are left out; more means the paper was misread.
    if len(broken) > 2:
        problems += [f"{k}: {v}" for k, v in broken.items()]
    if problems:
        raise PaperError("; ".join(problems[:6]) + (f" (+{len(problems) - 6} more)" if len(problems) > 6 else ""))

    qs = [q for q in qs if q["ntaId"] not in broken]
    keys = scanned if scanned is not None else block if block is not None else key_cells(PAPERS / entry["key"])
    if layout == "items":
        prefix = f"{entry['date'][2:].replace('-', '')}{entry['shift']}"
        keys = {prefix + k: v for k, v in keys.items()}
        for q in qs:
            q["ntaId"] = prefix + q["ntaId"]
    out_dir = OUT / pid
    out_dir.mkdir(parents=True, exist_ok=True)
    y, mo, d = (int(x) for x in entry["date"].split("-"))
    label = f"{d} {MONTHS[mo - 1]} {y} · Shift {entry['shift']}"
    questions, unanswered, mismatched = [], ({"left out, damaged in the PDF": len(broken) + len(left_out)} if broken or left_out else {}), []
    for q in qs:
        answer, why = read_answer(keys.get(q["ntaId"]), q["kind"], q["optIds"])
        if why:
            if "not one of" in why:
                mismatched.append(f"{q['ntaId']}: {why}")
            unanswered[why] = unanswered.get(why, 0) + 1
        figs, n = [], 0
        def save(img: bytes) -> str:
            nonlocal n
            name = f"{q['ntaId']}-{n}.webp"
            (out_dir / name).write_bytes(to_webp(img))
            n += 1
            return name
        stem = [save(i) for i in q["stem"]]
        opts = [[save(i) for i in o] for o in q["opts"]]
        figs = stem + [f for o in opts for f in o]
        if len(figs) > 12:
            raise PaperError(f"Q{q['number']} ({q['ntaId']}): {len(figs)} images, more than 12")
        idx = {f: i for i, f in enumerate(figs)}
        questions.append({
            "ntaId": q["ntaId"],
            "number": q["number"],
            "kind": q["kind"],
            "subject": q["subject"],
            "section": q["section"],
            "body": "\n".join(f"[[fig:{idx[f]}]]" for f in stem),
            "options": [" ".join(f"[[fig:{idx[f]}]]" for f in o) for o in opts] if q["kind"] == "mcq" else None,
            "answer": answer,
            "figures": figs,
        })
    if len(mismatched) > 2:
        raise PaperError(f"key does not match this paper: {'; '.join(mismatched[:3])}")
    bundle = {
        "format": "alpha-pyq/1",
        "paper": pid,
        "label": label,
        "year": y,
        "date": entry["date"],
        "shift": entry["shift"],
        "layout": layout,
        "fileHash": hashlib.sha256((PAPERS / entry["paper"]).read_bytes()).hexdigest(),
        "source": "National Testing Agency",
        "questions": questions,
    }
    (out_dir / "bundle.json").write_text(json.dumps(bundle, indent=1))
    answered = sum(1 for q in questions if q["answer"])
    note = ", ".join(f"{v} {k}" for k, v in unanswered.items())
    return {"questions": len(questions), "answered": answered, "note": note, "layout": layout,
            "paper": pid, "relabelled": entry.get("relabelled")}


def main(argv: list) -> int:
    manifest = json.loads((PAPERS / "manifest.json").read_text())
    if argv:
        manifest = [e for e in manifest if e["id"] in argv]
    ok = failed = total = answered = 0
    done = set()
    for e in manifest:
        if not (PAPERS / e["paper"]).exists():
            print(f"SKIP   {e['id']}: paper not downloaded")
            failed += 1
            continue
        try:
            r = build(e)
            if r["paper"] in done:
                print(f"DUP    {e['id']}: is really {r['paper']}, already imported")
                continue
            done.add(r["paper"])
            ok += 1
            total += r["questions"]
            answered += r["answered"]
            print(f"ok     {r['paper']}" + (f" (file said {r['relabelled']})" if r["relabelled"] else "") + f" [{r['layout']}] {r['answered']}/{r['questions']} answered" + (f" ({r['note']})" if r["note"] else ""))
        except PaperError as err:
            failed += 1
            print(f"FAIL   {e['id']}: {err}")
        except Exception as err:  # a broken PDF must not stop the rest
            failed += 1
            print(f"ERROR  {e['id']}: {type(err).__name__}: {str(err)[:160]}")
    print(f"\n{ok} papers ok, {failed} failed; {answered}/{total} questions usable")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
