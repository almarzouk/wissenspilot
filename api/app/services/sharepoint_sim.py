"""A tiny simulated SharePoint site with intranet pages (synthetic content)."""

from typing import TypedDict


class Item(TypedDict):
    id: str
    title: str
    html: str


_PAGES: dict[str, list[tuple[str, str, list[tuple[str, str]]]]] = {
    "intranet/technik": [
        (
            "sp-tech-001",
            "Intranet: Schichtübergabe in der Fertigung",
            [
                (
                    "Ablauf",
                    "Die Schichtübergabe findet um 6:00, 14:00 und 22:00 Uhr am Leitstand der Halle 2 statt. Die abgebende Schicht dokumentiert offene Störungen im Schichtbuch.",
                ),
                (
                    "Pflichtangaben",
                    "Im Schichtbuch stehen Maschinennummer, Störungsbeginn, getroffene Maßnahmen und der Name der übernehmenden Person. Unvollständige Einträge meldet die Schichtleitung an die Fertigungsleitung.",
                ),
            ],
        ),
        (
            "sp-tech-002",
            "Intranet: Druckluftnetz und Leckageprüfung",
            [
                (
                    "Prüfintervall",
                    "Das Druckluftnetz in Halle 1 und Halle 2 wird jeden ersten Montag im Quartal mit Ultraschall auf Leckagen geprüft.",
                ),
                (
                    "Meldung",
                    "Gefundene Leckagen werden mit gelben Anhängern markiert und innerhalb von fünf Arbeitstagen durch die Instandhaltung behoben.",
                ),
            ],
        ),
        (
            "sp-tech-003",
            "Intranet: Kalibrierung von Messmitteln",
            [
                (
                    "Intervalle",
                    "Messschieber und Bügelmessschrauben werden jährlich kalibriert, Koordinatenmessmaschinen halbjährlich durch einen externen Dienstleister.",
                ),
                (
                    "Kennzeichnung",
                    "Jedes Messmittel trägt eine Prüfplakette mit dem Datum der nächsten Kalibrierung. Abgelaufene Messmittel dürfen nicht verwendet werden.",
                ),
            ],
        ),
    ],
}


def list_items(site: str) -> list[Item]:
    pages = _PAGES.get(site.strip().lower(), _PAGES["intranet/technik"])
    out: list[Item] = []
    for pid, title, sections in pages:
        body = "".join(f"<h2>{h}</h2><p>{t}</p>" for h, t in sections)
        out.append({"id": pid, "title": title, "html": f"<html><body><h1>{title}</h1>{body}</body></html>"})
    return out
