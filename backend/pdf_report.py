"""PDF report generator for the AM.RE990 Structural Health Monitoring Event & Ring-Down Log."""

from __future__ import annotations

import io
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

EVENT_TYPE_LABELS = {
    "AMBIENT_CHECK": "Routine Ambient Check",
    "BASELINE_CALIBRATION": "Baseline Calibration",
    "WIND_SWAY": "Wind-Induced Sway",
    "MICRO_TREMOR": "Micro-Tremor",
    "ELEVATED_SWAY": "Elevated Roof Sway",
    "SEISMIC_TRIGGER": "Seismic Trigger",
    "SIMULATED_TREMOR": "Simulated Tremor",
    "SIMULATED_ANOMALY_TREMOR": "Simulated Anomaly",
    "WINDOW_SEARCH_EVENT": "Searched Window Event",
}

_FONT_REGULAR = "Helvetica"
_FONT_BOLD = "Helvetica-Bold"
_UNICODE_FONTS_AVAILABLE = False


def _register_fonts() -> None:
    """Register a clean Unicode TTF font if available so Greek zeta & dashes render crisply."""
    global _FONT_REGULAR, _FONT_BOLD, _UNICODE_FONTS_AVAILABLE
    candidates = [
        (Path(r"C:\Windows\Fonts\segoeui.ttf"), Path(r"C:\Windows\Fonts\segoeuib.ttf"), "SHM-Segoe"),
        (Path(r"C:\Windows\Fonts\arial.ttf"), Path(r"C:\Windows\Fonts\arialbd.ttf"), "SHM-Arial"),
        (Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"), Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"), "SHM-DejaVu"),
    ]
    for reg_path, bold_path, family in candidates:
        if reg_path.exists() and bold_path.exists():
            try:
                if family not in pdfmetrics.getRegisteredFontNames():
                    pdfmetrics.registerFont(TTFont(family, str(reg_path)))
                    pdfmetrics.registerFont(TTFont(f"{family}-Bold", str(bold_path)))
                _FONT_REGULAR = family
                _FONT_BOLD = f"{family}-Bold"
                _UNICODE_FONTS_AVAILABLE = True
                return
            except Exception:
                continue


_register_fonts()


def _safe_text(value: Any) -> str:
    text = "" if value is None else str(value)
    if not _UNICODE_FONTS_AVAILABLE:
        text = (
            text.replace("ζ", "zeta")
            .replace("•", "|")
            .replace("—", "-")
            .replace("–", "-")
            .replace("ₛ", "s")
        )
    return escape(text)


def format_event_type(event_type: str | None) -> str:
    if not event_type:
        return "Unknown Event"
    return EVENT_TYPE_LABELS.get(event_type, event_type.replace("_", " ").title())


def format_timestamp_utc(iso_str: str | None) -> str:
    if not iso_str:
        return "-"
    try:
        raw = iso_str.strip()
        if raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        dt = datetime.fromisoformat(raw).astimezone(timezone.utc)
        return dt.strftime("%Y-%m-%d %H:%M:%S UTC")
    except Exception:
        return str(iso_str)


def filter_events(
    events: list[dict[str, Any]],
    search: str = "",
    status: str = "ALL",
    event_type: str = "ALL",
    date: str = "",
    sort: str = "newest",
) -> list[dict[str, Any]]:
    """Apply the same search, status, event-type, date, and sort logic as the React UI."""
    q = (search or "").strip().lower()
    st_filter = (status or "ALL").strip().upper()
    et_filter = (event_type or "ALL").strip()
    dt_filter = (date or "").strip()
    sort_dir = (sort or "newest").strip().lower()

    matched: list[dict[str, Any]] = []
    for ev in events:
        sev = (ev.get("severity") or "NORMAL").upper()
        if st_filter not in ("", "ALL") and sev != st_filter:
            continue

        title = format_event_type(ev.get("event_type"))
        if et_filter not in ("", "ALL") and title.lower() != et_filter.lower() and (ev.get("event_type") or "").lower() != et_filter.lower():
            continue

        ts_raw = str(ev.get("timestamp") or "")
        if dt_filter and not ts_raw.startswith(dt_filter):
            continue

        if q:
            haystack = " ".join(
                [
                    str(ev.get("plain_description") or ""),
                    title,
                    str(ev.get("event_type") or ""),
                    sev,
                    format_timestamp_utc(ts_raw),
                    ts_raw,
                ]
            ).lower()
            if q not in haystack:
                continue

        matched.append(ev)

    def sort_key(item: dict[str, Any]) -> tuple[str, int]:
        return (str(item.get("timestamp") or ""), int(item.get("id") or 0))

    matched.sort(key=sort_key, reverse=(sort_dir != "oldest"))
    return matched


class _NumberedCanvas(canvas.Canvas):
    """Draws a crisp page footer with 'Page X of Y' across all pages."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._saved_page_states: list[dict[str, Any]] = []

    def showPage(self) -> None:
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self) -> None:
        total_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_footer(total_pages)
            super().showPage()
        super().save()

    def _draw_footer(self, total_pages: int) -> None:
        page_w, _ = self._pagesize
        self.saveState()
        self.setStrokeColor(colors.HexColor("#e2e8f0"))
        self.setLineWidth(0.6)
        self.line(14 * mm, 12 * mm, page_w - 14 * mm, 12 * mm)
        self.setFont(_FONT_REGULAR, 7.5)
        self.setFillColor(colors.HexColor("#64748b"))
        left_note = (
            "AM.RE990 Structural Health Monitoring System • Generated from re990_shm.sqlite"
            if _UNICODE_FONTS_AVAILABLE
            else "AM.RE990 Structural Health Monitoring System | Generated from re990_shm.sqlite"
        )
        self.drawString(14 * mm, 7.5 * mm, left_note)
        self.drawRightString(page_w - 14 * mm, 7.5 * mm, f"Page {self._pageNumber} of {total_pages}")
        self.restoreState()


def build_events_pdf(
    events: list[dict[str, Any]],
    filters: dict[str, Any] | None = None,
    total_logged: int | None = None,
) -> bytes:
    """Generate a formatted, multi-page-safe PDF report of filtered SHM events."""
    buf = io.BytesIO()
    page_size = landscape(A4)
    doc = SimpleDocTemplate(
        buf,
        pagesize=page_size,
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=17 * mm,
        title="Structural Health Monitoring — Event & Ring-Down Log Report",
        author="AM.RE990 SHM Dashboard",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "SHMTitle",
        parent=styles["Heading1"],
        fontName=_FONT_BOLD,
        fontSize=15,
        leading=19,
        textColor=colors.HexColor("#0f172a"),
        spaceAfter=3,
    )
    subtitle_style = ParagraphStyle(
        "SHMSubtitle",
        parent=styles["Normal"],
        fontName=_FONT_REGULAR,
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#475569"),
        spaceAfter=6,
    )
    meta_style = ParagraphStyle(
        "SHMMeta",
        parent=styles["Normal"],
        fontName=_FONT_REGULAR,
        fontSize=8,
        leading=11.5,
        textColor=colors.HexColor("#334155"),
    )
    kpi_label_style = ParagraphStyle(
        "KPILabel",
        parent=styles["Normal"],
        fontName=_FONT_BOLD,
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#64748b"),
    )
    kpi_val_style = ParagraphStyle(
        "KPIVal",
        parent=styles["Normal"],
        fontName=_FONT_BOLD,
        fontSize=13,
        leading=16,
        textColor=colors.HexColor("#0f172a"),
    )
    kpi_sub_style = ParagraphStyle(
        "KPISub",
        parent=styles["Normal"],
        fontName=_FONT_REGULAR,
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#475569"),
    )
    th_style = ParagraphStyle(
        "TH",
        parent=styles["Normal"],
        fontName=_FONT_BOLD,
        fontSize=8,
        leading=10,
        textColor=colors.white,
    )
    th_right = ParagraphStyle("THRight", parent=th_style, alignment=TA_RIGHT)
    th_center = ParagraphStyle("THCenter", parent=th_style, alignment=TA_CENTER)

    cell_style = ParagraphStyle(
        "Cell",
        parent=styles["Normal"],
        fontName=_FONT_REGULAR,
        fontSize=7.8,
        leading=10.8,
        textColor=colors.HexColor("#1e293b"),
        alignment=TA_LEFT,
    )
    cell_right = ParagraphStyle("CellRight", parent=cell_style, alignment=TA_RIGHT)
    cell_bold_right = ParagraphStyle("CellBoldRight", parent=cell_right, fontName=_FONT_BOLD)

    usable_w = page_size[0] - doc.leftMargin - doc.rightMargin
    story: list[Any] = []

    # 1. Title & Station Calibration Header
    story.append(
        Paragraph(
            _safe_text("Structural Health Monitoring — Event & Ring-Down Log Report"),
            title_style,
        )
    )
    story.append(
        Paragraph(
            _safe_text(
                "AM.RE990 • 5th Floor (Roof Level) | RS4D 100 Hz | Target Damping Baseline: 2.0% – 5.0%"
            ),
            subtitle_style,
        )
    )

    # 2. Generation Timestamp & Active Filter Summary Strip
    f = filters or {}
    gen_ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    exported_count = len(events)
    total_str = f"{exported_count} of {total_logged}" if total_logged is not None else str(exported_count)
    status_lbl = (f.get("status") or "ALL").upper()
    status_lbl = "All" if status_lbl == "ALL" else status_lbl.title()
    ev_type_lbl = f.get("event_type") or "All"
    if ev_type_lbl.upper() == "ALL":
        ev_type_lbl = "All"
    date_lbl = f.get("date") or "All dates"
    search_lbl = f'"{f.get("search")}"' if (f.get("search") or "").strip() else "None"
    sort_lbl = "Oldest first" if (f.get("sort") or "").lower() == "oldest" else "Newest first"

    meta_html = (
        f"<b>Generated:</b> {_safe_text(gen_ts)} &nbsp;&nbsp;|&nbsp;&nbsp; "
        f"<b>Exported Events:</b> {_safe_text(total_str)} &nbsp;&nbsp;|&nbsp;&nbsp; "
        f"<b>Status:</b> {_safe_text(status_lbl)} &nbsp;&nbsp;|&nbsp;&nbsp; "
        f"<b>Event Type:</b> {_safe_text(ev_type_lbl)} &nbsp;&nbsp;|&nbsp;&nbsp; "
        f"<b>Date:</b> {_safe_text(date_lbl)} &nbsp;&nbsp;|&nbsp;&nbsp; "
        f"<b>Search:</b> {_safe_text(search_lbl)} &nbsp;&nbsp;|&nbsp;&nbsp; "
        f"<b>Sort:</b> {_safe_text(sort_lbl)}"
    )
    meta_table = Table([[Paragraph(meta_html, meta_style)]], colWidths=[usable_w])
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f8fafc")),
                ("BOX", (0, 0), (-1, -1), 0.7, colors.HexColor("#cbd5e1")),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(meta_table)
    story.append(Spacer(1, 4 * mm))

    # 3. Summary KPI Strip
    normal_cnt = sum(1 for e in events if (e.get("severity") or "NORMAL").upper() == "NORMAL")
    elevated_cnt = sum(1 for e in events if (e.get("severity") or "").upper() == "ELEVATED")
    anomaly_cnt = sum(1 for e in events if (e.get("severity") or "").upper() == "ANOMALY")

    zetas = [float(e.get("zeta_measured", 0.0)) for e in events if e.get("zeta_measured") is not None]
    peaks = [float(e.get("peak_accel_g", 0.0)) for e in events if e.get("peak_accel_g") is not None]
    avg_zeta = sum(zetas) / len(zetas) if zetas else 0.0
    max_peak = max(peaks) if peaks else 0.0

    kpi_col_w = usable_w / 4.0
    kpi_cells = [
        [
            Paragraph(_safe_text("TOTAL EVENTS EXPORTED"), kpi_label_style),
            Paragraph(f"{exported_count}", kpi_val_style),
            Paragraph(
                _safe_text(f"Filtered from {total_logged} logged" if total_logged is not None else "Active event feed"),
                kpi_sub_style,
            ),
        ],
        [
            Paragraph(_safe_text("STATUS BREAKDOWN"), kpi_label_style),
            Paragraph(
                f'<font color="#047857">{normal_cnt} Normal</font> · '
                f'<font color="#b45309">{elevated_cnt} Elev</font> · '
                f'<font color="#be123c">{anomaly_cnt} Anom</font>'
                if _UNICODE_FONTS_AVAILABLE
                else f'<font color="#047857">{normal_cnt} Norm</font> | '
                f'<font color="#b45309">{elevated_cnt} Elev</font> | '
                f'<font color="#be123c">{anomaly_cnt} Anom</font>',
                ParagraphStyle("KPIBreak", parent=kpi_val_style, fontSize=10, leading=15),
            ),
            Paragraph(_safe_text("Normal / Elevated / Anomaly counts"), kpi_sub_style),
        ],
        [
            Paragraph(_safe_text("AVERAGE DAMPING RATIO (ζ)"), kpi_label_style),
            Paragraph(f"{avg_zeta:.2f}%" if zetas else "—", kpi_val_style),
            Paragraph(_safe_text("Target nominal range: 2.0% – 5.0%"), kpi_sub_style),
        ],
        [
            Paragraph(_safe_text("MAX PEAK ACCELERATION"), kpi_label_style),
            Paragraph(f"{max_peak:.4f} g" if peaks else "—", kpi_val_style),
            Paragraph(
                _safe_text(f"Equivalent to {max_peak * 1000:.2f} mg roof motion" if peaks else "No peak recorded"),
                kpi_sub_style,
            ),
        ],
    ]

    kpi_table = Table([kpi_cells], colWidths=[kpi_col_w] * 4)
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.white),
                ("BOX", (0, 0), (0, 0), 0.7, colors.HexColor("#cbd5e1")),
                ("BOX", (1, 0), (1, 0), 0.7, colors.HexColor("#cbd5e1")),
                ("BOX", (2, 0), (2, 0), 0.7, colors.HexColor("#cbd5e1")),
                ("BOX", (3, 0), (3, 0), 0.7, colors.HexColor("#cbd5e1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(kpi_table)
    story.append(Spacer(1, 5 * mm))

    # 4. Multi-Page-Safe Event Table with Repeating Headers
    col_widths = [
        usable_w * 0.145,  # Timestamp
        usable_w * 0.080,  # Status
        usable_w * 0.145,  # Event Type
        usable_w * 0.088,  # Peak Accel
        usable_w * 0.082,  # Damping (ζ)
        usable_w * 0.082,  # Settling (Ts)
        usable_w * 0.378,  # Plain-Language Summary
    ]

    header_row = [
        Paragraph(_safe_text("Timestamp (UTC)"), th_style),
        Paragraph(_safe_text("Status"), th_center),
        Paragraph(_safe_text("Event Type"), th_style),
        Paragraph(_safe_text("Peak Accel"), th_right),
        Paragraph(_safe_text("Damping (ζ)"), th_right),
        Paragraph(_safe_text("Settling (Ts)"), th_right),
        Paragraph(_safe_text("Plain-Language Summary"), th_style),
    ]

    rows: list[list[Any]] = [header_row]

    status_color_map = {
        "NORMAL": "#047857",
        "ELEVATED": "#b45309",
        "ANOMALY": "#be123c",
    }

    if not events:
        rows.append(
            [
                Paragraph(_safe_text("No events match the active filter criteria."), cell_style),
                "",
                "",
                "",
                "",
                "",
                "",
            ]
        )
    else:
        for ev in events:
            sev = (ev.get("severity") or "NORMAL").upper()
            sev_hex = status_color_map.get(sev, "#334155")
            sev_style = ParagraphStyle(
                f"Sev_{sev}",
                parent=cell_style,
                fontName=_FONT_BOLD,
                alignment=TA_CENTER,
                textColor=colors.HexColor(sev_hex),
            )
            rows.append(
                [
                    Paragraph(_safe_text(format_timestamp_utc(ev.get("timestamp"))), cell_style),
                    Paragraph(_safe_text(sev.title()), sev_style),
                    Paragraph(_safe_text(format_event_type(ev.get("event_type"))), cell_style),
                    Paragraph(f"{float(ev.get('peak_accel_g', 0.0)):.4f} g", cell_right),
                    Paragraph(f"{float(ev.get('zeta_measured', 0.0)):.2f}%", cell_bold_right),
                    Paragraph(f"{float(ev.get('settling_time_s', 0.0)):.2f} s", cell_right),
                    Paragraph(_safe_text(ev.get("plain_description") or ""), cell_style),
                ]
            )

    event_table = Table(rows, colWidths=col_widths, repeatRows=1)
    table_styles = [
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#e2e8f0")),
        ("LINEBELOW", (0, 0), (-1, 0), 1.0, colors.HexColor("#0f172a")),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    if not events:
        table_styles.append(("SPAN", (0, 1), (-1, 1)))
    else:
        for idx in range(1, len(rows)):
            if idx % 2 == 0:
                table_styles.append(("BACKGROUND", (0, idx), (-1, idx), colors.HexColor("#f8fafc")))

    event_table.setStyle(TableStyle(table_styles))
    story.append(event_table)

    doc.build(story, canvasmaker=_NumberedCanvas)
    return buf.getvalue()
