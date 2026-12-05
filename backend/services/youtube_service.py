"""
YouTube Discovery & Visual Verification Service

Discovers YouTube videos via YouTube Data API v3 using image-derived search
queries (never raw filenames), retrieves structured video metadata, compares
accessible visual previews (thumbnails) and authorized video-frame streams
via pHash + CLIP, and reports explicit, honest verification statuses.
"""

import base64
from concurrent.futures import ThreadPoolExecutor
import os
from io import BytesIO
import requests
from PIL import Image
from dotenv import load_dotenv

from services.frame_extractor import extract_frames, normalize_image
from services.phash_service import generate_phash, compare_phash
from services.clip_service import (
    generate_embedding,
    generate_embeddings_batch,
    generate_region_embeddings,
    extract_image_regions,
    cosine_similarity,
    max_region_similarity,
)

load_dotenv()

YOUTUBE_API_KEY = os.getenv("YOUTUBE_API_KEY")
YOUTUBE_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"

# Verification status constants
STATUS_VERIFIED_FRAME = "VERIFIED VISUAL MATCH"
STATUS_POSSIBLE_FRAME = "POSSIBLE VISUAL MATCH"
STATUS_THUMBNAIL_ONLY = "THUMBNAIL SIMILARITY ONLY"
STATUS_SEARCH_CANDIDATE = "SEARCH CANDIDATE"
STATUS_NOT_VERIFIED = "NOT VERIFIED"
STATUS_NO_EVIDENCE = "NO MATCHING EVIDENCE FOUND"

THUMBNAIL_SIMILARITY_THRESHOLD = 0.72
THUMBNAIL_PHASH_COMBINED_THRESHOLD = 0.65
FRAME_VERIFIED_THRESHOLD = 0.85
FRAME_POSSIBLE_THRESHOLD = 0.75


def _encode_frame_data_url(image: Image.Image, max_width: int = 360) -> str | None:
    """Encode a matched PIL frame as a compact JPEG data URL for UI inspection."""
    try:
        copy = image.copy()
        if copy.width > max_width:
            ratio = max_width / float(copy.width)
            copy = copy.resize(
                (max_width, max(1, int(round(copy.height * ratio)))),
                Image.Resampling.LANCZOS,
            )
        buf = BytesIO()
        copy.save(buf, format="JPEG", quality=75)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/jpeg;base64,{b64}"
    except Exception:
        return None


def discover_youtube_candidates(
    search_queries: list[str],
    max_results_per_query: int = 4,
) -> dict:
    """
    Query YouTube Data API v3 across image-derived search queries and return
    deduplicated video metadata alongside status diagnostics.
    """
    api_key = os.getenv("YOUTUBE_API_KEY") or YOUTUBE_API_KEY
    if not api_key:
        print("[youtube_service] Warning: YOUTUBE_API_KEY not found in environment.")
        return {
            "status": "api_key_missing",
            "message": "YOUTUBE_API_KEY is not configured; YouTube discovery skipped.",
            "candidates": [],
        }

    cleaned_queries = [q.strip() for q in (search_queries or []) if q and q.strip()]
    if not cleaned_queries:
        return {
            "status": "empty_query",
            "message": "No image-derived search queries available for YouTube discovery.",
            "candidates": [],
        }

    deduped: dict[str, dict] = {}
    last_error = ""
    quota_hit = False

    def _fetch_query(q: str):
        params = {
            "part": "snippet",
            "q": q,
            "type": "video",
            "maxResults": max_results_per_query,
            "key": api_key,
        }
        response = requests.get(YOUTUBE_SEARCH_URL, params=params, timeout=10)
        return q, response

    target_queries = cleaned_queries[:3]
    with ThreadPoolExecutor(max_workers=len(target_queries)) as pool:
        futures = [pool.submit(_fetch_query, q) for q in target_queries]
        for fut in futures:
            try:
                query, response = fut.result()
                if response.status_code == 403:
                    quota_hit = True
                    continue
                response.raise_for_status()
                data = response.json()

                for item in data.get("items", []):
                    video_id = item.get("id", {}).get("videoId")
                    if not video_id or video_id in deduped:
                        continue

                    snippet = item.get("snippet", {})
                    thumbs = snippet.get("thumbnails", {})
                    thumbnail_url = (
                        thumbs.get("maxres", {}).get("url")
                        or thumbs.get("high", {}).get("url")
                        or thumbs.get("medium", {}).get("url")
                        or thumbs.get("default", {}).get("url")
                    )

                    channel_id = snippet.get("channelId")
                    deduped[video_id] = {
                        "video_id": video_id,
                        "title": snippet.get("title", "Untitled Video"),
                        "channel_name": snippet.get("channelTitle", "Unknown Channel"),
                        "channel_id": channel_id,
                        "channel_url": f"https://www.youtube.com/channel/{channel_id}" if channel_id else None,
                        "published_at": snippet.get("publishedAt"),
                        "thumbnail_url": thumbnail_url,
                        "video_url": f"https://www.youtube.com/watch?v={video_id}",
                        "search_query": query,
                    }
            except requests.Timeout:
                last_error = "YouTube API request timed out."
            except Exception as e:
                last_error = str(e)
                print(f"[youtube_service] Error searching YouTube: {e}")

    if quota_hit and not deduped:
        return {
            "status": "quota_exceeded",
            "message": "YouTube Data API v3 quota exceeded or access forbidden.",
            "candidates": [],
        }

    candidates = list(deduped.values())
    if not candidates and last_error:
        return {
            "status": "error",
            "message": f"YouTube search failed: {last_error}",
            "candidates": [],
        }

    if not candidates:
        return {
            "status": "empty",
            "message": "No YouTube videos returned for the image-derived search queries.",
            "candidates": [],
        }

    return {
        "status": "ok",
        "message": f"Discovered {len(candidates)} YouTube candidate video(s) from visual queries.",
        "candidates": candidates,
    }


def verify_video_frames_from_source(
    video_source: str,
    query_frames: list[dict],
    interval_seconds: int = 5,
    max_frames: int = 24,
) -> dict:
    """
    Authorized video-frame verification pipeline using OpenCV + CLIP.

    Samples frames from an accessible video source (direct authorized stream
    URL or local media file), computes CLIP embeddings per frame, and compares
    them against all uploaded query frames.
    """
    sampled = extract_frames(
        video_source,
        interval_seconds=interval_seconds,
        max_frames=max_frames,
    )

    if not sampled:
        return {
            "video_frames_accessible": False,
            "candidate_frames_evaluated": 0,
            "similarity_score": None,
            "phash_distance": None,
            "matching_timestamp": None,
            "matching_frame_url": None,
            "verification_status": STATUS_NOT_VERIFIED,
            "verification_note": "Video stream could not be opened for frame-level verification.",
        }

    best_sim = -1.0
    best_phash_dist: int | None = None
    best_timestamp: float | None = None
    best_frame_img: Image.Image | None = None

    for candidate_frame in sampled:
        frame_img = candidate_frame["image"]
        frame_emb = generate_embedding(frame_img)
        frame_phash = generate_phash(frame_img)

        for qf in query_frames:
            q_emb = qf["embedding"] if isinstance(qf, dict) else qf.embedding
            q_phash = qf["phash"] if isinstance(qf, dict) else qf.phash

            sim = cosine_similarity(q_emb, frame_emb)
            phash_res = compare_phash(q_phash, frame_phash)

            if sim > best_sim:
                best_sim = sim
                best_phash_dist = phash_res["distance"]
                best_timestamp = candidate_frame["timestamp"]
                best_frame_img = frame_img

    rounded_sim = round(max(0.0, best_sim), 4)
    evaluated_count = len(sampled)

    if rounded_sim >= FRAME_VERIFIED_THRESHOLD:
        status = STATUS_VERIFIED_FRAME
        note = f"Verified direct visual match in sampled video frame at {best_timestamp}s ({evaluated_count} frames checked)."
        frame_preview = _encode_frame_data_url(best_frame_img) if best_frame_img else None
    elif rounded_sim >= FRAME_POSSIBLE_THRESHOLD and (best_phash_dist is None or best_phash_dist < 22 or rounded_sim >= 0.78):
        status = STATUS_POSSIBLE_FRAME
        note = f"Possible visual correspondence in sampled video frame at {best_timestamp}s ({evaluated_count} frames checked)."
        frame_preview = _encode_frame_data_url(best_frame_img) if best_frame_img else None
    else:
        status = STATUS_NO_EVIDENCE
        note = f"Evaluated {evaluated_count} sampled video frames; peak CLIP similarity ({rounded_sim:.2%}) was below match threshold."
        frame_preview = None
        best_timestamp = None

    return {
        "video_frames_accessible": True,
        "candidate_frames_evaluated": evaluated_count,
        "similarity_score": rounded_sim,
        "phash_distance": best_phash_dist,
        "matching_timestamp": best_timestamp,
        "matching_frame_url": frame_preview,
        "verification_status": status,
        "verification_note": note,
    }


def _compare_candidate_thumbnail(candidate: dict, query_frames: list[dict]) -> dict:
    """
    Compare a YouTube candidate's thumbnail against uploaded query frames.
    Explicitly labels matches as THUMBNAIL SIMILARITY ONLY or NOT VERIFIED
    because YouTube Data API v3 does not expose raw video streams.
    """
    thumb_url = candidate.get("thumbnail_url")
    if not thumb_url:
        return {
            "video_frames_accessible": False,
            "candidate_frames_evaluated": 0,
            "similarity_score": None,
            "phash_distance": None,
            "matching_timestamp": None,
            "matching_frame_url": None,
            "verification_status": STATUS_SEARCH_CANDIDATE,
            "verification_note": "No thumbnail URL available; full video stream is not accessible via YouTube Data API v3.",
        }

    try:
        resp = requests.get(thumb_url, timeout=10)
        resp.raise_for_status()
        with Image.open(BytesIO(resp.content)) as raw_img:
            raw_img.load()
            thumb_img = normalize_image(raw_img)

        thumb_phash = generate_phash(thumb_img)
        thumb_regions = generate_region_embeddings(thumb_img)

        best_sim = 0.0
        best_dist: int | None = None
        for qf in query_frames:
            q_emb = qf["embedding"] if isinstance(qf, dict) else qf.embedding
            q_regions = (
                qf.get("region_embeddings", [])
                if isinstance(qf, dict)
                else getattr(qf, "region_embeddings", [])
            )
            q_phash = qf["phash"] if isinstance(qf, dict) else qf.phash

            query_vectors = [q_emb, *(q_regions or [])]
            sim = max_region_similarity(query_vectors, thumb_regions)
            dist = compare_phash(q_phash, thumb_phash)["distance"]
            if sim > best_sim:
                best_sim = sim
                best_dist = dist

        rounded_sim = round(best_sim, 4)
        is_visual_thumb_match = (
            rounded_sim >= THUMBNAIL_SIMILARITY_THRESHOLD
            or (best_dist is not None and best_dist < 15 and rounded_sim >= THUMBNAIL_PHASH_COMBINED_THRESHOLD)
        )

        if is_visual_thumb_match:
            return {
                "video_frames_accessible": False,
                "candidate_frames_evaluated": 0,
                "similarity_score": rounded_sim,
                "phash_distance": best_dist,
                "matching_timestamp": None,
                "matching_frame_url": None,
                "verification_status": STATUS_THUMBNAIL_ONLY,
                "verification_note": (
                    "High visual similarity between uploaded image and video thumbnail; full video "
                    "frames are not accessible via YouTube Data API v3 for frame-by-frame verification."
                ),
            }

        return {
            "video_frames_accessible": False,
            "candidate_frames_evaluated": 0,
            "similarity_score": rounded_sim,
            "phash_distance": best_dist,
            "matching_timestamp": None,
            "matching_frame_url": None,
            "verification_status": STATUS_NO_EVIDENCE,
            "verification_note": (
                f"Checked thumbnail visually against uploaded image ({rounded_sim:.1%} CLIP similarity); "
                "did not visually match the uploaded image."
            ),
        }
    except Exception as e:
        print(f"[youtube_service] Thumbnail verification error for {candidate.get('video_id')}: {e}")
        return {
            "video_frames_accessible": False,
            "candidate_frames_evaluated": 0,
            "similarity_score": None,
            "phash_distance": None,
            "matching_timestamp": None,
            "matching_frame_url": None,
            "verification_status": STATUS_NOT_VERIFIED,
            "verification_note": "Failed to fetch candidate thumbnail; video content not verified.",
        }


def _download_and_prepare_thumbnail(candidate: dict) -> tuple[str, Image.Image | None, str | None]:
    """Download and normalize a YouTube candidate thumbnail for batched CLIP."""
    vid = candidate["video_id"]
    thumb_url = candidate.get("thumbnail_url")
    if not thumb_url:
        return vid, None, "missing_url"
    try:
        resp = requests.get(thumb_url, timeout=8)
        resp.raise_for_status()
        with Image.open(BytesIO(resp.content)) as raw_img:
            raw_img.load()
            thumb_img = normalize_image(raw_img, max_dim=640)
        return vid, thumb_img, None
    except Exception as e:
        print(f"[youtube_service] Thumbnail fetch error for {vid}: {e}")
        return vid, None, "fetch_error"


def compare_youtube_candidates(
    search_queries: list[str],
    query_frames: list[dict],
    max_results_per_query: int = 4,
) -> dict:
    """
    Full image-derived YouTube discovery and verification workflow using
    parallel thumbnail fetching and a single batched CLIP forward pass.
    """
    discovery = discover_youtube_candidates(
        search_queries=search_queries,
        max_results_per_query=max_results_per_query,
    )

    candidates = discovery["candidates"]
    enriched_candidates: list[dict] = []
    threshold_matches: list[dict] = []

    stream_candidates = [c for c in candidates if c.get("stream_url")]
    thumb_candidates = [c for c in candidates if not c.get("stream_url")]

    verifications_by_id: dict[str, dict] = {}

    for c in stream_candidates:
        verifications_by_id[c["video_id"]] = verify_video_frames_from_source(c["stream_url"], query_frames)

    if thumb_candidates:
        # Parallel thumbnail downloads
        prepared: dict[str, tuple[Image.Image | None, str | None]] = {}
        with ThreadPoolExecutor(max_workers=min(8, len(thumb_candidates))) as pool:
            for vid, img, err in pool.map(_download_and_prepare_thumbnail, thumb_candidates):
                prepared[vid] = (img, err)

        # Collect regions across all downloaded thumbnails into ONE batched CLIP pass
        all_region_imgs: list[Image.Image] = []
        region_slices: dict[str, tuple[int, int, str]] = {}
        for vid, (thumb_img, err) in prepared.items():
            if thumb_img is None:
                if err == "missing_url":
                    verifications_by_id[vid] = {
                        "video_frames_accessible": False,
                        "candidate_frames_evaluated": 0,
                        "similarity_score": None,
                        "phash_distance": None,
                        "matching_timestamp": None,
                        "matching_frame_url": None,
                        "verification_status": STATUS_SEARCH_CANDIDATE,
                        "verification_note": "No thumbnail URL available; full video stream is not accessible via YouTube Data API v3.",
                    }
                else:
                    verifications_by_id[vid] = {
                        "video_frames_accessible": False,
                        "candidate_frames_evaluated": 0,
                        "similarity_score": None,
                        "phash_distance": None,
                        "matching_timestamp": None,
                        "matching_frame_url": None,
                        "verification_status": STATUS_NOT_VERIFIED,
                        "verification_note": "Failed to fetch candidate thumbnail; video content not verified.",
                    }
                continue

            thumb_phash = generate_phash(thumb_img)
            regions = extract_image_regions(thumb_img)
            start_idx = len(all_region_imgs)
            all_region_imgs.extend(regions)
            region_slices[vid] = (start_idx, len(all_region_imgs), thumb_phash)

        all_region_embs = generate_embeddings_batch(all_region_imgs) if all_region_imgs else []

        for vid, (start_idx, end_idx, thumb_phash) in region_slices.items():
            thumb_regions = all_region_embs[start_idx:end_idx]
            best_sim = 0.0
            best_dist: int | None = None
            for qf in query_frames:
                q_emb = qf["embedding"] if isinstance(qf, dict) else qf.embedding
                q_regions = (
                    qf.get("region_embeddings", [])
                    if isinstance(qf, dict)
                    else getattr(qf, "region_embeddings", [])
                )
                q_phash = qf["phash"] if isinstance(qf, dict) else qf.phash

                query_vectors = [q_emb, *(q_regions or [])]
                sim = max_region_similarity(query_vectors, thumb_regions)
                dist = compare_phash(q_phash, thumb_phash)["distance"]
                if sim > best_sim:
                    best_sim = sim
                    best_dist = dist

            rounded_sim = round(best_sim, 4)
            is_visual_thumb_match = (
                rounded_sim >= THUMBNAIL_SIMILARITY_THRESHOLD
                or (best_dist is not None and best_dist < 15 and rounded_sim >= THUMBNAIL_PHASH_COMBINED_THRESHOLD)
            )
            if is_visual_thumb_match:
                verifications_by_id[vid] = {
                    "video_frames_accessible": False,
                    "candidate_frames_evaluated": 0,
                    "similarity_score": rounded_sim,
                    "phash_distance": best_dist,
                    "matching_timestamp": None,
                    "matching_frame_url": None,
                    "verification_status": STATUS_THUMBNAIL_ONLY,
                    "verification_note": (
                        "High visual similarity between uploaded image and video thumbnail; full video "
                        "frames are not accessible via YouTube Data API v3 for frame-by-frame verification."
                    ),
                }
            else:
                verifications_by_id[vid] = {
                    "video_frames_accessible": False,
                    "candidate_frames_evaluated": 0,
                    "similarity_score": rounded_sim,
                    "phash_distance": best_dist,
                    "matching_timestamp": None,
                    "matching_frame_url": None,
                    "verification_status": STATUS_NO_EVIDENCE,
                    "verification_note": (
                        f"Checked thumbnail visually against uploaded image ({rounded_sim:.1%} CLIP similarity); "
                        "did not visually match the uploaded image."
                    ),
                }

    for candidate in candidates:
        verification = verifications_by_id[candidate["video_id"]]

        sim_val = verification["similarity_score"] if verification["similarity_score"] is not None else 0.0
        phash_dist = verification["phash_distance"] if verification["phash_distance"] is not None else 64

        merged = {
            "id": candidate["video_id"],
            "video_id": candidate["video_id"],
            "title": candidate["title"],
            "channel_name": candidate["channel_name"],
            "channel_id": candidate.get("channel_id"),
            "channel_url": candidate.get("channel_url"),
            "published_at": candidate.get("published_at"),
            "thumbnail_url": candidate.get("thumbnail_url"),
            "url": candidate["video_url"],
            "video_url": candidate["video_url"],
            "source": "YouTube",
            "search_query": candidate["search_query"],
            "similarity": sim_val,
            "similarity_score": verification["similarity_score"],
            "phash_distance": phash_dist,
            "verification_status": verification["verification_status"],
            "matching_timestamp": verification["matching_timestamp"],
            "matching_frame_url": verification["matching_frame_url"],
            "candidate_frames_evaluated": verification["candidate_frames_evaluated"],
            "video_frames_accessible": verification["video_frames_accessible"],
            "verification_note": verification["verification_note"],
        }

        enriched_candidates.append(merged)
        if verification["verification_status"] in (
            STATUS_VERIFIED_FRAME,
            STATUS_POSSIBLE_FRAME,
            STATUS_THUMBNAIL_ONLY,
        ):
            threshold_matches.append(merged)

    enriched_candidates.sort(
        key=lambda x: (x["similarity_score"] if x["similarity_score"] is not None else -1.0),
        reverse=True,
    )
    threshold_matches.sort(key=lambda x: x["similarity"], reverse=True)

    return {
        "status": discovery["status"],
        "message": discovery["message"],
        "youtube_candidates": enriched_candidates,
        "matches": threshold_matches,
    }


def compare_youtube(
    query: str,
    query_embedding: list[float],
    query_phash: str,
    max_results: int = 5,
) -> list[dict]:
    """
    Backward-compatible helper wrapper for legacy single-frame callers.
    """
    result = compare_youtube_candidates(
        search_queries=[query] if query else [],
        query_frames=[{"embedding": query_embedding, "phash": query_phash}],
        max_results_per_query=max_results,
    )
    return result["matches"]
