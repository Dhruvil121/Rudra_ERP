import { Fragment, useState, useMemo } from 'react';
import {
    Search, Plus, Edit2, Trash2, ArrowLeft, Check, X, Printer,
    CheckCircle, Package, Loader2, Factory, Building2, AlertTriangle, Copy, Zap, Boxes,
    Table2, List, Lock, ChevronDown, ChevronUp, RotateCcw
} from 'lucide-react';
import { PermissionGuard } from '../components/auth/PermissionGuard';
import { ACTIONS, useAuth } from '../context/authStore';
import { useOrders, useSaveOrder, useDeleteOrder } from '../hooks/useOrderData';
import { useAssemblies } from '../hooks/useAssemblingData';
import { useCalculateOrderBOM } from '../hooks/useBOMData';
import { useBOMs, useSaveBOM } from '../hooks/useBOMMasterData';
import { useInventory, useQuickAddInventoryItem } from '../hooks/useInventoryData';
import { useCustomerList, useCreateCustomer } from '../hooks/useCustomerData';
import { useFeedback } from '../context/FeedbackContext';
import PartyOrderSheet from '../components/orders/PartyOrderSheet';
import { generatePartyCode } from '../utils/partyCode';
import { INDIAN_STATES, INDIAN_UNION_TERRITORIES, ALL_INDIA_STATES_AND_UTS } from '../utils/indianStates';
import {
    collectClientItemSuggestions,
    findClientProductMapping,
    getBomsForCode,
    findBomWithPartyMatch,
    formatBomOptionLabel,
    computeNextBomVersion,
    didInHousePartsChange,
    hasPartyOrderedCode,
    resolveInventoryOptionForPart
} from '../utils/bomParty';
import {
    FINISH_SUGGESTIONS,
    OPTION_SUGGESTIONS,
    UNIT_OPTIONS,
    formatOrderProductName,
    formatOrderQty,
    formatSheetDate,
    getIstNextDayIso,
    getIstTodayIso,
    isTodayOrNextDayIso,
    normalizeUnitShort,
    normalizeUnitType,
    toIsoDateStr
} from '../utils/orderFormat';

export default function OrderModule() {
    const [view, setView] = useState('list');
    const [selectedOrder, setSelectedOrder] = useState(null);

    const { data: orders = [], isLoading } = useOrders();
    const { data: assemblies = [] } = useAssemblies();
    const { data: allParties = [] } = useCustomerList();
    const customers = useMemo(
        () => allParties.filter((c) => !c.group || String(c.group).toLowerCase().trim() === 'sundry_debtors'),
        [allParties]
    );
    const { data: boms = [] } = useBOMs();
    const { data: inventory = [] } = useInventory();
    const saveMutation = useSaveOrder();
    const deleteMutation = useDeleteOrder();
    const { showConfirm, showToast } = useFeedback();

    const handleNavigate = (newView, order = null) => {
        setSelectedOrder(order);
        setView(newView);
    };

    const handleDeleteOrder = async (orderToDelete) => {
        if (!orderToDelete?._id) return;
        const confirmed = await showConfirm({
            title: 'Delete Order',
            message: `Are you sure you want to delete order ${orderToDelete.piNo || ''} (${orderToDelete.name || ''})? Any auto-deducted inventory stock will be restored and its linked process sequence will be removed.`,
            type: 'danger',
            confirmText: 'Delete Order'
        });
        if (!confirmed) return;

        try {
            await deleteMutation.mutateAsync(orderToDelete._id);
            showToast(`Order ${orderToDelete.piNo || ''} deleted successfully`, 'success');
            if (selectedOrder?._id === orderToDelete._id) {
                handleNavigate('list');
            }
        } catch (err) {
            showToast(err.message || 'Failed to delete order', 'error');
        }
    };

    if (isLoading) {
        return (
            <div className="flex justify-center p-12">
                <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            </div>
        );
    }

    return (
        <div className="w-full">
            {view === 'list' && (
                <OrderList
                    orders={orders}
                    assemblies={assemblies}
                    customers={customers}
                    boms={boms}
                    inventory={inventory}
                    onNavigate={handleNavigate}
                    onSaveOrder={saveMutation.mutateAsync}
                    onDeleteOrder={handleDeleteOrder}
                    isDeleting={deleteMutation.isPending}
                />
            )}
            {view === 'detail' && (
                <OrderDetail
                    order={selectedOrder}
                    onNavigate={handleNavigate}
                    onApprove={saveMutation.mutateAsync}
                    isApproving={saveMutation.isPending}
                    onDeleteOrder={handleDeleteOrder}
                    isDeleting={deleteMutation.isPending}
                />
            )}
            {view === 'form' && (
                <OrderForm
                    order={selectedOrder}
                    orders={orders}
                    onNavigate={handleNavigate}
                    onSave={saveMutation.mutateAsync}
                />
            )}
        </div>
    );
}

const formatDisplayDate = (dateString) => {
    if (!dateString) return '-';
    try {
        const d = new Date(dateString);
        if (isNaN(d.getTime())) return dateString;
        return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
        return dateString;
    }
};

const PRIORITY_STYLES = {
    urgent: { row: 'border-l-4 border-red-500 bg-red-50/30', badge: 'bg-red-100 text-red-700', label: 'URGENT' },
    mixed: { row: 'border-l-4 border-amber-400 bg-amber-50/20', badge: 'bg-amber-100 text-amber-700', label: 'MIXED (URGENT SPLIT)' },
    normal: { row: '', badge: '', label: '' },
};

const STATUS_STYLES = {
    Pending: 'bg-yellow-100 text-yellow-700',
    Approved: 'bg-green-100 text-green-700',
    'In Progress': 'bg-sky-100 text-sky-700',
    'Ready for Assembly': 'bg-indigo-100 text-indigo-700',
    Dispatched: 'bg-blue-100 text-blue-700',
};

// ==========================================
// 1. LIST VIEW (With Urgent Stack Counter & Color Hierarchy)
// ==========================================
function OrderList({ orders, assemblies = [], customers = [], boms = [], inventory = [], onNavigate, onSaveOrder, onDeleteOrder, isDeleting = false }) {
    const [listMode, setListMode] = useState('matrix'); // 'matrix' | 'pi_list'
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('All Status');
    const [priorityFilter, setPriorityFilter] = useState('All Priority');
    const { hasPermission } = useAuth();
    const { showToast } = useFeedback();

    const canAdd = hasPermission('order', ACTIONS.ADD);
    const canEdit = hasPermission('order', ACTIONS.EDIT);
    const canDelete = hasPermission('order', ACTIONS.DELETE);

    // Calculate Urgent Stack vs Normal Pieces across active orders
    const urgentStats = useMemo(() => {
        let urgentOrdersCount = 0;
        let urgentPcs = 0;
        let normalPcs = 0;

        (orders || []).forEach(o => {
            if (o.status === 'Dispatched') return;
            if (o.orderPriority === 'urgent' || o.orderPriority === 'mixed') {
                urgentOrdersCount++;
            }
            (o.items || []).forEach(i => {
                const q = Number(i.qty || 0);
                if (i.priority === 'urgent') urgentPcs += q;
                else normalPcs += q;
            });
        });

        return { urgentOrdersCount, urgentPcs, normalPcs };
    }, [orders]);

    const filteredOrders = orders
        ?.filter(order => {
            const term = searchTerm.toLowerCase();
            const matchesSearch =
                !searchTerm ||
                order.piNo?.toLowerCase().includes(term) ||
                order.name?.toLowerCase().includes(term) ||
                order.partyCode?.toLowerCase().includes(term) ||
                order.items?.some(i =>
                    i.rudraCode?.toLowerCase().includes(term) ||
                    i.partyCode?.toLowerCase().includes(term) ||
                    i.finishing?.toLowerCase().includes(term)
                );
            const matchesStatus = statusFilter === 'All Status' || order.status === statusFilter;
            const matchesPriority =
                priorityFilter === 'All Priority' ||
                (priorityFilter === 'Urgent Stack'
                    ? order.orderPriority === 'urgent' || order.orderPriority === 'mixed'
                    : order.orderPriority === priorityFilter.toLowerCase());
            return matchesSearch && matchesStatus && matchesPriority;
        })
        ?.sort((a, b) => {
            const priorityOrder = { urgent: 0, mixed: 1, normal: 2 };
            return (priorityOrder[a.orderPriority] ?? 2) - (priorityOrder[b.orderPriority] ?? 2);
        });

    return (
        <div className="space-y-3.5 max-w-7xl mx-auto pb-8 w-full max-w-full min-w-0">
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3 border-b border-slate-300">
                <div>
                    <h1 className="text-lg sm:text-xl font-bold text-slate-900">Orders &amp; Party Date Sheet</h1>
                    <p className="text-xs sm:text-sm text-slate-500">
                        Party-wise Date Order / Dispatch / Pending Ledger &amp; Proforma Invoices <span className="text-slate-400 ml-1">{orders.length} PIs</span>
                    </p>
                </div>
                <div className="no-print flex flex-wrap items-center gap-2 self-start sm:self-auto">
                    <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-300 rounded-md">
                        <button
                            type="button"
                            onClick={() => setListMode('matrix')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold transition-colors cursor-pointer ${
                                listMode === 'matrix'
                                    ? 'bg-slate-900 text-white shadow-2xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Table2 className="w-3.5 h-3.5" /> Party Order Sheet
                        </button>
                        <button
                            type="button"
                            onClick={() => setListMode('pi_list')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold transition-colors cursor-pointer ${
                                listMode === 'pi_list'
                                    ? 'bg-slate-900 text-white shadow-2xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <List className="w-3.5 h-3.5" /> PI List ({orders.length})
                        </button>
                    </div>
                    {listMode === 'pi_list' && (
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="flex items-center justify-center gap-2 px-3.5 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs sm:text-sm font-semibold rounded-md hover:bg-slate-50 transition-colors"
                        >
                            <Printer className="w-4 h-4 text-slate-500" /> Print List
                        </button>
                    )}
                    <PermissionGuard module="order" action={ACTIONS.ADD}>
                        <button
                            onClick={() => onNavigate('form')}
                            className="flex items-center justify-center gap-2 px-3.5 py-1.5 bg-blue-600 text-white text-xs sm:text-sm font-semibold rounded-md hover:bg-blue-700 transition-colors shadow-2xs"
                        >
                            <Plus className="w-4 h-4" /> New Order (PI)
                        </button>
                    </PermissionGuard>
                </div>
            </div>

            {listMode === 'matrix' ? (
                <PartyOrderSheet
                    orders={orders}
                    assemblies={assemblies}
                    customers={customers}
                    boms={boms}
                    inventory={inventory}
                    canAdd={canAdd}
                    canEdit={canEdit}
                    canDelete={canDelete}
                    onOpenOrderDetail={(ord) => onNavigate('detail', ord)}
                    onEditOrder={(ord) => onNavigate('form', ord)}
                    onDeleteOrder={onDeleteOrder}
                    onSaveOrder={onSaveOrder}
                    onNotify={(msg, type) => showToast(msg, type)}
                />
            ) : (
                <>

            {/* Urgent Stack Banner (Problem 1: Shows Urgent Required Pcs vs Normal Pcs) */}
            {urgentStats.urgentPcs > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-red-600 text-white rounded-lg animate-pulse shrink-0">
                            <AlertTriangle className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold text-red-800 uppercase tracking-wider">
                                🔴 Urgent Priority Stack ("Pehla Maal" Requirements)
                            </h3>
                            <p className="text-xs text-red-700 font-medium">
                                <strong>{urgentStats.urgentPcs} Pieces</strong> required urgently across{' '}
                                <strong>{urgentStats.urgentOrdersCount} active order(s)</strong> • Remaining Normal Queue:{' '}
                                <strong>{urgentStats.normalPcs} Pieces</strong>
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={() =>
                            setPriorityFilter(
                                priorityFilter === 'Urgent Stack' ? 'All Priority' : 'Urgent Stack'
                            )
                        }
                        className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors ${priorityFilter === 'Urgent Stack'
                                ? 'bg-red-700 text-white'
                                : 'bg-white text-red-700 border border-red-300 hover:bg-red-100'
                            }`}
                    >
                        {priorityFilter === 'Urgent Stack' ? 'Show All Orders' : 'Filter Urgent Stack Only'}
                    </button>
                </div>
            )}

            <div className="no-print flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 bg-white p-2.5 rounded-md shadow-2xs border border-slate-300 w-full">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
                    <div className="relative w-full sm:w-80 lg:w-96">
                        <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                        <input
                            type="text"
                            placeholder="Search PI No, Party Code, Rudra Code..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-blue-500"
                        />
                    </div>
                    <div className="flex gap-2">
                        <select
                            className="py-1.5 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none flex-1 sm:flex-initial"
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                        >
                            <option>All Status</option>
                            <option>Pending</option>
                            <option>Approved</option>
                            <option>Ready for Assembly</option>
                            <option>Dispatched</option>
                        </select>
                        <select
                            className="py-1.5 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none flex-1 sm:flex-initial"
                            value={priorityFilter}
                            onChange={(e) => setPriorityFilter(e.target.value)}
                        >
                            <option>All Priority</option>
                            <option>Urgent Stack</option>
                            <option>Urgent</option>
                            <option>Mixed</option>
                            <option>Normal</option>
                        </select>
                    </div>
                </div>
            </div>

            <div className="no-print bg-white rounded-xl border border-slate-200/80 overflow-hidden shadow-xs w-full">
                {/* Mobile & Tablet Cards View (xl:hidden) — No horizontal scrolling with sidebar */}
                <div className="block xl:hidden divide-y divide-slate-100">
                    {filteredOrders?.map((order) => {
                        const isOrderDone = ['dispatched', 'ready for assembly'].includes((order.status || '').toLowerCase());
                        const pStyle = isOrderDone ? PRIORITY_STYLES.normal : (PRIORITY_STYLES[order.orderPriority] || PRIORITY_STYLES.normal);
                        const urgentQty = (order.items || [])
                            .filter(i => i.priority === 'urgent')
                            .reduce((a, i) => a + Number(i.qty || 0), 0);
                        const normalQty = (order.items || [])
                            .filter(i => i.priority !== 'urgent')
                            .reduce((a, i) => a + Number(i.qty || 0), 0);

                        return (
                            <div
                                key={order._id}
                                onClick={() => onNavigate('detail', order)}
                                className={`p-3.5 space-y-2 hover:bg-slate-50/70 transition-colors cursor-pointer ${pStyle.row}`}
                            >
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-1.5">
                                        {!isOrderDone && order.orderPriority === 'urgent' && <AlertTriangle className="w-3.5 h-3.5 text-red-500" />}
                                        {!isOrderDone && order.orderPriority === 'mixed' && <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />}
                                        <span className="font-bold text-indigo-600 text-sm">{order.piNo || 'N/A'}</span>
                                        {order.partyCode && (
                                            <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 text-[10px] font-bold rounded">
                                                {order.partyCode}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full uppercase tracking-wider ${STATUS_STYLES[order.status] || 'bg-yellow-100 text-yellow-700'}`}>
                                            {order.status}
                                        </span>
                                        {pStyle.label && (
                                            <span className={`px-1.5 py-0.5 text-[9px] font-black rounded-full uppercase ${pStyle.badge}`}>
                                                {pStyle.label}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="text-xs font-semibold text-slate-800">
                                    {order.name}
                                </div>

                                <div className="text-xs text-slate-600 font-medium truncate">
                                    Products: <span className="text-blue-600 font-semibold">
                                        {(order.items || []).map(i => formatOrderProductName(i)).filter(Boolean).join(', ') || '-'}
                                    </span>
                                </div>

                                <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-50">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        {urgentQty > 0 && (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-50 border border-red-200/80 text-red-700 text-[10px] font-bold rounded-full">
                                                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                                                {urgentQty} Urgent
                                            </span>
                                        )}
                                        {normalQty > 0 && (
                                            <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-[10px] font-medium rounded-full">
                                                {normalQty} Normal
                                            </span>
                                        )}
                                    </div>
                                    <span className="text-[11px] text-slate-400">
                                        {formatDisplayDate(order.date)}
                                    </span>
                                </div>

                                {(canEdit || canDelete) && (
                                    <div
                                        className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100"
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        {canEdit && (
                                            <button
                                                type="button"
                                                onClick={() => onNavigate('form', order)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                                            >
                                                <Edit2 className="w-3 h-3" /> Edit
                                            </button>
                                        )}
                                        {canDelete && (
                                            <button
                                                type="button"
                                                disabled={isDeleting}
                                                onClick={() => onDeleteOrder && onDeleteOrder(order)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-red-600 bg-red-50 hover:bg-red-100 rounded-md disabled:opacity-50 cursor-pointer"
                                            >
                                                <Trash2 className="w-3 h-3" /> Delete
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {filteredOrders?.length === 0 && (
                        <div className="p-8 text-center text-xs text-slate-400">
                            No orders match your filter criteria.
                        </div>
                    )}
                </div>

                {/* Desktop Table View (hidden xl:block) */}
                <div className="hidden xl:block overflow-x-auto w-full">
                    <table className="w-full text-left border-collapse min-w-[780px]">
                    <thead>
                        <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                            <th className="py-3 px-3 w-8"></th>
                            <th className="py-3 px-3.5">PI No.</th>
                            <th className="py-3 px-3">Party Code</th>
                            <th className="py-3 px-3.5">Customer Name</th>
                            <th className="py-3 px-3.5">Products & Sizes</th>
                            <th className="py-3 px-3 text-center">Urgent / Normal</th>
                            <th className="py-3 px-3">Date</th>
                            <th className="py-3 px-4 min-w-[120px]">Status</th>
                            {(canEdit || canDelete) && (
                                <th className="py-3 px-3 text-right w-28">Actions</th>
                            )}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                        {filteredOrders?.map((order) => {
                            const isOrderDone = ['dispatched', 'ready for assembly'].includes((order.status || '').toLowerCase());
                            const pStyle = isOrderDone ? PRIORITY_STYLES.normal : (PRIORITY_STYLES[order.orderPriority] || PRIORITY_STYLES.normal);
                            const urgentQty = (order.items || [])
                                .filter(i => i.priority === 'urgent')
                                .reduce((a, i) => a + Number(i.qty || 0), 0);
                            const normalQty = (order.items || [])
                                .filter(i => i.priority !== 'urgent')
                                .reduce((a, i) => a + Number(i.qty || 0), 0);

                            return (
                                <tr
                                    key={order._id}
                                    onClick={() => onNavigate('detail', order)}
                                    className={`hover:bg-slate-50/80 transition-colors cursor-pointer ${pStyle.row}`}
                                >
                                    <td className="py-3 px-3 text-center">
                                        {!isOrderDone && order.orderPriority === 'urgent' && <AlertTriangle className="w-4 h-4 text-red-500 inline" />}
                                        {!isOrderDone && order.orderPriority === 'mixed' && <AlertTriangle className="w-4 h-4 text-amber-500 inline" />}
                                    </td>
                                    <td className="py-3 px-3.5 font-bold text-indigo-600 whitespace-nowrap">{order.piNo || 'N/A'}</td>
                                    <td className="py-3 px-3 font-semibold text-slate-700 whitespace-nowrap">{order.partyCode || '-'}</td>
                                    <td className="py-3 px-3.5 font-semibold text-slate-800">{order.name}</td>
                                    <td className="py-3 px-3.5 text-slate-600 font-medium">
                                        {(order.items || [])
                                            .map(i => formatOrderProductName(i))
                                            .filter(Boolean)
                                            .join(', ') || '-'}
                                    </td>
                                    <td className="py-3 px-3 text-center whitespace-nowrap">
                                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                            {urgentQty > 0 && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-50 border border-red-200/80 text-red-700 text-[11px] font-bold rounded-full">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                                                    {urgentQty} Urgent
                                                </span>
                                            )}
                                            {normalQty > 0 && (
                                                <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-[11px] font-medium rounded-full">
                                                    {normalQty} Normal
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="py-3 px-3 text-slate-500 whitespace-nowrap">{formatDisplayDate(order.date)}</td>
                                    <td className="py-3 px-4 whitespace-nowrap">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full uppercase tracking-wider ${STATUS_STYLES[order.status] || 'bg-yellow-100 text-yellow-700'}`}>
                                                {order.status}
                                            </span>
                                            {pStyle.label && (
                                                <span className={`px-1.5 py-0.5 text-[9px] font-black rounded-full uppercase tracking-wider ${pStyle.badge}`}>
                                                    {pStyle.label}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    {(canEdit || canDelete) && (
                                        <td
                                            className="py-3 px-3 text-right whitespace-nowrap"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            <div className="inline-flex items-center gap-1.5">
                                                {canEdit && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onNavigate('form', order)}
                                                        title="Edit Order"
                                                        className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                                                    >
                                                        <Edit2 className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                                {canDelete && (
                                                    <button
                                                        type="button"
                                                        disabled={isDeleting}
                                                        onClick={() => onDeleteOrder && onDeleteOrder(order)}
                                                        title="Delete Order"
                                                        className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-md disabled:opacity-50 transition-colors cursor-pointer"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                        {filteredOrders?.length === 0 && (
                            <tr>
                                <td colSpan={(canEdit || canDelete) ? 9 : 8} className="p-12 text-center text-slate-400">
                                    No orders match your filter criteria.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
                </div>
            </div>

            {/* Print-Only Orders Register */}
            <div className="print-only p-4">
                <div className="flex justify-between items-start border-b-2 border-slate-800 pb-3 mb-4">
                    <div>
                        <h1 className="text-xl font-black text-slate-900">Rudra Enterprise — Orders Register (PI List)</h1>
                        <p className="text-xs text-slate-600">
                            Filter: {statusFilter} • {priorityFilter} • Printed on {new Date().toLocaleString('en-IN')}
                        </p>
                    </div>
                    <div className="text-xs font-bold text-slate-800">Total Orders: {filteredOrders?.length || 0}</div>
                </div>
                <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                        <tr className="bg-slate-100 font-bold uppercase text-slate-700">
                            <th className="p-2 border border-slate-300">#</th>
                            <th className="p-2 border border-slate-300">PI No.</th>
                            <th className="p-2 border border-slate-300">Customer & Party</th>
                            <th className="p-2 border border-slate-300">City</th>
                            <th className="p-2 border border-slate-300">Products (Size)</th>
                            <th className="p-2 border border-slate-300 text-right">Total Qty</th>
                            <th className="p-2 border border-slate-300">Date</th>
                            <th className="p-2 border border-slate-300">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {(filteredOrders || []).map((o, idx) => (
                            <tr key={o._id || idx}>
                                <td className="p-2 border border-slate-300">{idx + 1}</td>
                                <td className="p-2 border border-slate-300 font-bold">{o.piNo || '-'}</td>
                                <td className="p-2 border border-slate-300">{o.name}{o.partyCode ? ` (${o.partyCode})` : ''}</td>
                                <td className="p-2 border border-slate-300">{o.city || '-'}</td>
                                <td className="p-2 border border-slate-300">
                                    {(o.items || []).map(i => formatOrderProductName(i)).filter(Boolean).join(', ') || '-'}
                                </td>
                                <td className="p-2 border border-slate-300 text-right font-bold">
                                    {(o.items || []).reduce((s, i) => s + Number(i.qty || 0), 0)}
                                </td>
                                <td className="p-2 border border-slate-300">{formatDisplayDate(o.date)}</td>
                                <td className="p-2 border border-slate-300">{o.status || 'Pending'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
                </>
            )}
        </div>
    );
}

// ==========================================
// 2. DETAIL VIEW (With Urgent Split Banner & Split BOM Breakdown)
// ==========================================
function OrderDetail({ order, onNavigate, onApprove, isApproving, onDeleteOrder, isDeleting = false }) {
    const { showConfirm, showToast } = useFeedback();
    const [showBOM, setShowBOM] = useState(true);
    const { data: bomData, isLoading: isBomLoading } = useCalculateOrderBOM(order);

    if (!order) return null;

    const handleApprove = async () => {
        const isConfirmed = await showConfirm({
            title: 'Approve Order',
            message: 'Are you sure you want to approve this order?',
            type: 'info',
            confirmText: 'Approve'
        });

        if (isConfirmed) {
            try {
                await onApprove({ ...order, status: 'Approved' });
                showToast('Order Approved Successfully', 'success');
                onNavigate('list');
            } catch {
                showToast('Failed to approve order', 'error');
            }
        }
    };

    const inHouseParts = bomData?.inHouseParts || [];
    const afterMarketItems = bomData?.afterMarketItems || [];
    const packagingItems = bomData?.packagingItems || [];
    const shortageItems = bomData?.shortageItems || [];
    const hasShortage = bomData?.hasShortage || false;

    return (
        <div className="space-y-3.5 max-w-6xl mx-auto pb-8">
            {/* Live BOM Stock Warning in Order Detail */}
            {hasShortage && shortageItems.length > 0 && (
                <div className="no-print bg-red-50 border-2 border-red-300 rounded-xl p-4 shadow-sm animate-fade-in">
                    <div className="flex items-start gap-3">
                        <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                        <div className="flex-1">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-red-800 uppercase tracking-wide">
                                    ⚠️ LIVE INVENTORY SHORTAGE WARNING FOR THIS ORDER
                                </span>
                                <span className="px-2 py-0.5 bg-red-200 text-red-900 rounded font-black text-[10px]">
                                    {shortageItems.length} Shortages
                                </span>
                            </div>
                            <p className="text-xs text-red-700 font-medium mt-0.5">
                                Ordered quantities require materials that exceed current inventory stock:
                            </p>
                            <div className="mt-2.5 flex flex-wrap gap-2">
                                {shortageItems.map((sh, idx) => (
                                    <div key={idx} className="bg-white border border-red-200 px-3 py-1.5 rounded-lg text-xs shadow-xs">
                                        <span className="font-bold text-slate-800">{sh.materialName || sh.name}</span>
                                        <div className="text-[11px] text-red-700 font-extrabold mt-0.5">
                                            Short: -{sh.shortfall} {sh.unit || 'Pcs'} (Stock: {sh.availableStock ?? sh.stock ?? 0} / Req: {sh.requiredQuantity ?? sh.reqQty ?? 0})
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-white px-4 py-3 rounded-t-md border-b border-slate-200">
                <div className="flex items-center gap-2 text-sm min-w-0">
                    <button onClick={() => onNavigate('list')} className="text-slate-400 hover:text-slate-600 shrink-0">
                        <ArrowLeft className="w-4 h-4" />
                    </button>
                    <span className="text-slate-400 cursor-pointer shrink-0" onClick={() => onNavigate('list')}>Orders</span>
                    <span className="text-slate-300">›</span>
                    <span className="font-semibold text-slate-800 truncate">{order.piNo}</span>
                </div>

                <div className="no-print flex flex-wrap items-center gap-2">
                    <PermissionGuard module="order" action={ACTIONS.PRINT}>
                        <button
                            onClick={() => window.print()}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-600 text-sm font-medium rounded-sm hover:bg-slate-200"
                        >
                            <Printer className="w-3.5 h-3.5" /> Print
                        </button>
                    </PermissionGuard>

                    <button
                        onClick={() => setShowBOM(!showBOM)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-sm transition-colors ${showBOM ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                            }`}
                    >
                        <Package className="w-3.5 h-3.5" /> {showBOM ? 'Hide Split BOM' : 'View Split BOM'}
                    </button>

                    <PermissionGuard module="order" action={ACTIONS.APPROVE}>
                        {order.status === 'Pending' && (
                            <button
                                onClick={handleApprove}
                                disabled={isApproving}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-100 text-green-700 text-sm font-medium rounded-sm hover:bg-green-200 disabled:opacity-50"
                            >
                                {isApproving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                                {isApproving ? 'Approving...' : 'Approve'}
                            </button>
                        )}
                    </PermissionGuard>

                    <PermissionGuard module="order" action={ACTIONS.EDIT}>
                        <button
                            onClick={() => onNavigate('form', order)}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 text-white text-sm font-medium rounded-sm hover:bg-slate-700"
                        >
                            <Edit2 className="w-3.5 h-3.5" /> Edit
                        </button>
                    </PermissionGuard>

                    <PermissionGuard module="order" action={ACTIONS.DELETE}>
                        <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => onDeleteOrder && onDeleteOrder(order)}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 border border-red-200 text-red-600 text-sm font-medium rounded-sm hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                        >
                            {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                            Delete
                        </button>
                    </PermissionGuard>
                </div>
            </div>

            {order.orderPriority && order.orderPriority !== 'normal' && (
                <div className={`flex items-center gap-3 px-4 py-3 rounded-lg border ${order.orderPriority === 'urgent'
                        ? 'bg-red-50 border-red-200'
                        : 'bg-amber-50 border-amber-200'
                    }`}>
                    <AlertTriangle className={`w-5 h-5 shrink-0 ${order.orderPriority === 'urgent' ? 'text-red-500 animate-pulse' : 'text-amber-500'
                        }`} />
                    <div>
                        <span className={`text-sm font-bold ${order.orderPriority === 'urgent' ? 'text-red-700' : 'text-amber-700'
                            }`}>
                            {order.orderPriority === 'urgent' ? '🔴 URGENT ORDER' : '⚡ PRIORITY SPLIT ORDER (PEHLA MAAL)'}
                        </span>
                        <span className="text-xs text-slate-600 ml-2 font-medium">
                            Urgent Required: {order.items?.filter(i => i.priority === 'urgent').reduce((a, i) => a + Number(i.qty || 0), 0)} Pcs
                            ({order.items?.filter(i => i.priority === 'urgent').length} batch)
                            {order.orderPriority === 'mixed' &&
                                ` • Normal Remaining: ${order.items?.filter(i => i.priority !== 'urgent').reduce((a, i) => a + Number(i.qty || 0), 0)} Pcs`}
                        </span>
                    </div>
                </div>
            )}

            <div className="bg-white rounded-sm border border-slate-200">
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50">
                    <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Order Information</h2>
                </div>
                <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-4">
                    <InfoRow label="Customer Name" value={order.name} />
                    <InfoRow label="Party Code" value={order.partyCode} />
                    <InfoRow label="Order Date" value={formatDisplayDate(order.date)} />
                    <InfoRow label="Brand Name" value={order.brandName} />
                    <InfoRow label="Box Details" value={order.box} />
                    <InfoRow label="City" value={order.city} />
                    <InfoRow label="State" value={order.state} />
                </div>
            </div>

            <div className="bg-white rounded-sm border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50">
                    <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Line Items (Urgent & Multi-Size Batches)</h2>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-white border-b border-slate-200 text-xs font-semibold text-slate-500">
                                <th className="p-3 w-12 text-center">#</th>
                                <th className="p-3 w-24">Priority</th>
                                <th className="p-3">1. Party Item Code</th>
                                <th className="p-3">2. Company (Rudra)</th>
                                <th className="p-3">3. Size</th>
                                <th className="p-3">4. Finish</th>
                                <th className="p-3">5. Pieces / Set</th>
                                <th className="p-3 text-right">6. Qty</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {order.items?.map((item, index) => (
                                <tr key={item._id || item.id || index} className={`hover:bg-slate-50 ${item.priority === 'urgent' ? 'bg-red-50/40 border-l-4 border-red-500' : ''}`}>
                                    <td className="p-3 text-center text-slate-400 text-sm">{index + 1}</td>
                                    <td className="p-3">
                                        {item.priority === 'urgent' ? (
                                            <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[10px] font-bold rounded-full uppercase">🔴 Urgent</span>
                                        ) : (
                                            <span className="px-2 py-0.5 bg-slate-100 text-slate-500 text-[10px] font-semibold rounded-full uppercase">Normal</span>
                                        )}
                                    </td>
                                    <td className="p-3 text-sm font-bold text-slate-800">{item.partyCode || '-'}</td>
                                    <td className="p-3 text-sm font-bold text-indigo-600">
                                        ({item.rudraCode})
                                        {item.bomVersion && (
                                            <span className="ml-1.5 px-1.5 py-0.5 bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold rounded">
                                                BOM v{item.bomVersion}
                                            </span>
                                        )}
                                    </td>
                                    <td className="p-3 text-sm font-bold text-blue-700">{item.size || '-'}</td>
                                    <td className="p-3 text-sm font-semibold text-slate-700">{item.finishing || '-'}</td>
                                    <td className="p-3 text-xs font-bold text-slate-700">{normalizeUnitType(item.unitType)}</td>
                                    <td className="p-3 text-sm font-bold text-slate-800 text-right whitespace-nowrap">
                                        {formatOrderQty(item)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* INVENTORY SHORTAGE WARNING BANNER */}
            {hasShortage && (
                <div className="bg-red-50 border-2 border-red-300 rounded-xl p-4 shadow-sm animate-pulse">
                    <div className="flex items-start gap-3">
                        <AlertTriangle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
                        <div className="flex-1">
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-black text-red-800 uppercase tracking-wide">
                                    ⚠️ CRITICAL INVENTORY SHORTAGE ALERT FOR THIS ORDER
                                </h3>
                                <span className="px-2 py-0.5 bg-red-200 text-red-900 rounded font-black text-xs">
                                    {shortageItems.length} Missing Materials
                                </span>
                            </div>
                            <p className="text-xs text-red-700 font-medium mt-1">
                                This order requires fitting & packaging items that are currently low or out of stock in Inventory:
                            </p>
                            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {shortageItems.map((sh, idx) => (
                                    <div key={idx} className="bg-white/90 border border-red-200 rounded-lg p-2.5 flex items-center justify-between text-xs">
                                        <div>
                                            <span className="font-bold text-slate-800 block">{sh.materialName}</span>
                                            <span className="text-[10px] text-slate-500">{sh.type}</span>
                                        </div>
                                        <div className="text-right">
                                            <span className="text-red-700 font-black block">Short: -{sh.shortfall} {sh.unit}</span>
                                            <span className="text-[10px] text-slate-400">Stock: {sh.availableStock} / Req: {sh.requiredQuantity}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {showBOM && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div className="bg-white rounded-sm border border-blue-200 overflow-hidden shadow-sm">
                        <div className="px-4 py-3 border-b border-blue-100 bg-blue-50 flex items-center gap-2">
                            <Factory className="w-4 h-4 text-blue-600" />
                            <h2 className="text-xs font-bold text-blue-800 uppercase tracking-wider">
                                1. In-House Factory Parts (Process Module)
                            </h2>
                        </div>
                        <div className="p-4">
                            {isBomLoading ? (
                                <div className="flex justify-center p-4"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>
                            ) : inHouseParts.length > 0 ? (
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-slate-50 border-b text-xs font-semibold text-slate-500">
                                            <th className="p-2.5">Field Name (Part)</th>
                                            <th className="p-2.5">Stage</th>
                                            <th className="p-2.5 text-right">Pieces Req.</th>
                                            <th className="p-2.5 text-right">Est. KG</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {inHouseParts.map((part, idx) => (
                                            <tr key={idx}>
                                                <td className="p-2.5 text-sm font-bold text-slate-800">{part.fieldName}</td>
                                                <td className="p-2.5 text-xs text-slate-500">{part.processName}</td>
                                                <td className="p-2.5 text-sm font-bold text-blue-600 text-right">{part.requiredPieces} Pcs</td>
                                                <td className="p-2.5 text-xs font-semibold text-slate-600 text-right">
                                                    {part.totalWeightKg > 0 ? `${part.totalWeightKg} Kg` : '-'}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            ) : (
                                <p className="text-xs text-slate-400 text-center py-4">No In-House parts configured for this Rudra Code.</p>
                            )}
                        </div>
                    </div>

                    <div className="bg-white rounded-sm border border-emerald-200 overflow-hidden shadow-sm">
                        <div className="px-4 py-3 border-b border-emerald-100 bg-emerald-50 flex items-center gap-2">
                            <Package className="w-4 h-4 text-emerald-600" />
                            <h2 className="text-xs font-bold text-emerald-800 uppercase tracking-wider">
                                2. After-Market Requirements (Inventory Module)
                            </h2>
                        </div>
                        <div className="p-4">
                            {isBomLoading ? (
                                <div className="flex justify-center p-4"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>
                            ) : afterMarketItems.length > 0 ? (
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-slate-50 border-b text-xs font-semibold text-slate-500">
                                            <th className="p-2.5">Material</th>
                                            <th className="p-2.5 text-right">Req. Qty</th>
                                            <th className="p-2.5 text-right">In Stock</th>
                                            <th className="p-2.5 text-right">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {afterMarketItems.map((item, idx) => (
                                            <tr key={idx} className={item.shortfall > 0 ? 'bg-red-50/40' : ''}>
                                                <td className="p-2.5">
                                                    <div className="text-sm font-bold text-slate-800">{item.materialName}</div>
                                                    <div className="text-[11px] text-slate-400">{item.materialCode}</div>
                                                </td>
                                                <td className="p-2.5 text-sm font-bold text-indigo-600 text-right">
                                                    {item.requiredQuantity} {item.unit}
                                                </td>
                                                <td className="p-2.5 text-sm font-semibold text-slate-600 text-right">
                                                    {item.availableStock} {item.unit}
                                                </td>
                                                <td className="p-2.5 text-right">
                                                    {item.shortfall > 0 ? (
                                                        <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[10px] font-bold rounded-full">
                                                            Short: {item.shortfall}
                                                        </span>
                                                    ) : (
                                                        <span className="px-2 py-0.5 bg-green-100 text-green-700 text-[10px] font-bold rounded-full">
                                                            In Stock
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            ) : (
                                <p className="text-xs text-slate-400 text-center py-4">No After-Market BOM items found.</p>
                            )}
                        </div>
                    </div>

                    {/* 3. PACKAGING REQUIREMENTS (PAKING) */}
                    <div className="bg-white rounded-sm border border-amber-200 overflow-hidden shadow-sm">
                        <div className="px-4 py-3 border-b border-amber-100 bg-amber-50 flex items-center justify-between">
                            <div className="no-print flex items-center gap-2">
                                <Boxes className="w-4 h-4 text-amber-600" />
                                <h2 className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                                    3. Packaging (Paking - Bags, Boxes, Cartons)
                                </h2>
                            </div>
                            {packagingItems.some(p => p.shortfall > 0) && (
                                <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[10px] font-black rounded">
                                    Low Stock
                                </span>
                            )}
                        </div>
                        <div className="p-4">
                            {isBomLoading ? (
                                <div className="flex justify-center p-4"><Loader2 className="w-6 h-6 animate-spin text-amber-600" /></div>
                            ) : packagingItems.length > 0 ? (
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-slate-50 border-b text-xs font-semibold text-slate-500">
                                            <th className="p-2.5">Packaging</th>
                                            <th className="p-2.5 text-right">Req. Qty</th>
                                            <th className="p-2.5 text-right">In Stock</th>
                                            <th className="p-2.5 text-right">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {packagingItems.map((item, idx) => (
                                            <tr key={idx} className={item.shortfall > 0 ? 'bg-red-50/40' : ''}>
                                                <td className="p-2.5">
                                                    <div className="text-sm font-bold text-slate-800">{item.materialName}</div>
                                                    <div className="text-[11px] text-slate-400">{item.materialCode}</div>
                                                </td>
                                                <td className="p-2.5 text-sm font-bold text-amber-700 text-right">
                                                    {item.requiredQuantity} {item.unit}
                                                </td>
                                                <td className="p-2.5 text-sm font-semibold text-slate-600 text-right">
                                                    {item.availableStock} {item.unit}
                                                </td>
                                                <td className="p-2.5 text-right">
                                                    {item.shortfall > 0 ? (
                                                        <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[10px] font-bold rounded-full">
                                                            Short: {item.shortfall}
                                                        </span>
                                                    ) : (
                                                        <span className="px-2 py-0.5 bg-green-100 text-green-700 text-[10px] font-bold rounded-full">
                                                            In Stock
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            ) : (
                                <p className="text-xs text-slate-400 text-center py-4">No Packaging requirements configured.</p>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

const InfoRow = ({ label, value }) => (
    <div className="flex py-2 border-b border-slate-50 last:border-0">
        <div className="w-1/3 text-sm font-medium text-slate-400">{label}</div>
        <div className="w-2/3 text-sm font-semibold text-slate-800">{value || '-'}</div>
    </div>
);

// ==========================================
// 3. FORM VIEW (With 1-Click Urgent Split & + Size Variant Duplicator)
// ==========================================
const INITIAL_ITEM = { id: '', partyCode: '', rudraCode: '', bomId: '', bomVersion: '', unitType: 'Set', finishing: '', size: '', qty: '', leftQty: '', rightQty: '', priority: 'normal' };
const generateRowId = () => Math.random().toString(36).substring(2, 10);

function OrderForm({ order, orders = [], onNavigate, onSave }) {
    const isEditing = !!order;
    const { data: allParties = [] } = useCustomerList();
    const customers = useMemo(
        () => allParties.filter((c) => !c.group || String(c.group).toLowerCase().trim() === 'sundry_debtors'),
        [allParties]
    );
    const createCustomerMutation = useCreateCustomer();
    const { data: boms = [] } = useBOMs();
    const saveBomMutation = useSaveBOM();
    const { data: inventory = [] } = useInventory();
    const quickAddInventoryMutation = useQuickAddInventoryItem();
    const { showToast } = useFeedback();

    const todayIso = getIstTodayIso();
    const tomorrowIso = getIstNextDayIso();

    const getSafeInputDate = (dateString) => {
        const parsed = toIsoDateStr(dateString);
        return parsed || todayIso;
    };

    const [formData, setFormData] = useState(
        order
            ? {
                ...order,
                piNo: order.piNo || '',
                name: order.name || '',
                partyCode: order.partyCode || '',
                date: getSafeInputDate(order.date),
                brandName: order.brandName || '',
                box: order.box || '',
                city: order.city || '',
                state: order.state || '',
                remarks: order.remarks || '',
                orderPriority: order.orderPriority || 'normal',
                items:
                    Array.isArray(order.items) && order.items.length > 0
                        ? order.items
                        : [{ ...INITIAL_ITEM, id: generateRowId() }]
            }
            : {
                _id: '',
                piNo: '',
                name: '',
                partyCode: '',
                date: todayIso,
                brandName: '',
                box: '',
                city: '',
                state: '',
                remarks: '',
                orderPriority: 'normal',
                items: [{ ...INITIAL_ITEM, id: generateRowId() }]
            }
    );

    // Urgent Split Modal State (e.g., Split 150 pcs into 20 Urgent + 130 Normal)
    const [splitModal, setSplitModal] = useState({
        open: false,
        rowId: null,
        totalQty: 0,
        urgentQty: ''
    });

    const [showCustomerModal, setShowCustomerModal] = useState(false);
    const [isQuickCodeManual, setIsQuickCodeManual] = useState(false);
    const [newCustomer, setNewCustomer] = useState({
        partyCode: '',
        firmName: '',
        brandName: '',
        defaultBox: '',
        mobileNo: '',
        city: '',
        state: 'Gujarat',
        group: 'sundry_debtors'
    });

    const openQuickCustomerModal = () => {
        const currentCode = (formData.partyCode || '').trim().toUpperCase();
        const codeBelongsToExisting = currentCode && customers.some(
            c => (c.partyCode || '').trim().toUpperCase() === currentCode
        );
        const seedFirm = codeBelongsToExisting ? '' : (formData.name || '');
        const seedCity = codeBelongsToExisting ? '' : (formData.city || '');
        const seedState = codeBelongsToExisting ? 'Gujarat' : (formData.state || 'Gujarat');
        const seedBrand = codeBelongsToExisting ? '' : (formData.brandName || '');
        const seedBox = codeBelongsToExisting ? '' : (formData.box || '');
        const manualCode = codeBelongsToExisting ? '' : currentCode;

        setIsQuickCodeManual(Boolean(manualCode));
        setNewCustomer({
            partyCode: manualCode || generatePartyCode({ firmName: seedFirm, city: seedCity, existingCustomers: customers }),
            firmName: seedFirm,
            brandName: seedBrand,
            defaultBox: seedBox,
            mobileNo: '',
            city: seedCity,
            state: seedState,
            group: 'sundry_debtors'
        });
        setShowCustomerModal(true);
    };

    const [productModal, setProductModal] = useState({
        open: false,
        rowId: null,
        rudraCode: '',
        name: '',
        size: '',
        finishing: ''
    });

    // Inline BOM In-House Factory Parts drafts per order row (keyed by rowId)
    const [bomDrafts, setBomDrafts] = useState({});
    // Track rows where user explicitly collapsed the inline BOM editor (auto-expanded by default)
    const [collapsedBomRows, setCollapsedBomRows] = useState({});
    const [savingBomRowId, setSavingBomRowId] = useState(null);

    const resolveBestBomForRow = (rudraCode, partyCode, partyName, itemPartyCode, bomList = boms) => {
        const cleanCode = String(rudraCode || '').trim().toUpperCase();
        if (!cleanCode) return null;
        const { bom: matched } = findBomWithPartyMatch(bomList, {
            rudraCode: cleanCode,
            partyCode,
            partyName,
            partyItemCode: itemPartyCode
        });
        return matched || getBomsForCode(bomList, cleanCode)[0] || null;
    };

    const cloneInHousePartsForDraft = (sourceBom) => {
        if (sourceBom?.inHouseParts?.length > 0) {
            return sourceBom.inHouseParts.map((pt) => {
                const matchedInv = resolveInventoryOptionForPart(inventory, pt);
                return {
                    id: generateRowId(),
                    fieldName: String(pt.fieldName || '').trim(),
                    sizeDetails: String(pt.sizeDetails ?? matchedInv?.sub?.details ?? '').trim(),
                    partCode: pt.partCode || matchedInv?.sub?.itemCode || '',
                    inventoryGroupId: pt.inventoryGroupId || matchedInv?.group?._id || '',
                    inventorySubItemId: pt.inventorySubItemId || matchedInv?.sub?._id || '',
                    qtyInPieces: pt.qtyInPieces === 0 ? '' : (pt.qtyInPieces ?? ''),
                    weightPerPcGrams: pt.weightPerPcGrams === 0 ? '' : (pt.weightPerPcGrams ?? ''),
                    processName: pt.processName || ''
                };
            });
        }
        return [
            {
                id: generateRowId(),
                fieldName: '',
                sizeDetails: '',
                partCode: '',
                inventoryGroupId: '',
                inventorySubItemId: '',
                qtyInPieces: '',
                weightPerPcGrams: '',
                processName: ''
            }
        ];
    };

    const getRowBomContext = (item) => {
        const rowId = item._id || item.id;
        const cleanCode = String(item.rudraCode || '').trim().toUpperCase();
        const versions = cleanCode ? getBomsForCode(boms, cleanCode) : [];
        const sourceBom =
            (item.bomId && versions.find((b) => String(b._id) === String(item.bomId))) ||
            (cleanCode ? resolveBestBomForRow(cleanCode, formData.partyCode, formData.name, item.partyCode) : null) ||
            null;
        const isRepeatOrderForParty = cleanCode
            ? hasPartyOrderedCode(orders, {
                  partyCode: formData.partyCode,
                  partyName: formData.name,
                  rudraCode: cleanCode,
                  excludeOrderId: order?._id
              })
            : false;
        const isEditable = !isRepeatOrderForParty;
        const draft = isEditable ? bomDrafts[rowId] : null;
        const parts = draft?.parts || cloneInHousePartsForDraft(sourceBom);
        const hasDraft = Boolean(draft);
        const partsChanged = isEditable
            ? sourceBom
                ? hasDraft && didInHousePartsChange(sourceBom.inHouseParts, parts)
                : hasDraft && parts.some((p) => String(p.fieldName || '').trim() !== '')
            : false;
        const nextVersion = sourceBom ? computeNextBomVersion(versions) : '1.0';
        const isCollapsed = Boolean(collapsedBomRows[rowId]);
        return {
            rowId,
            cleanCode,
            versions,
            sourceBom,
            parts,
            hasDraft,
            partsChanged,
            nextVersion,
            isCollapsed,
            isRepeatOrderForParty,
            isEditable
        };
    };

    const handleInlineBomInventorySelect = (item, pIdx, selectedSubId) => {
        let foundSub = null;
        let foundGrp = null;
        if (selectedSubId && selectedSubId !== '__legacy__') {
            for (const grp of inventory || []) {
                const sub = (grp?.subItems || []).find((s) => String(s._id || s.id) === String(selectedSubId));
                if (sub) {
                    foundSub = sub;
                    foundGrp = grp;
                    break;
                }
            }
        }
        ensureRowDraftAndUpdate(item, (prevParts) =>
            prevParts.map((r, i) => {
                if (i !== pIdx) return r;
                if (!selectedSubId) {
                    return { ...r, inventorySubItemId: '', inventoryGroupId: '', fieldName: '', sizeDetails: '', partCode: '' };
                }
                if (!foundSub) return r;
                const nextWt =
                    r.weightPerPcGrams && Number(r.weightPerPcGrams) > 0
                        ? r.weightPerPcGrams
                        : Number(foundSub.weightPer1000) > 0
                        ? Number(foundSub.weightPer1000)
                        : '';
                return {
                    ...r,
                    inventorySubItemId: foundSub._id || foundSub.id,
                    inventoryGroupId: foundGrp?._id || '',
                    fieldName: foundSub.name || '',
                    sizeDetails: foundSub.details || '',
                    partCode: foundSub.itemCode || '',
                    weightPerPcGrams: nextWt
                };
            })
        );
    };

    const toggleBomRowExpanded = (rowId) => {
        setCollapsedBomRows((p) => ({ ...p, [rowId]: !p[rowId] }));
    };

    const ensureRowDraftAndUpdate = (item, updater) => {
        const ctx = getRowBomContext(item);
        setBomDrafts((prev) => {
            const baseParts = prev[ctx.rowId]?.parts || cloneInHousePartsForDraft(ctx.sourceBom);
            const nextParts = updater(baseParts);
            return {
                ...prev,
                [ctx.rowId]: {
                    sourceBomId: ctx.sourceBom?._id || '',
                    parts: nextParts
                }
            };
        });
    };

    const resetRowBomDraft = (rowId) => {
        setBomDrafts((prev) => {
            const next = { ...prev };
            delete next[rowId];
            return next;
        });
    };

    const saveBomVersionForOrderRow = async (item, { silentSuccess = false } = {}) => {
        const ctx = getRowBomContext(item);
        if (!ctx.cleanCode) {
            throw new Error('Enter 2. Company (Rudra) code first');
        }
        const cleanParts = (ctx.parts || [])
            .filter((p) => String(p.fieldName || '').trim() !== '')
            .map((p) => ({
                fieldName: String(p.fieldName).trim(),
                sizeDetails: String(p.sizeDetails || '').trim(),
                partCode: String(p.partCode || '').trim(),
                ...(p.inventoryGroupId ? { inventoryGroupId: p.inventoryGroupId } : {}),
                ...(p.inventorySubItemId ? { inventorySubItemId: p.inventorySubItemId } : {}),
                qtyInPieces: Number(p.qtyInPieces) || 1,
                weightPerPcGrams: Number(p.weightPerPcGrams) || 0,
                processName: String(p.processName || '').trim()
            }));
        if (cleanParts.length === 0) {
            throw new Error(`Add at least one In-House Factory Part (Field Name) for ${ctx.cleanCode}`);
        }

        const matchedCustomer = customers.find(
            (c) =>
                (formData.partyCode && c.partyCode?.toUpperCase() === formData.partyCode.toUpperCase()) ||
                (formData.name && c.firmName?.toLowerCase() === formData.name.toLowerCase())
        );
        const orderPartyName = matchedCustomer?.firmName || formData.name || '';
        const orderPartyCode = String(formData.partyCode || matchedCustomer?.partyCode || '').trim().toUpperCase();
        const orderItemPartyCode = String(item.partyCode || '').trim().toUpperCase();
        const partyMapping =
            orderPartyName || orderPartyCode || orderItemPartyCode
                ? [
                      {
                          partyId: matchedCustomer?._id || '',
                          partyName: orderPartyName,
                          partyCode: orderPartyCode,
                          partyItemCode: orderItemPartyCode
                      }
                  ]
                : [];

        const src = ctx.sourceBom;
        setSavingBomRowId(ctx.rowId);
        try {
            const savedBom = await saveBomMutation.mutateAsync({
                ...(src ? { _versionSourceId: src._id, saveAsNewVersion: true } : {}),
                finishedItemCode: src ? src.finishedItemCode : ctx.cleanCode,
                productName: src ? (src.productName || ctx.cleanCode) : ctx.cleanCode,
                defaultSize: src ? (src.defaultSize || '') : (item.size || ''),
                defaultFinishing: src ? (src.defaultFinishing || '') : (item.finishing || ''),
                version: ctx.nextVersion,
                isActive: true,
                partyId: partyMapping[0]?.partyId || '',
                partyName: partyMapping[0]?.partyName || '',
                partyCode: partyMapping[0]?.partyCode || '',
                partyItemCode: partyMapping[0]?.partyItemCode || '',
                partyMappings: partyMapping,
                inHouseParts: cleanParts,
                components: src?.components || [],
                packaging: src?.packaging || []
            });
            const created = savedBom?.data || savedBom;
            const newId = created?._id ? String(created._id) : '';
            const newVer = created?.version || ctx.nextVersion;
            if (newId) {
                setFormData((p) => ({
                    ...p,
                    items: p.items.map((it) =>
                        (it._id || it.id) === ctx.rowId ? { ...it, bomId: newId, bomVersion: newVer } : it
                    )
                }));
            }
            resetRowBomDraft(ctx.rowId);
            if (!silentSuccess) {
                showToast(
                    src
                        ? `Created BOM v${newVer} (v${src.version || '1.0'} kept safe) & linked to row!`
                        : `Created BOM v${newVer} & linked to row!`,
                    'success'
                );
            }
            return {
                bomId: newId,
                bomVersion: newVer,
                previousVersion: src?.version || null,
                createdNew: Boolean(created?._id)
            };
        } finally {
            setSavingBomRowId(null);
        }
    };

    const handleSaveInlineBomClick = async (item) => {
        try {
            await saveBomVersionForOrderRow(item);
        } catch (err) {
            showToast(err.message || 'Failed to save BOM version', 'error');
        }
    };

    const renderInlineBomEditor = (item) => {
        const ctx = getRowBomContext(item);
        if (!ctx.cleanCode) return null;
        const isSavingThisRow = savingBomRowId === ctx.rowId;
        const partyLabel = [formData.partyCode?.toUpperCase(), formData.name].filter(Boolean).join(' • ') || 'Order Customer';
        const inventoryGroupsWithItems = (inventory || []).filter((g) => (g.subItems || []).length > 0);

        return (
            <div className={`${ctx.isEditable ? 'bg-indigo-50/55 border-indigo-200' : 'bg-slate-50 border-slate-300'} border rounded-lg p-3 space-y-2.5 text-xs`}>
                {/* Header: BOM Version + Locked Base Fields + Customer / Mode Badge */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-white text-[10px] font-black rounded ${ctx.isEditable ? 'bg-indigo-700' : 'bg-slate-700'}`}>
                            <Boxes className="w-3 h-3" /> BOM • {ctx.cleanCode}
                        </span>

                        {ctx.isEditable ? (
                            ctx.versions.length > 0 ? (
                                <select
                                    value={item.bomId || ctx.sourceBom?._id || ''}
                                    onChange={(e) => handleItemChange(ctx.rowId, 'bomId', e.target.value)}
                                    className="px-2 py-1 text-[11px] font-bold text-slate-900 bg-white border border-indigo-300 rounded outline-none cursor-pointer"
                                >
                                    {ctx.versions.map((v) => (
                                        <option key={v._id} value={v._id}>
                                            {formatBomOptionLabel(v)}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <span className="px-2 py-0.5 bg-blue-100 border border-blue-200 text-blue-800 text-[10px] font-bold rounded">
                                    No BOM yet — pick Inventory items below to create v1.0
                                </span>
                            )
                        ) : ctx.sourceBom ? (
                            <span className="px-2 py-0.5 bg-white border border-slate-300 text-slate-800 text-[11px] font-bold rounded">
                                {formatBomOptionLabel(ctx.sourceBom)}
                            </span>
                        ) : (
                            <span className="px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold rounded">
                                No BOM linked for {ctx.cleanCode}
                            </span>
                        )}

                        {ctx.sourceBom && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-slate-600">
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-white border border-slate-300 rounded">
                                    <Lock className="w-2.5 h-2.5 text-indigo-600" /> {ctx.sourceBom.finishedItemCode}
                                </span>
                                {ctx.sourceBom.productName && (
                                    <span className="px-1.5 py-0.5 bg-white border border-slate-300 rounded">
                                        {ctx.sourceBom.productName}
                                    </span>
                                )}
                                {ctx.sourceBom.defaultSize && (
                                    <span className="px-1.5 py-0.5 bg-white border border-slate-300 rounded">
                                        Size: {ctx.sourceBom.defaultSize}
                                    </span>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 bg-teal-50 border border-teal-200 text-teal-800 text-[10px] font-bold rounded">
                            {partyLabel}{item.partyCode ? ` • Item: ${item.partyCode.toUpperCase()}` : ''}
                        </span>
                        {ctx.isEditable ? (
                            ctx.partsChanged ? (
                                <span className="px-2 py-0.5 bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-black rounded">
                                    Modified → Will create v{ctx.nextVersion} {ctx.sourceBom ? `(v${ctx.sourceBom.version || '1.0'} safe)` : ''}
                                </span>
                            ) : (
                                <span className="px-2 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold rounded">
                                    1st Order • Editable
                                </span>
                            )
                        ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-200 border border-slate-300 text-slate-700 text-[10px] font-black rounded">
                                <Lock className="w-2.5 h-2.5" /> Preview Only (Repeat Party Order)
                            </span>
                        )}
                    </div>
                </div>

                {/* REPEAT ORDER: STRICT READ-ONLY PREVIEW */}
                {!ctx.isEditable ? (
                    <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                        <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-700 uppercase">
                                1. In-House Factory Parts — Read-Only Preview
                            </span>
                            <a
                                href="/BOM"
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-indigo-50 border border-slate-300 text-indigo-700 rounded text-[10px] font-bold"
                            >
                                Change in BOM Module →
                            </a>
                        </div>
                        <div className="p-2.5 overflow-x-auto">
                            {ctx.sourceBom?.inHouseParts?.length > 0 ? (
                                <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                                            <th className="py-1.5 pr-2">Field Name (Particulars)</th>
                                            <th className="py-1.5 px-2">Size / Details</th>
                                            <th className="py-1.5 px-2 text-center w-20">Qty Pcs</th>
                                            <th className="py-1.5 px-2 text-center w-20">Wt (g)</th>
                                            <th className="py-1.5 px-2 w-28">Process</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {ctx.sourceBom.inHouseParts.map((pt, pIdx) => {
                                            const matchedInv = resolveInventoryOptionForPart(inventory, pt);
                                            const displaySize = String(pt.sizeDetails || matchedInv?.sub?.details || '').trim();
                                            return (
                                                <tr key={pt._id || pIdx}>
                                                    <td className="py-1.5 pr-2 font-bold text-slate-900">
                                                        {String(pt.fieldName || '').trim() || '-'}
                                                    </td>
                                                    <td className="py-1.5 px-2 font-medium text-slate-600">
                                                        {displaySize || '-'}
                                                    </td>
                                                    <td className="py-1.5 px-2 text-center font-bold text-indigo-700">
                                                        {pt.qtyInPieces || 1}
                                                    </td>
                                                    <td className="py-1.5 px-2 text-center text-slate-700">
                                                        {Number(pt.weightPerPcGrams) > 0 ? pt.weightPerPcGrams : '-'}
                                                    </td>
                                                    <td className="py-1.5 px-2 text-slate-600">
                                                        {pt.processName || '-'}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            ) : (
                                <div className="py-3 text-center text-[11px] font-semibold text-slate-500">
                                    No In-House Factory Parts configured yet. Update it manually in the BOM module.
                                </div>
                            )}
                        </div>
                        <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 text-[10px] text-slate-500 flex flex-wrap justify-between gap-1">
                            <span>Is party ka {ctx.cleanCode} ka order pehle aa chuka hai — yahan add/edit/delete locked hai. Changes sirf BOM module se karein.</span>
                            {ctx.sourceBom && (
                                <span className="font-semibold text-slate-600">
                                    Fitting Kit ({ctx.sourceBom.components?.length || 0}) &amp; Packaging ({ctx.sourceBom.packaging?.length || 0})
                                </span>
                            )}
                        </div>
                    </div>
                ) : (
                    /* FIRST ORDER FOR THIS PARTY + RUDRA CODE: EDITABLE WITH INVENTORY DROPDOWN */
                    <div className="bg-white border border-blue-200 rounded-md overflow-hidden">
                        <div className="px-3 py-1.5 bg-blue-50/90 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-blue-900 uppercase">
                                1. In-House Factory Parts (Select Particulars from Inventory)
                            </span>
                            <div className="flex items-center gap-1.5">
                                {ctx.hasDraft && (
                                    <button
                                        type="button"
                                        onClick={() => resetRowBomDraft(ctx.rowId)}
                                        className="inline-flex items-center gap-1 px-2 py-1 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded text-[10px] font-bold cursor-pointer"
                                    >
                                        <RotateCcw className="w-3 h-3" /> Reset
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() =>
                                        ensureRowDraftAndUpdate(item, (prevParts) => [
                                            ...prevParts,
                                            {
                                                id: generateRowId(),
                                                fieldName: '',
                                                sizeDetails: '',
                                                partCode: '',
                                                inventoryGroupId: '',
                                                inventorySubItemId: '',
                                                qtyInPieces: '',
                                                weightPerPcGrams: '',
                                                processName: ''
                                            }
                                        ])
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[10px] font-bold cursor-pointer"
                                >
                                    <Plus className="w-3 h-3" /> Add Field Name
                                </button>
                                {ctx.partsChanged && (
                                    <button
                                        type="button"
                                        disabled={isSavingThisRow || saveBomMutation.isPending}
                                        onClick={() => handleSaveInlineBomClick(item)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-bold disabled:opacity-50 cursor-pointer"
                                    >
                                        {isSavingThisRow ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                                        Save v{ctx.nextVersion} Now
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="p-2.5 space-y-1.5">
                            <div className="hidden sm:grid grid-cols-12 gap-2 px-1 text-[10px] font-bold text-slate-500 uppercase">
                                <div className="col-span-4">Field Name (Inventory Particulars) *</div>
                                <div className="col-span-2">Size / Details</div>
                                <div className="col-span-1 text-center">Qty</div>
                                <div className="col-span-2 text-center">Wt (g)</div>
                                <div className="col-span-2">Process</div>
                                <div className="col-span-1 text-center">Del</div>
                            </div>

                            {ctx.parts.length === 0 ? (
                                <div className="py-3 text-center text-[11px] font-semibold text-amber-700 bg-amber-50/70 border border-dashed border-amber-300 rounded">
                                    All parts removed — click <strong>&ldquo;+ Add Field Name&rdquo;</strong> to select Inventory items for this customer.
                                </div>
                            ) : (
                                ctx.parts.map((pt, pIdx) => {
                                    const matchedInv = resolveInventoryOptionForPart(inventory, pt);
                                    const selectVal = matchedInv
                                        ? String(matchedInv.sub._id || matchedInv.sub.id)
                                        : pt.fieldName
                                        ? '__legacy__'
                                        : '';
                                    return (
                                        <div key={pt.id || pIdx} className="grid grid-cols-12 gap-1.5 sm:gap-2 items-center">
                                            <select
                                                value={selectVal}
                                                onChange={(e) => handleInlineBomInventorySelect(item, pIdx, e.target.value)}
                                                className="col-span-12 sm:col-span-4 px-2 py-1.5 text-xs font-bold text-slate-900 bg-white border border-slate-200 focus:border-indigo-400 rounded outline-none cursor-pointer"
                                            >
                                                <option value="">-- Select Inventory Item --</option>
                                                {selectVal === '__legacy__' && (
                                                    <option value="__legacy__">
                                                        {pt.fieldName} (Not in Inventory)
                                                    </option>
                                                )}
                                                {inventoryGroupsWithItems.map((g) => (
                                                    <optgroup key={g._id || g.groupId} label={g.groupName}>
                                                        {(g.subItems || []).map((sub) => (
                                                            <option key={sub._id || sub.id} value={String(sub._id || sub.id)}>
                                                                {sub.name}{sub.details ? ` — ${sub.details}` : ''}
                                                            </option>
                                                        ))}
                                                    </optgroup>
                                                ))}
                                            </select>
                                            <input
                                                type="text"
                                                placeholder="Size / Details"
                                                value={pt.sizeDetails ?? matchedInv?.sub?.details ?? ''}
                                                onChange={(e) =>
                                                    ensureRowDraftAndUpdate(item, (prevParts) =>
                                                        prevParts.map((r, i) => (i === pIdx ? { ...r, sizeDetails: e.target.value } : r))
                                                    )
                                                }
                                                className="col-span-12 sm:col-span-2 px-2 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 focus:border-indigo-400 rounded outline-none"
                                            />
                                            <input
                                                type="number"
                                                min="1"
                                                placeholder="1"
                                                value={pt.qtyInPieces === 0 || pt.qtyInPieces === '' || pt.qtyInPieces === undefined ? '' : pt.qtyInPieces}
                                                onChange={(e) =>
                                                    ensureRowDraftAndUpdate(item, (prevParts) =>
                                                        prevParts.map((r, i) =>
                                                            i === pIdx
                                                                ? { ...r, qtyInPieces: e.target.value === '' ? '' : Number(e.target.value) }
                                                                : r
                                                        )
                                                    )
                                                }
                                                className="col-span-4 sm:col-span-1 px-1.5 py-1.5 text-xs font-bold text-center text-indigo-700 border border-slate-200 focus:border-indigo-400 rounded outline-none"
                                            />
                                            <input
                                                type="number"
                                                min="0"
                                                placeholder="Wt (g)"
                                                value={pt.weightPerPcGrams === 0 || pt.weightPerPcGrams === '' || pt.weightPerPcGrams === undefined ? '' : pt.weightPerPcGrams}
                                                onChange={(e) =>
                                                    ensureRowDraftAndUpdate(item, (prevParts) =>
                                                        prevParts.map((r, i) =>
                                                            i === pIdx
                                                                ? { ...r, weightPerPcGrams: e.target.value === '' ? '' : Number(e.target.value) }
                                                                : r
                                                        )
                                                    )
                                                }
                                                className="col-span-3 sm:col-span-2 px-2 py-1.5 text-xs font-semibold text-center border border-slate-200 focus:border-indigo-400 rounded outline-none"
                                            />
                                            <input
                                                type="text"
                                                placeholder="Process"
                                                value={pt.processName || ''}
                                                onChange={(e) =>
                                                    ensureRowDraftAndUpdate(item, (prevParts) =>
                                                        prevParts.map((r, i) => (i === pIdx ? { ...r, processName: e.target.value } : r))
                                                    )
                                                }
                                                className="col-span-4 sm:col-span-2 px-2 py-1.5 text-xs border border-slate-200 focus:border-indigo-400 rounded outline-none"
                                            />
                                            <button
                                                type="button"
                                                title="Delete this part row"
                                                onClick={() =>
                                                    ensureRowDraftAndUpdate(item, (prevParts) => prevParts.filter((_, i) => i !== pIdx))
                                                }
                                                className="col-span-1 flex justify-center p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    );
                                })
                            )}
                            {inventoryGroupsWithItems.length === 0 && (
                                <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 font-semibold">
                                    Inventory abhi empty hai — pehle Inventory me items add karein taaki Field Name dropdown me dikhein.
                                </div>
                            )}
                        </div>

                        <div className="px-3 py-1 bg-slate-50 border-t border-slate-100 text-[10px] text-slate-500 flex flex-wrap justify-between gap-1">
                            <span>
                                {ctx.sourceBom
                                    ? `1st order for this party & product — editing creates BOM v${ctx.nextVersion} automatically (v${ctx.sourceBom.version || '1.0'} stays untouched).`
                                    : 'Pick Inventory items and click Save v1.0 Now or Save/Create Order.'}
                            </span>
                            {ctx.sourceBom && (
                                <span className="font-semibold text-slate-600">
                                    Fitting Kit ({ctx.sourceBom.components?.length || 0}) &amp; Packaging ({ctx.sourceBom.packaging?.length || 0}) auto-copied
                                </span>
                            )}
                        </div>
                    </div>
                )}
            </div>
        );
    };

    const productSuggestions = useMemo(() => {
        const map = new Map();
        boms.forEach(b => {
            map.set(b.finishedItemCode.toUpperCase(), {
                code: b.finishedItemCode.toUpperCase(),
                name: b.productName || 'BOM Recipe',
                size: b.defaultSize || '',
                finishing: b.defaultFinishing || '',
                hsnSac: b.hsnSac || ''
            });
        });
        inventory.forEach(g => {
            (g.subItems || []).forEach(sub => {
                if (sub.itemCode && !map.has(sub.itemCode.toUpperCase())) {
                    map.set(sub.itemCode.toUpperCase(), {
                        code: sub.itemCode.toUpperCase(),
                        name: sub.name,
                        size: sub.details || '',
                        finishing: '',
                        hsnSac: ''
                    });
                }
            });
        });
        return Array.from(map.values());
    }, [boms, inventory]);

    const partyItemSuggestions = useMemo(() => {
        return collectClientItemSuggestions({
            boms,
            orders,
            partyCode: formData.partyCode,
            partyName: formData.name
        });
    }, [boms, orders, formData.partyCode, formData.name]);

    // Lookup BOM + past item mapping for this client so Party Code (header) and Party Item Code (row) stay distinct yet smart-synced
    const findPastItemMapping = (clientCode, clientName, { rudraCode, itemPartyCode } = {}) => {
        return findClientProductMapping({
            boms,
            orders,
            partyCode: clientCode,
            partyName: clientName,
            rudraCode,
            partyItemCode: itemPartyCode
        });
    };

    const handleSelectCustomer = (value, byField = 'partyCode') => {
        const match = customers.find(c =>
            byField === 'partyCode'
                ? c.partyCode?.toLowerCase() === value.toLowerCase()
                : c.firmName?.toLowerCase() === value.toLowerCase()
        );

        setFormData(prev => {
            const nextCode = match
                ? (match.partyCode || prev.partyCode || '').trim().toUpperCase()
                : (byField === 'partyCode' ? value.toUpperCase() : prev.partyCode || '');
            const nextName = match ? (match.firmName || prev.name) : (byField !== 'partyCode' ? value : prev.name);

            const syncedItems = (prev.items || []).map(item => {
                if (!item.rudraCode) return item;
                const currentItemParty = (item.partyCode || '').trim().toUpperCase();
                const prevAutoMapped = currentItemParty
                    ? findPastItemMapping(prev.partyCode, prev.name, { rudraCode: item.rudraCode })?.partyCode?.toUpperCase() || ''
                    : '';
                // Auto-sync when item code is blank OR matches the previous customer's auto-filled mapping
                let nextItem = item;
                if (!currentItemParty || (prevAutoMapped && currentItemParty === prevAutoMapped)) {
                    const past = findPastItemMapping(nextCode, nextName, { rudraCode: item.rudraCode });
                    nextItem = { ...nextItem, partyCode: past?.partyCode ? past.partyCode.toUpperCase() : '' };
                }
                const bestBom = resolveBestBomForRow(nextItem.rudraCode, nextCode, nextName, nextItem.partyCode);
                if (bestBom) {
                    nextItem = { ...nextItem, bomId: String(bestBom._id), bomVersion: bestBom.version || '1.0' };
                }
                return nextItem;
            });

            if (match) {
                const matchedState = match.state
                    ? ALL_INDIA_STATES_AND_UTS.find(
                          (s) => s.toLowerCase() === String(match.state).trim().toLowerCase()
                      ) || String(match.state).trim()
                    : '';
                return {
                    ...prev,
                    partyCode: nextCode,
                    name: nextName,
                    brandName: match.brandName || prev.brandName,
                    box: match.defaultBox || prev.box,
                    city: match.city || prev.city,
                    state: matchedState || prev.state,
                    items: syncedItems
                };
            }

            return {
                ...prev,
                [byField === 'partyCode' ? 'partyCode' : 'name']:
                    byField === 'partyCode' ? nextCode : value,
                items: byField === 'partyCode' ? syncedItems : prev.items
            };
        });
    };

    const handleItemChange = (id, field, value) => {
        setFormData(prev => {
            const headerCodeUpper = (prev.partyCode || '').trim().toUpperCase();

            const nextItems = prev.items.map(item => {
                if ((item._id || item.id) !== id) return item;
                const oldItemParty = (item.partyCode || '').trim().toUpperCase();
                const updated = { ...item, [field]: value };

                if (field === 'partyCode') {
                    // Party Item Code stays strictly independent from header Party Code (Client Code)
                    const cleanItemParty = value.toUpperCase();
                    updated.partyCode = cleanItemParty;
                    // Reverse-sync Rudra Code/Size/Finish from this client's past order history when blank
                    if (cleanItemParty && !updated.rudraCode) {
                        const pastByItem = findPastItemMapping(headerCodeUpper, prev.name, {
                            itemPartyCode: cleanItemParty
                        });
                        if (pastByItem?.rudraCode) {
                            updated.rudraCode = pastByItem.rudraCode.toUpperCase();
                            if (!updated.size && pastByItem.size) updated.size = pastByItem.size;
                            if (!updated.finishing && pastByItem.finishing) updated.finishing = pastByItem.finishing;
                            const bestBom = resolveBestBomForRow(updated.rudraCode, headerCodeUpper, prev.name, cleanItemParty);
                            updated.bomId = bestBom?._id ? String(bestBom._id) : '';
                            updated.bomVersion = bestBom?.version || '';
                        }
                    }
                }

                if (field === 'rudraCode') {
                    const cleanCode = value.toUpperCase();
                    updated.rudraCode = cleanCode;
                    const spec = productSuggestions.find(p => p.code === cleanCode);
                    const pastByRudra = findPastItemMapping(headerCodeUpper, prev.name, {
                        rudraCode: cleanCode
                    });
                    if (!updated.size && (pastByRudra?.size || spec?.size)) updated.size = pastByRudra?.size || spec.size;
                    if (!updated.finishing && (pastByRudra?.finishing || spec?.finishing)) updated.finishing = pastByRudra?.finishing || spec.finishing;
                    // Auto-fill this client's saved Party Item Code for this Rudra Code if item code is empty
                    if (!oldItemParty && pastByRudra?.partyCode) {
                        updated.partyCode = pastByRudra.partyCode.toUpperCase();
                    }
                    const bestBom = resolveBestBomForRow(cleanCode, headerCodeUpper, prev.name, updated.partyCode);
                    updated.bomId = bestBom?._id ? String(bestBom._id) : '';
                    updated.bomVersion = bestBom?.version || '';
                    resetRowBomDraft(id);
                }

                if (field === 'bomId') {
                    const selectedBom = boms.find((b) => String(b._id) === String(value));
                    updated.bomId = value;
                    updated.bomVersion = selectedBom?.version || '';
                    resetRowBomDraft(id);
                }

                if (field === 'unitType') {
                    if (value === 'Set') {
                        const combined = Number(item.leftQty || 0) + Number(item.rightQty || 0);
                        if (combined > 0) updated.qty = String(combined);
                        updated.leftQty = '';
                        updated.rightQty = '';
                    }
                }

                if (field === 'leftQty' || field === 'rightQty') {
                    const nextL = field === 'leftQty' ? value : (item.leftQty ?? '');
                    const nextR = field === 'rightQty' ? value : (item.rightQty ?? '');
                    updated.leftQty = nextL;
                    updated.rightQty = nextR;
                    if (nextL === '' && nextR === '') {
                        updated.qty = '';
                    } else {
                        const lNum = Math.max(0, Number(nextL) || 0);
                        const rNum = Math.max(0, Number(nextR) || 0);
                        updated.qty = String(lNum + rNum);
                    }
                }

                return updated;
            });

            return {
                ...prev,
                items: nextItems
            };
        });
    };

    // Problem 2: Duplicate Row to Add Another Size Variant (e.g., 4mm, 6mm, 8mm)
    const handleAddSizeVariant = (sourceItem) => {
        const sourceId = sourceItem._id || sourceItem.id;
        const newVariantRow = {
            ...sourceItem,
            _id: undefined,
            id: generateRowId(),
            size: '',
            qty: '',
            leftQty: '',
            rightQty: ''
        };
        setFormData(prev => {
            const idx = prev.items.findIndex(i => (i._id || i.id) === sourceId);
            const nextItems = [...prev.items];
            nextItems.splice(idx + 1, 0, newVariantRow);
            return { ...prev, items: nextItems };
        });
        showToast(`Added new size row for ${sourceItem.rudraCode || 'item'}. Enter the new Size & Qty.`, 'info');
    };

    // Problem 1: Confirm Urgent Split (e.g., 150 pcs -> 20 Urgent + 130 Normal)
    const handleConfirmUrgentSplit = () => {
        const total = Number(splitModal.totalQty || 0);
        const urgent = Number(splitModal.urgentQty || 0);

        if (urgent <= 0 || urgent >= total) {
            showToast(`Enter an urgent quantity between 1 and ${total - 1}`, 'warning');
            return;
        }

        const normalRemaining = total - urgent;

        setFormData(prev => {
            const idx = prev.items.findIndex(i => (i._id || i.id) === splitModal.rowId);
            if (idx === -1) return prev;

            const targetItem = prev.items[idx];
            const isPieces = normalizeUnitType(targetItem.unitType) === 'Pieces';
            const origL = Math.max(0, Number(targetItem.leftQty || 0));
            const origR = Math.max(0, Number(targetItem.rightQty || 0));
            const hasLR = isPieces && (origL > 0 || origR > 0);
            const urgentL = hasLR ? Math.min(origL, Math.round((origL * urgent) / total)) : '';
            const urgentR = hasLR ? Math.max(0, urgent - urgentL) : '';
            const normalL = hasLR ? Math.max(0, origL - urgentL) : '';
            const normalR = hasLR ? Math.max(0, normalRemaining - normalL) : '';

            const urgentRow = {
                ...targetItem,
                qty: String(urgent),
                ...(hasLR ? { leftQty: urgentL, rightQty: urgentR } : {}),
                priority: 'urgent'
            };
            const normalRow = {
                ...targetItem,
                _id: undefined,
                id: generateRowId(),
                qty: String(normalRemaining),
                ...(hasLR ? { leftQty: normalL, rightQty: normalR } : {}),
                priority: 'normal'
            };

            const nextItems = [...prev.items];
            nextItems.splice(idx, 1, urgentRow, normalRow);

            return {
                ...prev,
                orderPriority: 'mixed',
                items: nextItems
            };
        });

        showToast(`Split into ${urgent} Pcs (🔴 Urgent) + ${normalRemaining} Pcs (Normal)!`, 'success');
        setSplitModal({ open: false, rowId: null, totalQty: 0, urgentQty: '' });
    };

    const handleCreateQuickCustomer = async () => {
        if (!newCustomer.firmName.trim() || !newCustomer.mobileNo.trim()) {
            showToast('Firm Name and Mobile No are required', 'warning');
            return;
        }
        try {
            const resolvedPartyCode = newCustomer.partyCode.trim().toUpperCase()
                || generatePartyCode({
                    firmName: newCustomer.firmName,
                    city: newCustomer.city,
                    existingCustomers: customers,
                    fallbackPrefix: 'P'
                });
            const created = await createCustomerMutation.mutateAsync({
                ...newCustomer,
                partyCode: resolvedPartyCode
            });
            const cust = created.data || created;
            const matchedState = cust.state
                ? ALL_INDIA_STATES_AND_UTS.find(
                      (s) => s.toLowerCase() === String(cust.state).trim().toLowerCase()
                  ) || String(cust.state).trim()
                : '';
            setFormData(prev => ({
                ...prev,
                partyCode: (cust.partyCode || '').trim().toUpperCase(),
                name: cust.firmName,
                brandName: cust.brandName || '',
                box: cust.defaultBox || '',
                city: cust.city || '',
                state: matchedState || prev.state
            }));
            showToast(`Customer "${cust.firmName}" (${cust.partyCode}) created!`, 'success');
            setShowCustomerModal(false);
        } catch (e) {
            showToast(e.message || 'Failed to create customer', 'error');
        }
    };

    const handleCreateQuickProduct = async () => {
        if (!productModal.rudraCode.trim() || !productModal.name.trim()) {
            showToast('Rudra Code and Product Name are required', 'warning');
            return;
        }
        try {
            await quickAddInventoryMutation.mutateAsync({
                groupId: inventory[0]?._id || 'NEW_GROUP',
                newGroupName: 'Finished Goods',
                item: {
                    itemCode: productModal.rudraCode.trim().toUpperCase(),
                    name: productModal.name.trim(),
                    category: 'Finished Good',
                    details: productModal.size,
                    uom: 'Set',
                    unitCost: 0,
                    stock: 0
                }
            });
            if (productModal.rowId) {
                handleItemChange(productModal.rowId, 'rudraCode', productModal.rudraCode.trim().toUpperCase());
                if (productModal.size) handleItemChange(productModal.rowId, 'size', productModal.size);
                if (productModal.finishing) handleItemChange(productModal.rowId, 'finishing', productModal.finishing);
            }
            showToast(`Registered Rudra Code "${productModal.rudraCode.toUpperCase()}"!`, 'success');
            setProductModal(p => ({ ...p, open: false }));
        } catch (e) {
            showToast(e.message || 'Failed to register product', 'error');
        }
    };

    const handleSave = async () => {
        if (!formData.name.trim()) {
            showToast('Customer Name is required', 'warning');
            return;
        }
        const normalizedDate = toIsoDateStr(formData.date) || todayIso;
        const originalDate = isEditing ? toIsoDateStr(order?.date) : '';
        if ((!isEditing || normalizedDate !== originalDate) && !isTodayOrNextDayIso(normalizedDate)) {
            showToast(`Order date can only be Today (${formatSheetDate(todayIso)}) or Next Day (${formatSheetDate(tomorrowIso)})`, 'warning');
            return;
        }
        try {
            const createdVersions = [];
            const normalizedItems = [];
            for (const item of formData.items || []) {
                const isPieces = normalizeUnitType(item.unitType) === 'Pieces';
                const left = Math.max(0, Number(item.leftQty || 0));
                const right = Math.max(0, Number(item.rightQty || 0));
                let nextBomId = item.bomId || '';
                let nextBomVersion = item.bomVersion || '';

                const ctx = getRowBomContext(item);
                if (ctx.cleanCode) {
                    if (ctx.isEditable && ctx.partsChanged) {
                        const savedVer = await saveBomVersionForOrderRow(item, { silentSuccess: true });
                        if (savedVer?.bomId) {
                            nextBomId = savedVer.bomId;
                            nextBomVersion = savedVer.bomVersion;
                            createdVersions.push(`v${savedVer.bomVersion} (${ctx.cleanCode})`);
                        }
                    } else if (!nextBomId && ctx.sourceBom?._id) {
                        nextBomId = String(ctx.sourceBom._id);
                        nextBomVersion = ctx.sourceBom.version || '1.0';
                    }
                }

                normalizedItems.push({
                    ...item,
                    bomId: nextBomId,
                    bomVersion: nextBomVersion,
                    unitType: normalizeUnitType(item.unitType),
                    leftQty: isPieces ? left : 0,
                    rightQty: isPieces ? right : 0,
                    qty: isPieces && (left > 0 || right > 0) ? String(left + right) : String(Number(item.qty || 0))
                });
            }
            await onSave({ ...formData, date: normalizedDate, items: normalizedItems });
            showToast(
                createdVersions.length > 0
                    ? `Order saved & created BOM ${createdVersions.join(', ')} (old versions kept safe)!`
                    : 'Order saved successfully!',
                'success'
            );
            onNavigate('list');
        } catch (e) {
            showToast(e.message || 'Failed to save order', 'error');
        }
    };

    return (
        <div className="erp-form space-y-3.5 max-w-7xl mx-auto pb-8 w-full min-w-0">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-white px-3.5 py-2.5 rounded-md border border-slate-300 sticky top-0 z-10 shadow-2xs">
                <div className="flex items-center gap-2 text-sm min-w-0">
                    <button onClick={() => onNavigate(isEditing ? 'detail' : 'list', order)} className="text-slate-400 hover:text-slate-600 shrink-0">
                        <ArrowLeft className="w-4 h-4" />
                    </button>
                    <span className="text-slate-400 shrink-0">Orders</span>
                    <span className="text-slate-300">›</span>
                    <span className="font-semibold text-slate-800 truncate">{isEditing ? order.piNo : 'New Order (PI)'}</span>
                </div>

                <div className="no-print flex flex-wrap items-center gap-2">
                    <button
                        onClick={() => onNavigate(isEditing ? 'detail' : 'list', order)}
                        className="flex items-center gap-1.5 px-4 py-1.5 bg-white border border-slate-200 text-slate-600 text-sm font-medium rounded-sm hover:bg-slate-50"
                    >
                        <X className="w-4 h-4" /> Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 text-white text-sm font-medium rounded-sm hover:bg-blue-700 shadow-sm"
                    >
                        <Check className="w-4 h-4" /> {isEditing ? 'Save Changes' : 'Create Order'}
                    </button>
                </div>
            </div>

            <div className="bg-white rounded-sm border border-slate-200">
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-wrap justify-between items-center gap-2">
                    <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                        Order & Party Code Header
                    </h2>
                    <button
                        type="button"
                        onClick={openQuickCustomerModal}
                        className="flex items-center gap-1 text-xs font-bold text-blue-600 hover:bg-blue-50 px-2.5 py-1 rounded"
                    >
                        <Plus className="w-3.5 h-3.5" /> New Party / Customer Code
                    </button>
                </div>

                <div className="p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                    <div>
                        <label className="text-sm font-medium text-slate-500 block mb-1.5">Party Code (Client Code)</label>
                        <div className="flex gap-1.5">
                            <input
                                list="party-code-list"
                                type="text"
                                value={formData.partyCode || ''}
                                onChange={(e) => handleSelectCustomer(e.target.value.toUpperCase(), 'partyCode')}
                                placeholder="Select or type e.g. PC-101"
                                className="w-full px-3 py-1.5 text-sm font-bold text-indigo-700 border border-slate-200 rounded-sm focus:outline-none focus:border-blue-500 uppercase"
                            />
                            <datalist id="party-code-list">
                                {customers.map(c => (
                                    <option key={c._id} value={c.partyCode || c.firmName}>
                                        {c.firmName} ({c.city || '-'})
                                    </option>
                                ))}
                            </datalist>
                            <button
                                type="button"
                                onClick={openQuickCustomerModal}
                                title="Create New Customer Code"
                                className="px-2.5 py-1.5 bg-blue-50 text-blue-600 rounded-sm hover:bg-blue-100"
                            >
                                <Plus className="w-4 h-4" />
                            </button>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-1">
                            Client account code (stays separate from 1. Party Item Code; syncs by product history).
                        </p>
                    </div>

                    <div>
                        <label className="text-sm font-medium text-slate-500 block mb-1.5">Customer / Firm Name *</label>
                        <input
                            list="customer-name-list"
                            type="text"
                            value={formData.name || ''}
                            onChange={(e) => handleSelectCustomer(e.target.value, 'firmName')}
                            placeholder="Search or enter Customer Name"
                            className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-blue-500 font-semibold"
                        />
                        <datalist id="customer-name-list">
                            {customers.map(c => (
                                <option key={c._id} value={c.firmName}>
                                    {c.partyCode ? `[${c.partyCode}] ` : ''}{c.brandName || ''}
                                </option>
                            ))}
                        </datalist>
                    </div>

                    <FormInput label="Order Code (PI No.)" name="piNo" value={formData.piNo} onChange={(e) => setFormData(p => ({ ...p, piNo: e.target.value }))} placeholder="Auto-generated if blank" />
                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label className="text-sm font-medium text-slate-500">Order Date (Today / Next Day)</label>
                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => setFormData(p => ({ ...p, date: todayIso }))}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                        formData.date === todayIso ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                                    }`}
                                >
                                    Today
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFormData(p => ({ ...p, date: tomorrowIso }))}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                        formData.date === tomorrowIso ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                                    }`}
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                        <input
                            type="date"
                            name="date"
                            min={todayIso}
                            max={tomorrowIso}
                            value={formData.date || ''}
                            onChange={(e) => setFormData(p => ({ ...p, date: e.target.value }))}
                            className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400 font-semibold"
                        />
                    </div>
                    <FormInput label="Brand Name" name="brandName" value={formData.brandName} onChange={(e) => setFormData(p => ({ ...p, brandName: e.target.value }))} />
                    <FormInput label="Box" name="box" value={formData.box} onChange={(e) => setFormData(p => ({ ...p, box: e.target.value }))} />
                    <FormInput label="City" name="city" value={formData.city} onChange={(e) => setFormData(p => ({ ...p, city: e.target.value }))} />
                    <div>
                        <label className="text-sm font-medium text-slate-500 block mb-1.5">State (India)</label>
                        <select
                            name="state"
                            value={formData.state || ''}
                            onChange={(e) => setFormData(p => ({ ...p, state: e.target.value }))}
                            className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm bg-white focus:outline-none focus:border-slate-400 cursor-pointer"
                        >
                            <option value="">-- Select State --</option>
                            <optgroup label="States (28)">
                                {INDIAN_STATES.map((st) => (
                                    <option key={st} value={st}>{st}</option>
                                ))}
                            </optgroup>
                            <optgroup label="Union Territories (8)">
                                {INDIAN_UNION_TERRITORIES.map((ut) => (
                                    <option key={ut} value={ut}>{ut}</option>
                                ))}
                            </optgroup>
                        </select>
                    </div>
                    <div>
                        <label className="text-sm font-medium text-slate-500 block mb-1.5">Order Priority</label>
                        <select
                            value={formData.orderPriority || 'normal'}
                            onChange={(e) => {
                                const newPriority = e.target.value;
                                setFormData(p => ({
                                    ...p,
                                    orderPriority: newPriority,
                                    items: newPriority !== 'mixed' ? p.items.map(item => ({ ...item, priority: newPriority })) : p.items
                                }));
                            }}
                            className={`w-full px-3 py-1.5 text-sm font-bold border rounded-sm focus:outline-none ${(formData.orderPriority || 'normal') === 'urgent'
                                    ? 'border-red-300 bg-red-50 text-red-700'
                                    : 'border-slate-200 text-slate-700'
                                }`}
                        >
                            <option value="normal">Normal</option>
                            <option value="urgent">🔴 Urgent (All Items)</option>
                            <option value="mixed">⚡ Mixed (Split Urgent + Normal)</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Line Items Table with "⚡ Split Urgent" and "+ Size" Variant Buttons */}
            <div className="bg-white rounded-sm border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-wrap justify-between items-center gap-2">
                    <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                        Line Items (Use "⚡ Split" for Urgent Partial Qty & "+ Size" for Multi-Size Variants)
                    </h2>
                </div>
                {/* Mobile / Tablet Line Items Cards View */}
                <div className="block xl:hidden divide-y divide-slate-200">
                    {formData.items.map((item, index) => {
                        const rowId = item._id || item.id;
                        return (
                            <div key={rowId} className={`p-3.5 space-y-3 ${item.priority === 'urgent' ? 'bg-red-50/40 border-l-4 border-red-500' : ''}`}>
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold text-slate-500">#{index + 1}</span>
                                        <button
                                            type="button"
                                            onClick={() => handleItemChange(rowId, 'priority', item.priority === 'urgent' ? 'normal' : 'urgent')}
                                            className={`px-2 py-0.5 text-[10px] font-bold rounded-sm uppercase ${
                                                item.priority === 'urgent' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'
                                            }`}
                                        >
                                            {item.priority === 'urgent' ? '🔴 Urgent' : 'Normal'}
                                        </button>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const q = Number(item.qty || 0);
                                                if (q <= 1) {
                                                    showToast('Enter a quantity greater than 1 first to split urgent pieces.', 'warning');
                                                    return;
                                                }
                                                setSplitModal({ open: true, rowId, totalQty: q, urgentQty: '' });
                                            }}
                                            className="px-2 py-1 bg-red-50 text-red-600 text-[10px] font-bold rounded flex items-center gap-0.5"
                                        >
                                            <Zap className="w-3 h-3" /> Split
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleAddSizeVariant(item)}
                                            className="px-2 py-1 bg-blue-50 text-blue-600 text-[10px] font-bold rounded flex items-center gap-0.5"
                                        >
                                            <Copy className="w-3 h-3" /> +Size
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (formData.items.length === 1) return;
                                                setFormData(p => ({ ...p, items: p.items.filter(i => (i._id || i.id) !== rowId) }));
                                            }}
                                            disabled={formData.items.length === 1}
                                            className="p-1 text-slate-400 hover:text-red-500 disabled:opacity-40"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="font-bold text-slate-500 block mb-1">1. Party Item Code</label>
                                            <input
                                                list="party-item-code-list"
                                                type="text"
                                                value={item.partyCode || ''}
                                                placeholder="e.g. 178332"
                                                onChange={(e) => handleItemChange(rowId, 'partyCode', e.target.value.toUpperCase())}
                                                className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-200 rounded-sm uppercase"
                                            />
                                        </div>
                                        <div>
                                            <label className="font-bold text-slate-500 block mb-1">2. Company (Rudra) *</label>
                                            <div className="flex gap-1">
                                                <input
                                                    list="rudra-code-list"
                                                    type="text"
                                                    value={item.rudraCode}
                                                    onChange={(e) => handleItemChange(rowId, 'rudraCode', e.target.value)}
                                                    placeholder="e.g. 9024"
                                                    className="w-full px-2.5 py-1.5 text-xs font-bold text-indigo-700 bg-white border border-slate-200 rounded-sm uppercase"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setProductModal({
                                                            open: true,
                                                            rowId,
                                                            rudraCode: item.rudraCode || '',
                                                            name: '',
                                                            size: item.size || '',
                                                            finishing: item.finishing || ''
                                                        })
                                                    }
                                                    className="px-2 py-1.5 bg-indigo-50 text-indigo-600 rounded-sm shrink-0"
                                                >
                                                    <Plus className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="font-bold text-slate-500 block mb-1">3. Size / Option</label>
                                            <input
                                                list="order-option-list"
                                                type="text"
                                                placeholder='e.g. MH, R.SIDE, 12"'
                                                value={item.size || ''}
                                                onChange={(e) => handleItemChange(rowId, 'size', e.target.value)}
                                                className="w-full px-2.5 py-1.5 text-xs font-bold text-blue-700 border border-slate-200 rounded-sm"
                                            />
                                        </div>
                                        <div>
                                            <label className="font-bold text-slate-500 block mb-1">4. Finish</label>
                                            <input
                                                list="order-finish-list"
                                                type="text"
                                                placeholder="e.g. AB GLOSSY"
                                                value={item.finishing || ''}
                                                onChange={(e) => handleItemChange(rowId, 'finishing', e.target.value.toUpperCase())}
                                                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-sm uppercase"
                                            />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:col-span-2">
                                        <div>
                                            <label className="font-bold text-slate-500 block mb-1">5. Pieces / Set</label>
                                            <select
                                                value={normalizeUnitType(item.unitType)}
                                                onChange={(e) => handleItemChange(rowId, 'unitType', e.target.value)}
                                                className="w-full px-2.5 py-1.5 text-xs font-bold text-slate-800 border border-slate-200 rounded-sm bg-white"
                                            >
                                                {UNIT_OPTIONS.map((u) => (
                                                    <option key={u.value} value={u.value}>
                                                        {u.label} ({u.short})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        {normalizeUnitType(item.unitType) === 'Pieces' ? (
                                            <div className="grid grid-cols-3 gap-1.5 items-end">
                                                <div>
                                                    <label className="font-bold text-teal-700 block mb-1">Left Qty (L)</label>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        placeholder=""
                                                        value={item.leftQty ?? ''}
                                                        onChange={(e) => handleItemChange(rowId, 'leftQty', e.target.value)}
                                                        className="w-full px-2 py-1.5 text-xs font-bold text-slate-900 border border-teal-300 bg-teal-50/40 rounded-sm"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="font-bold text-teal-700 block mb-1">Right Qty (R)</label>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        placeholder=""
                                                        value={item.rightQty ?? ''}
                                                        onChange={(e) => handleItemChange(rowId, 'rightQty', e.target.value)}
                                                        className="w-full px-2 py-1.5 text-xs font-bold text-slate-900 border border-teal-300 bg-teal-50/40 rounded-sm"
                                                    />
                                                </div>
                                                <div className="px-2 py-1.5 bg-slate-100 border border-slate-200 rounded-sm text-center font-black text-slate-800">
                                                    = {item.qty || 0} PCS
                                                </div>
                                            </div>
                                        ) : (
                                            <div>
                                                <label className="font-bold text-slate-500 block mb-1">
                                                    6. Qty ({normalizeUnitShort(item.unitType)})
                                                </label>
                                                <input
                                                    type="number"
                                                    value={item.qty || ''}
                                                    onChange={(e) => handleItemChange(rowId, 'qty', e.target.value)}
                                                    className="w-full px-2.5 py-1.5 text-xs font-bold text-slate-800 border border-slate-200 rounded-sm"
                                                />
                                            </div>
                                        )}
                                    </div>
                                    <div className="sm:col-span-2 px-2 py-1 bg-yellow-50 border border-yellow-200 rounded text-[11px] font-bold text-slate-800">
                                        Sheet Display: <span className="text-indigo-700">{formatOrderProductName(item)}</span>{' '}
                                        <span className="text-slate-600">({formatOrderQty(item)})</span>
                                    </div>
                                    {String(item.rudraCode || '').trim() !== '' && (() => {
                                        const bCtx = getRowBomContext(item);
                                        return (
                                            <div className="sm:col-span-2 space-y-2">
                                                <button
                                                    type="button"
                                                    onClick={() => toggleBomRowExpanded(rowId)}
                                                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded border text-[11px] font-bold ${
                                                        bCtx.partsChanged
                                                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                                                            : 'bg-indigo-50 border-indigo-200 text-indigo-800'
                                                    }`}
                                                >
                                                    <span className="flex items-center gap-1.5">
                                                        <Boxes className="w-3.5 h-3.5" />
                                                        BOM ({bCtx.cleanCode}):{' '}
                                                        {bCtx.partsChanged
                                                            ? `New v${bCtx.nextVersion} pending`
                                                            : bCtx.sourceBom
                                                            ? `v${bCtx.sourceBom.version || '1.0'} (${bCtx.sourceBom.inHouseParts?.length || 0} parts)`
                                                            : 'Create v1.0'}
                                                    </span>
                                                    {bCtx.isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                                                </button>
                                                {!bCtx.isCollapsed && renderInlineBomEditor(item)}
                                            </div>
                                        );
                                    })()}
                                </div>
                            </div>
                        );
                    })}
                </div>
                <div className="hidden xl:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-white border-b border-slate-200 text-xs font-semibold text-slate-500">
                                <th className="p-3 w-8 text-center">#</th>
                                <th className="p-3 w-24 text-center">Priority</th>
                                <th className="p-3 w-36">1. Party Item Code</th>
                                <th className="p-3 w-44">2. Company (Rudra)</th>
                                <th className="p-3 w-28">3. Size</th>
                                <th className="p-3 w-32">4. Finish</th>
                                <th className="p-3 w-28">5. Pieces / Set</th>
                                <th className="p-3 min-w-[165px]">6. Qty / L &amp; R</th>
                                <th className="p-3 w-32 text-center">BOM / Parts</th>
                                <th className="p-3 w-36 text-center">Quick Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {formData.items.map((item, index) => {
                                const rowId = item._id || item.id;
                                const isPieces = normalizeUnitType(item.unitType) === 'Pieces';
                                const bCtx = getRowBomContext(item);
                                return (
                                    <Fragment key={rowId}>
                                    <tr className={`hover:bg-slate-50 ${item.priority === 'urgent' ? 'bg-red-50/40 border-l-4 border-red-500' : ''}`}>
                                        <td className="p-2 text-center text-slate-400 text-sm font-medium">{index + 1}</td>
                                        <td className="p-2 text-center">
                                            <button
                                                type="button"
                                                onClick={() => handleItemChange(rowId, 'priority', item.priority === 'urgent' ? 'normal' : 'urgent')}
                                                className={`px-2 py-1 text-[10px] font-bold rounded-sm uppercase transition-all ${item.priority === 'urgent'
                                                        ? 'bg-red-100 text-red-700 ring-1 ring-red-300 animate-pulse'
                                                        : 'bg-slate-100 text-slate-500 hover:bg-amber-50 hover:text-amber-600'
                                                    }`}
                                            >
                                                {item.priority === 'urgent' ? '🔴 Urgent' : 'Normal'}
                                            </button>
                                        </td>
                                        <td className="p-2">
                                            <input
                                                list="party-item-code-list"
                                                type="text"
                                                value={item.partyCode || ''}
                                                placeholder="e.g. 178332"
                                                onChange={(e) => handleItemChange(rowId, 'partyCode', e.target.value.toUpperCase())}
                                                className="w-full px-2 py-1.5 text-sm font-bold text-slate-800 bg-white border border-slate-200 rounded-sm focus:outline-none uppercase"
                                            />
                                        </td>
                                        <td className="p-2">
                                            <div className="flex items-center gap-1">
                                                <span className="text-slate-400 font-black text-sm">(</span>
                                                <input
                                                    list="rudra-code-list"
                                                    type="text"
                                                    value={item.rudraCode}
                                                    onChange={(e) => handleItemChange(rowId, 'rudraCode', e.target.value)}
                                                    placeholder="9024"
                                                    className="w-full px-2 py-1.5 text-sm font-bold text-indigo-700 bg-white border border-slate-200 rounded-sm focus:outline-none uppercase"
                                                />
                                                <span className="text-slate-400 font-black text-sm">)</span>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setProductModal({
                                                            open: true,
                                                            rowId,
                                                            rudraCode: item.rudraCode || '',
                                                            name: '',
                                                            size: item.size || '',
                                                            finishing: item.finishing || ''
                                                        })
                                                    }
                                                    title="Add New Rudra Code to Inventory"
                                                    className="px-2 py-1.5 bg-indigo-50 text-indigo-600 rounded-sm hover:bg-indigo-100 shrink-0"
                                                >
                                                    <Plus className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        </td>
                                        <td className="p-2">
                                            <input
                                                list="order-option-list"
                                                type="text"
                                                placeholder='MH / 12"'
                                                value={item.size || ''}
                                                onChange={(e) => handleItemChange(rowId, 'size', e.target.value)}
                                                className="w-full px-2 py-1.5 text-sm font-bold text-blue-700 bg-white border border-slate-200 rounded-sm focus:outline-none"
                                            />
                                        </td>
                                        <td className="p-2">
                                            <input
                                                list="order-finish-list"
                                                type="text"
                                                placeholder="AB GLOSSY"
                                                value={item.finishing || ''}
                                                onChange={(e) => handleItemChange(rowId, 'finishing', e.target.value.toUpperCase())}
                                                className="w-full px-2 py-1.5 text-sm bg-white border border-slate-200 rounded-sm focus:outline-none uppercase"
                                            />
                                        </td>
                                        <td className="p-2">
                                            <select
                                                value={normalizeUnitType(item.unitType)}
                                                onChange={(e) => handleItemChange(rowId, 'unitType', e.target.value)}
                                                className="w-full px-2 py-1.5 text-sm font-bold text-slate-800 bg-white border border-slate-200 rounded-sm focus:outline-none"
                                            >
                                                {UNIT_OPTIONS.map((u) => (
                                                    <option key={u.value} value={u.value}>
                                                        {u.label} ({u.short})
                                                    </option>
                                                ))}
                                            </select>
                                        </td>
                                        <td className="p-2">
                                            {isPieces ? (
                                                <div className="flex items-center gap-1">
                                                    <div className="flex items-center border border-teal-300 bg-teal-50/40 rounded-sm px-1.5 py-1 flex-1 min-w-[62px]">
                                                        <span className="text-[10px] font-black text-teal-800 mr-1">L</span>
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            placeholder=""
                                                            value={item.leftQty ?? ''}
                                                            onChange={(e) => handleItemChange(rowId, 'leftQty', e.target.value)}
                                                            className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                                                        />
                                                    </div>
                                                    <div className="flex items-center border border-teal-300 bg-teal-50/40 rounded-sm px-1.5 py-1 flex-1 min-w-[62px]">
                                                        <span className="text-[10px] font-black text-teal-800 mr-1">R</span>
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            placeholder=""
                                                            value={item.rightQty ?? ''}
                                                            onChange={(e) => handleItemChange(rowId, 'rightQty', e.target.value)}
                                                            className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                                                        />
                                                    </div>
                                                    <span className="text-[11px] font-black text-[#0f2942] whitespace-nowrap px-1">
                                                        ={item.qty || 0}
                                                    </span>
                                                </div>
                                            ) : (
                                                <input
                                                    type="number"
                                                    placeholder={normalizeUnitShort(item.unitType)}
                                                    value={item.qty || ''}
                                                    onChange={(e) => handleItemChange(rowId, 'qty', e.target.value)}
                                                    className="w-full px-2 py-1.5 text-sm font-bold text-slate-800 bg-white border border-slate-200 rounded-sm focus:outline-none"
                                                />
                                            )}
                                        </td>
                                        <td className="p-2 text-center">
                                            {bCtx.cleanCode ? (
                                                <button
                                                    type="button"
                                                    onClick={() => toggleBomRowExpanded(rowId)}
                                                    className={`inline-flex items-center justify-center gap-1 px-2 py-1 rounded text-[11px] font-bold border cursor-pointer whitespace-nowrap ${
                                                        bCtx.partsChanged
                                                            ? 'bg-amber-100 border-amber-300 text-amber-900'
                                                            : bCtx.sourceBom
                                                            ? 'bg-indigo-50 border-indigo-200 text-indigo-800 hover:bg-indigo-100'
                                                            : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                                                    }`}
                                                    title="Show / Hide In-House Factory Parts BOM Editor"
                                                >
                                                    <Boxes className="w-3 h-3" />
                                                    {bCtx.partsChanged
                                                        ? `New v${bCtx.nextVersion}`
                                                        : bCtx.sourceBom
                                                        ? `v${bCtx.sourceBom.version || '1.0'}`
                                                        : '+ BOM'}
                                                    {bCtx.isCollapsed ? (
                                                        <ChevronDown className="w-3 h-3" />
                                                    ) : (
                                                        <ChevronUp className="w-3 h-3" />
                                                    )}
                                                </button>
                                            ) : (
                                                <span className="text-[10px] text-slate-400 font-semibold">Enter Rudra #</span>
                                            )}
                                        </td>
                                        <td className="p-2 text-center">
                                            <div className="flex items-center justify-center gap-1">
                                                {/* 1-Click Urgent Split Button (Problem 1) */}
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const q = Number(item.qty || 0);
                                                        if (q <= 1) {
                                                            showToast('Enter a quantity greater than 1 first (e.g. 150) to split urgent pieces.', 'warning');
                                                            return;
                                                        }
                                                        setSplitModal({
                                                            open: true,
                                                            rowId,
                                                            totalQty: q,
                                                            urgentQty: ''
                                                        });
                                                    }}
                                                    title="Split Urgent Quantity (e.g. 20 Urgent + 130 Normal)"
                                                    className="px-2 py-1 bg-red-50 text-red-600 hover:bg-red-100 text-[10px] font-bold rounded flex items-center gap-0.5"
                                                >
                                                    <Zap className="w-3 h-3" /> Split
                                                </button>

                                                {/* 1-Click Add Size Variant Button (Problem 2) */}
                                                <button
                                                    type="button"
                                                    onClick={() => handleAddSizeVariant(item)}
                                                    title="Add another size for this Rudra Code"
                                                    className="px-2 py-1 bg-blue-50 text-blue-600 hover:bg-blue-100 text-[10px] font-bold rounded flex items-center gap-0.5"
                                                >
                                                    <Copy className="w-3 h-3" /> +Size
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        if (formData.items.length === 1) return;
                                                        setFormData(p => ({
                                                            ...p,
                                                            items: p.items.filter(i => (i._id || i.id) !== rowId)
                                                        }));
                                                        resetRowBomDraft(rowId);
                                                    }}
                                                    disabled={formData.items.length === 1}
                                                    className="p-1 text-slate-400 hover:text-red-500 rounded disabled:opacity-40"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                    {bCtx.cleanCode && !bCtx.isCollapsed && (
                                        <tr className="bg-indigo-50/25">
                                            <td colSpan={10} className="px-3 pb-3 pt-1">
                                                {renderInlineBomEditor(item)}
                                            </td>
                                        </tr>
                                    )}
                                    </Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                    <datalist id="party-item-code-list">
                        {partyItemSuggestions.map(s => (
                            <option key={s.code} value={s.code}>
                                {s.rudraCode ? `(${s.rudraCode}) ` : ''}{s.size} {s.finishing}
                            </option>
                        ))}
                    </datalist>
                    <datalist id="rudra-code-list">
                        {productSuggestions.map(p => (
                            <option key={p.code} value={p.code}>
                                {p.name} {p.size ? `(${p.size})` : ''}
                            </option>
                        ))}
                    </datalist>
                    <datalist id="order-option-list">
                        {OPTION_SUGGESTIONS.map(opt => (
                            <option key={opt} value={opt} />
                        ))}
                    </datalist>
                    <datalist id="order-finish-list">
                        {FINISH_SUGGESTIONS.map(fin => (
                            <option key={fin} value={fin} />
                        ))}
                    </datalist>
                </div>
                {formData.items.some(i => i.rudraCode || i.partyCode) && (
                    <div className="px-4 py-2.5 bg-yellow-50/80 border-t border-yellow-200 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-slate-600 uppercase text-[10px]">Sheet Preview:</span>
                        {formData.items.map((it, idx) => (
                            <span key={it._id || it.id || idx} className="px-2 py-0.5 bg-white border border-yellow-300 rounded font-bold text-slate-900">
                                {formatOrderProductName(it)} ({formatOrderQty(it)})
                            </span>
                        ))}
                    </div>
                )}
                <div className="p-3 border-t border-slate-100 bg-slate-50/50">
                    <button
                        type="button"
                        onClick={() =>
                            setFormData(p => ({
                                ...p,
                                items: [...p.items, { ...INITIAL_ITEM, id: generateRowId() }]
                            }))
                        }
                        className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-sm"
                    >
                        <Plus className="w-4 h-4" /> Add New Item Row
                    </button>
                </div>
            </div>

            <div className="bg-white rounded-sm border border-slate-200 p-6">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2 block">Remarks / Notes</label>
                <textarea
                    name="remarks"
                    value={formData.remarks || ''}
                    onChange={(e) => setFormData(p => ({ ...p, remarks: e.target.value }))}
                    rows={3}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-sm focus:outline-none resize-none"
                />
            </div>

            {/* Urgent Split Modal ("Pehla Maal" — e.g., 150 pcs -> 20 Urgent + 130 Normal) */}
            {splitModal.open && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
                        <div className="px-6 py-4 bg-red-600 text-white flex justify-between items-center">
                            <h3 className="font-bold text-base flex items-center gap-2">
                                <Zap className="w-4 h-4" /> Split Urgent Quantity ("Pehla Maal")
                            </h3>
                            <button onClick={() => setSplitModal({ open: false, rowId: null, totalQty: 0, urgentQty: '' })}>
                                <X className="w-5 h-5 text-red-200 hover:text-white" />
                            </button>
                        </div>
                        <div className="p-6 space-y-4">
                            <p className="text-sm text-slate-600">
                                Total Row Quantity: <strong className="text-slate-900">{splitModal.totalQty} Pcs</strong>.
                                How many pieces does the client need in <strong>Urgent</strong> dispatch?
                            </p>
                            <div>
                                <label className="text-xs font-bold text-red-600 uppercase block mb-1.5">
                                    Urgent Required Quantity *
                                </label>
                                <input
                                    type="number"
                                    min="1"
                                    max={splitModal.totalQty - 1}
                                    value={splitModal.urgentQty}
                                    onChange={(e) => setSplitModal(p => ({ ...p, urgentQty: e.target.value }))}
                                    placeholder={`e.g. 20 (Remaining ${splitModal.totalQty - Number(splitModal.urgentQty || 0)} will be Normal)`}
                                    className="w-full px-3 py-2 text-sm font-bold border border-red-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500"
                                    autoFocus
                                />
                            </div>
                            {Number(splitModal.urgentQty) > 0 && Number(splitModal.urgentQty) < splitModal.totalQty && (
                                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex justify-between text-xs font-bold">
                                    <span className="text-red-600">🔴 Urgent Batch: {splitModal.urgentQty} Pcs</span>
                                    <span className="text-slate-700">Normal Batch: {splitModal.totalQty - Number(splitModal.urgentQty)} Pcs</span>
                                </div>
                            )}
                            <div className="pt-2 flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setSplitModal({ open: false, rowId: null, totalQty: 0, urgentQty: '' })}
                                    className="px-4 py-2 border rounded-lg text-sm font-medium"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmUrgentSplit}
                                    className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-bold"
                                >
                                    Split into Urgent & Normal
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Quick-Add Customer Modal */}
            {showCustomerModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
                        <div className="px-6 py-4 bg-slate-900 text-white flex justify-between items-center">
                            <h3 className="font-bold text-base flex items-center gap-2">
                                <Building2 className="w-4 h-4" /> Quick Create Party Code
                            </h3>
                            <button onClick={() => setShowCustomerModal(false)}>
                                <X className="w-5 h-5 text-slate-400" />
                            </button>
                        </div>
                        <div className="p-6 space-y-3">
                            <div>
                                <div className="flex items-end gap-2">
                                    <div className="flex-1">
                                        <FormInput
                                            label="Unique Party Code *"
                                            value={newCustomer.partyCode}
                                            onChange={(e) => {
                                                setIsQuickCodeManual(true);
                                                setNewCustomer(p => ({ ...p, partyCode: e.target.value.toUpperCase() }));
                                            }}
                                            placeholder="Auto: Firm - No. - City (e.g. RE-9-R)"
                                        />
                                    </div>
                                    {isQuickCodeManual && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setIsQuickCodeManual(false);
                                                setNewCustomer(p => ({
                                                    ...p,
                                                    partyCode: generatePartyCode({
                                                        firmName: p.firmName,
                                                        city: p.city,
                                                        existingCustomers: customers
                                                    })
                                                }));
                                            }}
                                            className="px-2.5 py-1.5 mb-0.5 text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-sm hover:bg-indigo-100"
                                        >
                                            Auto
                                        </button>
                                    )}
                                </div>
                                <p className="text-[10px] text-slate-400 mt-1">
                                    Auto: Firm initials - Party No. - City 1st letter (e.g. RE-9-R).
                                </p>
                            </div>
                            <FormInput
                                label="Firm / Customer Name *"
                                value={newCustomer.firmName}
                                onChange={(e) => {
                                    const firmName = e.target.value;
                                    setNewCustomer(p => ({
                                        ...p,
                                        firmName,
                                        partyCode: !isQuickCodeManual
                                            ? generatePartyCode({ firmName, city: p.city, existingCustomers: customers })
                                            : p.partyCode
                                    }));
                                }}
                            />
                            <FormInput
                                label="Mobile No. *"
                                value={newCustomer.mobileNo}
                                onChange={(e) => setNewCustomer(p => ({ ...p, mobileNo: e.target.value }))}
                            />
                            <div className="grid grid-cols-2 gap-3">
                                <FormInput
                                    label="Brand Name"
                                    value={newCustomer.brandName}
                                    onChange={(e) => setNewCustomer(p => ({ ...p, brandName: e.target.value }))}
                                />
                                <FormInput
                                    label="Default Box"
                                    value={newCustomer.defaultBox}
                                    onChange={(e) => setNewCustomer(p => ({ ...p, defaultBox: e.target.value }))}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <FormInput
                                    label="City"
                                    value={newCustomer.city}
                                    onChange={(e) => {
                                        const city = e.target.value;
                                        setNewCustomer(p => ({
                                            ...p,
                                            city,
                                            partyCode: !isQuickCodeManual
                                                ? generatePartyCode({ firmName: p.firmName, city, existingCustomers: customers })
                                                : p.partyCode
                                        }));
                                    }}
                                />
                                <div>
                                    <label className="text-sm font-medium text-slate-500 block mb-1.5">State (India)</label>
                                    <select
                                        value={newCustomer.state || ''}
                                        onChange={(e) => setNewCustomer(p => ({ ...p, state: e.target.value }))}
                                        className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm bg-white focus:outline-none focus:border-slate-400 cursor-pointer"
                                    >
                                        <option value="">-- Select State --</option>
                                        <optgroup label="States (28)">
                                            {INDIAN_STATES.map((st) => (
                                                <option key={st} value={st}>{st}</option>
                                            ))}
                                        </optgroup>
                                        <optgroup label="Union Territories (8)">
                                            {INDIAN_UNION_TERRITORIES.map((ut) => (
                                                <option key={ut} value={ut}>{ut}</option>
                                            ))}
                                        </optgroup>
                                    </select>
                                </div>
                            </div>
                            <div className="pt-3 flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowCustomerModal(false)}
                                    className="px-4 py-2 border rounded text-sm font-medium"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleCreateQuickCustomer}
                                    className="px-4 py-2 bg-blue-600 text-white rounded text-sm font-bold"
                                >
                                    Save & Select
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Quick-Add Rudra Code Modal */}
            {productModal.open && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
                        <div className="px-6 py-4 bg-indigo-900 text-white flex justify-between items-center">
                            <h3 className="font-bold text-base">Quick Add Rudra Code</h3>
                            <button onClick={() => setProductModal(p => ({ ...p, open: false }))}>
                                <X className="w-5 h-5 text-indigo-300" />
                            </button>
                        </div>
                        <div className="p-6 space-y-3">
                            <FormInput
                                label="Rudra Code *"
                                value={productModal.rudraCode}
                                onChange={(e) => setProductModal(p => ({ ...p, rudraCode: e.target.value.toUpperCase() }))}
                                placeholder="e.g. R-205"
                            />
                            <FormInput
                                label="Product Description / Name *"
                                value={productModal.name}
                                onChange={(e) => setProductModal(p => ({ ...p, name: e.target.value }))}
                                placeholder="e.g. Brass Mortise Handle"
                            />
                            <div className="grid grid-cols-2 gap-3">
                                <FormInput
                                    label="Default Size"
                                    value={productModal.size}
                                    onChange={(e) => setProductModal(p => ({ ...p, size: e.target.value }))}
                                />
                                <FormInput
                                    label="Default Finishing"
                                    value={productModal.finishing}
                                    onChange={(e) => setProductModal(p => ({ ...p, finishing: e.target.value }))}
                                />
                            </div>
                            <div className="pt-3 flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setProductModal(p => ({ ...p, open: false }))}
                                    className="px-4 py-2 border rounded text-sm font-medium"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleCreateQuickProduct}
                                    className="px-4 py-2 bg-indigo-600 text-white rounded text-sm font-bold"
                                >
                                    Register Code
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

const FormInput = ({ label, name, type = 'text', value, onChange, placeholder }) => (
    <div>
        <label className="text-sm font-medium text-slate-500 block mb-1.5">{label}</label>
        <input
            type={type}
            name={name}
            value={value || ''}
            onChange={onChange}
            placeholder={placeholder}
            className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400"
        />
    </div>
);