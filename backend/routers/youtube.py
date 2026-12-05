"""
YouTube Router

Provides endpoints for discovering and visually comparing content on YouTube
using image-derived search queries.
"""

import asyncio
import time
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from services.youtube_service import compare_youtube_candidates
from routers.compare import QueryFrame, MatchResult, DetectionReport

router = APIRouter()


class YoutubeCompareRequest(BaseModel):
    """Payload for the /youtube/compare endpoint."""
    query: str | None = None
    search_queries: list[str] | None = None
    query_frames: list[QueryFrame]


@router.post("/compare", response_model=DetectionReport)
async def compare_youtube_endpoint(request: YoutubeCompareRequest):
    """
    Discover YouTube videos from image-derived queries and compare available
    thumbnails or accessible video frames using pHash and CLIP.
    """
    start_time = time.perf_counter()

    if not request.query_frames:
        raise HTTPException(status_code=400, detail="query_frames must not be empty.")

    effective_queries: list[str] = []
    if request.search_queries:
        effective_queries = [q.strip() for q in request.search_queries if q and q.strip()]
    elif request.query and request.query.strip():
        effective_queries = [request.query.strip()]

    if not effective_queries:
        raise HTTPException(
            status_code=400,
            detail="search_queries or query must not be empty.",
        )

    frames_dicts = [
        {"phash": qf.phash, "embedding": qf.embedding}
        for qf in request.query_frames
    ]

    yt_report = await asyncio.to_thread(
        compare_youtube_candidates,
        search_queries=effective_queries,
        query_frames=frames_dicts,
        max_results_per_query=5,
    )

    match_results = [MatchResult(**m) for m in yt_report.get("matches", [])]
    candidate_results = [MatchResult(**c) for c in yt_report.get("youtube_candidates", [])]
    scan_time = round(time.perf_counter() - start_time, 4)

    return DetectionReport(
        matches=match_results,
        total_matches=len(match_results),
        scan_time_seconds=scan_time,
        search_queries=effective_queries,
        youtube_status=yt_report.get("status"),
        youtube_message=yt_report.get("message"),
        youtube_candidates=candidate_results,
    )
