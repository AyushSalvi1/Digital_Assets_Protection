import React from 'react';

export const RiskBadge = ({ level }) => {
  const normalized = (level || 'pending').toLowerCase();
  let cls = 'fl-badge-neutral';
  let text = 'Pending Analysis';

  if (normalized === 'high') {
    cls = 'fl-badge-danger';
    text = 'High Risk';
  } else if (normalized === 'medium') {
    cls = 'fl-badge-warning';
    text = 'Medium Risk';
  } else if (normalized === 'low') {
    cls = 'fl-badge-success';
    text = 'Low Risk';
  } else if (normalized === 'unverified') {
    cls = 'fl-badge-neutral';
    text = 'Unverified';
  } else if (normalized === 'unknown') {
    cls = 'fl-badge-neutral';
    text = 'Unknown Risk';
  }

  return <span className={`fl-badge ${cls}`}>{text}</span>;
};

export const ConfidenceBadge = ({ similarity }) => {
  const value = Number(similarity || 0);
  if (value >= 0.85) {
    return <span className="fl-badge fl-badge-danger">HIGH CONFIDENCE</span>;
  }
  if (value >= 0.5) {
    return <span className="fl-badge fl-badge-warning">POSSIBLE MATCH</span>;
  }
  return <span className="fl-badge fl-badge-neutral">LOW SIMILARITY</span>;
};

export const SourceBadge = ({ source }) => {
  const isYouTube = (source || '').toLowerCase() === 'youtube';
  return (
    <span className={`fl-badge ${isYouTube ? 'fl-badge-youtube' : 'fl-badge-dataset'}`}>
      {source || 'Dataset'}
    </span>
  );
};

export const VerificationBadge = ({ status }) => {
  const s = (status || '').toUpperCase();
  let cls = 'fl-badge-neutral';
  if (s === 'VERIFIED VISUAL MATCH') cls = 'fl-badge-danger';
  else if (s === 'POSSIBLE VISUAL MATCH') cls = 'fl-badge-warning';
  else if (s === 'THUMBNAIL SIMILARITY ONLY') cls = 'fl-badge-warning';
  else if (s === 'SEARCH CANDIDATE') cls = 'fl-badge-accent';
  else if (s === 'NO MATCHING EVIDENCE FOUND') cls = 'fl-badge-success';
  else if (s === 'NOT VERIFIED') cls = 'fl-badge-neutral';

  return <span className={`fl-badge ${cls}`}>{s || 'NOT VERIFIED'}</span>;
};
