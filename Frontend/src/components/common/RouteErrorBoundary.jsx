import { useState } from 'react';
import { useRouteError } from 'react-router-dom';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

export function RouteErrorBoundary() {
    const error = useRouteError();
    const [isClearing, setIsClearing] = useState(false);

    const errorMessage =
        error?.message ||
        error?.statusText ||
        (typeof error === 'string' ? error : 'Unexpected page error');

    const handleClearCacheAndReload = async () => {
        setIsClearing(true);
        try {
            if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
                const regs = await navigator.serviceWorker.getRegistrations();
                await Promise.all(regs.map((r) => r.unregister()));
            }
            if (typeof window !== 'undefined' && 'caches' in window) {
                const keys = await window.caches.keys();
                await Promise.all(keys.map((k) => window.caches.delete(k)));
            }
        } catch {
            // Proceed to reload even if cache cleanup is restricted
        }
        window.location.href = `${window.location.pathname}?v=${Date.now()}`;
    };

    return (
        <div className="min-h-screen bg-[#edf1f7] flex items-center justify-center p-4">
            <div className="max-w-md w-full bg-white/90 backdrop-blur-2xl rounded-2xl border border-slate-200 shadow-xl p-6 sm:p-8 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
                    <AlertTriangle className="w-6 h-6" strokeWidth={1.75} />
                </div>

                <div>
                    <h1 className="text-lg font-bold text-slate-900">
                        Something went wrong
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-500 mt-1">
                        A stale cached app version or unexpected state prevented this screen from loading properly.
                    </p>
                </div>

                <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-left">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Details
                    </p>
                    <p className="text-xs font-mono text-rose-700 mt-1 break-words">
                        {errorMessage}
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                    <button
                        type="button"
                        onClick={handleClearCacheAndReload}
                        disabled={isClearing}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                    >
                        <RefreshCw className={`w-4 h-4 ${isClearing ? 'animate-spin' : ''}`} />
                        {isClearing ? 'Refreshing App...' : 'Clear Cache & Reload'}
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            window.location.href = '/';
                        }}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                    >
                        <Home className="w-4 h-4" />
                        Dashboard
                    </button>
                </div>
            </div>
        </div>
    );
}
