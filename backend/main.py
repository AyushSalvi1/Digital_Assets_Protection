from contextlib import asynccontextmanager
import threading
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routers import upload, compare, results, dataset, youtube
from services.clip_service import load_clip_model


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Warm up CLIP model in a background thread so /health is instant
    # while the first image scan runs with zero cold-load delay.
    threading.Thread(target=load_clip_model, daemon=True).start()
    yield


app = FastAPI(title="Digital Asset Protection System", lifespan=lifespan)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include Routers
app.include_router(upload.router, prefix="/upload", tags=["upload"])
app.include_router(compare.router, prefix="/compare", tags=["compare"])
app.include_router(results.router, prefix="/results", tags=["results"])
app.include_router(dataset.router, prefix="/dataset", tags=["dataset"])
app.include_router(youtube.router, prefix="/youtube", tags=["youtube"])


@app.get("/health")
async def health_check():
    return {"status": "ok"}
