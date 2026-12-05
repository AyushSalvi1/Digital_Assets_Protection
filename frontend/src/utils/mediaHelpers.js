/**
 * Lightweight browser-side helpers for FrameLens media previews and scan history.
 * Strictly records only real scans initiated and completed by the user in this browser.
 */

export const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

const HISTORY_KEY = 'framelens_scan_history';
const PREVIEW_KEY = 'framelens_preview_data';
const META_KEY = 'framelens_scan_meta';

/**
 * Generate a compact JPEG data URL thumbnail from an image or video File
 * so the Results page can display the user's uploaded media side-by-side.
 */
export async function generateMediaPreview(file) {
  if (!file) return null;

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);

    if (file.type.startsWith('image/')) {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 480;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          URL.revokeObjectURL(objectUrl);
          resolve(dataUrl);
        } catch {
          URL.revokeObjectURL(objectUrl);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      };
      img.src = objectUrl;
      return;
    }

    if (file.type.startsWith('video/')) {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;

      const cleanup = () => URL.revokeObjectURL(objectUrl);

      video.onloadeddata = () => {
        try {
          video.currentTime = Math.min(0.5, video.duration || 0);
        } catch {
          cleanup();
          resolve(null);
        }
      };

      video.onseeked = () => {
        try {
          const maxDim = 480;
          const w = video.videoWidth || 320;
          const h = video.videoHeight || 180;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          cleanup();
          resolve(dataUrl);
        } catch {
          cleanup();
          resolve(null);
        }
      };

      video.onerror = () => {
        cleanup();
        resolve(null);
      };

      video.src = objectUrl;
      return;
    }

    URL.revokeObjectURL(objectUrl);
    resolve(null);
  });
}

export function saveScanPreview(dataUrl) {
  try {
    if (dataUrl) {
      sessionStorage.setItem(PREVIEW_KEY, dataUrl);
    } else {
      sessionStorage.removeItem(PREVIEW_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadScanPreview() {
  try {
    return sessionStorage.getItem(PREVIEW_KEY);
  } catch {
    return null;
  }
}

export function saveScanMeta(meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage errors
  }
}

export function loadScanMeta() {
  try {
    const raw = localStorage.getItem(META_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getScanHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendScanHistory(entry) {
  try {
    const current = getScanHistory();
    const updated = [entry, ...current].slice(0, 10);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

export function updateLatestScanHistoryRisk(matches) {
  try {
    const current = getScanHistory();
    if (!current.length) return;
    const highRiskCount = matches.filter(
      (m) => (m.risk_level || '').toLowerCase() === 'high'
    ).length;
    current[0] = {
      ...current[0],
      highRiskCount,
      analyzed: true,
    };
    localStorage.setItem(HISTORY_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

export function isFallbackAnalysis(match) {
  if (!match) return false;
  const rec = (match.recommendation || '').toLowerCase();
  return rec.includes('fallback mode') || rec.includes('clip similarity matching (fallback');
}

export function getMatchThumbnailUrl(match) {
  if (!match) return null;
  if (match.thumbnail_url) return match.thumbnail_url;
  if ((match.source || '').toLowerCase() === 'youtube' && match.id) {
    return `https://i.ytimg.com/vi/${match.id}/hqdefault.jpg`;
  }
  return null;
}

export function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
