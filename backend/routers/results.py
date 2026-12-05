import asyncio
from fastapi import APIRouter
from fastapi.responses import Response
from pydantic import BaseModel, Field
from typing import Any, Dict, List

from services.gemini_service import analyze_match, generate_overall_analysis
from services.pdf_report_service import build_legal_evidence_pdf

router = APIRouter()


class AnalyzeRequest(BaseModel):
    original_title: str = "Uploaded Media"
    matches: List[Dict[str, Any]] = Field(default_factory=list)
    image_description: str | None = None
    search_queries: List[str] = Field(default_factory=list)
    youtube_candidates: List[Dict[str, Any]] = Field(default_factory=list)


class AnalyzeResponse(BaseModel):
    analyzed_matches: List[Dict[str, Any]]
    overall_analysis: Dict[str, Any] | None = None


class ExportPdfRequest(BaseModel):
    original_title: str = "Uploaded Media"
    user_email: str | None = None
    client_timestamp: str | None = None
    scan_meta: Dict[str, Any] = Field(default_factory=dict)
    matches: List[Dict[str, Any]] = Field(default_factory=list)
    youtube_candidates: List[Dict[str, Any]] = Field(default_factory=list)
    overall_analysis: Dict[str, Any] | None = None
    uploaded_preview_data_url: str | None = None


@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze_results(request: AnalyzeRequest) -> AnalyzeResponse:
    """
    Analyze detected matches and overall detection pipeline evidence in parallel
    using Gemini AI (or deterministic CLIP fallback when Gemini is unavailable).
    """
    async def _analyze_one(match: Dict[str, Any]) -> Dict[str, Any]:
        matched_title = str(match.get("matched_title", match.get("title", "Unknown")))
        similarity = float(match.get("similarity_score") or match.get("similarity") or 0.0)
        source = str(match.get("source", "Unknown"))
        verification_status = match.get("verification_status")
        matching_timestamp = match.get("matching_timestamp")

        gemini_analysis = await asyncio.to_thread(
            analyze_match,
            original_title=request.original_title,
            matched_title=matched_title,
            similarity=similarity,
            source=source,
            verification_status=verification_status,
            matching_timestamp=matching_timestamp,
            image_description=request.image_description,
        )
        return {**match, **gemini_analysis}

    match_tasks = [_analyze_one(m) for m in request.matches]
    overall_task = asyncio.to_thread(
        generate_overall_analysis,
        original_title=request.original_title,
        image_description=request.image_description,
        search_queries=request.search_queries,
        matches=request.matches,
        youtube_candidates=request.youtube_candidates,
    )

    if match_tasks:
        results = await asyncio.gather(*match_tasks, overall_task)
        analyzed = list(results[:-1])
        overall = results[-1]
    else:
        analyzed = []
        overall = await overall_task

    return AnalyzeResponse(
        analyzed_matches=analyzed,
        overall_analysis=overall,
    )


@router.post("/export-pdf")
async def export_evidence_pdf(request: ExportPdfRequest) -> Response:
    """
    Generate and return a timestamped legal evidence PDF containing original
    protected source verification, YouTube video titles, creator names,
    upload dates, watch URLs, similarity metrics, and risk assessment.
    """
    pdf_bytes, report_id, filename = build_legal_evidence_pdf(request.model_dump())
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-FrameLens-Report-Id": report_id,
        },
    )
