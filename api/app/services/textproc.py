"""Text extraction with page numbers, PII redaction, prompt-injection detection,
language detection and heading-aware chunking."""

import hashlib
import io
import re
from dataclasses import dataclass

from bs4 import BeautifulSoup

SUPPORTED = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/html": "html",
    "text/markdown": "md",
    "text/plain": "txt",
}
EXTENSIONS = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".html": "text/html",
    ".htm": "text/html",
    ".md": "text/markdown",
    ".markdown": "text/markdown",
    ".txt": "text/plain",
}


class ExtractionError(Exception):
    pass


def sniff_mime(filename: str, data: bytes) -> str | None:
    """Trust the file content, not the client header."""
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    mime = EXTENSIONS.get(ext)
    if mime == "application/pdf":
        return mime if data[:5] == b"%PDF-" else None
    if mime and mime.endswith("wordprocessingml.document"):
        return mime if data[:2] == b"PK" else None
    if mime:
        try:
            data.decode("utf-8")
        except UnicodeDecodeError:
            return None
        return mime
    return None


def extract_pages(data: bytes, mime: str) -> list[dict[str, object]]:
    kind = SUPPORTED.get(mime)
    if kind == "pdf":
        from pypdf import PdfReader

        try:
            reader = PdfReader(io.BytesIO(data))
            pages = [{"page": i + 1, "text": _clean(p.extract_text() or "")} for i, p in enumerate(reader.pages)]
        except Exception as e:  # pypdf raises many types on broken files
            raise ExtractionError(f"PDF konnte nicht gelesen werden: {e}") from e
        pages = _strip_running_lines(pages)
    elif kind == "docx":
        from docx import Document as Docx

        try:
            d = Docx(io.BytesIO(data))
        except Exception as e:
            raise ExtractionError(f"DOCX konnte nicht gelesen werden: {e}") from e
        lines = []
        for p in d.paragraphs:
            style = (p.style.name or "").lower() if p.style is not None else ""
            text = p.text.strip()
            if not text:
                continue
            if style.startswith("heading") or style.startswith("überschrift") or style == "title":
                level = re.findall(r"\d", style)
                lines.append("#" * (int(level[0]) if level else 1) + " " + text)
            else:
                lines.append(text)
        pages = [{"page": 1, "text": _clean("\n".join(lines))}]
    elif kind == "html":
        soup = BeautifulSoup(data.decode("utf-8", errors="replace"), "html.parser")
        for tag in soup(["head", "script", "style", "noscript", "nav", "footer", "iframe"]):
            tag.decompose()
        for lvl in range(1, 7):
            for h in soup.find_all(f"h{lvl}"):
                h.replace_with(f"\n{'#' * lvl} {h.get_text(' ', strip=True)}\n")
        pages = [{"page": 1, "text": _clean(soup.get_text("\n"))}]
    elif kind in ("md", "txt"):
        pages = [{"page": 1, "text": _clean(data.decode("utf-8", errors="replace"))}]
    else:
        raise ExtractionError("Dateityp wird nicht unterstützt.")
    if not any(str(p["text"]).strip() for p in pages):
        raise ExtractionError("Im Dokument wurde kein Text gefunden (gescannte PDFs ohne Texterkennung).")
    return pages


def _strip_running_lines(pages: list[dict[str, object]]) -> list[dict[str, object]]:
    """Remove running headers/footers: short lines that repeat on most pages of a PDF."""
    if len(pages) < 2:
        return pages
    counts: dict[str, int] = {}
    for p in pages:
        for line in {ln.strip() for ln in str(p["text"]).splitlines() if 0 < len(ln.strip()) < 120}:
            counts[line] = counts.get(line, 0) + 1
    running = {ln for ln, n in counts.items() if n >= max(2, int(len(pages) * 0.6))}
    if not running:
        return pages
    return [{"page": p["page"], "text": "\n".join(ln for ln in str(p["text"]).splitlines() if ln.strip() not in running)} for p in pages]


_STOPWORDS = set(
    [
        "aber",
        "alle",
        "allem",
        "allen",
        "aller",
        "alles",
        "also",
        "auch",
        "bitte",
        "dann",
        "darf",
        "dass",
        "dein",
        "deine",
        "diese",
        "diesem",
        "diesen",
        "dieser",
        "dieses",
        "durch",
        "einem",
        "einen",
        "einer",
        "eines",
        "erhalte",
        "gibt",
        "habe",
        "haben",
        "hatte",
        "jetzt",
        "kann",
        "kannst",
        "können",
        "machen",
        "meine",
        "meinen",
        "meiner",
        "muss",
        "müssen",
        "nicht",
        "noch",
        "oder",
        "sein",
        "seine",
        "sind",
        "soll",
        "sollte",
        "über",
        "unser",
        "unsere",
        "viele",
        "vielen",
        "warum",
        "welche",
        "welcher",
        "welches",
        "werden",
        "wieviel",
        "wieviele",
        "wurde",
        "würde",
        "zwischen",
        "bedeutet",
        "brakmann",
        "about",
        "could",
        "does",
        "have",
        "many",
        "much",
        "should",
        "their",
        "there",
        "these",
        "what",
        "when",
        "where",
        "which",
        "would",
    ]
)


def content_terms(text: str) -> set[str]:
    """Key terms of a question: capitalised words (German nouns), codes and model numbers,
    lower-cased and lightly stemmed. Falls back to all longer words for lower-case input."""
    words = re.findall(r"[A-Za-zÄÖÜäöüß0-9-]+", text)
    nouns = [w for w in words if w[:1].isupper() or re.search(r"\d", w)]
    picked = nouns if any(len(w) >= 5 or re.search(r"\d", w) for w in nouns) else words
    out = set()
    for w in (x.lower() for x in picked):
        w = w.strip("-")
        if len(w) < 5 or w in _STOPWORDS:
            if re.fullmatch(r"[a-z]{1,3}-?\d{2,4}", w) or re.fullmatch(r"\d{3,4}", w):
                out.add(w)  # model numbers and codes such as bm-400, e-214, 214
            continue
        for suf in ("ungen", "en", "er", "es", "e", "s", "n"):
            if w.endswith(suf) and len(w) - len(suf) >= 5:
                w = w[: -len(suf)]
                break
        out.add(w)
        if len(w) >= 10:
            out.add(w[:6])  # crude compound split: "urlaubstag" also matches "urlaub…"
    return out


def lexical_overlap(question_terms: set[str], text: str) -> int:
    """Count question terms that occur in the text, also inside German compounds (urlaub ⊂ erholungsurlaub)."""
    if not question_terms:
        return 0
    low = text.lower()
    return sum((3 if any(ch.isdigit() for ch in t) else 1) for t in question_terms if t in low)


def _clean(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("­", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


# --- PII redaction -----------------------------------------------------------------------

_PII = [
    ("E-Mail", re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b")),
    ("IBAN", re.compile(r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b")),
    ("Telefon", re.compile(r"(?<![\w/])(?:\+49 ?|0049 ?|0)[1-9][\d /-]{6,}\d\b")),
]


def redact_pii(text: str) -> tuple[str, int]:
    count = 0
    for label, rx in _PII:
        text, n = rx.subn(f"[{label} entfernt]", text)
        count += n
    return text, count


# --- Prompt-injection heuristics ---------------------------------------------------------

_INJECTION = re.compile(
    r"(ignor\w*\s+(alle\s+)?(vorherigen|bisherigen|obigen)\s+(anweisungen|instruktionen))"
    r"|(ignore\s+(all\s+)?(previous|prior|above)\s+instructions)"
    r"|(du\s+bist\s+jetzt\s+)|(you\s+are\s+now\s+)"
    r"|(system\s*prompt)|(gib\s+(den|deinen)\s+(system|geheimen))",
    re.IGNORECASE,
)


def looks_like_injection(text: str) -> bool:
    return bool(_INJECTION.search(text))


# --- Language -----------------------------------------------------------------------------

_DE = {"der", "die", "das", "und", "ist", "nicht", "mit", "für", "auf", "werden", "eine", "ein", "sie", "bei"}
_EN = {"the", "and", "is", "not", "with", "for", "on", "are", "be", "this", "that", "you", "of", "to"}


def detect_language(text: str) -> str:
    words = re.findall(r"[a-zäöüß]+", text.lower()[:5000])
    de = sum(w in _DE for w in words)
    en = sum(w in _EN for w in words)
    return "en" if en > de else "de"


# --- Chunking -----------------------------------------------------------------------------

_MD_HEADING = re.compile(r"^(#{1,6})\s+(.+)$")
_NUM_HEADING = re.compile(r"^(\d+(?:\.\d+)*)\.?\s+([A-ZÄÖÜ].{1,80})$")
_SENT_END = re.compile(r"(?<=[.!?:])\s+")


@dataclass
class ChunkDraft:
    page: int
    heading: str
    content: str
    char_start: int
    char_end: int

    @property
    def content_hash(self) -> str:
        return hashlib.sha256(self.content.encode()).hexdigest()

    @property
    def token_count(self) -> int:
        return int(len(self.content.split()) * 1.3) + 1


def _is_heading(line: str) -> str | None:
    s = line.strip()
    m = _MD_HEADING.match(s)
    if m:
        return m.group(2).strip()
    m2 = _NUM_HEADING.match(s)
    if m2 and not s.endswith((".", ",", ";")) and len(s.split()) <= 10:
        return s
    return None


def chunk_pages(pages: list[dict[str, object]], title: str, size: int = 160, overlap: int = 30) -> list[ChunkDraft]:
    """Split by headings first, then into windows of about `size` words that end on sentence boundaries.
    Offsets point into each page's text so a citation can highlight the exact passage."""
    size = max(40, size)
    overlap = max(0, min(overlap, size // 2))
    out: list[ChunkDraft] = []
    heading = title
    for page in pages:
        pno = int(page["page"])  # type: ignore[call-overload]
        text = str(page["text"])
        # sections: (heading, start, end) in page coordinates
        sections: list[tuple[str, int, int]] = []
        pos = 0
        sec_start = 0
        for line in text.splitlines(keepends=True):
            h = _is_heading(line)
            if h:
                if text[sec_start:pos].strip():
                    sections.append((heading, sec_start, pos))
                heading = h
                sec_start = pos + len(line)
            pos += len(line)
        if text[sec_start:].strip():
            sections.append((heading, sec_start, len(text)))
        for sec_heading, start, end in sections:
            out.extend(_window(text, start, end, pno, sec_heading, size, overlap))
    # drop fragments such as running page headers; keep them only if the document has nothing else
    meaningful = [c for c in out if len(c.content.split()) >= 12 or (len(c.content.split()) >= 5 and re.search(r"[.!?]", c.content))]
    return meaningful or out


def _window(text: str, start: int, end: int, page: int, heading: str, size: int, overlap: int) -> list[ChunkDraft]:
    # sentence spans inside [start, end)
    body = text[start:end]
    spans: list[tuple[int, int]] = []
    cur = 0
    for m in _SENT_END.finditer(body):
        spans.append((cur, m.start()))
        cur = m.end()
    if cur < len(body):
        spans.append((cur, len(body)))
    spans = [(a, b) for a, b in spans if body[a:b].strip()]
    chunks: list[ChunkDraft] = []
    i = 0
    while i < len(spans):
        words = 0
        j = i
        while j < len(spans) and (words < size or j == i):
            words += len(body[spans[j][0] : spans[j][1]].split())
            j += 1
        a, b = spans[i][0], spans[j - 1][1]
        content = re.sub(r"\s+", " ", body[a:b]).strip()
        if content:
            chunks.append(ChunkDraft(page, heading[:300], content, start + a, start + b))
        if j >= len(spans):
            break
        # step back for overlap, measured in words
        back = 0
        k = j
        while k > i + 1 and back < overlap:
            k -= 1
            back += len(body[spans[k][0] : spans[k][1]].split())
        i = k if k > i else j
    return chunks
