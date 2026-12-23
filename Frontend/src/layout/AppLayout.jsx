import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
    Menu,
    X,
    LayoutDashboard,
    Shield,
    Download,
    LayoutGrid,
    ArrowUp,
    LogOut,
    ChevronDown,
    ChevronRight,
    ChevronLeft,
    Search,
    Printer,
    Keyboard,
    Clock,
    Database,
    Repeat,
    BarChart3,
    Wrench,
    Building2,
    Maximize2,
    PanelLeft,
    Check
} from 'lucide-react';
import { useAuth, ACTIONS } from '../context/authStore';
import { ERP_MODULES } from '../config/modules';

const SHORT_LABELS = {
    dashboard: 'Dashboard',
    admin: 'Admin Panel',
    customer: 'Customers',
    order: 'Orders',
    inventory: 'Inventory',
    process: 'Process',
    assembling: 'Assembly',
    dispatch: 'Dispatch',
    reports: 'Reports',
    leads: 'Leads',
    BOM: 'BOM'
};

const MOBILE_LABELS = {
    dashboard: 'Home',
    admin: 'Admin',
    order: 'Orders',
    process: 'Process',
    assembling: 'Assembly',
    dispatch: 'Dispatch',
    inventory: 'Stock',
    customer: 'Parties',
    reports: 'Reports',
    leads: 'Leads',
    BOM: 'BOM'
};

const DOCK_PRIORITY = [
    'dashboard',
    'admin',
    'order',
    'process',
    'assembling',
    'dispatch',
    'inventory',
    'customer',
    'BOM',
    'reports',
    'leads'
];

const LEFT_TILE_IDS = ['admin', 'dashboard', 'order', 'process', 'assembling', 'dispatch', 'inventory', 'customer', 'BOM', 'reports'];

const MENU_GROUPS = [
    {
        id: 'master',
        label: 'Master',
        icon: Database,
        items: ['customer', 'inventory', 'BOM']
    },
    {
        id: 'transaction',
        label: 'Transaction',
        icon: Repeat,
        items: ['order', 'process', 'assembling', 'dispatch', 'leads']
    },
    {
        id: 'report',
        label: 'Reports',
        icon: BarChart3,
        items: ['reports']
    }
];

const getIndianFinancialYear = (date = new Date()) => {
    const year = date.getFullYear();
    const month = date.getMonth(); // 0-indexed (3 = April)
    const startYear = month >= 3 ? year : year - 1;
    return `${startYear}-${startYear + 1}`;
};

const formatFooterClock = (date) => {
    const dStr = date.toLocaleDateString('en-GB', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    }).replaceAll('/', '-');
    const tStr = date.toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
    });
    return { dateStr: dStr, timeStr: tStr };
};

export function AppLayout() {
    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const [isQuickSheetOpen, setIsQuickSheetOpen] = useState(false);
    const [openMenuId, setOpenMenuId] = useState(null);
    const [showRightPanel, setShowRightPanel] = useState(true);
    const [pinPanelsInTabs, setPinPanelsInTabs] = useState(false);
    const [showOrgSwitcher, setShowOrgSwitcher] = useState(false);
    const [showF10Modal, setShowF10Modal] = useState(false);
    const [f10Query, setF10Query] = useState('');
    const [f10SelectedIdx, setF10SelectedIdx] = useState(0);
    const [showShortcutsModal, setShowShortcutsModal] = useState(false);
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
    const [nowClock, setNowClock] = useState(() => new Date());

    const [openTabs, setOpenTabs] = useState(['/']);
    const [allTabsClosed, setAllTabsClosed] = useState(false);

    const menuBarRef = useRef(null);
    const orgMenuRef = useRef(null);
    const f10InputRef = useRef(null);
    const location = useLocation();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const {
        hasPermission,
        user,
        organizations = [],
        activeOrg,
        isInspectingOrg,
        enterOrgWorkspace,
        exitToMainAdmin,
        logout,
        refreshUser
    } = useAuth();

    // Live footer IST clock
    useEffect(() => {
        const timer = setInterval(() => setNowClock(new Date()), 1000);
        return () => clearInterval(timer);
    }, []);

    // PWA install events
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

    // Scroll to top indicator
    useEffect(() => {
        const onScroll = () => setShowScrollTop(window.scrollY > 240);
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    // Sync user session on navigation (pure external side-effect only)
    useEffect(() => {
        refreshUser();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, [location.pathname, refreshUser]);

    const goToPath = useCallback(
        (targetPath) => {
            const norm = targetPath === '/bom' ? '/BOM' : targetPath === '/settings' ? '/admin' : targetPath;
            setOpenMenuId(null);
            setShowOrgSwitcher(false);
            setIsMobileOpen(false);
            setIsQuickSheetOpen(false);
            setAllTabsClosed(false);
            setOpenTabs((prev) => (prev.includes(norm) ? prev : [...prev.slice(-8), norm]));
            navigate(targetPath);
        },
        [navigate]
    );

    // Close dropdown menus when clicking outside
    useEffect(() => {
        const handleOutside = (e) => {
            if (menuBarRef.current && !menuBarRef.current.contains(e.target)) {
                setOpenMenuId(null);
            }
            if (orgMenuRef.current && !orgMenuRef.current.contains(e.target)) {
                setShowOrgSwitcher(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    useEffect(() => {
        if (showF10Modal) {
            const t = setTimeout(() => f10InputRef.current?.focus(), 30);
            return () => clearTimeout(t);
        }
    }, [showF10Modal]);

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

    const permittedModules = useMemo(() => {
        return ERP_MODULES.filter((module) => {
            if (module.id === 'dispatch') {
                return (
                    hasPermission('dispatch', ACTIONS.VIEW) ||
                    hasPermission('assembling', ACTIONS.VIEW) ||
                    hasPermission('order', ACTIONS.VIEW)
                );
            }
            return hasPermission(module.id, ACTIONS.VIEW);
        });
    }, [hasPermission]);

    const isMainAdmin = user?.role === 'super_admin';
    const isMainAdminConsole = isMainAdmin && !isInspectingOrg;
    const navItems = useMemo(
        () => {
            if (isMainAdminConsole) {
                return [
                    { id: 'dashboard', title: 'Main Admin Dashboard', description: 'Overview of all Client Organizations & Accounts', path: '/', icon: LayoutDashboard },
                    { id: 'admin', title: 'Main Admin Panel', description: 'Create Client Orgs, ERP Users & Dynamic Controls', path: '/admin', icon: Shield },
                ];
            }
            return [
                ...(isMainAdmin
                    ? [{ id: 'admin', title: 'Main Admin Panel', description: 'Client Organizations, Users & Dynamic Controls', path: '/admin', icon: Shield }]
                    : []),
                { id: 'dashboard', title: 'Dashboard', description: 'Organization Operations Center', path: '/', icon: LayoutDashboard },
                ...permittedModules
            ];
        },
        [permittedModules, isMainAdmin, isMainAdminConsole]
    );

    const navById = useMemo(() => {
        const m = new Map();
        navItems.forEach((it) => m.set(it.id, it));
        return m;
    }, [navItems]);

    const navByPath = useMemo(() => {
        const m = new Map();
        navItems.forEach((it) => m.set(it.path, it));
        if (m.has('/admin')) m.set('/settings', m.get('/admin'));
        return m;
    }, [navItems]);

    const normalizedPath =
        location.pathname === '/bom'
            ? '/BOM'
            : location.pathname === '/settings' || location.pathname === '/main-admin'
            ? (location.pathname === '/main-admin' ? '/' : '/admin')
            : location.pathname;
    const currentItem = allTabsClosed ? null : (navByPath.get(normalizedPath) || navItems[0]);
    const currentTitle = allTabsClosed ? 'Workspace' : (currentItem?.title || (isMainAdminConsole ? 'Main Admin' : activeOrg?.name || 'Organization'));

    const leftDockTiles = useMemo(
        () => LEFT_TILE_IDS.map((id) => navById.get(id)).filter(Boolean),
        [navById]
    );

    // Build top dropdown menu structure dynamically filtered by user role/permissions
    const menuGroups = useMemo(() => {
        const groups = [];
        if (navById.has('admin')) {
            groups.push({
                id: 'admin',
                label: 'Main Admin',
                icon: Shield,
                entries: [navById.get('admin')]
            });
        }
        if (!isMainAdminConsole) {
            MENU_GROUPS.forEach((g) => {
                const entries = g.items.map((id) => navById.get(id)).filter(Boolean);
                if (entries.length > 0) groups.push({ ...g, entries });
            });
        }
        return groups;
    }, [navById, isMainAdminConsole]);

    // Stable Right "Quick Access" stack
    const rightOptionLinks = useMemo(() => {
        const orderIds = ['admin', 'order', 'process', 'assembling', 'dispatch', 'inventory', 'customer', 'BOM', 'reports', 'leads'];
        const ordered = orderIds.map((id) => navById.get(id)).filter(Boolean);
        const remaining = navItems.filter((it) => it.id !== 'dashboard' && !orderIds.includes(it.id));
        return [...ordered, ...remaining].slice(0, 12);
    }, [navById, navItems]);

    // Mobile Bottom 5-Dock items
    const orderedDockCandidates = DOCK_PRIORITY.map((id) => navById.get(id)).filter(Boolean);
    const primaryDockItems = orderedDockCandidates.slice(0, 4);
    const leftMobileDock = primaryDockItems.slice(0, 2);
    const rightMobileDock = primaryDockItems.slice(2, 4);

    // Ensure tabs stay accurate even if child pages call navigate() directly (and let Dashboard close cleanly!)
    const visibleOpenTabs = useMemo(() => {
        if (allTabsClosed) return [];
        const rawTabs = openTabs.includes(normalizedPath) ? openTabs : [...openTabs.slice(-8), normalizedPath];
        return rawTabs.filter((p) => navByPath.has(p));
    }, [allTabsClosed, openTabs, normalizedPath, navByPath]);

    const isInternalTab = !allTabsClosed && normalizedPath !== '/';
    const showLeftDock = !isInternalTab || pinPanelsInTabs;
    const showRightDock = showRightPanel && (!isInternalTab || pinPanelsInTabs);

    // F10 Quick Search results (Modules + cached Orders & Customers + Print action)
    const f10Results = useMemo(() => {
        const q = f10Query.trim().toLowerCase();
        const items = navItems.map((m) => ({
            type: 'module',
            key: `mod-${m.path}`,
            title: m.title,
            subtitle: m.description || m.path,
            badge: 'MODULE',
            onSelect: () => goToPath(m.path)
        }));

        if (isMainAdmin) {
            organizations.forEach((org) => {
                items.push({
                    type: 'org',
                    key: `org-${org._id}`,
                    title: `Enter Workspace: ${org.orgCode} : ${org.name}`,
                    subtitle: `${org.city || ''} • FY ${org.financialYear || ''}`.trim(),
                    badge: org.isActive === false ? 'SUSPENDED' : 'CLIENT ORG',
                    onSelect: () => {
                        enterOrgWorkspace(org);
                        goToPath('/');
                    }
                });
            });
        }

        if (!isMainAdminConsole) {
            const cachedOrders = queryClient.getQueryData(['orders']) || [];
            if (Array.isArray(cachedOrders) && navById.has('order')) {
                cachedOrders.slice(0, 40).forEach((o) => {
                    items.push({
                        type: 'order',
                        key: `ord-${o._id}`,
                        title: `${o.piNo || 'Order'} — ${o.name || ''}`,
                        subtitle: `${o.partyCode || ''} ${(o.items || []).map((i) => i.rudraCode).join(', ')}`.trim(),
                        badge: o.status || 'ORDER',
                        onSelect: () => goToPath('/orders')
                    });
                });
            }

            const cachedCustomers = queryClient.getQueryData(['customers']) || [];
            if (Array.isArray(cachedCustomers) && navById.has('customer')) {
                cachedCustomers.slice(0, 40).forEach((c) => {
                    items.push({
                        type: 'party',
                        key: `cust-${c._id}`,
                        title: c.firmName || c.personalName || 'Party',
                        subtitle: `${c.partyCode || ''} ${c.city ? `• ${c.city}` : ''}`.trim(),
                        badge: 'PARTY',
                        onSelect: () => goToPath('/customers')
                    });
                });
            }
        }

        items.push({
            type: 'action',
            key: 'act-print',
            title: `Print Current Screen (${currentTitle})`,
            subtitle: 'Ctrl+P — Open print preview for active screen',
            badge: 'ACTION',
            onSelect: () => window.print()
        });

        const filtered = q
            ? items.filter(
                  (it) =>
                      it.title.toLowerCase().includes(q) ||
                      it.subtitle.toLowerCase().includes(q) ||
                      it.badge.toLowerCase().includes(q)
              )
            : items.slice(0, 12);

        return filtered.slice(0, 12);
    }, [f10Query, navItems, isMainAdmin, organizations, enterOrgWorkspace, isMainAdminConsole, queryClient, navById, currentTitle, goToPath]);

    const handleCloseTab = useCallback((e, tabPath) => {
        if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
        const remaining = visibleOpenTabs.filter((t) => t !== tabPath);
        setOpenTabs(remaining);
        if (remaining.length === 0) {
            setAllTabsClosed(true);
            return;
        }
        if (normalizedPath === tabPath) {
            navigate(remaining[remaining.length - 1]);
        }
    }, [visibleOpenTabs, normalizedPath, navigate]);

    // Global Plus Keyboard Shortcuts (including Alt+W / Ctrl+W internal tab close)
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (
                !e.shiftKey &&
                e.key.toLowerCase() === 'w' &&
                (e.altKey || e.ctrlKey || e.metaKey)
            ) {
                if (!allTabsClosed && visibleOpenTabs.length > 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleCloseTab(e, normalizedPath);
                }
                return;
            }

            if (e.key === 'F10' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
                e.preventDefault();
                setF10Query('');
                setF10SelectedIdx(0);
                setShowF10Modal((prev) => !prev);
                return;
            }

            if (e.key === 'Escape') {
                setOpenMenuId(null);
                setShowF10Modal(false);
                setShowShortcutsModal(false);
                return;
            }

            // Plus-style Enter -> Next Field navigation inside forms
            if (e.key !== 'Enter' || e.defaultPrevented) return;
            const target = e.target;
            if (!target || target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON') return;
            if (target.dataset?.rcCell || target.dataset?.enterIgnore) return;

            const type = (target.getAttribute('type') || '').toLowerCase();
            if (type === 'submit' || type === 'button' || type === 'checkbox' || type === 'radio') return;

            const formScope = target.closest('form, .erp-form');
            if (!formScope) return;

            const focusables = Array.from(
                formScope.querySelectorAll(
                    'input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([disabled]), select:not([disabled])'
                )
            ).filter((el) => el.offsetParent !== null);

            const idx = focusables.indexOf(target);
            if (idx === -1) return;

            const nextEl = e.shiftKey ? focusables[idx - 1] : focusables[idx + 1];
            if (nextEl) {
                e.preventDefault();
                nextEl.focus();
                if (typeof nextEl.select === 'function' && nextEl.tagName === 'INPUT') {
                    nextEl.select();
                }
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [allTabsClosed, visibleOpenTabs, normalizedPath, handleCloseTab]);

    const { dateStr, timeStr } = formatFooterClock(nowClock);
    const fyLabel = activeOrg?.financialYear || getIndianFinancialYear(nowClock);
    const displayName = isMainAdmin ? 'Main Admin' : (user?.name || 'User').trim();
    const displayRole = isMainAdmin ? 'Super Admin' : (user?.role || 'Staff');
    const showRoleParen = displayRole.toLowerCase() !== displayName.toLowerCase();

    const brandTitle = isMainAdmin
        ? 'Main Admin'
        : (activeOrg?.name || activeOrg?.shortName || 'Organization ERP');
    const brandSubtitle = isMainAdmin
        ? (isInspectingOrg ? `Inspecting: ${activeOrg?.orgCode || ''}` : 'Super Admin Platform')
        : 'Client Workspace';
    const brandInitial = isMainAdmin
        ? 'MA'
        : ((activeOrg?.shortName || activeOrg?.name || 'O').slice(0, 2).toUpperCase());

    return (
        <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-[#e8ebee] text-[#0f172a]">
            {/* TOP SHELL BAR 1: Rudra Industrial Steel Toolbar (#cfd6de) */}
            <header className="plus-shell-chrome no-print sticky top-0 z-40 bg-[#cfd6de] border-b border-[#adb7c2] shadow-2xs">
                <div className="h-11 px-2.5 sm:px-3 flex items-center justify-between gap-2 border-b border-[#b9c2cc]">
                    <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                        <button
                            type="button"
                            onClick={() => setIsMobileOpen(true)}
                            className="p-1.5 text-slate-900 hover:bg-black/10 rounded lg:hidden shrink-0 cursor-pointer"
                            aria-label="Open Navigation Menu"
                        >
                            <Menu className="w-5 h-5" />
                        </button>

                        <button
                            type="button"
                            onClick={() => goToPath('/')}
                            className="flex items-center gap-2 shrink-0 cursor-pointer"
                            title={isMainAdmin ? 'Main Admin (Super Admin)' : (activeOrg?.name || 'Organization ERP')}
                        >
                            <div className="w-7 h-7 rounded bg-[#0f2942] border border-[#0d9488] text-white font-black text-xs flex items-center justify-center shadow-xs">
                                {brandInitial}
                            </div>
                            <div className="leading-none text-left">
                                <span className="font-black text-xs sm:text-sm text-[#0f2942] block tracking-tight max-w-[170px] truncate">
                                    {brandTitle}
                                </span>
                                <span className="text-[9px] font-extrabold text-[#0f766e] uppercase tracking-wider">
                                    {brandSubtitle}
                                </span>
                            </div>
                        </button>

                        {/* Client Organization Badge / Switcher (Main Admin picks which client org to enter; Clients stay locked in their single org) */}
                        <div ref={orgMenuRef} className="relative hidden md:flex items-center gap-1.5 pl-2 border-l border-slate-400/70">
                            {isMainAdmin ? (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setShowOrgSwitcher((v) => !v)}
                                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded hover:bg-white/60 text-xs font-bold text-[#0f2942] transition-colors cursor-pointer"
                                        title="Choose which Client Organization to open or view"
                                    >
                                        <Building2 className="w-3.5 h-3.5 text-[#0d9488]" />
                                        <span>
                                            {isInspectingOrg && activeOrg
                                                ? `${activeOrg.orgCode} : ${activeOrg.name}`
                                                : `Select Client Org (${organizations.length})`}
                                        </span>
                                        <ChevronDown className="w-3 h-3 opacity-70" />
                                    </button>
                                    {isInspectingOrg && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                exitToMainAdmin();
                                                goToPath('/');
                                            }}
                                            className="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 text-[10px] font-extrabold cursor-pointer"
                                            title="Leave Client Org view and return to Main Admin Dashboard"
                                        >
                                            Exit Org
                                        </button>
                                    )}
                                </>
                            ) : (
                                <div
                                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-bold text-[#0f2942]"
                                    title="Your Organization"
                                >
                                    <Building2 className="w-3.5 h-3.5 text-[#0d9488]" />
                                    <span>{activeOrg ? `${activeOrg.orgCode} : ${activeOrg.name}` : 'Organization'}</span>
                                    <span className="text-slate-400">|</span>
                                    <span className="text-[#0f766e]">FY {fyLabel}</span>
                                </div>
                            )}

                            {showOrgSwitcher && isMainAdmin && (
                                <div className="absolute left-2 top-full mt-1 w-72 bg-white border border-slate-300 rounded-md shadow-xl py-1 z-50">
                                    <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-400">
                                        Client Organizations ({organizations.length})
                                    </div>
                                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                                        {isInspectingOrg && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setShowOrgSwitcher(false);
                                                    exitToMainAdmin();
                                                    goToPath('/');
                                                }}
                                                className="w-full px-3 py-2 flex items-center justify-between text-left text-xs bg-purple-50 text-purple-900 font-bold hover:bg-purple-100 cursor-pointer"
                                            >
                                                <span>← Return to Main Admin Dashboard</span>
                                            </button>
                                        )}
                                        {organizations.map((org) => {
                                            const isCurrent = isInspectingOrg && String(org._id) === String(activeOrg?._id);
                                            return (
                                                <button
                                                    key={org._id}
                                                    type="button"
                                                    onClick={() => {
                                                        enterOrgWorkspace(org);
                                                        setShowOrgSwitcher(false);
                                                        goToPath('/');
                                                    }}
                                                    className={`w-full px-3 py-2 flex items-center justify-between text-left text-xs transition-colors cursor-pointer ${
                                                        isCurrent ? 'bg-teal-50 text-[#0f2942] font-bold' : 'hover:bg-slate-50 text-slate-700 font-semibold'
                                                    }`}
                                                >
                                                    <div className="min-w-0 pr-2">
                                                        <div className="truncate flex items-center gap-1.5">
                                                            <span>{org.orgCode} : {org.name}</span>
                                                            {org.isActive === false && (
                                                                <span className="text-[9px] px-1 rounded bg-rose-100 text-rose-700">OFF</span>
                                                            )}
                                                        </div>
                                                        <div className="text-[10px] text-slate-400">
                                                            FY {org.financialYear || fyLabel}{org.city ? ` • ${org.city}` : ''}
                                                        </div>
                                                    </div>
                                                    {isCurrent && <Check className="w-3.5 h-3.5 text-[#0d9488] shrink-0" />}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div className="p-1.5 border-t border-slate-100 bg-slate-50">
                                        <button
                                            type="button"
                                            onClick={() => goToPath('/admin?tab=organizations')}
                                            className="w-full px-2.5 py-1.5 rounded bg-[#0f2942] hover:bg-[#173a5c] text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                                        >
                                            <Shield className="w-3 h-3 text-teal-300" />
                                            Create / Manage Organizations
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Right Industrial Toolbar: Main Admin ONLY + Command Search (F10) + Shortcuts + User */}
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        {isMainAdmin && (
                            <button
                                type="button"
                                onClick={() => goToPath('/admin')}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 border rounded text-[11px] font-bold shadow-2xs transition-colors cursor-pointer ${
                                    normalizedPath === '/admin' && !allTabsClosed
                                        ? 'bg-[#0f2942] text-white border-[#0f2942]'
                                        : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-300'
                                }`}
                                title="Main Admin Control Panel (Organizations & Users)"
                            >
                                <Shield className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Main Admin Panel</span>
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => {
                                setF10Query('');
                                setF10SelectedIdx(0);
                                setShowF10Modal(true);
                            }}
                            className="inline-flex items-center gap-2 px-3 py-1 bg-white hover:bg-slate-50 border border-slate-400 rounded-full text-[11px] font-bold text-slate-800 shadow-2xs transition-colors cursor-pointer"
                            title="Command Search — Modules, Orders & Parties (F10)"
                        >
                            <Search className="w-3.5 h-3.5 text-[#0d9488]" />
                            <span className="hidden sm:inline">Command Search (F10)</span>
                            <span className="sm:hidden">F10</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setShowShortcutsModal(true)}
                            className="hidden sm:inline-flex items-center justify-center w-7 h-7 bg-[#0f2942] hover:bg-[#173a5c] border border-[#0f2942] text-teal-300 rounded shadow-2xs cursor-pointer"
                            title="Keyboard Shortcuts"
                        >
                            <Keyboard className="w-3.5 h-3.5" />
                        </button>

                        {!isInstalled && (
                            <button
                                type="button"
                                onClick={handleInstallClick}
                                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-400 hover:bg-slate-100 text-slate-800 text-[11px] font-bold rounded cursor-pointer"
                                title="Install App"
                            >
                                <Download className="w-3.5 h-3.5 text-[#0d9488]" />
                                <span className="hidden xl:inline">Install</span>
                            </button>
                        )}

                        <div className="flex items-center gap-1.5 bg-white/95 border border-slate-400 rounded px-2 py-1">
                            <div className={`w-5 h-5 rounded ${isMainAdmin ? 'bg-purple-700' : 'bg-[#0f2942]'} text-white flex items-center justify-center font-bold text-[10px] shrink-0`}>
                                {isMainAdmin
                                    ? 'MA'
                                    : user?.name
                                        ?.split(' ')
                                        .map((n) => n[0])
                                        .join('')
                                        .toUpperCase()
                                        .slice(0, 2) || 'U'}
                            </div>
                            <span className="text-[11px] font-bold text-slate-900 hidden sm:inline max-w-[160px] truncate">
                                {isMainAdmin ? 'Main Admin (Super Admin)' : (user?.name || 'User')}
                            </span>
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                logout();
                                window.location.href = '/login';
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-slate-400 hover:bg-rose-600 hover:border-rose-600 hover:text-white text-slate-800 text-[11px] font-bold rounded transition-colors cursor-pointer"
                            title="Sign Out"
                        >
                            <LogOut className="w-3.5 h-3.5" />
                            <span className="hidden md:inline">Sign Out</span>
                        </button>
                    </div>
                </div>

                {/* TOP BAR 2: Horizontal Dropdown Menu Bar (Desktop lg+) */}
                <div
                    ref={menuBarRef}
                    className="hidden lg:flex items-center justify-between h-8 px-3 bg-[#dfe5ec] border-b border-[#b9c2cc] text-xs select-none"
                >
                    <div className="flex items-center gap-1">
                        {menuGroups.map((group) => {
                            const GIcon = group.icon;
                            const isOpen = openMenuId === group.id;
                            const hasActiveChild = group.entries.some((e) => e.path === normalizedPath);
                            return (
                                <div key={group.id} className="relative">
                                    <button
                                        type="button"
                                        onClick={() => setOpenMenuId((prev) => (prev === group.id ? null : group.id))}
                                        onMouseEnter={() => {
                                            if (openMenuId) setOpenMenuId(group.id);
                                        }}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                                            isOpen
                                                ? 'bg-blue-600 text-white'
                                                : hasActiveChild
                                                ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                                : 'text-slate-700 hover:bg-slate-200/70'
                                        }`}
                                    >
                                        <GIcon className="w-3.5 h-3.5" />
                                        <span>{group.label}</span>
                                        <ChevronDown className="w-3 h-3 opacity-70" />
                                    </button>

                                    {isOpen && (
                                        <div className="absolute left-0 top-full mt-0.5 w-60 bg-white border border-slate-300 rounded-md shadow-lg py-1 z-50">
                                            {group.entries.map((entry) => {
                                                const EIcon = entry.icon;
                                                const active = entry.path === normalizedPath;
                                                return (
                                                    <button
                                                        key={entry.id}
                                                        type="button"
                                                        onClick={() => goToPath(entry.path)}
                                                        className={`w-full px-3 py-1.5 flex items-center justify-between text-left text-xs transition-colors cursor-pointer ${
                                                            active
                                                                ? 'bg-blue-600 text-white font-bold'
                                                                : 'text-slate-700 hover:bg-blue-50 hover:text-blue-800 font-semibold'
                                                        }`}
                                                    >
                                                        <span className="flex items-center gap-2">
                                                            <EIcon className="w-3.5 h-3.5 shrink-0" />
                                                            <span>{entry.title}</span>
                                                        </span>
                                                        <ChevronRight className="w-3 h-3 opacity-50" />
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        })}

                        {/* Utility Menu Dropdown (Print, F10 Search, Shortcuts) */}
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setOpenMenuId((prev) => (prev === 'utility' ? null : 'utility'))}
                                onMouseEnter={() => {
                                    if (openMenuId) setOpenMenuId('utility');
                                }}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                                    openMenuId === 'utility'
                                        ? 'bg-blue-600 text-white'
                                        : 'text-slate-700 hover:bg-slate-200/70'
                                }`}
                            >
                                <Wrench className="w-3.5 h-3.5" />
                                <span>Utility</span>
                                <ChevronDown className="w-3 h-3 opacity-70" />
                            </button>

                            {openMenuId === 'utility' && (
                                <div className="absolute left-0 top-full mt-0.5 w-60 bg-white border border-slate-300 rounded-md shadow-lg py-1 z-50">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setOpenMenuId(null);
                                            setShowF10Modal(true);
                                        }}
                                        className="w-full px-3 py-1.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer"
                                    >
                                        <span className="flex items-center gap-2">
                                            <Search className="w-3.5 h-3.5" /> Quick Launcher
                                        </span>
                                        <span className="text-[10px] font-mono text-slate-400">F10</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setOpenMenuId(null);
                                            window.print();
                                        }}
                                        className="w-full px-3 py-1.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer"
                                    >
                                        <span className="flex items-center gap-2">
                                            <Printer className="w-3.5 h-3.5" /> Print Current Screen
                                        </span>
                                        <span className="text-[10px] font-mono text-slate-400">Ctrl+P</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setOpenMenuId(null);
                                            setShowShortcutsModal(true);
                                        }}
                                        className="w-full px-3 py-1.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer"
                                    >
                                        <span className="flex items-center gap-2">
                                            <Keyboard className="w-3.5 h-3.5" /> ERP Shortcuts Help
                                        </span>
                                        <ChevronRight className="w-3 h-3 opacity-50" />
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500">
                        <span className="text-slate-700">{currentTitle}</span>
                        {isInternalTab && (
                            <button
                                type="button"
                                onClick={() => setPinPanelsInTabs((v) => !v)}
                                className={`hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded border cursor-pointer ${
                                    pinPanelsInTabs
                                        ? 'border-[#0d9488] bg-teal-50 text-[#0f2942]'
                                        : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
                                }`}
                                title={pinPanelsInTabs ? 'Expand tab to full screen' : 'Show side shortcut panels'}
                            >
                                {pinPanelsInTabs ? <Maximize2 className="w-3 h-3" /> : <PanelLeft className="w-3 h-3" />}
                                <span>{pinPanelsInTabs ? 'Full Screen' : 'Show Panels'}</span>
                            </button>
                        )}
                        {!isInternalTab && (
                            <button
                                type="button"
                                onClick={() => setShowRightPanel((v) => !v)}
                                className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                                title={showRightPanel ? 'Hide Right Shortcuts' : 'Show Right Shortcuts'}
                            >
                                {showRightPanel ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
                                <span>{showRightPanel ? 'Hide Shortcuts' : 'Quick Access'}</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* TOP BAR 3: Open Window Tabs Strip (All tabs including Dashboard are easily closable) */}
                <div className="hidden lg:flex items-center gap-1 px-2.5 pt-1 bg-[#d6dde5] border-b border-[#b9c2cc] overflow-x-auto no-scrollbar min-h-[29px]">
                    {visibleOpenTabs.map((tabPath) => {
                        const mod = navByPath.get(tabPath);
                        if (!mod) return null;
                        const TabIcon = mod.icon;
                        const active = normalizedPath === tabPath;
                        return (
                            <div
                                key={tabPath}
                                onClick={() => goToPath(tabPath)}
                                onAuxClick={(e) => {
                                    if (e.button === 1) handleCloseTab(e, tabPath);
                                }}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-t text-[11px] font-bold border-x border-t cursor-pointer shrink-0 transition-colors ${
                                    active
                                        ? 'bg-white text-[#0f2942] border-[#b0bac5] border-t-2 border-t-[#0d9488] -mb-px pb-[5px]'
                                        : 'bg-[#e8ebee] text-slate-700 border-[#c4ccd6] hover:bg-white/80'
                                }`}
                            >
                                <TabIcon className={`w-3 h-3 ${active ? 'text-[#0d9488]' : 'text-slate-600'}`} />
                                <span>{mod.title}</span>
                                <button
                                    type="button"
                                    onClick={(e) => handleCloseTab(e, tabPath)}
                                    className="ml-0.5 p-0.5 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-700 cursor-pointer"
                                    title={`Close ${mod.title}`}
                                >
                                    <X className="w-2.5 h-2.5" />
                                </button>
                            </div>
                        );
                    })}
                    {allTabsClosed && (
                        <button
                            type="button"
                            onClick={() => goToPath('/')}
                            className="px-2.5 py-0.5 mb-0.5 rounded bg-white border border-slate-300 text-[11px] font-bold text-[#0f2942] hover:border-[#0d9488] cursor-pointer"
                        >
                            + Reopen Dashboard
                        </button>
                    )}
                </div>
            </header>

            {/* Mobile/Tablet Sidebar Backdrop & Drawer */}
            {isMobileOpen && (
                <div
                    className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] z-50 lg:hidden no-print"
                    onClick={() => setIsMobileOpen(false)}
                />
            )}
            <aside
                className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-300 shadow-2xl transition-transform duration-200 lg:hidden flex flex-col no-print ${
                    isMobileOpen ? 'translate-x-0' : '-translate-x-full'
                }`}
            >
                <div className="h-12 flex items-center justify-between px-4 border-b border-slate-200 bg-slate-50">
                    <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-md bg-[#0f2942] text-white font-black text-xs flex items-center justify-center">
                            {brandInitial}
                        </div>
                        <span className="font-bold text-sm text-slate-900 truncate max-w-[160px]">
                            {brandTitle}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsMobileOpen(false)}
                        className="p-1 text-slate-500 hover:text-slate-900 rounded"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
                    {menuGroups.map((group) => (
                        <div key={group.id}>
                            <div className="px-2 pb-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                                {group.label}
                            </div>
                            <div className="space-y-0.5">
                                {group.entries.map((entry) => {
                                    const Icon = entry.icon;
                                    const active = entry.path === normalizedPath;
                                    return (
                                        <button
                                            key={entry.id}
                                            type="button"
                                            onClick={() => goToPath(entry.path)}
                                            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-bold transition-colors ${
                                                active
                                                    ? 'bg-blue-600 text-white'
                                                    : 'text-slate-700 hover:bg-slate-100'
                                            }`}
                                        >
                                            <Icon className="w-4 h-4 shrink-0" />
                                            <span className="truncate">{entry.title}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </nav>
            </aside>

            {/* MAIN DESKTOP WORKSPACE — Full-screen when internal tab is open, 3-zone launcher on Dashboard */}
            <div className="flex-1 flex w-full max-w-full min-w-0 items-start bg-[#e8ebee]">
                {/* ZONE 1: Borderless 2-Column Desktop Shortcut Icons (Visible on Dashboard or when Pinned) */}
                {showLeftDock && (
                    <nav
                        aria-label="Quick Module Tiles"
                        className="plus-shell-chrome no-print hidden lg:flex flex-col justify-between w-[156px] xl:w-[164px] shrink-0 lg:sticky lg:top-[105px] lg:h-[calc(100vh-133px)] overflow-y-auto px-2 py-2.5 bg-[#e8ebee] select-none"
                    >
                        <div className="grid grid-cols-2 gap-x-1.5 gap-y-2.5">
                            {leftDockTiles.map((item) => {
                                const Icon = item.icon;
                                const active = !allTabsClosed && normalizedPath === item.path;
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => goToPath(item.path)}
                                        title={item.title}
                                        className={`py-1.5 px-1 rounded flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                                            active
                                                ? 'bg-white ring-1 ring-[#0d9488] text-[#0f2942] shadow-2xs'
                                                : 'bg-transparent text-slate-900 hover:bg-white/70'
                                        }`}
                                    >
                                        <Icon className={`w-6 h-6 ${active ? 'text-[#0d9488]' : 'text-[#0f2942]'}`} strokeWidth={1.8} />
                                        <span className="text-[10.5px] font-bold leading-tight text-center truncate w-full px-0.5 text-[#0f2942]">
                                            {SHORT_LABELS[item.id] || item.title}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Bottom-Left Square Utility Icons */}
                        <div className="grid grid-cols-3 gap-1.5 pt-2.5 mt-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setF10Query('');
                                    setF10SelectedIdx(0);
                                    setShowF10Modal(true);
                                }}
                                title="Command Search (F10)"
                                className="h-8 rounded border border-slate-400 bg-white hover:border-[#0d9488] text-[#0f2942] flex items-center justify-center cursor-pointer shadow-2xs"
                            >
                                <Search className="w-3.5 h-3.5" strokeWidth={2.2} />
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowShortcutsModal(true)}
                                title="Keyboard Shortcuts"
                                className="h-8 rounded border border-slate-400 bg-white hover:border-[#0d9488] text-[#0f2942] flex items-center justify-center cursor-pointer shadow-2xs"
                            >
                                <Keyboard className="w-3.5 h-3.5" strokeWidth={2.2} />
                            </button>
                            <button
                                type="button"
                                onClick={() => window.print()}
                                title="Print Screen (Ctrl+P)"
                                className="h-8 rounded border border-slate-400 bg-white hover:border-[#0d9488] text-[#0f2942] flex items-center justify-center cursor-pointer shadow-2xs"
                            >
                                <Printer className="w-3.5 h-3.5" strokeWidth={2.2} />
                            </button>
                        </div>
                    </nav>
                )}

                {/* ZONE 2: Full-Screen Center Main Page Workspace */}
                <main className={`plus-workspace flex-1 w-full min-w-0 flex flex-col pb-24 lg:pb-12 ${isInternalTab && !pinPanelsInTabs ? 'p-2 sm:p-3 lg:px-4' : 'p-2 sm:p-3 lg:p-3.5'}`}>
                    {allTabsClosed ? (
                        <div className="bg-white rounded-xl border border-slate-300 p-6 sm:p-8 shadow-xs space-y-5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                                <div>
                                    <h2 className="text-lg font-black text-[#0f2942]">Workspace Ready — Quick Launcher</h2>
                                    <p className="text-xs text-slate-500">
                                        {activeOrg ? `${activeOrg.orgCode} : ${activeOrg.name} (FY ${fyLabel})` : 'Select any module to open full screen'}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => goToPath('/')}
                                    className="px-3.5 py-1.5 rounded-lg bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold cursor-pointer self-start sm:self-auto"
                                >
                                    Reopen Dashboard
                                </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                                {navItems.map((item) => {
                                    const MIcon = item.icon;
                                    return (
                                        <button
                                            key={item.id}
                                            type="button"
                                            onClick={() => goToPath(item.path)}
                                            className="p-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white hover:border-[#0d9488] hover:shadow-sm text-left transition-all cursor-pointer space-y-1.5"
                                        >
                                            <MIcon className="w-5 h-5 text-[#0d9488]" />
                                            <div className="text-xs font-bold text-slate-900">{item.title}</div>
                                            <div className="text-[11px] text-slate-500 line-clamp-2">{item.description}</div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        <Outlet />
                    )}
                </main>

                {/* ZONE 3: Floating White "Quick Access" Stack (Visible on Dashboard or when Pinned) */}
                {showRightDock && (
                    <aside
                        aria-label="Quick Options"
                        className="plus-shell-chrome no-print hidden xl:flex flex-col w-[174px] shrink-0 xl:sticky xl:top-[108px] xl:max-h-[calc(100vh-140px)] overflow-y-auto p-2 my-2 mr-2 bg-white border border-slate-300 rounded shadow-xs select-none gap-1"
                    >
                        <div className="px-2 py-1.5 rounded bg-[#0f2942] text-center text-[11px] font-bold text-white tracking-wide">
                            Quick Access
                        </div>
                        {rightOptionLinks.map((item) => {
                            const active = !allTabsClosed && normalizedPath === item.path;
                            return (
                                <button
                                    key={item.path}
                                    type="button"
                                    onClick={() => goToPath(item.path)}
                                    className={`w-full px-2 py-1.5 rounded border text-[11px] font-bold text-center truncate transition-colors cursor-pointer ${
                                        active
                                            ? 'bg-[#0d9488] text-white border-[#0f766e]'
                                            : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50 hover:border-[#0d9488]'
                                    }`}
                                    title={item.title}
                                >
                                    {item.title}
                                </button>
                            );
                        })}

                        <button
                            type="button"
                            onClick={() => {
                                logout();
                                window.location.href = '/login';
                            }}
                            className="mt-1 w-full px-2 py-1.5 rounded border border-slate-300 bg-slate-200 hover:bg-rose-600 hover:border-rose-600 text-[11px] font-bold text-slate-700 hover:text-white flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                            Sign Out
                        </button>
                    </aside>
                )}
            </div>

            {/* BOTTOM STATUS & UTILITY BAR (Desktop lg+) */}
            <footer className="plus-shell-chrome no-print hidden lg:flex fixed bottom-0 inset-x-0 h-7 bg-white border-t border-slate-300 px-3 items-center justify-between text-[11px] text-slate-800 z-30">
                <div className="flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        Live Sync
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="text-slate-500 font-medium">
                        <strong>F10</strong> Search • <strong>Alt+W / Ctrl+W</strong> Close Tab • <strong>Enter</strong> Next Field • <strong>Ctrl+P</strong> Print
                    </span>
                </div>

                <div className="font-bold text-slate-800">
                    {displayName}
                    {showRoleParen && (
                        <span className="text-slate-400 font-semibold"> ({displayRole})</span>
                    )}
                </div>

                <div className="flex items-center gap-3 font-bold text-slate-800 tabular-nums">
                    <button
                        type="button"
                        onClick={() => setShowShortcutsModal(true)}
                        className="p-0.5 text-slate-600 hover:text-slate-950 cursor-pointer"
                        title="Keyboard Shortcuts"
                    >
                        <Keyboard className="w-3.5 h-3.5" />
                    </button>
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="p-0.5 text-slate-600 hover:text-slate-950 cursor-pointer"
                        title="Print Screen"
                    >
                        <Printer className="w-3.5 h-3.5" />
                    </button>
                    <span>{dateStr}</span>
                    <span className="inline-flex items-center gap-1 text-blue-700">
                        <Clock className="w-3 h-3" />
                        {timeStr}
                    </span>
                </div>
            </footer>

            {/* Subtle Back-to-Top Helper Button */}
            {showScrollTop && (
                <button
                    type="button"
                    onClick={handleScrollToTop}
                    aria-label="Scroll to top"
                    className="plus-shell-chrome fixed bottom-[5.15rem] right-3.5 lg:bottom-9 lg:right-48 z-30 no-print flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white text-slate-800 border border-slate-300 shadow-sm hover:bg-blue-600 hover:text-white hover:border-blue-600 text-[11px] font-bold transition-colors cursor-pointer"
                >
                    <ArrowUp className="w-3.5 h-3.5" />
                    <span>Top</span>
                </button>
            )}

            {/* Mobile Quick Navigation Backdrop */}
            {isQuickSheetOpen && (
                <div
                    className="fixed inset-0 bg-slate-900/30 backdrop-blur-[2px] z-40 lg:hidden no-print"
                    onClick={() => setIsQuickSheetOpen(false)}
                />
            )}

            {/* Mobile Bottom Navigation Dock (< lg) */}
            <nav
                aria-label="Mobile Navigation"
                className="plus-shell-chrome lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-xl border-t border-slate-300 shadow-[0_-6px_20px_-8px_rgba(15,23,42,0.12)] px-2 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] no-print mobile-bottom-dock"
            >
                <div className="grid grid-cols-5 items-center gap-1 max-w-lg mx-auto">
                    {leftMobileDock.map((item) => {
                        const Icon = item.icon;
                        return (
                            <NavLink
                                key={item.id}
                                to={item.path}
                                end={item.path === '/'}
                                onClick={closeMobileDrawers}
                                className={({ isActive }) =>
                                    `flex flex-col items-center justify-center py-1 px-1 rounded-md transition-all ${
                                        isActive ? 'text-blue-700 font-bold' : 'text-slate-500 font-medium'
                                    }`
                                }
                            >
                                {({ isActive }) => (
                                    <>
                                        <div className={`p-1.5 rounded-md ${isActive ? 'bg-blue-50 text-blue-700' : ''}`}>
                                            <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                                        </div>
                                        <span className="text-[10px] leading-tight mt-0.5 truncate max-w-full">
                                            {MOBILE_LABELS[item.id] || SHORT_LABELS[item.id] || item.title}
                                        </span>
                                    </>
                                )}
                            </NavLink>
                        );
                    })}

                    <button
                        type="button"
                        onClick={() => setIsQuickSheetOpen((prev) => !prev)}
                        className="flex flex-col items-center justify-center py-1 px-1 rounded-md cursor-pointer"
                        aria-label="Open All Modules"
                    >
                        <div
                            className={`px-3 py-1.5 rounded-md flex items-center justify-center ${
                                isQuickSheetOpen ? 'bg-slate-800 text-white' : 'bg-blue-600 text-white shadow-xs'
                            }`}
                        >
                            {isQuickSheetOpen ? <X className="w-[18px] h-[18px]" /> : <LayoutGrid className="w-[18px] h-[18px]" />}
                        </div>
                        <span className="text-[10px] font-bold text-slate-800 leading-tight mt-0.5">Modules</span>
                    </button>

                    {rightMobileDock.map((item) => {
                        const Icon = item.icon;
                        return (
                            <NavLink
                                key={item.id}
                                to={item.path}
                                end={item.path === '/'}
                                onClick={closeMobileDrawers}
                                className={({ isActive }) =>
                                    `flex flex-col items-center justify-center py-1 px-1 rounded-md transition-all ${
                                        isActive ? 'text-blue-700 font-bold' : 'text-slate-500 font-medium'
                                    }`
                                }
                            >
                                {({ isActive }) => (
                                    <>
                                        <div className={`p-1.5 rounded-md ${isActive ? 'bg-blue-50 text-blue-700' : ''}`}>
                                            <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                                        </div>
                                        <span className="text-[10px] leading-tight mt-0.5 truncate max-w-full">
                                            {MOBILE_LABELS[item.id] || SHORT_LABELS[item.id] || item.title}
                                        </span>
                                    </>
                                )}
                            </NavLink>
                        );
                    })}
                </div>
            </nav>

            {/* Mobile All-Modules Sheet */}
            {isQuickSheetOpen && (
                <div className="plus-shell-chrome lg:hidden fixed inset-x-0 bottom-0 z-50 bg-white rounded-t-2xl shadow-2xl border-t border-slate-300 max-h-[80vh] overflow-y-auto pb-[calc(1.25rem+env(safe-area-inset-bottom))] no-print">
                    <div className="sticky top-0 bg-slate-50 z-10 px-4 pt-3 pb-2.5 border-b border-slate-200 flex items-center justify-between">
                        <div>
                            <h2 className="text-sm font-bold text-slate-900">All ERP Modules</h2>
                            <p className="text-[11px] text-slate-500">Plus Quick Switcher</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsQuickSheetOpen(false)}
                            className="p-1.5 rounded-md bg-slate-200/70 text-slate-600"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                    <div className="p-4 grid grid-cols-3 gap-2">
                        {navItems.map((item) => {
                            const Icon = item.icon;
                            const isActive = normalizedPath === item.path;
                            return (
                                <NavLink
                                    key={item.id}
                                    to={item.path}
                                    end={item.path === '/'}
                                    onClick={closeMobileDrawers}
                                    className={`flex flex-col items-center justify-center text-center gap-1.5 p-2.5 rounded-lg border ${
                                        isActive
                                            ? 'bg-blue-600 text-white border-blue-700'
                                            : 'bg-slate-50 border-slate-200 text-slate-700'
                                    }`}
                                >
                                    <Icon className="w-4 h-4" />
                                    <span className="text-[11px] font-bold leading-tight line-clamp-1">
                                        {SHORT_LABELS[item.id] || item.title}
                                    </span>
                                </NavLink>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* F10 QUICK COMMAND PALETTE (Plus Quick Launcher) */}
            {showF10Modal && (
                <div
                    className="plus-shell-chrome no-print fixed inset-0 bg-slate-900/45 z-50 flex items-start justify-center pt-16 sm:pt-24 p-4"
                    onClick={() => setShowF10Modal(false)}
                >
                    <div
                        className="bg-white rounded-lg border border-slate-300 shadow-2xl w-full max-w-lg overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-200 bg-slate-50">
                            <Search className="w-4 h-4 text-blue-600 shrink-0" />
                            <input
                                ref={f10InputRef}
                                type="text"
                                data-enter-ignore="true"
                                value={f10Query}
                                onChange={(e) => {
                                    setF10Query(e.target.value);
                                    setF10SelectedIdx(0);
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'ArrowDown') {
                                        e.preventDefault();
                                        setF10SelectedIdx((i) => Math.min(i + 1, Math.max(f10Results.length - 1, 0)));
                                    } else if (e.key === 'ArrowUp') {
                                        e.preventDefault();
                                        setF10SelectedIdx((i) => Math.max(i - 1, 0));
                                    } else if (e.key === 'Enter') {
                                        e.preventDefault();
                                        const chosen = f10Results[f10SelectedIdx];
                                        if (chosen) {
                                            setShowF10Modal(false);
                                            chosen.onSelect();
                                        }
                                    }
                                }}
                                placeholder="Jump to module, PI order, party name, or print..."
                                className="w-full bg-transparent text-xs sm:text-sm font-semibold text-slate-900 outline-none"
                            />
                            <button
                                type="button"
                                onClick={() => setShowF10Modal(false)}
                                className="text-[10px] font-mono px-1.5 py-0.5 bg-white border border-slate-300 rounded text-slate-500"
                            >
                                ESC
                            </button>
                        </div>
                        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                            {f10Results.length === 0 ? (
                                <div className="p-6 text-center text-xs text-slate-400">
                                    No matching module or record found.
                                </div>
                            ) : (
                                f10Results.map((res, idx) => (
                                    <button
                                        key={res.key}
                                        type="button"
                                        onClick={() => {
                                            setShowF10Modal(false);
                                            res.onSelect();
                                        }}
                                        onMouseEnter={() => setF10SelectedIdx(idx)}
                                        className={`w-full px-3.5 py-2 flex items-center justify-between text-left text-xs cursor-pointer ${
                                            idx === f10SelectedIdx ? 'bg-blue-600 text-white' : 'hover:bg-slate-50 text-slate-800'
                                        }`}
                                    >
                                        <div className="min-w-0 pr-2">
                                            <div className="font-bold truncate">{res.title}</div>
                                            {res.subtitle && (
                                                <div
                                                    className={`text-[10px] truncate ${
                                                        idx === f10SelectedIdx ? 'text-blue-100' : 'text-slate-400'
                                                    }`}
                                                >
                                                    {res.subtitle}
                                                </div>
                                            )}
                                        </div>
                                        <span
                                            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase shrink-0 ${
                                                idx === f10SelectedIdx
                                                    ? 'bg-white/20 text-white'
                                                    : 'bg-slate-100 text-slate-600'
                                            }`}
                                        >
                                            {res.badge}
                                        </span>
                                    </button>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* KEYBOARD SHORTCUTS HELP MODAL */}
            {showShortcutsModal && (
                <div
                    className="plus-shell-chrome no-print fixed inset-0 bg-slate-900/45 z-50 flex items-center justify-center p-4"
                    onClick={() => setShowShortcutsModal(false)}
                >
                    <div
                        className="bg-white rounded-lg border border-slate-300 shadow-2xl max-w-md w-full p-5 space-y-3"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                                <Keyboard className="w-4 h-4 text-blue-600" /> Plus ERP Keyboard Shortcuts
                            </h3>
                            <button
                                type="button"
                                onClick={() => setShowShortcutsModal(false)}
                                className="text-slate-400 hover:text-slate-700"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="space-y-2 text-xs">
                            {[
                                ['F10 / Ctrl+K', 'Open Quick Search & Module Launcher'],
                                ['Alt + W / Ctrl + W', 'Close active internal ERP tab (Ctrl+W in App mode)'],
                                ['Enter (in Forms)', 'Move cursor to next input field'],
                                ['Shift + Enter', 'Move cursor to previous field'],
                                ['Arrow Up / Down', 'Navigate Route Card rows & F10 menu'],
                                ['Ctrl + P', 'Print active screen / Route Card / Sheet'],
                                ['Esc', 'Close open menus & popups']
                            ].map(([keyLabel, desc]) => (
                                <div key={keyLabel} className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0">
                                    <span className="text-slate-600 font-medium">{desc}</span>
                                    <kbd className="px-2 py-0.5 bg-slate-100 border border-slate-300 rounded font-mono text-[10px] font-bold text-slate-800">
                                        {keyLabel}
                                    </kbd>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* PWA Install Guidance Modal */}
            {showInstallGuide && (
                <div className="plus-shell-chrome no-print fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-lg max-w-md w-full p-5 shadow-2xl border border-slate-300">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                                <Download className="w-4 h-4 text-blue-600" /> Install {brandTitle} App
                            </h3>
                            <button
                                type="button"
                                onClick={() => setShowInstallGuide(false)}
                                className="text-slate-400 hover:text-slate-600"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="py-3 space-y-2.5 text-xs text-slate-600">
                            <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                                <strong className="text-slate-800 block">Android / Chrome:</strong> Menu (⋮) → &quot;Install app&quot;
                            </div>
                            <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                                <strong className="text-slate-800 block">PC / Laptop:</strong> Address bar right side → Click Install icon (⊕)
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setShowInstallGuide(false)}
                            className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded text-xs cursor-pointer"
                        >
                            Got It
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
