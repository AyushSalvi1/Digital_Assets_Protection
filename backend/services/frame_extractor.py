"""
Frame Extractor Service

Extracts frames from video files at configurable intervals using OpenCV,
loads single images using PIL with EXIF orientation correction and RGB
normalization, and returns standardized frame dictionaries.
"""

import cv2
from PIL import Image, ImageOps

MAX_NORMALIZED_DIM = 1280


def normalize_image(image: Image.Image, max_dim: int = MAX_NORMALIZED_DIM) -> Image.Image:
    """
    Normalize a PIL Image for consistent pHash, CLIP, and vision analysis:
      1. Apply EXIF orientation transposition so rotated photos are upright.
      2. Composite alpha/palette transparency onto a dark/neutral canvas and convert to RGB.
      3. Downscale oversized dimensions proportionally while preserving aspect ratio.
    """
    image = ImageOps.exif_transpose(image)

    if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
        rgba = image.convert("RGBA")
        background = Image.new("RGB", rgba.size, (18, 24, 38))
        background.paste(rgba, mask=rgba.split()[3])
        image = background
    elif image.mode != "RGB":
        image = image.convert("RGB")

    width, height = image.size
    longest = max(width, height)
    if longest > max_dim and longest > 0:
        scale = max_dim / float(longest)
        new_size = (max(1, int(round(width * scale))), max(1, int(round(height * scale))))
        image = image.resize(new_size, Image.Resampling.LANCZOS)

    return image


def extract_frames(
    video_path: str,
    interval_seconds: int = 5,
    max_frames: int | None = None,
) -> list[dict]:
    """
    Extract frames from a video file at regular time intervals.

    Uses OpenCV to read the video and captures one frame every
    `interval_seconds` seconds. Each extracted frame is converted
    from OpenCV's BGR format to a normalized RGB PIL Image.
    """
    frames: list[dict] = []

    try:
        cap = cv2.VideoCapture(video_path)

        if not cap.isOpened():
            print(f"[frame_extractor] Error: Cannot open video file: {video_path}")
            return frames

        fps: float = cap.get(cv2.CAP_PROP_FPS)
        total_frame_count: int = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

        if fps <= 0:
            print(f"[frame_extractor] Error: Invalid FPS ({fps}) for video: {video_path}")
            cap.release()
            return frames

        frame_interval: int = int(fps * interval_seconds)
        if frame_interval <= 0:
            frame_interval = 1

        frame_index: int = 0
        current_frame_number: int = 0

        while current_frame_number < total_frame_count:
            if max_frames is not None and len(frames) >= max_frames:
                break

            cap.set(cv2.CAP_PROP_POS_FRAMES, current_frame_number)
            ret, frame = cap.read()

            if not ret:
                current_frame_number += frame_interval
                continue

            frame_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            pil_image = normalize_image(Image.fromarray(frame_rgb))
            timestamp: float = round(current_frame_number / fps, 3)

            frames.append({
                "frame_index": frame_index,
                "timestamp": timestamp,
                "image": pil_image,
            })

            frame_index += 1
            current_frame_number += frame_interval

        cap.release()

    except cv2.error as e:
        print(f"[frame_extractor] OpenCV error processing '{video_path}': {e}")
    except Exception as e:
        print(f"[frame_extractor] Unexpected error processing '{video_path}': {e}")

    return frames


def extract_single_image(image_path: str) -> dict:
    """
    Load and normalize a single image file and return it in the same dict
    format used by extract_frames.
    """
    try:
        with Image.open(image_path) as raw_image:
            raw_image.load()
            normalized = normalize_image(raw_image)

        return {
            "frame_index": 0,
            "timestamp": 0.0,
            "image": normalized,
        }
    except FileNotFoundError:
        print(f"[frame_extractor] Error: Image file not found: {image_path}")
        raise
    except Exception as e:
        print(f"[frame_extractor] Error loading image '{image_path}': {e}")
        raise
