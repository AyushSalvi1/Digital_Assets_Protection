# FrameLens

> Enterprise AI-powered digital asset protection platform for sports organizations & media rightsholders — detects unauthorized visual reuse across protected local assets and live YouTube channels using pixel-first Vision AI, perceptual hashing (pHash), 9-region crop-invariant CLIP ViT-B/32 matching, Gemini 2.5 Flash risk triage, and downloadable legal evidence PDF reports.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-black?style=for-the-badge&logo=vercel)](https://digital-asset-protection-pi.vercel.app/)
[![Backend](https://img.shields.io/badge/Backend-Hugging%20Face%20Spaces-yellow?style=for-the-badge&logo=huggingface)](https://huggingface.co/spaces/Ayushcodes123/framelens-backend)
[![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

---

## Overview

FrameLens helps sports organizations, broadcasters, and content owners protect original images and video frames from unauthorized redistribution, re-encoding, cropping, filtering, and YouTube piracy.

Instead of relying on easily spoofed filenames or brittle exact-file hashes, a single scan analyzes the **actual image pixels**, cross-references your **local Protected Assets Registry** (`backend/protected_assets/`) and **live YouTube Data API v3 search results** in parallel, applies **Gemini 2.5 Flash** risk assessment, visualizes content spread via an interactive **React Flow propagation graph**, and exports a **timestamped legal PDF evidence report** suitable for takedown notices and legal review.

---

## Live Deployment

| Service | Platform | URL |
|---|---|---|
| Frontend | Vercel | `https://digital-asset-protection-pi.vercel.app/` |
| Backend API | Hugging Face Spaces (Docker) | `https://Ayushcodes123-framelens-backend.hf.space` |
| API Docs | FastAPI Swagger UI | `https://Ayushcodes123-framelens-backend.hf.space/docs` |

---

## Key Features

- **Pixel-First Visual Identification** — Uses **Gemini 2.5 Flash** multimodal vision (with automatic **CLIP ViT-B/32** zero-shot sports/media concept fallback) to inspect actual image pixels and generate search queries — never relying on uploaded filenames.
- **Two-Stage + 9-Region Crop-Invariant Matching** — Combines fast DCT perceptual hashing (**pHash**, Hamming distance `< 15`) with 512-dim L2-normalized **CLIP ViT-B/32** cosine similarity (`>= 0.85`). Automatically evaluates a **9-region multi-scale crop matrix** (full frame, 70%/50% center crops, four 65% overlapping quadrants, and 55% left/right split halves) in a single batched pass to catch tight crops, filters, watermarks, and split-screen YouTube thumbnails.
- **Honest Evidence Verification** — Clearly distinguishes verified asset/frame matches (`VERIFIED VISUAL MATCH`), thumbnail-only visual similarities (`THUMBNAIL SIMILARITY ONLY`), and clean/unverified candidates (`NO MATCHING EVIDENCE FOUND`) without misreporting.
- **Parallel Cross-Platform Scanning** — Runs local protected-asset matching and multi-query YouTube Data API v3 search + batched thumbnail scoring concurrently in `/compare/unified`.
- **Local Protected Assets Registry** — Automatically indexes and caches images/videos dropped into `backend/protected_assets/` (or `LOCAL_DATASET_DIR`) with mtime/snapshot caching (`0.91 ms` warm reads), requiring no external database credentials.
- **Legal Evidence & Proof PDF Export** — Generates court-ready, timestamped PDF evidence bundles (`POST /results/export-pdf` via `fpdf2`) containing unique Report ID (`FL-EVD-...`), client local & UTC timestamps, uploaded **SHA-256** digest, pHash, verified original owner metadata, infringing **YouTube video titles, creator/channel names, Channel IDs, upload dates, direct watch URLs**, visual previews, and Gemini legal recommendations.
- **Interactive Propagation Graph** — React Flow (`@xyflow/react`) map visualizing how protected originals connect to detected sources and risk levels.
- **Enterprise SaaS Interface** — Responsive React 19 UI with Dark & Light theme design tokens, animated visual scan beam, `useDeferredValue` non-blocking search filtering, idle route prefetching, and Firebase Authentication.

---

## Tech Stack

### Backend
| Technology | Purpose |
|---|---|
| Python 3.12, FastAPI, Uvicorn | Async API server with startup CLIP warm-up (`lifespan`) |
| CLIP ViT-B/32 (`transformers` + `PyTorch`) | 512-dim embeddings & batched 9-region inference |
| `imagehash` + Pillow | EXIF normalization, multi-scale crops & DCT pHash |
| OpenCV (`opencv-python-headless`) | Key-frame sampling for uploaded videos |
| Google Gemini 2.5 Flash | Multimodal visual query generation & infringement triage |
| YouTube Data API v3 | Parallel video discovery, creator/channel ID & upload date attribution |
| `fpdf2` | Legal evidence & takedown proof PDF generator |
| Local Asset Folder (`backend/protected_assets/`) | Zero-dependency protected asset vault with mtime cache |

### Frontend
| Technology | Purpose |
|---|---|
| React 19, Vite 8 | Concurrent UI, manual vendor chunking & idle route prefetching |
| React Router 7 | Client-side routing (`/`, `/login`, `/dashboard`, `/results`, `/dataset`) |
| Vanilla CSS Design Tokens | Enterprise Dark/Light theming + CSS `content-visibility: auto` |
| Firebase JS SDK | User authentication (Email/Password) |
| React Flow (`@xyflow/react`) | Interactive propagation graph visualization |
| Lucide React | Crisp security & analytics iconography |

---

## Detection & Verification Pipeline

```
User uploads image or video
        ↓
Ingest & Parallel Feature Extraction (/upload/image | /upload/video)
  ├── Compute file SHA-256 fingerprint + normalize EXIF/RGB
  ├── Extract pHash + 9-region CLIP ViT-B/32 embeddings
  └── Identify visual subject & queries via Gemini 2.5 Flash Vision (or CLIP zero-shot)
        ↓
Concurrent Dual-Target Scan (/compare/unified)
  ├── Local Protected Assets Registry (mtime-cached)
  │     ├── Stage 1: pHash Hamming distance < 15
  │     ├── Stage 2: Global CLIP cosine >= 0.85
  │     └── Stage 2B: 9-region crop-invariant CLIP matrix >= 0.85
  └── YouTube Data API v3 Discovery
        ├── Parallel search across image-derived visual queries
        ├── Parallel thumbnail downloads
        └── Single-batch CLIP forward pass across all candidate regions
        ↓
Concurrent Gemini 2.5 Flash Risk Triage (/results/analyze)
  ├── Modification classification (crop, filter, split-screen, exact reuse)
  ├── Risk level & factual legal reasoning
  └── Overall enforcement action plan
        ↓
Results Console + React Flow Propagation Graph + Legal Evidence PDF (/results/export-pdf)
```

---

## Performance Engineering

FrameLens is tuned for fast interactive scans and zero UI blocking:
- **Background CLIP Warm-Up**: `main.py` preloads `openai/clip-vit-base-patch32` on startup in a daemon thread so `/health` responds immediately without cold-start stalls.
- **Batched Inference & Thread Pools**: Multi-query YouTube searches and thumbnail downloads execute in parallel via `ThreadPoolExecutor`, followed by a single batched PyTorch CLIP pass across all thumbnail crop regions.
- **Concurrent Endpoints**: `/upload/image` executes CLIP + Gemini Vision concurrently via `asyncio.gather`; `/results/analyze` dispatches all per-match and overall Gemini calls concurrently.
- **Cached Registry**: `local_dataset_service.py` caches folder scans by directory signature + mtime and invalidates on asset add/delete.
- **Frontend Tuning**: Vite 8 `manualChunks` (`react-vendor`, `firebase-vendor`, `xyflow-vendor`), idle-time lazy route prefetching, React 19 `useDeferredValue` search filtering, and CSS `content-visibility: auto`.

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Health check (`{"status": "ok"}`) |
| `POST` | `/upload/image` | Process image (SHA-256, pHash, 9-region CLIP, Gemini Vision queries) |
| `POST` | `/upload/video` | Extract key frames via OpenCV + compute hashes & embeddings |
| `POST` | `/compare/unified` | Concurrent local-dataset + YouTube scan (primary detection endpoint) |
| `POST` | `/compare/` | Compare query frames against a custom provided dataset payload |
| `POST` | `/compare/auto` | Compare query frames against the local `protected_assets` folder only |
| `POST` | `/youtube/compare` | Compare query frames against live YouTube search candidates only |
| `POST` | `/results/analyze` | Run concurrent Gemini 2.5 Flash risk analysis & overall summary |
| `POST` | `/results/export-pdf` | Generate downloadable timestamped Legal Evidence PDF report |
| `GET` | `/dataset/` | Sync `protected_assets` folder & list all registered protected assets |
| `POST` | `/dataset/add` | Register a new protected asset in the local registry |
| `DELETE` | `/dataset/{item_id}` | Remove a protected asset from the local registry |

---

## Running Locally

### Prerequisites
- Python 3.10+ (tested with Python 3.12)
- Node.js 18+ (tested with Node.js 26)
- Google Gemini API key (`GEMINI_API_KEY`)
- YouTube Data API v3 key (`YOUTUBE_API_KEY`)

### Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```
API available at `http://127.0.0.1:8000` — interactive Swagger docs at `http://127.0.0.1:8000/docs`.

### Frontend
```bash
cd frontend
npm install
npm run dev
```
App available at `http://localhost:5173`.

### Environment Variables

Create `backend/.env`:

```env
GEMINI_API_KEY=your_gemini_api_key
YOUTUBE_API_KEY=your_youtube_api_key
# Optional: override local protected assets storage directory (defaults to backend/protected_assets)
LOCAL_DATASET_DIR=./protected_assets
```

Create `frontend/.env`:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

> Never commit `.env` files or credential JSON files to version control.

---

## Application Pages

| Route | Page |
|---|---|
| `/` | Marketing landing page & interactive product preview |
| `/login` | Firebase Authentication sign-in / registration |
| `/dashboard` | Scan & Monitoring Console — upload image/video & trigger scans |
| `/results` | Detection results, legal proof metadata, PDF export & React Flow propagation graph |
| `/dataset` | Protected Asset Registry — sync, inspect, add, and delete local protected assets |

---

## Project Presentation

A 12-slide widescreen presentation covering problem statement, architecture, 9-region computer vision pipeline, performance benchmarks, legal PDF workflow, and roadmap is included at [`FrameLens_Project_Presentation.pptx`](FrameLens_Project_Presentation.pptx).

---

## License

This project is licensed under the MIT License.
"# Digital_Assets_Protection" 
"# Digital_Assets_Protection" 
