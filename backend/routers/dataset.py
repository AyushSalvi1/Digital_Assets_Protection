"""
Dataset Router

Manages protected media assets stored in the local machine folder
(backend/protected_assets or LOCAL_DATASET_DIR).

Endpoints
---------
POST   /dataset/add       — persist a new DatasetItem to local folder index
GET    /dataset/          — sync local folder media files & return all items
DELETE /dataset/{item_id} — remove a single item by ID
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from services.local_dataset_service import (
    add_asset,
    delete_asset,
    get_dataset_dir,
    sync_and_list_assets,
)

router = APIRouter()


class DatasetItem(BaseModel):
    """A single indexed media asset."""
    id: str
    title: str
    url: str
    source: str
    phash: str
    embedding: list[float]
    region_embeddings: list[list[float]] = Field(default_factory=list)


@router.post("/add", status_code=201)
async def add_dataset_item(item: DatasetItem) -> dict:
    """Persist a new DatasetItem into the local protected-assets folder index."""
    try:
        return add_asset(item.model_dump())
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to add dataset item: {e}")


@router.get("/")
async def get_dataset() -> dict:
    """Sync local folder media files and return all protected assets."""
    try:
        items = sync_and_list_assets()
        return {
            "dataset": items,
            "folder_path": str(get_dataset_dir()),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read local dataset folder: {e}")


@router.delete("/{item_id}")
async def delete_dataset_item(item_id: str) -> dict:
    """Delete a single asset from the local protected-assets folder by ID."""
    try:
        result = delete_asset(item_id)
        if result is None:
            raise HTTPException(
                status_code=404,
                detail=f"Dataset item '{item_id}' not found.",
            )
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete dataset item: {e}")
