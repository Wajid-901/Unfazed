import React, { useEffect, useState } from 'react';
import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult
} from 'firebase/auth';
import { isFirebaseEnabled, firebaseAuth, googleProvider } from '../../firebase';
import { useAuth } from '../../context/AuthContext';

const ROLE_KEY = 'unfazed_google_role';
const REDIRECT_KEY = 'unfazed_redirect_to';

// Removes the redirect-resume context on every terminal outcome, so stale
// keys never leak into a later sign-in.
export const clearGoogleSessionKeys = () => {
  sessionStorage.removeItem(ROLE_KEY);
  sessionStorage.removeItem(REDIRECT_KEY);
};

const isPopupCancelled = (err) =>
  err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request';

const messageFor = (err) =>
  err?.response?.data?.message ||
  (err?.code === 'auth/operation-not-allowed'
    ? 'Google sign-in is not enabled for this app. Please use email and password.'
    : err?.code === 'auth/unauthorized-domain'
    ? 'This app is not authorized for Google sign-in. The origin must be added in the Firebase console.'
    : err?.code === 'auth/network-request-failed'
    ? 'Could not reach Google. Check your connection and try again.'
    : 'Google sign-in failed. Please try again or use email and password.');

const GoogleIcon = () => (
  <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

const GoogleButton = ({ role, navigateTo, redirectTo, onError }) => {
  const { googleLogin } = useAuth();
  const [busy, setBusy] = useState(false);

  const getSessionRole = () => sessionStorage.getItem(ROLE_KEY) || role;

  // Exchange a signed-in Firebase user for the app's own session, then hand
  // the authenticated user to the page-level navigation callback.
  const exchange = async (firebaseUser) => {
    const idToken = await firebaseUser.getIdToken();
    const data = await googleLogin(idToken, getSessionRole());
    if (!data?.success) {
      clearGoogleSessionKeys();
      throw new Error('Google sign-in failed on the server. Please try again.');
    }
    navigateTo(data.user);
    clearGoogleSessionKeys();
  };

  // Redirect-resume: runs once on mount after a full-page round trip to
  // Google. The role comes from sessionStorage, not the mounted tab.
  useEffect(() => {
    if (!isFirebaseEnabled || !firebaseAuth) return;
    let cancelled = false;
    getRedirectResult(firebaseAuth)
      .then(async (res) => {
        if (cancelled) return;
        if (res?.user) {
          try {
            await exchange(res.user);
          } catch (err) {
            clearGoogleSessionKeys();
            onError?.(messageFor(err));
          }
        } else {
          clearGoogleSessionKeys();
        }
      })
      .catch((err) => {
        clearGoogleSessionKeys();
        if (!cancelled && !isPopupCancelled(err)) onError?.(messageFor(err));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClick = async () => {
    if (!isFirebaseEnabled || !firebaseAuth || !googleProvider) return;
    setBusy(true);
    clearGoogleSessionKeys();

    let res;
    try {
      res = await signInWithPopup(firebaseAuth, googleProvider);
    } catch (err) {
      if (isPopupCancelled(err)) {
        setBusy(false);
        return;
      }
      if (err?.code === 'auth/popup-blocked') {
        // Only a genuinely blocked popup falls back to the full-page
        // redirect; other errors surface immediately. Persist the resume
        // context BEFORE falling back.
        sessionStorage.setItem(ROLE_KEY, role);
        if (redirectTo) sessionStorage.setItem(REDIRECT_KEY, redirectTo);
        try {
          await signInWithRedirect(firebaseAuth, googleProvider);
        } catch (redirectErr) {
          clearGoogleSessionKeys();
          onError?.(messageFor(redirectErr));
          setBusy(false);
        }
        return;
      }
      // operation-not-allowed / unauthorized-domain / etc.: show the error
      // now instead of a slow redirect round trip.
      clearGoogleSessionKeys();
      onError?.(messageFor(err));
      setBusy(false);
      return;
    }

    try {
      await exchange(res.user);
    } catch (err) {
      onError?.(messageFor(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-5">
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-[#E8E4DC]" />
        </div>
        <div className="relative flex justify-center text-[11px]">
          <span className="px-3 bg-white text-[#9C9890]">or</span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleClick}
        disabled={!isFirebaseEnabled || busy}
        title={isFirebaseEnabled ? undefined : 'Google sign-in is unavailable'}
        className="mt-4 w-full flex items-center justify-center gap-2.5 border border-[#E8E4DC] bg-white hover:bg-[#FAF8F4] text-[#1C1C1A] text-sm font-semibold py-2.5 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <GoogleIcon />
        {busy ? 'Signing in with Google...' : 'Continue with Google'}
      </button>
    </div>
  );
};

export default GoogleButton;
