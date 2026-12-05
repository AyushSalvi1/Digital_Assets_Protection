---
title: FrameLens Backend
emoji: 🛡️
colorFrom: red
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# FrameLens Backend

FastAPI backend for the FrameLens AI-powered digital asset protection system.

- **Pixel-first visual query extraction** via Gemini 2.5 Flash Vision with CLIP ViT-B/32 zero-shot fallback
- **Two-stage + 9-region matching** combining DCT perceptual hashing (`imagehash`) and batched 512-dim CLIP embeddings
- **Concurrent execution** with startup CLIP warm-up, parallel YouTube Data API v3 search, parallel thumbnail downloads, and `asyncio.gather` orchestration
- **Local Protected Assets Registry** (`backend/protected_assets/` / `LOCAL_DATASET_DIR`) with mtime snapshot caching
- **Legal Evidence PDF generation** via `fpdf2` (`POST /results/export-pdf`) including SHA-256 digests, YouTube channel attribution, upload dates, and AI risk analysis
