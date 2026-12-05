"""
Local Folder Dataset Service

Stores and processes protected media assets directly in a local machine folder
(default: backend/protected_assets, configurable via LOCAL_DATASET_DIR) instead
of Cloud Firestore.

Supports both:
  1. Assets registered via the FrameLens UI (POST /dataset/add), persisted in
     <folder>/dataset_index.json.
  2. Raw image (.jpg, .jpeg, .png) and video (.mp4, .mov) files placed directly
     into the local folder, which are automatically processed for pHash and
     512-dim CLIP embeddings during folder sync.
"""

import json
import os
import threading
import uuid
from pathlib import Path
from dotenv import load_dotenv

from services.frame_extractor import extract_frames, extract_single_image
from services.phash_service import generate_phash
from services.clip_service import generate_region_embeddings

load_dotenv()

_LOCK = threading.Lock()
_CACHE: dict = {"dir": None, "signature": None, "items": None}
_INDEX_FILENAME = "dataset_index.json"
_ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png"}
_ALLOWED_VIDEO_EXTS = {".mp4", ".mov"}

_BACKEND_DIR = Path(__file__).resolve().parent.parent


def get_dataset_dir() -> Path:
    """Resolve and ensure the local protected-assets directory exists."""
    configured = os.getenv("LOCAL_DATASET_DIR", "").strip()
    if configured:
        path = Path(configured)
        if not path.is_absolute():
            # Resolve relative to project root (parent of backend) if backend/ prefix is used
            project_root = _BACKEND_DIR.parent
            path = (project_root / path).resolve()
    else:
        path = (_BACKEND_DIR / "protected_assets").resolve()

    path.mkdir(parents=True, exist_ok=True)
    return path


def _index_path(dataset_dir: Path) -> Path:
    return dataset_dir / _INDEX_FILENAME


def _read_index_unlocked(dataset_dir: Path) -> list[dict]:
    idx_file = _index_path(dataset_dir)
    if not idx_file.exists():
        return []
    try:
        with open(idx_file, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except Exception as e:
        print(f"[local_dataset] Failed reading index '{idx_file}': {e}")
        return []


def _write_index_unlocked(dataset_dir: Path, items: list[dict]) -> None:
    idx_file = _index_path(dataset_dir)
    tmp_file = dataset_dir / f"{_INDEX_FILENAME}.tmp"
    with open(tmp_file, "w", encoding="utf-8") as f:
        json.dump(items, f, indent=2)
    os.replace(tmp_file, idx_file)


def _process_local_media_file(file_path: Path) -> dict | None:
    """Extract pHash and CLIP embedding for an image/video file in the local folder."""
    ext = file_path.suffix.lower()
    try:
        if ext in _ALLOWED_IMAGE_EXTS:
            data = extract_single_image(str(file_path))
            img = data["image"]
        elif ext in _ALLOWED_VIDEO_EXTS:
            frames = extract_frames(str(file_path), interval_seconds=5, max_frames=3)
            if not frames:
                return None
            img = frames[0]["image"]
        else:
            return None

        phash = generate_phash(img)
        region_embs = generate_region_embeddings(img)
        embedding = region_embs[0]
        stat = file_path.stat()

        return {
            "id": f"local-{uuid.uuid5(uuid.NAMESPACE_URL, str(file_path.resolve())).hex[:12]}",
            "title": file_path.stem.replace("_", " ").replace("-", " ").strip() or file_path.name,
            "source": "Local Folder",
            "url": file_path.resolve().as_uri(),
            "phash": phash,
            "embedding": embedding,
            "region_embeddings": region_embs,
            "local_file": str(file_path.resolve()),
            "file_mtime": stat.st_mtime,
        }
    except Exception as e:
        print(f"[local_dataset] Error processing local file '{file_path}': {e}")
        return None


def _dir_signature(dataset_dir: Path) -> tuple:
    """Fast mtime snapshot of the folder + index file for zero-copy cache hits."""
    entries = []
    for entry in sorted(dataset_dir.iterdir()):
        if entry.is_file():
            ext = entry.suffix.lower()
            if entry.name == _INDEX_FILENAME or ext in _ALLOWED_IMAGE_EXTS or ext in _ALLOWED_VIDEO_EXTS:
                entries.append((entry.name, entry.stat().st_mtime_ns))
    return tuple(entries)


def sync_and_list_assets() -> list[dict]:
    """
    Synchronize raw media files present in the local protected-assets folder
    with dataset_index.json and return all protected assets.
    """
    dataset_dir = get_dataset_dir()

    with _LOCK:
        sig = _dir_signature(dataset_dir)
        if _CACHE["dir"] == str(dataset_dir) and _CACHE["signature"] == sig and _CACHE["items"] is not None:
            return list(_CACHE["items"])

        items = _read_index_unlocked(dataset_dir)
        changed = False

        # Keep UI-added records (no local_file) and local_file records whose files still exist
        existing_by_path: dict[str, dict] = {}
        kept_items: list[dict] = []
        for item in items:
            local_file = item.get("local_file")
            if local_file:
                if Path(local_file).is_file():
                    existing_by_path[str(Path(local_file).resolve())] = item
                    kept_items.append(item)
                else:
                    changed = True
            else:
                kept_items.append(item)

        # Scan local directory for any newly added or modified media files
        for entry in sorted(dataset_dir.iterdir()):
            if not entry.is_file():
                continue
            ext = entry.suffix.lower()
            if ext not in _ALLOWED_IMAGE_EXTS and ext not in _ALLOWED_VIDEO_EXTS:
                continue

            resolved = str(entry.resolve())
            mtime = entry.stat().st_mtime
            existing = existing_by_path.get(resolved)

            if existing and existing.get("file_mtime") == mtime and existing.get("region_embeddings"):
                continue

            processed = _process_local_media_file(entry)
            if processed:
                if existing:
                    kept_items = [
                        processed if x.get("local_file") == resolved else x
                        for x in kept_items
                    ]
                else:
                    kept_items.append(processed)
                changed = True

        if changed:
            _write_index_unlocked(dataset_dir, kept_items)

        _CACHE["dir"] = str(dataset_dir)
        _CACHE["signature"] = _dir_signature(dataset_dir)
        _CACHE["items"] = list(kept_items)
        return kept_items


def add_asset(item_dict: dict) -> dict:
    """Persist or upsert a DatasetItem into the local folder index."""
    dataset_dir = get_dataset_dir()

    with _LOCK:
        items = _read_index_unlocked(dataset_dir)
        item_id = str(item_dict["id"])
        updated = [x for x in items if str(x.get("id")) != item_id]
        updated.append(item_dict)
        _write_index_unlocked(dataset_dir, updated)
        _CACHE["items"] = None

    return {"status": "added", "id": item_id, "folder_path": str(dataset_dir)}


def delete_asset(item_id: str) -> dict | None:
    """
    Delete a protected asset by ID from the local folder index.
    If the record originated from a raw file inside the protected-assets
    folder, remove that file too so it is not re-indexed on next sync.
    """
    dataset_dir = get_dataset_dir()

    with _LOCK:
        items = _read_index_unlocked(dataset_dir)
        target = next((x for x in items if str(x.get("id")) == str(item_id)), None)
        if not target:
            return None

        remaining = [x for x in items if str(x.get("id")) != str(item_id)]
        _write_index_unlocked(dataset_dir, remaining)

        local_file = target.get("local_file")
        if local_file:
            file_path = Path(local_file)
            try:
                if file_path.is_file() and file_path.resolve().parent == dataset_dir.resolve():
                    file_path.unlink()
            except Exception as e:
                print(f"[local_dataset] Could not remove file '{file_path}': {e}")

        _CACHE["items"] = None

    return {"status": "deleted", "id": item_id}
