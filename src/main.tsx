import React, { Component, ErrorInfo, ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { isNativeApp } from './utils/webNotification';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Lyinqi Chat Uncaught Error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center p-6 bg-slate-900 text-white text-center select-none">
          <div className="max-w-sm w-full bg-slate-800/90 rounded-[28px] p-6 border border-slate-700 shadow-2xl space-y-4">
            <div className="w-12 h-12 rounded-full bg-sky-500/20 text-sky-400 flex items-center justify-center mx-auto text-xl">
              <i className="fa-solid fa-triangle-exclamation"></i>
            </div>
            <h2 className="text-base font-bold">Lyinqi Chat Memuat Ulang Sesi</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Terdeteksi gangguan pemulihan data lokal. Ketuk di bawah untuk memuat ulang obrolan dengan aman.
            </p>
            <button
              onClick={() => {
                localStorage.removeItem('chatzz_server_shutdown');
                window.location.reload();
              }}
              className="w-full py-3 rounded-full bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold transition shadow-md"
            >
              Muat Ulang Lyinqi Chat Sekarang
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

const rootElement = document.getElementById('root')!;
if (!(rootElement as any)._lumoRoot) {
  (rootElement as any)._lumoRoot = ReactDOM.createRoot(rootElement);
}

(rootElement as any)._lumoRoot.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

if ('serviceWorker' in navigator && window.isSecureContext && !isNativeApp()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
