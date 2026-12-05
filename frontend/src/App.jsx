import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import LandingPage from './LandingPage';
import LoginPage from './LoginPage';

const loadUploadPage = () => import('./UploadPage');
const loadResultsPage = () => import('./ResultsPage');
const loadDatasetPage = () => import('./DatasetPage');

const UploadPage = lazy(loadUploadPage);
const ResultsPage = lazy(loadResultsPage);
const DatasetPage = lazy(loadDatasetPage);

const RouteLoader = () => (
  <div
    style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'var(--bg-canvas)',
    }}
  >
    <Loader2 size={24} className="fl-spin" color="var(--accent-primary)" />
  </div>
);

function App() {
  useEffect(() => {
    // Prefetch workspace route chunks during browser idle time for instant navigation
    const prefetch = () => {
      loadUploadPage();
      loadDatasetPage();
      loadResultsPage();
    };
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const id = window.requestIdleCallback(prefetch, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(prefetch, 900);
    return () => clearTimeout(timer);
  }, []);

  return (
    <ThemeProvider>
      <ToastProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteLoader />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/dashboard" element={<UploadPage />} />
              <Route path="/results" element={<ResultsPage />} />
              <Route path="/dataset" element={<DatasetPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
