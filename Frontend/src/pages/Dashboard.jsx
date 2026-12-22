import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Users, ShoppingCart, Factory, IndianRupee, Boxes, AlertTriangle,
    Search, ArrowUpRight, Truck, Layers, TrendingUp,
    PieChart, Plus, MapPin, Clock, Calendar, RefreshCw, BookOpen, Wallet, ArrowDownLeft
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useDashboard } from '../hooks/useDashboardData';
import { useOrders } from '../hooks/useOrderData';
import { useCustomerList } from '../hooks/useCustomerData';
import { useInventory } from '../hooks/useInventoryData';
import { useBOMs } from '../hooks/useBOMMasterData';
import { useAssemblies } from '../hooks/useAssemblingData';
import { useLedgerData } from '../hooks/useAccountingData';
import { formatOrderProductName } from '../utils/orderFormat';

const formatINR = (num) => {
    const val = Number(num || 0);
    if (val >= 10000000) return `₹${(val / 10000000).toFixed(2)} Cr`;
    if (val >= 100000) return `₹${(val / 100000).toFixed(2)} L`;
    return `₹${Math.round(val).toLocaleString('en-IN')}`;
};

const CATEGORY_COLORS = {
    'Raw Material': { bar: 'bg-orange-500', stroke: '#f97316' },
    'Semi-Finished': { bar: 'bg-blue-500', stroke: '#3b82f6' },
    'After-Market': { bar: 'bg-emerald-500', stroke: '#10b981' },
    'Packaging': { bar: 'bg-amber-500', stroke: '#f59e0b' },
    'Finished Good': { bar: 'bg-indigo-600', stroke: '#4f46e5' },
    'Rejected': { bar: 'bg-rose-500', stroke: '#f43f5e' },
    'Other': { bar: 'bg-slate-400', stroke: '#94a3b8' }
};

function KpiCard({ title, value, subtitle, toneClass = 'bg-blue-50 text-blue-600 border-blue-200', valueClass = 'text-slate-900', onClick, children }) {
    return (
        <div
            onClick={onClick}
            className={`group bg-white rounded-md border border-slate-300 px-3 py-2.5 shadow-2xs hover:border-blue-400 transition-colors min-w-0 ${onClick ? 'cursor-pointer' : ''}`}
        >
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider truncate">{title}</p>
                    <h3 className={`text-lg sm:text-xl font-black mt-0.5 truncate tabular-nums ${valueClass}`}>{value}</h3>
                    {subtitle && (
                        <p className="text-[10px] font-semibold text-slate-500 mt-0.5 truncate">{subtitle}</p>
                    )}
                </div>
                <div className={`w-8 h-8 rounded-md border flex items-center justify-center shrink-0 ${toneClass}`}>
                    {children}
                </div>
            </div>
        </div>
    );
}

const isWithinDays = (dateStr, days) => {
    if (!days || days === 'all') return true;
    if (!dateStr) return false;
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return true;
    const diffDays = (Date.now() - d.getTime()) / (1000 * 60 * 60 * 24);
    return diffDays <= Number(days);
};

export default function Dashboard() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { data: dashData, isLoading: dashLoading } = useDashboard();
    const { data: rawOrders = [] } = useOrders();
    const { data: customers = [] } = useCustomerList();
    const { data: inventory = [] } = useInventory();
    const { data: boms = [] } = useBOMs();
    const { data: rawAssemblies = [] } = useAssemblies();
    const { data: ledgerData } = useLedgerData();
    const finSummary = ledgerData?.summary || { totalReceivable: 0, totalPayable: 0, cashBalance: 0, bankBalance: 0, salesTotal: 0 };

    const [dashViewTab, setDashViewTab] = useState('overview'); // 'overview' | 'pipeline' | 'stock'
    const [periodDays, setPeriodDays] = useState('90'); // '7' | '30' | '90' | 'all'
    const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'dispatches' | 'lowstock'
    const [searchTerm, setSearchTerm] = useState('');
    const [hoveredBarIdx, setHoveredBarIdx] = useState(null);

    const orders = useMemo(
        () => rawOrders.filter((o) => isWithinDays(o.date || o.createdAt, periodDays)),
        [rawOrders, periodDays]
    );
    const assemblies = useMemo(
        () => rawAssemblies.filter((a) => isWithinDays(a.dispatchedAt || a.createdAt, periodDays)),
        [rawAssemblies, periodDays]
    );

    // Live Metrics merging backend summary + query hooks for real-time responsiveness
    const metrics = useMemo(() => {
        const customerCount = customers.length > 0
            ? customers.filter((c) => !c.group || c.group === 'sundry_debtors').length
            : Number(dashData?.metrics?.customers || 0);

        const pendingOrders = orders.length > 0
            ? orders.filter((o) => !o.status || o.status === 'Pending').length
            : Number(dashData?.metrics?.pendingOrders || 0);

        const activeMfg = Number(dashData?.metrics?.activeProcesses || 0);

        let totalVal = 0;
        let lowStockCount = 0;
        const lowStockList = [];
        const categoryMap = {};

        inventory.forEach((group) => {
            (group.subItems || []).forEach((item) => {
                const stock = Number(item.stock || 0);
                const cost = Number(item.unitCost || 0);
                const val = stock * cost;
                totalVal += val;

                const rawCat = item.category || 'Other';
                const catKey = CATEGORY_COLORS[rawCat] ? rawCat : 'Other';
                if (!categoryMap[catKey]) {
                    categoryMap[catKey] = { name: catKey, count: 0, stock: 0, value: 0 };
                }
                categoryMap[catKey].count += 1;
                categoryMap[catKey].stock += stock;
                categoryMap[catKey].value += val;

                const minQty = Number(item.minStockQty ?? 50);
                if (stock <= minQty) {
                    lowStockCount += 1;
                    lowStockList.push({
                        _id: item._id,
                        itemCode: item.itemCode,
                        name: item.name,
                        category: item.category,
                        stock,
                        uom: item.uom || 'Pcs',
                        groupName: group.groupName
                    });
                }
            });
        });

        const valuation = inventory.length > 0 ? totalVal : Number(dashData?.metrics?.totalInventoryValuation || 0);
        const bomCount = boms.length > 0 ? boms.length : Number(dashData?.metrics?.bomCount || 0);
        const finalLowStock = inventory.length > 0 ? lowStockCount : Number(dashData?.metrics?.lowStockCount || 0);

        return {
            customerCount,
            pendingOrders,
            activeMfg,
            valuation,
            bomCount,
            lowStockCount: finalLowStock,
            lowStockList: lowStockList.length > 0 ? lowStockList : (dashData?.lowStockItems || []),
            categoryBreakdown: Object.values(categoryMap).sort((a, b) => b.value - a.value || b.count - a.count)
        };
    }, [dashData, orders, customers, inventory, boms]);

    // Pipeline Funnel Breakdown (Covers Pending, Approved / Ready for Assembly, Packed / Ready, Dispatched)
    const pipeline = useMemo(() => {
        const dispatchedOrders = orders.filter((o) => o.status === 'Dispatched');
        const assembledNotDispatched = orders.filter((o) => o.status !== 'Dispatched' && o.inventorySynced);
        const inProgressOrders = orders.filter(
            (o) => !o.inventorySynced && (o.status === 'Approved' || o.status === 'Ready for Assembly' || o.status === 'In Progress')
        );
        const pendingOrders = orders.filter((o) => !o.status || o.status === 'Pending');

        const sumSets = (arr) =>
            arr.reduce((s, o) => s + (o.items || []).reduce((acc, i) => acc + Number(i.qty || 0), 0), 0);

        const stages = [
            { key: 'pending', label: 'Pending PI', count: pendingOrders.length, sets: sumSets(pendingOrders), color: 'bg-amber-500', text: 'text-amber-700', bg: 'bg-amber-50' },
            { key: 'process', label: 'In Process / Ready', count: inProgressOrders.length, sets: sumSets(inProgressOrders), color: 'bg-blue-600', text: 'text-blue-700', bg: 'bg-blue-50' },
            { key: 'assembled', label: 'Assembled / Packed', count: assembledNotDispatched.length, sets: sumSets(assembledNotDispatched), color: 'bg-indigo-600', text: 'text-indigo-700', bg: 'bg-indigo-50' },
            { key: 'dispatched', label: 'Dispatched', count: dispatchedOrders.length, sets: sumSets(dispatchedOrders), color: 'bg-emerald-600', text: 'text-emerald-700', bg: 'bg-emerald-50' }
        ];

        const totalOrdersCount = orders.length;
        const computedStages = stages.map((st) => ({
            ...st,
            pct: totalOrdersCount > 0 ? Math.round((st.count / totalOrdersCount) * 100) : 0
        }));
        if (totalOrdersCount > 0) {
            const pctSum = computedStages.reduce((acc, s) => acc + s.pct, 0);
            const diff = 100 - pctSum;
            if (diff !== 0) {
                let bestIdx = -1;
                let maxCount = -1;
                computedStages.forEach((s, i) => {
                    if (s.count > maxCount) {
                        maxCount = s.count;
                        bestIdx = i;
                    }
                });
                if (bestIdx >= 0) {
                    computedStages[bestIdx].pct = Math.max(0, computedStages[bestIdx].pct + diff);
                }
            }
        }
        return {
            stages: computedStages,
            totalOrders: orders.length,
            totalSets: sumSets(orders)
        };
    }, [orders]);

    // Combined Unified Dispatches (Assemblies + Direct Dispatched Orders so counts ALWAYS match Pipeline & Dispatch module)
    const allDispatches = useMemo(() => {
        const asmDispatched = assemblies
            .filter((a) => a.status === 'Dispatched')
            .map((a) => ({
                _id: a._id,
                batchNo: a.batchNo,
                piNo: a.piNo,
                customerName: a.customerName,
                finishedItemCode: a.finishedItemCode,
                assembledSets: Number(a.assembledSets || 0),
                totalBoxes: Number(a.totalBoxes || 0),
                dispatchCity: a.dispatchCity || '-',
                transportName: a.transportName || '-',
                dispatchedAt: a.dispatchedAt || a.updatedAt || a.createdAt
            }));

        const coveredOrderIds = new Set(assemblies.map((a) => String(a.orderId || '')).filter(Boolean));
        const directOrderDispatches = orders
            .filter((o) => o.status === 'Dispatched' && !coveredOrderIds.has(String(o._id)))
            .map((o) => ({
                _id: `ord-${o._id}`,
                batchNo: 'Direct Dispatch',
                piNo: o.piNo || 'N/A',
                customerName: o.name || '-',
                finishedItemCode: (o.items || []).map((i) => i.rudraCode).filter(Boolean).join(', ') || '-',
                assembledSets: (o.items || []).reduce((s, i) => s + Number(i.qty || 0), 0),
                totalBoxes: 0,
                dispatchCity: o.city || '-',
                transportName: 'Process Dispatch',
                dispatchedAt: o.updatedAt || o.createdAt
            }));

        return [...asmDispatched, ...directOrderDispatches];
    }, [assemblies, orders]);

    // Per-Order Production vs Assembly vs Dispatch Bar Chart Data (Latest 6 orders)
    const orderChartData = useMemo(() => {
        const recent = orders.slice(0, 6).reverse();
        const bars = recent.map((o) => {
            const ordered = (o.items || []).reduce((s, i) => s + Number(i.qty || 0), 0);
            const matchingAsm = assemblies.filter((a) => String(a.orderId) === String(o._id));
            const assembled = matchingAsm.reduce((s, a) => s + Number(a.assembledSets || 0), 0) || (o.inventorySynced ? ordered : 0);
            const dispatched =
                matchingAsm
                    .filter((a) => a.status === 'Dispatched')
                    .reduce((s, a) => s + Number(a.assembledSets || 0), 0) ||
                (o.status === 'Dispatched' ? ordered : 0);

            return {
                piNo: o.piNo || 'N/A',
                customer: o.name || '-',
                ordered,
                assembled,
                dispatched
            };
        });
        const maxVal = Math.max(10, ...bars.flatMap((b) => [b.ordered, b.assembled, b.dispatched]));
        return { bars, maxVal };
    }, [orders, assemblies]);

    // Filtered Bottom Table Records
    const filteredOrders = useMemo(() => {
        const term = searchTerm.toLowerCase().trim();
        return orders
            .filter(
                (o) =>
                    !term ||
                    o.piNo?.toLowerCase().includes(term) ||
                    o.name?.toLowerCase().includes(term) ||
                    o.partyCode?.toLowerCase().includes(term) ||
                    o.city?.toLowerCase().includes(term)
            )
            .slice(0, 8);
    }, [orders, searchTerm]);

    const filteredDispatches = useMemo(() => {
        const term = searchTerm.toLowerCase().trim();
        return allDispatches
            .filter(
                (a) =>
                    !term ||
                    a.batchNo?.toLowerCase().includes(term) ||
                    a.piNo?.toLowerCase().includes(term) ||
                    a.customerName?.toLowerCase().includes(term) ||
                    a.dispatchCity?.toLowerCase().includes(term) ||
                    a.transportName?.toLowerCase().includes(term)
            )
            .slice(0, 8);
    }, [allDispatches, searchTerm]);

    const filteredLowStock = useMemo(() => {
        const term = searchTerm.toLowerCase().trim();
        return metrics.lowStockList
            .filter(
                (item) =>
                    !term ||
                    item.name?.toLowerCase().includes(term) ||
                    item.itemCode?.toLowerCase().includes(term) ||
                    item.groupName?.toLowerCase().includes(term)
            )
            .slice(0, 10);
    }, [metrics.lowStockList, searchTerm]);

    // Donut Segments Math for Inventory Breakdown
    const donutData = useMemo(() => {
        const useVal = metrics.categoryBreakdown.some((c) => c.value > 0);
        const total = metrics.categoryBreakdown.reduce((s, c) => s + (useVal ? c.value : c.count), 0);
        const radius = 42;
        const circumference = 2 * Math.PI * radius;
        const segments = metrics.categoryBreakdown.slice(0, 6).reduce((acc, cat) => {
            const metric = useVal ? cat.value : cat.count;
            const ratio = total > 0 ? metric / total : 0;
            const dash = ratio * circumference;
            const prevOffset = acc.length > 0 ? acc[acc.length - 1]._nextOffset : 0;
            acc.push({
                ...cat,
                pct: Math.round(ratio * 100),
                stroke: (CATEGORY_COLORS[cat.name] || CATEGORY_COLORS.Other).stroke,
                bar: (CATEGORY_COLORS[cat.name] || CATEGORY_COLORS.Other).bar,
                dashArray: `${dash} ${circumference}`,
                dashOffset: -prevOffset,
                _nextOffset: prevOffset + dash
            });
            return acc;
        }, []);

        return { segments, radius, circumference, useVal };
    }, [metrics.categoryBreakdown]);

    return (
        <div className="space-y-3 w-full min-w-0 pb-6">
            {/* EPlus Hybrid Dashboard Header Bar + Sub-Tabs + Period Selector */}
            <div className="bg-white rounded-md border border-slate-300 px-3.5 py-2.5 shadow-2xs space-y-2.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                            Business Dashboard
                        </h1>
                        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-[10px] font-extrabold text-slate-700 uppercase">
                            {periodDays === 'all' ? 'All Time' : `${periodDays} Days`}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase">
                            Live Sync
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[11px]">
                            <Calendar className="w-3.5 h-3.5 text-slate-500" />
                            <span className="font-bold text-slate-500 uppercase text-[10px]">Period</span>
                            <select
                                value={periodDays}
                                onChange={(e) => setPeriodDays(e.target.value)}
                                className="bg-transparent font-bold text-slate-800 outline-none cursor-pointer"
                            >
                                <option value="7">7 Days</option>
                                <option value="30">30 Days</option>
                                <option value="90">90 Days</option>
                                <option value="all">All Time</option>
                            </select>
                        </div>

                        <button
                            type="button"
                            onClick={() => queryClient.invalidateQueries()}
                            className="p-1.5 border border-slate-300 rounded bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
                            title="Refresh Dashboard Data"
                        >
                            <RefreshCw className="w-3.5 h-3.5" />
                        </button>

                        <button
                            type="button"
                            onClick={() => navigate('/orders')}
                            className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded shadow-2xs transition-colors cursor-pointer"
                        >
                            <Plus className="w-3.5 h-3.5" /> New Order
                        </button>
                        <button
                            type="button"
                            onClick={() => navigate('/dispatch')}
                            className="flex items-center gap-1 px-3 py-1.5 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 text-xs font-bold rounded transition-colors cursor-pointer"
                        >
                            <Truck className="w-3.5 h-3.5" /> Dispatch Log
                        </button>
                    </div>
                </div>

                {/* EPlus Sub-Tabs */}
                <div className="flex items-center gap-1 border-t border-slate-200 pt-2 overflow-x-auto no-scrollbar">
                    {[
                        { key: 'overview', label: 'Overview' },
                        { key: 'pipeline', label: 'Production & Dispatch Trend' },
                        { key: 'stock', label: 'Inventory & Alerts' }
                    ].map((t) => (
                        <button
                            key={t.key}
                            type="button"
                            onClick={() => setDashViewTab(t.key)}
                            className={`px-3 py-1 rounded text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                                dashViewTab === t.key
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                            }`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* 6 Compact EPlus KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
                <KpiCard
                    title="Customers"
                    value={metrics.customerCount}
                    subtitle="Active Parties"
                    valueClass="text-indigo-700"
                    toneClass="bg-indigo-50 text-indigo-600 border-indigo-200"
                    onClick={() => navigate('/customers')}
                >
                    <Users className="w-4 h-4" />
                </KpiCard>
                <KpiCard
                    title="Pending PIs"
                    value={metrics.pendingOrders}
                    subtitle={`${orders.length} Period PIs`}
                    valueClass="text-amber-700"
                    toneClass="bg-amber-50 text-amber-600 border-amber-200"
                    onClick={() => navigate('/orders')}
                >
                    <ShoppingCart className="w-4 h-4" />
                </KpiCard>
                <KpiCard
                    title="In Process"
                    value={metrics.activeMfg}
                    subtitle="Active Flows"
                    valueClass="text-blue-700"
                    toneClass="bg-blue-50 text-blue-600 border-blue-200"
                    onClick={() => navigate('/process')}
                >
                    <Factory className="w-4 h-4" />
                </KpiCard>
                <KpiCard
                    title="Stock Value"
                    value={formatINR(metrics.valuation)}
                    subtitle={`${inventory.length} Groups`}
                    valueClass="text-emerald-700"
                    toneClass="bg-emerald-50 text-emerald-600 border-emerald-200"
                    onClick={() => navigate('/inventory')}
                >
                    <IndianRupee className="w-4 h-4" />
                </KpiCard>
                <KpiCard
                    title="Master BOMs"
                    value={metrics.bomCount}
                    subtitle="Product Recipes"
                    valueClass="text-slate-900"
                    toneClass="bg-slate-100 text-slate-700 border-slate-300"
                    onClick={() => navigate('/BOM')}
                >
                    <Boxes className="w-4 h-4" />
                </KpiCard>
                <KpiCard
                    title="Low Stock"
                    value={metrics.lowStockCount}
                    subtitle="SKUs ≤ Min Qty"
                    valueClass="text-rose-700"
                    toneClass="bg-rose-50 text-rose-600 border-rose-200"
                    onClick={() => {
                        setDashViewTab('overview');
                        setActiveTab('lowstock');
                    }}
                >
                    <AlertTriangle className="w-4 h-4" />
                </KpiCard>
            </div>

            {/* Live Finance Strip (Closed-Loop Accounting Link) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                <button
                    type="button"
                    onClick={() => navigate('/billing')}
                    className="bg-white border border-slate-300 hover:border-[#0f2942] rounded-md px-3 py-2 flex items-center justify-between text-left shadow-2xs cursor-pointer transition-colors"
                >
                    <div className="min-w-0">
                        <div className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Sales Billed</div>
                        <div className="text-sm sm:text-base font-black text-[#0f2942] tabular-nums truncate">{formatINR(finSummary.salesTotal)}</div>
                    </div>
                    <BookOpen className="w-4 h-4 text-[#0d9488] shrink-0" />
                </button>
                <button
                    type="button"
                    onClick={() => navigate('/ledger')}
                    className="bg-white border border-slate-300 hover:border-emerald-500 rounded-md px-3 py-2 flex items-center justify-between text-left shadow-2xs cursor-pointer transition-colors"
                >
                    <div className="min-w-0">
                        <div className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Receivable (Dr)</div>
                        <div className="text-sm sm:text-base font-black text-emerald-700 tabular-nums truncate">{formatINR(finSummary.totalReceivable)}</div>
                    </div>
                    <ArrowDownLeft className="w-4 h-4 text-emerald-600 shrink-0" />
                </button>
                <button
                    type="button"
                    onClick={() => navigate('/ledger')}
                    className="bg-white border border-slate-300 hover:border-rose-500 rounded-md px-3 py-2 flex items-center justify-between text-left shadow-2xs cursor-pointer transition-colors"
                >
                    <div className="min-w-0">
                        <div className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Payable (Cr)</div>
                        <div className="text-sm sm:text-base font-black text-rose-700 tabular-nums truncate">{formatINR(finSummary.totalPayable)}</div>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-rose-600 shrink-0" />
                </button>
                <button
                    type="button"
                    onClick={() => navigate('/ledger')}
                    className="bg-white border border-slate-300 hover:border-[#0d9488] rounded-md px-3 py-2 flex items-center justify-between text-left shadow-2xs cursor-pointer transition-colors"
                >
                    <div className="min-w-0">
                        <div className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Cash &amp; Bank</div>
                        <div className="text-sm sm:text-base font-black text-[#0f2942] tabular-nums truncate">
                            {formatINR(Number(finSummary.cashBalance || 0) + Number(finSummary.bankBalance || 0))}
                        </div>
                    </div>
                    <Wallet className="w-4 h-4 text-[#0f2942] shrink-0" />
                </button>
            </div>

            {/* Interactive Graphs Section */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
                {/* Graph 1: Order Production & Dispatch Pipeline */}
                {(dashViewTab === 'overview' || dashViewTab === 'pipeline') && (
                <div className="xl:col-span-12 bg-white rounded-md border border-slate-300 p-3.5 shadow-2xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl shrink-0">
                                <Layers className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                                <h2 className="text-sm font-black text-slate-800">Order & Manufacturing Pipeline</h2>
                                <p className="text-xs text-slate-500">Live progression from PI entry to final dispatch ({pipeline.totalOrders} {pipeline.totalOrders === 1 ? 'Order' : 'Orders'} • {pipeline.totalSets} Sets)</p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/assembling')}
                            className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 self-start sm:self-auto shrink-0"
                        >
                            Open Assembly <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                    </div>

                    {/* Segmented Bar */}
                    <div className="w-full h-3.5 bg-slate-100 rounded-full overflow-hidden flex">
                        {pipeline.stages.map((st) =>
                            st.count > 0 ? (
                                <div
                                    key={st.key}
                                    style={{ width: `${Math.max(st.pct, 4)}%` }}
                                    className={`${st.color} h-full transition-all duration-500 border-r border-white last:border-r-0`}
                                    title={`${st.label}: ${st.count} orders (${st.pct}%)`}
                                />
                            ) : null
                        )}
                    </div>

                    {/* Stage Cards */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        {pipeline.stages.map((st) => (
                            <div key={st.key} className={`p-3 rounded-xl ${st.bg} border border-slate-200/60 flex items-center justify-between gap-2`}>
                                <div className="min-w-0">
                                    <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase truncate">{st.label}</div>
                                    <div className={`text-base sm:text-lg font-black ${st.text}`}>{st.count} {st.count === 1 ? 'Order' : 'Orders'}</div>
                                    <div className="text-[11px] font-semibold text-slate-600">{st.sets} Sets</div>
                                </div>
                                <div className="text-xs font-black text-slate-700 bg-white/80 px-2 py-1 rounded-lg border border-slate-200/70 shrink-0">
                                    {st.pct}%
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
                )}

                {/* Graph 2: Order vs Assembly vs Dispatch Grouped Bar Chart */}
                {(dashViewTab === 'overview' || dashViewTab === 'pipeline') && (
                <div className={`${dashViewTab === 'pipeline' ? 'xl:col-span-12' : 'xl:col-span-6'} bg-white rounded-md border border-slate-300 p-3.5 shadow-2xs flex flex-col justify-between min-w-0`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl shrink-0">
                                <TrendingUp className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                                <h2 className="text-sm font-black text-slate-800 truncate">Order vs Assembly vs Dispatch (Sets)</h2>
                                <p className="text-xs text-slate-500">Latest {orderChartData.bars.length} orders production throughput</p>
                            </div>
                        </div>

                        <div className="flex items-center gap-3 text-[11px] font-bold">
                            <span className="inline-flex items-center gap-1 text-slate-600">
                                <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> Ordered
                            </span>
                            <span className="inline-flex items-center gap-1 text-slate-600">
                                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600" /> Assembled
                            </span>
                            <span className="inline-flex items-center gap-1 text-slate-600">
                                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Dispatched
                            </span>
                        </div>
                    </div>

                    {orderChartData.bars.length === 0 ? (
                        <div className="h-52 flex items-center justify-center text-xs text-slate-400 bg-slate-50 rounded-xl">
                            No orders available yet to plot chart.
                        </div>
                    ) : (
                        <div className="relative">
                            {hoveredBarIdx !== null && orderChartData.bars[hoveredBarIdx] && (
                                <div className="mb-2 px-3 py-1.5 bg-slate-900 text-white rounded-lg text-[11px] flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-bold">
                                        {orderChartData.bars[hoveredBarIdx].piNo} • {orderChartData.bars[hoveredBarIdx].customer}
                                    </span>
                                    <span className="font-semibold text-slate-200">
                                        Ordered: {orderChartData.bars[hoveredBarIdx].ordered} | Assembled: {orderChartData.bars[hoveredBarIdx].assembled} | Dispatched: {orderChartData.bars[hoveredBarIdx].dispatched}
                                    </span>
                                </div>
                            )}

                            <svg viewBox="0 0 600 220" className="w-full h-52 overflow-visible">
                                {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
                                    const y = 180 - frac * 150;
                                    const label = Math.round(frac * orderChartData.maxVal);
                                    return (
                                        <g key={idx}>
                                            <line x1="36" y1={y} x2="590" y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                                            <text x="30" y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-semibold">
                                                {label}
                                            </text>
                                        </g>
                                    );
                                })}

                                {orderChartData.bars.map((b, i) => {
                                    const groupWidth = 540 / Math.max(orderChartData.bars.length, 1);
                                    const baseX = 48 + i * groupWidth + (groupWidth - 44) / 2;
                                    const hOrd = (b.ordered / orderChartData.maxVal) * 150;
                                    const hAsm = (b.assembled / orderChartData.maxVal) * 150;
                                    const hDsp = (b.dispatched / orderChartData.maxVal) * 150;

                                    return (
                                        <g
                                            key={b.piNo + i}
                                            className="cursor-pointer"
                                            onMouseEnter={() => setHoveredBarIdx(i)}
                                            onMouseLeave={() => setHoveredBarIdx(null)}
                                        >
                                            <rect
                                                x={baseX - 6}
                                                y="20"
                                                width="56"
                                                height="170"
                                                rx="6"
                                                fill={hoveredBarIdx === i ? '#f1f5f9' : 'transparent'}
                                            />
                                            <rect x={baseX} y={180 - hOrd} width="12" height={Math.max(hOrd, 2)} rx="3" fill="#3b82f6" />
                                            <rect x={baseX + 15} y={180 - hAsm} width="12" height={Math.max(hAsm, 2)} rx="3" fill="#4f46e5" />
                                            <rect x={baseX + 30} y={180 - hDsp} width="12" height={Math.max(hDsp, 2)} rx="3" fill="#10b981" />
                                            <text
                                                x={baseX + 21}
                                                y="200"
                                                textAnchor="middle"
                                                className="fill-slate-600 text-[10px] font-bold"
                                            >
                                                {b.piNo.length > 14 ? `${b.piNo.slice(0, 13)}…` : b.piNo}
                                            </text>
                                        </g>
                                    );
                                })}
                            </svg>
                        </div>
                    )}
                </div>
                )}

                {/* Graph 3: Inventory Valuation & Category Donut Breakdown — Responsive Zero-Overlap Layout */}
                {(dashViewTab === 'overview' || dashViewTab === 'stock') && (
                <div className={`${dashViewTab === 'stock' ? 'xl:col-span-12' : 'xl:col-span-6'} bg-white rounded-md border border-slate-300 p-3.5 shadow-2xs flex flex-col justify-between min-w-0`}>
                    <div className="flex items-center justify-between gap-2 mb-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl shrink-0">
                                <PieChart className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                                <h2 className="text-sm font-black text-slate-800 truncate">Inventory Category Split</h2>
                                <p className="text-xs text-slate-500">By {donutData.useVal ? 'stock valuation (₹)' : 'active SKU count'}</p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/inventory')}
                            className="text-xs font-bold text-emerald-700 hover:text-emerald-900 shrink-0"
                        >
                            View Stock →
                        </button>
                    </div>

                    {donutData.segments.length === 0 ? (
                        <div className="h-52 flex items-center justify-center text-xs text-slate-400 bg-slate-50 rounded-xl">
                            No inventory items recorded yet.
                        </div>
                    ) : (
                        <div className="flex flex-col sm:flex-row items-center gap-5 my-auto">
                            <div className="relative w-36 h-36 sm:w-40 sm:h-40 shrink-0">
                                <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
                                    <circle cx="55" cy="55" r={donutData.radius} fill="none" stroke="#f1f5f9" strokeWidth="14" />
                                    {donutData.segments.map((seg) => (
                                        <circle
                                            key={seg.name}
                                            cx="55"
                                            cy="55"
                                            r={donutData.radius}
                                            fill="none"
                                            stroke={seg.stroke}
                                            strokeWidth="14"
                                            strokeDasharray={seg.dashArray}
                                            strokeDashoffset={seg.dashOffset}
                                        />
                                    ))}
                                </svg>
                                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase">Total</span>
                                    <span className="text-xs sm:text-sm font-black text-slate-800">{formatINR(metrics.valuation)}</span>
                                </div>
                            </div>

                            <div className="flex-1 w-full min-w-0 space-y-2.5">
                                {donutData.segments.map((seg) => (
                                    <div key={seg.name} className="space-y-1">
                                        <div className="flex items-center justify-between gap-2 text-xs">
                                            <span className="flex items-center gap-1.5 font-bold text-slate-700 truncate min-w-0">
                                                <span className={`w-2 h-2 rounded-full ${seg.bar} shrink-0`} />
                                                <span className="truncate">{seg.name}</span>
                                                <span className="text-[10px] text-slate-400 font-semibold shrink-0">({seg.count})</span>
                                            </span>
                                            <span className="font-bold text-slate-900 whitespace-nowrap shrink-0">
                                                {formatINR(seg.value)} <span className="text-slate-400 font-semibold">• {seg.pct}%</span>
                                            </span>
                                        </div>
                                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                            <div className={`${seg.bar} h-full rounded-full`} style={{ width: seg.pct > 0 ? `${Math.max(seg.pct, 4)}%` : '0%' }} />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
                )}
            </div>

            {/* Bottom Activity Tabs & Search */}
            <div className="bg-white rounded-md border border-slate-300 shadow-2xs overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-col md:flex-row justify-between md:items-center gap-2.5">
                    <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl">
                        <button
                            type="button"
                            onClick={() => setActiveTab('orders')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                activeTab === 'orders' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-800'
                            }`}
                        >
                            Recent Orders ({orders.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('dispatches')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                activeTab === 'dispatches' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600 hover:text-slate-800'
                            }`}
                        >
                            Recent Dispatches ({allDispatches.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('lowstock')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                activeTab === 'lowstock' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-800'
                            }`}
                        >
                            Low Stock Alerts ({metrics.lowStockCount})
                        </button>
                    </div>

                    <div className="relative w-full md:w-72">
                        <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                        <input
                            type="text"
                            placeholder="Filter orders, dispatches or stock..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                        />
                    </div>
                </div>

                {activeTab === 'orders' && (
                    <>
                        {/* Mobile Cards */}
                        <div className="block md:hidden divide-y divide-slate-100">
                            {filteredOrders.map((o) => {
                                const qty = (o.items || []).reduce((s, i) => s + Number(i.qty || 0), 0);
                                const codes = (o.items || []).map((i) => i.rudraCode).filter(Boolean).join(', ');
                                return (
                                    <div key={o._id} onClick={() => navigate('/orders')} className="p-3.5 space-y-1.5 hover:bg-slate-50 cursor-pointer">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-bold text-indigo-600 text-xs">{o.piNo || 'N/A'}</span>
                                            <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full uppercase ${
                                                o.status === 'Dispatched'
                                                    ? 'bg-emerald-100 text-emerald-700'
                                                    : o.status === 'Ready for Assembly'
                                                    ? 'bg-indigo-100 text-indigo-700'
                                                    : o.status === 'Approved'
                                                    ? 'bg-blue-100 text-blue-700'
                                                    : 'bg-amber-100 text-amber-800'
                                            }`}>
                                                {o.status || 'Pending'}
                                            </span>
                                        </div>
                                        <div className="text-xs font-semibold text-slate-800">
                                            {o.name} {o.city ? `• ${o.city}` : ''}
                                        </div>
                                        <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                                            <span className="font-bold text-blue-600 truncate">{codes || '-'}</span>
                                            <span className="font-bold shrink-0">{qty} Sets</span>
                                        </div>
                                    </div>
                                );
                            })}
                            {filteredOrders.length === 0 && (
                                <div className="p-8 text-center text-slate-400 text-xs">
                                    {dashLoading ? 'Loading orders...' : 'No orders found.'}
                                </div>
                            )}
                        </div>

                        {/* Desktop Table */}
                        <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-left border-collapse min-w-[640px]">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase">
                                        <th className="p-3.5">PI No.</th>
                                        <th className="p-3.5">Customer & City</th>
                                        <th className="p-3.5">Products (Rudra Code)</th>
                                        <th className="p-3.5 text-center">Qty</th>
                                        <th className="p-3.5 text-right">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                                    {filteredOrders.map((o) => {
                                        const qty = (o.items || []).reduce((s, i) => s + Number(i.qty || 0), 0);
                                        const codes = (o.items || []).map((i) => formatOrderProductName(i, o.partyCode)).filter(Boolean).join(', ');
                                        return (
                                            <tr key={o._id} onClick={() => navigate('/orders')} className="hover:bg-blue-50/40 cursor-pointer">
                                                <td className="px-3 py-2 font-bold text-indigo-600">{o.piNo || 'N/A'}</td>
                                                <td className="px-3 py-2">
                                                    <div className="font-semibold text-slate-800">{o.name}</div>
                                                    <div className="text-[11px] text-slate-400">{o.partyCode || '-'}{o.city ? ` • ${o.city}` : ''}</div>
                                                </td>
                                                <td className="px-3 py-2 font-semibold text-blue-700 text-xs">{codes || '-'}</td>
                                                <td className="px-3 py-2 text-center font-bold text-slate-700">{qty}</td>
                                                <td className="px-3 py-2 text-right">
                                                    <span className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full uppercase ${
                                                        o.status === 'Dispatched'
                                                            ? 'bg-emerald-100 text-emerald-700'
                                                            : o.status === 'Ready for Assembly'
                                                            ? 'bg-indigo-100 text-indigo-700'
                                                            : o.status === 'Approved'
                                                            ? 'bg-blue-100 text-blue-700'
                                                            : 'bg-amber-100 text-amber-800'
                                                    }`}>
                                                        {o.status || 'Pending'}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {filteredOrders.length === 0 && (
                                        <tr>
                                            <td colSpan={5} className="p-8 text-center text-slate-400 text-xs">
                                                {dashLoading ? 'Loading orders...' : 'No orders found.'}
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}

                {activeTab === 'dispatches' && (
                    <>
                        {/* Mobile Cards */}
                        <div className="block md:hidden divide-y divide-slate-100">
                            {filteredDispatches.map((a) => (
                                <div key={a._id} onClick={() => navigate('/dispatch')} className="p-3.5 space-y-1.5 hover:bg-slate-50 cursor-pointer">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-indigo-600 text-xs">{a.batchNo} • {a.piNo}</span>
                                        <span className="font-bold text-emerald-700 text-xs">{a.assembledSets} Sets</span>
                                    </div>
                                    <div className="text-xs font-semibold text-slate-800">
                                        {a.customerName} • <span className="text-blue-600">{a.finishedItemCode}</span>
                                    </div>
                                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                                        <span>📍 {a.dispatchCity || '-'} • 🚚 {a.transportName || '-'}</span>
                                        <span>
                                            {a.dispatchedAt
                                                ? new Date(a.dispatchedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
                                                : '-'}
                                        </span>
                                    </div>
                                </div>
                            ))}
                            {filteredDispatches.length === 0 && (
                                <div className="p-8 text-center text-slate-400 text-xs">
                                    No dispatched batches found yet.
                                </div>
                            )}
                        </div>

                        {/* Desktop Table */}
                        <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-left border-collapse min-w-[640px]">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase">
                                        <th className="p-3.5">Batch & PI</th>
                                        <th className="p-3.5">Customer & Code</th>
                                        <th className="p-3.5 text-center">Dispatched Qty</th>
                                        <th className="p-3.5">City & Transport</th>
                                        <th className="p-3.5 text-right">Date & Time</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                                    {filteredDispatches.map((a) => (
                                        <tr key={a._id} onClick={() => navigate('/dispatch')} className="hover:bg-slate-50 cursor-pointer">
                                            <td className="p-3.5">
                                                <span className="font-bold text-indigo-600">{a.batchNo}</span>
                                                <span className="text-xs text-slate-400 block">{a.piNo}</span>
                                            </td>
                                            <td className="p-3.5">
                                                <div className="font-semibold text-slate-800">{a.customerName}</div>
                                                <div className="text-xs font-bold text-blue-600">{a.finishedItemCode}</div>
                                            </td>
                                            <td className="p-3.5 text-center font-bold text-emerald-700">
                                                {a.assembledSets} Sets{a.totalBoxes > 0 ? ` (${a.totalBoxes} Box)` : ''}
                                            </td>
                                            <td className="p-3.5 text-xs font-semibold text-slate-700">
                                                <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3 text-emerald-600" /> {a.dispatchCity || '-'}</span>
                                                <span className="mx-1.5 text-slate-300">•</span>
                                                <span>{a.transportName || '-'}</span>
                                            </td>
                                            <td className="p-3.5 text-right text-xs text-slate-500">
                                                {a.dispatchedAt ? (
                                                    <span className="inline-flex items-center gap-1">
                                                        <Clock className="w-3 h-3 text-slate-400" />
                                                        {new Date(a.dispatchedAt).toLocaleString('en-IN', {
                                                            day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
                                                        })}
                                                    </span>
                                                ) : '-'}
                                            </td>
                                        </tr>
                                    ))}
                                    {filteredDispatches.length === 0 && (
                                        <tr>
                                            <td colSpan={5} className="p-8 text-center text-slate-400 text-xs">
                                                No dispatched batches found yet.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}

                {activeTab === 'lowstock' && (
                    <>
                        {/* Mobile Cards */}
                        <div className="block md:hidden divide-y divide-slate-100">
                            {filteredLowStock.map((item, idx) => (
                                <div key={item._id || idx} onClick={() => navigate('/inventory')} className="p-3.5 flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer">
                                    <div className="min-w-0">
                                        <div className="text-xs font-bold text-indigo-600">{item.itemCode || '-'}</div>
                                        <div className="text-xs font-semibold text-slate-800 truncate">{item.name}</div>
                                        <div className="text-[11px] text-slate-400 truncate">{item.groupName || '-'} • {item.category || '-'}</div>
                                    </div>
                                    <span className="px-2.5 py-0.5 bg-rose-100 text-rose-700 font-bold rounded-full text-xs shrink-0">
                                        {item.stock} {item.uom || 'Pcs'}
                                    </span>
                                </div>
                            ))}
                            {filteredLowStock.length === 0 && (
                                <div className="p-8 text-center text-emerald-600 text-xs font-semibold">
                                    All inventory items are well stocked (above 10 units).
                                </div>
                            )}
                        </div>

                        {/* Desktop Table */}
                        <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-left border-collapse min-w-[600px]">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase">
                                        <th className="p-3.5">Item Code</th>
                                        <th className="p-3.5">Name</th>
                                        <th className="p-3.5">Group / Category</th>
                                        <th className="p-3.5 text-right">Current Stock</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                                    {filteredLowStock.map((item, idx) => (
                                        <tr key={item._id || idx} onClick={() => navigate('/inventory')} className="hover:bg-slate-50 cursor-pointer">
                                            <td className="p-3.5 font-bold text-indigo-600">{item.itemCode || '-'}</td>
                                            <td className="p-3.5 font-semibold text-slate-800">{item.name}</td>
                                            <td className="p-3.5 text-xs text-slate-500">{item.groupName || '-'} • {item.category || '-'}</td>
                                            <td className="p-3.5 text-right">
                                                <span className="px-2.5 py-0.5 bg-rose-100 text-rose-700 font-bold rounded-full text-xs">
                                                    {item.stock} {item.uom || 'Pcs'}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                    {filteredLowStock.length === 0 && (
                                        <tr>
                                            <td colSpan={4} className="p-8 text-center text-emerald-600 text-xs font-semibold">
                                                All inventory items are well stocked (above 10 units).
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
