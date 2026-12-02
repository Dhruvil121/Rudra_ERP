import { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
    Menu,
    X,
    LayoutDashboard,
    Shield,
    Download,
    LayoutGrid,
    ArrowUp,
    LogOut,
    ChevronRight
} from 'lucide-react';
import { useAuth, ACTIONS } from '../context/AuthContext';
import { ERP_MODULES } from '../config/modules';

const SHORT_LABELS = {
    dashboard: 'Home',
    customer: 'Parties',
    order: 'Orders',
    inventory: 'Stock',
    process: 'Process',
    assembling: 'Assembly',
    dispatch: 'Dispatch',
    reports: 'Reports',
    leads: 'Leads',
    BOM: 'BOM',
    settings: 'Settings'
};

const DOCK_PRIORITY = [
    'dashboard',
    'order',
    'process',
    'dispatch',
    'inventory',
    'assembling',
    'reports',
    'customer',
    'BOM',
    'leads',
    'settings'
];

export function AppLayout() {
    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const [isQuickSheetOpen, setIsQuickSheetOpen] = useState(false);
    const [installPrompt, setInstallPrompt] = useState(null);
    const [isInstalled, setIsInstalled] = useState(() => {
        if (typeof window === 'undefined') return false;
        return (
            window.matchMedia('(display-mode: standalone)').matches ||
            Boolean(window.navigator.standalone)
        );
    });
    const [showInstallGuide, setShowInstallGuide] = useState(false);
    const [showScrollTop, setShowScrollTop] = useState(false);

    const location = useLocation();
    const { hasPermission, user, logout, refreshUser } = useAuth();

    useEffect(() => {
        const handleBeforeInstall = (e) => {
            e.preventDefault();
            setInstallPrompt(e);
        };
        const handleAppInstalled = () => {
            setIsInstalled(true);
            setInstallPrompt(null);
        };

        window.addEventListener('beforeinstallprompt', handleBeforeInstall);
        window.addEventListener('appinstalled', handleAppInstalled);
        return () => {
            window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
            window.removeEventListener('appinstalled', handleAppInstalled);
        };
    }, []);

    useEffect(() => {
        const onScroll = () => {
            setShowScrollTop(window.scrollY > 240);
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    useEffect(() => {
        refreshUser();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, [location.pathname, refreshUser]);

    const handleInstallClick = async () => {
        if (installPrompt) {
            installPrompt.prompt();
            const { outcome } = await installPrompt.userChoice;
            if (outcome === 'accepted') {
                setInstallPrompt(null);
                setIsInstalled(true);
            }
        } else {
            setShowInstallGuide(true);
        }
    };

    const handleScrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const closeMobileDrawers = () => {
        setIsMobileOpen(false);
        setIsQuickSheetOpen(false);
    };

    const permittedModules = ERP_MODULES.filter((module) => {
        if (module.id === 'dispatch') {
            return (
                hasPermission('dispatch', ACTIONS.VIEW) ||
                hasPermission('assembling', ACTIONS.VIEW) ||
                hasPermission('order', ACTIONS.VIEW)
            );
        }
        return hasPermission(module.id, ACTIONS.VIEW);
    });

    const navItems = [
        { id: 'dashboard', title: 'Dashboard', path: '/', icon: LayoutDashboard },
        ...permittedModules,
        ...(user?.role === 'super_admin'
            ? [{ id: 'settings', title: 'Settings', path: '/settings', icon: Shield }]
            : [])
    ];

    const currentItem = navItems.find((item) => item.path === location.pathname) || navItems[0];
    const currentTitle = currentItem?.title || 'Rudra ERP';
    const CurrentIcon = currentItem?.icon || LayoutDashboard;

    const orderedDockCandidates = DOCK_PRIORITY.map((id) =>
        navItems.find((item) => item.id === id)
    ).filter(Boolean);
    const primaryDockItems = orderedDockCandidates.slice(0, 4);
    const leftDockItems = primaryDockItems.slice(0, 2);
    const rightDockItems = primaryDockItems.slice(2, 4);

    return (
        <div
            className="min-h-screen w-full max-w-full overflow-x-clip relative bg-[#edf1f7]"
            style={{
                backgroundImage:
                    'radial-gradient(circle at 12% 10%, rgba(148, 163, 184, 0.22), transparent 42%), radial-gradient(circle at 88% 85%, rgba(191, 219, 254, 0.26), transparent 45%)'
            }}
        >
            {/* Mobile/Tablet Sidebar Backdrop */}
            {isMobileOpen && (
                <div
                    className="fixed inset-0 bg-slate-900/25 backdrop-blur-[3px] z-40 lg:hidden transition-opacity no-print"
                    onClick={() => setIsMobileOpen(false)}
                />
            )}

            {/* Mobile Quick Navigation Backdrop */}
            {isQuickSheetOpen && (
                <div
                    className="fixed inset-0 bg-slate-900/30 backdrop-blur-[3px] z-40 lg:hidden transition-opacity no-print"
                    onClick={() => setIsQuickSheetOpen(false)}
                />
            )}

            {/* Frosted Crystal Translucent Sidebar */}
            <aside
                className={`
                    fixed inset-y-0 left-0 z-50 w-64
                    bg-white/62 backdrop-blur-2xl backdrop-saturate-150
                    text-slate-700 border-r border-white/80 ring-1 ring-slate-900/[0.06]
                    shadow-[8px_0_32px_-12px_rgba(15,23,42,0.14)]
                    transition-transform duration-300 ease-in-out
                    lg:translate-x-0 flex flex-col no-print
                    ${isMobileOpen ? 'translate-x-0' : '-translate-x-full'}
                `}
            >
                <div className="h-16 flex items-center justify-between px-5 bg-white/45 border-b border-slate-200/70">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-extrabold text-sm shadow-xs">
                            R
                        </div>
                        <div className="leading-tight">
                            <span className="font-bold text-[15px] tracking-tight text-slate-900 block">
                                Rudra ERP
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500 tracking-wide uppercase">
                                Industrial Suite
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsMobileOpen(false)}
                        className="lg:hidden text-slate-500 hover:text-slate-900 p-1.5 rounded-lg hover:bg-slate-900/5"
                        aria-label="Close Navigation Menu"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        return (
                            <NavLink
                                key={item.id}
                                to={item.path}
                                end={item.path === '/'}
                                onClick={closeMobileDrawers}
                                className={({ isActive }) =>
                                    `flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition-all ${
                                        isActive
                                            ? 'bg-slate-900 text-white shadow-sm'
                                            : 'text-slate-600 hover:bg-slate-900/[0.05] hover:text-slate-950'
                                    }`
                                }
                            >
                                {({ isActive }) => (
                                    <>
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Icon
                                                strokeWidth={1.75}
                                                className={`w-[17px] h-[17px] shrink-0 ${
                                                    isActive ? 'text-white' : 'text-slate-500'
                                                }`}
                                            />
                                            <span className="truncate">{item.title}</span>
                                        </div>
                                        {isActive && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-white/80 shrink-0" />
                                        )}
                                    </>
                                )}
                            </NavLink>
                        );
                    })}
                </nav>

                {!isInstalled && (
                    <div className="p-3.5 border-t border-slate-200/70 bg-white/35">
                        <button
                            type="button"
                            onClick={handleInstallClick}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
                        >
                            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                            Install App
                        </button>
                    </div>
                )}
            </aside>

            {/* Main Content Wrapper */}
            <div className="min-h-screen flex flex-col w-full lg:ml-64 lg:w-[calc(100%-16rem)] max-w-full transition-all">
                {/* Frosted Crystal Top Header */}
                <header className="h-14 sm:h-16 bg-white/70 backdrop-blur-2xl backdrop-saturate-150 border-b border-slate-200/75 px-3 sm:px-5 lg:px-8 flex items-center justify-between sticky top-0 z-30 w-full max-w-full no-print">
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 mr-2">
                        <button
                            type="button"
                            onClick={() => setIsMobileOpen(true)}
                            className="p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-900/5 rounded-xl lg:hidden shrink-0 active:scale-95 transition-all"
                            aria-label="Open Navigation Menu"
                        >
                            <Menu className="w-5 h-5" strokeWidth={1.75} />
                        </button>

                        <div className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200/80 bg-white/80 text-slate-700 shrink-0 shadow-2xs">
                            <CurrentIcon className="w-4 h-4" strokeWidth={1.75} />
                        </div>

                        <div className="min-w-0">
                            <h1 className="text-sm sm:text-base md:text-lg font-bold text-slate-900 truncate tracking-tight">
                                {currentTitle}
                            </h1>
                        </div>
                    </div>

                    {/* Header Right Actions */}
                    <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                        {!isInstalled && (
                            <button
                                type="button"
                                onClick={handleInstallClick}
                                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-white/80 border border-slate-200/90 hover:bg-white text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                                title="Install App to your device"
                            >
                                <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span className="hidden sm:inline">Install App</span>
                            </button>
                        )}

                        <div className="flex items-center gap-2 bg-white/80 border border-slate-200/80 rounded-full pl-1 pr-2.5 py-1">
                            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-[11px] shrink-0">
                                {user?.name
                                    ?.split(' ')
                                    .map((n) => n[0])
                                    .join('')
                                    .toUpperCase()
                                    .slice(0, 2) || 'U'}
                            </div>
                            <span className="text-xs font-semibold text-slate-700 hidden md:block max-w-[120px] truncate">
                                {user?.name || 'User'}
                            </span>
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                logout();
                                window.location.href = '/login';
                            }}
                            className="inline-flex items-center gap-1 text-xs px-2.5 sm:px-3 py-1.5 bg-slate-900/5 hover:bg-rose-50 hover:text-rose-700 text-slate-700 rounded-lg font-semibold transition-colors shrink-0 cursor-pointer"
                        >
                            <LogOut className="w-3.5 h-3.5 hidden sm:inline" strokeWidth={1.75} />
                            Logout
                        </button>
                    </div>
                </header>

                {/* Page Content */}
                <main className="px-3.5 py-4 sm:px-5 sm:py-5 md:px-7 md:py-6 pb-24 lg:pb-8 flex-1 w-full max-w-full min-w-0 flex flex-col">
                    <Outlet />
                </main>
            </div>

            {/* Subtle Frosted Back-to-Top Helper Button */}
            {showScrollTop && (
                <button
                    type="button"
                    onClick={handleScrollToTop}
                    aria-label="Scroll to top"
                    className="fixed bottom-[5.15rem] right-3.5 lg:bottom-6 lg:right-6 z-30 no-print flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/85 backdrop-blur-xl text-slate-800 border border-slate-300/80 shadow-md hover:bg-slate-900 hover:text-white hover:border-slate-900 text-xs font-semibold transition-all active:scale-95 cursor-pointer"
                >
                    <ArrowUp className="w-3.5 h-3.5" strokeWidth={2} />
                    <span className="hidden sm:inline">Top</span>
                </button>
            )}

            {/* Translucent Crystal Mobile Bottom Dock */}
            <nav
                aria-label="Mobile Navigation"
                className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/78 backdrop-blur-2xl backdrop-saturate-150 border-t border-white/85 ring-1 ring-slate-900/[0.06] shadow-[0_-8px_28px_-8px_rgba(15,23,42,0.10)] px-2 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] no-print mobile-bottom-dock"
            >
                <div className="grid grid-cols-5 items-center gap-1 max-w-lg mx-auto">
                    {leftDockItems.map((item) => {
                        const Icon = item.icon;
                        return (
                            <NavLink
                                key={item.id}
                                to={item.path}
                                end={item.path === '/'}
                                onClick={closeMobileDrawers}
                                className={({ isActive }) =>
                                    `flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all active:scale-95 ${
                                        isActive
                                            ? 'text-slate-950 font-bold'
                                            : 'text-slate-500 hover:text-slate-800 font-medium'
                                    }`
                                }
                            >
                                {({ isActive }) => (
                                    <>
                                        <span
                                            className={`w-5 h-0.5 rounded-full mb-1 transition-opacity ${
                                                isActive ? 'bg-slate-900 opacity-100' : 'opacity-0'
                                            }`}
                                        />
                                        <div
                                            className={`p-1.5 rounded-xl transition-colors ${
                                                isActive ? 'bg-slate-900/[0.07]' : 'bg-transparent'
                                            }`}
                                        >
                                            <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                                        </div>
                                        <span className="text-[10px] leading-tight mt-0.5 truncate max-w-full">
                                            {SHORT_LABELS[item.id] || item.title}
                                        </span>
                                    </>
                                )}
                            </NavLink>
                        );
                    })}

                    {/* Clean Center Modules Switcher */}
                    <button
                        type="button"
                        onClick={() => setIsQuickSheetOpen((prev) => !prev)}
                        className="flex flex-col items-center justify-center py-1 px-1 rounded-xl focus:outline-none cursor-pointer active:scale-95 transition-transform"
                        aria-label="Open All Modules"
                    >
                        <span className="w-5 h-0.5 opacity-0 mb-1" />
                        <div
                            className={`px-3 py-1.5 rounded-xl flex items-center justify-center transition-colors ${
                                isQuickSheetOpen
                                    ? 'bg-slate-700 text-white'
                                    : 'bg-slate-900 text-white shadow-xs'
                            }`}
                        >
                            {isQuickSheetOpen ? (
                                <X className="w-[18px] h-[18px]" strokeWidth={1.9} />
                            ) : (
                                <LayoutGrid className="w-[18px] h-[18px]" strokeWidth={1.75} />
                            )}
                        </div>
                        <span className="text-[10px] font-bold text-slate-900 leading-tight mt-0.5">
                            Modules
                        </span>
                    </button>

                    {rightDockItems.map((item) => {
                        const Icon = item.icon;
                        return (
                            <NavLink
                                key={item.id}
                                to={item.path}
                                end={item.path === '/'}
                                onClick={closeMobileDrawers}
                                className={({ isActive }) =>
                                    `flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all active:scale-95 ${
                                        isActive
                                            ? 'text-slate-950 font-bold'
                                            : 'text-slate-500 hover:text-slate-800 font-medium'
                                    }`
                                }
                            >
                                {({ isActive }) => (
                                    <>
                                        <span
                                            className={`w-5 h-0.5 rounded-full mb-1 transition-opacity ${
                                                isActive ? 'bg-slate-900 opacity-100' : 'opacity-0'
                                            }`}
                                        />
                                        <div
                                            className={`p-1.5 rounded-xl transition-colors ${
                                                isActive ? 'bg-slate-900/[0.07]' : 'bg-transparent'
                                            }`}
                                        >
                                            <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                                        </div>
                                        <span className="text-[10px] leading-tight mt-0.5 truncate max-w-full">
                                            {SHORT_LABELS[item.id] || item.title}
                                        </span>
                                    </>
                                )}
                            </NavLink>
                        );
                    })}
                </div>
            </nav>

            {/* Crystal Quick Modules & Actions Bottom Sheet */}
            {isQuickSheetOpen && (
                <div className="lg:hidden fixed inset-x-0 bottom-0 z-50 bg-white/85 backdrop-blur-2xl backdrop-saturate-150 rounded-t-3xl shadow-2xl border-t border-white ring-1 ring-slate-900/[0.06] max-h-[80vh] overflow-y-auto pb-[calc(1.25rem+env(safe-area-inset-bottom))] no-print">
                    <div className="sticky top-0 bg-white/80 backdrop-blur-xl z-10 px-5 pt-3 pb-3 border-b border-slate-200/70">
                        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3" />
                        <div className="flex items-center justify-between">
                            <div>
                                <h2 className="text-sm font-bold text-slate-900">
                                    Workspace Modules
                                </h2>
                                <p className="text-[11px] font-medium text-slate-500">
                                    Navigate quickly or trigger mobile actions
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsQuickSheetOpen(false)}
                                className="p-2 rounded-xl bg-slate-900/5 text-slate-600 hover:bg-slate-900/10 cursor-pointer"
                                aria-label="Close Quick Modules"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    <div className="p-4 space-y-4">
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                            <button
                                type="button"
                                onClick={() => {
                                    handleScrollToTop();
                                    setIsQuickSheetOpen(false);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/80 border border-slate-200/80 text-slate-700 text-xs font-semibold shrink-0 active:scale-95"
                            >
                                <ArrowUp className="w-3.5 h-3.5 text-slate-700" strokeWidth={1.75} />
                                Scroll Top
                            </button>

                            {!isInstalled && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsQuickSheetOpen(false);
                                        handleInstallClick();
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/80 border border-slate-200/80 text-slate-700 text-xs font-semibold shrink-0 active:scale-95"
                                >
                                    <Download className="w-3.5 h-3.5 text-slate-700" strokeWidth={1.75} />
                                    Install App
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={() => {
                                    logout();
                                    window.location.href = '/login';
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50/90 border border-rose-200 text-rose-700 text-xs font-semibold shrink-0 active:scale-95"
                            >
                                <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                                Logout
                            </button>
                        </div>

                        {/* Monochrome Clean Modules Grid */}
                        <div className="grid grid-cols-3 gap-2.5">
                            {navItems.map((item) => {
                                const Icon = item.icon;
                                const isActive = location.pathname === item.path;
                                return (
                                    <NavLink
                                        key={item.id}
                                        to={item.path}
                                        end={item.path === '/'}
                                        onClick={closeMobileDrawers}
                                        className={`flex flex-col items-center justify-center text-center gap-2 p-3 rounded-2xl border transition-all active:scale-95 ${
                                            isActive
                                                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                                : 'bg-white/75 border-slate-200/80 text-slate-700 hover:bg-white'
                                        }`}
                                    >
                                        <div
                                            className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                                                isActive
                                                    ? 'bg-white/15 border-white/20 text-white'
                                                    : 'bg-slate-100/80 border-slate-200/70 text-slate-700'
                                            }`}
                                        >
                                            <Icon className="w-4 h-4" strokeWidth={1.75} />
                                        </div>
                                        <span className="text-[11px] font-semibold leading-tight line-clamp-1">
                                            {SHORT_LABELS[item.id] || item.title}
                                        </span>
                                    </NavLink>
                                );
                            })}
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                setIsQuickSheetOpen(false);
                                setIsMobileOpen(true);
                            }}
                            className="w-full flex items-center justify-between px-4 py-3 rounded-2xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                        >
                            <span>Open Sidebar Drawer</span>
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>
                    </div>
                </div>
            )}

            {/* PWA Install Guidance Modal */}
            {showInstallGuide && (
                <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 no-print">
                    <div className="bg-white/95 backdrop-blur-xl rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                            <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-slate-100 text-slate-800 rounded-xl border border-slate-200">
                                    <Download className="w-4 h-4" strokeWidth={1.75} />
                                </div>
                                <h3 className="font-bold text-slate-900 text-base">
                                    Install Rudra ERP App
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowInstallGuide(false)}
                                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="py-4 space-y-3 text-xs sm:text-sm text-slate-600">
                            <p className="font-medium text-slate-700">
                                Rudra ERP ko apne device par app ki tarah install karne ke steps:
                            </p>

                            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/70 space-y-1">
                                <span className="font-bold text-slate-800 block text-xs">
                                    Android / Chrome Browser:
                                </span>
                                <p className="text-xs text-slate-600">
                                    Browser ke top-right 3 dots par tap karein aur{' '}
                                    <strong className="text-slate-900">&quot;Install app&quot;</strong> ya{' '}
                                    <strong className="text-slate-900">&quot;Add to Home screen&quot;</strong> select karein.
                                </p>
                            </div>

                            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/70 space-y-1">
                                <span className="font-bold text-slate-800 block text-xs">
                                    iPhone / iPad (Safari):
                                </span>
                                <p className="text-xs text-slate-600">
                                    Niche <strong>Share</strong> button tap karein aur scroll karke{' '}
                                    <strong className="text-slate-900">&quot;Add to Home Screen&quot;</strong> par tap karein.
                                </p>
                            </div>

                            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/70 space-y-1">
                                <span className="font-bold text-slate-800 block text-xs">
                                    PC / Laptop (Chrome / Edge):
                                </span>
                                <p className="text-xs text-slate-600">
                                    Browser address bar ke right side me{' '}
                                    <strong className="text-slate-900">Install icon</strong> par click karein.
                                </p>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => setShowInstallGuide(false)}
                            className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl text-xs transition-colors cursor-pointer"
                        >
                            Got It
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
