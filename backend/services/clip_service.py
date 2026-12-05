"""
CLIP Embedding & Zero-Shot Visual Classification Service

Provides image embedding generation, batched multi-region crop embeddings,
cosine similarity comparison, and zero-shot image-to-concept matching using
OpenAI's CLIP (ViT-B/32) model via HuggingFace Transformers.
"""

import numpy as np
from PIL import Image
from transformers import CLIPProcessor, CLIPModel

_model: CLIPModel | None = None
_processor: CLIPProcessor | None = None

_MODEL_ID: str = "openai/clip-vit-base-patch32"

# Minimum cosine similarity to consider two dataset images a match
SIMILARITY_THRESHOLD: float = 0.85


def load_clip_model() -> tuple:
    """Load the CLIP model and processor onto CPU, caching them globally."""
    global _model, _processor

    if _model is None or _processor is None:
        print(f"[clip_service] Loading CLIP model '{_MODEL_ID}' on CPU …")
        _model = CLIPModel.from_pretrained(_MODEL_ID)
        _processor = CLIPProcessor.from_pretrained(_MODEL_ID)
        _model.eval()
        print("[clip_service] CLIP model loaded successfully.")

    return _model, _processor


def _extract_tensor_matrix(outputs) -> np.ndarray:
    """Return 2D float32 numpy matrix (N, D) across transformers versions."""
    if hasattr(outputs, "pooler_output") and outputs.pooler_output is not None:
        tensor = outputs.pooler_output
    elif hasattr(outputs, "image_embeds") and outputs.image_embeds is not None:
        tensor = outputs.image_embeds
    else:
        tensor = outputs
    arr = tensor.detach().cpu().numpy().astype(np.float32)
    if arr.ndim == 1:
        arr = arr[np.newaxis, :]
    return arr


def generate_embeddings_batch(images: list[Image.Image]) -> list[list[float]]:
    """Generate L2-normalized CLIP embeddings for a batch of PIL Images."""
    if not images:
        return []

    model, processor = load_clip_model()
    rgb_images = [img.convert("RGB") if img.mode != "RGB" else img for img in images]
    inputs = processor(images=rgb_images, return_tensors="pt")

    import torch
    with torch.no_grad():
        outputs = model.get_image_features(**inputs)

    matrix = _extract_tensor_matrix(outputs)
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms = np.where(norms > 0, norms, 1.0)
    normalized = matrix / norms
    return normalized.tolist()


def generate_embedding(image: Image.Image) -> list[float]:
    """Generate an L2-normalised 512-dim CLIP image embedding for a PIL Image."""
    return generate_embeddings_batch([image])[0]


def extract_image_regions(image: Image.Image) -> list[Image.Image]:
    """
    Generate overlapping multi-scale crops for crop-invariant matching:
      0: full image
      1: center 70%
      2: center 50%
      3..6: 4 overlapping 65% quadrants (top-left, top-right, bottom-left, bottom-right)
      7..8: left half and right half (common in split YouTube thumbnails)
    """
    rgb = image.convert("RGB") if image.mode != "RGB" else image
    w, h = rgb.size
    if w < 16 or h < 16:
        return [rgb]

    boxes = [
        (0, 0, w, h),
        (int(w * 0.15), int(h * 0.15), int(w * 0.85), int(h * 0.85)),
        (int(w * 0.25), int(h * 0.25), int(w * 0.75), int(h * 0.75)),
        (0, 0, int(w * 0.65), int(h * 0.65)),
        (int(w * 0.35), 0, w, int(h * 0.65)),
        (0, int(h * 0.35), int(w * 0.65), h),
        (int(w * 0.35), int(h * 0.35), w, h),
        (0, 0, int(w * 0.55), h),
        (int(w * 0.45), 0, w, h),
    ]
    return [rgb.crop(b) for b in boxes]


def generate_region_embeddings(image: Image.Image) -> list[list[float]]:
    """
    Generate L2-normalized CLIP embeddings for all multi-scale regions in a
    single batched forward pass. Index 0 is always the full image embedding.
    """
    regions = extract_image_regions(image)
    return generate_embeddings_batch(regions)


def score_text_prompts(image: Image.Image, prompts: list[str]) -> list[dict]:
    """
    Score an image against candidate text descriptions using CLIP's shared
    vision-language embedding space (zero-shot image classification).
    """
    if not prompts:
        return []

    model, processor = load_clip_model()
    rgb = image.convert("RGB") if image.mode != "RGB" else image
    inputs = processor(text=prompts, images=rgb, return_tensors="pt", padding=True)

    import torch
    with torch.no_grad():
        outputs = model(**inputs)
        probs = outputs.logits_per_image.softmax(dim=1).squeeze(0).detach().cpu().numpy()

    results = [
        {"prompt": prompt, "probability": float(prob)}
        for prompt, prob in zip(prompts, probs)
    ]
    results.sort(key=lambda item: item["probability"], reverse=True)
    return results


def cosine_similarity(emb1: list[float], emb2: list[float]) -> float:
    """Compute the cosine similarity between two embedding vectors in [0, 1]."""
    a = np.array(emb1, dtype=np.float32)
    b = np.array(emb2, dtype=np.float32)

    norm_a = float(np.linalg.norm(a))
    norm_b = float(np.linalg.norm(b))

    if norm_a == 0 or norm_b == 0:
        return 0.0

    similarity = float(np.dot(a, b) / (norm_a * norm_b))
    return max(0.0, min(1.0, similarity))


def max_region_similarity(
    query_vectors: list[list[float]],
    candidate_vectors: list[list[float]],
) -> float:
    """
    Compute maximum pairwise cosine similarity between two sets of normalized
    region embeddings in one vectorized matrix multiply.
    """
    if not query_vectors or not candidate_vectors:
        return 0.0

    q = np.array(query_vectors, dtype=np.float32)
    c = np.array(candidate_vectors, dtype=np.float32)

    q_norms = np.linalg.norm(q, axis=1, keepdims=True)
    c_norms = np.linalg.norm(c, axis=1, keepdims=True)
    q = q / np.where(q_norms > 0, q_norms, 1.0)
    c = c / np.where(c_norms > 0, c_norms, 1.0)

    sim_matrix = np.dot(q, c.T)
    best = float(np.max(sim_matrix))
    return max(0.0, min(1.0, best))


def batch_compare_clip(
    query_embedding: list[float],
    embedding_list: list[list[float]],
    threshold: float = SIMILARITY_THRESHOLD,
) -> list[dict]:
    """Compare a query embedding against candidate embeddings above threshold."""
    query = np.array(query_embedding, dtype=np.float32)
    norm_q = float(np.linalg.norm(query))

    if norm_q == 0:
        return []

    matches: list[dict] = []

    for idx, candidate in enumerate(embedding_list):
        cand = np.array(candidate, dtype=np.float32)
        norm_c = float(np.linalg.norm(cand))

        if norm_c == 0:
            continue

        sim = float(np.dot(query, cand) / (norm_q * norm_c))
        sim = max(0.0, min(1.0, sim))

        if sim > threshold:
            matches.append({
                "index": idx,
                "similarity": round(sim, 6),
            })

    matches.sort(key=lambda m: m["similarity"], reverse=True)
    return matches
