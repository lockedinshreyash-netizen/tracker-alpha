#!/usr/bin/env python3
"""Text questions from openly licensed sets, made into rows for the shared bank.

    python datasets.py          # papers/open/* → out/open/rows.json + report.json

Sources (credited in the app by cbt/sources.ts):
  pw        PhysicsWallahAI/JEE-Main-2025-Math        Apache-2.0
  ck        CK0607/2025-Jee-Mains-Question            Apache-2.0  (shift names, second answer)
  jeebench  daman1209arora/jeebench                   MIT

What gets in is decided by how sure the answer is, never by how many rows it adds:
  - January 2025: kept only if both sets give the same answer, or NTA's final key
    for that shift holds the same number. Otherwise it is held out.
  - April 2025: one set only. A numerical must be a value in NTA's April key.
  - A question NTA's own papers here already hold is dropped: NTA's copy wins.
  - A question that needs a picture or table these sets do not carry is held out.
  - Every formula must render (checked with the app's own KaTeX).
Everything held out is listed, with the reason, in out/open/report.json.
"""
from __future__ import annotations

import collections, csv, glob, hashlib, json, math, pathlib, re, subprocess, sys, urllib.request, warnings

import fitz

ROOT = pathlib.Path(__file__).resolve().parent
RAW, OUT = ROOT / "papers" / "open", ROOT / "out" / "open"
HF = "https://huggingface.co/datasets"
FILES = {
    "pwjan.jsonl": f"{HF}/PhysicsWallahAI/JEE-Main-2025-Math/resolve/main/main2025-jan.jsonl",
    "pwapr.jsonl": f"{HF}/PhysicsWallahAI/JEE-Main-2025-Math/resolve/main/main2025-apr.jsonl",
    "ck.csv": f"{HF}/CK0607/2025-Jee-Mains-Question/resolve/main/math_with_uuid.csv",
    "jb.json": f"{HF}/daman1209arora/jeebench/resolve/main/test.json",
}
SAME, MAYBE = 0.6, 0.42  # word overlap: the same question, and too close to call
PICTURE = re.compile(r"\b(figure|fig\.|diagram|shown (below|in|above)|graph (below|shown)|as shown|List[- ]I|Column[- ]I|following table|PARAGRAPH|passage)\b|tabular|includegraphics", re.I)


def words(t: str) -> set:
    return set(re.findall(r"[a-z]{3,}|\d+", re.sub(r"\\[a-zA-Z]+", " ", t).lower()))


def overlap(a: set, b: set) -> float:
    return len(a & b) / max(1, len(a | b))


def norm(t: str) -> str:
    t = re.sub(r"\\(left|right|text|mathrm|displaystyle|quad|,|;|!)", "", t).replace("dfrac", "frac").replace("tfrac", "frac")
    return re.sub(r"[^a-z0-9+\-=<>/^]", "", t.lower())


def fingerprint(t: str) -> str:
    return hashlib.sha256(norm(t).encode()).hexdigest()


def value(t: str) -> float | None:
    s = re.sub(r"\\left|\\right|\\[()\[\],;! ]|[$\s]", "", t).replace("\\dfrac", "\\frac").replace("\\tfrac", "\\frac")
    s = re.sub(r"\\frac\{([^{}]+)\}\{([^{}]+)\}", r"((\1)/(\2))", s)
    s = re.sub(r"\\sqrt\{(\d+)\}", r"*(\1**.5)", s).replace("\\pi", "*pi").replace("π", "*pi")
    s = re.sub(r"(^|[(/+\-])\*", r"\1", s)
    if len(s) > 60 or not re.fullmatch(r"(?:\d+(?:\.\d+)?|pi|\*{1,2}|[+\-/().])+", s) or re.search(r"\*\*(?!\.5)", s):
        return None
    try:
        warnings.simplefilter("ignore", SyntaxWarning)  # "4(3)" is not a number, and says so by failing
        v = eval(s, {"__builtins__": {}, "pi": math.pi})  # digits, pi and + - * / ( ) only, by the match above
        return float(v)
    except Exception:
        return None


def same(a: str, b: str) -> bool:
    va, vb = value(a), value(b)
    return abs(va - vb) < 1e-6 if va is not None and vb is not None else bool(norm(a)) and norm(a) == norm(b)


def ck_split(t: str) -> tuple:
    t = re.sub(r"\n\s*-\s*(?=\([1-4]\))", "\n", t)  # one shift lists its options as "- (1) …"
    m = re.search(r"\(1\)(.*?)\(2\)(.*?)\(3\)(.*?)\(4\)(.*)$", t, re.S)
    return (t[: m.start()], [x.strip() for x in m.groups()]) if m else (t, None)


def nta_values(pdf: str) -> dict:
    """(day, shift) → the numbers NTA's key gives as Maths numerical answers. Option ids are 9+ digits; values are not."""
    out = collections.defaultdict(set)
    for page in fitz.open(RAW.parent / pdf):
        t = page.get_text()
        day, shift = re.search(r"Exam Date : (\d\d)\.(\d\d)\.2025", t), re.search(r"Exam Shift : (First|Second)", t)
        if not day or not shift:
            continue
        maths = t.split("Mathematics", 1)[-1]
        maths = re.split(r"\(\s*(?:Physics|Chemistry)\s*\)", maths)[0]
        for w in maths.split():
            if re.fullmatch(r"-?\d{1,6}(\.\d+)?", w):
                out[(int(day[1]), 1 if shift[1] == "First" else 2)].add(float(w))
    return out


def tidy(t: str) -> str:
    t = re.sub(r"[ \t]+", " ", t.replace("\r", "")).strip()
    return re.sub(r"\n\s*\n+", "\n\n", t)


def fetch() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    for name, url in FILES.items():
        if not (RAW / name).exists():
            with urllib.request.urlopen(url, timeout=60) as r:
                (RAW / name).write_bytes(r.read())


def as_math(o: str) -> str:
    """An option that is one bare formula, with no $ round it. Words in it mean it is prose, left alone."""
    bare = re.sub(r"\\[a-zA-Z]+", " ", o)
    return o if "$" in o or "\\(" in o or not re.search(r"[\\^_]", o) or re.search(r"[A-Za-z]{3,}", bare) else f"${o}$"


def main() -> int:
    fetch()
    read = lambda n: [json.loads(x) for x in (RAW / n).read_text().splitlines() if x.strip()]
    jan, apr = read("pwjan.jsonl"), read("pwapr.jsonl")
    ck = list(csv.DictReader(open(RAW / "ck.csv", newline="")))
    bench = json.loads((RAW / "jb.json").read_text())
    rows, held = [], []
    hold = lambda src, why, q, extra=None: held.append({"source": src, "why": why, "question": q[:160], **(extra or {})})

    def add(src, ref, label, year, exam, kind, subject, body, options, answer, how):
        body, options = tidy(body), [as_math(tidy(o)) for o in options] if options else None
        if PICTURE.search(body):
            return hold(src, "needs a picture, table or passage", body)
        if options and (len(options) != 4 or not all(options) or len({norm(o) for o in options}) < 4 and len(set(options)) < 4):
            return hold(src, "options are not four different ones", body)
        rows.append({"source": src, "source_ref": ref, "label": label, "year": year, "exam": exam, "kind": kind, "subject": subject,
                     "body": body, "options": options, "answer": answer, "fingerprint": fingerprint(body + "".join(options or [])), "_how": how})

    def pw_shape(q):
        if q["question_type"] == 1:
            c = q["correct_options"]
            return ("mcq", q["options"], {"option": c[0]}) if len(c) == 1 else None
        v = value(str(q["answer"]))
        return ("numerical", None, {"value": int(v) if v == int(v) else v}) if v is not None else None

    # ── NTA's own papers already here ──
    ours = []
    for f in sorted(glob.glob(str(ROOT / "out/2025-*/bundle.json"))):
        ocr = json.loads(pathlib.Path(f).with_name("ocr.json").read_text())
        ours += [words(ocr.get(q["ntaId"], "")) for q in json.loads(pathlib.Path(f).read_text())["questions"] if q["subject"] == "Maths"]
    near = lambda q: max((overlap(words(q), w) for w in ours), default=0)

    # ── January 2025 ──
    key1 = nta_values("key-2025-s1.pdf")
    cks = [(c, *ck_split(c["Question Text"])) for c in ck]
    ckw = [words(st + " " + " ".join(o or [])) for _, st, o in cks]
    for n, q in enumerate(jan):
        shape = pw_shape(q)
        w = words(q["question"] + " " + " ".join(q.get("options") or []))
        best, i = max((overlap(w, x), i) for i, x in enumerate(ckw))
        if not shape or best < SAME:
            hold("pw", "no second source for the answer", q["question"]); continue
        kind, options, answer = shape
        c, _, co = cks[i]
        m = re.search(r"\((\d+) Jan Shift (\d)\)", c["Shift Name"])
        day, shift, right = int(m[1]), int(m[2]), c["Correct Option"].strip()
        if kind == "numerical":
            nta = float(answer["value"]) in key1[(day, shift)]
            how = "NTA key" if nta else "both sets agree" if not co and same(str(answer["value"]), right) else None
        else:
            how = None
            if co and right in "1234":
                theirs = co[int(right) - 1]
                hits = [k for k, o in enumerate(options) if same(o, theirs)]
                # Not readable as the same text (the sets write LaTeX differently): the
                # position decides. The question and options already overlap by SAME.
                if hits == [answer["option"]] or (not hits and int(right) - 1 == answer["option"]):
                    how = "both sets agree"
        if not how:
            hold("pw", "the two sets don't clearly agree on the answer", q["question"], {"pw": answer, "ck": right, "shift": c["Shift Name"]}); continue
        add("pw", f"jan-{n}", f"JEE Main 2025 · {day} Jan, Shift {shift}", 2025, "mains", kind, "Maths", q["question"], options, answer, how)

    # ── April 2025 ──
    key2 = set().union(*nta_values("key-2025-s2.pdf").values())
    for n, q in enumerate(apr):
        s = near(q["question"])
        if s >= SAME:
            continue  # NTA's own copy is already in the bank
        shape = pw_shape(q)
        if s >= MAYBE or not shape:
            hold("pw", "may already be here as NTA's own" if shape else "answer not readable", q["question"]); continue
        kind, options, answer = shape
        if kind == "numerical" and float(answer["value"]) not in key2:
            hold("pw", "not a value in NTA's April key", q["question"], {"pw": answer}); continue
        add("pw", f"apr-{n}", "JEE Main 2025 · April", 2025, "mains", kind, "Maths", q["question"], options, answer, "one set")

    # ── JEE Advanced ──
    subject = {"phy": "Physics", "chem": "Chemistry", "math": "Maths"}
    for q in bench:
        text, t, gold = q["question"], q["type"], str(q["gold"]).strip()
        year = int(re.search(r"20\d\d", q["description"])[0])
        ref = f"{q['description'].replace('JEE Adv ', '').replace(' Paper ', '-P')}-{q['index']}"
        label = q["description"].replace("JEE Adv", "JEE Advanced")
        if "MCQ" in t:
            parts = re.split(r"(?:^|\n)\s*[(\[]?([A-D])[).\]]\s*", text)
            if parts[1::2] != ["A", "B", "C", "D"]:
                parts = re.split(r"\s*[(\[]([A-D])[)\]]\s*", text)
            if parts[1::2] != ["A", "B", "C", "D"] or not re.fullmatch("[A-D]+", gold):
                hold("jeebench", "options could not be read", text); continue
            idx = ["ABCD".index(x) for x in sorted(set(gold))]
            if t == "MCQ" and len(idx) != 1:
                hold("jeebench", "answer does not fit the question type", text); continue
            add("jeebench", ref, label, year, "advanced", "mcq" if t == "MCQ" else "multi", subject[q["subject"]], parts[0], parts[2::2],
                {"option": idx[0]} if t == "MCQ" else {"options": idx}, "exam key, as published in the set")
        else:
            try:
                v = float(gold)
            except ValueError:
                hold("jeebench", "answer is not a number", text); continue
            add("jeebench", ref, label, year, "advanced", "numerical", subject[q["subject"]], text, None,
                {"value": int(v) if v == int(v) else v}, "exam key, as published in the set")

    # Chapters for the Maths text questions (open_tags.json: only the sure ones).
    tags = json.loads((ROOT / "open_tags.json").read_text()) if (ROOT / "open_tags.json").exists() else {}
    for r in rows:
        cls, chapter = tags[r["source_ref"]].split("|", 1) if r["source_ref"] in tags else (None, None)
        r["class_id"], r["chapter"] = int(cls) if cls else None, chapter

    # ── The same question twice ──
    seen, unique = [], []
    for r in rows:
        w = words(r["body"] + " " + " ".join(r["options"] or []))
        if any(r["fingerprint"] == u["fingerprint"] or (u["subject"] == r["subject"] and overlap(w, x) > 0.9 and u["answer"] == r["answer"]) for x, u in seen):
            hold(r["source"], "repeated in the sets", r["body"]); continue
        seen.append((w, r)); unique.append(r)

    # ── Every formula must render ──
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "rows.json").write_text(json.dumps(unique))
    bad = {b["ref"]: b["why"] for b in json.loads(subprocess.run(["node", str(ROOT / "check_tex.mjs"), str(OUT / "rows.json")], check=True, capture_output=True, text=True).stdout)}
    good = []
    for r in unique:
        if r["source_ref"] in bad:
            hold(r["source"], "a formula does not render", r["body"], {"error": bad[r["source_ref"]][:160]})
        else:
            good.append(r)
    (OUT / "rows.json").write_text(json.dumps(good, ensure_ascii=False, indent=0))
    (OUT / "report.json").write_text(json.dumps({"held": held}, ensure_ascii=False, indent=1))
    print(f"{len(good)} questions kept")
    for k, n in sorted(collections.Counter((r["source"], r["subject"], r["kind"], r["_how"]) for r in good).items()):
        print("  ", *k, n)
    print(f"{len(held)} held out")
    for k, n in collections.Counter((h["source"], h["why"]) for h in held).most_common():
        print("  ", *k, n)
    return 0


if __name__ == "__main__":
    sys.exit(main())
