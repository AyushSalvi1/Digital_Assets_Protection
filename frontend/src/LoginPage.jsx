import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  ArrowLeft,
  ShieldCheck,
  Fingerprint,
  Sparkles,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  onAuthStateChanged,
} from 'firebase/auth';
import { auth } from './firebase';
import BrandLogo from './components/BrandLogo';
import ThemeToggle from './components/ThemeToggle';
import './login.css';

const getFriendlyError = (errorCode) => {
  switch (errorCode) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please verify your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a moment before trying again.';
    default:
      return 'Authentication failed. Please try again.';
  }
};

const LoginPage = () => {
  const [activeTab, setActiveTab] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setCurrentUser(u);
    });
    return () => unsub();
  }, []);

  const handleAuth = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }

    if (activeTab === 'signup') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      if (activeTab === 'login') {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      } else {
        await createUserWithEmailAndPassword(auth, trimmedEmail, password);
      }
      navigate('/dashboard');
    } catch (err) {
      setError(getFriendlyError(err.code));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Enter your email address first to receive a reset link.');
      return;
    }
    setResetLoading(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setSuccess('Password reset instructions sent to your email.');
    } catch (err) {
      setError(getFriendlyError(err.code));
    } finally {
      setResetLoading(false);
    }
  };

  const switchTab = (tab) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    setError('');
    setSuccess('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  return (
    <div className="fl-auth-page">
      {/* Left Brand & Architecture Column */}
      <aside className="fl-auth-aside">
        <div className="fl-auth-aside-grid" aria-hidden="true" />
        <div className="fl-auth-aside-top">
          <Link to="/" style={{ textDecoration: 'none' }}>
            <BrandLogo size={30} />
          </Link>
        </div>

        <div className="fl-auth-aside-body">
          <span className="fl-badge fl-badge-accent" style={{ width: 'fit-content' }}>
            Rights Operations Console
          </span>
          <h1 className="fl-auth-headline">
            Protect official sports media with precision AI.
          </h1>
          <p className="fl-auth-lead">
            Access FrameLens to scan media against your Firestore registry and YouTube, inspect
            similarity scores, and review Gemini risk assessments.
          </p>

          <div className="fl-auth-feature-list">
            <div className="fl-auth-feature">
              <div className="fl-auth-feature-icon"><Fingerprint size={17} /></div>
              <div>
                <div className="fl-auth-feature-title">Two-Stage Verification</div>
                <div className="fl-auth-feature-desc">pHash candidate filter + CLIP ViT-B/32 embeddings</div>
              </div>
            </div>

            <div className="fl-auth-feature">
              <div className="fl-auth-feature-icon"><Sparkles size={17} /></div>
              <div>
                <div className="fl-auth-feature-title">Gemini AI Risk Analysis</div>
                <div className="fl-auth-feature-desc">Modification classification and action guidance</div>
              </div>
            </div>

            <div className="fl-auth-feature">
              <div className="fl-auth-feature-icon"><ShieldCheck size={17} /></div>
              <div>
                <div className="fl-auth-feature-title">Firebase Security</div>
                <div className="fl-auth-feature-desc">Authenticated access to protected asset datasets</div>
              </div>
            </div>
          </div>
        </div>

        <div className="fl-auth-aside-footer mono">
          pHash · CLIP ViT-B/32 · Firestore · YouTube v3
        </div>
      </aside>

      {/* Right Authentication Panel */}
      <main className="fl-auth-main">
        <div className="fl-auth-topbar">
          <Link to="/" className="fl-btn fl-btn-ghost fl-btn-sm">
            <ArrowLeft size={15} />
            <span>Back to Overview</span>
          </Link>
          <ThemeToggle />
        </div>

        <div className="fl-auth-card-wrap">
          <div className="fl-card fl-auth-card fl-page-enter">
            {currentUser && (
              <div className="fl-auth-session-banner">
                <span>
                  Signed in as <strong>{currentUser.email}</strong>
                </span>
                <button
                  type="button"
                  className="fl-btn fl-btn-secondary fl-btn-sm"
                  onClick={() => navigate('/dashboard')}
                >
                  Open Console
                </button>
              </div>
            )}

            <div className="fl-auth-header">
              <h2 className="fl-auth-title">
                {activeTab === 'login' ? 'Sign in to FrameLens' : 'Create your account'}
              </h2>
              <p className="fl-auth-subtitle">
                {activeTab === 'login'
                  ? 'Enter your credentials to access the operations workspace.'
                  : 'Register an operator account to manage protected assets.'}
              </p>
            </div>

            <div className="fl-auth-tabs" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'login'}
                className={`fl-auth-tab ${activeTab === 'login' ? 'active' : ''}`}
                onClick={() => switchTab('login')}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'signup'}
                className={`fl-auth-tab ${activeTab === 'signup' ? 'active' : ''}`}
                onClick={() => switchTab('signup')}
              >
                Create Account
              </button>
            </div>

            <form className="fl-auth-form" onSubmit={handleAuth} noValidate>
              <div className="fl-field">
                <label className="fl-label" htmlFor="auth-email">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  className="fl-input"
                  placeholder="operator@organization.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="fl-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="fl-label" htmlFor="auth-password">
                    Password
                  </label>
                  {activeTab === 'login' && (
                    <button
                      type="button"
                      className="fl-auth-forgot"
                      onClick={handleResetPassword}
                      disabled={resetLoading}
                    >
                      {resetLoading ? 'Sending...' : 'Forgot password?'}
                    </button>
                  )}
                </div>
                <div className="fl-password-wrap">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    className="fl-input"
                    style={{ paddingRight: '2.75rem' }}
                    placeholder="Enter password"
                    autoComplete={activeTab === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="fl-password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {activeTab === 'signup' && (
                <div className="fl-field">
                  <label className="fl-label" htmlFor="auth-confirm-password">
                    Confirm Password
                  </label>
                  <div className="fl-password-wrap">
                    <input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      className="fl-input"
                      style={{ paddingRight: '2.75rem' }}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="fl-password-toggle"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="fl-auth-alert fl-auth-alert-error" role="alert">
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>{error}</span>
                </div>
              )}

              {success && (
                <div className="fl-auth-alert fl-auth-alert-success" role="status">
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>{success}</span>
                </div>
              )}

              <button
                type="submit"
                className="fl-btn fl-btn-primary fl-btn-lg"
                style={{ width: '100%', marginTop: '0.25rem' }}
                disabled={loading}
              >
                {loading && <Loader2 size={17} className="fl-spin" />}
                <span>
                  {loading
                    ? activeTab === 'login'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : activeTab === 'login'
                      ? 'Sign In'
                      : 'Create Account'}
                </span>
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};

export default LoginPage;
