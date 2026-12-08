"""Render synthetic documents into real files (PDF, DOCX, HTML, Markdown, text)."""

import io
import re

from .content import COMPANY, Doc

_LATIN = str.maketrans({"„": '"', "“": '"', "”": '"', "–": "-", "—": "-", "’": "'", "…": "...", "€": "EUR"})


def render(doc: Doc) -> tuple[str, bytes]:
    if doc.fmt == "pdf":
        return f"{doc.key}.pdf", _pdf(doc)
    if doc.fmt == "docx":
        return f"{doc.key}.docx", _docx(doc)
    if doc.fmt == "html":
        body = "".join(f"<h2>{h}</h2><p>{t}</p>" for h, t in doc.sections)
        html = f"<!doctype html><html lang='de'><head><title>{doc.title}</title><style>p{{}}</style></head><body><nav>Startseite | Service | Kontakt</nav><h1>{doc.title}</h1>{body}<footer>© {COMPANY}</footer><script>var x=1;</script></body></html>"
        return f"{doc.key}.html", html.encode()
    if doc.fmt == "txt":
        return f"{doc.key}.txt", "\n\n".join(f"{h}\n{t}" for h, t in doc.sections).encode()
    md = f"# {doc.title}\n\n" + "\n\n".join(f"## {h}\n\n{t}" for h, t in doc.sections) + "\n"
    return f"{doc.key}.md", md.encode()


def _pdf(doc: Doc) -> bytes:
    from fpdf import FPDF

    pdf = FPDF(format="A4")
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.set_title(doc.title.translate(_LATIN))
    pdf.set_author(COMPANY)
    per_page = 2
    for i, (heading, text) in enumerate(doc.sections):
        if i % per_page == 0:
            pdf.add_page()
            pdf.set_font("Helvetica", "I", 8)
            pdf.cell(0, 6, f"{COMPANY} - Interne Unterlage".translate(_LATIN), new_x="LMARGIN", new_y="NEXT")
            if i == 0:
                pdf.set_font("Helvetica", "B", 16)
                pdf.multi_cell(0, 9, doc.title.translate(_LATIN), new_x="LMARGIN", new_y="NEXT")
                pdf.ln(2)
        h = heading if re.match(r"^\d", heading) else f"{i + 1}. {heading}"
        pdf.set_font("Helvetica", "B", 12)
        pdf.multi_cell(0, 7, h.translate(_LATIN), new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("Helvetica", "", 11)
        pdf.multi_cell(0, 6, text.translate(_LATIN), new_x="LMARGIN", new_y="NEXT")
        pdf.ln(3)
    return bytes(pdf.output())


def _docx(doc: Doc) -> bytes:
    from docx import Document as Docx

    d = Docx()
    d.add_heading(doc.title, level=1)
    for h, t in doc.sections:
        d.add_heading(h, level=2)
        d.add_paragraph(t)
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()
