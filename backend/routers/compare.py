"""
Compare Router

Implements the two-stage content matching pipeline:
  Stage 1 — pHash (perceptual hash) filtering for fast candidate narrowing.
  Stage 2 — CLIP embedding cosine similarity for precise ranking.

Runs Firestore protected-dataset matching and image-derived YouTube discovery
+ verification in parallel, returning a unified DetectionReport.
"""

import asyncio
import time
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from services.phash_service import batch_compare_phash
from services.clip_service import batch_compare_clip, max_region_similarity
from services.local_dataset_service import sync_and_list_assets
from services.youtube_service import compare_youtube_candidates, STATUS_VERIFIED_FRAME

router = APIRouter()


class QueryFrame(BaseModel):
    """A single frame from the user's uploaded content."""
    phash: str
    embedding: list[float]
    region_embeddings: list[list[float]] = Field(default_factory=list)


class DatasetItem(BaseModel):
    """A single item in the reference dataset to compare against."""
    id: str
    phash: str
    embedding: list[float]
    region_embeddings: list[list[float]] = Field(default_factory=list)
    source: str
    title: str
    url: str


class CompareRequest(BaseModel):
    """Payload for the /compare endpoint."""
    query_frames: list[QueryFrame]
    dataset: list[DatasetItem]


class MatchResult(BaseModel):
    """A single matched item from Firestore or YouTube."""
    id: str
    title: str
    url: str
    source: str
    similarity: float
    phash_distance: int
    video_id: str | None = None
    channel_name: str | None = None
    channel_id: str | None = None
    channel_url: str | None = None
    thumbnail_url: str | None = None
    video_url: str | None = None
    published_at: str | None = None
    search_query: str | None = None
    matched_source_owner: str | None = None
    matched_phash: str | None = None
    verification_status: str | None = None
    similarity_score: float | None = None
    matching_timestamp: float | None = None
    matching_frame_url: str | None = None
    candidate_frames_evaluated: int | None = None
    video_frames_accessible: bool | None = None
    verification_note: str | None = None


class DetectionReport(BaseModel):
    """Aggregated comparison results."""
    matches: list[MatchResult]
    total_matches: int
    scan_time_seconds: float
    image_description: str | None = None
    search_queries: list[str] = Field(default_factory=list)
    vision_source: str | None = None
    youtube_status: str | None = None
    youtube_message: str | None = None
    youtube_candidates: list[MatchResult] = Field(default_factory=list)


class UnifiedCompareRequest(BaseModel):
    """Payload for the /compare/unified endpoint."""
    query: str | None = None
    search_queries: list[str] | None = None
    image_description: str | None = None
    vision_source: str | None = None
    query_frames: list[QueryFrame]


def _run_two_stage_dataset_pipeline(
    query_frames: list[QueryFrame],
    dataset: list[DatasetItem],
    override_source: str | None = None,
) -> dict[str, dict]:
    """
    Two-stage visual dataset matching helper:
      Stage 1 — Fast pHash filtering (Hamming distance < 15).
      Stage 2 — CLIP cosine similarity (>= 0.85).
    Also evaluates full-dataset CLIP embeddings for cropped/transformed inputs
    whose pHash distance >= 15 so cropped protected assets are never missed.
    """
    dataset_phashes: list[str] = [item.phash for item in dataset]
    dataset_embeddings: list[list[float]] = [item.embedding for item in dataset]
    best_matches: dict[str, dict] = {}

    from services.phash_service import compare_phash

    for query_frame in query_frames:
        phash_candidates = batch_compare_phash(query_frame.phash, dataset_phashes)
        phash_dist_map: dict[int, int] = {
            c["index"]: c["distance"] for c in phash_candidates
        }

        # Stage 1 fast candidates
        candidate_indices: list[int] = [c["index"] for c in phash_candidates]
        candidate_embeddings: list[list[float]] = [
            dataset_embeddings[i] for i in candidate_indices
        ]
        clip_matches = (
            batch_compare_clip(query_frame.embedding, candidate_embeddings)
            if candidate_indices
            else []
        )

        matched_original_indices = set()
        for clip_match in clip_matches:
            original_idx = candidate_indices[clip_match["index"]]
            matched_original_indices.add(original_idx)
            dataset_item = dataset[original_idx]
            phash_dist = phash_dist_map[original_idx]
            similarity = clip_match["similarity"]

            existing = best_matches.get(dataset_item.id)
            if existing is None or similarity > existing["similarity"]:
                best_matches[dataset_item.id] = {
                    "id": dataset_item.id,
                    "title": dataset_item.title,
                    "url": dataset_item.url,
                    "source": override_source or dataset_item.source,
                    "matched_source_owner": dataset_item.source,
                    "matched_phash": dataset_item.phash,
                    "similarity": similarity,
                    "similarity_score": similarity,
                    "phash_distance": phash_dist,
                    "verification_status": STATUS_VERIFIED_FRAME,
                    "video_frames_accessible": True,
                    "verification_note": "Verified against local protected-assets dataset via two-stage pHash (<15) and CLIP (>=0.85) comparison.",
                }

        # Catch cropped / visually transformed protected assets via multi-region CLIP
        remaining_indices = [
            i for i in range(len(dataset)) if i not in matched_original_indices
        ]
        if remaining_indices:
            query_vectors = [query_frame.embedding, *query_frame.region_embeddings]
            for original_idx in remaining_indices:
                dataset_item = dataset[original_idx]
                has_regions = bool(dataset_item.region_embeddings)
                asset_vectors = [dataset_item.embedding, *dataset_item.region_embeddings]
                region_sim = round(max_region_similarity(query_vectors, asset_vectors), 6)
                required_threshold = 0.85 if has_regions else 0.80

                if region_sim < required_threshold:
                    continue

                phash_dist = compare_phash(query_frame.phash, dataset_item.phash)["distance"]
                existing = best_matches.get(dataset_item.id)
                if existing is None or region_sim > existing["similarity"]:
                    best_matches[dataset_item.id] = {
                        "id": dataset_item.id,
                        "title": dataset_item.title,
                        "url": dataset_item.url,
                        "source": override_source or dataset_item.source,
                        "matched_source_owner": dataset_item.source,
                        "matched_phash": dataset_item.phash,
                        "similarity": region_sim,
                        "similarity_score": region_sim,
                        "phash_distance": phash_dist,
                        "verification_status": STATUS_VERIFIED_FRAME,
                        "video_frames_accessible": True,
                        "verification_note": (
                            "Verified against local protected-assets dataset via multi-region CLIP "
                            "matching (robust to cropping, resizing, and filters)."
                        ),
                    }

    return best_matches


@router.post("/", response_model=DetectionReport)
async def compare_content(request: CompareRequest):
    """Compare uploaded query frames against a provided reference dataset."""
    start_time = time.perf_counter()

    if not request.query_frames:
        raise HTTPException(status_code=400, detail="query_frames must not be empty.")

    if not request.dataset:
        raise HTTPException(status_code=400, detail="dataset must not be empty.")

    best_matches = _run_two_stage_dataset_pipeline(request.query_frames, request.dataset)
    sorted_matches = sorted(
        best_matches.values(),
        key=lambda m: m["similarity"],
        reverse=True,
    )

    match_results = [MatchResult(**m) for m in sorted_matches]
    scan_time = round(time.perf_counter() - start_time, 4)

    return DetectionReport(
        matches=match_results,
        total_matches=len(match_results),
        scan_time_seconds=scan_time,
    )


class AutoCompareRequest(BaseModel):
    """Payload for /compare/auto — dataset is fetched from Firestore."""
    query_frames: list[QueryFrame]


@router.post("/auto", response_model=DetectionReport)
async def compare_auto(request: AutoCompareRequest):
    """Compare uploaded query frames against the local protected-assets folder."""
    start_time = time.perf_counter()

    if not request.query_frames:
        raise HTTPException(status_code=400, detail="query_frames must not be empty.")

    try:
        raw_items = await asyncio.to_thread(sync_and_list_assets)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to load local protected-assets folder: {e}",
        )

    if not raw_items:
        raise HTTPException(
            status_code=400,
            detail="Local protected-assets folder is empty. Add items via POST /dataset/add or place media files in backend/protected_assets.",
        )

    try:
        dataset = [DatasetItem(**item) for item in raw_items]
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Local dataset index contains malformed entries: {e}",
        )

    best_matches = _run_two_stage_dataset_pipeline(request.query_frames, dataset)
    sorted_matches = sorted(
        best_matches.values(),
        key=lambda m: m["similarity"],
        reverse=True,
    )

    match_results = [MatchResult(**m) for m in sorted_matches]
    scan_time = round(time.perf_counter() - start_time, 4)

    return DetectionReport(
        matches=match_results,
        total_matches=len(match_results),
        scan_time_seconds=scan_time,
    )


@router.post("/unified", response_model=DetectionReport)
async def compare_unified(request: UnifiedCompareRequest):
    """
    Unified comparison endpoint running Firestore dataset matching and
    image-derived YouTube discovery + verification in parallel.
    """
    start_time = time.perf_counter()

    if not request.query_frames:
        raise HTTPException(status_code=400, detail="query_frames must not be empty.")

    effective_queries: list[str] = []
    if request.search_queries:
        effective_queries = [q.strip() for q in request.search_queries if q and q.strip()]
    elif request.query and request.query.strip():
        effective_queries = [request.query.strip()]

    async def run_dataset_compare():
        try:
            raw_items = await asyncio.to_thread(sync_and_list_assets)
        except Exception as e:
            print(f"[unified] Local dataset error: {e}")
            return []

        if not raw_items:
            return []

        dataset = [DatasetItem(**item) for item in raw_items]
        best = _run_two_stage_dataset_pipeline(
            request.query_frames,
            dataset,
            override_source="Dataset",
        )
        return list(best.values())

    async def run_youtube_compare():
        frames_dicts = [
            {
                "phash": qf.phash,
                "embedding": qf.embedding,
                "region_embeddings": qf.region_embeddings,
            }
            for qf in request.query_frames
        ]
        return await asyncio.to_thread(
            compare_youtube_candidates,
            search_queries=effective_queries,
            query_frames=frames_dicts,
        )

    dataset_results, youtube_report = await asyncio.gather(
        run_dataset_compare(),
        run_youtube_compare(),
    )

    youtube_matches = youtube_report.get("matches", [])
    youtube_candidates_raw = youtube_report.get("youtube_candidates", [])

    combined: dict[str, dict] = {}
    for res in dataset_results + youtube_matches:
        item_id = res["id"]
        if item_id not in combined or res["similarity"] > combined[item_id]["similarity"]:
            combined[item_id] = res

    sorted_matches = sorted(
        combined.values(),
        key=lambda x: x["similarity"],
        reverse=True,
    )

    match_results = [MatchResult(**m) for m in sorted_matches]
    candidate_results = [MatchResult(**c) for c in youtube_candidates_raw]
    scan_time = round(time.perf_counter() - start_time, 4)

    return DetectionReport(
        matches=match_results,
        total_matches=len(match_results),
        scan_time_seconds=scan_time,
        image_description=request.image_description,
        search_queries=effective_queries,
        vision_source=request.vision_source,
        youtube_status=youtube_report.get("status"),
        youtube_message=youtube_report.get("message"),
        youtube_candidates=candidate_results,
    )
