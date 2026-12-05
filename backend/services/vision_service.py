"""
Visual Content Identification Service

Analyzes the actual uploaded image pixels (never the filename) to generate a
natural-language visual description, detected entities/text, and complementary
YouTube search queries.

Strategy:
  1. Primary: Gemini 2.0 Flash multimodal vision when GEMINI_API_KEY is available.
  2. Fallback: CLIP ViT-B/32 zero-shot image-text concept matching so visual
     identification and search query generation still operate purely on image
     pixels even without a Gemini API key.
"""

import json
import os
import google.generativeai as genai
from dotenv import load_dotenv
from PIL import Image

from services.clip_service import score_text_prompts

load_dotenv()

_api_key = os.getenv("GEMINI_API_KEY")
if _api_key:
    genai.configure(api_key=_api_key)

_vision_model = genai.GenerativeModel("gemini-2.5-flash") if _api_key else None

# Structured sports & digital media concept banks for CLIP zero-shot analysis
_SUBJECT_PROMPTS = [
    ("cricket match batting or bowling action", "cricket match highlights"),
    ("football soccer match on a grass pitch", "football soccer match highlights"),
    ("basketball game on an indoor court", "basketball game highlights"),
    ("tennis match on a court", "tennis match highlights"),
    ("motorsport formula racing car on a track", "motorsport racing highlights"),
    ("athletics track and field or stadium sprint", "athletics stadium sports"),
    ("sports player portrait or celebration", "athlete celebration sports"),
    ("trophy ceremony or sports championship celebration", "championship trophy ceremony"),
    ("sports press conference or interview", "sports press conference interview"),
    ("esports or video game broadcast screen", "esports tournament highlights"),
    ("music concert or stage performance", "live stage performance"),
    ("news broadcast studio or television clip", "news broadcast clip"),
    ("outdoor landscape nature or city scene", "outdoor scene"),
    ("graphic design poster logo or digital artwork", "sports poster graphic"),
]

_SETTING_PROMPTS = [
    ("packed stadium under floodlights", "stadium"),
    ("daytime outdoor sports field", "outdoor match"),
    ("indoor sports arena", "indoor arena"),
    ("television broadcast with scoreboard overlay", "broadcast highlights"),
    ("close-up action shot", "close up"),
]


def _clean_queries(raw_queries: list[str]) -> list[str]:
    """Deduplicate and sanitize image-derived search queries."""
    seen: set[str] = set()
    cleaned: list[str] = []
    for q in raw_queries:
        text = " ".join(str(q or "").split()).strip()
        if not text:
            continue
        key = text.lower()
        if key not in seen:
            seen.add(key)
            cleaned.append(text[:100])
    return cleaned[:3]


def _analyze_with_gemini_vision(image: Image.Image) -> dict | None:
    """Use Gemini 2.0 Flash multimodal vision on the actual image pixels."""
    if not _vision_model:
        return None

    prompt = (
        "Inspect ONLY the visual pixels of this image to identify its exact visual subject.\n"
        "Look closely for recognizable athletes/people, team jerseys, logos, watermarks, "
        "scoreboard/overlay text, landmarks, or exact sports events.\n"
        "Return strict JSON with these exact keys:\n"
        "{\n"
        '  "visual_description": "1-2 sentence factual description of the visible scene, subjects, uniforms, logos, and text.",\n'
        '  "detected_entities": ["up to 5 specific visible entities, people, teams, brands, or landmarks"],\n'
        '  "detected_text": ["any readable jersey numbers, scoreboard text, watermarks, or titles"],\n'
        '  "search_queries": ["2 specific search phrases combining the exact visible subject/entities/text to locate matching visual footage"]\n'
        "}"
    )

    try:
        response = _vision_model.generate_content([prompt, image])
        raw_text = (response.text or "").strip()
        if raw_text.startswith("```"):
            lines = raw_text.splitlines()
            raw_text = "\n".join(
                line for line in lines if not line.strip().startswith("```")
            ).strip()

        parsed = json.loads(raw_text)
        queries = _clean_queries(parsed.get("search_queries", []))
        description = str(parsed.get("visual_description", "")).strip()
        entities = [str(e).strip() for e in parsed.get("detected_entities", []) if str(e).strip()][:6]
        text_items = [str(t).strip() for t in parsed.get("detected_text", []) if str(t).strip()][:6]

        if not description or not queries:
            return None

        return {
            "visual_description": description,
            "detected_entities": entities,
            "detected_text": text_items,
            "search_queries": queries,
            "vision_source": "gemini_vision",
        }
    except Exception as e:
        print(f"[vision_service] Gemini Vision fallback to CLIP zero-shot: {e}")
        return None


def _analyze_with_clip_zero_shot(image: Image.Image) -> dict:
    """
    Analyze the actual image using CLIP zero-shot image-text classification.
    Completely independent of filename.
    """
    subject_texts = [p[0] for p in _SUBJECT_PROMPTS]
    setting_texts = [p[0] for p in _SETTING_PROMPTS]

    subject_scores = score_text_prompts(image, subject_texts)
    setting_scores = score_text_prompts(image, setting_texts)

    prompt_to_query = {p[0]: p[1] for p in _SUBJECT_PROMPTS}
    setting_to_tag = {p[0]: p[1] for p in _SETTING_PROMPTS}

    top_subject = subject_scores[0] if subject_scores else {"prompt": "sports action", "probability": 0.0}
    second_subject = subject_scores[1] if len(subject_scores) > 1 else None
    top_setting = setting_scores[0] if setting_scores else {"prompt": "sports venue", "probability": 0.0}

    primary_query = prompt_to_query.get(top_subject["prompt"], "sports highlights")
    setting_tag = setting_to_tag.get(top_setting["prompt"], "match")

    candidate_queries = [
        primary_query,
        f"{primary_query} {setting_tag}".strip(),
    ]
    if second_subject and second_subject["probability"] > 0.12:
        candidate_queries.append(prompt_to_query.get(second_subject["prompt"], primary_query))

    entities = [top_subject["prompt"], top_setting["prompt"]]
    if second_subject and second_subject["probability"] > 0.15:
        entities.append(second_subject["prompt"])

    description = (
        f"Visual match via CLIP zero-shot analysis: {top_subject['prompt']} "
        f"({top_subject['probability']:.0%} relative score) in {top_setting['prompt']}."
    )

    return {
        "visual_description": description,
        "detected_entities": entities,
        "detected_text": [],
        "search_queries": _clean_queries(candidate_queries),
        "vision_source": "clip_zero_shot",
    }


def analyze_image_content(image: Image.Image) -> dict:
    """
    Identify visual content from an image strictly from pixel data.
    Never takes or uses a filename.
    """
    gemini_result = _analyze_with_gemini_vision(image)
    if gemini_result:
        return gemini_result
    return _analyze_with_clip_zero_shot(image)
