import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  ExternalLink,
  Search,
  RotateCcw,
  Loader2,
  Cpu,
  AlertTriangle,
  Database,
  MonitorPlay,
  Columns2,
  X,
  FileImage,
  ScanSearch,
  Info,
  Clock,
  Eye,
  ShieldAlert,
  Calendar,
  User as UserIcon,
  FileDown,
  Scale,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import { useToast } from './context/useAppContext';
import AppShell from './components/AppShell';
import PropagationGraph from './PropagationGraph';
import {
  RiskBadge,
  ConfidenceBadge,
  SourceBadge,
  VerificationBadge,
} from './components/StatusBadge';
import {
  API_BASE,
  getMatchThumbnailUrl,
  isFallbackAnalysis,
  loadScanMeta,
  loadScanPreview,
  updateLatestScanHistoryRisk,
} from './utils/mediaHelpers';
import './results.css';

const buildYoutubeWatchUrl = (candidate) => {
  const baseUrl =
    candidate.video_url ||
    candidate.url ||
    (candidate.video_id ? `https://www.youtube.com/watch?v=${candidate.video_id}` : null);
  if (!baseUrl) return null;
  if (candidate.matching_timestamp != null && Number(candidate.matching_timestamp) > 0) {
    const sep = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${sep}t=${Math.floor(Number(candidate.matching_timestamp))}s`;
  }
  return baseUrl;
};

const formatPublishedDate = (iso) => {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
};

const ResultsPage = () => {
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [matches, setMatches] = useState(() => {
    try {
      const storedResults = localStorage.getItem('framelens_results');
      if (!storedResults) return [];
      const parsed = JSON.parse(storedResults);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [youtubeCandidates] = useState(() => {
    try {
      const raw = localStorage.getItem('framelens_youtube_candidates');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [overallAnalysis, setOverallAnalysis] = useState(() => {
    try {
      const raw = localStorage.getItem('framelens_overall_analysis');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [analyzeError, setAnalyzeError] = useState('');

  const analysisComplete = useMemo(
    () =>
      Boolean(overallAnalysis) ||
      matches.some((m) => m.risk_level && m.modification_type),
    [matches, overallAnalysis]
  );

  // Filters & Sort
  const [searchQuery, setSearchQuery] = useState('');
  const deferredQuery = useDeferredValue(searchQuery);
  const [riskFilter, setRiskFilter] = useState('all');
  const [confidenceFilter, setConfidenceFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [sortBy, setSortBy] = useState('similarity_desc');
  const [fallbackTimestamp] = useState(() => new Date().toLocaleString());

  // Side-by-side comparison modal & YouTube candidate toggle
  const [inspectMatch, setInspectMatch] = useState(null);
  const [showOtherYoutube, setShowOtherYoutube] = useState(false);

  const navigate = useNavigate();
  const { addToast } = useToast();

  const originalTitle = localStorage.getItem('framelens_filename') || 'Scanned Content';
  const scanMeta = useMemo(() => loadScanMeta(), []);
  const uploadedPreview = useMemo(() => loadScanPreview(), []);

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
    if (matches.length === 0 && youtubeCandidates.length === 0) {
      navigate('/dashboard');
    }
  }, [matches.length, youtubeCandidates.length, navigate]);

  useEffect(() => {
    if (!inspectMatch) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setInspectMatch(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectMatch]);

  const handleGeminiAnalysis = async () => {
    if (isAnalyzing) return;
    setIsAnalyzing(true);
    setAnalyzeError('');

    try {
      const res = await fetch(`${API_BASE}/results/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          original_title: originalTitle,
          matches,
          image_description: scanMeta?.visualDescription || null,
          search_queries: scanMeta?.searchQueries || [],
          youtube_candidates: youtubeCandidates,
        }),
      });

      if (!res.ok) {
        throw new Error('Risk analysis request failed.');
      }

      const data = await res.json();
      if (Array.isArray(data.analyzed_matches)) {
        setMatches(data.analyzed_matches);
        localStorage.setItem('framelens_results', JSON.stringify(data.analyzed_matches));
        updateLatestScanHistoryRisk(data.analyzed_matches);
      }

      if (data.overall_analysis) {
        setOverallAnalysis(data.overall_analysis);
        localStorage.setItem('framelens_overall_analysis', JSON.stringify(data.overall_analysis));
      }

      const usedFallback =
        data.overall_analysis?.analysis_source === 'fallback' ||
        (data.analyzed_matches || []).some((m) => isFallbackAnalysis(m));

      addToast({
        title: usedFallback ? 'Fallback Risk Assessment Applied' : 'Gemini AI Analysis Complete',
        message: usedFallback
          ? 'Gemini was unavailable; evidence was assessed using CLIP similarity fallback.'
          : 'Structured risk analysis and recommendations updated.',
        type: usedFallback ? 'info' : 'success',
      });
    } catch (err) {
      console.error(err);
      setAnalyzeError(err.message || 'Unable to run risk analysis. Check backend connection.');
      addToast({
        title: 'Analysis Failed',
        message: 'Could not reach the analysis endpoint.',
        type: 'error',
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleScanAnother = () => {
    localStorage.removeItem('framelens_results');
    localStorage.removeItem('framelens_filename');
    localStorage.removeItem('framelens_youtube_candidates');
    localStorage.removeItem('framelens_overall_analysis');
    navigate('/dashboard');
  };

  const handleExportPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const clientTimestamp = new Date().toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZoneName: 'short',
      });

      const res = await fetch(`${API_BASE}/results/export-pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          original_title: originalTitle,
          user_email: user?.email || null,
          client_timestamp: clientTimestamp,
          scan_meta: scanMeta || {},
          matches,
          youtube_candidates: youtubeCandidates,
          overall_analysis: overallAnalysis,
          uploaded_preview_data_url: uploadedPreview || null,
        }),
      });

      if (!res.ok) {
        throw new Error('Failed to generate legal evidence PDF.');
      }

      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const matchName = disposition.match(/filename="?([^"]+)"?/i);
      const fallbackStamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = matchName?.[1] || `FrameLens_Legal_Evidence_${fallbackStamp}.pdf`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      const reportId = res.headers.get('X-FrameLens-Report-Id');
      addToast({
        title: 'Legal Evidence PDF Downloaded',
        message: reportId
          ? `Report ${reportId} saved with timestamp and full proof.`
          : 'Evidence report PDF saved to your device.',
        type: 'success',
      });
    } catch (err) {
      console.error(err);
      addToast({
        title: 'PDF Export Failed',
        message: err.message || 'Could not generate the legal evidence PDF.',
        type: 'error',
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const filteredMatches = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();

    const list = matches.filter((m) => {
      if (q) {
        const hay = `${m.title || ''} ${m.id || ''} ${m.url || ''} ${m.source || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (sourceFilter !== 'all' && (m.source || 'Dataset') !== sourceFilter) {
        return false;
      }

      if (riskFilter !== 'all') {
        const r = (m.risk_level || 'pending').toLowerCase();
        if (r !== riskFilter) return false;
      }

      if (confidenceFilter !== 'all') {
        const sim = Number(m.similarity || 0);
        if (confidenceFilter === 'high' && sim < 0.85) return false;
        if (confidenceFilter === 'possible' && (sim < 0.5 || sim >= 0.85)) return false;
        if (confidenceFilter === 'low' && sim >= 0.5) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'similarity_asc') return (a.similarity || 0) - (b.similarity || 0);
      if (sortBy === 'phash_asc') return (a.phash_distance ?? 999) - (b.phash_distance ?? 999);
      return (b.similarity || 0) - (a.similarity || 0);
    });
  }, [matches, deferredQuery, riskFilter, confidenceFilter, sourceFilter, sortBy]);

  if (authChecking || !user || (matches.length === 0 && youtubeCandidates.length === 0)) {
    return (
      <div className="fl-auth-loading">
        <Loader2 size={24} className="fl-spin" color="var(--accent-primary)" />
      </div>
    );
  }

  const datasetCount = matches.filter((m) => m.source === 'Dataset').length;
  const matchedYoutubeItems = matches.filter((m) => m.source === 'YouTube');
  const matchedYtIds = new Set(matchedYoutubeItems.map((m) => m.video_id || m.id));
  const otherYtCandidates = youtubeCandidates.filter(
    (c) => !matchedYtIds.has(c.video_id || c.id)
  );
  const youtubeCount = matchedYoutubeItems.length;
  const rejectedYtCount = otherYtCandidates.length;
  const highRiskCount = matches.filter((m) => (m.risk_level || '').toLowerCase() === 'high').length;
  const maxSimilarity = matches.length
    ? Math.max(...matches.map((m) => Number(m.similarity || 0)))
    : 0;
  const hasFallbackMatches =
    analysisComplete &&
    (overallAnalysis?.analysis_source === 'fallback' ||
      matches.some((m) => isFallbackAnalysis(m)));

  const graphItems = matches.length > 0 ? matches : youtubeCandidates;

  return (
    <AppShell
      user={user}
      title="Detection Intelligence"
      subtitle={`Report for "${originalTitle}"`}
      actions={
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            className="fl-btn fl-btn-primary fl-btn-sm"
            onClick={handleExportPdf}
            disabled={isExportingPdf}
          >
            {isExportingPdf ? <Loader2 size={14} className="fl-spin" /> : <FileDown size={14} />}
            <span>{isExportingPdf ? 'Generating PDF...' : 'Download Evidence PDF'}</span>
          </button>
          <button type="button" className="fl-btn fl-btn-secondary fl-btn-sm" onClick={handleScanAnother}>
            <RotateCcw size={14} />
            <span>New Scan</span>
          </button>
        </div>
      }
    >
      {/* Comparison Inspection Modal */}
      {inspectMatch && (
        <div
          className="fl-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="compare-modal-title"
          onClick={() => setInspectMatch(null)}
        >
          <div className="fl-modal-dialog fl-compare-modal" onClick={(e) => e.stopPropagation()}>
            <div className="fl-compare-modal-head">
              <div>
                <span className="fl-badge fl-badge-accent" style={{ marginBottom: '0.375rem' }}>
                  SIDE-BY-SIDE COMPARISON
                </span>
                <h3 id="compare-modal-title" style={{ margin: 0, fontSize: '1.125rem', fontWeight: 700 }}>
                  {inspectMatch.title || inspectMatch.id}
                </h3>
              </div>
              <button
                type="button"
                className="fl-icon-btn"
                onClick={() => setInspectMatch(null)}
                aria-label="Close comparison"
              >
                <X size={16} />
              </button>
            </div>

            <div className="fl-compare-panes">
              <div className="fl-compare-pane">
                <div className="fl-compare-pane-label">Uploaded Query Media</div>
                <div className="fl-compare-media-box">
                  {uploadedPreview ? (
                    <img src={uploadedPreview} alt={originalTitle} />
                  ) : (
                    <div className="fl-compare-placeholder">
                      <FileImage size={28} />
                      <span>Preview unavailable</span>
                    </div>
                  )}
                </div>
                <div className="fl-compare-caption">{originalTitle}</div>
              </div>

              <div className="fl-compare-pane">
                <div className="fl-compare-pane-label">
                  {inspectMatch.matching_frame_url
                    ? 'Matched Video Frame'
                    : `Detected Preview (${inspectMatch.source || 'Dataset'})`}
                </div>
                <div className="fl-compare-media-box">
                  {inspectMatch.matching_frame_url || getMatchThumbnailUrl(inspectMatch) ? (
                    <img
                      src={inspectMatch.matching_frame_url || getMatchThumbnailUrl(inspectMatch)}
                      alt={inspectMatch.title || inspectMatch.id}
                    />
                  ) : (
                    <div className="fl-compare-placeholder">
                      <Database size={28} color="var(--dataset-color)" />
                      <span>Local Protected Asset</span>
                      <code className="mono" style={{ fontSize: '0.7rem' }}>
                        ID: {inspectMatch.id}
                      </code>
                    </div>
                  )}
                </div>
                <div className="fl-compare-caption">{inspectMatch.title || inspectMatch.id}</div>
              </div>
            </div>

            <div className="fl-compare-metrics">
              <div>
                <span>CLIP Similarity</span>
                <strong className="mono tabular-nums">
                  {inspectMatch.similarity_score != null || inspectMatch.similarity != null
                    ? `${(Number(inspectMatch.similarity_score ?? inspectMatch.similarity) * 100).toFixed(2)}%`
                    : 'N/A'}
                </strong>
              </div>
              <div>
                <span>pHash Distance</span>
                <strong className="mono tabular-nums">{inspectMatch.phash_distance ?? '—'}</strong>
              </div>
              <div>
                <span>Verification</span>
                <VerificationBadge status={inspectMatch.verification_status} />
              </div>
              <div>
                <span>Risk Level</span>
                <RiskBadge level={inspectMatch.risk_level} />
              </div>
            </div>

            {inspectMatch.verification_note && (
              <div className="fl-compare-rec" style={{ marginBottom: '0.75rem' }}>
                <div className="fl-compare-rec-title">
                  <Eye size={14} /> Verification Scope
                </div>
                <p>{inspectMatch.verification_note}</p>
              </div>
            )}

            {inspectMatch.recommendation && (
              <div className="fl-compare-rec">
                <div className="fl-compare-rec-title">
                  {isFallbackAnalysis(inspectMatch) ? (
                    <>
                      <Cpu size={14} /> CLIP Similarity Fallback Assessment
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} /> Gemini AI Recommendation
                    </>
                  )}
                </div>
                <p>
                  Modification:{' '}
                  <strong style={{ textTransform: 'capitalize' }}>
                    {inspectMatch.modification_type || 'unknown'}
                  </strong>{' '}
                  — {inspectMatch.recommendation}
                </p>
              </div>
            )}

            <div className="fl-compare-modal-foot">
              {buildYoutubeWatchUrl(inspectMatch) &&
                inspectMatch.url !== 'Internal Source' && (
                  <a
                    href={buildYoutubeWatchUrl(inspectMatch)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="fl-btn fl-btn-secondary"
                  >
                    <span>Open Source Link</span>
                    <ExternalLink size={14} />
                  </a>
                )}
              <button
                type="button"
                className="fl-btn fl-btn-primary"
                onClick={() => setInspectMatch(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Visual Identification & Image-Derived Query Banner */}
      <section className="fl-card fl-vision-banner" aria-label="Visual content identification">
        <div className="fl-vision-thumb">
          {uploadedPreview ? (
            <img src={uploadedPreview} alt={originalTitle} />
          ) : (
            <div className="fl-vision-thumb-empty">
              <FileImage size={26} />
            </div>
          )}
        </div>
        <div className="fl-vision-body">
          <div className="fl-vision-badges">
            <span className="fl-badge fl-badge-accent">
              <Eye size={12} />
              {scanMeta?.visionSource === 'gemini_vision'
                ? 'Gemini Vision Identification'
                : 'CLIP Zero-Shot Visual Identification'}
            </span>
            {scanMeta?.scanTimeSeconds != null && (
              <span className="fl-badge fl-badge-neutral mono tabular-nums">
                Scan time: {scanMeta.scanTimeSeconds}s
              </span>
            )}
          </div>

          <h2 className="fl-vision-title">Uploaded Image Visual Profile</h2>
          <p className="fl-vision-desc">
            {scanMeta?.visualDescription ||
              'Visual embeddings extracted directly from your uploaded image pixels.'}
          </p>
        </div>

        <div className="fl-results-hero-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.625rem' }}>
          <button
            type="button"
            className="fl-btn fl-btn-primary fl-btn-lg"
            onClick={handleGeminiAnalysis}
            disabled={isAnalyzing || analysisComplete}
          >
            {isAnalyzing ? (
              <>
                <Loader2 size={17} className="fl-spin" />
                <span>Running Risk Analysis...</span>
              </>
            ) : analysisComplete ? (
              <>
                <Sparkles size={17} />
                <span>Risk Analysis Complete</span>
              </>
            ) : (
              <>
                <Sparkles size={17} />
                <span>Run Gemini Risk Analysis</span>
              </>
            )}
          </button>
          <button
            type="button"
            className="fl-btn fl-btn-secondary fl-btn-lg"
            onClick={handleExportPdf}
            disabled={isExportingPdf}
          >
            {isExportingPdf ? <Loader2 size={17} className="fl-spin" /> : <FileDown size={17} />}
            <span>{isExportingPdf ? 'Preparing PDF...' : 'Download Legal PDF'}</span>
          </button>
        </div>
      </section>

      {/* Legal Evidence & Chain-of-Proof Summary */}
      <section className="fl-card fl-legal-card" aria-label="Legal evidence and proof summary">
        <div className="fl-legal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            <div className="fl-legal-icon"><Scale size={18} /></div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.0625rem', fontWeight: 800 }}>
                Legal Evidence &amp; Infringement Proof Package
              </h3>
              <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                Verified original ownership, YouTube creator/upload metadata, cryptographic hashes,
                and current date-time stamp for takedown or legal action.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="fl-btn fl-btn-primary"
            onClick={handleExportPdf}
            disabled={isExportingPdf}
          >
            {isExportingPdf ? <Loader2 size={15} className="fl-spin" /> : <FileDown size={15} />}
            <span>{isExportingPdf ? 'Building PDF...' : 'Export Proof as PDF'}</span>
          </button>
        </div>

        <div className="fl-legal-meta-grid">
          <div className="fl-legal-meta-item">
            <span>Claimant Account</span>
            <strong className="mono">{user.email || 'Authenticated Operator'}</strong>
          </div>
          <div className="fl-legal-meta-item">
            <span>Evidence Timestamp</span>
            <strong className="mono tabular-nums">
              {scanMeta?.scannedAt ? new Date(scanMeta.scannedAt).toLocaleString() : fallbackTimestamp}
            </strong>
          </div>
          <div className="fl-legal-meta-item">
            <span>Submitted File SHA-256</span>
            <strong className="mono" title={scanMeta?.fileSha256 || ''}>
              {scanMeta?.fileSha256 ? `${scanMeta.fileSha256.slice(0, 20)}…` : 'Captured on upload'}
            </strong>
          </div>
          <div className="fl-legal-meta-item">
            <span>Original Source Matches</span>
            <strong className="tabular-nums">
              {datasetCount > 0
                ? `${datasetCount} verified protected record(s)`
                : 'Direct submitted original'}
            </strong>
          </div>
        </div>

        {(matchedYoutubeItems.length > 0 || youtubeCandidates.length > 0) && (
          <div className="fl-legal-table-wrap">
            <table className="fl-legal-table">
              <thead>
                <tr>
                  <th>YouTube Video Title</th>
                  <th>Creator / Channel</th>
                  <th>Upload Date</th>
                  <th>Similarity</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {(matchedYoutubeItems.length > 0 ? matchedYoutubeItems : youtubeCandidates.slice(0, 5)).map(
                  (yt, idx) => {
                    const watchUrl = buildYoutubeWatchUrl(yt);
                    const sim =
                      yt.similarity_score != null || yt.similarity != null
                        ? `${(Number(yt.similarity_score ?? yt.similarity) * 100).toFixed(2)}%`
                        : 'N/A';
                    return (
                      <tr key={`legal-yt-${yt.video_id || yt.id}-${idx}`}>
                        <td>
                          {watchUrl ? (
                            <a href={watchUrl} target="_blank" rel="noopener noreferrer" className="fl-legal-link">
                              {yt.title}
                            </a>
                          ) : (
                            yt.title
                          )}
                        </td>
                        <td>{yt.channel_name || 'Unknown Channel'}</td>
                        <td className="mono tabular-nums">
                          {yt.published_at ? formatPublishedDate(yt.published_at) : 'Unavailable'}
                        </td>
                        <td className="mono tabular-nums">{sim}</td>
                        <td>
                          <VerificationBadge status={yt.verification_status} />
                        </td>
                      </tr>
                    );
                  }
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {analyzeError && (
        <div className="fl-inline-error" role="alert" style={{ marginBottom: '1.25rem' }}>
          <AlertTriangle size={17} />
          <span>{analyzeError}</span>
        </div>
      )}

      {hasFallbackMatches && (
        <div className="fl-fallback-notice" role="status">
          <Info size={17} style={{ flexShrink: 0 }} />
          <span>
            <strong>CLIP Similarity Fallback Active:</strong> Gemini AI was unavailable, so risk
            classifications were derived deterministically from pipeline similarity and verification
            status rather than Gemini-generated output.
          </span>
        </div>
      )}

      {/* Summary Strip */}
      <section className="fl-results-stats fl-stagger-grid">
        <div className="fl-card fl-results-stat">
          <span className="fl-results-stat-label">Peak CLIP Similarity</span>
          <strong className="fl-results-stat-val mono tabular-nums">
            {(maxSimilarity * 100).toFixed(2)}%
          </strong>
        </div>
        <div className="fl-card fl-results-stat">
          <span className="fl-results-stat-label">Local Protected Assets</span>
          <strong className="fl-results-stat-val tabular-nums">{datasetCount}</strong>
        </div>
        <div className="fl-card fl-results-stat">
          <span className="fl-results-stat-label">YouTube Visual Matches</span>
          <strong className="fl-results-stat-val tabular-nums">{youtubeCount}</strong>
        </div>
        <div className="fl-card fl-results-stat">
          <span className="fl-results-stat-label">High-Risk Findings</span>
          <strong
            className="fl-results-stat-val tabular-nums"
            style={{ color: highRiskCount > 0 ? 'var(--danger)' : undefined }}
          >
            {analysisComplete ? highRiskCount : 'Pending'}
          </strong>
        </div>
      </section>

      {/* Overall Gemini / Evidence Analysis */}
      {overallAnalysis && (
        <section className="fl-card fl-overall-card" aria-label="Overall infringement analysis">
          <div className="fl-overall-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
              <ShieldAlert size={18} color="var(--accent-primary)" />
              <h3 style={{ margin: 0, fontSize: '1.0625rem', fontWeight: 800 }}>
                Overall Detection &amp; Risk Assessment
              </h3>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span className="fl-badge fl-badge-neutral">
                {overallAnalysis.analysis_source === 'gemini'
                  ? 'Gemini 2.0 Flash'
                  : 'Evidence Fallback'}
              </span>
              <RiskBadge level={overallAnalysis.risk_assessment} />
            </div>
          </div>

          <div className="fl-overall-grid">
            <div className="fl-overall-item">
              <span className="fl-analysis-lbl">Image Identification</span>
              <p>{overallAnalysis.image_identification}</p>
            </div>
            <div className="fl-overall-item">
              <span className="fl-analysis-lbl">YouTube Discovery</span>
              <p>{overallAnalysis.youtube_discovery}</p>
            </div>
            <div className="fl-overall-item">
              <span className="fl-analysis-lbl">Visual Verification</span>
              <p>{overallAnalysis.visual_verification}</p>
            </div>
            <div className="fl-overall-item">
              <span className="fl-analysis-lbl">Modification &amp; Action</span>
              <p>
                {overallAnalysis.modification_analysis} —{' '}
                <strong>{overallAnalysis.recommended_action}</strong>
              </p>
            </div>
          </div>
        </section>
      )}

      {/* YouTube Visual Matches Section */}
      <section className="fl-yt-section" aria-label="YouTube visual matches">
        <div className="fl-yt-section-head">
          <div>
            <span className="fl-badge fl-badge-youtube" style={{ marginBottom: '0.4rem' }}>
              YOUTUBE VISUAL COMPARISON
            </span>
            <h2 className="fl-pg-title">Visually Matched YouTube Previews</h2>
            <p className="fl-pg-desc">
              Only YouTube videos whose visual preview passed CLIP/pHash similarity against your
              uploaded image are shown here
              {rejectedYtCount > 0
                ? ` (${rejectedYtCount} additional preview${rejectedYtCount === 1 ? '' : 's'} checked and excluded below threshold).`
                : '.'}
            </p>
          </div>
        </div>

        {matchedYoutubeItems.length === 0 ? (
          <div className="fl-card fl-yt-empty">
            <MonitorPlay size={24} color="var(--text-muted)" />
            <div style={{ flex: 1 }}>
              <strong>No YouTube previews matched above the 72% visual threshold</strong>
              <p>
                {rejectedYtCount > 0
                  ? `Visually inspected ${rejectedYtCount} YouTube preview(s) against your image across full and cropped regions.`
                  : scanMeta?.youtubeMessage || 'No visually matching YouTube videos were found.'}
              </p>
            </div>
            {rejectedYtCount > 0 && (
              <button
                type="button"
                className="fl-btn fl-btn-secondary fl-btn-sm"
                onClick={() => setShowOtherYoutube((v) => !v)}
              >
                {showOtherYoutube ? 'Hide Checked Previews' : `Show Checked Previews (${rejectedYtCount})`}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="fl-yt-grid">
              {matchedYoutubeItems.map((cand, idx) => {
                const watchUrl = buildYoutubeWatchUrl(cand);
                const thumb = getMatchThumbnailUrl(cand);
                const simDisplay =
                  cand.similarity_score != null || cand.similarity != null
                    ? `${(Number(cand.similarity_score ?? cand.similarity) * 100).toFixed(2)}%`
                    : 'N/A';

                return (
                  <article key={`${cand.video_id || cand.id}-${idx}`} className="fl-card fl-yt-card">
                    <div className="fl-yt-thumb-wrap">
                      {thumb ? (
                        <img src={thumb} alt={cand.title} loading="lazy" />
                      ) : (
                        <div className="fl-match-visual-placeholder">
                          <MonitorPlay size={24} color="var(--youtube-color)" />
                        </div>
                      )}
                      <div className="fl-yt-status-overlay">
                        <VerificationBadge status={cand.verification_status} />
                      </div>
                    </div>

                    <div className="fl-yt-card-body">
                      <h3 className="fl-yt-title">
                        {watchUrl ? (
                          <a href={watchUrl} target="_blank" rel="noopener noreferrer">
                            {cand.title}
                            <ExternalLink
                              size={13}
                              style={{ display: 'inline', marginLeft: '0.35rem', verticalAlign: 'middle' }}
                            />
                          </a>
                        ) : (
                          cand.title
                        )}
                      </h3>

                      <div className="fl-yt-meta">
                        <span>
                          <UserIcon size={12} /> {cand.channel_name || 'Unknown Channel'}
                        </span>
                        {cand.published_at && (
                          <span>
                            <Calendar size={12} /> {formatPublishedDate(cand.published_at)}
                          </span>
                        )}
                      </div>

                      <div className="fl-yt-scores">
                        <div>
                          <span>Visual Score</span>
                          <strong className="mono tabular-nums">{simDisplay}</strong>
                        </div>
                        <div>
                          <span>Timestamp</span>
                          <strong className="mono tabular-nums">
                            {cand.matching_timestamp != null ? `${cand.matching_timestamp}s` : 'N/A'}
                          </strong>
                        </div>
                        <div>
                          <span>Frames Checked</span>
                          <strong className="mono tabular-nums">
                            {cand.candidate_frames_evaluated ?? 0}
                          </strong>
                        </div>
                      </div>

                      {cand.verification_note && (
                        <p className="fl-yt-note">{cand.verification_note}</p>
                      )}

                      <div className="fl-yt-card-actions">
                        <button
                          type="button"
                          className="fl-btn fl-btn-secondary fl-btn-sm"
                          onClick={() => setInspectMatch(cand)}
                        >
                          <Columns2 size={13} />
                          <span>Inspect</span>
                        </button>
                        {watchUrl && (
                          <a
                            href={watchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="fl-btn fl-btn-primary fl-btn-sm"
                          >
                            <span>
                              {cand.matching_timestamp != null
                                ? `Watch @ ${Math.floor(cand.matching_timestamp)}s`
                                : 'Watch on YouTube'}
                            </span>
                            <ExternalLink size={13} />
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            {rejectedYtCount > 0 && (
              <div style={{ marginTop: '1rem' }}>
                <button
                  type="button"
                  className="fl-btn fl-btn-secondary fl-btn-sm"
                  onClick={() => setShowOtherYoutube((v) => !v)}
                >
                  {showOtherYoutube
                    ? 'Hide Lower-Similarity YouTube Previews'
                    : `Show ${rejectedYtCount} Other Checked YouTube Preview(s) (< 72%)`}
                </button>
              </div>
            )}
          </>
        )}

        {showOtherYoutube && otherYtCandidates.length > 0 && (
          <div className="fl-yt-grid" style={{ marginTop: '1rem' }}>
            {otherYtCandidates.map((cand, idx) => {
              const watchUrl = buildYoutubeWatchUrl(cand);
              const thumb = getMatchThumbnailUrl(cand);
              const simDisplay =
                cand.similarity_score != null || cand.similarity != null
                  ? `${(Number(cand.similarity_score ?? cand.similarity) * 100).toFixed(2)}%`
                  : 'N/A';

              return (
                <article key={`other-${cand.video_id || cand.id}-${idx}`} className="fl-card fl-yt-card" style={{ opacity: 0.9 }}>
                  <div className="fl-yt-thumb-wrap">
                    {thumb ? (
                      <img src={thumb} alt={cand.title} loading="lazy" />
                    ) : (
                      <div className="fl-match-visual-placeholder">
                        <MonitorPlay size={24} color="var(--youtube-color)" />
                      </div>
                    )}
                    <div className="fl-yt-status-overlay">
                      <VerificationBadge status={cand.verification_status} />
                    </div>
                  </div>
                  <div className="fl-yt-card-body">
                    <h3 className="fl-yt-title">
                      {watchUrl ? (
                        <a href={watchUrl} target="_blank" rel="noopener noreferrer">
                          {cand.title}
                          <ExternalLink size={13} style={{ display: 'inline', marginLeft: '0.35rem', verticalAlign: 'middle' }} />
                        </a>
                      ) : (
                        cand.title
                      )}
                    </h3>
                    <div className="fl-yt-meta">
                      <span><UserIcon size={12} /> {cand.channel_name || 'Unknown Channel'}</span>
                      <span className="mono tabular-nums">Score: {simDisplay}</span>
                    </div>
                    {cand.verification_note && <p className="fl-yt-note">{cand.verification_note}</p>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Unified Threshold Matches Filter & List */}
      {matches.length > 0 && (
        <>
          <div className="fl-yt-section-head" style={{ marginTop: '0.5rem' }}>
            <div>
              <span className="fl-badge fl-badge-accent" style={{ marginBottom: '0.4rem' }}>
                THRESHOLD MATCHES
              </span>
              <h2 className="fl-pg-title">Matched Assets &amp; Risk Breakdown</h2>
            </div>
          </div>

          <section className="fl-card fl-filter-bar" aria-label="Filter and sort matches">
            <div className="fl-search-input-wrap">
              <Search size={16} className="fl-search-icon" />
              <input
                type="search"
                className="fl-input fl-search-input"
                placeholder="Search matches by title, ID, or URL..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search detected matches"
              />
            </div>

            <div className="fl-filter-controls">
              <select
                className="fl-select"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                aria-label="Filter by source"
              >
                <option value="all">All Sources</option>
                <option value="Dataset">Dataset</option>
                <option value="YouTube">YouTube</option>
              </select>

              <select
                className="fl-select"
                value={confidenceFilter}
                onChange={(e) => setConfidenceFilter(e.target.value)}
                aria-label="Filter by confidence"
              >
                <option value="all">All Confidence</option>
                <option value="high">High Confidence (&ge; 85%)</option>
                <option value="possible">Possible Match (50–84%)</option>
                <option value="low">Low Similarity (&lt; 50%)</option>
              </select>

              <select
                className="fl-select"
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value)}
                aria-label="Filter by risk level"
              >
                <option value="all">All Risk Levels</option>
                <option value="high">High Risk</option>
                <option value="medium">Medium Risk</option>
                <option value="low">Low Risk</option>
                <option value="unverified">Unverified</option>
                <option value="pending">Pending Analysis</option>
              </select>

              <select
                className="fl-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort matches"
              >
                <option value="similarity_desc">Similarity: High to Low</option>
                <option value="similarity_asc">Similarity: Low to High</option>
                <option value="phash_asc">pHash Distance: Closest</option>
              </select>
            </div>
          </section>

          {filteredMatches.length === 0 ? (
            <div className="fl-card fl-empty-filter">
              <ScanSearch size={28} color="var(--text-muted)" />
              <h3>No matches fit the active filters</h3>
              <p>Try clearing your search query or resetting source, confidence, and risk filters.</p>
              <button
                type="button"
                className="fl-btn fl-btn-secondary fl-btn-sm"
                onClick={() => {
                  setSearchQuery('');
                  setSourceFilter('all');
                  setConfidenceFilter('all');
                  setRiskFilter('all');
                }}
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <section className="fl-matches-list fl-stagger-grid" aria-label="Detected matches">
              {filteredMatches.map((match, idx) => {
                const simPct = (Number(match.similarity || 0) * 100).toFixed(2);
                const fallback = isFallbackAnalysis(match);
                const thumbUrl = match.matching_frame_url || getMatchThumbnailUrl(match);
                const isYouTube = (match.source || '').toLowerCase() === 'youtube';
                const targetUrl = buildYoutubeWatchUrl(match) || match.url;

                return (
                  <article key={`${match.id}-${idx}`} className="fl-card fl-match-card">
                    <div className="fl-match-layout">
                      <div className="fl-match-visual">
                        {thumbUrl ? (
                          <img src={thumbUrl} alt={match.title || match.id} loading="lazy" />
                        ) : (
                          <div className="fl-match-visual-placeholder">
                            {isYouTube ? (
                              <MonitorPlay size={24} color="var(--youtube-color)" />
                            ) : (
                              <Database size={24} color="var(--dataset-color)" />
                            )}
                            <span>{isYouTube ? 'YouTube Video' : 'Firestore Asset'}</span>
                          </div>
                        )}
                      </div>

                      <div className="fl-match-body">
                        <div className="fl-match-header">
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div className="fl-match-badges">
                              <SourceBadge source={match.source} />
                              <ConfidenceBadge similarity={match.similarity} />
                              {match.verification_status && (
                                <VerificationBadge status={match.verification_status} />
                              )}
                              <RiskBadge level={match.risk_level} />
                            </div>

                            <h3 className="fl-match-title">
                              {targetUrl && targetUrl !== 'Internal Source' ? (
                                <a href={targetUrl} target="_blank" rel="noopener noreferrer">
                                  {match.title || match.id}
                                  <ExternalLink
                                    size={14}
                                    style={{ display: 'inline', marginLeft: '0.4rem', verticalAlign: 'middle' }}
                                  />
                                </a>
                              ) : (
                                match.title || match.id
                              )}
                            </h3>

                            <div className="fl-match-submeta mono">
                              <span>ID: {match.id}</span>
                              <span>·</span>
                              <span>pHash Distance: {match.phash_distance ?? '—'}</span>
                              {match.matching_timestamp != null && (
                                <>
                                  <span>·</span>
                                  <span>
                                    <Clock size={11} style={{ display: 'inline', verticalAlign: 'middle' }} />{' '}
                                    {match.matching_timestamp}s
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="fl-match-score-box">
                            <span className="fl-match-score-val mono tabular-nums">{simPct}%</span>
                            <span className="fl-match-score-lbl">CLIP Similarity</span>
                            <div className="fl-sim-bar">
                              <div
                                className="fl-sim-fill"
                                style={{ width: `${Math.min(100, Math.max(4, Number(simPct)))}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="fl-match-analysis-grid">
                          <div className="fl-analysis-cell">
                            <span className="fl-analysis-lbl">Modification Type</span>
                            <span className="fl-analysis-val" style={{ textTransform: 'capitalize' }}>
                              {match.modification_type || 'Awaiting analysis'}
                            </span>
                          </div>

                          <div className="fl-analysis-cell">
                            <span className="fl-analysis-lbl">Analysis Engine</span>
                            <span className="fl-analysis-val">
                              {!match.risk_level ? (
                                'Not run yet'
                              ) : fallback ? (
                                <span className="fl-engine-tag fallback">
                                  <Cpu size={13} /> CLIP Fallback
                                </span>
                              ) : (
                                <span className="fl-engine-tag gemini">
                                  <Sparkles size={13} /> Gemini 2.0 Flash
                                </span>
                              )}
                            </span>
                          </div>

                          <div className="fl-analysis-cell fl-analysis-rec-cell">
                            <span className="fl-analysis-lbl">Recommended Action</span>
                            <span className="fl-analysis-val">
                              {match.recommendation ||
                                'Click "Run Gemini Risk Analysis" above to evaluate.'}
                            </span>
                          </div>

                          <div className="fl-analysis-action-cell">
                            <button
                              type="button"
                              className="fl-btn fl-btn-secondary fl-btn-sm"
                              onClick={() => setInspectMatch(match)}
                            >
                              <Columns2 size={14} />
                              <span>Compare</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          )}
        </>
      )}

      {/* Propagation Graph Section */}
      {graphItems.length > 0 && (
        <section className="fl-pg-block" aria-label="Content propagation graph">
          <div className="fl-pg-head">
            <div>
              <span className="fl-badge fl-badge-accent" style={{ marginBottom: '0.5rem' }}>
                PROPAGATION TOPOLOGY
              </span>
              <h2 className="fl-pg-title">Content Spread Across Detected Sources</h2>
              <p className="fl-pg-desc">
                Visualizes connections between the scanned query media and discovered Dataset or
                YouTube candidates.
              </p>
            </div>
          </div>

          <PropagationGraph matches={graphItems} originalTitle={originalTitle} />
        </section>
      )}
    </AppShell>
  );
};

export default ResultsPage;
