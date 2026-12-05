import React, { useState, useEffect, useRef, useMemo, useCallback, useDeferredValue } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Shield,
  Upload,
  X,
  Trash2,
  Plus,
  Search,
  LayoutGrid,
  List,
  ExternalLink,
  Loader2,
  AlertCircle,
  RefreshCw,
  Fingerprint,
  FileImage,
  FileVideo,
  FolderOpen,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import { useToast } from './context/useAppContext';
import AppShell from './components/AppShell';
import ConfirmModal from './components/ConfirmModal';
import { API_BASE, formatBytes } from './utils/mediaHelpers';
import './dataset.css';

const DatasetPage = () => {
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [assets, setAssets] = useState([]);
  const [folderPath, setFolderPath] = useState('');
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  // Filters, search, view
  const [searchQuery, setSearchQuery] = useState('');
  const deferredQuery = useDeferredValue(searchQuery);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [viewMode, setViewMode] = useState('grid');

  // Registration modal
  const [showModal, setShowModal] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processStage, setProcessStage] = useState('');
  const [modalError, setModalError] = useState('');
  const [formData, setFormData] = useState({ title: '', source: '', url: '' });
  const [selectedFile, setSelectedFile] = useState(null);
  const [modalDragging, setModalDragging] = useState(false);

  const filePreviewUrl = useMemo(
    () => (selectedFile ? URL.createObjectURL(selectedFile) : null),
    [selectedFile]
  );

  // Deletion confirmation modal
  const [assetToDelete, setAssetToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const navigate = useNavigate();
  const { addToast } = useToast();
  const fileInputRef = useRef(null);

  const fetchAssets = useCallback(async () => {
    setLoading(true);
    setFetchError('');
    try {
      const res = await fetch(`${API_BASE}/dataset/`);
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.detail || 'Failed to retrieve protected assets from Firestore.');
      }
      const data = await res.json();
      setAssets(Array.isArray(data) ? data : data.items || data.dataset || []);
      if (data.folder_path) setFolderPath(data.folder_path);
    } catch (err) {
      console.error('Failed to fetch assets', err);
      setFetchError(err.message || 'Unable to connect to the local dataset API.');
    } finally {
      setLoading(false);
    }
  }, []);

  const closeModal = useCallback(() => {
    if (isProcessing) return;
    setShowModal(false);
    setModalError('');
    setFormData({ title: '', source: '', url: '' });
    setSelectedFile(null);
  }, [isProcessing]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (!currentUser) {
        navigate('/login');
      } else {
        setUser(currentUser);
        setAuthChecking(false);
        fetchAssets();
      }
    });
    return () => unsubscribe();
  }, [navigate, fetchAssets]);

  useEffect(() => {
    if (!filePreviewUrl) return;
    return () => URL.revokeObjectURL(filePreviewUrl);
  }, [filePreviewUrl]);

  useEffect(() => {
    if (!showModal) return;
    const onKey = (e) => {
      if (e.key === 'Escape' && !isProcessing) closeModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showModal, isProcessing, closeModal]);

  const validateAndSelectFile = (file) => {
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) {
      setModalError('File exceeds the 100 MB limit.');
      return;
    }
    const validTypes = ['video/mp4', 'video/quicktime', 'image/jpeg', 'image/png'];
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!validTypes.includes(file.type) && !['mp4', 'mov', 'jpg', 'jpeg', 'png'].includes(ext)) {
      setModalError('Unsupported file format. Use MP4, MOV, JPG, or PNG.');
      return;
    }
    setSelectedFile(file);
    setModalError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile || !formData.title.trim() || !formData.source.trim()) {
      setModalError('Please enter a title, source name, and select a media file.');
      return;
    }

    setIsProcessing(true);
    setProcessStage('Extracting pHash & 512-dim CLIP embedding...');
    setModalError('');

    try {
      const isVideo =
        selectedFile.type.startsWith('video/') ||
        ['mp4', 'mov'].includes(selectedFile.name.split('.').pop()?.toLowerCase());
      const uploadUrl = isVideo ? `${API_BASE}/upload/video` : `${API_BASE}/upload/image`;

      const uploadFormData = new FormData();
      uploadFormData.append('file', selectedFile);

      const uploadRes = await fetch(uploadUrl, {
        method: 'POST',
        body: uploadFormData,
      });

      if (!uploadRes.ok) {
        const errBody = await uploadRes.json().catch(() => null);
        throw new Error(errBody?.detail || 'Media upload and feature extraction failed.');
      }
      const uploadData = await uploadRes.json();

      if (!uploadData.frames || uploadData.frames.length === 0) {
        throw new Error('Could not extract visual features from the selected file.');
      }

      const frame = uploadData.frames[0];
      setProcessStage('Saving asset to local protected folder...');

      const assetPayload = {
        id: Date.now().toString(),
        title: formData.title.trim(),
        source: formData.source.trim(),
        url: formData.url.trim() || 'Local Machine Folder',
        phash: frame.phash,
        embedding: frame.embedding,
        region_embeddings: Array.isArray(frame.region_embeddings) ? frame.region_embeddings : [],
      };

      const addRes = await fetch(`${API_BASE}/dataset/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(assetPayload),
      });

      if (!addRes.ok) {
        const errBody = await addRes.json().catch(() => null);
        throw new Error(errBody?.detail || 'Failed to register asset in local folder.');
      }

      addToast({
        title: 'Protected asset registered',
        message: `"${assetPayload.title}" is now indexed for scanning.`,
        type: 'success',
      });

      setIsProcessing(false);
      setProcessStage('');
      setShowModal(false);
      setFormData({ title: '', source: '', url: '' });
      setSelectedFile(null);
      fetchAssets();
    } catch (err) {
      console.error(err);
      setModalError(err.message || 'Asset registration failed.');
      setIsProcessing(false);
      setProcessStage('');
    }
  };

  const confirmDeleteAsset = async () => {
    if (!assetToDelete || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_BASE}/dataset/${assetToDelete.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.detail || 'Failed to delete asset.');
      }
      setAssets((prev) => prev.filter((a) => a.id !== assetToDelete.id));
      addToast({
        title: 'Asset removed',
        message: `"${assetToDelete.title}" was deleted from your protected dataset.`,
        type: 'success',
      });
      setAssetToDelete(null);
    } catch (err) {
      console.error('Delete failed', err);
      addToast({
        title: 'Deletion failed',
        message: err.message || 'Could not remove asset from local folder.',
        type: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  const uniqueSources = useMemo(() => {
    const set = new Set(assets.map((a) => a.source).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [assets]);

  const filteredAssets = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const list = assets.filter((a) => {
      if (sourceFilter !== 'all' && a.source !== sourceFilter) return false;
      if (q) {
        const hay = `${a.title || ''} ${a.source || ''} ${a.id || ''} ${a.url || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'title_asc') return (a.title || '').localeCompare(b.title || '');
      if (sortBy === 'source_asc') return (a.source || '').localeCompare(b.source || '');
      return String(b.id || '').localeCompare(String(a.id || ''), undefined, { numeric: true });
    });
  }, [assets, deferredQuery, sourceFilter, sortBy]);

  if (authChecking || !user) {
    return (
      <div className="fl-auth-loading">
        <Loader2 size={24} className="fl-spin" color="var(--accent-primary)" />
      </div>
    );
  }

  const isExternalUrl = (url) => url && (url.startsWith('http://') || url.startsWith('https://'));

  return (
    <AppShell
      user={user}
      title="Protected Asset Registry"
      subtitle="Register and manage official media fingerprints stored in your local folder"
      actions={
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            className="fl-btn fl-btn-secondary fl-btn-sm"
            onClick={fetchAssets}
            disabled={loading}
            title="Scan local folder for newly added files"
          >
            <RefreshCw size={14} className={loading ? 'fl-spin' : ''} />
            <span>Sync Folder</span>
          </button>
          <button
            type="button"
            className="fl-btn fl-btn-primary fl-btn-sm"
            onClick={() => setShowModal(true)}
          >
            <Plus size={15} />
            <span>Register Asset</span>
          </button>
        </div>
      }
    >
      {/* Registration Modal */}
      {showModal && (
        <div
          className="fl-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="register-modal-title"
          onClick={closeModal}
        >
          <div className="fl-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="fl-modal-head">
              <div>
                <span className="fl-badge fl-badge-accent" style={{ marginBottom: '0.375rem' }}>
                  LOCAL FOLDER INDEXING
                </span>
                <h2 id="register-modal-title" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
                  Register Protected Asset
                </h2>
              </div>
              <button
                type="button"
                className="fl-icon-btn"
                onClick={closeModal}
                disabled={isProcessing}
                aria-label="Close registration modal"
              >
                <X size={16} />
              </button>
            </div>

            <form className="fl-modal-form" onSubmit={handleSubmit}>
              <div className="fl-field">
                <label className="fl-label" htmlFor="asset-title">
                  Asset Title
                </label>
                <input
                  id="asset-title"
                  type="text"
                  className="fl-input"
                  placeholder="e.g. Matchday 12 Winning Goal Clip"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  required
                />
              </div>

              <div className="fl-field">
                <label className="fl-label" htmlFor="asset-source">
                  Rights Holder / Source Name
                </label>
                <input
                  id="asset-source"
                  type="text"
                  className="fl-input"
                  placeholder="e.g. Official Club Archive"
                  value={formData.source}
                  onChange={(e) => setFormData({ ...formData, source: e.target.value })}
                  required
                />
              </div>

              <div className="fl-field">
                <label className="fl-label" htmlFor="asset-url">
                  Canonical URL <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
                </label>
                <input
                  id="asset-url"
                  type="url"
                  className="fl-input"
                  placeholder="https://example.com/official-media"
                  value={formData.url}
                  onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                />
              </div>

              <div className="fl-field">
                <label className="fl-label">Original Media File</label>
                <div
                  className={`fl-modal-dropzone ${modalDragging ? 'dragging' : ''} ${
                    selectedFile ? 'has-file' : ''
                  }`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setModalDragging(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setModalDragging(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setModalDragging(false);
                    if (e.dataTransfer.files?.[0]) {
                      validateAndSelectFile(e.dataTransfer.files[0]);
                    }
                  }}
                  onClick={() => !isProcessing && fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !isProcessing) {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                >
                  {selectedFile ? (
                    <div className="fl-modal-file-preview">
                      {filePreviewUrl && selectedFile.type.startsWith('image/') ? (
                        <img src={filePreviewUrl} alt={selectedFile.name} />
                      ) : selectedFile.type.startsWith('video/') ? (
                        <FileVideo size={28} color="var(--accent-primary)" />
                      ) : (
                        <FileImage size={28} color="var(--accent-primary)" />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="fl-modal-file-name">{selectedFile.name}</div>
                        <div className="fl-modal-file-size tabular-nums">
                          {formatBytes(selectedFile.size)}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="fl-modal-drop-empty">
                      <Upload size={22} color="var(--accent-primary)" />
                      <span>Click or drop JPG, PNG, MP4, or MOV (max 100 MB)</span>
                    </div>
                  )}

                  <input
                    type="file"
                    ref={fileInputRef}
                    style={{ display: 'none' }}
                    onChange={(e) => validateAndSelectFile(e.target.files?.[0])}
                    accept=".mp4,.mov,.jpg,.jpeg,.png"
                  />
                </div>
              </div>

              {modalError && (
                <div className="fl-inline-error" role="alert" style={{ marginTop: 0 }}>
                  <AlertCircle size={16} />
                  <span>{modalError}</span>
                </div>
              )}

              {isProcessing && processStage && (
                <div className="fl-modal-status" role="status">
                  <Loader2 size={15} className="fl-spin" />
                  <span>{processStage}</span>
                </div>
              )}

              <div className="fl-modal-actions">
                <button
                  type="button"
                  className="fl-btn fl-btn-secondary"
                  onClick={closeModal}
                  disabled={isProcessing}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="fl-btn fl-btn-primary"
                  disabled={isProcessing}
                >
                  {isProcessing ? (
                    <>
                      <Loader2 size={15} className="fl-spin" />
                      <span>Indexing Asset...</span>
                    </>
                  ) : (
                    <span>Register Protected Asset</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={Boolean(assetToDelete)}
        title="Remove Protected Asset"
        description={
          assetToDelete
            ? `Are you sure you want to delete "${assetToDelete.title}" (${assetToDelete.source}) from your local protected folder? Future scans will no longer match against this asset.`
            : ''
        }
        confirmLabel="Delete Asset"
        loading={deleting}
        onConfirm={confirmDeleteAsset}
        onCancel={() => !deleting && setAssetToDelete(null)}
      />

      {/* Local Folder Path Bar */}
      {folderPath && (
        <section className="fl-card fl-folder-bar" aria-label="Local protected folder location">
          <div className="fl-folder-bar-left">
            <FolderOpen size={17} color="var(--accent-primary)" style={{ flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <div className="fl-folder-bar-title">Local Protected Assets Folder</div>
              <div className="fl-folder-bar-path mono" title={folderPath}>
                {folderPath}
              </div>
            </div>
          </div>
          <span className="fl-badge fl-badge-neutral">Auto-syncs local JPG, PNG, MP4, MOV</span>
        </section>
      )}

      {/* Summary Strip */}
      <section className="fl-dataset-summary fl-stagger-grid">
        <div className="fl-card fl-dataset-stat">
          <span className="fl-dataset-stat-label">Registered Assets</span>
          <strong className="fl-dataset-stat-val tabular-nums">
            {loading ? '—' : assets.length}
          </strong>
        </div>
        <div className="fl-card fl-dataset-stat">
          <span className="fl-dataset-stat-label">Distinct Sources</span>
          <strong className="fl-dataset-stat-val tabular-nums">
            {loading ? '—' : uniqueSources.length}
          </strong>
        </div>
        <div className="fl-card fl-dataset-stat">
          <span className="fl-dataset-stat-label">Stored Vectors</span>
          <strong className="fl-dataset-stat-val mono">pHash + 512d CLIP</strong>
        </div>
      </section>

      {/* Toolbar */}
      <section className="fl-card fl-dataset-toolbar" aria-label="Filter and view controls">
        <div className="fl-search-input-wrap">
          <Search size={16} className="fl-search-icon" />
          <input
            type="search"
            className="fl-input fl-search-input"
            placeholder="Search assets by title, source, ID, or URL..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search protected assets"
          />
        </div>

        <div className="fl-dataset-controls">
          <select
            className="fl-select"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filter by source"
          >
            <option value="all">All Sources</option>
            {uniqueSources.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>

          <select
            className="fl-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort protected assets"
          >
            <option value="newest">Newest First</option>
            <option value="title_asc">Title A–Z</option>
            <option value="source_asc">Source A–Z</option>
          </select>

          <div className="fl-view-toggle" role="group" aria-label="View layout">
            <button
              type="button"
              className={`fl-icon-btn ${viewMode === 'grid' ? 'active' : ''}`}
              onClick={() => setViewMode('grid')}
              aria-label="Card grid view"
              title="Card view"
            >
              <LayoutGrid size={16} />
            </button>
            <button
              type="button"
              className={`fl-icon-btn ${viewMode === 'table' ? 'active' : ''}`}
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              title="Table view"
            >
              <List size={16} />
            </button>
          </div>
        </div>
      </section>

      {/* Content */}
      {loading ? (
        <div className="fl-asset-grid">
          {[1, 2, 3].map((n) => (
            <div key={n} className="fl-card fl-asset-card">
              <div className="fl-skeleton" style={{ height: 22, width: '65%', marginBottom: 12 }} />
              <div className="fl-skeleton" style={{ height: 16, width: '40%', marginBottom: 18 }} />
              <div className="fl-skeleton" style={{ height: 34, width: '100%' }} />
            </div>
          ))}
        </div>
      ) : fetchError ? (
        <div className="fl-card fl-dataset-empty">
          <AlertCircle size={32} color="var(--danger)" />
          <h3>Unable to load protected assets</h3>
          <p>{fetchError}</p>
          <button type="button" className="fl-btn fl-btn-secondary" onClick={fetchAssets}>
            <RefreshCw size={15} />
            <span>Retry</span>
          </button>
        </div>
      ) : assets.length === 0 ? (
        <div className="fl-card fl-dataset-empty">
          <div className="fl-dataset-empty-icon">
            <Shield size={28} />
          </div>
          <h3>No protected assets registered yet</h3>
          <p>
            Upload official club photos or video frames to generate pHash and CLIP fingerprints in
            Firestore.
          </p>
          <button
            type="button"
            className="fl-btn fl-btn-primary"
            onClick={() => setShowModal(true)}
          >
            <Plus size={16} />
            <span>Register First Asset</span>
          </button>
        </div>
      ) : filteredAssets.length === 0 ? (
        <div className="fl-card fl-dataset-empty">
          <Search size={28} color="var(--text-muted)" />
          <h3>No assets match your search</h3>
          <p>Clear your search query or source filter to view all registered assets.</p>
          <button
            type="button"
            className="fl-btn fl-btn-secondary fl-btn-sm"
            onClick={() => {
              setSearchQuery('');
              setSourceFilter('all');
            }}
          >
            Reset Filters
          </button>
        </div>
      ) : viewMode === 'table' ? (
        <div className="fl-card fl-asset-table-wrap">
          <table className="fl-asset-table">
            <thead>
              <tr>
                <th>Asset Title</th>
                <th>Source</th>
                <th>Document ID</th>
                <th>pHash Fingerprint</th>
                <th>Reference URL</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAssets.map((asset) => (
                <tr key={asset.id}>
                  <td>
                    <div className="fl-table-title">{asset.title}</div>
                  </td>
                  <td>
                    <span className="fl-badge fl-badge-dataset">{asset.source}</span>
                  </td>
                  <td className="mono tabular-nums" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {asset.id}
                  </td>
                  <td className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    {asset.phash ? `${String(asset.phash).slice(0, 12)}…` : '—'}
                  </td>
                  <td>
                    {isExternalUrl(asset.url) ? (
                      <a
                        href={asset.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="fl-asset-ext-link"
                      >
                        <span>Open Link</span>
                        <ExternalLink size={12} />
                      </a>
                    ) : (
                      <span style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                        {asset.url || 'Internal Source'}
                      </span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className="fl-btn fl-btn-danger fl-btn-sm"
                      onClick={() => setAssetToDelete(asset)}
                    >
                      <Trash2 size={13} />
                      <span>Delete</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="fl-asset-grid fl-stagger-grid">
          {filteredAssets.map((asset) => (
            <article key={asset.id} className="fl-card fl-card-interactive fl-asset-card">
              <div className="fl-asset-card-top">
                <span className="fl-badge fl-badge-dataset">{asset.source}</span>
                <span className="mono tabular-nums fl-asset-id" title={`Document ID: ${asset.id}`}>
                  #{String(asset.id).slice(-6)}
                </span>
              </div>

              <h3 className="fl-asset-title">{asset.title}</h3>

              <div className="fl-asset-meta-box">
                <div className="fl-asset-meta-row">
                  <Fingerprint size={14} color="var(--accent-primary)" />
                  <span className="mono">
                    pHash: {asset.phash ? String(asset.phash).slice(0, 14) : 'Indexed'}
                  </span>
                </div>
                <div className="fl-asset-url-row">
                  {isExternalUrl(asset.url) ? (
                    <a
                      href={asset.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="fl-asset-ext-link"
                    >
                      <span>{asset.url}</span>
                      <ExternalLink size={12} style={{ flexShrink: 0 }} />
                    </a>
                  ) : (
                    <span className="fl-asset-internal">{asset.url || 'Internal Source'}</span>
                  )}
                </div>
              </div>

              <div className="fl-asset-card-foot">
                <span className="fl-asset-vec-tag mono">512-dim CLIP</span>
                <button
                  type="button"
                  className="fl-btn fl-btn-danger fl-btn-sm"
                  onClick={() => setAssetToDelete(asset)}
                >
                  <Trash2 size={13} />
                  <span>Delete</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
};

export default DatasetPage;
