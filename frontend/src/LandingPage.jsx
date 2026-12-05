import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ShieldCheck,
  Fingerprint,
  Cpu,
  MonitorPlay,
  Database,
  Sparkles,
  GitBranch,
  Lock,
  ScanSearch,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Menu,
  X,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import BrandLogo from './components/BrandLogo';
import ThemeToggle from './components/ThemeToggle';
import { useScrollReveal } from './utils/useScrollReveal';
import './landing.css';

const PREVIEW_TABS = [
  { id: 'pipeline', label: 'Detection Pipeline' },
  { id: 'analysis', label: 'Gemini Risk Report' },
  { id: 'graph', label: 'Propagation Map' },
];

const LandingPage = () => {
  const [activePreview, setActivePreview] = useState('pipeline');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const navigate = useNavigate();

  const [workflowRef, workflowVisible] = useScrollReveal();
  const [pipelineRef, pipelineVisible] = useScrollReveal();
  const [capRef, capVisible] = useScrollReveal();
  const [ctaRef, ctaVisible] = useScrollReveal();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setIsAuthenticated(Boolean(user));
    });
    return () => unsub();
  }, []);

  const primaryRoute = isAuthenticated ? '/dashboard' : '/login';

  return (
    <div className="fl-landing">
      {/* Navigation */}
      <header className="fl-landing-nav">
        <div className="fl-container fl-landing-nav-inner">
          <Link to="/" className="fl-landing-brand" aria-label="FrameLens Home">
            <BrandLogo size={28} />
          </Link>

          <nav className="fl-landing-nav-links" aria-label="Primary">
            <a href="#how-it-works" className="fl-landing-nav-link">How It Works</a>
            <a href="#pipeline" className="fl-landing-nav-link">AI Pipeline</a>
            <a href="#capabilities" className="fl-landing-nav-link">Capabilities</a>
            <a href="#security" className="fl-landing-nav-link">Security</a>
          </nav>

          <div className="fl-landing-nav-actions">
            <ThemeToggle />
            <button
              type="button"
              className="fl-btn fl-btn-ghost fl-landing-desktop-only"
              onClick={() => navigate('/login')}
            >
              {isAuthenticated ? 'Switch Account' : 'Sign In'}
            </button>
            <button
              type="button"
              className="fl-btn fl-btn-primary fl-landing-desktop-only"
              onClick={() => navigate(primaryRoute)}
            >
              <span>{isAuthenticated ? 'Open Console' : 'Start Protecting Assets'}</span>
              <ArrowRight size={15} />
            </button>
            <button
              type="button"
              className="fl-icon-btn fl-landing-mobile-trigger"
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              aria-label="Toggle navigation menu"
            >
              {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="fl-landing-mobile-menu">
            <a href="#how-it-works" onClick={() => setMobileNavOpen(false)}>How It Works</a>
            <a href="#pipeline" onClick={() => setMobileNavOpen(false)}>AI Pipeline</a>
            <a href="#capabilities" onClick={() => setMobileNavOpen(false)}>Capabilities</a>
            <a href="#security" onClick={() => setMobileNavOpen(false)}>Security</a>
            <div className="fl-landing-mobile-actions">
              <button
                type="button"
                className="fl-btn fl-btn-secondary"
                onClick={() => { setMobileNavOpen(false); navigate('/login'); }}
              >
                Sign In
              </button>
              <button
                type="button"
                className="fl-btn fl-btn-primary"
                onClick={() => { setMobileNavOpen(false); navigate(primaryRoute); }}
              >
                {isAuthenticated ? 'Open Console' : 'Start Protecting Assets'}
              </button>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* Hero Section */}
        <section className="fl-hero">
          <div className="fl-hero-grid-bg" aria-hidden="true" />
          <div className="fl-hero-glow" aria-hidden="true" />

          <div className="fl-container fl-hero-inner">
            <div className="fl-hero-copy">
              <div className="fl-eyebrow">
                <ShieldCheck size={14} />
                <span>Visual Media Protection for Sports Organizations</span>
              </div>

              <h1 className="fl-hero-title">
                Detect unauthorized media reuse{' '}
                <span className="fl-gradient-text">across platforms.</span>
              </h1>

              <p className="fl-hero-subtitle">
                FrameLens combines perceptual hashing, 512-dimensional CLIP ViT-B/32 embeddings,
                live YouTube cross-referencing, and Gemini AI risk analysis into one security
                operations workflow.
              </p>

              <div className="fl-hero-ctas">
                <button
                  type="button"
                  className="fl-btn fl-btn-primary fl-btn-lg"
                  onClick={() => navigate(primaryRoute)}
                >
                  <span>Start Protecting Assets</span>
                  <ArrowRight size={17} />
                </button>
                <a href="#how-it-works" className="fl-btn fl-btn-secondary fl-btn-lg">
                  Explore How It Works
                </a>
              </div>

              <div className="fl-hero-specs">
                <div className="fl-spec-item">
                  <span className="fl-spec-value mono">pHash &lt; 15</span>
                  <span className="fl-spec-label">Stage-1 Hamming Filter</span>
                </div>
                <div className="fl-spec-divider" />
                <div className="fl-spec-item">
                  <span className="fl-spec-value mono">CLIP ViT-B/32</span>
                  <span className="fl-spec-label">512-Dim Embeddings</span>
                </div>
                <div className="fl-spec-divider" />
                <div className="fl-spec-item">
                  <span className="fl-spec-value mono">Firestore + YouTube</span>
                  <span className="fl-spec-label">Parallel Unified Scan</span>
                </div>
              </div>
            </div>

            {/* Interactive Product Console Preview */}
            <div className="fl-hero-preview fl-card" aria-label="FrameLens console preview">
              <div className="fl-preview-chrome">
                <div className="fl-preview-dots">
                  <span /><span /><span />
                </div>
                <div className="fl-preview-tabs" role="tablist" aria-label="Console preview modes">
                  {PREVIEW_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={activePreview === tab.id}
                      className={`fl-preview-tab ${activePreview === tab.id ? 'active' : ''}`}
                      onClick={() => setActivePreview(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <span className="fl-badge fl-badge-accent mono" style={{ fontSize: '0.6875rem' }}>
                  Preview
                </span>
              </div>

              <div className="fl-preview-body">
                {activePreview === 'pipeline' && (
                  <div className="fl-preview-pane">
                    <div className="fl-preview-pane-header">
                      <div>
                        <div className="fl-preview-kicker">UNIFIED SCAN ARCHITECTURE</div>
                        <div className="fl-preview-heading">Two-Stage Verification Flow</div>
                      </div>
                      <span className="fl-badge fl-badge-success">Live Pipeline</span>
                    </div>

                    <div className="fl-preview-stage-list">
                      <div className="fl-preview-stage">
                        <div className="fl-preview-stage-icon"><Fingerprint size={16} /></div>
                        <div className="fl-preview-stage-info">
                          <div className="fl-preview-stage-title">Stage 1: Perceptual Hash Filtering</div>
                          <div className="fl-preview-stage-desc">Hamming distance &lt; 15 candidate narrowing</div>
                        </div>
                        <span className="mono fl-preview-metric">pHash</span>
                      </div>

                      <div className="fl-preview-stage">
                        <div className="fl-preview-stage-icon"><Cpu size={16} /></div>
                        <div className="fl-preview-stage-info">
                          <div className="fl-preview-stage-title">Stage 2: CLIP ViT-B/32 Similarity</div>
                          <div className="fl-preview-stage-desc">Cosine verification (&ge; 0.85 Dataset, &gt; 0.30 YouTube)</div>
                        </div>
                        <span className="mono fl-preview-metric">512-d</span>
                      </div>

                      <div className="fl-preview-sources-row">
                        <div className="fl-preview-source-box">
                          <Database size={15} color="var(--dataset-color)" />
                          <div>
                            <div className="fl-preview-source-name">Firestore Protected Dataset</div>
                            <div className="fl-preview-source-sub">Registered club &amp; league originals</div>
                          </div>
                        </div>
                        <div className="fl-preview-source-box">
                          <MonitorPlay size={15} color="var(--youtube-color)" />
                          <div>
                            <div className="fl-preview-source-name">YouTube Data API v3</div>
                            <div className="fl-preview-source-sub">Thumbnail frame cross-referencing</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activePreview === 'analysis' && (
                  <div className="fl-preview-pane">
                    <div className="fl-preview-pane-header">
                      <div>
                        <div className="fl-preview-kicker">SAMPLE MATCH INSPECTION</div>
                        <div className="fl-preview-heading">Matchday Highlight Clip — Frame Match</div>
                      </div>
                      <span className="fl-badge fl-badge-danger">HIGH CONFIDENCE</span>
                    </div>

                    <div className="fl-preview-analysis-grid">
                      <div className="fl-preview-stat-box">
                        <span className="fl-preview-stat-label">CLIP Similarity</span>
                        <span className="fl-preview-stat-val mono">92.40%</span>
                      </div>
                      <div className="fl-preview-stat-box">
                        <span className="fl-preview-stat-label">Modification</span>
                        <span className="fl-preview-stat-val">Cropped / Reposted</span>
                      </div>
                      <div className="fl-preview-stat-box">
                        <span className="fl-preview-stat-label">Risk Level</span>
                        <span className="fl-badge fl-badge-danger">High Risk</span>
                      </div>
                    </div>

                    <div className="fl-preview-recommendation">
                      <div className="fl-preview-rec-header">
                        <Sparkles size={14} color="var(--accent-primary)" />
                        <span>Gemini 2.0 Flash Assessment</span>
                      </div>
                      <p>
                        Illustrative UI preview: Gemini classifies modification type, evaluates
                        infringement risk, and recommends rights-holder action — with automatic
                        CLIP similarity fallback when unavailable.
                      </p>
                    </div>
                  </div>
                )}

                {activePreview === 'graph' && (
                  <div className="fl-preview-pane">
                    <div className="fl-preview-pane-header">
                      <div>
                        <div className="fl-preview-kicker">INTERACTIVE TOPOLOGY</div>
                        <div className="fl-preview-heading">Content Propagation Graph</div>
                      </div>
                      <span className="fl-badge fl-badge-accent">React Flow</span>
                    </div>

                    <div className="fl-preview-graph-canvas">
                      <div className="fl-graph-node-origin">
                        <ScanSearch size={14} />
                        <span>Scanned Original Asset</span>
                      </div>
                      <div className="fl-graph-connectors" aria-hidden="true">
                        <span /><span />
                      </div>
                      <div className="fl-graph-children-row">
                        <div className="fl-graph-node-child dataset">
                          <span className="fl-badge fl-badge-dataset">Dataset</span>
                          <span className="fl-graph-child-title">Official Archive Match</span>
                          <span className="mono fl-graph-child-sim">≥ 85%</span>
                        </div>
                        <div className="fl-graph-node-child youtube">
                          <span className="fl-badge fl-badge-youtube">YouTube</span>
                          <span className="fl-graph-child-title">External Channel Upload</span>
                          <span className="mono fl-graph-child-sim">≥ 50%</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Product Introduction & How It Works */}
        <section
          id="how-it-works"
          ref={workflowRef}
          className={`fl-section fl-section-alt fl-reveal ${workflowVisible ? 'is-visible' : ''}`}
        >
          <div className="fl-container">
            <div className="fl-section-head">
              <span className="fl-section-tag">WORKFLOW</span>
              <h2 className="fl-section-title">Built for sports media security operations.</h2>
              <p className="fl-section-desc">
                From registering official footage to isolating unauthorized uploads, every step maps
                directly to FrameLens’s automated visual intelligence pipeline.
              </p>
            </div>

            <div className="fl-steps-grid fl-stagger-grid">
              <div className="fl-card fl-card-interactive fl-step-card">
                <div className="fl-step-num mono">01</div>
                <h3 className="fl-step-title">Ingest &amp; Multi-Region Encoding</h3>
                <p className="fl-step-desc">
                  Upload images (JPG, PNG) or videos (MP4, MOV). FrameLens extracts keyframes and
                  computes pHash plus 9-region 512-dim CLIP vectors.
                </p>
              </div>

              <div className="fl-card fl-card-interactive fl-step-card">
                <div className="fl-step-num mono">02</div>
                <h3 className="fl-step-title">Parallel Local &amp; YouTube Scan</h3>
                <p className="fl-step-desc">
                  A single unified scan checks your local protected assets folder and YouTube
                  thumbnails visually in parallel, ranking verified matches.
                </p>
              </div>

              <div className="fl-card fl-card-interactive fl-step-card">
                <div className="fl-step-num mono">03</div>
                <h3 className="fl-step-title">Risk Intelligence &amp; Topology</h3>
                <p className="fl-step-desc">
                  Gemini 2.5 Flash evaluates modification types and infringement risk, while an
                  interactive propagation graph visualizes where content appeared.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Two-Stage AI Pipeline */}
        <section
          id="pipeline"
          ref={pipelineRef}
          className={`fl-section fl-reveal ${pipelineVisible ? 'is-visible' : ''}`}
        >
          <div className="fl-container">
            <div className="fl-section-head">
              <span className="fl-section-tag">DETECTION ENGINE</span>
              <h2 className="fl-section-title">Two-stage visual verification pipeline.</h2>
              <p className="fl-section-desc">
                Designed to catch cropped, trimmed, filtered, or reposted sports footage without
                sacrificing speed.
              </p>
            </div>

            <div className="fl-pipeline-grid fl-stagger-grid">
              <div className="fl-card fl-card-interactive fl-pipeline-card">
                <div className="fl-pipeline-badge-row">
                  <span className="fl-badge fl-badge-accent">STAGE 01</span>
                  <span className="mono fl-pipeline-threshold">Hamming Distance &lt; 15</span>
                </div>
                <h3>Perceptual Hashing (pHash)</h3>
                <p>
                  Generates compact structural image fingerprints that survive resizing and mild
                  compression, rapidly narrowing local protected assets to likely candidates.
                </p>
                <ul className="fl-check-list">
                  <li><CheckCircle2 size={15} /> Fast candidate pre-filtering before deep inference</li>
                  <li><CheckCircle2 size={15} /> Quantifies bit-level distance per match</li>
                </ul>
              </div>

              <div className="fl-card fl-card-interactive fl-pipeline-card">
                <div className="fl-pipeline-badge-row">
                  <span className="fl-badge fl-badge-accent">STAGE 02</span>
                  <span className="mono fl-pipeline-threshold">9-Region CLIP ViT-B/32</span>
                </div>
                <h3>CLIP Multi-Region Verification</h3>
                <p>
                  L2-normalized 512-dimensional embeddings across full, center, quadrant, and half
                  crops detect tight crops, overlays, and color filters.
                </p>
                <ul className="fl-check-list">
                  <li><CheckCircle2 size={15} /> Protected asset verification threshold &ge; 0.85</li>
                  <li><CheckCircle2 size={15} /> YouTube visual thumbnail verification &ge; 0.72</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Bento */}
        <section
          id="capabilities"
          ref={capRef}
          className={`fl-section fl-section-alt fl-reveal ${capVisible ? 'is-visible' : ''}`}
        >
          <div className="fl-container">
            <div className="fl-section-head">
              <span className="fl-section-tag">CAPABILITIES</span>
              <h2 className="fl-section-title">End-to-end rights protection toolkit.</h2>
            </div>

            <div className="fl-bento-grid fl-stagger-grid">
              <div className="fl-card fl-bento-card">
                <div className="fl-bento-icon"><Layers size={20} /></div>
                <h3>Cross-Platform Monitoring</h3>
                <p>
                  Check your local protected assets alongside YouTube Data API v3 video previews in
                  one unified visual request.
                </p>
              </div>

              <div className="fl-card fl-bento-card">
                <div className="fl-bento-icon"><Sparkles size={20} /></div>
                <h3>Gemini AI Risk Analysis</h3>
                <p>
                  Classifies modifications (cropped, trimmed, filtered, reposted, screenshot) with
                  High, Medium, Low, or Unverified risk levels.
                </p>
              </div>

              <div className="fl-card fl-bento-card">
                <div className="fl-bento-icon"><AlertTriangle size={20} /></div>
                <h3>Resilient Fallback Scoring</h3>
                <p>
                  If Gemini AI is unavailable or rate-limited, FrameLens automatically derives risk
                  from CLIP similarity so scans never fail silently.
                </p>
              </div>

              <div className="fl-card fl-bento-card">
                <div className="fl-bento-icon"><GitBranch size={20} /></div>
                <h3>Content Propagation Graph</h3>
                <p>
                  Interactive React Flow visualization connects your scanned media to every matched
                  Dataset and YouTube source with inspectable node details.
                </p>
              </div>

              <div className="fl-card fl-bento-card">
                <div className="fl-bento-icon"><Database size={20} /></div>
                <h3>Local Protected Folder</h3>
                <p>
                  Drop raw images or videos directly into your local protected folder or register via
                  the dashboard with automatic multi-region indexing.
                </p>
              </div>

              <div id="security" className="fl-card fl-bento-card">
                <div className="fl-bento-icon"><Lock size={20} /></div>
                <h3>Authenticated Operations</h3>
                <p>
                  Secured with Firebase Authentication and protected workspace routes so only
                  authorized operators can scan or modify your dataset.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Final Call to Action */}
        <section
          ref={ctaRef}
          className={`fl-cta-band fl-reveal ${ctaVisible ? 'is-visible' : ''}`}
        >
          <div className="fl-container fl-cta-inner">
            <div>
              <span className="fl-section-tag">GET STARTED</span>
              <h2 className="fl-cta-title">Ready to monitor your media library?</h2>
              <p className="fl-cta-desc">
                Sign in to register protected assets, run unified scans, and inspect matches with
                Gemini AI risk analysis.
              </p>
            </div>
            <div className="fl-cta-actions">
              <button
                type="button"
                className="fl-btn fl-btn-primary fl-btn-lg"
                onClick={() => navigate(primaryRoute)}
              >
                <span>{isAuthenticated ? 'Go to Dashboard' : 'Start Protecting Assets'}</span>
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="fl-footer">
        <div className="fl-container">
          <div className="fl-footer-grid">
            <div className="fl-footer-brand">
              <BrandLogo size={26} />
              <p>
                AI-powered digital asset protection for sports organizations — two-stage pHash and
                CLIP detection, YouTube monitoring, and Gemini risk intelligence.
              </p>
            </div>

            <div className="fl-footer-col">
              <h4>Platform</h4>
              <a href="#how-it-works">How It Works</a>
              <a href="#pipeline">AI Pipeline</a>
              <a href="#capabilities">Capabilities</a>
            </div>

            <div className="fl-footer-col">
              <h4>Workspace</h4>
              <Link to="/login">Sign In / Register</Link>
              <Link to="/dashboard">Scan Dashboard</Link>
              <Link to="/dataset">Protected Assets</Link>
            </div>

            <div className="fl-footer-col">
              <h4>Architecture</h4>
              <span>FastAPI + CLIP ViT-B/32</span>
              <span>Firebase Auth &amp; Firestore</span>
              <span>YouTube Data API v3</span>
            </div>
          </div>

          <div className="fl-footer-bottom">
            <span>&copy; {new Date().getFullYear()} FrameLens. All rights reserved.</span>
            <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              pHash · CLIP ViT-B/32 · Gemini 2.0 Flash
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
