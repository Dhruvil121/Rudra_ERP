import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Users, ShoppingCart, Factory, IndianRupee, Boxes, AlertTriangle,
    Search, ArrowUpRight, Package, Truck, Printer, Layers, TrendingUp,
    PieChart, CheckCircle2, Clock, Plus
} from 'lucide-react';
import { useDashboard } from '../hooks/useDashboardData';
import { useOrders } from '../hooks/useOrderData';
import { useCustomerList } from '../hooks/useCustomerData';
import { useInventory } from '../hooks/useInventoryData';
import { useBOMs } from '../hooks/useBOMMasterData';
import { useAssemblies } from '../hooks/useAssemblingData';

const formatINR = (num) => {
    const val = Number(num || 0);
    if (val >= 10000000) return `₹${(val / 10000000).toFixed(2)} Cr`;
    if (val >= 100000) return `₹${(val / 100000).toFixed(2)} L`;
    return `₹${Math.round(val).toLocaleString('en-IN')}`;
};

const CATEGORY_COLORS = {
    'Raw Material': { bar: 'bg-orange-500', stroke: '#f97316', badge: 'bg-orange-50 text-orange-700' },
    'Semi-Finished': { bar: 'bg-blue-500', stroke: '#3b82f6', badge: 'bg-blue-50 text-blue-700' },
    'After-Market': { bar: 'bg-emerald-500', stroke: '#10b981', badge: 'bg-emerald-50 text-emerald-700' },
    'Packaging': { bar: 'bg-amber-500', stroke: '#f59e0b', badge: 'bg-amber-50 text-amber-800' },
    'Finished Good': { bar: 'bg-indigo-600', stroke: '#4f46e5', badge: 'bg-indigo-50 text-indigo-700' },
    'Rejected': { bar: 'bg-rose-500', stroke: '#f43f5e', badge: 'bg-rose-50 text-rose-700' },
    'Other': { bar: 'bg-slate-400', stroke: '#94a3b8', badge: 'bg-slate-100 text-slate-700' }
};

function KpiCard({ title, value, subtitle, icon: Icon, gradient, onClick }) {
    return (
        <div
            onClick={onClick}
            className={`group bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-xs hover:shadow-md hover:border-slate-300 transition-all ${onClick ? 'cursor-pointer' : ''}`}
        >
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider truncate">{title}</p>
                    <h3 className="text-lg sm:text-2xl font-black text-slate-800 mt-1 truncate">{value}</h3>
                    {subtitle && (
                        <p className="text-[11px] font-medium text-slate-500 mt-0.5 truncate">{subtitle}</p>
                    )}
                </div>
                <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${gradient} text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform`}>
                    <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
            </div>
        </div>
    );
}

export default function Dashboard() {
    const navigate = useNavigate();
    const { data: dashData, isLoading: dashLoading } = useDashboard();
    const { data: orders = [] } = useOrders();
    const { data: customers = [] } = useCustomerList();
    const { data: inventory = [] } = useInventory();
    const { data: boms = [] } = useBOMs();
    const { data: assemblies = [] } = useAssemblies();

    const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'dispatches' | 'lowstock'
    const [searchTerm, setSearchTerm] = useState('');
    const [hoveredBarIdx, setHoveredBarIdx] = useState(null);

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

                if (stock <= 10) {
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

    // Pipeline Funnel Breakdown
    const pipeline = useMemo(() => {
        const dispatchedOrders = orders.filter((o) => o.status === 'Dispatched');
        const assembledNotDispatched = orders.filter((o) => o.status !== 'Dispatched' && o.inventorySynced);
        const inProgressOrders = orders.filter((o) => o.status === 'Approved' && !o.inventorySynced);
        const pendingOrders = orders.filter((o) => !o.status || o.status === 'Pending');

        const sumSets = (arr) =>
            arr.reduce((s, o) => s + (o.items || []).reduce((acc, i) => acc + Number(i.qty || 0), 0), 0);

        const stages = [
            { key: 'pending', label: 'Pending PI', count: pendingOrders.length, sets: sumSets(pendingOrders), color: 'bg-amber-500', text: 'text-amber-700', bg: 'bg-amber-50' },
            { key: 'process', label: 'Approved / In Process', count: inProgressOrders.length, sets: sumSets(inProgressOrders), color: 'bg-blue-600', text: 'text-blue-700', bg: 'bg-blue-50' },
            { key: 'assembled', label: 'Packed / Ready', count: assembledNotDispatched.length, sets: sumSets(assembledNotDispatched), color: 'bg-indigo-600', text: 'text-indigo-700', bg: 'bg-indigo-50' },
            { key: 'dispatched', label: 'Dispatched', count: dispatchedOrders.length, sets: sumSets(dispatchedOrders), color: 'bg-emerald-600', text: 'text-emerald-700', bg: 'bg-emerald-50' }
        ];

        const totalOrdersCount = Math.max(orders.length, 1);
        return {
            stages: stages.map((st) => ({
                ...st,
                pct: Math.round((st.count / totalOrdersCount) * 100)
            })),
            totalOrders: orders.length,
            totalSets: sumSets(orders)
        };
    }, [orders]);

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
        return assemblies
            .filter((a) => a.status === 'Dispatched')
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
    }, [assemblies, searchTerm]);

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
        const total = metrics.categoryBreakdown.reduce((s, c) => s + (c.value > 0 ? c.value : c.count), 0);
        const useVal = metrics.categoryBreakdown.some((c) => c.value > 0);
        const radius = 42;
        const circumference = 2 * Math.PI * radius;
        let offset = 0;

        const segments = metrics.categoryBreakdown.slice(0, 6).map((cat) => {
            const metric = useVal ? cat.value : cat.count;
            const ratio = total > 0 ? metric / total : 0;
            const dash = ratio * circumference;
            const seg = {
                ...cat,
                pct: Math.round(ratio * 100),
                stroke: (CATEGORY_COLORS[cat.name] || CATEGORY_COLORS.Other).stroke,
                bar: (CATEGORY_COLORS[cat.name] || CATEGORY_COLORS.Other).bar,
                dashArray: `${dash} ${circumference}`,
                dashOffset: -offset
            };
            offset += dash;
            return seg;
        });

        return { segments, radius, circumference, useVal };
    }, [metrics.categoryBreakdown]);

    return (
        <div className="space-y-6 max-w-7xl mx-auto pb-16 w-full min-w-0">
            {/* Executive Header */}
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-4 border-b border-slate-200">
                <div>
                    <div className="flex items-center gap-2">
                        <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                            Rudra ERP Command Center
                        </h1>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase">
                            Live Sync
                        </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        Real-time orders, production pipeline, assembly throughput & dispatch analytics
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => navigate('/orders')}
                        className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors"
                    >
                        <Plus className="w-3.5 h-3.5" /> New Order
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate('/dispatch')}
                        className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold rounded-lg transition-colors"
                    >
                        <Truck className="w-3.5 h-3.5" /> Dispatch Log
                    </button>
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold rounded-lg shadow-xs transition-colors"
                    >
                        <Printer className="w-3.5 h-3.5 text-slate-500" /> Print Summary
                    </button>
                </div>
            </div>

            {/* 6 Executive KPI Cards */}
            <div className="no-print grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                <KpiCard
                    title="Customers"
                    value={metrics.customerCount}
                    subtitle="Active Parties"
                    icon={Users}
                    gradient="bg-gradient-to-br from-purple-500 to-indigo-600"
                    onClick={() => navigate('/customers')}
                />
                <KpiCard
                    title="Pending Orders"
                    value={metrics.pendingOrders}
                    subtitle={`${orders.length} Total PIs`}
                    icon={ShoppingCart}
                    gradient="bg-gradient-to-br from-amber-500 to-orange-600"
                    onClick={() => navigate('/orders')}
                />
                <KpiCard
                    title="In Production"
                    value={metrics.activeMfg}
                    subtitle="Active Sequences"
                    icon={Factory}
                    gradient="bg-gradient-to-br from-blue-500 to-cyan-600"
                    onClick={() => navigate('/process')}
                />
                <KpiCard
                    title="Stock Value"
                    value={formatINR(metrics.valuation)}
                    subtitle={`${inventory.length} Groups`}
                    icon={IndianRupee}
                    gradient="bg-gradient-to-br from-emerald-500 to-teal-600"
                    onClick={() => navigate('/inventory')}
                />
                <KpiCard
                    title="Master BOMs"
                    value={metrics.bomCount}
                    subtitle="Product Recipes"
                    icon={Boxes}
                    gradient="bg-gradient-to-br from-indigo-500 to-blue-700"
                    onClick={() => navigate('/bom')}
                />
                <KpiCard
                    title="Low Stock"
                    value={metrics.lowStockCount}
                    subtitle="SKUs ≤ 10 Qty"
                    icon={AlertTriangle}
                    gradient="bg-gradient-to-br from-rose-500 to-red-600"
                    onClick={() => setActiveTab('lowstock')}
                />
            </div>

            {/* Interactive Graphs Section */}
            <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Graph 1: Order Production & Dispatch Pipeline */}
                <div className="lg:col-span-12 bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                                <Layers className="w-4 h-4" />
                            </div>
                            <div>
                                <h2 className="text-sm font-black text-slate-800">Order & Manufacturing Pipeline</h2>
                                <p className="text-xs text-slate-500">Live progression from PI entry to final dispatch ({pipeline.totalOrders} Orders • {pipeline.totalSets} Sets)</p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/assembling')}
                            className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 self-start sm:self-auto"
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
                            <div key={st.key} className={`p-3 rounded-xl ${st.bg} border border-slate-200/60 flex items-center justify-between`}>
                                <div>
                                    <div className="text-[11px] font-bold text-slate-500 uppercase">{st.label}</div>
                                    <div className={`text-lg font-black ${st.text}`}>{st.count} Orders</div>
                                    <div className="text-[11px] font-semibold text-slate-600">{st.sets} Sets</div>
                                </div>
                                <div className="text-xs font-black text-slate-700 bg-white/80 px-2 py-1 rounded-lg border border-slate-200/70">
                                    {st.pct}%
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Graph 2: Order vs Assembly vs Dispatch Grouped Bar Chart */}
                <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                        <div className="flex items-center gap-2.5">
                            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                                <TrendingUp className="w-4 h-4" />
                            </div>
                            <div>
                                <h2 className="text-sm font-black text-slate-800">Order vs Assembly vs Dispatch (Sets)</h2>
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
                            {/* Hover Tooltip Banner */}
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
                                {/* Horizontal Grid Lines */}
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

                                {/* Grouped Bars */}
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
                                                {b.piNo.length > 10 ? `${b.piNo.slice(0, 9)}…` : b.piNo}
                                            </text>
                                        </g>
                                    );
                                })}
                            </svg>
                        </div>
                    )}
                </div>

                {/* Graph 3: Inventory Valuation & Category Donut Breakdown */}
                <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2.5">
                            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                                <PieChart className="w-4 h-4" />
                            </div>
                            <div>
                                <h2 className="text-sm font-black text-slate-800">Inventory Category Split</h2>
                                <p className="text-xs text-slate-500">By {donutData.useVal ? 'stock valuation (₹)' : 'active SKU count'}</p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/inventory')}
                            className="text-xs font-bold text-emerald-700 hover:text-emerald-900"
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
                            <div className="relative w-36 h-36 shrink-0">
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
                                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase">Total</span>
                                    <span className="text-sm font-black text-slate-800">{formatINR(metrics.valuation)}</span>
                                </div>
                            </div>

                            <div className="flex-1 w-full space-y-2">
                                {donutData.segments.map((seg) => (
                                    <div key={seg.name} className="space-y-1">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-bold text-slate-700 truncate">{seg.name} ({seg.count})</span>
                                            <span className="font-bold text-slate-900">{formatINR(seg.value)} • {seg.pct}%</span>
                                        </div>
                                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                            <div className={`${seg.bar} h-full rounded-full`} style={{ width: `${Math.max(seg.pct, 4)}%` }} />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Bottom Activity Tabs & Search */}
            <div className="no-print bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col sm:flex-row justify-between sm:items-center gap-3">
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
                            Recent Dispatches ({assemblies.filter((a) => a.status === 'Dispatched').length})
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

                    <div className="relative w-full sm:w-72">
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
                    <div className="overflow-x-auto">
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
                                    const codes = (o.items || []).map((i) => i.rudraCode).filter(Boolean).join(', ');
                                    return (
                                        <tr key={o._id} onClick={() => navigate('/orders')} className="hover:bg-slate-50 cursor-pointer">
                                            <td className="p-3.5 font-bold text-indigo-600">{o.piNo || 'N/A'}</td>
                                            <td className="p-3.5">
                                                <div className="font-semibold text-slate-800">{o.name}</div>
                                                <div className="text-xs text-slate-400">{o.partyCode || '-'}{o.city ? ` • ${o.city}` : ''}</div>
                                            </td>
                                            <td className="p-3.5 font-semibold text-blue-600">{codes || '-'}</td>
                                            <td className="p-3.5 text-center font-bold text-slate-700">{qty} Sets</td>
                                            <td className="p-3.5 text-right">
                                                <span className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full uppercase ${
                                                    o.status === 'Dispatched'
                                                        ? 'bg-emerald-100 text-emerald-700'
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
                )}

                {activeTab === 'dispatches' && (
                    <div className="overflow-x-auto">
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
                                            {a.assembledSets} Sets ({a.totalBoxes || 0} Box)
                                        </td>
                                        <td className="p-3.5 text-xs font-semibold text-slate-700">
                                            📍 {a.dispatchCity || '-'} • 🚚 {a.transportName || '-'}
                                        </td>
                                        <td className="p-3.5 text-right text-xs text-slate-500">
                                            {a.dispatchedAt
                                                ? new Date(a.dispatchedAt).toLocaleString('en-IN', {
                                                    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
                                                })
                                                : '-'}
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
                )}

                {activeTab === 'lowstock' && (
                    <div className="overflow-x-auto">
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
                )}
            </div>

            {/* Print-Only Executive Summary Sheet */}
            <div className="print-only p-4 space-y-5">
                <div className="flex justify-between items-start border-b-2 border-slate-800 pb-3">
                    <div>
                        <h1 className="text-xl font-black text-slate-900">Rudra Enterprise — Executive ERP Summary</h1>
                        <p className="text-xs text-slate-600">Printed on {new Date().toLocaleString('en-IN')}</p>
                    </div>
                    <div className="text-right text-xs font-bold text-slate-800">
                        <div>Customers: {metrics.customerCount} • BOMs: {metrics.bomCount}</div>
                        <div>Total Valuation: {formatINR(metrics.valuation)}</div>
                    </div>
                </div>

                <div>
                    <h2 className="text-xs font-black uppercase text-slate-700 mb-2">Pipeline Breakdown ({pipeline.totalOrders} Orders)</h2>
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-slate-100 font-bold">
                                <th className="p-2 border border-slate-300">Stage</th>
                                <th className="p-2 border border-slate-300 text-right">Orders</th>
                                <th className="p-2 border border-slate-300 text-right">Total Sets</th>
                                <th className="p-2 border border-slate-300 text-right">Share</th>
                            </tr>
                        </thead>
                        <tbody>
                            {pipeline.stages.map((st) => (
                                <tr key={st.key}>
                                    <td className="p-2 border border-slate-300 font-semibold">{st.label}</td>
                                    <td className="p-2 border border-slate-300 text-right">{st.count}</td>
                                    <td className="p-2 border border-slate-300 text-right">{st.sets}</td>
                                    <td className="p-2 border border-slate-300 text-right">{st.pct}%</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <div>
                    <h2 className="text-xs font-black uppercase text-slate-700 mb-2">Recent Orders</h2>
                    <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                            <tr className="bg-slate-100 font-bold">
                                <th className="p-2 border border-slate-300">PI No.</th>
                                <th className="p-2 border border-slate-300">Customer</th>
                                <th className="p-2 border border-slate-300">City</th>
                                <th className="p-2 border border-slate-300 text-right">Sets</th>
                                <th className="p-2 border border-slate-300">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredOrders.map((o) => (
                                <tr key={o._id}>
                                    <td className="p-2 border border-slate-300 font-bold">{o.piNo}</td>
                                    <td className="p-2 border border-slate-300">{o.name}</td>
                                    <td className="p-2 border border-slate-300">{o.city || '-'}</td>
                                    <td className="p-2 border border-slate-300 text-right">
                                        {(o.items || []).reduce((s, i) => s + Number(i.qty || 0), 0)}
                                    </td>
                                    <td className="p-2 border border-slate-300">{o.status || 'Pending'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
