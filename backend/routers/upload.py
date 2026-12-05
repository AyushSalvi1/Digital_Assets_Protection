"""
Upload Router

Handles video and image uploads. For each uploaded file, frames are
extracted and normalized, perceptual hashes + CLIP embeddings are generated
per frame, and visual content identification produces image-derived search
queries (never derived from the filename).
"""

import asyncio
import hashlib
import os
import uuid
from fastapi import APIRouter, UploadFile, File, HTTPException
from PIL import UnidentifiedImageError
from pydantic import BaseModel, Field

from services.frame_extractor import extract_frames, extract_single_image
from services.phash_service import generate_phash
from services.clip_service import generate_embedding, generate_region_embeddings
from services.vision_service import analyze_image_content
from utils.file_handler import save_upload, cleanup_file

router = APIRouter()

UPLOAD_DIR = "tmp/uploads"

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mov"}
ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}


class FrameData(BaseModel):
    """Individual frame analysis result."""
    timestamp: float
    phash: str
    embedding: list[float]
    region_embeddings: list[list[float]] = Field(default_factory=list)


class UploadResponse(BaseModel):
    """Response returned after processing an uploaded file."""
    file_id: str
    file_type: str
    file_sha256: str | None = None
    frame_count: int
    frames: list[FrameData]
    visual_description: str | None = None
    search_queries: list[str] = Field(default_factory=list)
    detected_entities: list[str] = Field(default_factory=list)
    detected_text: list[str] = Field(default_factory=list)
    vision_source: str | None = None


def _compute_file_sha256(file_path: str) -> str:
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _get_extension(filename: str | None) -> str:
    if not filename:
        return ""
    return os.path.splitext(filename)[1].lower()


@router.post("/video", response_model=UploadResponse)
async def upload_video(file: UploadFile = File(...)):
    """
    Upload a video file (.mp4, .mov).

    Extracts normalized frames at 5-second intervals, computes pHash + CLIP
    embeddings per frame, and analyzes the representative keyframe visually.
    """
    ext = _get_extension(file.filename)
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid video format '{ext}'. Allowed: {', '.join(sorted(ALLOWED_VIDEO_EXTENSIONS))}",
        )

    file_path: str | None = None
    try:
        file_path = save_upload(file, UPLOAD_DIR)
        file_sha256 = _compute_file_sha256(file_path)
        raw_frames = extract_frames(file_path, interval_seconds=5)

        if not raw_frames:
            raise HTTPException(
                status_code=422,
                detail="Could not extract any frames from the uploaded video. The file may be corrupt.",
            )

        frame_results: list[FrameData] = []
        for frame in raw_frames:
            phash = generate_phash(frame["image"])
            region_embs = generate_region_embeddings(frame["image"])
            frame_results.append(
                FrameData(
                    timestamp=frame["timestamp"],
                    phash=phash,
                    embedding=region_embs[0],
                    region_embeddings=region_embs,
                )
            )

        # Derive visual identification from the actual representative frame pixels
        rep_index = min(len(raw_frames) // 2, len(raw_frames) - 1)
        vision_info = analyze_image_content(raw_frames[rep_index]["image"])

        return UploadResponse(
            file_id=uuid.uuid4().hex,
            file_type="video",
            file_sha256=file_sha256,
            frame_count=len(frame_results),
            frames=frame_results,
            visual_description=vision_info.get("visual_description"),
            search_queries=vision_info.get("search_queries", []),
            detected_entities=vision_info.get("detected_entities", []),
            detected_text=vision_info.get("detected_text", []),
            vision_source=vision_info.get("vision_source"),
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Video processing failed: {e}")
    finally:
        if file_path:
            cleanup_file(file_path)


@router.post("/image", response_model=UploadResponse)
async def upload_image(file: UploadFile = File(...)):
    """
    Upload a single image file (.jpg, .jpeg, .png).

    Decodes and normalizes the actual image bytes, generates pHash + CLIP
    embeddings, and extracts visual descriptions and search queries solely
    from the image pixels.
    """
    ext = _get_extension(file.filename)
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid image format '{ext}'. Allowed: {', '.join(sorted(ALLOWED_IMAGE_EXTENSIONS))}",
        )

    file_path: str | None = None
    try:
        file_path = save_upload(file, UPLOAD_DIR)
        file_sha256 = _compute_file_sha256(file_path)
        image_data = extract_single_image(file_path)
        normalized_img = image_data["image"]

        # Run local CLIP multi-region embedding + pHash concurrently with Gemini Vision
        def _extract_features():
            return generate_phash(normalized_img), generate_region_embeddings(normalized_img)

        vision_copy = normalized_img.copy()
        (phash, region_embs), vision_info = await asyncio.gather(
            asyncio.to_thread(_extract_features),
            asyncio.to_thread(analyze_image_content, vision_copy),
        )
        embedding = region_embs[0]

        return UploadResponse(
            file_id=uuid.uuid4().hex,
            file_type="image",
            file_sha256=file_sha256,
            frame_count=1,
            frames=[
                FrameData(
                    timestamp=0.0,
                    phash=phash,
                    embedding=embedding,
                    region_embeddings=region_embs,
                )
            ],
            visual_description=vision_info.get("visual_description"),
            search_queries=vision_info.get("search_queries", []),
            detected_entities=vision_info.get("detected_entities", []),
            detected_text=vision_info.get("detected_text", []),
            vision_source=vision_info.get("vision_source"),
        )

    except UnidentifiedImageError:
        raise HTTPException(
            status_code=400,
            detail="Uploaded file is not a valid readable image.",
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Image processing failed: {e}")
    finally:
        if file_path:
            cleanup_file(file_path)
