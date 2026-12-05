import os
import json
import google.generativeai as genai
from dotenv import load_dotenv

load_dotenv()

_api_key = os.getenv("GEMINI_API_KEY")
if _api_key:
    genai.configure(api_key=_api_key)

_model = genai.GenerativeModel("gemini-2.5-flash") if _api_key else None


def analyze_match(
    original_title: str,
    matched_title: str,
    similarity: float,
    source: str,
    verification_status: str | None = None,
    matching_timestamp: float | None = None,
    image_description: str | None = None,
) -> dict:
    """
    Analyze a single candidate match using Gemini 2.0 Flash with structured
    pipeline evidence, falling back cleanly to CLIP similarity thresholds
    when Gemini is unavailable.
    """
    is_unverified_youtube = (
        source.lower() == "youtube"
        and verification_status in ("NOT VERIFIED", "SEARCH CANDIDATE", "NO MATCHING EVIDENCE FOUND")
    )

    if is_unverified_youtube:
        risk = "Unverified"
    elif similarity >= 0.85:
        risk = "High"
    elif similarity >= 0.50:
        risk = "Medium"
    else:
        risk = "Low"

    fallback_response = {
        "modification_type": "unknown",
        "risk_level": risk,
        "recommendation": "Detected using CLIP similarity matching (fallback mode)",
        "analysis_source": "fallback",
    }

    if not _api_key or not _model:
        return fallback_response

    evidence_lines = [
        f"Image description: {image_description or original_title}",
        f"Candidate title: {matched_title}",
        f"Source: {source}",
        f"CLIP cosine similarity: {similarity:.2%}",
        f"Verification status: {verification_status or 'Not specified'}",
    ]
    if matching_timestamp is not None:
        evidence_lines.append(f"Matched video timestamp: {matching_timestamp}s")

    prompt = (
        "You are evaluating digital asset protection evidence for sports media.\n"
        + "\n".join(evidence_lines)
        + "\nRules:\n"
        "- Do NOT invent detections, URLs, or timestamps not listed above.\n"
        "- Distinguish thumbnail-only similarity or unverified YouTube candidates from verified video-frame matches.\n"
        "- Choose modification_type from: cropped, trimmed, filtered, reposted, screenshot, unknown.\n"
        "- Choose risk_level from: High, Medium, Low, Unverified.\n"
        "- Give a concise one-sentence recommendation.\n"
        'Respond in strict JSON only: {"modification_type": "...", "risk_level": "...", "recommendation": "..."}'
    )

    try:
        response = _model.generate_content(prompt)
        raw_text = (response.text or "").strip()
        if raw_text.startswith("```"):
            lines = raw_text.splitlines()
            raw_text = "\n".join(
                line for line in lines if not line.strip().startswith("```")
            ).strip()

        result = json.loads(raw_text)
        return {
            "modification_type": str(result.get("modification_type", "unknown")),
            "risk_level": str(result.get("risk_level", risk)),
            "recommendation": str(result.get("recommendation", "Manual review required")),
            "analysis_source": "gemini",
        }
    except Exception as e:
        print(f"[gemini] Match analysis fallback triggered: {e}")
        return fallback_response


def generate_overall_analysis(
    original_title: str,
    image_description: str | None,
    search_queries: list[str],
    matches: list[dict],
    youtube_candidates: list[dict],
) -> dict:
    """
    Generate an overall structured risk assessment across all pipeline evidence
    (image identification, protected dataset matches, YouTube discovery, and
    video-frame verification status).
    """
    dataset_matches = [m for m in matches if (m.get("source") or "").lower() == "dataset"]
    yt_items = youtube_candidates if youtube_candidates else [
        m for m in matches if (m.get("source") or "").lower() == "youtube"
    ]

    verified_frame_matches = [
        c for c in yt_items if c.get("verification_status") in ("VERIFIED VISUAL MATCH", "POSSIBLE VISUAL MATCH")
    ]
    thumb_only = [
        c for c in yt_items if c.get("verification_status") == "THUMBNAIL SIMILARITY ONLY"
    ]

    if dataset_matches or verified_frame_matches:
        peak_sim = max(
            [float(m.get("similarity", 0)) for m in (dataset_matches + verified_frame_matches)],
            default=0.0,
        )
        default_risk = "High" if peak_sim >= 0.85 else "Medium"
    elif thumb_only:
        default_risk = "Medium"
    elif yt_items:
        default_risk = "Unverified"
    else:
        default_risk = "Low"

    fallback_overall = {
        "image_identification": image_description
        or f"Visual features extracted from uploaded media ({original_title}).",
        "youtube_discovery": (
            f"Discovered {len(yt_items)} YouTube candidate(s) using image-derived queries: "
            + (", ".join(search_queries) if search_queries else "none")
            + "."
        )
        if yt_items or search_queries
        else "No YouTube candidates were discovered for this upload.",
        "visual_verification": (
            f"Found {len(dataset_matches)} verified Firestore dataset match(es), "
            f"{len(verified_frame_matches)} video-frame match(es), and "
            f"{len(thumb_only)} thumbnail-similarity-only YouTube candidate(s). "
            "Standard YouTube Data API v3 links do not expose raw video streams for full frame extraction."
        ),
        "modification_analysis": (
            "Evaluated using perceptual hash (pHash) and CLIP cosine similarity; "
            "detailed Gemini modification analysis requires a configured GEMINI_API_KEY."
        ),
        "risk_assessment": default_risk,
        "recommended_action": (
            "Review matched Firestore and YouTube records manually and confirm rights ownership before issuing takedown notices."
            if (dataset_matches or verified_frame_matches or thumb_only)
            else "No verified unauthorized reuse detected from available evidence."
        ),
        "analysis_source": "fallback",
    }

    if not _api_key or not _model:
        return fallback_overall

    evidence_summary = {
        "image_description": image_description or original_title,
        "search_queries": search_queries,
        "dataset_matches": [
            {
                "title": m.get("title"),
                "similarity": m.get("similarity"),
                "phash_distance": m.get("phash_distance"),
            }
            for m in dataset_matches[:5]
        ],
        "youtube_candidates": [
            {
                "video_id": c.get("video_id") or c.get("id"),
                "title": c.get("title"),
                "channel_name": c.get("channel_name"),
                "verification_status": c.get("verification_status"),
                "similarity_score": c.get("similarity_score", c.get("similarity")),
                "matching_timestamp": c.get("matching_timestamp"),
                "video_frames_accessible": c.get("video_frames_accessible"),
            }
            for c in yt_items[:6]
        ],
    }

    prompt = (
        "You are an enterprise digital asset protection analyst for FrameLens.\n"
        "Analyze ONLY the structured evidence below. NEVER invent video URLs, timestamps, or matches.\n"
        "Distinguish clearly between:\n"
        "1. Verified dataset or video-frame matches\n"
        "2. Thumbnail-similarity-only YouTube matches\n"
        "3. Inaccessible YouTube video streams (NOT VERIFIED)\n"
        "4. No matching evidence found\n\n"
        f"Evidence JSON:\n{json.dumps(evidence_summary, indent=2)}\n\n"
        "Return strict JSON with these exact keys:\n"
        "{\n"
        '  "image_identification": "...",\n'
        '  "youtube_discovery": "...",\n'
        '  "visual_verification": "...",\n'
        '  "modification_analysis": "...",\n'
        '  "risk_assessment": "High | Medium | Low | Unverified",\n'
        '  "recommended_action": "..."\n'
        "}"
    )

    try:
        response = _model.generate_content(prompt)
        raw_text = (response.text or "").strip()
        if raw_text.startswith("```"):
            lines = raw_text.splitlines()
            raw_text = "\n".join(
                line for line in lines if not line.strip().startswith("```")
            ).strip()

        parsed = json.loads(raw_text)
        return {
            "image_identification": str(parsed.get("image_identification", fallback_overall["image_identification"])),
            "youtube_discovery": str(parsed.get("youtube_discovery", fallback_overall["youtube_discovery"])),
            "visual_verification": str(parsed.get("visual_verification", fallback_overall["visual_verification"])),
            "modification_analysis": str(parsed.get("modification_analysis", fallback_overall["modification_analysis"])),
            "risk_assessment": str(parsed.get("risk_assessment", default_risk)),
            "recommended_action": str(parsed.get("recommended_action", fallback_overall["recommended_action"])),
            "analysis_source": "gemini",
        }
    except Exception as e:
        print(f"[gemini] Overall analysis fallback triggered: {e}")
        return fallback_overall
