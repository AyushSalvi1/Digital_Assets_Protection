"""
Legal Evidence & Proof PDF Report Generator

Generates a structured, timestamped PDF report containing original protected
source evidence, YouTube video title, creator/channel name, upload date,
direct watch URLs, embedded visual previews, SHA-256 / pHash / CLIP metrics,
and AI risk assessment suitable for copyright takedown or legal review.
"""

import base64
from datetime import datetime, timezone
from io import BytesIO
import re
import uuid
import requests
from PIL import Image
from fpdf import FPDF


def _safe_text(value, max_len: int = 500) -> str:
    """
    Sanitize text for core Latin-1 PDF fonts (strip emojis/unsupported glyphs
    and normalize common punctuation so PDF rendering never fails).
    """
    if value is None:
        return "N/A"
    text = str(value)
    replacements = {
        "\u2014": "-",
        "\u2013": "-",
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2026": "...",
        "\u00a0": " ",
        "\u2265": ">=",
        "\u2264": "<=",
    }
    for k, v in replacements.items():
        text = text.replace(k, v)
    # Remove non-latin1 characters (such as flag/symbol emojis in YouTube titles)
    text = text.encode("latin-1", "ignore").decode("latin-1")
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return "N/A"
    if len(text) > max_len:
        return text[: max_len - 3] + "..."
    return text


def _format_iso_datetime(iso_str: str | None) -> str:
    if not iso_str:
        return "Unavailable"
    try:
        dt = datetime.fromisoformat(str(iso_str).replace("Z", "+00:00"))
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    except Exception:
        return _safe_text(iso_str, 80)


def _load_image_bytes(source_url: str | None) -> BytesIO | None:
    """Load an image from a data URL or HTTP URL and re-encode as RGB JPEG."""
    if not source_url:
        return None
    try:
        raw_bytes = None
        if source_url.startswith("data:image/"):
            _, b64_part = source_url.split(",", 1)
            raw_bytes = base64.b64decode(b64_part)
        elif source_url.startswith("http://") or source_url.startswith("https://"):
            resp = requests.get(source_url, timeout=6)
            resp.raise_for_status()
            raw_bytes = resp.content

        if not raw_bytes:
            return None

        with Image.open(BytesIO(raw_bytes)) as img:
            rgb = img.convert("RGB")
            rgb.thumbnail((480, 320), Image.Resampling.LANCZOS)
            out = BytesIO()
            rgb.save(out, format="JPEG", quality=82)
            out.seek(0)
            return out
    except Exception:
        return None


class _EvidencePDF(FPDF):
    def __init__(self, report_id: str, generated_display: str):
        super().__init__()
        self.report_id = report_id
        self.generated_display = generated_display
        self.set_auto_page_break(auto=True, margin=16)

    def header(self):
        self.set_fill_color(13, 18, 28)
        self.rect(0, 0, 210, 18, "F")
        self.set_xy(12, 4.5)
        self.set_font("Helvetica", "B", 10)
        self.set_text_color(241, 245, 249)
        self.cell(120, 5, "FRAMELENS - DIGITAL ASSET INFRINGEMENT EVIDENCE REPORT")
        self.set_font("Helvetica", "", 8)
        self.set_text_color(148, 163, 184)
        self.cell(0, 5, f"Ref: {self.report_id}", align="R")
        self.set_xy(12, 10)
        self.cell(0, 4, f"Generated: {_safe_text(self.generated_display, 100)}", align="L")
        self.set_y(24)

    def footer(self):
        self.set_y(-12)
        self.set_font("Helvetica", "I", 8)
        self.set_text_color(100, 116, 139)
        self.cell(
            0,
            6,
            f"FrameLens Legal Evidence Export | {self.report_id} | Page {self.page_no()}/{{nb}}",
            align="C",
        )


def _section_heading(pdf: _EvidencePDF, title: str) -> None:
    pdf.ln(3)
    pdf.set_fill_color(241, 245, 249)
    pdf.set_draw_color(203, 213, 225)
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 8, f"  {_safe_text(title, 120)}", border=1, fill=True, new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)


def _kv_row(pdf: _EvidencePDF, label: str, value: str, bold_val: bool = False) -> None:
    pdf.set_font("Helvetica", "B", 9)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(46, 5.5, _safe_text(label, 40) + ":")
    pdf.set_font("Helvetica", "B" if bold_val else "", 9)
    pdf.set_text_color(15, 23, 42)
    pdf.multi_cell(0, 5.5, _safe_text(value, 450), new_x="LMARGIN", new_y="NEXT")


def build_legal_evidence_pdf(payload: dict) -> tuple[bytes, str, str]:
    """
    Build a complete PDF legal evidence report from scan results and return:
      (pdf_bytes, report_id, filename)
    """
    now_utc = datetime.now(timezone.utc)
    report_id = f"FL-EVD-{now_utc.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    client_ts = payload.get("client_timestamp")
    utc_str = now_utc.strftime("%Y-%m-%d %H:%M:%S UTC")
    generated_display = f"{client_ts} ({utc_str})" if client_ts else utc_str

    pdf = _EvidencePDF(report_id=report_id, generated_display=generated_display)
    pdf.alias_nb_pages()
    pdf.add_page()

    original_title = payload.get("original_title") or "Submitted Media Asset"
    user_email = payload.get("user_email") or "Authenticated Rights Operator"
    scan_meta = payload.get("scan_meta") or {}
    matches = payload.get("matches") or []
    youtube_candidates = payload.get("youtube_candidates") or []
    overall_analysis = payload.get("overall_analysis") or {}
    uploaded_preview = payload.get("uploaded_preview_data_url")

    # ── 1. Chain of Evidence & Claimant Metadata ─────────────────────────────
    _section_heading(pdf, "1. Report & Chain-of-Evidence Metadata")
    _kv_row(pdf, "Report Reference ID", report_id, bold_val=True)
    _kv_row(pdf, "Submission Date/Time", generated_display, bold_val=True)
    _kv_row(pdf, "Claimant / Operator", user_email)
    _kv_row(pdf, "Submitted Asset Title", original_title)
    if scan_meta.get("originalFilename"):
        _kv_row(pdf, "Original File Name", scan_meta.get("originalFilename"))
    if scan_meta.get("fileType"):
        size_mb = (
            f" ({scan_meta['fileSize'] / (1024 * 1024):.2f} MB)"
            if scan_meta.get("fileSize")
            else ""
        )
        _kv_row(pdf, "Media Format", f"{str(scan_meta.get('fileType')).upper()}{size_mb}")
    if scan_meta.get("fileSha256"):
        _kv_row(pdf, "SHA-256 File Digest", scan_meta.get("fileSha256"))
    if scan_meta.get("uploadedPhash"):
        _kv_row(pdf, "Perceptual Hash", scan_meta.get("uploadedPhash"))
    if scan_meta.get("visualDescription"):
        _kv_row(pdf, "Visual Content Profile", scan_meta.get("visualDescription"))

    preview_stream = _load_image_bytes(uploaded_preview)
    if preview_stream:
        pdf.ln(2)
        pdf.set_font("Helvetica", "B", 8.5)
        pdf.set_text_color(71, 85, 105)
        pdf.cell(0, 5, "Submitted Original Media Preview:", new_x="LMARGIN", new_y="NEXT")
        y_before = pdf.get_y()
        if y_before > 235:
            pdf.add_page()
            y_before = pdf.get_y()
        pdf.image(preview_stream, x=12, y=y_before, w=58)
        pdf.ln(40)

    # ── 2. Original Protected Source Ownership Evidence ──────────────────────
    dataset_matches = [m for m in matches if (m.get("source") or "").lower() == "dataset"]
    _section_heading(pdf, "2. Original Protected Source Verification")

    if dataset_matches:
        for idx, dm in enumerate(dataset_matches, start=1):
            sim_pct = f"{float(dm.get('similarity', 0)) * 100:.2f}%"
            pdf.set_font("Helvetica", "B", 10)
            pdf.set_text_color(2, 132, 199)
            pdf.cell(
                0,
                6,
                f"Protected Source #{idx}: {_safe_text(dm.get('title') or dm.get('id'), 100)}",
                new_x="LMARGIN",
                new_y="NEXT",
            )
            _kv_row(pdf, "Rights Holder / Source", dm.get("matched_source_owner") or dm.get("source") or "Protected Registry")
            _kv_row(pdf, "Registry Asset ID", dm.get("id"))
            _kv_row(pdf, "Canonical Source Path", dm.get("url") or "Local Protected Folder")
            if dm.get("matched_phash"):
                _kv_row(pdf, "Registered pHash", dm.get("matched_phash"))
            _kv_row(pdf, "CLIP Visual Similarity", sim_pct, bold_val=True)
            _kv_row(pdf, "pHash Hamming Dist.", str(dm.get("phash_distance", "N/A")))
            _kv_row(pdf, "Verification Status", dm.get("verification_status") or "VERIFIED VISUAL MATCH")
            if dm.get("verification_note"):
                _kv_row(pdf, "Verification Scope", dm.get("verification_note"))
            pdf.ln(2)
    else:
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(71, 85, 105)
        pdf.multi_cell(
            0,
            5.5,
            "No separate pre-registered asset record matched in the local protected folder; "
            "the claimant's submitted file metadata (SHA-256 and pHash in Section 1) serves as "
            "the reference original for this report.",
            new_x="LMARGIN",
            new_y="NEXT",
        )

    # ── 3. YouTube Infringement & Candidate Proof ────────────────────────────
    yt_matches = [m for m in matches if (m.get("source") or "").lower() == "youtube"]
    matched_ids = {str(m.get("video_id") or m.get("id")) for m in yt_matches}
    extra_yt = [
        c for c in youtube_candidates if str(c.get("video_id") or c.get("id")) not in matched_ids
    ]

    _section_heading(pdf, "3. YouTube Detected Copy & Publisher Evidence")

    if not yt_matches and not extra_yt:
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(71, 85, 105)
        pdf.multi_cell(
            0,
            5.5,
            "No YouTube videos were identified or matched for this submission.",
            new_x="LMARGIN",
            new_y="NEXT",
        )
    else:
        items_to_render = yt_matches if yt_matches else extra_yt[:5]
        for idx, yt in enumerate(items_to_render, start=1):
            if pdf.get_y() > 215:
                pdf.add_page()

            video_id = yt.get("video_id") or yt.get("id")
            watch_url = yt.get("video_url") or yt.get("url") or (
                f"https://www.youtube.com/watch?v={video_id}" if video_id else "N/A"
            )
            if yt.get("matching_timestamp") is not None and float(yt["matching_timestamp"]) > 0:
                sep = "&" if "?" in watch_url else "?"
                watch_url = f"{watch_url}{sep}t={int(float(yt['matching_timestamp']))}s"

            sim_val = yt.get("similarity_score") if yt.get("similarity_score") is not None else yt.get("similarity")
            sim_str = f"{float(sim_val) * 100:.2f}%" if sim_val is not None else "N/A"

            pdf.set_font("Helvetica", "B", 10)
            pdf.set_text_color(185, 28, 28)
            pdf.multi_cell(
                0,
                6,
                f"YouTube Evidence #{idx}: {_safe_text(yt.get('title'), 160)}",
                new_x="LMARGIN",
                new_y="NEXT",
            )

            _kv_row(pdf, "Video Title", yt.get("title"), bold_val=True)
            _kv_row(pdf, "Creator / Channel Name", yt.get("channel_name") or "Unknown Channel", bold_val=True)
            if yt.get("channel_url"):
                _kv_row(pdf, "Creator Channel URL", yt.get("channel_url"))
            _kv_row(pdf, "Date & Time of Upload", _format_iso_datetime(yt.get("published_at")), bold_val=True)
            _kv_row(pdf, "YouTube Video ID", str(video_id or "N/A"))
            _kv_row(pdf, "Direct Watch URL", watch_url)
            _kv_row(pdf, "CLIP Visual Similarity", sim_str, bold_val=True)
            _kv_row(pdf, "pHash Hamming Dist.", str(yt.get("phash_distance", "N/A")))
            _kv_row(pdf, "Verification Status", yt.get("verification_status") or "THUMBNAIL SIMILARITY ONLY", bold_val=True)
            if yt.get("matching_timestamp") is not None:
                _kv_row(pdf, "Matched Frame Time", f"{yt.get('matching_timestamp')}s")
            if yt.get("modification_type"):
                _kv_row(pdf, "Modification Type", str(yt.get("modification_type")).capitalize())
            if yt.get("risk_level"):
                _kv_row(pdf, "Infringement Risk", str(yt.get("risk_level")).upper())
            if yt.get("recommendation"):
                _kv_row(pdf, "Action Guidance", yt.get("recommendation"))
            if yt.get("verification_note"):
                _kv_row(pdf, "Verification Scope", yt.get("verification_note"))

            yt_img_stream = _load_image_bytes(yt.get("matching_frame_url") or yt.get("thumbnail_url"))
            if yt_img_stream:
                if pdf.get_y() > 235:
                    pdf.add_page()
                y_pos = pdf.get_y() + 1
                pdf.image(yt_img_stream, x=12, y=y_pos, w=56)
                pdf.ln(38)
            else:
                pdf.ln(2)

            pdf.set_draw_color(226, 232, 240)
            pdf.line(12, pdf.get_y(), 198, pdf.get_y())
            pdf.ln(3)

    # ── 4. Overall AI & Technical Risk Assessment ────────────────────────────
    if overall_analysis:
        if pdf.get_y() > 220:
            pdf.add_page()
        _section_heading(pdf, "4. Overall Risk & Technical Assessment")
        engine_label = (
            "Google Gemini AI"
            if overall_analysis.get("analysis_source") == "gemini"
            else "Deterministic CLIP Evidence Fallback"
        )
        _kv_row(pdf, "Assessment Engine", engine_label)
        _kv_row(pdf, "Overall Risk Rating", str(overall_analysis.get("risk_assessment", "N/A")).upper(), bold_val=True)
        _kv_row(pdf, "Image Identification", overall_analysis.get("image_identification"))
        _kv_row(pdf, "YouTube Discovery", overall_analysis.get("youtube_discovery"))
        _kv_row(pdf, "Visual Verification", overall_analysis.get("visual_verification"))
        _kv_row(pdf, "Modification Analysis", overall_analysis.get("modification_analysis"))
        _kv_row(pdf, "Recommended Action", overall_analysis.get("recommended_action"), bold_val=True)

    # ── 5. Legal & Technical Methodology Statement ───────────────────────────
    if pdf.get_y() > 235:
        pdf.add_page()
    _section_heading(pdf, "5. Technical Methodology & Evidentiary Notice")
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(71, 85, 105)
    pdf.multi_cell(
        0,
        4.8,
        "This report was automatically compiled by FrameLens using perceptual hashing (pHash) "
        "and 512-dimensional CLIP ViT-B/32 multi-region visual embeddings. File integrity is "
        "recorded via SHA-256 hashing where available. Entries labeled VERIFIED VISUAL MATCH "
        "reflect direct frame or protected-asset comparison; entries labeled THUMBNAIL SIMILARITY "
        "ONLY reflect comparison against publicly returned YouTube Data API v3 video thumbnails "
        "(because YouTube Data API v3 does not expose raw video streams). Rights holders and "
        "legal counsel should review the cited watch URLs directly before filing formal DMCA "
        "or copyright enforcement notices.",
        new_x="LMARGIN",
        new_y="NEXT",
    )

    pdf_bytes = bytes(pdf.output())
    safe_stamp = now_utc.strftime("%Y-%m-%d_%H-%M-%S")
    filename = f"FrameLens_Legal_Evidence_{safe_stamp}.pdf"
    return pdf_bytes, report_id, filename
