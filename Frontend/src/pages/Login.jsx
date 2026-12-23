import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/authStore';
import { Lock, Mail, Loader2, Download, Eye, EyeOff, ArrowRight, ShieldCheck } from 'lucide-react';

export default function Login() {
    const [email, setEmail] = useState('superadmin@rudra.com');
    const [password, setPassword] = useState('password123');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [installPrompt, setInstallPrompt] = useState(null);
    const [isInstalled, setIsInstalled] = useState(() => {
        if (typeof window === 'undefined') return false;
        return (
            window.matchMedia('(display-mode: standalone)').matches ||
            Boolean(window.navigator.standalone)
        );
    });
    const { login } = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        const handleBeforeInstall = (e) => {
            e.preventDefault();
            setInstallPrompt(e);
        };
        window.addEventListener('beforeinstallprompt', handleBeforeInstall);
        return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    }, []);

    const handleInstall = async () => {
        if (installPrompt) {
            installPrompt.prompt();
            const { outcome } = await installPrompt.userChoice;
            if (outcome === 'accepted') setIsInstalled(true);
        } else {
            alert('To install the Industrial ERP App on your device:\n\n• Mobile: Tap browser menu (⋮) -> "Add to Home screen" or "Install"\n• iPhone: Tap Share (⎋) -> "Add to Home Screen"\n• Desktop: Click install icon (⊕) in browser address bar');
        }
    };

    const handleLogin = async (e) => {
        e.preventDefault();
        setError('');
        setIsLoading(true);

        try {
            await login(email, password);
            navigate('/');
        } catch (err) {
            setError(err.message);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div
            className="min-h-screen bg-[#e8eef6] flex flex-col justify-between p-4 sm:p-6"
            style={{
                backgroundImage:
                    'radial-gradient(#cbd5e1 1px, transparent 1px)',
                backgroundSize: '20px 20px'
            }}
        >
            {/* Top Plus/EPlus Enterprise Strip */}
            <header className="max-w-4xl w-full mx-auto flex items-center justify-between py-1">
                <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-md bg-blue-600 text-white font-black text-sm flex items-center justify-center shadow-xs">
                        R
                    </div>
                    <div>
                        <span className="font-extrabold text-sm sm:text-base text-slate-900 tracking-tight block leading-none">
                            Industrial ERP Platform
                        </span>
                        <span className="text-[10px] font-extrabold text-[#0f766e] uppercase tracking-wider">
                            Multi-Org Manufacturing Suite
                        </span>
                    </div>
                </div>

                {!isInstalled && (
                    <button
                        type="button"
                        onClick={handleInstall}
                        className="inline-flex items-center gap-1.5 py-1.5 px-3 bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-300 rounded-md text-xs font-bold shadow-2xs transition-colors cursor-pointer"
                    >
                        <Download className="w-3.5 h-3.5 text-blue-600" />
                        Install App
                    </button>
                )}
            </header>

            {/* Centered EPlus Split Enterprise Login Card */}
            <main className="max-w-4xl w-full mx-auto my-6">
                <div className="grid grid-cols-1 md:grid-cols-12 bg-white rounded-lg border border-slate-300 shadow-lg overflow-hidden">
                    {/* Left Brand Panel */}
                    <div className="md:col-span-5 bg-slate-900 text-white p-6 sm:p-8 flex flex-col justify-between relative overflow-hidden">
                        <div className="relative z-10 space-y-4">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-blue-600/25 border border-blue-400/30 text-blue-200 text-[11px] font-bold">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                Client Organizations &amp; Main Admin Portal
                            </span>
                            <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-snug">
                                Your factory floor, in balance.
                            </h1>
                            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                                Manage party date sheets, multi-stage Route Cards, split BOMs, raw material weights, and dispatch batches from one keyboard-fast ERP workspace.
                            </p>
                        </div>

                        <div className="relative z-10 pt-6 mt-6 border-t border-slate-800 space-y-2 text-[11px] text-slate-300 font-medium">
                            <div className="flex items-center justify-between">
                                <span>Quick Navigation</span>
                                <span className="font-mono bg-slate-800 px-1.5 py-0.5 rounded text-blue-300">F10</span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span>Fast Form Entry</span>
                                <span className="font-mono bg-slate-800 px-1.5 py-0.5 rounded text-blue-300">Enter / Tab</span>
                            </div>
                        </div>
                    </div>

                    {/* Right Sign-In Form */}
                    <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
                        <div className="mb-5">
                            <h2 className="text-xl font-extrabold text-slate-900">Sign in</h2>
                            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                                Sign in with your Main Admin or Client Organization account
                            </p>
                        </div>

                        {error && (
                            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-md text-xs font-bold">
                                {error}
                            </div>
                        )}

                        <form onSubmit={handleLogin} className="space-y-4">
                            <div>
                                <label className="text-xs font-bold text-slate-700 uppercase tracking-wide block mb-1.5">
                                    Email Address
                                </label>
                                <div className="relative">
                                    <Mail className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" strokeWidth={1.75} />
                                    <input
                                        type="email"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-all font-medium"
                                        required
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="text-xs font-bold text-slate-700 uppercase tracking-wide block mb-1.5">
                                    Password
                                </label>
                                <div className="relative">
                                    <Lock className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" strokeWidth={1.75} />
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        className="w-full pl-9 pr-10 py-2 text-sm bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-all font-medium"
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((p) => !p)}
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        className="absolute right-2.5 top-2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                                    >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={isLoading}
                                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-md shadow-xs transition-all disabled:opacity-70 cursor-pointer mt-2"
                            >
                                {isLoading ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <>
                                        <span>Sign in</span>
                                        <ArrowRight className="w-4 h-4" />
                                    </>
                                )}
                            </button>
                        </form>

                        <div className="mt-5 pt-4 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
                            <span>Demo Admin: <strong className="text-slate-700">superadmin@rudra.com</strong></span>
                            <span className="font-mono text-slate-500">password123</span>
                        </div>
                    </div>
                </div>
            </main>

            <footer className="max-w-4xl w-full mx-auto text-center text-[11px] text-slate-500 py-1">
                Rudra Hardware Enterprise • Industrial ERP Suite
            </footer>
        </div>
    );
}
