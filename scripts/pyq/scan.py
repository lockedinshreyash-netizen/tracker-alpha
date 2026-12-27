"""Layout D for nta.py: the January 2026 papers, which only exist as printed scans.

Each is a candidate's response sheet printed to paper size, so the pages are
pictures. Apple Vision reads the ids and the printed labels on this Mac; the
question itself is cut out of the page, never retyped. No AI model is involved.

A cell is kept only when the page proves it: the Question ID must be in NTA's key
for that shift, the four option ids must be consecutive, and every mark on the
page between two questions must land in the stem, an option, or a known label.

NTA's January 2026 key gives an option *number*. It counts the options in id
order, not in the shuffled order a candidate saw. Checked twice: candidates' own
picks agree with it 58% of the time against 25% (chance) the other way, over 324
picks, and 17 of 17 questions solved by hand agree with it.

The candidate's name, roll number, picks and typed answers are never written out.
"""

from __future__ import annotations

import io
import json
import pathlib
import re

import fitz
import numpy as np
from PIL import Image

DPI = 237  # the scans' own resolution
OCR_DPI = 220
INK = 150  # darker than this is a mark


class ScanError(Exception):
    pass


def key(path: pathlib.Path) -> dict:
    """{question id: (subject, answer)}, both the domestic and the international id."""
    text = " ".join(" ".join(p.get_text().split()) for p in fitz.open(path))
    out, subject = {}, None
    for m in re.finditer(r"\( (Mathematics|Physics|Chemistry) \)|(\d{7,}) (\S+(?: ?(?:,|OR) ?\S+)*) (\d{7,})(?= |$)", text):
        if m.group(1):
            subject = {"Mathematics": "Maths"}.get(m.group(1), m.group(1))
        else:
            out[m.group(2)] = out[m.group(4)] = (subject, m.group(3))
    return out


def ocr_pages(doc, cache: pathlib.Path) -> list:
    """[{h, t: [[text, x, y, w, h]]}] in OCR_DPI pixels, cached beside the paper."""
    if cache.exists():
        return json.loads(cache.read_text())
    from ocrmac import ocrmac
    out = []
    for page in doc:
        pm = page.get_pixmap(dpi=OCR_DPI)
        im = Image.frombytes("RGB", (pm.width, pm.height), pm.samples)
        rows = ocrmac.OCR(im, recognition_level="accurate").recognize()
        out.append({"h": pm.height, "t": [[t, b[0] * pm.width, (1 - b[1] - b[3]) * pm.height, b[2] * pm.width, b[3] * pm.height] for t, _, b in rows]})
    cache.write_text(json.dumps(out))
    return out


def runs(mask: np.ndarray, join: int) -> list:
    """[start, end) of each stretch of True, stretches closer than `join` merged."""
    at = np.flatnonzero(mask)
    if not len(at):
        return []
    cut = np.flatnonzero(np.diff(at) > join)
    starts = np.r_[at[0], at[cut + 1]]
    ends = np.r_[at[cut], at[-1]] + 1
    return [(int(a), int(b)) for a, b in zip(starts, ends)]


def png(a: np.ndarray) -> bytes:
    out = io.BytesIO()
    Image.fromarray(a).save(out, "PNG")
    return out.getvalue()


def parse(path: pathlib.Path, key_path: pathlib.Path, new_q) -> tuple:
    """(questions in nta.py's shape, {id: correct option id or value}, what was left out and why)."""
    doc = fitz.open(path)
    pages = ocr_pages(doc, path.with_suffix(".ocr.json"))
    words = " ".join(r[0] for p in pages for r in p["t"])
    if len(re.findall(r"\bthe\b", words)) < 120:
        raise ScanError("not an English paper")
    k = key(key_path)
    f = DPI / OCR_DPI

    # Every page's content, stacked into one tall strip, so a question may cross a page.
    strips, lines, seams, off = [], [], [], 0
    for page, p in zip(doc, pages):
        pm = page.get_pixmap(dpi=DPI, colorspace=fitz.csRGB)
        a = np.frombuffer(pm.samples, np.uint8).reshape(pm.height, pm.width, 3)
        edge = [r for r in p["t"] if re.search(r"digialm|^\d+/\d+/\d{2,4},", r[0])]
        top = max([r[2] + r[4] for r in edge if r[2] < p["h"] / 2] or [80]) * f + 2
        bottom = min([r[2] for r in edge if r[2] > p["h"] / 2] or [p["h"] * 0.965]) * f - 4
        top, bottom = int(top), int(bottom)
        strips.append(a[top:bottom])
        lines += [(r[0], r[1] * f, r[2] * f - top + off, r[3] * f, r[4] * f) for r in p["t"] if top - 4 <= r[2] * f < bottom]
        off += bottom - top
        seams.append(off)
    w = min(s.shape[1] for s in strips)
    strip = np.concatenate([s[:, :w] for s in strips]).copy()
    # Every page has a printed frame: stop inside its right edge, and wipe its cross lines.
    dark = strip.min(axis=2) < INK
    edges = np.flatnonzero(dark[:, w // 2:].mean(axis=0) > 0.6)
    if not len(edges):
        raise ScanError("no page frame")
    # Inside the frame each question has its own box, drawn in grey: stop inside that too.
    grey = np.flatnonzero((strip[:, w // 2:].min(axis=2) < 231).mean(axis=0) > 0.5)
    strip = strip[:, :w // 2 + min(int(edges[0]), int(grey[0])) - 4]
    # Left of "Options" only a frame line is ever solid; it may tilt a pixel or two on its way across.
    left = int(np.flatnonzero(dark[:, :w // 2].mean(axis=0) > 0.6)[-1]) + 3
    for r in np.flatnonzero(dark[:, left:left + 16].mean(axis=1) > 0.6):
        strip[max(0, r - 4):r + 5] = 255
    # The top and bottom of those grey boxes. Nothing in a question is as wide as its box.
    for r in np.flatnonzero((strip[:, w // 5:].min(axis=2) < 231).mean(axis=1) > 0.9):
        strip[max(0, r - 1):r + 2] = 255
    strip[strip.min(axis=2) > 215] = 255  # the paper's own grey
    ink = strip.min(axis=2) < INK
    lines.sort(key=lambda r: r[2] + r[4] / 2)

    x_opt = float(np.median([r[1] for r in lines if re.fullmatch(r"Options?", r[0])]))
    x_type = float(np.median([r[1] for r in lines if re.match(r"Question ?Type", r[0])]))
    u = (x_type - x_opt) / 339  # one point of the original page
    label_x = (int(x_opt + 28.3 * u), int(x_opt + 36.2 * u))  # between "Options" and the pictures

    qs, left_out, subject, section = [], {}, None, None
    answers: dict = {}
    start, after, cur = 0, False, None
    for text, x, y, _, h in lines:
        m = re.search(r"Section ?: ?(Mathematics|Physics|Chemistry) Section ([AB])", text)
        if m:
            subject, section = {"Mathematics": "Maths"}.get(m.group(1), m.group(1)), m.group(2)
            start, after = y + h + 1, False  # a heading has no box
            continue
        m = re.match(r"Question ?Type ?:? ?(\w+)", text)
        if m:
            cur = {"top": y, "from": start, "after": after, "id": None, "opt": {}, "subject": subject, "section": section, "kind": "mcq" if m.group(1) == "MCQ" else "numerical"}
            qs.append(cur)
            # The details are evenly spaced lines: 8 for a choice, 3 for a number.
            after = True
            start = y + (8 if cur["kind"] == "mcq" else 3) * 10.62 * u
        if cur is None:
            continue
        for m in re.finditer(r"Question ?ID ?[:;.]? ?(\d+)|Option ?([1-4]) ?ID ?[:;.]? ?(\d+)", text):
            if m.group(1):
                cur["id"] = m.group(1)
            else:
                cur["opt"][int(m.group(2))] = m.group(3)
        if x > x_type - 12 * u and re.match(r"Question ?ID|Option ?[1-4] ?ID|Status|Chosen ?Option", text):
            start = max(start, y + h + 1)
    given = [r for r in lines if re.match(r"Given\b", r[0]) and r[1] < x_opt + 60 * u]

    out = []
    for n, c in enumerate(qs, 1):
        why = None
        if c["id"] not in k or k[c["id"]][0] != c["subject"]:
            left_out[f"Q{n}"] = f"id {c['id']} is not in the key for {c['subject']}"
            continue
        q = new_q(c["subject"], c["section"], n)
        q["ntaId"], q["kind"] = c["id"], c["kind"]
        # OCR boxes sit a few pixels inside the letters: step off them, onto blank rows,
        # then past the faint outline of the details box (it scans as specks).
        side = slice(int(x_type - 4 * u), int(x_type + 90 * u))
        a = clear(ink, int(c["from"]), 1, side, u) + (int(8.75 * u) if c["after"] else 0)
        if c["after"]:  # the outline's last specks; a question starts 20 or more rows on
            x0 = int(x_opt - 4 * u)
            rows = [r for r in range(a, a + 14) if ink[r, x0:].any()]
            if rows and (ink[a:a + 14, x0:].sum() <= 60 or (
                    not ink[a + 14:a + 18, x0:].any() and all(e - s <= 4 for s, e in runs(ink[a:a + 14, x0:].any(axis=1), 1)))):
                a = rows[-1] + 1
        b = clear(ink, int(c["top"]) + 2, -1, side, u) - int(8.2 * u)
        if c["kind"] == "numerical":
            stop = [r[2] for r in given if a < r[2] < b]
            # Without its "Given Answer" label the candidate's own answer could slip into the crop.
            if not stop:
                why = "no Given Answer label"
            else:
                q["stem"] = stem(strip, ink, a, clear(ink, int(min(stop)) + 2, -1, slice(int(x_opt - 4 * u), int(x_opt + 60 * u)), u), x_opt, u, seams)
            q["optIds"], q["opts"] = [], []
        else:
            ids = [c["opt"].get(i) for i in (1, 2, 3, 4)]
            nums = sorted(int(i) for i in ids if i)
            if len(nums) != 4 or nums != list(range(nums[0], nums[0] + 4)):
                why = "option ids misread"
            else:
                got, why = options(strip, ink, a, b, x_opt, label_x, u)
                if got:
                    at, q["opts"] = got
                    q["stem"] = stem(strip, ink, a, at, x_opt, u, seams)
                    q["optIds"] = ids
        if not why and not q["stem"]:
            why = "question picture unclear"
        if why:
            left_out[f"Q{n} ({c['id']})"] = why
            continue
        raw = k[c["id"]][1]
        answers[c["id"]] = sorted(q["optIds"], key=int)[int(raw) - 1] if q["kind"] == "mcq" and re.fullmatch("[1-4]", raw) else raw
        out.append(q)
    return out, answers, left_out, len(qs)


def clear(ink, y, step, cols, u) -> int:
    """The nearest row from y, going up or down, with nothing on it in those columns."""
    for i in range(int(8 * u)):
        if not ink[y + i * step, cols].any():
            return y + i * step
    return y


def stem(strip, ink, a, b, x_opt, u, seams) -> list:
    """The question's own picture: right of its "Q.7", above the options."""
    x = int(x_opt + 27 * u)
    # A mark on a cut edge means the cut went through something.
    if not ink[a:b, x:].any() or ink[a, x:].any() or ink[b - 1, x:].any() or ink[a:b, x].any():
        return []
    # A question that runs onto the next page leaves the foot of the first one blank: close it up.
    keep = np.ones(b - a, bool)
    for y0, y1 in runs(~ink[a:b, x:].any(axis=1), 1):
        if y1 - y0 > 12 * u and any(a + y0 - 2 * u <= m <= a + y1 + 2 * u for m in seams):
            keep[y0 + int(4 * u):y1 - int(4 * u)] = False
    return [png(strip[a:b, x:][keep])]


def options(strip, ink, a, b, x_opt, label_x, u):
    """((y of the options, four pictures), None) or (None, why not)."""
    # Left of the pictures there is only "Q.7" and, last, the word "Options".
    words = runs(ink[a:b, int(x_opt - 4 * u):int(x_opt + 27 * u)].any(axis=1), int(3 * u))
    if not words:
        return None, "no Options label"
    y0 = a + words[-1][0]
    marks = [r for r in runs(ink[y0 - 2:b, label_x[0]:label_x[1]].any(axis=1), int(3 * u)) if r[1] - r[0] >= 3 * u]
    if len(marks) != 4:
        return None, f"{len(marks)} option labels"
    if any(not 4 * u <= e - s <= 6.5 * u for s, e in marks):
        return None, "something other than 1. 2. 3. 4. in the label column"
    mid = [y0 - 2 + (s + e) / 2 for s, e in marks]
    x = label_x[1]
    row = ink[:, x:].any(axis=1)
    # Each picture is centred on its label and they sit 3 points apart, so the
    # first one's top gives every edge. The cut goes in the blank row nearest it.
    top, cuts = float(y0 - 1), []
    for i in range(3):
        bottom = 2 * mid[i] - top
        lo, hi = int(mid[i]), int(mid[i + 1])
        blank = [r for r in runs(~row[lo:hi], 1) if r[1] - r[0] >= 2]
        if not blank:
            return None, "options touch"
        want = bottom + 1.5 * u - lo
        best = min(blank, key=lambda r: 0 if r[0] <= want <= r[1] else min(abs(want - r[0]), abs(want - r[1])))
        miss = 0 if best[0] <= want <= best[1] else min(abs(want - best[0]), abs(want - best[1]))
        if miss > 4 * u:
            return None, "option edges unclear"
        cut = lo + int(min(max(want, best[0] + 1), best[1] - 1))
        cuts.append(cut)
        top = bottom + 3 * u
    # The last one must end where its label says it does, or an earlier edge was wrong.
    last = np.flatnonzero(row[int(mid[3]):b])
    if len(last) and mid[3] + last[-1] > 2 * mid[3] - top + 4 * u:
        return None, "option edges unclear"
    # The picture may start above its "Options" line only by a hair; anything more is the stem's.
    edges = [y0 - int(1.5 * u)] + cuts + [b]
    pics = [strip[edges[i]:edges[i + 1], x:] for i in range(4)]
    if not all(ink[edges[i]:edges[i + 1], x:].any() for i in range(4)):
        return None, "an option is blank"
    if ink[edges[0]:b, x].any():
        return None, "an option starts too far left"
    return (edges[0], [[png(p)] for p in pics]), None
