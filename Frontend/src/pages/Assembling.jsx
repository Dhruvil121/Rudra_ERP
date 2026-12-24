import { useState, useMemo, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
    Layers, Search, Plus, ArrowLeft, Check, X, Package,
    Factory, Archive, Loader2, ArrowRight, CheckCircle2, ClipboardList, Truck, MapPin,
    Printer
} from 'lucide-react';
import { useAuth, ACTIONS } from '../context/authStore';
import { PermissionGuard } from '../components/auth/PermissionGuard';
import { useAssemblies, useConfirmAssembly, useDispatchAssembly } from '../hooks/useAssemblingData';
import { useOrders } from '../hooks/useOrderData';
import { useBOMs } from '../hooks/useBOMMasterData';
import { useInventory } from '../hooks/useInventoryData';
import { useFeedback } from '../context/FeedbackContext';
import { formatOrderProductName, normalizeUnitType } from '../utils/orderFormat';
import { STANDARD_FITTING_KIT_PRESETS, STANDARD_PACKAGING_PRESETS } from '../utils/defaultKitPresets';
import { getBomPartyMappings } from '../utils/bomParty';

const DEFAULT_TRANSPORT_SUGGESTIONS = [
    'Speed Post',
    'Traveller',
    'ST Bus Parcel',
    'VRL Logistics',
    'Delhivery',
    'DTDC',
    'Self Pickup',
    'Local Tempo'
];

const loadTransportSuggestions = () => {
    try {
        const saved = localStorage.getItem('rudra_transport_suggestions');
        const custom = saved ? JSON.parse(saved) : [];
        return Array.from(new Set([...DEFAULT_TRANSPORT_SUGGESTIONS, ...custom]));
    } catch {
        return DEFAULT_TRANSPORT_SUGGESTIONS;
    }
};

const saveTransportSuggestion = (name) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    try {
        const saved = localStorage.getItem('rudra_transport_suggestions');
        const custom = saved ? JSON.parse(saved) : [];
        if (!custom.some(t => t.toLowerCase() === clean.toLowerCase()) &&
            !DEFAULT_TRANSPORT_SUGGESTIONS.some(t => t.toLowerCase() === clean.toLowerCase())) {
            localStorage.setItem('rudra_transport_suggestions', JSON.stringify([...custom, clean]));
        }
    } catch {}
};

export default function AssemblingModule() {
    const location = useLocation();
    const navigate = useNavigate();
    const [view, setView] = useState('list'); // 'list' | 'form'
    const [preselectedOrder, setPreselectedOrder] = useState(null);
    const [initialReceivedOverride, setInitialReceivedOverride] = useState(null);

    const { data: assemblies = [], isLoading: asmLoading } = useAssemblies();
    const { data: orders = [], isLoading: ordLoading } = useOrders();
    const { data: boms = [] } = useBOMs();
    const { data: inventory = [] } = useInventory();
    const confirmMutation = useConfirmAssembly();
    const dispatchMutation = useDispatchAssembly();

    useEffect(() => {
        if (location.state?.orderId && orders.length > 0) {
            const found = orders.find(o => o._id === location.state.orderId);
            if (found) {
                setPreselectedOrder(found);
                setInitialReceivedOverride(location.state.receivedQty || null);
                setView('form');
                navigate('/assembling', { replace: true, state: null });
            }
        }
    }, [location.state, orders, navigate]);

    const handleOpenForm = (order = null) => {
        setPreselectedOrder(order);
        setInitialReceivedOverride(null);
        setView('form');
    };

    if (asmLoading || ordLoading) {
        return (
            <div className="w-full">
                <div className="flex justify-center p-12 max-w-7xl mx-auto">
                    <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                </div>
            </div>
        );
    }

    return (
        <div className="w-full">
            {view === 'list' ? (
                <AssemblingList
                    assemblies={assemblies}
                    orders={orders}
                    onOpenForm={handleOpenForm}
                    onDispatch={dispatchMutation.mutateAsync}
                    isDispatching={dispatchMutation.isPending}
                />
            ) : (
                <AssemblingForm
                    initialOrder={preselectedOrder}
                    initialReceivedOverride={initialReceivedOverride}
                    orders={orders}
                    boms={boms}
                    inventory={inventory}
                    onBack={() => {
                        setPreselectedOrder(null);
                        setInitialReceivedOverride(null);
                        setView('list');
                    }}
                    onSubmit={confirmMutation.mutateAsync}
                    isSubmitting={confirmMutation.isPending}
                />
            )}
        </div>
    );
}

// ==========================================
// 1. LIST VIEW (Matches Full-Width BOM Layout)
// ==========================================
function AssemblingList({ assemblies, orders, onOpenForm, onDispatch, isDispatching }) {
    const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'history'
    const [searchTerm, setSearchTerm] = useState('');
    const { hasPermission } = useAuth();
    const { showToast } = useFeedback();
    const [dispatchModalAsm, setDispatchModalAsm] = useState(null);
    const [dispatchForm, setDispatchForm] = useState({ dispatchCity: '', transportName: '', dispatchedAt: '' });
    const [fallbackIso] = useState(() => new Date().toISOString());
    const transportSuggestions = useMemo(() => loadTransportSuggestions(), []);

    const openDispatchModal = (asm) => {
        const linkedOrder = orders.find(o => o._id === asm.orderId);
        setDispatchForm({
            dispatchCity: asm.dispatchCity || linkedOrder?.city || '',
            transportName: asm.transportName || '',
            dispatchedAt: new Date().toISOString()
        });
        setDispatchModalAsm(asm);
    };

    const handleDispatchSubmit = async (e) => {
        e.preventDefault();
        if (!dispatchModalAsm) return;
        try {
            const nowIso = new Date().toISOString();
            saveTransportSuggestion(dispatchForm.transportName);
            await onDispatch({
                assemblyId: dispatchModalAsm._id,
                dispatchCity: dispatchForm.dispatchCity,
                transportName: dispatchForm.transportName,
                dispatchedAt: dispatchForm.dispatchedAt || nowIso
            });
            showToast(`Dispatched ${dispatchModalAsm.batchNo} to ${dispatchForm.dispatchCity || 'destination'}!`, 'success');
            setDispatchModalAsm(null);
        } catch (err) {
            showToast(err.message || 'Failed to dispatch batch', 'error');
        }
    };

    const canAdd =
        hasPermission('assembling', ACTIONS.ADD) ||
        hasPermission('assembling', ACTIONS.EDIT) ||
        hasPermission('process', ACTIONS.ADD);

    const filteredOrders = useMemo(() => {
        const term = searchTerm.toLowerCase();
        return orders.filter(
            o =>
                !term ||
                o.piNo?.toLowerCase().includes(term) ||
                o.name?.toLowerCase().includes(term) ||
                o.partyCode?.toLowerCase().includes(term) ||
                o.items?.some(i => i.rudraCode?.toLowerCase().includes(term))
        );
    }, [orders, searchTerm]);

    const filteredHistory = useMemo(() => {
        const term = searchTerm.toLowerCase();
        return assemblies.filter(
            a =>
                !term ||
                a.batchNo?.toLowerCase().includes(term) ||
                a.finishedItemCode?.toLowerCase().includes(term) ||
                a.piNo?.toLowerCase().includes(term) ||
                a.customerName?.toLowerCase().includes(term)
        );
    }, [assemblies, searchTerm]);

    const totalSetsAssembled = assemblies.reduce((sum, a) => sum + Number(a.assembledSets || 0), 0);
    const totalBoxesPacked = assemblies.reduce((sum, a) => sum + Number(a.totalBoxes || 0), 0);
    const buffingWipCount = assemblies.filter(a => a.stockSource === 'buffing').length;

    return (
        <div className="space-y-3.5 max-w-7xl mx-auto pb-10 w-full max-w-full min-w-0">
            <div className="no-print space-y-3.5 w-full">
            {/* Top Header — Plus Hybrid Density */}
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3 border-b border-slate-300">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    <div className="p-2 bg-indigo-100 text-indigo-600 rounded-md shrink-0">
                        <Layers className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">Final Assembling & Packaging</h1>
                        <p className="text-xs sm:text-sm text-slate-500 line-clamp-1 sm:line-clamp-none">
                            Assemble finished hardware sets from Buffing WIP or Master Inventory & sync BOM stock
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs sm:text-sm font-semibold rounded-md hover:bg-slate-50 transition-colors"
                    >
                        <Printer className="w-4 h-4 text-slate-500" /> Print List
                    </button>
                    {canAdd && (
                        <button
                            onClick={() => onOpenForm(null)}
                            className="flex items-center justify-center gap-2 px-3.5 py-1.5 bg-blue-600 text-white text-xs sm:text-sm font-semibold rounded-md hover:bg-blue-700 shadow-2xs transition-colors"
                        >
                            <Plus className="w-4 h-4" /> New Assembly Batch
                        </button>
                    )}
                </div>
            </div>

            {/* KPI Summary Cards — Compact Plus Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="bg-white p-2.5 sm:p-3.5 rounded-md border border-slate-300 shadow-2xs flex items-center gap-2.5 sm:gap-3">
                    <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                        <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                        <h3 className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider mb-0.5 truncate">
                            Assembled Sets
                        </h3>
                        <span className="text-base sm:text-2xl font-bold text-slate-800">
                            {totalSetsAssembled} <span className="text-[10px] sm:text-xs font-medium text-slate-400">Sets</span>
                        </span>
                    </div>
                </div>

                <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-2.5 sm:gap-3.5">
                    <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <Archive className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                        <h3 className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider mb-0.5 truncate">
                            Packed Boxes
                        </h3>
                        <span className="text-base sm:text-2xl font-bold text-slate-800">
                            {Number(totalBoxesPacked.toFixed(2))}{' '}
                            <span className="text-[10px] sm:text-xs font-medium text-slate-400">
                                {Number(totalBoxesPacked.toFixed(2)) === 1 ? 'Box' : 'Boxes'}
                            </span>
                        </span>
                    </div>
                </div>

                <div className="col-span-2 sm:col-span-1 bg-white p-3 sm:p-4 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-2.5 sm:gap-3.5">
                    <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <Factory className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                        <h3 className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider mb-0.5 truncate">
                            Batches Completed
                        </h3>
                        <span className="text-base sm:text-2xl font-bold text-slate-800">
                            {assemblies.length}{' '}
                            <span className="text-[10px] sm:text-xs font-medium text-slate-400">
                                ({buffingWipCount} via WIP)
                            </span>
                        </span>
                    </div>
                </div>
            </div>

            {/* Search & Tabs Bar — Mobile Responsive */}
            <div className="bg-white p-3 rounded-xl shadow-xs border border-slate-200/80 flex flex-col sm:flex-row justify-between sm:items-center gap-3 w-full">
                <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                    <input
                        type="text"
                        placeholder="Search Rudra Code, PI No, Customer..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                </div>

                <div className="flex gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-auto">
                    <button
                        onClick={() => setActiveTab('orders')}
                        className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-semibold text-xs transition-all ${activeTab === 'orders'
                                ? 'bg-white text-indigo-600 shadow-xs'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                    >
                        <ClipboardList className="w-3.5 h-3.5" />
                        Orders ({filteredOrders.length})
                    </button>
                    <button
                        onClick={() => setActiveTab('history')}
                        className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-semibold text-xs transition-all ${activeTab === 'history'
                                ? 'bg-white text-indigo-600 shadow-xs'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                    >
                        <Truck className="w-3.5 h-3.5" />
                        Assembly & Dispatch ({filteredHistory.length})
                    </button>
                </div>
            </div>

            {/* Full-Width Table */}
            {activeTab === 'orders' ? (
                <div className="bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs w-full">
                    {/* Mobile & Tablet Cards View (xl:hidden) */}
                    <div className="block xl:hidden divide-y divide-slate-100">
                        {filteredOrders.map((order) => {
                            const totalQty = (order.items || []).reduce(
                                (acc, item) => acc + Number(item.qty || 0),
                                0
                            );
                            const codes = (order.items || []).map(i => i.rudraCode).filter(Boolean).join(', ');

                            return (
                                <div key={order._id} className="p-3.5 space-y-2 hover:bg-slate-50/70 transition-colors">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-1.5">
                                            <span className="font-bold text-indigo-600 text-sm">{order.piNo}</span>
                                            {order.partyCode && (
                                                <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 text-[10px] font-bold rounded">
                                                    {order.partyCode}
                                                </span>
                                            )}
                                        </div>
                                        <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full uppercase ${
                                            order.inventorySynced
                                                ? 'bg-green-100 text-green-700'
                                                : 'bg-orange-100 text-orange-700'
                                        }`}>
                                            {order.inventorySynced ? 'Synced' : 'Pending'}
                                        </span>
                                    </div>

                                    <div className="text-xs font-semibold text-slate-800">{order.name}</div>
                                    <div className="text-xs text-blue-600 font-medium truncate">
                                        Product: <span className="font-bold">{codes || '-'}</span>
                                    </div>

                                    <div className="flex items-center justify-between pt-2 border-t border-slate-50 text-xs">
                                        <div className="flex items-center gap-2">
                                            <span className="px-2 py-0.5 bg-blue-50 text-blue-700 text-[11px] font-bold rounded-full">
                                                {totalQty} Sets
                                            </span>
                                            {order.box && (
                                                <span className="text-[11px] text-slate-400">Box: {order.box}</span>
                                            )}
                                        </div>
                                        <PermissionGuard module="assembling" action={ACTIONS.ADD}>
                                            <button
                                                onClick={() => onOpenForm(order)}
                                                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                                                    order.inventorySynced
                                                        ? 'bg-white border border-slate-300 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700'
                                                        : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs'
                                                }`}
                                            >
                                                {order.inventorySynced ? 'Add Batch' : 'Start Assembly'}
                                            </button>
                                        </PermissionGuard>
                                    </div>
                                </div>
                            );
                        })}

                        {filteredOrders.length === 0 && (
                            <div className="p-8 text-center text-xs text-slate-400">
                                No approved orders found ready for assembly.
                            </div>
                        )}
                    </div>

                    {/* Desktop Table View (hidden xl:block) */}
                    <div className="hidden xl:block overflow-x-auto w-full">
                        <table className="w-full text-left border-collapse min-w-[700px]" style={{ width: '100%' }}>
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                    <th className="p-4">Order ID (PI No.)</th>
                                    <th className="p-4">Customer & Party Code</th>
                                    <th className="p-4">Product (Rudra Code)</th>
                                    <th className="p-4 text-center">Order Quantity</th>
                                    <th className="p-4">Box Type</th>
                                    <th className="p-4">Inventory Sync</th>
                                    <th className="p-4 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {filteredOrders.map((order) => {
                                    const totalQty = (order.items || []).reduce(
                                        (acc, item) => acc + Number(item.qty || 0),
                                        0
                                    );
                                    const codes = (order.items || [])
                                        .map(i => i.rudraCode)
                                        .filter(Boolean)
                                        .join(', ');

                                    return (
                                        <tr key={order._id} className="hover:bg-slate-50 transition-colors">
                                            <td className="p-3 font-bold text-indigo-600 whitespace-nowrap">{order.piNo}</td>
                                            <td className="p-3">
                                                <div className="text-sm font-semibold text-slate-800">{order.name}</div>
                                                {order.partyCode && (
                                                    <div className="text-xs font-bold text-slate-400">{order.partyCode}</div>
                                                )}
                                            </td>
                                            <td className="p-3 text-sm font-bold text-blue-600 whitespace-nowrap">{codes || '-'}</td>
                                            <td className="p-3 text-center whitespace-nowrap">
                                                <span className="px-2.5 py-1 bg-blue-50 text-blue-700 text-xs font-bold rounded-full">
                                                    {totalQty} Sets
                                                </span>
                                            </td>
                                            <td className="p-3 text-sm text-slate-600 whitespace-nowrap">{order.box || '-'}</td>
                                            <td className="p-3 whitespace-nowrap">
                                                {order.inventorySynced ? (
                                                    <span className="px-2.5 py-1 bg-green-100 text-green-700 text-xs font-bold rounded-full uppercase whitespace-nowrap inline-block">
                                                        Assembled &amp; Synced
                                                    </span>
                                                ) : (
                                                    <span className="px-2.5 py-1 bg-orange-100 text-orange-700 text-xs font-bold rounded-full uppercase whitespace-nowrap inline-block">
                                                        Pending Assembly
                                                    </span>
                                                )}
                                            </td>
                                            <td className="p-4 text-right whitespace-nowrap">
                                                {canAdd && (
                                                    <button
                                                        onClick={() => onOpenForm(order)}
                                                        className={`px-3.5 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                                                            order.inventorySynced
                                                                ? 'bg-white border border-slate-300 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700'
                                                                : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs'
                                                        }`}
                                                    >
                                                        {order.inventorySynced ? 'Add Batch' : 'Start Assembly'}
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                                {filteredOrders.length === 0 && (
                                    <tr>
                                        <td colSpan={7} className="p-12 text-center text-slate-400">
                                            No orders found.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : (
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                    {/* Mobile & Tablet History Cards View (xl:hidden) */}
                    <div className="block xl:hidden divide-y divide-slate-100">
                        {filteredHistory.map((asm) => (
                            <div key={asm._id} className="p-3.5 space-y-1.5 hover:bg-slate-50/70 transition-colors">
                                <div className="flex items-center justify-between">
                                    <span className="font-bold text-indigo-600 text-xs">{asm.batchNo}</span>
                                    <span className="text-[11px] text-slate-400">
                                        {asm.createdAt ? new Date(asm.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '-'}
                                    </span>
                                </div>
                                <div className="text-xs font-semibold text-slate-800">{asm.piNo} • {asm.customerName}</div>
                                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-50">
                                    <span className="font-bold text-blue-600">{asm.finishedItemCode}</span>
                                    <div className="flex items-center gap-1.5">
                                        <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 text-[10px] font-bold rounded-full">
                                            {asm.assembledSets} Sets
                                        </span>
                                        <span className="text-[11px] text-slate-600 font-medium">
                                            {asm.totalBoxes} Box{asm.totalCartons > 0 ? ` • ${asm.totalCartons} Ctn` : ''}
                                        </span>
                                    </div>
                                </div>
                                <div className="flex items-center justify-between text-[11px] pt-1">
                                    <span className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${asm.status === 'Dispatched' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-800'}`}>
                                        {asm.status === 'Dispatched'
                                            ? `Dispatched${asm.dispatchCity ? ` • ${asm.dispatchCity}` : ''}${asm.dispatchedAt ? ` • ${new Date(asm.dispatchedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })}` : ''}`
                                            : 'Packed (Ready to Dispatch)'}
                                    </span>
                                    {asm.status !== 'Dispatched' && onDispatch && (
                                        <button
                                            type="button"
                                            onClick={() => openDispatchModal(asm)}
                                            className="px-2.5 py-1 bg-indigo-600 text-white text-[10px] font-bold rounded-md"
                                        >
                                            Dispatch
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                        {filteredHistory.length === 0 && (
                            <div className="p-8 text-center text-xs text-slate-400">
                                No assembly batches recorded yet.
                            </div>
                        )}
                    </div>

                    {/* Desktop History Table View (hidden xl:block) */}
                    <div className="hidden xl:block overflow-x-auto w-full">
                        <table className="w-full text-left border-collapse min-w-[700px]" style={{ width: '100%' }}>
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                    <th className="p-4">Batch No.</th>
                                    <th className="p-4">Order / PI No.</th>
                                    <th className="p-4">Rudra Code</th>
                                    <th className="p-4 text-center">Assembled Sets</th>
                                    <th className="p-4 text-center">Boxes & Cartons</th>
                                    <th className="p-4">Dispatch (City & Transport)</th>
                                    <th className="p-4 text-right">Status / Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {filteredHistory.map((asm) => (
                                    <tr key={asm._id} className="hover:bg-slate-50">
                                        <td className="p-4 font-bold text-indigo-600">{asm.batchNo}</td>
                                        <td className="p-4">
                                            <div className="text-sm font-semibold text-slate-800">{asm.piNo}</div>
                                            <div className="text-xs text-slate-400">{asm.customerName}</div>
                                        </td>
                                        <td className="p-4 text-sm font-bold text-blue-600">{asm.finishedItemCode}</td>
                                        <td className="p-4 text-center">
                                            <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-full">
                                                {asm.assembledSets} Sets
                                            </span>
                                        </td>
                                        <td className="p-4 text-center font-bold text-slate-700 whitespace-nowrap">
                                            <div>{asm.totalBoxes} {Number(asm.totalBoxes) === 1 ? 'Box' : 'Boxes'}</div>
                                            {asm.totalCartons > 0 && (
                                                <div className="text-xs text-amber-700 font-semibold">
                                                    {asm.totalCartons} {Number(asm.totalCartons) === 1 ? 'Carton' : 'Cartons'}
                                                </div>
                                            )}
                                        </td>
                                        <td className="p-4 text-xs">
                                            {asm.status === 'Dispatched' ? (
                                                <div>
                                                    <div className="font-bold text-slate-800">📍 {asm.dispatchCity || '-'}</div>
                                                    <div className="text-slate-600 font-medium">🚚 {asm.transportName || '-'}</div>
                                                    {asm.dispatchedAt && (
                                                        <div className="text-[11px] text-indigo-600 font-semibold mt-0.5">
                                                            🕒 {new Date(asm.dispatchedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })}
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-slate-400">Not dispatched yet</span>
                                            )}
                                        </td>
                                        <td className="p-4 text-right">
                                            {asm.status === 'Dispatched' ? (
                                                <span className="px-2.5 py-1 bg-blue-100 text-blue-700 text-xs font-bold rounded-full">
                                                    ✅ Dispatched
                                                </span>
                                            ) : onDispatch ? (
                                                <button
                                                    type="button"
                                                    onClick={() => openDispatchModal(asm)}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow-xs"
                                                >
                                                    <Truck className="w-3.5 h-3.5" /> Dispatch
                                                </button>
                                            ) : (
                                                <span className="text-xs text-slate-400">Completed</span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                                {filteredHistory.length === 0 && (
                                    <tr>
                                        <td colSpan={7} className="p-12 text-center text-slate-400">
                                            No assembly batches recorded yet. Click "New Assembly Batch" or "Start Assembly" on an order.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Dispatch Modal for Completed Assembly Batch */}
            {dispatchModalAsm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
                    <div className="bg-white w-full max-w-md rounded-2xl shadow-xl border border-slate-100 overflow-hidden">
                        <div className="px-5 py-4 bg-indigo-600 text-white flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Truck className="w-5 h-5" />
                                <h3 className="text-sm font-black uppercase tracking-wide">
                                    Dispatch {dispatchModalAsm.batchNo} ({dispatchModalAsm.piNo})
                                </h3>
                            </div>
                            <button type="button" onClick={() => setDispatchModalAsm(null)} className="text-white/80 hover:text-white">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <form onSubmit={handleDispatchSubmit} className="p-5 space-y-4 text-xs">
                            <div>
                                <label className="font-bold text-slate-700 block mb-1">Delivery City (Editable)</label>
                                <input
                                    type="text"
                                    value={dispatchForm.dispatchCity}
                                    onChange={(e) => setDispatchForm(p => ({ ...p, dispatchCity: e.target.value }))}
                                    placeholder="e.g. Rajkot, Ahmedabad, Mumbai"
                                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                                    required
                                />
                            </div>
                            <div>
                                <label className="font-bold text-slate-700 block mb-1">Transport Mode / Courier</label>
                                <input
                                    list="asm-transport-suggestions"
                                    type="text"
                                    value={dispatchForm.transportName}
                                    onChange={(e) => setDispatchForm(p => ({ ...p, transportName: e.target.value }))}
                                    placeholder="e.g. Speed Post, Traveller, VRL..."
                                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                                    required
                                />
                                <datalist id="asm-transport-suggestions">
                                    {transportSuggestions.map((t) => <option key={t} value={t} />)}
                                </datalist>
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                    {transportSuggestions.slice(0, 6).map((t) => (
                                        <button
                                            key={t}
                                            type="button"
                                            onClick={() => setDispatchForm(p => ({ ...p, transportName: t }))}
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${dispatchForm.transportName === t ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50'}`}
                                        >
                                            {t}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl flex items-center justify-between gap-2">
                                <div>
                                    <span className="font-bold text-indigo-900 block">Dispatch Date & Time (Auto)</span>
                                    <span className="text-[11px] font-bold text-indigo-700">
                                        {new Date(dispatchForm.dispatchedAt || fallbackIso).toLocaleString('en-IN', {
                                            day: '2-digit', month: 'short', year: 'numeric',
                                            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
                                        })}
                                    </span>
                                </div>
                                <span className="px-2 py-0.5 bg-white text-indigo-700 border border-indigo-200 rounded-full text-[10px] font-bold uppercase shrink-0">
                                    Auto Synced
                                </span>
                            </div>
                            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                                <button type="button" onClick={() => setDispatchModalAsm(null)} className="px-4 py-2 border border-slate-200 rounded-lg font-bold text-slate-600">
                                    Cancel
                                </button>
                                <button type="submit" disabled={isDispatching} className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-black flex items-center gap-1.5">
                                    {isDispatching && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    Confirm Dispatch
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            </div>

            {/* Print-Only Assembling List */}
            <div className="print-only p-4">
                <div className="flex justify-between items-start border-b-2 border-slate-800 pb-3 mb-4">
                    <div>
                        <h1 className="text-xl font-black text-slate-900">
                            Rudra Enterprise — {activeTab === 'orders' ? 'Orders Ready for Assembly' : 'Assembly & Dispatch Log'}
                        </h1>
                        <p className="text-xs text-slate-600">Printed on {new Date().toLocaleString('en-IN')}</p>
                    </div>
                    <div className="text-xs font-bold text-slate-800">
                        Total Records: {activeTab === 'orders' ? filteredOrders.length : filteredHistory.length}
                    </div>
                </div>

                {activeTab === 'orders' ? (
                    <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                            <tr className="bg-slate-100 font-bold uppercase text-slate-700">
                                <th className="p-2 border border-slate-300">#</th>
                                <th className="p-2 border border-slate-300">PI No.</th>
                                <th className="p-2 border border-slate-300">Customer & Party</th>
                                <th className="p-2 border border-slate-300">Rudra Code</th>
                                <th className="p-2 border border-slate-300 text-right">Order Qty</th>
                                <th className="p-2 border border-slate-300">Box Type</th>
                                <th className="p-2 border border-slate-300">Sync Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredOrders.map((o, idx) => (
                                <tr key={o._id || idx}>
                                    <td className="p-2 border border-slate-300">{idx + 1}</td>
                                    <td className="p-2 border border-slate-300 font-bold">{o.piNo}</td>
                                    <td className="p-2 border border-slate-300">{o.name}{o.partyCode ? ` (${o.partyCode})` : ''}</td>
                                    <td className="p-2 border border-slate-300 font-bold">
                                        {(o.items || []).map(i => i.rudraCode).filter(Boolean).join(', ') || '-'}
                                    </td>
                                    <td className="p-2 border border-slate-300 text-right font-bold">
                                        {(o.items || []).reduce((acc, i) => acc + Number(i.qty || 0), 0)} Sets
                                    </td>
                                    <td className="p-2 border border-slate-300">{o.box || '-'}</td>
                                    <td className="p-2 border border-slate-300">{o.inventorySynced ? 'Assembled & Synced' : 'Pending Assembly'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                            <tr className="bg-slate-100 font-bold uppercase text-slate-700">
                                <th className="p-2 border border-slate-300">#</th>
                                <th className="p-2 border border-slate-300">Batch</th>
                                <th className="p-2 border border-slate-300">PI / Customer</th>
                                <th className="p-2 border border-slate-300">Rudra Code</th>
                                <th className="p-2 border border-slate-300 text-right">Sets</th>
                                <th className="p-2 border border-slate-300 text-right">Box / Ctn</th>
                                <th className="p-2 border border-slate-300">City & Transport</th>
                                <th className="p-2 border border-slate-300">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredHistory.map((asm, idx) => (
                                <tr key={asm._id || idx}>
                                    <td className="p-2 border border-slate-300">{idx + 1}</td>
                                    <td className="p-2 border border-slate-300 font-bold">{asm.batchNo}</td>
                                    <td className="p-2 border border-slate-300">{asm.piNo} • {asm.customerName}</td>
                                    <td className="p-2 border border-slate-300 font-bold">{asm.finishedItemCode}</td>
                                    <td className="p-2 border border-slate-300 text-right font-bold">{asm.assembledSets}</td>
                                    <td className="p-2 border border-slate-300 text-right">{asm.totalBoxes} / {asm.totalCartons || 0}</td>
                                    <td className="p-2 border border-slate-300">
                                        {asm.status === 'Dispatched' ? `${asm.dispatchCity || '-'} • ${asm.transportName || '-'}` : '-'}
                                    </td>
                                    <td className="p-2 border border-slate-300">{asm.status}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}

// ==========================================
// 2. ASSEMBLY EXECUTION FORM (Synced with Split-BOM & Inventory)
// ==========================================
function AssemblingForm({ initialOrder, initialReceivedOverride, orders, boms, inventory, onBack, onSubmit, isSubmitting }) {
    const { showToast } = useFeedback();

    const initialFirstItem = initialOrder?.items?.[0] || null;
    const initialCode = initialFirstItem?.rudraCode || '';
    const initialQty = initialReceivedOverride
        ? Number(initialReceivedOverride)
        : initialOrder
        ? (initialOrder.items || []).reduce((acc, i) => acc + Number(i.qty || 0), 0)
        : 10;

    const [formData, setFormData] = useState({
        orderId: initialOrder?._id || '',
        orderItemId: initialFirstItem?._id || initialFirstItem?.id || '',
        finishing: initialFirstItem?.finishing || '',
        unitType: normalizeUnitType(initialFirstItem?.unitType),
        piNo: initialOrder?.piNo || '',
        customerName: initialOrder?.name || '',
        partyCode: initialOrder?.partyCode || '',
        finishedItemCode: initialCode.toUpperCase(),
        receivedQty: initialQty > 0 ? initialQty : '',
        rejectedQty: '',
        assembledSets: initialQty > 0 ? initialQty : '',
        piecesPerBox: 10,
        boxTypeId: '',
        boxTypeName: initialOrder?.box || '',
        cartonTypeId: '',
        cartonTypeName: '',
        boxesPerCarton: 10,
        dispatchNow: false,
        dispatchCity: initialOrder?.city || '',
        transportName: '',
        dispatchedAt: new Date().toISOString(),
        stockSource: 'buffing', // 'buffing' | 'inventory'
        remarks: ''
    });

    const [fallbackIso] = useState(() => new Date().toISOString());
    const transportSuggestions = useMemo(() => loadTransportSuggestions(), []);

    // Flatten inventory subItems for live stock lookup
    const allSubItems = useMemo(() => {
        return inventory.flatMap(g =>
            (g.subItems || []).map(sub => ({
                ...sub,
                groupId: g._id,
                groupName: g.groupName
            }))
        );
    }, [inventory]);

    // Box & Carton categories from Inventory (Packaging items)
    const boxOptions = useMemo(() => {
        return allSubItems.filter(
            i => i.packType === 'box' || (i.category === 'Packaging' && i.packType !== 'carton')
        );
    }, [allSubItems]);

    const cartonOptions = useMemo(() => {
        return allSubItems.filter(
            i => i.packType === 'carton' || (i.category === 'Packaging' && i.packType !== 'box')
        );
    }, [allSubItems]);

    // Find matching BOM recipe for the selected Rudra Code (+ Party preference if party-specific mapping exists)
    const matchedBOM = useMemo(() => {
        if (!formData.finishedItemCode) return null;
        const codeUpper = formData.finishedItemCode.trim().toUpperCase();
        const pCodeUpper = (formData.partyCode || '').trim().toUpperCase();
        const matches = boms.filter(b => b.finishedItemCode?.toUpperCase() === codeUpper);
        return (
            matches.find(b => pCodeUpper && getBomPartyMappings(b).some(m => m.partyCode === pCodeUpper)) ||
            matches.find(b => getBomPartyMappings(b).length === 0) ||
            matches[0] ||
            null
        );
    }, [boms, formData.finishedItemCode, formData.partyCode]);

    // Calculate required In-House Factory Parts & After-Market Materials for this Assembly Quantity
    const explodedRequirements = useMemo(() => {
        const sets = Number(formData.assembledSets) || 0;
        if (sets <= 0 || (!matchedBOM && !formData.finishedItemCode)) {
            return { inHouse: [], afterMarket: [], packaging: [] };
        }

        const inHouse = (matchedBOM?.inHouseParts || []).map(part => {
            const sub = allSubItems.find(
                i =>
                    (part.inventorySubItemId && i._id === part.inventorySubItemId) ||
                    (part.partCode && i.itemCode?.toUpperCase() === part.partCode.toUpperCase()) ||
                    i.name?.toLowerCase() === part.fieldName?.toLowerCase()
            );
            return {
                fieldName: part.fieldName,
                partCode: sub?.itemCode || part.partCode || '-',
                inventorySubItemId: sub?._id || part.inventorySubItemId || '',
                qtyPerSet: Number(part.qtyInPieces || 1),
                requiredPieces: Number(part.qtyInPieces || 1) * sets,
                availableStock: sub ? Number(sub.stock || 0) : 0
            };
        });

        const componentSource =
            matchedBOM?.components?.length > 0 ? matchedBOM.components : STANDARD_FITTING_KIT_PRESETS;
        const afterMarket = componentSource.map(comp => {
            const sub = allSubItems.find(
                i =>
                    (comp.inventorySubItemId && i._id === comp.inventorySubItemId) ||
                    (comp.fieldName && i.name?.toLowerCase() === comp.fieldName.toLowerCase())
            );
            const reqQty = Number(comp.quantity || 1) * sets;
            const avail = sub ? Number(sub.stock || 0) : 0;
            return {
                inventorySubItemId: sub?._id || comp.inventorySubItemId,
                materialName: sub?.name || comp.fieldName || 'Material',
                materialCode: sub?.itemCode || '-',
                section: 'Bolt & Fitting Kit (AM)',
                consumedQty: reqQty,
                availableStock: avail,
                shortfall: Math.max(0, reqQty - avail),
                unit: comp.unit || 'Pcs'
            };
        });

        const packagingSource =
            matchedBOM?.packaging?.length > 0 ? matchedBOM.packaging : STANDARD_PACKAGING_PRESETS;
        const packaging = packagingSource.map(pkg => {
            const sub = allSubItems.find(
                i =>
                    (pkg.inventorySubItemId && i._id === pkg.inventorySubItemId) ||
                    (pkg.fieldName && i.name?.toLowerCase() === pkg.fieldName.toLowerCase())
            );
            const reqQty = Number(pkg.quantity || 1) * sets;
            const avail = sub ? Number(sub.stock || 0) : 0;
            return {
                inventorySubItemId: sub?._id || pkg.inventorySubItemId,
                materialName: sub?.name || pkg.fieldName || 'Packaging',
                materialCode: sub?.itemCode || '-',
                section: 'Packaging (Paking)',
                consumedQty: reqQty,
                availableStock: avail,
                shortfall: Math.max(0, reqQty - avail),
                unit: pkg.unit || 'Pcs'
            };
        });

        return { inHouse, afterMarket, packaging };
    }, [matchedBOM, formData.assembledSets, formData.finishedItemCode, allSubItems]);

    const totalBoxes =
        Number(formData.piecesPerBox) > 0
            ? Number((Number(formData.assembledSets || 0) / Number(formData.piecesPerBox)).toFixed(2))
            : 0;

    const totalCartons =
        Number(formData.boxesPerCarton) > 0 && totalBoxes > 0
            ? Number((Math.ceil(totalBoxes) / Number(formData.boxesPerCarton)).toFixed(2))
            : 0;

    const selectedOrderObj = useMemo(
        () => orders.find((o) => o._id === formData.orderId) || null,
        [orders, formData.orderId]
    );

    const handleOrderSelect = (orderId) => {
        const ord = orders.find(o => o._id === orderId);
        if (!ord) {
            setFormData(p => ({ ...p, orderId: '', orderItemId: '', finishing: '', unitType: 'Set', piNo: '', customerName: '', partyCode: '', dispatchCity: '' }));
            return;
        }
        const firstItem = ord.items?.[0] || null;
        const firstCode = firstItem?.rudraCode || '';
        const sets = ord.items?.length === 1
            ? Number(firstItem?.qty || 0)
            : (ord.items || []).reduce((acc, i) => acc + Number(i.qty || 0), 0);
        setFormData(p => ({
            ...p,
            orderId: ord._id,
            orderItemId: String(firstItem?._id || firstItem?.id || ''),
            finishing: firstItem?.finishing || '',
            unitType: normalizeUnitType(firstItem?.unitType),
            piNo: ord.piNo,
            customerName: ord.name,
            partyCode: ord.partyCode || '',
            finishedItemCode: firstCode.toUpperCase(),
            boxTypeName: ord.box || p.boxTypeName,
            dispatchCity: ord.city || p.dispatchCity,
            receivedQty: sets > 0 ? sets : p.receivedQty,
            rejectedQty: '',
            assembledSets: sets > 0 ? sets : p.assembledSets
        }));
    };

    const handleOrderItemSelect = (itemId) => {
        const item = selectedOrderObj?.items?.find((it) => String(it._id || it.id || '') === String(itemId));
        if (!item) return;
        const q = Number(item.qty || 0);
        setFormData((p) => ({
            ...p,
            orderItemId: String(item._id || item.id || ''),
            finishedItemCode: (item.rudraCode || '').toUpperCase(),
            finishing: item.finishing || '',
            unitType: normalizeUnitType(item.unitType),
            partyCode: item.partyCode || selectedOrderObj?.partyCode || p.partyCode,
            receivedQty: q || p.receivedQty,
            assembledSets: q || p.assembledSets
        }));
    };

    const handleConfirm = async (e, forceDispatch = false) => {
        e?.preventDefault();
        if (!formData.finishedItemCode.trim()) {
            showToast('Please select or enter a Final Product Code (Rudra Code)', 'warning');
            return;
        }
        if (!formData.assembledSets || Number(formData.assembledSets) <= 0) {
            showToast('Please enter a valid Assembly Quantity', 'warning');
            return;
        }

        const shouldDispatch = forceDispatch || formData.dispatchNow;
        if (shouldDispatch && formData.transportName) {
            saveTransportSuggestion(formData.transportName);
        }

        try {
            await onSubmit({
                ...formData,
                dispatchNow: shouldDispatch,
                dispatchedAt: shouldDispatch ? new Date().toISOString() : undefined,
                receivedQty: Number(formData.receivedQty) || Number(formData.assembledSets) || 0,
                rejectedQty: Number(formData.rejectedQty) || 0,
                productName: matchedBOM?.productName || formData.finishedItemCode,
                totalBoxes,
                totalCartons,
                inHouseConsumed: explodedRequirements.inHouse,
                afterMarketConsumed: [
                    ...(explodedRequirements.afterMarket || []),
                    ...(explodedRequirements.packaging || [])
                ]
            });
            showToast(
                shouldDispatch
                    ? `Assembled & Dispatched ${formData.assembledSets} Sets (${totalBoxes} Boxes, ${totalCartons} Cartons) to ${formData.dispatchCity || 'destination'}!`
                    : `Assembly confirmed! Added ${formData.assembledSets} Sets (${totalBoxes} Boxes) of ${formData.finishedItemCode} and synced Inventory.`,
                'success'
            );
            onBack();
        } catch (err) {
            showToast(err.message || 'Failed to confirm assembly', 'error');
        }
    };

    return (
        <div className="erp-form space-y-3.5 max-w-7xl mx-auto pb-10 w-full min-w-0">
            {/* Top Bar — Plus Form Header */}
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-white px-3.5 py-2.5 rounded-md border border-slate-300 sticky top-0 z-20 shadow-2xs">
                <div className="flex items-center gap-2 text-sm min-w-0">
                    <button onClick={onBack} className="text-slate-400 hover:text-slate-600 shrink-0">
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <span className="text-slate-400 hidden sm:inline shrink-0">Assembling</span>
                    <span className="text-slate-300 hidden sm:inline">›</span>
                    <span className="font-bold text-slate-800 text-base truncate">
                        {formData.piNo ? `Assemble Order: ${formData.piNo}` : 'New Assembly & Packaging Batch'}
                    </span>
                </div>
                <div className="flex flex-wrap gap-2 sm:gap-3">
                    <button
                        type="button"
                        onClick={onBack}
                        className="flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-200 text-slate-600 text-sm font-semibold rounded-lg hover:bg-slate-50"
                    >
                        <X className="w-4 h-4" /> Cancel
                    </button>
                    <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={(e) => handleConfirm(e, false)}
                        className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white text-sm font-bold rounded-lg hover:bg-indigo-700 shadow-sm disabled:opacity-50"
                    >
                        {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                        Confirm Assembly
                    </button>
                    <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={(e) => handleConfirm(e, true)}
                        className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-sm font-bold rounded-lg hover:bg-emerald-700 shadow-sm disabled:opacity-50"
                    >
                        {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Truck className="w-4 h-4" />}
                        Confirm & Dispatch
                    </button>
                </div>
            </div>

            {/* Header Configuration Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                    <div className="md:col-span-2 space-y-2">
                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                                Link to Order (PI No.) — Optional
                            </label>
                            <select
                                value={formData.orderId}
                                onChange={(e) => handleOrderSelect(e.target.value)}
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-semibold text-slate-800 focus:border-indigo-500 outline-none"
                            >
                                <option value="">-- Assemble Directly for Master Stock --</option>
                                {orders.map(o => (
                                    <option key={o._id} value={o._id}>
                                        {o.piNo} — {o.name} ({o.items?.map(i => i.rudraCode).join(', ')})
                                    </option>
                                ))}
                            </select>
                        </div>
                        {selectedOrderObj?.items?.length > 1 && (
                            <div>
                                <label className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider block mb-1">
                                    Select Product Variant / Finish from Order
                                </label>
                                <select
                                    value={formData.orderItemId}
                                    onChange={(e) => handleOrderItemSelect(e.target.value)}
                                    className="w-full px-3 py-1.5 text-xs border border-indigo-200 rounded-lg bg-indigo-50/50 font-bold text-indigo-900 outline-none"
                                >
                                    {selectedOrderObj.items.map((it, idx) => {
                                        const idVal = String(it._id || it.id || idx);
                                        return (
                                            <option key={idVal} value={idVal}>
                                                {formatOrderProductName(it, selectedOrderObj.partyCode)} — {it.qty}
                                            </option>
                                        );
                                    })}
                                </select>
                            </div>
                        )}
                    </div>

                    <div>
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                            Final Product Code (Rudra Code) *
                        </label>
                        <input
                            list="assembly-rudra-codes"
                            type="text"
                            value={formData.finishedItemCode}
                            onChange={(e) =>
                                setFormData(p => ({ ...p, finishedItemCode: e.target.value.toUpperCase() }))
                            }
                            placeholder="e.g. R-900"
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-bold uppercase text-indigo-700 focus:border-indigo-500 outline-none"
                        />
                        <datalist id="assembly-rudra-codes">
                            {boms.map(b => (
                                <option key={b._id} value={b.finishedItemCode}>
                                    {b.productName || b.finishedItemCode}
                                </option>
                            ))}
                        </datalist>
                    </div>

                    <div>
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                            Total Pieces Received *
                        </label>
                        <input
                            type="number"
                            min="0"
                            value={formData.receivedQty}
                            onChange={(e) => {
                                const rec = Number(e.target.value) || 0;
                                const rej = Number(formData.rejectedQty) || 0;
                                setFormData(p => ({
                                    ...p,
                                    receivedQty: e.target.value,
                                    assembledSets: Math.max(0, rec - rej)
                                }));
                            }}
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-bold text-slate-800 focus:border-indigo-500 outline-none"
                        />
                    </div>

                    <div>
                        <label className="text-xs font-bold text-red-600 uppercase tracking-wider block mb-1.5">
                            Rejection (Pcs → Inventory)
                        </label>
                        <input
                            type="number"
                            min="0"
                            value={formData.rejectedQty === 0 || formData.rejectedQty === '0' ? '' : (formData.rejectedQty ?? '')}
                            onChange={(e) => {
                                const rej = Number(e.target.value) || 0;
                                const rec = Number(formData.receivedQty) || 0;
                                setFormData(p => ({
                                    ...p,
                                    rejectedQty: e.target.value,
                                    assembledSets: Math.max(0, rec - rej)
                                }));
                            }}
                            className="w-full px-3 py-2 text-sm border border-red-200 bg-red-50/40 rounded-lg font-bold text-red-700 focus:border-red-500 outline-none"
                        />
                        {Number(formData.rejectedQty) > 0 && (
                            <span className="text-[10px] text-red-600 font-semibold block mt-0.5">
                                Saves to Group: {formData.finishedItemCode || 'Product'}
                            </span>
                        )}
                    </div>

                    <div>
                        <label className="text-xs font-bold text-emerald-700 uppercase tracking-wider block mb-1.5">
                            Good Assembled (Sets) *
                        </label>
                        <input
                            type="number"
                            min="1"
                            value={formData.assembledSets}
                            onChange={(e) => setFormData(p => ({ ...p, assembledSets: e.target.value }))}
                            className="w-full px-3 py-2 text-sm border border-emerald-300 bg-emerald-50/30 rounded-lg font-black text-emerald-800 focus:border-emerald-500 outline-none"
                        />
                    </div>

                    <div>
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                            Sets Per Box (Total: {totalBoxes} Box)
                        </label>
                        <input
                            type="number"
                            min="1"
                            value={formData.piecesPerBox}
                            onChange={(e) => setFormData(p => ({ ...p, piecesPerBox: e.target.value }))}
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-semibold text-slate-700 focus:border-indigo-500 outline-none"
                        />
                    </div>
                </div>

                {/* Box Category & Carton Category Selection (Synced with Inventory) */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 bg-amber-50/50 border border-amber-200 rounded-xl">
                    <div>
                        <label className="text-xs font-bold text-amber-900 uppercase tracking-wider block mb-1.5">
                            📦 Box Type (From Inventory)
                        </label>
                        <select
                            value={formData.boxTypeId}
                            onChange={(e) => {
                                const selected = boxOptions.find(b => b._id === e.target.value);
                                setFormData(p => ({
                                    ...p,
                                    boxTypeId: e.target.value,
                                    boxTypeName: selected ? selected.name : p.boxTypeName,
                                    piecesPerBox: selected?.fitCapacity > 0 ? selected.fitCapacity : p.piecesPerBox
                                }));
                            }}
                            className="w-full px-3 py-2 text-xs font-bold border border-amber-200 rounded-lg bg-white text-slate-800 outline-none"
                        >
                            <option value="">-- Select Box Category --</option>
                            {boxOptions.map(b => (
                                <option key={b._id} value={b._id}>
                                    {b.name} {b.fitCapacity > 0 ? `(Fits ${b.fitCapacity} Sets/Box)` : ''} • Stk: {b.stock}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="text-xs font-bold text-amber-900 uppercase tracking-wider block mb-1.5">
                            🗃️ Carton Type (From Inventory)
                        </label>
                        <select
                            value={formData.cartonTypeId}
                            onChange={(e) => {
                                const selected = cartonOptions.find(c => c._id === e.target.value);
                                setFormData(p => ({
                                    ...p,
                                    cartonTypeId: e.target.value,
                                    cartonTypeName: selected ? selected.name : '',
                                    boxesPerCarton: selected?.fitCapacity > 0 ? selected.fitCapacity : p.boxesPerCarton
                                }));
                            }}
                            className="w-full px-3 py-2 text-xs font-bold border border-amber-200 rounded-lg bg-white text-slate-800 outline-none"
                        >
                            <option value="">-- Select Carton Category --</option>
                            {cartonOptions.map(c => (
                                <option key={c._id} value={c._id}>
                                    {c.name} {c.fitCapacity > 0 ? `(Fits ${c.fitCapacity} Box/Carton)` : ''} • Stk: {c.stock}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="text-xs font-bold text-amber-900 uppercase tracking-wider block mb-1.5">
                            Boxes Per Carton
                        </label>
                        <input
                            type="number"
                            min="1"
                            value={formData.boxesPerCarton}
                            onChange={(e) => setFormData(p => ({ ...p, boxesPerCarton: e.target.value }))}
                            className="w-full px-3 py-2 text-sm border border-amber-200 rounded-lg bg-white font-bold text-slate-800 outline-none"
                        />
                    </div>

                    <div className="flex flex-col justify-center bg-white px-3.5 py-2 rounded-lg border border-amber-200">
                        <span className="text-[10px] font-bold text-amber-700 uppercase">Calculated Cartons</span>
                        <span className="text-lg font-black text-amber-950">
                            {totalCartons} <span className="text-xs font-semibold text-amber-700">Cartons ({Math.ceil(totalBoxes)} Boxes)</span>
                        </span>
                    </div>
                </div>

                {/* Final Step: Dispatch with City (from Order, editable) + Transport */}
                <div className="p-4 bg-indigo-50/50 border border-indigo-200 rounded-xl space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                            <Truck className="w-4 h-4 text-indigo-600" />
                            <h3 className="text-xs font-bold text-indigo-900 uppercase tracking-wider">
                                Final Dispatch Details (City & Transport)
                            </h3>
                        </div>
                        <label className="flex items-center gap-2 text-xs font-bold text-indigo-800 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={formData.dispatchNow}
                                onChange={(e) => setFormData(p => ({
                                    ...p,
                                    dispatchNow: e.target.checked,
                                    dispatchedAt: new Date().toISOString()
                                }))}
                                className="w-4 h-4 rounded text-indigo-600"
                            />
                            Dispatch Immediately after Confirming Assembly
                        </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">
                                Delivery City (Auto from Order, Editable)
                            </label>
                            <input
                                type="text"
                                value={formData.dispatchCity}
                                onChange={(e) => setFormData(p => ({ ...p, dispatchCity: e.target.value }))}
                                placeholder="e.g. Rajkot, Ahmedabad"
                                className="w-full px-3 py-2 text-xs font-bold border border-indigo-200 rounded-lg bg-white outline-none"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">
                                Transport (Speed Post, Traveller, etc.)
                            </label>
                            <input
                                list="asm-form-transport-suggestions"
                                type="text"
                                value={formData.transportName}
                                onChange={(e) => setFormData(p => ({ ...p, transportName: e.target.value }))}
                                placeholder="Type or pick transport..."
                                className="w-full px-3 py-2 text-xs font-bold border border-indigo-200 rounded-lg bg-white outline-none"
                            />
                            <datalist id="asm-form-transport-suggestions">
                                {transportSuggestions.map((t) => <option key={t} value={t} />)}
                            </datalist>
                            <div className="flex flex-wrap gap-1 mt-1.5">
                                {transportSuggestions.slice(0, 5).map((t) => (
                                    <button
                                        key={t}
                                        type="button"
                                        onClick={() => setFormData(p => ({ ...p, transportName: t }))}
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${formData.transportName === t ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-indigo-50'}`}
                                    >
                                        {t}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div>
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">
                                Dispatch Date & Time (Auto)
                            </label>
                            <div className="w-full px-3 py-2 text-xs font-bold border border-indigo-200 rounded-lg bg-white text-indigo-800 flex items-center justify-between gap-2">
                                <span>
                                    {new Date(formData.dispatchedAt || fallbackIso).toLocaleString('en-IN', {
                                        day: '2-digit', month: 'short', year: 'numeric',
                                        hour: '2-digit', minute: '2-digit', hour12: true
                                    })}
                                </span>
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 uppercase">
                                    Auto
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Split-BOM Consumption Preview (Left: In-House Parts | Right: After-Market Items) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                {/* 1. Left Panel: In-House Factory Parts */}
                <div className="bg-white rounded-xl border-2 border-blue-200 overflow-hidden shadow-sm">
                    <div className="px-5 py-4 border-b border-blue-100 bg-blue-50/70 flex justify-between items-center">
                        <div className="flex items-center gap-2.5">
                            <div className="p-2 bg-blue-600 text-white rounded-lg">
                                <Factory className="w-4 h-4" />
                            </div>
                            <div>
                                <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
                                    1. In-House Factory Parts Consumed
                                </h2>
                                <p className="text-xs text-blue-700 font-medium flex items-center gap-1">
                                    Source:{' '}
                                    {formData.stockSource === 'buffing'
                                        ? 'Buffing / Process WIP'
                                        : 'Master Inventory Stock'}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="p-4">
                        {explodedRequirements.inHouse.length === 0 ? (
                            <p className="text-xs text-slate-400 text-center py-6">
                                Select a valid Rudra Code with a BOM Recipe to preview required factory parts.
                            </p>
                        ) : (
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                                        <th className="pb-2">Factory Part (Field Name)</th>
                                        <th className="pb-2 text-center">Per Set</th>
                                        <th className="pb-2 text-right">Total Consumed</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {explodedRequirements.inHouse.map((part, i) => (
                                        <tr key={i}>
                                            <td className="py-3">
                                                <div className="text-sm font-bold text-slate-800">{part.fieldName}</div>
                                                {part.partCode !== '-' && (
                                                    <div className="text-xs text-blue-600 font-semibold">
                                                        Code: {part.partCode}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="py-3 text-center text-xs font-semibold text-slate-500">
                                                {part.qtyPerSet} Pcs
                                            </td>
                                            <td className="py-3 text-right">
                                                <span className="px-2.5 py-1 bg-blue-50 text-blue-700 text-xs font-bold rounded-full">
                                                    {part.requiredPieces} Pcs
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>

                {/* 2. Right Panel: Bolt & Fitting Kit (AM) + Packaging (Paking) */}
                <div className="space-y-6">
                    <div className="bg-white rounded-xl border-2 border-emerald-200 overflow-hidden shadow-sm">
                        <div className="px-5 py-4 border-b border-emerald-100 bg-emerald-50/70 flex justify-between items-center">
                            <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-emerald-600 text-white rounded-lg">
                                    <Package className="w-4 h-4" />
                                </div>
                                <div>
                                    <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
                                        2. Bolt & Fitting Kit (AM)
                                    </h2>
                                    <p className="text-xs text-emerald-700 font-medium flex items-center gap-1 flex-wrap">
                                        {selectedOrderObj?.orderStockDeducted ? (
                                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full text-[10px] font-bold">
                                                ✓ Already Deducted on Order Creation (No double-deduction)
                                            </span>
                                        ) : (
                                            <>Auto-deducts from Master Inventory <ArrowRight className="w-3 h-3" /> Stock</>
                                        )}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="p-4">
                            {explodedRequirements.afterMarket.length === 0 ? (
                                <p className="text-xs text-slate-400 text-center py-4">
                                    No Bolt & Fitting Kit (AM) items in BOM for this Rudra Code.
                                </p>
                            ) : (
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                                            <th className="pb-2">Material Name</th>
                                            <th className="pb-2 text-right">To Deduct</th>
                                            <th className="pb-2 text-right">In Stock</th>
                                            <th className="pb-2 text-right">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {explodedRequirements.afterMarket.map((mat, i) => (
                                            <tr key={i}>
                                                <td className="py-3">
                                                    <div className="text-sm font-bold text-slate-800">{mat.materialName}</div>
                                                    <div className="text-xs text-slate-400">{mat.materialCode}</div>
                                                </td>
                                                <td className="py-3 text-right text-sm font-bold text-emerald-700">
                                                    {mat.consumedQty} {mat.unit}
                                                </td>
                                                <td className="py-3 text-right text-sm font-semibold text-slate-600">
                                                    {mat.availableStock} {mat.unit}
                                                </td>
                                                <td className="py-3 text-right">
                                                    {mat.shortfall > 0 ? (
                                                        <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[10px] font-bold rounded-full">
                                                            Short: {mat.shortfall}
                                                        </span>
                                                    ) : (
                                                        <span className="px-2 py-0.5 bg-green-100 text-green-700 text-[10px] font-bold rounded-full">
                                                            Ready
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>

                    {/* 3. Packaging (Paking) Panel */}
                    <div className="bg-white rounded-xl border-2 border-amber-200 overflow-hidden shadow-sm">
                        <div className="px-5 py-4 border-b border-amber-100 bg-amber-50/70 flex justify-between items-center">
                            <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-amber-600 text-white rounded-lg">
                                    <Archive className="w-4 h-4" />
                                </div>
                                <div>
                                    <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
                                        3. Packaging (Paking)
                                    </h2>
                                    <p className="text-xs text-amber-700 font-medium flex items-center gap-1 flex-wrap">
                                        {selectedOrderObj?.orderStockDeducted ? (
                                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full text-[10px] font-bold">
                                                ✓ Already Deducted on Order Creation (No double-deduction)
                                            </span>
                                        ) : (
                                            <>From BOM Packaging <ArrowRight className="w-3 h-3" /> Auto-deducts from Stock</>
                                        )}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="p-4">
                            {(!explodedRequirements.packaging || explodedRequirements.packaging.length === 0) ? (
                                <p className="text-xs text-slate-400 text-center py-4">
                                    No Packaging (Paking) items in BOM for this Rudra Code.
                                </p>
                            ) : (
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                                            <th className="pb-2">Packaging Item</th>
                                            <th className="pb-2 text-right">To Deduct</th>
                                            <th className="pb-2 text-right">In Stock</th>
                                            <th className="pb-2 text-right">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {explodedRequirements.packaging.map((mat, i) => (
                                            <tr key={i}>
                                                <td className="py-3">
                                                    <div className="text-sm font-bold text-slate-800">{mat.materialName}</div>
                                                    <div className="text-xs text-slate-400">{mat.materialCode}</div>
                                                </td>
                                                <td className="py-3 text-right text-sm font-bold text-amber-700">
                                                    {mat.consumedQty} {mat.unit}
                                                </td>
                                                <td className="py-3 text-right text-sm font-semibold text-slate-600">
                                                    {mat.availableStock} {mat.unit}
                                                </td>
                                                <td className="py-3 text-right">
                                                    {mat.shortfall > 0 ? (
                                                        <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[10px] font-bold rounded-full">
                                                            Short: {mat.shortfall}
                                                        </span>
                                                    ) : (
                                                        <span className="px-2 py-0.5 bg-green-100 text-green-700 text-[10px] font-bold rounded-full">
                                                            Ready
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}