import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Upload,
  CheckCircle2,
  FileVideo,
  FileImage,
  X,
  ScanSearch,
  Database,
  MonitorPlay,
  ShieldCheck,
  AlertCircle,
  ArrowRight,
  Clock,
  Layers,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import { useToast } from './context/useAppContext';
import AppShell from './components/AppShell';
import {
  API_BASE,
  appendScanHistory,
  formatBytes,
  generateMediaPreview,
  getScanHistory,
  loadScanMeta,
  saveScanMeta,
  saveScanPreview,
} from './utils/mediaHelpers';
import './upload.css';

const UploadPage = () => {
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [file, setFile] = useState(null);

  const localPreviewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  // Real scanning phase: 'idle' | 'uploading' | 'comparing'
  const [scanPhase, setScanPhase] = useState('idle');
  const [cleanReport, setCleanReport] = useState(null);
  const [error, setError] = useState('');

  // Real overview state
  const [datasetCount, setDatasetCount] = useState(null);
  const [datasetLoading, setDatasetLoading] = useState(true);
  const [scanHistory, setScanHistory] = useState(() => getScanHistory());
  const [latestMeta, setLatestMeta] = useState(() => loadScanMeta());

  const navigate = useNavigate();
  const { addToast } = useToast();
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);

  const isScanning = scanPhase !== 'idle';

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (!currentUser) {
        navigate('/login');
      } else {
        setUser(currentUser);
        setAuthChecking(false);
      }
    });
    return () => unsubscribe();
  }, [navigate]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const fetchDatasetStats = async () => {
      setDatasetLoading(true);
      try {
        const res = await fetch(`${API_BASE}/dataset/`);
        if (!res.ok) throw new Error('Dataset fetch failed');
        const data = await res.json();
        const items = Array.isArray(data) ? data : data.items || data.dataset || [];
        if (active) setDatasetCount(items.length);
      } catch {
        if (active) setDatasetCount(null);
      } finally {
        if (active) setDatasetLoading(false);
      }
    };
    fetchDatasetStats();
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!localPreviewUrl) return;
    return () => URL.revokeObjectURL(localPreviewUrl);
  }, [localPreviewUrl]);

  const processFile = (selectedFile) => {
    setError('');
    setCleanReport(null);
    if (!selectedFile) return;

    if (selectedFile.size > 100 * 1024 * 1024) {
      setError('File exceeds the 100 MB maximum size limit.');
      return;
    }

    const validTypes = ['video/mp4', 'video/quicktime', 'image/jpeg', 'image/png'];
    const ext = selectedFile.name.split('.').pop()?.toLowerCase();
    const validExts = ['mp4', 'mov', 'jpg', 'jpeg', 'png'];
    if (!validTypes.includes(selectedFile.type) && !validExts.includes(ext)) {
      setError('Unsupported file format. Please upload MP4, MOV, JPG, or PNG.');
      return;
    }

    setFile(selectedFile);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    if (!isScanning) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    if (!isScanning) setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    if (isScanning) return;
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleClearFile = () => {
    if (isScanning) return;
    setFile(null);
    setError('');
    setCleanReport(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleScan = async () => {
    if (!file || isScanning) return;
    setScanPhase('uploading');
    setError('');
    setCleanReport(null);

    try {
      const abortController = new AbortController();
      abortRef.current = abortController;

      const isVideo =
        file.type.startsWith('video/') ||
        ['mp4', 'mov'].includes(file.name.split('.').pop()?.toLowerCase());
      const uploadUrl = isVideo ? `${API_BASE}/upload/video` : `${API_BASE}/upload/image`;

      // Generate lightweight preview thumbnail in parallel for side-by-side results view
      const previewPromise = generateMediaPreview(file);

      const formData = new FormData();
      formData.append('file', file);

      const uploadRes = await fetch(uploadUrl, {
        method: 'POST',
        body: formData,
        signal: abortController.signal,
      });

      if (!uploadRes.ok) {
        const errBody = await uploadRes.json().catch(() => null);
        throw new Error(errBody?.detail || 'Media upload and feature extraction failed.');
      }

      const uploadData = await uploadRes.json();
      if (!uploadData.frames || uploadData.frames.length === 0) {
        throw new Error('No visual frames could be extracted from this file.');
      }

      // Transition to Stage 2: unified Firestore + YouTube comparison
      setScanPhase('comparing');

      const displayTitle = file.name.replace(/\.[^/.]+$/, '');
      localStorage.setItem('framelens_filename', displayTitle);
      localStorage.removeItem('framelens_overall_analysis');

      const searchQueries = Array.isArray(uploadData.search_queries)
        ? uploadData.search_queries
        : [];

      const compareRes = await fetch(`${API_BASE}/compare/unified`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          search_queries: searchQueries,
          image_description: uploadData.visual_description || null,
          vision_source: uploadData.vision_source || null,
          query_frames: uploadData.frames,
        }),
        signal: abortController.signal,
      });

      if (!compareRes.ok) {
        const errBody = await compareRes.json().catch(() => null);
        throw new Error(errBody?.detail || 'Unified comparison request failed.');
      }

      const compareData = await compareRes.json();
      const matches = Array.isArray(compareData.matches) ? compareData.matches : [];
      const youtubeCandidates = Array.isArray(compareData.youtube_candidates)
        ? compareData.youtube_candidates
        : [];
      const previewDataUrl = await previewPromise;
      saveScanPreview(previewDataUrl);

      const meta = {
        filename: displayTitle,
        originalFilename: file.name,
        fileType: uploadData.file_type || (isVideo ? 'video' : 'image'),
        fileSize: file.size,
        fileSha256: uploadData.file_sha256 || null,
        uploadedPhash: uploadData.frames?.[0]?.phash || null,
        frameCount: uploadData.frame_count || uploadData.frames.length,
        totalMatches: compareData.total_matches ?? matches.length,
        scanTimeSeconds: compareData.scan_time_seconds ?? null,
        datasetMatches: matches.filter((m) => m.source === 'Dataset').length,
        youtubeMatches: matches.filter((m) => m.source === 'YouTube').length,
        visualDescription:
          compareData.image_description || uploadData.visual_description || null,
        searchQueries:
          compareData.search_queries && compareData.search_queries.length > 0
            ? compareData.search_queries
            : searchQueries,
        detectedEntities: uploadData.detected_entities || [],
        detectedText: uploadData.detected_text || [],
        visionSource: compareData.vision_source || uploadData.vision_source || null,
        youtubeStatus: compareData.youtube_status || null,
        youtubeMessage: compareData.youtube_message || null,
        youtubeCheckedCount: youtubeCandidates.length,
        scannedAt: new Date().toISOString(),
      };

      saveScanMeta(meta);
      setLatestMeta(meta);
      localStorage.setItem('framelens_youtube_candidates', JSON.stringify(youtubeCandidates));

      const updatedHistory = appendScanHistory({
        id: `${Date.now()}`,
        filename: displayTitle,
        fileType: meta.fileType,
        frameCount: meta.frameCount,
        totalMatches: meta.totalMatches,
        scanTimeSeconds: meta.scanTimeSeconds,
        scannedAt: meta.scannedAt,
        highRiskCount: null,
        analyzed: false,
      });
      setScanHistory(updatedHistory);

      setScanPhase('idle');

      if (matches.length > 0) {
        localStorage.setItem('framelens_results', JSON.stringify(matches));
        addToast({
          title: `${matches.length} visual match${matches.length > 1 ? 'es' : ''} found`,
          message: 'Opening Detection Results and Propagation Map.',
          type: 'info',
        });
        navigate('/results');
      } else {
        localStorage.removeItem('framelens_results');
        setCleanReport(meta);
        addToast({
          title: 'Scan complete — no visual matches found',
          message:
            youtubeCandidates.length > 0
              ? `Checked ${youtubeCandidates.length} YouTube thumbnail(s) visually; none matched your image.`
              : 'No local protected assets or YouTube previews visually matched your image.',
          type: 'success',
        });
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        setScanPhase('idle');
        addToast({
          title: 'Scan cancelled',
          message: 'The active scan request was aborted.',
          type: 'info',
        });
        return;
      }
      console.error(err);
      setScanPhase('idle');
      setError(err.message || 'Scan failed. Verify the backend server is running and try again.');
    }
  };

  if (authChecking) {
    return (
      <div className="fl-auth-loading">
        <Loader2 size={24} className="fl-spin" color="var(--accent-primary)" />
      </div>
    );
  }

  const isVideoFile =
    file &&
    (file.type.startsWith('video/') ||
      ['mp4', 'mov'].includes(file.name.split('.').pop()?.toLowerCase()));

  const latestHighRisk = scanHistory[0]?.highRiskCount;

  return (
    <AppShell
      user={user}
      title="Scan & Monitoring Console"
      subtitle="Run two-stage pHash + CLIP scans across your local protected folder and YouTube"
      actions={
        <Link to="/dataset" className="fl-btn fl-btn-secondary fl-btn-sm">
          <Database size={15} />
          <span>Protected Assets</span>
        </Link>
      }
    >
      {/* Overview Cards — strictly derived from real data */}
      <section className="fl-kpi-grid fl-stagger-grid" aria-label="Operations overview">
        <div className="fl-card fl-kpi-card">
          <div className="fl-kpi-top">
            <span className="fl-kpi-label">Protected Assets</span>
            <span className="fl-kpi-icon"><Database size={16} /></span>
          </div>
          <div className="fl-kpi-value tabular-nums">
            {datasetLoading ? '—' : datasetCount !== null ? datasetCount : 'Unavailable'}
          </div>
          <div className="fl-kpi-foot">Indexed in local protected folder</div>
        </div>

        <div className="fl-card fl-kpi-card">
          <div className="fl-kpi-top">
            <span className="fl-kpi-label">Local Scan History</span>
            <span className="fl-kpi-icon"><ScanSearch size={16} /></span>
          </div>
          <div className="fl-kpi-value tabular-nums">{scanHistory.length}</div>
          <div className="fl-kpi-foot">Recorded in this browser</div>
        </div>

        <div className="fl-card fl-kpi-card">
          <div className="fl-kpi-top">
            <span className="fl-kpi-label">Last Scan Matches</span>
            <span className="fl-kpi-icon"><Layers size={16} /></span>
          </div>
          <div className="fl-kpi-value tabular-nums">
            {latestMeta ? latestMeta.totalMatches : '—'}
          </div>
          <div className="fl-kpi-foot">
            {latestMeta?.scanTimeSeconds != null
              ? `Completed in ${latestMeta.scanTimeSeconds}s`
              : 'Run a scan to inspect'}
          </div>
        </div>

        <div className="fl-card fl-kpi-card">
          <div className="fl-kpi-top">
            <span className="fl-kpi-label">High-Risk Findings</span>
            <span className="fl-kpi-icon"><ShieldCheck size={16} /></span>
          </div>
          <div className="fl-kpi-value tabular-nums">
            {latestHighRisk !== null && latestHighRisk !== undefined ? latestHighRisk : '—'}
          </div>
          <div className="fl-kpi-foot">
            {latestHighRisk !== null && latestHighRisk !== undefined
              ? 'From latest analyzed report'
              : 'Available after risk analysis'}
          </div>
        </div>
      </section>

      {/* Main Scanner Workspace */}
      <div className="fl-dashboard-grid">
        <section className="fl-card fl-scanner-card" aria-label="Media upload and scanner">
          <div className="fl-scanner-head">
            <div>
              <span className="fl-badge fl-badge-accent" style={{ marginBottom: '0.5rem' }}>
                UNIFIED DETECTION PIPELINE
              </span>
              <h2 className="fl-scanner-title">Scan media for unauthorized reuse</h2>
              <p className="fl-scanner-desc">
                Extracts frames, computes pHash + CLIP ViT-B/32 vectors, and checks Firestore and
                YouTube simultaneously.
              </p>
            </div>
          </div>

          {!cleanReport ? (
            <>
              <div
                className={`fl-dropzone ${isDragging ? 'dragging' : ''} ${file ? 'has-file' : ''} ${isScanning ? 'scanning' : ''}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => !isScanning && !file && fileInputRef.current?.click()}
                role="button"
                tabIndex={file || isScanning ? -1 : 0}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !isScanning && !file) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                aria-label="Drop image or video file here or press Enter to browse"
              >
                {!file ? (
                  <div className="fl-dropzone-empty">
                    <div className="fl-dropzone-icon-ring">
                      <Upload size={26} />
                    </div>
                    <h3 className="fl-dropzone-title">Drop media file here to scan</h3>
                    <p className="fl-dropzone-sub">
                      Supports <strong>MP4, MOV</strong> (5s frame interval) and{' '}
                      <strong>JPG, PNG</strong> up to 100 MB
                    </p>
                    <button
                      type="button"
                      className="fl-btn fl-btn-secondary fl-btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                    >
                      Browse Files
                    </button>
                  </div>
                ) : (
                  <div className="fl-selected-file-panel" onClick={(e) => e.stopPropagation()}>
                    <div className="fl-selected-preview">
                      {localPreviewUrl && !isVideoFile ? (
                        <img src={localPreviewUrl} alt={file.name} />
                      ) : localPreviewUrl && isVideoFile ? (
                        <video src={localPreviewUrl} muted playsInline />
                      ) : isVideoFile ? (
                        <FileVideo size={32} />
                      ) : (
                        <FileImage size={32} />
                      )}
                      {isScanning && <div className="fl-scan-beam" aria-hidden="true" />}
                    </div>

                    <div className="fl-selected-meta">
                      <div className="fl-selected-badges">
                        <span className="fl-badge fl-badge-accent">
                          {isVideoFile ? 'Video' : 'Image'}
                        </span>
                        <span className="fl-badge fl-badge-neutral tabular-nums">
                          {formatBytes(file.size)}
                        </span>
                      </div>
                      <div className="fl-selected-name" title={file.name}>
                        {file.name}
                      </div>
                      <div className="fl-selected-actions">
                        <button
                          type="button"
                          className="fl-btn fl-btn-primary"
                          onClick={handleScan}
                          disabled={isScanning}
                        >
                          {isScanning ? (
                            <>
                              <Loader2 size={16} className="fl-spin" />
                              <span>Scanning...</span>
                            </>
                          ) : (
                            <>
                              <ScanSearch size={16} />
                              <span>Start Unified Scan</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          className="fl-btn fl-btn-secondary"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isScanning}
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          className="fl-icon-btn"
                          onClick={handleClearFile}
                          disabled={isScanning}
                          aria-label="Remove selected file"
                          title="Remove file"
                        >
                          <X size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  accept=".mp4,.mov,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      processFile(e.target.files[0]);
                    }
                  }}
                />
              </div>

              {/* Real Stage-Based Progress */}
              {isScanning && (
                <div className="fl-scan-progress-panel" role="status" aria-live="polite">
                  <div className="fl-scan-progress-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
                      <Loader2 size={18} className="fl-spin" color="var(--accent-primary)" />
                      <strong>
                        {scanPhase === 'uploading'
                          ? 'Stage 1/2: Uploading media & extracting visual features...'
                          : 'Stage 2/2: Comparing against Firestore dataset & YouTube...'}
                      </strong>
                    </div>
                    <button
                      type="button"
                      className="fl-btn fl-btn-danger fl-btn-sm"
                      onClick={() => abortRef.current?.abort()}
                    >
                      Cancel Scan
                    </button>
                  </div>

                  <div className="fl-scan-stages">
                    <div className={`fl-scan-stage-step ${scanPhase === 'uploading' ? 'active' : 'done'}`}>
                      <span className="fl-stage-indicator" />
                      <div>
                        <div className="fl-stage-name">Media Upload, Vision &amp; Feature Extraction</div>
                        <div className="fl-stage-detail">
                          Normalizing image, generating pHash + 512-dim CLIP vector, and deriving visual search queries
                        </div>
                      </div>
                    </div>

                    <div className={`fl-scan-stage-step ${scanPhase === 'comparing' ? 'active' : ''}`}>
                      <span className="fl-stage-indicator" />
                      <div>
                        <div className="fl-stage-name">Parallel Unified Matching</div>
                        <div className="fl-stage-detail">
                          Firestore (pHash &lt; 15, CLIP &ge; 0.85) &amp; YouTube Data API v3 (&gt; 0.30)
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {error && (
                <div className="fl-inline-error" role="alert">
                  <AlertCircle size={17} style={{ flexShrink: 0 }} />
                  <span>{error}</span>
                </div>
              )}
            </>
          ) : (
            <div className="fl-clean-result" role="status">
              <div className="fl-clean-icon-wrap">
                <CheckCircle2 size={32} />
              </div>
              <h3>No visual matches detected</h3>
              <p>
                <strong>{cleanReport.originalFilename}</strong> ({cleanReport.frameCount} frame
                {cleanReport.frameCount === 1 ? '' : 's'}) was visually compared in{' '}
                <span className="mono">{cleanReport.scanTimeSeconds ?? '—'}s</span> against your
                local protected assets
                {cleanReport.youtubeCheckedCount > 0
                  ? ` and ${cleanReport.youtubeCheckedCount} YouTube candidate preview(s)`
                  : ''}
                — none exceeded visual similarity thresholds.
              </p>
              {cleanReport.visualDescription && (
                <div
                  style={{
                    maxWidth: 520,
                    padding: '0.75rem 1rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '0.8125rem',
                    color: 'var(--text-secondary)',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                    Analyzed Visual Content ({cleanReport.visionSource === 'gemini_vision' ? 'Gemini Vision' : 'CLIP Zero-Shot'})
                  </div>
                  <div>{cleanReport.visualDescription}</div>
                </div>
              )}
              <div className="fl-clean-actions">
                <button
                  type="button"
                  className="fl-btn fl-btn-primary"
                  onClick={() => {
                    setCleanReport(null);
                    setFile(null);
                  }}
                >
                  <RefreshCw size={15} />
                  <span>Scan Another File</span>
                </button>
                {cleanReport.youtubeCheckedCount > 0 && (
                  <button
                    type="button"
                    className="fl-btn fl-btn-secondary"
                    onClick={() => {
                      localStorage.setItem('framelens_results', JSON.stringify([]));
                      navigate('/results');
                    }}
                  >
                    <span>Inspect Checked YouTube Previews ({cleanReport.youtubeCheckedCount})</span>
                    <ArrowRight size={15} />
                  </button>
                )}
                <Link to="/dataset" className="fl-btn fl-btn-secondary">
                  <span>View Protected Assets</span>
                  <ArrowRight size={15} />
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* Side Column: Pipeline Reference & Recent Scans */}
        <aside className="fl-dashboard-side">
          <div className="fl-card fl-side-card">
            <h3 className="fl-side-title">Monitoring Targets</h3>
            <div className="fl-target-list">
              <div className="fl-target-item">
                <Database size={16} color="var(--dataset-color)" />
                <div>
                  <div className="fl-target-name">Firestore Protected Dataset</div>
                  <div className="fl-target-meta">pHash &lt; 15 · CLIP cosine &ge; 0.85</div>
                </div>
              </div>
              <div className="fl-target-item">
                <MonitorPlay size={16} color="var(--youtube-color)" />
                <div>
                  <div className="fl-target-name">YouTube Data API v3</div>
                  <div className="fl-target-meta">Live search · CLIP cosine &gt; 0.30</div>
                </div>
              </div>
            </div>
          </div>

          <div className="fl-card fl-side-card">
            <div className="fl-side-head">
              <h3 className="fl-side-title">Recent Scans</h3>
              {localStorage.getItem('framelens_results') && (
                <Link to="/results" className="fl-side-link">
                  Latest Report <ArrowRight size={13} />
                </Link>
              )}
            </div>

            {scanHistory.length === 0 ? (
              <div className="fl-side-empty">
                <Clock size={20} color="var(--text-muted)" />
                <p>No scans executed in this browser yet. Upload an image or video to begin.</p>
              </div>
            ) : (
              <ul className="fl-history-list">
                {scanHistory.slice(0, 5).map((item) => (
                  <li key={item.id} className="fl-history-item">
                    <div className="fl-history-top">
                      <span className="fl-history-name" title={item.filename}>
                        {item.filename}
                      </span>
                      <span
                        className={`fl-badge tabular-nums ${
                          item.totalMatches > 0 ? 'fl-badge-warning' : 'fl-badge-success'
                        }`}
                      >
                        {item.totalMatches} match{item.totalMatches === 1 ? '' : 'es'}
                      </span>
                    </div>
                    <div className="fl-history-meta mono">
                      <span>{item.fileType}</span>
                      <span>·</span>
                      <span>{item.frameCount}f</span>
                      {item.scanTimeSeconds != null && (
                        <>
                          <span>·</span>
                          <span>{item.scanTimeSeconds}s</span>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </AppShell>
  );
};

export default UploadPage;
