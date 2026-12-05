import React, { useMemo, useState, useCallback } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Maximize2,
  ExternalLink,
  ScanSearch,
  Database,
  MonitorPlay,
  X,
  Sparkles,
  Cpu,
} from 'lucide-react';
import { RiskBadge, ConfidenceBadge, SourceBadge } from './components/StatusBadge';
import { isFallbackAnalysis } from './utils/mediaHelpers';
import './propagation.css';

const OriginNode = React.memo(({ data }) => {
  return (
    <div className="pg-origin-node">
      <div className="pg-origin-badge">
        <ScanSearch size={13} />
        <span>SCANNED ASSET</span>
      </div>
      <div className="pg-origin-title" title={data.title}>
        {data.title}
      </div>
      <div className="pg-origin-sub tabular-nums">
        {data.matchCount} detected source{data.matchCount === 1 ? '' : 's'}
      </div>
      <Handle type="source" position={Position.Bottom} className="pg-handle" />
    </div>
  );
});

const MatchNode = React.memo(({ data, selected }) => {
  const { match } = data;
  const isYouTube = (match.source || '').toLowerCase() === 'youtube';
  const risk = (match.risk_level || '').toLowerCase();
  const simPercent = match.similarity != null ? `${(match.similarity * 100).toFixed(1)}%` : '—';

  return (
    <div
      className={`pg-match-node ${isYouTube ? 'source-yt' : 'source-ds'} ${
        risk ? `risk-${risk}` : ''
      } ${selected ? 'selected' : ''}`}
    >
      <Handle type="target" position={Position.Top} className="pg-handle" />
      <div className="pg-match-top">
        <span className={`pg-match-source-pill ${isYouTube ? 'yt' : 'ds'}`}>
          {isYouTube ? <MonitorPlay size={11} /> : <Database size={11} />}
          <span>{match.source || 'Dataset'}</span>
        </span>
        <span className="pg-match-sim mono tabular-nums">{simPercent}</span>
      </div>
      <div className="pg-match-title" title={match.title || match.id}>
        {match.title || match.id || 'Untitled Match'}
      </div>
      <div className="pg-match-foot">
        <span className="mono">pHash: {match.phash_distance ?? '—'}</span>
        {match.risk_level && (
          <span className={`pg-risk-pill ${risk}`}>
            {match.risk_level.toUpperCase()}
          </span>
        )}
      </div>
    </div>
  );
});

const nodeTypes = {
  origin: OriginNode,
  match: MatchNode,
};

const PropagationGraphInner = ({ matches = [], originalTitle = 'Scanned Content' }) => {
  const [selectedMatchIndex, setSelectedMatchIndex] = useState(null);
  const { fitView } = useReactFlow();

  const selectedMatch = useMemo(() => {
    if (selectedMatchIndex === null) return null;
    return matches[selectedMatchIndex] || null;
  }, [matches, selectedMatchIndex]);

  const { nodes, edges } = useMemo(() => {
    if (!matches.length) return { nodes: [], edges: [] };

    const colsPerRow = Math.min(matches.length, 4);
    const hGap = 250;
    const vGap = 155;
    const originX = 0;
    const originY = 0;

    const originNode = {
      id: 'origin',
      type: 'origin',
      position: { x: originX - 115, y: originY },
      data: {
        title: originalTitle,
        matchCount: matches.length,
      },
      draggable: true,
    };

    const childNodes = matches.map((match, idx) => {
      const row = Math.floor(idx / colsPerRow);
      const col = idx % colsPerRow;
      const itemsInRow = Math.min(colsPerRow, matches.length - row * colsPerRow);
      const rowWidth = (itemsInRow - 1) * hGap;
      const x = -rowWidth / 2 + col * hGap - 110;
      const y = 175 + row * vGap;

      return {
        id: `match-${idx}`,
        type: 'match',
        position: { x, y },
        data: { match, index: idx },
        draggable: true,
      };
    });

    const childEdges = matches.map((match, idx) => {
      const risk = (match.risk_level || '').toLowerCase();
      const isYouTube = (match.source || '').toLowerCase() === 'youtube';
      let strokeColor = isYouTube ? '#ef4444' : '#38bdf8';
      if (risk === 'high') strokeColor = '#ef4444';
      else if (risk === 'medium') strokeColor = '#f59e0b';
      else if (risk === 'low') strokeColor = '#10b981';

      return {
        id: `edge-${idx}`,
        source: 'origin',
        target: `match-${idx}`,
        type: 'smoothstep',
        animated: risk === 'high' || isYouTube,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor,
          width: 16,
          height: 16,
        },
        style: {
          stroke: strokeColor,
          strokeWidth: 2,
          opacity: 0.85,
        },
      };
    });

    return {
      nodes: [originNode, ...childNodes],
      edges: childEdges,
    };
  }, [matches, originalTitle]);

  const handleNodeClick = useCallback((_, node) => {
    if (node.type === 'match' && typeof node.data?.index === 'number') {
      setSelectedMatchIndex(node.data.index);
    } else {
      setSelectedMatchIndex(null);
    }
  }, []);

  const handleFitView = useCallback(() => {
    fitView({ padding: 0.25, duration: 300 });
  }, [fitView]);

  if (!matches.length) return null;

  const fallbackUsed = selectedMatch ? isFallbackAnalysis(selectedMatch) : false;

  return (
    <div className="pg-container fl-card">
      <div className="pg-toolbar">
        <div className="pg-legend">
          <span className="pg-legend-item">
            <span className="pg-dot origin" /> Scanned Asset
          </span>
          <span className="pg-legend-item">
            <span className="pg-dot dataset" /> Firestore Dataset
          </span>
          <span className="pg-legend-item">
            <span className="pg-dot youtube" /> YouTube Match
          </span>
        </div>

        <div className="pg-toolbar-actions">
          <span className="pg-hint">Click any node to inspect details</span>
          <button
            type="button"
            className="fl-btn fl-btn-secondary fl-btn-sm"
            onClick={handleFitView}
          >
            <Maximize2 size={14} />
            <span>Fit to Screen</span>
          </button>
        </div>
      </div>

      <div className="pg-stage-layout">
        <div className="pg-wrapper">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodeClick={handleNodeClick}
            fitView
            fitViewOptions={{ padding: 0.25 }}
            nodesConnectable={false}
            panOnDrag={true}
            zoomOnScroll={true}
            minZoom={0.35}
            maxZoom={1.75}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="var(--graph-dot)" variant="dots" gap={22} size={1.2} />
            <Controls className="pg-controls" showInteractive={false} />
            <MiniMap
              className="pg-minimap"
              pannable
              zoomable
              nodeColor={(n) => {
                if (n.type === 'origin') return '#38bdf8';
                return n.data?.match?.source === 'YouTube' ? '#ef4444' : '#3b82f6';
              }}
            />
          </ReactFlow>
        </div>

        {selectedMatch && (
          <aside className="pg-inspector" aria-label="Selected node details">
            <div className="pg-inspector-head">
              <SourceBadge source={selectedMatch.source} />
              <button
                type="button"
                className="fl-icon-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => setSelectedMatchIndex(null)}
                aria-label="Close node details"
              >
                <X size={14} />
              </button>
            </div>

            <h4 className="pg-inspector-title">{selectedMatch.title || selectedMatch.id}</h4>

            <div className="pg-inspector-metrics">
              <div className="pg-inspector-metric">
                <span>CLIP Similarity</span>
                <strong className="mono tabular-nums">
                  {((selectedMatch.similarity || 0) * 100).toFixed(2)}%
                </strong>
              </div>
              <div className="pg-inspector-metric">
                <span>pHash Distance</span>
                <strong className="mono tabular-nums">
                  {selectedMatch.phash_distance ?? '—'}
                </strong>
              </div>
            </div>

            <div className="pg-inspector-badges">
              <ConfidenceBadge similarity={selectedMatch.similarity} />
              <RiskBadge level={selectedMatch.risk_level} />
            </div>

            {selectedMatch.modification_type && (
              <div className="pg-inspector-block">
                <span className="pg-inspector-label">Modification Type</span>
                <span className="pg-inspector-val" style={{ textTransform: 'capitalize' }}>
                  {selectedMatch.modification_type}
                </span>
              </div>
            )}

            {selectedMatch.recommendation && (
              <div className="pg-inspector-block">
                <span className="pg-inspector-label">
                  {fallbackUsed ? (
                    <>
                      <Cpu size={12} /> CLIP Similarity Fallback
                    </>
                  ) : (
                    <>
                      <Sparkles size={12} /> Gemini Assessment
                    </>
                  )}
                </span>
                <p className="pg-inspector-rec">{selectedMatch.recommendation}</p>
              </div>
            )}

            {selectedMatch.url && selectedMatch.url !== 'Internal Source' && (
              <a
                href={selectedMatch.url}
                target="_blank"
                rel="noopener noreferrer"
                className="fl-btn fl-btn-secondary fl-btn-sm"
                style={{ width: '100%' }}
              >
                <span>Open Source Link</span>
                <ExternalLink size={13} />
              </a>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};

const PropagationGraph = (props) => (
  <ReactFlowProvider>
    <PropagationGraphInner {...props} />
  </ReactFlowProvider>
);

export default PropagationGraph;
