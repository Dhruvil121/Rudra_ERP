import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Truck, Search, Printer, MapPin, Clock, CheckCircle2,
    PackageCheck, Calendar, Edit3, X, Loader2, Layers, Package, FileText
} from 'lucide-react';
import { useAssemblies, useDispatchAssembly } from '../hooks/useAssemblingData';
import { useOrders } from '../hooks/useOrderData';
import { ACTIONS, useAuth } from '../context/AuthContext';
import { useFeedback } from '../context/FeedbackContext';

const DEFAULT_TRANSPORT_SUGGESTIONS = [
    'Speed Post',
    'Traveller / Bus Parcel',
    'VRL Logistics',
    'Gati Cargo',
    'DTDC Courier',
    'Blue Dart',
    'Delhivery',
    'Local Tempo / Self'
];

const loadTransportSuggestions = () => {
    try {
        const saved = JSON.parse(localStorage.getItem('rudra_transport_suggestions') || '[]');
        return Array.from(new Set([...saved, ...DEFAULT_TRANSPORT_SUGGESTIONS]));
    } catch {
        return DEFAULT_TRANSPORT_SUGGESTIONS;
    }
};

const saveTransportSuggestion = (name) => {
    const clean = (name || '').trim();
    if (!clean) return;
    try {
        const existing = JSON.parse(localStorage.getItem('rudra_transport_suggestions') || '[]');
        const updated = Array.from(new Set([clean, ...existing])).slice(0, 20);
        localStorage.setItem('rudra_transport_suggestions', JSON.stringify(updated));
    } catch {
        // Ignore storage errors
    }
};

const formatDateTime = (val) => {
    if (!val) return '-';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
    });
};

export default function DispatchModule() {
    const navigate = useNavigate();
    const { data: assemblies = [], isLoading: asmLoading } = useAssemblies();
    const { data: orders = [], isLoading: ordLoading } = useOrders();
    const dispatchMutation = useDispatchAssembly();
    const { hasPermission } = useAuth();
    const { showToast } = useFeedback();

    const [activeTab, setActiveTab] = useState('dispatched'); // 'dispatched' | 'ready' | 'all'
    const [searchTerm, setSearchTerm] = useState('');
    const [cityFilter, setCityFilter] = useState('all');
    const [transportFilter, setTransportFilter] = useState('all');
    const [dateFilter, setDateFilter] = useState('all'); // 'all' | 'today' | '7d' | '30d'

    const [modalAsm, setModalAsm] = useState(null);
    const [modalForm, setModalForm] = useState({ dispatchCity: '', transportName: '', dispatchedAt: '' });

    const transportSuggestions = useMemo(() => loadTransportSuggestions(), []);

    const canEdit =
        hasPermission('dispatch', ACTIONS.EDIT) ||
        hasPermission('dispatch', ACTIONS.ADD) ||
        hasPermission('assembling', ACTIONS.EDIT) ||
        hasPermission('order', ACTIONS.EDIT);

    // Combine assembly batches + any orders marked Dispatched without an Assembly record
    const allRecords = useMemo(() => {
        const mappedAsm = assemblies.map((a) => {
            const linkedOrder = orders.find((o) => o._id === a.orderId);
            return {
                ...a,
                _source: 'assembly',
                resolvedCity: a.dispatchCity || linkedOrder?.city || '',
                resolvedTransport: a.transportName || '',
                resolvedDate: a.dispatchedAt || a.updatedAt || a.createdAt
            };
        });

        const coveredOrderIds = new Set(assemblies.map((a) => String(a.orderId || '')).filter(Boolean));
        const directDispatchedOrders = orders
            .filter((o) => o.status === 'Dispatched' && !coveredOrderIds.has(String(o._id)))
            .map((o) => {
                const totalQty = (o.items || []).reduce((acc, i) => acc + Number(i.qty || 0), 0);
                const codes = (o.items || []).map((i) => i.rudraCode).filter(Boolean).join(', ');
                return {
                    _id: `ord-${o._id}`,
                    orderId: o._id,
                    batchNo: 'Direct Order',
                    piNo: o.piNo || '-',
                    customerName: o.name || '-',
                    partyCode: o.partyCode || '-',
                    finishedItemCode: codes || '-',
                    assembledSets: totalQty,
                    totalBoxes: 0,
                    totalCartons: 0,
                    boxTypeName: o.box || '',
                    dispatchCity: o.city || '',
                    resolvedCity: o.city || '',
                    transportName: '',
                    resolvedTransport: '',
                    dispatchedAt: o.updatedAt || o.createdAt,
                    resolvedDate: o.updatedAt || o.createdAt,
                    status: 'Dispatched',
                    _source: 'order'
                };
            });

        return [...mappedAsm, ...directDispatchedOrders];
    }, [assemblies, orders]);

    const dispatchedRecords = useMemo(() => allRecords.filter((r) => r.status === 'Dispatched'), [allRecords]);
    const readyRecords = useMemo(
        () => allRecords.filter((r) => r._source === 'assembly' && r.status !== 'Dispatched'),
        [allRecords]
    );

    const uniqueCities = useMemo(() => {
        return Array.from(new Set(allRecords.map((r) => (r.resolvedCity || '').trim()).filter(Boolean))).sort();
    }, [allRecords]);

    const uniqueTransports = useMemo(() => {
        return Array.from(new Set(allRecords.map((r) => (r.resolvedTransport || '').trim()).filter(Boolean))).sort();
    }, [allRecords]);

    const filteredRecords = useMemo(() => {
        const base =
            activeTab === 'dispatched'
                ? dispatchedRecords
                : activeTab === 'ready'
                ? readyRecords
                : allRecords;

        const term = searchTerm.toLowerCase().trim();
        const now = new Date();

        return base.filter((item) => {
            const matchesSearch =
                !term ||
                item.batchNo?.toLowerCase().includes(term) ||
                item.piNo?.toLowerCase().includes(term) ||
                item.customerName?.toLowerCase().includes(term) ||
                item.partyCode?.toLowerCase().includes(term) ||
                item.finishedItemCode?.toLowerCase().includes(term) ||
                item.resolvedCity?.toLowerCase().includes(term) ||
                item.resolvedTransport?.toLowerCase().includes(term);

            if (!matchesSearch) return false;
            if (cityFilter !== 'all' && (item.resolvedCity || '').trim() !== cityFilter) return false;
            if (transportFilter !== 'all' && (item.resolvedTransport || '').trim() !== transportFilter) return false;

            if (dateFilter !== 'all') {
                const d = item.resolvedDate ? new Date(item.resolvedDate) : null;
                if (!d || Number.isNaN(d.getTime())) return false;
                const diffDays = (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
                if (dateFilter === 'today' && d.toDateString() !== now.toDateString()) return false;
                if (dateFilter === '7d' && diffDays > 7) return false;
                if (dateFilter === '30d' && diffDays > 30) return false;
            }

            return true;
        });
    }, [activeTab, dispatchedRecords, readyRecords, allRecords, searchTerm, cityFilter, transportFilter, dateFilter]);

    const stats = useMemo(() => {
        const totalSets = dispatchedRecords.reduce((s, r) => s + Number(r.assembledSets || 0), 0);
        const totalBoxes = dispatchedRecords.reduce((s, r) => s + Number(r.totalBoxes || 0), 0);
        const totalCartons = dispatchedRecords.reduce((s, r) => s + Number(r.totalCartons || 0), 0);
        const todayStr = new Date().toDateString();
        const todayCount = dispatchedRecords.filter(
            (r) => r.resolvedDate && new Date(r.resolvedDate).toDateString() === todayStr
        ).length;
        return {
            dispatchedCount: dispatchedRecords.length,
            readyCount: readyRecords.length,
            totalSets,
            totalBoxes: Number(totalBoxes.toFixed(2)),
            totalCartons: Number(totalCartons.toFixed(2)),
            todayCount
        };
    }, [dispatchedRecords, readyRecords]);

    const openDispatchModal = (item) => {
        const linkedOrder = orders.find((o) => o._id === item.orderId);
        setModalForm({
            dispatchCity: item.dispatchCity || linkedOrder?.city || '',
            transportName: item.transportName || '',
            dispatchedAt: item.status === 'Dispatched' && item.dispatchedAt ? item.dispatchedAt : new Date().toISOString()
        });
        setModalAsm(item);
    };

    const handleDispatchSubmit = async (e) => {
        e.preventDefault();
        if (!modalAsm) return;
        try {
            saveTransportSuggestion(modalForm.transportName);
            await dispatchMutation.mutateAsync({
                assemblyId: modalAsm._id,
                dispatchCity: modalForm.dispatchCity,
                transportName: modalForm.transportName,
                dispatchedAt: modalForm.dispatchedAt || new Date().toISOString()
            });
            showToast(
                modalAsm.status === 'Dispatched'
                    ? `Updated dispatch details for ${modalAsm.batchNo}`
                    : `Dispatched ${modalAsm.batchNo} to ${modalForm.dispatchCity || 'destination'}!`,
                'success'
            );
            setModalAsm(null);
        } catch (err) {
            showToast(err.message || 'Failed to update dispatch', 'error');
        }
    };

    if (asmLoading || ordLoading) {
        return (
            <div className="flex justify-center items-center p-16">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
            </div>
        );
    }

    return (
        <div className="space-y-3.5 max-w-7xl mx-auto pb-10 w-full min-w-0">
            {/* Header */}
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3 border-b border-slate-300">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-emerald-100 text-emerald-700 rounded-md shrink-0">
                        <Truck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">Dispatch & Logistics</h1>
                        <p className="text-xs sm:text-sm text-slate-500">
                            Track all dispatched batches, delivery cities, transport modes & auto timestamps
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex items-center justify-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold rounded-lg hover:bg-slate-50 shadow-xs transition-colors self-start sm:self-auto"
                >
                    <Printer className="w-4 h-4 text-slate-500" />
                    Print Dispatch List
                </button>
            </div>

            {/* KPI Cards */}
            <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <div className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider truncate">
                            Dispatched Batches
                        </div>
                        <div className="text-lg sm:text-2xl font-bold text-slate-800">{stats.dispatchedCount}</div>
                    </div>
                </div>

                <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <PackageCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <div className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider truncate">
                            Total Shipped Volume
                        </div>
                        <div className="text-base sm:text-xl font-bold text-slate-800">
                            {stats.totalSets} <span className="text-xs font-medium text-slate-500">Sets</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                            {stats.totalBoxes > 0 || stats.totalCartons > 0
                                ? `${stats.totalBoxes} ${stats.totalBoxes === 1 ? 'Box' : 'Boxes'} • ${stats.totalCartons} Ctn`
                                : 'Includes direct order dispatches'}
                        </div>
                    </div>
                </div>

                <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                        <Package className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <div className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider truncate">
                            Ready for Dispatch
                        </div>
                        <div className="text-lg sm:text-2xl font-bold text-amber-700">{stats.readyCount}</div>
                    </div>
                </div>

                <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                        <Clock className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <div className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider truncate">
                            Dispatched Today
                        </div>
                        <div className="text-lg sm:text-2xl font-bold text-indigo-700">{stats.todayCount}</div>
                    </div>
                </div>
            </div>

            {/* Filters & Tabs */}
            <div className="no-print bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-xs space-y-3">
                <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-3">
                    <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                            type="button"
                            onClick={() => setActiveTab('dispatched')}
                            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                                activeTab === 'dispatched'
                                    ? 'bg-white text-emerald-700 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-800'
                            }`}
                        >
                            Dispatched ({dispatchedRecords.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('ready')}
                            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                                activeTab === 'ready'
                                    ? 'bg-white text-amber-700 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-800'
                            }`}
                        >
                            Ready to Dispatch ({readyRecords.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('all')}
                            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                                activeTab === 'all'
                                    ? 'bg-white text-slate-800 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-800'
                            }`}
                        >
                            All Batches ({allRecords.length})
                        </button>
                    </div>

                    <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 flex-1 lg:justify-end">
                        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[260px] sm:max-w-sm">
                            <Search className="w-4 h-4 absolute left-3 top-2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search PI, Customer, City, Transport..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-emerald-500"
                            />
                        </div>

                        <select
                            value={cityFilter}
                            onChange={(e) => setCityFilter(e.target.value)}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg outline-none"
                        >
                            <option value="all">All Cities</option>
                            {uniqueCities.map((c) => (
                                <option key={c} value={c}>{c}</option>
                            ))}
                        </select>

                        <select
                            value={transportFilter}
                            onChange={(e) => setTransportFilter(e.target.value)}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg outline-none"
                        >
                            <option value="all">All Transports</option>
                            {uniqueTransports.map((t) => (
                                <option key={t} value={t}>{t}</option>
                            ))}
                        </select>

                        <select
                            value={dateFilter}
                            onChange={(e) => setDateFilter(e.target.value)}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg outline-none"
                        >
                            <option value="all">Any Date</option>
                            <option value="today">Today</option>
                            <option value="7d">Last 7 Days</option>
                            <option value="30d">Last 30 Days</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Responsive Table & Mobile Cards */}
            <div className="no-print bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
                {/* Mobile & Tablet Cards */}
                <div className="block xl:hidden divide-y divide-slate-100">
                    {filteredRecords.map((item) => (
                        <div key={item._id} className="p-3.5 space-y-2 hover:bg-slate-50/70">
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-indigo-600 text-xs">{item.batchNo} • {item.piNo}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                    item.status === 'Dispatched'
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : 'bg-amber-100 text-amber-800'
                                }`}>
                                    {item.status === 'Dispatched' ? 'Dispatched' : 'Ready'}
                                </span>
                            </div>

                            <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-slate-800">{item.customerName}</span>
                                <span className="font-bold text-blue-600">{item.finishedItemCode}</span>
                            </div>

                            <div className="text-[11px] text-slate-600 flex flex-wrap gap-2">
                                <span className="px-2 py-0.5 bg-slate-100 rounded font-semibold">
                                    {item.assembledSets} Sets
                                </span>
                                {item.totalBoxes > 0 && (
                                    <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded font-semibold">
                                        {item.totalBoxes} Box{item.totalCartons > 0 ? ` • ${item.totalCartons} Ctn` : ''}
                                    </span>
                                )}
                            </div>

                            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
                                <div className="space-y-0.5">
                                    <div className="font-semibold text-slate-700">
                                        📍 {item.resolvedCity || 'City pending'} • 🚚 {item.resolvedTransport || 'Transport pending'}
                                    </div>
                                    <div className="text-slate-400">
                                        🕒 {item.status === 'Dispatched' ? formatDateTime(item.resolvedDate) : 'Pending dispatch'}
                                    </div>
                                </div>

                                {canEdit && item._source === 'assembly' && (
                                    <button
                                        type="button"
                                        onClick={() => openDispatchModal(item)}
                                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                                            item.status === 'Dispatched'
                                                ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                                : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                        }`}
                                    >
                                        {item.status === 'Dispatched' ? 'Edit' : 'Dispatch'}
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                    {filteredRecords.length === 0 && (
                        <div className="p-10 text-center text-xs text-slate-400">
                            No dispatch records match your filters.
                        </div>
                    )}
                </div>

                {/* Desktop Table */}
                <div className="hidden xl:block overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[820px]">
                        <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                <th className="p-4">Batch & Timestamp</th>
                                <th className="p-4">Order / Customer</th>
                                <th className="p-4">Product (Rudra Code)</th>
                                <th className="p-4 text-center">Qty & Packing</th>
                                <th className="p-4">Delivery City</th>
                                <th className="p-4">Transport Mode</th>
                                <th className="p-4 text-right">Status / Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {filteredRecords.map((item) => (
                                <tr key={item._id} className="hover:bg-slate-50/70 transition-colors">
                                    <td className="p-4">
                                        <div className="font-bold text-indigo-600 text-sm whitespace-nowrap">{item.batchNo}</div>
                                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 whitespace-nowrap">
                                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                            {item.status === 'Dispatched' ? formatDateTime(item.resolvedDate) : 'Awaiting dispatch'}
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <div className="text-sm font-bold text-slate-800 whitespace-nowrap">{item.piNo}</div>
                                        <div className="text-xs text-slate-500">
                                            {item.customerName}
                                            {item.partyCode && item.partyCode !== '-' && (
                                                <span className="whitespace-nowrap font-semibold text-slate-600"> ({item.partyCode})</span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <div className="text-sm font-bold text-blue-600 whitespace-nowrap">{item.finishedItemCode}</div>
                                        {item.boxTypeName && (
                                            <div className="text-[11px] text-slate-400 whitespace-nowrap">Box: {item.boxTypeName}</div>
                                        )}
                                    </td>
                                    <td className="p-4 text-center whitespace-nowrap">
                                        <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-full">
                                            {item.assembledSets} Sets
                                        </span>
                                        {item.totalBoxes > 0 && (
                                            <div className="text-[11px] text-slate-600 font-medium mt-1">
                                                {item.totalBoxes} {Number(item.totalBoxes) === 1 ? 'Box' : 'Boxes'}
                                                {item.totalCartons > 0 ? ` • ${item.totalCartons} Ctn` : ''}
                                            </div>
                                        )}
                                    </td>
                                    <td className="p-4 text-sm font-semibold text-slate-800">
                                        {item.resolvedCity ? (
                                            <span className="inline-flex items-center gap-1">
                                                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                                                {item.resolvedCity}
                                            </span>
                                        ) : (
                                            <span className="text-xs text-slate-400">Not set</span>
                                        )}
                                    </td>
                                    <td className="p-4 text-sm font-semibold text-slate-700">
                                        {item.resolvedTransport || (
                                            <span className="text-xs text-slate-400 font-normal">
                                                {item._source === 'order' ? 'Direct Process Dispatch' : 'Not set'}
                                            </span>
                                        )}
                                    </td>
                                    <td className="p-4 text-right">
                                        <div className="inline-flex items-center gap-2">
                                            <span className={`px-2.5 py-1 text-xs font-bold rounded-full ${
                                                item.status === 'Dispatched'
                                                    ? 'bg-emerald-100 text-emerald-700'
                                                    : 'bg-amber-100 text-amber-800'
                                            }`}>
                                                {item.status === 'Dispatched' ? 'Dispatched' : 'Ready'}
                                            </span>
                                            {canEdit && item._source === 'assembly' && (
                                                <button
                                                    type="button"
                                                    onClick={() => openDispatchModal(item)}
                                                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                                                        item.status === 'Dispatched'
                                                            ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                                    }`}
                                                >
                                                    {item.status === 'Dispatched' ? (
                                                        <><Edit3 className="w-3 h-3" /> Edit</>
                                                    ) : (
                                                        <><Truck className="w-3.5 h-3.5" /> Dispatch</>
                                                    )}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                title="Create Sales Invoice pre-filled from this Dispatch"
                                                onClick={() => navigate('/billing', {
                                                    state: {
                                                        orderId: item.orderId,
                                                        docType: 'sales_invoice',
                                                        city: item.resolvedCity,
                                                        transportName: item.resolvedTransport,
                                                        batchNo: item.batchNo,
                                                        piNo: item.piNo,
                                                        partyName: item.customerName,
                                                        partyCode: item.partyCode,
                                                    }
                                                })}
                                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold rounded-md bg-[#0f2942] hover:bg-[#173a5c] text-white cursor-pointer"
                                            >
                                                <FileText className="w-3 h-3 text-teal-300" /> Invoice
                                            </button>
                                            <button
                                                type="button"
                                                title="Create Delivery Challan pre-filled from this Dispatch"
                                                onClick={() => navigate('/billing', {
                                                    state: {
                                                        orderId: item.orderId,
                                                        docType: 'challan',
                                                        city: item.resolvedCity,
                                                        transportName: item.resolvedTransport,
                                                        batchNo: item.batchNo,
                                                        piNo: item.piNo,
                                                        partyName: item.customerName,
                                                        partyCode: item.partyCode,
                                                    }
                                                })}
                                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold rounded-md bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer"
                                            >
                                                Challan
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {filteredRecords.length === 0 && (
                                <tr>
                                    <td colSpan={7} className="p-12 text-center text-slate-400">
                                        No dispatch records found for the selected view or filters.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Print-Only Formal Dispatch Register */}
            <div className="print-only p-4">
                <div className="flex justify-between items-start border-b-2 border-slate-800 pb-3 mb-4">
                    <div>
                        <h1 className="text-xl font-black text-slate-900">Rudra Enterprise — Dispatch Register</h1>
                        <p className="text-xs text-slate-600">
                            View: {activeTab.toUpperCase()} • Printed on {new Date().toLocaleString('en-IN')}
                        </p>
                    </div>
                    <div className="text-right text-xs font-bold text-slate-800">
                        <div>Records: {filteredRecords.length}</div>
                        <div>Total Sets: {filteredRecords.reduce((s, r) => s + Number(r.assembledSets || 0), 0)}</div>
                    </div>
                </div>
                <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                        <tr className="bg-slate-100 border-y border-slate-400 font-bold uppercase text-slate-700">
                            <th className="p-2 border border-slate-300">#</th>
                            <th className="p-2 border border-slate-300">Batch</th>
                            <th className="p-2 border border-slate-300">PI No.</th>
                            <th className="p-2 border border-slate-300">Customer</th>
                            <th className="p-2 border border-slate-300">Rudra Code</th>
                            <th className="p-2 border border-slate-300 text-right">Sets</th>
                            <th className="p-2 border border-slate-300 text-right">Box / Ctn</th>
                            <th className="p-2 border border-slate-300">City</th>
                            <th className="p-2 border border-slate-300">Transport</th>
                            <th className="p-2 border border-slate-300">Dispatch Date & Time</th>
                            <th className="p-2 border border-slate-300">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredRecords.map((item, idx) => (
                            <tr key={item._id}>
                                <td className="p-2 border border-slate-300">{idx + 1}</td>
                                <td className="p-2 border border-slate-300 font-bold">{item.batchNo}</td>
                                <td className="p-2 border border-slate-300">{item.piNo}</td>
                                <td className="p-2 border border-slate-300">{item.customerName}</td>
                                <td className="p-2 border border-slate-300 font-bold">{item.finishedItemCode}</td>
                                <td className="p-2 border border-slate-300 text-right font-bold">{item.assembledSets}</td>
                                <td className="p-2 border border-slate-300 text-right">
                                    {item.totalBoxes || 0} / {item.totalCartons || 0}
                                </td>
                                <td className="p-2 border border-slate-300">{item.resolvedCity || '-'}</td>
                                <td className="p-2 border border-slate-300">{item.resolvedTransport || '-'}</td>
                                <td className="p-2 border border-slate-300">
                                    {item.status === 'Dispatched' ? formatDateTime(item.resolvedDate) : '-'}
                                </td>
                                <td className="p-2 border border-slate-300">{item.status}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {/* Dispatch / Edit Modal */}
            {modalAsm && (
                <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
                    <div className="bg-white w-full max-w-md rounded-2xl shadow-xl border border-slate-100 overflow-hidden">
                        <div className="px-5 py-4 bg-emerald-600 text-white flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Truck className="w-5 h-5" />
                                <h3 className="text-sm font-black uppercase tracking-wide">
                                    {modalAsm.status === 'Dispatched' ? 'Update Dispatch' : 'Dispatch'} {modalAsm.batchNo} ({modalAsm.piNo})
                                </h3>
                            </div>
                            <button type="button" onClick={() => setModalAsm(null)} className="text-white/80 hover:text-white">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <form onSubmit={handleDispatchSubmit} className="p-5 space-y-4 text-xs">
                            <div>
                                <label className="font-bold text-slate-700 block mb-1">Delivery City (Editable)</label>
                                <input
                                    type="text"
                                    value={modalForm.dispatchCity}
                                    onChange={(e) => setModalForm((p) => ({ ...p, dispatchCity: e.target.value }))}
                                    placeholder="e.g. Rajkot, Ahmedabad, Mumbai"
                                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                    required
                                />
                            </div>
                            <div>
                                <label className="font-bold text-slate-700 block mb-1">Transport Mode / Courier</label>
                                <input
                                    list="dispatch-transport-suggestions"
                                    type="text"
                                    value={modalForm.transportName}
                                    onChange={(e) => setModalForm((p) => ({ ...p, transportName: e.target.value }))}
                                    placeholder="e.g. Speed Post, Traveller, VRL..."
                                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                    required
                                />
                                <datalist id="dispatch-transport-suggestions">
                                    {transportSuggestions.map((t) => <option key={t} value={t} />)}
                                </datalist>
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                    {transportSuggestions.slice(0, 6).map((t) => (
                                        <button
                                            key={t}
                                            type="button"
                                            onClick={() => setModalForm((p) => ({ ...p, transportName: t }))}
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                modalForm.transportName === t
                                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-emerald-50'
                                            }`}
                                        >
                                            {t}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between gap-2">
                                <div>
                                    <span className="font-bold text-emerald-900 block">Dispatch Date & Time (Auto)</span>
                                    <span className="text-[11px] font-bold text-emerald-700">
                                        {formatDateTime(modalForm.dispatchedAt || new Date().toISOString())}
                                    </span>
                                </div>
                                <span className="px-2 py-0.5 bg-white text-emerald-700 border border-emerald-200 rounded-full text-[10px] font-bold uppercase shrink-0">
                                    Auto Synced
                                </span>
                            </div>

                            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setModalAsm(null)}
                                    className="px-4 py-2 border border-slate-200 rounded-lg font-bold text-slate-600"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={dispatchMutation.isPending}
                                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-black flex items-center gap-1.5"
                                >
                                    {dispatchMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    {modalAsm.status === 'Dispatched' ? 'Update Dispatch' : 'Confirm Dispatch'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
