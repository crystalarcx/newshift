import React, { useState, useEffect } from 'react';
import { Clock, FileSpreadsheet, LogIn, LogOut, Loader2, Coins, AlertCircle, X } from 'lucide-react';
import { OvertimeRecord } from '../types';
import { auth, provider } from '../lib/firebase';
import { signInWithPopup, signInWithRedirect, getRedirectResult, signOut } from 'firebase/auth';

interface NavbarProps {
  activeTab: 'generator' | 'script';
  setActiveTab: (tab: 'generator' | 'script') => void;
  recordCount: number;
  totalHours: number;
  weekdayHours: number;
  weekendHours: number;
  records: OvertimeRecord[];
  setRecords: (records: OvertimeRecord[]) => void;
  user: any;
}

const REDIRECT_PENDING_KEY = 'chimei_auth_redirect_pending';
let redirectCheckStarted = false;
let helperIframe: HTMLIFrameElement | null = null;

const isEmbeddedIframe = (): boolean => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
};

const tryRestoreWindowOpen = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (typeof window.open === 'function') return true;

  // 1. Try Window.prototype.open (Firefox / Safari)
  try {
    const protoOpen = typeof Window !== 'undefined' ? Window.prototype?.open : undefined;
    if (typeof protoOpen === 'function') {
      Object.defineProperty(window, 'open', {
        value: protoOpen.bind(window),
        writable: true,
        configurable: true,
      });
      if (typeof window.open === 'function') return true;
    }
  } catch {
    // window.open may be non-configurable
  }

  // 2. Recover native open() from a clean same-origin iframe and bind `this`
  // to the top `window` so popup.opener === window for Firebase Auth handshake.
  try {
    if (!helperIframe || !document.body.contains(helperIframe)) {
      helperIframe = document.createElement('iframe');
      helperIframe.setAttribute('aria-hidden', 'true');
      helperIframe.tabIndex = -1;
      helperIframe.className = 'hidden';
      document.body.appendChild(helperIframe);
    }
    const iframeWin = helperIframe.contentWindow;
    if (iframeWin && typeof iframeWin.open === 'function') {
      const nativeOpen = iframeWin.open;
      Object.defineProperty(window, 'open', {
        value: (url?: string | URL, target?: string, features?: string) =>
          nativeOpen.call(window, url, target, features),
        writable: true,
        configurable: true,
      });
      if (typeof window.open === 'function') return true;
    } else if (helperIframe && document.body.contains(helperIframe)) {
      document.body.removeChild(helperIframe);
      helperIframe = null;
    }
  } catch {
    // window.open may be non-configurable
  }

  return false;
};

const isMissingWindowOpenError = (error: unknown): boolean => {
  const code = (error as { code?: string })?.code;
  const message = error instanceof Error ? error.message : String(error);
  return (
    code === 'auth/operation-not-supported-in-this-environment' ||
    message.includes('window.open')
  );
};

const getAuthErrorMessage = (error: unknown): string => {
  const code = (error as { code?: string })?.code;
  const message = error instanceof Error ? error.message : String(error);
  const authDomain = auth?.config?.authDomain || 'unknown';
  if (message.includes('window.open')) {
    return '偵測到目前瀏覽器的彈出視窗函式 (window.open) 被覆寫或停用（常見於擴充套件或 App 內建瀏覽器），請改用一般 Chrome 並停用阻擋套件後再試。';
  }
  switch (code) {
    case 'auth/popup-blocked':
      return '登入視窗被瀏覽器封鎖，請點選網址列右側允許彈出視窗後再試一次。';
    case 'auth/popup-closed-by-user':
      return `Google 登入視窗已關閉，但網頁未收到登入回傳結果 (${code} / ${authDomain})。若您有選取帳號，請確認 Firebase 後台已授權目前網域且未被瀏覽器隱私設定阻擋。`;
    case 'auth/cancelled-popup-request':
      return '重複點擊了登入按鈕，請稍候再點一次。';
    case 'auth/unauthorized-domain':
      return `目前網域 (${window.location.hostname}) 尚未在 Firebase (${authDomain}) 的已授權網域清單中，請先至 Firebase 後台新增授權網域。`;
    case 'auth/operation-not-allowed':
      return 'Google 登入尚未啟用，請聯繫系統管理員檢查驗證設定。';
    case 'auth/network-request-failed':
      return '網路連線異常，請確認網路狀態後再試一次。';
    default: {
      const detail = code || (error instanceof Error ? error.message : '');
      return detail ? `登入失敗 (${detail})，請稍後再試。` : '登入失敗，請稍後再試。';
    }
  }
};

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  recordCount,
  totalHours,
  weekdayHours,
  weekendHours,
  records,
  setRecords,
  user,
}) => {
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (!auth || redirectCheckStarted) return;
    redirectCheckStarted = true;

    const wasRedirectPending = (() => {
      try {
        return sessionStorage.getItem(REDIRECT_PENDING_KEY) === '1';
      } catch {
        return false;
      }
    })();

    if (!wasRedirectPending) return;

    const clearRedirectPending = () => {
      try {
        sessionStorage.removeItem(REDIRECT_PENDING_KEY);
      } catch {
        // ignore storage errors
      }
    };

    (async () => {
      try {
        const result = await getRedirectResult(auth);
        await auth.authStateReady();
        clearRedirectPending();
        if (!result?.user && !auth.currentUser) {
          setAuthError(
            '偵測到跳轉登入返回後登入狀態被瀏覽器第三方 Cookie 限制清除，請改用支援彈出視窗的瀏覽器環境再試。'
          );
        }
      } catch (error) {
        clearRedirectPending();
        console.error('Redirect login failed:', error);
        setAuthError(getAuthErrorMessage(error));
      }
    })();
  }, []);

  const startRedirectLogin = async () => {
    if (!auth) return;
    try {
      sessionStorage.setItem(REDIRECT_PENDING_KEY, '1');
    } catch {
      // ignore storage errors
    }
    await signInWithRedirect(auth, provider);
  };

  const handleLogin = async () => {
    setAuthError(null);
    if (!auth) {
      setAuthError('系統驗證服務尚未正確設定，請確認環境變數後重新整理頁面。');
      return;
    }

    const canUsePopup = tryRestoreWindowOpen();
    const inIframe = isEmbeddedIframe();

    setIsAuthLoading(true);
    try {
      if (!canUsePopup) {
        if (!inIframe) {
          await startRedirectLogin();
          return;
        }
        setAuthError('目前內嵌預覽視窗停用了彈出視窗功能，請點右上角「在新分頁開啟」或直接開啟正式網址再進行 Google 登入。');
        return;
      }

      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error('Login failed:', error);
      if (isMissingWindowOpenError(error) && !inIframe) {
        try {
          await startRedirectLogin();
          return;
        } catch (redirectError) {
          console.error('Redirect fallback failed:', redirectError);
          setAuthError(getAuthErrorMessage(redirectError));
          return;
        }
      }
      setAuthError(getAuthErrorMessage(error));
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    if (!auth) return;
    setAuthError(null);
    setIsAuthLoading(true);
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Logout failed:', error);
      setAuthError('登出失敗，請稍後再試。');
    } finally {
      setIsAuthLoading(false);
    }
  };

  return (
    <header className="bg-white border-b border-neutral-200 sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center">
              <Coins className="w-6 h-6 text-blue-600" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-lg font-bold text-neutral-900 tracking-tight">加班單小幫手</h1>
                <span className="px-2 py-0.5 text-[10px] font-semibold bg-neutral-100 text-neutral-600 rounded-full">
                  v2.0
                </span>
              </div>
            </div>
          </div>
          
          <div className="hidden lg:flex items-center space-x-4">
            <div className="flex items-center space-x-4 bg-neutral-50 px-4 py-1.5 rounded-lg border border-neutral-200 text-xs">
              <div className="flex items-center space-x-1.5 text-neutral-600">
                <FileSpreadsheet className="w-4 h-4 text-neutral-400" />
                <span>本月: <strong className="text-neutral-900 font-semibold">{recordCount}</strong> 筆</span>
              </div>
              <div className="h-3 w-px bg-neutral-300" />
              <div className="flex items-center space-x-1.5 text-neutral-600">
                <Clock className="w-4 h-4 text-neutral-400" />
                <span>平日: <strong className="text-neutral-900 font-semibold">{weekdayHours}</strong> h</span>
                <span className="text-neutral-300">|</span>
                <span>假日: <strong className="text-neutral-900 font-semibold">{weekendHours}</strong> h</span>
                <span className="text-neutral-300">|</span>
                <span>總計: <strong className="text-blue-600 font-semibold">{totalHours}</strong> h</span>
              </div>
            </div>
          </div>

          <nav className="flex items-center space-x-2 ml-4">
            {user ? (
              <div className="flex items-center space-x-3 bg-neutral-50 border border-neutral-200 rounded-full pl-1.5 pr-3 py-1">
                {user.photoURL ? (
                  <img src={user.photoURL} alt="Profile" className="w-6 h-6 rounded-full" />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 text-xs font-bold">
                    {user.email?.charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="text-xs font-medium text-neutral-700 truncate max-w-[100px] hidden md:block">
                  {user.displayName || user.email?.split('@')[0]}
                </span>
                <button
                  onClick={handleLogout}
                  disabled={isAuthLoading}
                  className="text-neutral-400 hover:text-red-600 transition"
                  title="登出"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center space-x-2">
                <div className="hidden md:flex flex-col items-end text-[10px] leading-tight text-neutral-500">
                  <span className="font-semibold text-amber-600">管理者限定</span>
                  <span>一般使用者無須登入</span>
                </div>
                <button
                  onClick={handleLogin}
                  disabled={isAuthLoading}
                  className="flex items-center space-x-1.5 px-3 py-1.5 bg-neutral-100 text-neutral-700 border border-neutral-200 rounded-lg text-sm font-medium hover:bg-neutral-200 transition disabled:opacity-50"
                  title="Google 登入 (管理者限定)"
                >
                  {isAuthLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                  <span className="hidden sm:inline">登入</span>
                </button>
              </div>
            )}
          </nav>
        </div>
      </div>
      {authError && (
        <div className="bg-red-50 border-t border-red-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm text-red-700">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-600" />
              <span>{authError}</span>
            </div>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="text-red-500 hover:text-red-700 transition p-0.5"
              aria-label="關閉錯誤訊息"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
