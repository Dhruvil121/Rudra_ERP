import { useState } from 'react';
import {
    Users, ShoppingCart, Package, Activity, Loader2, ArrowRight,
    LayoutDashboard, FileJson, AlertTriangle, IndianRupee, RefreshCw, Search
} from 'lucide-react';
import { useDashboard } from '../hooks/useDashboardData';
import { useOrders } from '../hooks/useOrderData';
import { useCustomerList } from '../hooks/useCustomerData';
import { useInventory } from '../hooks/useInventoryData';
import { useBOMs } from '../hooks/useBOMMasterData';

export default function DashboardModule({ onNavigate }) {
    const [activeTab, setActiveTab] = useState('orders');
    const [searchTerm, setSearchTerm] = useState('');

    const { data, isLoading, isError, refetch, isFetching } = useDashboard();
    const { data: liveOrders } = useOrders();
    const { data: liveCustomers } = useCustomerList();
    const { data: liveInventory } = useInventory();
    const { data: liveBOMs } = useBOMs();

    if (isLoading) {
        return (
            <div className="w-full">
                <div className="flex justify-center p-12 max-w-7xl mx-auto">
                    <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                </div>
            </div>
        );
    }

    if (isError) {
        return (
            <div className="w-full">
                <div className="max-w-7xl mx-auto p-6 text-red-500 bg-red-50 rounded-xl border border-red-200">
                    Failed to load dashboard metrics.
                </div>
            </div>
        );
    }

    const apiMetrics = data?.metrics || {};

    const actualCustomers = liveCustomers
        ? liveCustomers.filter(c => !c.group || c.group.toLowerCase() === 'sundry_debtors')
        : null;
    const totalCustomers = actualCustomers?.length ?? apiMetrics.customers ?? 0;
    const totalOrders = liveOrders?.length ?? apiMetrics.totalOrders ?? 0;
    const pendingOrders = liveOrders
        ? liveOrders.filter(o => o.status === 'Pending').length
        : (apiMetrics.pendingOrders ?? 0);
    const activeProcesses = apiMetrics.activeProcesses ?? 0;
    const totalBOMs = liveBOMs?.length ?? apiMetrics.bomCount ?? 0;
    const inventoryGroupsCount = liveInventory?.length ?? apiMetrics.inventoryGroups ?? 0;

    let liveValuation = apiMetrics.totalInventoryValuation ?? 0;
    let lowStockList = data?.lowStockItems || [];

    if (liveInventory && liveInventory.length > 0) {
        liveValuation = 0;
        const computedLow = [];
        liveInventory.forEach(group => {
            (group.subItems || []).forEach(sub => {
                const stock = Number(sub.stock || 0);
                const cost = Number(sub.unitCost || 0);
                liveValuation += stock * cost;
                if (stock <= 10) {
                    computedLow.push({
                        _id: sub._id || sub.itemCode,
                        itemCode: sub.itemCode,
                        name: sub.name,
                        category: sub.category,
                        stock,
                        uom: sub.uom,
                        groupName: group.groupName
                    });
                }
            });
        });
        lowStockList = computedLow;
    }

    const recentOrders = ((liveOrders ? liveOrders.slice(0, 8) : data?.recentOrders) || []).filter(
        o =>
            !searchTerm ||
            o.piNo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            o.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            o.partyCode?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const filteredLowStock = lowStockList.filter(
        item =>
            !searchTerm ||
            item.itemCode?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            item.name?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    return (
        <div className="w-full max-w-full min-w-0">
            <div className="space-y-4 max-w-7xl mx-auto w-full max-w-full min-w-0">
                {/* Top Header — Matches BOM Layout */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200 w-full max-w-full">
                    <div className="flex items-center gap-3 min-w-0 max-w-full">
                        <div className="p-2.5 sm:p-3 bg-indigo-100 text-indigo-600 rounded-xl shrink-0">
                            <LayoutDashboard className="w-5 h-5 sm:w-6 sm:h-6" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <h1 className="text-lg sm:text-xl font-bold text-slate-800 break-words">Overview & Factory Metrics</h1>
                            <p className="text-xs sm:text-sm text-slate-500 break-words">
                                Live Orders, BOM Recipes, Active Manufacturing & Inventory Valuation
                            </p>
                        </div>
                    </div>

                    <button
                        onClick={() => refetch()}
                        disabled={isFetching}
                        className="flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 bg-indigo-600 text-white text-xs sm:text-sm font-semibold rounded-lg hover:bg-indigo-700 shadow-sm transition-colors shrink-0 self-start sm:self-auto"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isFetching ? 'animate-spin' : ''}`} />
                        Refresh Metrics
                    </button>
                </div>

                {/* KPI Cards Grid - Compact 2 columns on mobile */}
                <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4 w-full max-w-full">
                    <KpiCard
                        title="Total Customers"
                        value={totalCustomers}
                        subtitle="Registered Clients"
                        icon={<Users className="w-4 h-4 sm:w-5 sm:h-5 text-blue-600" />}
                        bgColor="bg-blue-50"
                        onClick={() => onNavigate && onNavigate('customer')}
                    />
                    <KpiCard
                        title="Pending Orders (PI)"
                        value={pendingOrders}
                        subtitle={`${totalOrders} Total Orders`}
                        icon={<ShoppingCart className="w-4 h-4 sm:w-5 sm:h-5 text-orange-600" />}
                        bgColor="bg-orange-50"
                        onClick={() => onNavigate && onNavigate('order')}
                    />
                    <KpiCard
                        title="Active Manufacturing"
                        value={activeProcesses}
                        subtitle="In Process Flow"
                        icon={<Activity className="w-4 h-4 sm:w-5 sm:h-5 text-green-600" />}
                        bgColor="bg-green-50"
                        onClick={() => onNavigate && onNavigate('process')}
                    />
                    <KpiCard
                        title="Inventory Valuation"
                        value={`₹${liveValuation.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                        subtitle={`${inventoryGroupsCount} Groups`}
                        icon={<IndianRupee className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600" />}
                        bgColor="bg-indigo-50"
                        onClick={() => onNavigate && onNavigate('inventory')}
                    />
                    <KpiCard
                        title="Master BOM Recipes"
                        value={totalBOMs}
                        subtitle="Active Recipes"
                        icon={<FileJson className="w-4 h-4 sm:w-5 sm:h-5 text-purple-600" />}
                        bgColor="bg-purple-50"
                        onClick={() => onNavigate && onNavigate('bom')}
                    />
                    <KpiCard
                        title="Low Stock Alerts"
                        value={lowStockList.length}
                        subtitle="Items ≤ 10 Stock"
                        icon={<AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-red-600" />}
                        bgColor="bg-red-50"
                        onClick={() => setActiveTab('stock')}
                    />
                </div>

                {/* Full-Width White Search & Tabs Bar — Matches BOM Layout */}
                <div className="bg-white p-3 rounded-xl shadow-sm border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 w-full max-w-full">
                    <div className="relative w-full sm:w-80">
                        <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                        <input
                            type="text"
                            placeholder={
                                activeTab === 'orders'
                                    ? 'Search PI No, Party Code, or Customer...'
                                    : 'Search Low Stock SKU or Material Name...'
                            }
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                        />
                    </div>

                    <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 w-full sm:w-auto min-w-0">
                        <div className="flex gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full min-w-0">
                            <button
                                onClick={() => setActiveTab('orders')}
                                className={`px-2.5 sm:px-4 py-1.5 rounded-md font-semibold text-xs transition-all shrink-0 ${activeTab === 'orders'
                                    ? 'bg-white text-indigo-600 shadow-sm'
                                    : 'text-slate-500 hover:text-slate-700'
                                    }`}
                            >
                                Recent Orders ({recentOrders.length})
                            </button>
                            <button
                                onClick={() => setActiveTab('stock')}
                                className={`px-2.5 sm:px-4 py-1.5 rounded-md font-semibold text-xs transition-all shrink-0 ${activeTab === 'stock'
                                    ? 'bg-white text-indigo-600 shadow-sm'
                                    : 'text-slate-500 hover:text-slate-700'
                                    }`}
                            >
                                Low Stock Alerts ({filteredLowStock.length})
                            </button>
                        </div>

                        {onNavigate && (
                            <button
                                onClick={() => onNavigate(activeTab === 'orders' ? 'order' : 'inventory')}
                                className="text-xs font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 px-2.5 py-1.5 shrink-0 ml-auto sm:ml-0"
                            >
                                View All <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>
                </div>

                {/* Responsive View: Desktop Table + Mobile Cards (No wide scroll on mobile) */}
                {activeTab === 'orders' ? (
                    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs w-full max-w-full">
                        {/* Mobile Cards View (sm:hidden) */}
                        <div className="block sm:hidden divide-y divide-slate-100">
                            {recentOrders.map((order) => {
                                const totalQty = (order.items || []).reduce(
                                    (sum, item) => sum + Number(item.qty || 0),
                                    0
                                );
                                const codes = (order.items || [])
                                    .map(i => i.rudraCode)
                                    .filter(Boolean)
                                    .join(', ');

                                return (
                                    <div key={order._id} className="p-3.5 space-y-2 hover:bg-slate-50/60 transition-colors">
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-1.5">
                                                <span className="font-bold text-indigo-600 text-sm">{order.piNo || 'N/A'}</span>
                                                {order.partyCode && (
                                                    <span className="px-1.5 py-0.5 bg-slate-100 text-slate-600 text-[10px] font-bold rounded">
                                                        {order.partyCode}
                                                    </span>
                                                )}
                                            </div>
                                            <span
                                                className={`px-2 py-0.5 text-[10px] font-bold rounded-full uppercase ${
                                                    order.status === 'Approved'
                                                        ? 'bg-green-100 text-green-700'
                                                        : 'bg-orange-100 text-orange-700'
                                                }`}
                                            >
                                                {order.status || 'Pending'}
                                            </span>
                                        </div>

                                        <div className="text-xs font-semibold text-slate-800">
                                            {order.name}
                                        </div>

                                        <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-50">
                                            <span className="text-slate-500 truncate max-w-[60%] font-medium">
                                                Code: <strong className="text-blue-600 font-bold">{codes || '-'}</strong>
                                            </span>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <span className="px-2 py-0.5 bg-blue-50 text-blue-700 text-[11px] font-bold rounded-full">
                                                    {totalQty} Sets
                                                </span>
                                                {order.date && (
                                                    <span className="text-[10px] text-slate-400">
                                                        {new Date(order.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                            {recentOrders.length === 0 && (
                                <div className="p-8 text-center text-xs text-slate-400">
                                    No recent orders found.
                                </div>
                            )}
                        </div>

                        {/* Desktop Table View (hidden sm:block) */}
                        <div className="hidden sm:block overflow-x-auto w-full max-w-full">
                            <table className="w-full text-left border-collapse min-w-[700px]">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                        <th className="p-3.5">PI No.</th>
                                        <th className="p-3.5">Party Code</th>
                                        <th className="p-3.5">Customer Name</th>
                                        <th className="p-3.5">Rudra Code(s)</th>
                                        <th className="p-3.5 text-center">Total Qty</th>
                                        <th className="p-3.5">Date</th>
                                        <th className="p-3.5">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs">
                                    {recentOrders.map((order) => {
                                        const totalQty = (order.items || []).reduce(
                                            (sum, item) => sum + Number(item.qty || 0),
                                            0
                                        );
                                        const codes = (order.items || [])
                                            .map(i => i.rudraCode)
                                            .filter(Boolean)
                                            .join(', ');

                                        return (
                                            <tr key={order._id} className="hover:bg-slate-50">
                                                <td className="p-3.5 font-bold text-indigo-600">{order.piNo || 'N/A'}</td>
                                                <td className="p-3.5 font-bold text-slate-600">{order.partyCode || '-'}</td>
                                                <td className="p-3.5 font-semibold text-slate-800">{order.name}</td>
                                                <td className="p-3.5 font-bold text-blue-600">{codes || '-'}</td>
                                                <td className="p-3.5 text-center">
                                                    <span className="px-2 py-0.5 bg-blue-50 text-blue-700 text-xs font-bold rounded-full">
                                                        {totalQty} Sets
                                                    </span>
                                                </td>
                                                <td className="p-3.5 text-slate-500">
                                                    {order.date
                                                        ? new Date(order.date).toLocaleDateString('en-IN', {
                                                            day: '2-digit',
                                                            month: 'short',
                                                            year: 'numeric'
                                                        })
                                                        : '-'}
                                                </td>
                                                <td className="p-3.5">
                                                    <span
                                                        className={`px-2 py-0.5 text-[11px] font-bold rounded-full uppercase ${order.status === 'Approved'
                                                            ? 'bg-green-100 text-green-700'
                                                            : 'bg-orange-100 text-orange-700'
                                                            }`}
                                                    >
                                                        {order.status || 'Pending'}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {recentOrders.length === 0 && (
                                        <tr>
                                            <td colSpan={7} className="p-12 text-center text-slate-400">
                                                No recent orders found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ) : (
                    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs w-full max-w-full">
                        {/* Mobile Low Stock Cards (sm:hidden) */}
                        <div className="block sm:hidden divide-y divide-slate-100">
                            {filteredLowStock.map((item) => (
                                <div key={item._id} className="p-3.5 space-y-1.5 hover:bg-slate-50/60 transition-colors">
                                    <div className="flex items-center justify-between">
                                        <span className="font-bold text-indigo-600 text-xs">{item.itemCode}</span>
                                        <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[11px] font-bold rounded-full">
                                            {item.stock} {item.uom}
                                        </span>
                                    </div>
                                    <div className="text-xs font-semibold text-slate-800">{item.name}</div>
                                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-50">
                                        <span>{item.groupName}</span>
                                        <span className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded">
                                            {item.category}
                                        </span>
                                    </div>
                                </div>
                            ))}
                            {filteredLowStock.length === 0 && (
                                <div className="p-8 text-center text-xs text-slate-400">
                                    All inventory items well stocked.
                                </div>
                            )}
                        </div>

                        {/* Desktop Table View (hidden sm:block) */}
                        <div className="hidden sm:block overflow-x-auto w-full max-w-full">
                            <table className="w-full text-left border-collapse min-w-[600px]">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                                        <th className="p-3.5">SKU / Code</th>
                                        <th className="p-3.5">Material Name</th>
                                        <th className="p-3.5">Inventory Group</th>
                                        <th className="p-3.5 text-center">Category</th>
                                        <th className="p-3.5 text-right">Available Stock</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs">
                                    {filteredLowStock.map((item) => (
                                        <tr key={item._id} className="hover:bg-slate-50">
                                            <td className="p-3.5 font-bold text-indigo-600">{item.itemCode}</td>
                                            <td className="p-3.5 font-semibold text-slate-800">{item.name}</td>
                                            <td className="p-3.5 text-slate-600">{item.groupName}</td>
                                            <td className="p-3.5 text-center">
                                                <span className="px-2 py-0.5 bg-slate-100 text-slate-700 text-xs font-bold rounded-full">
                                                    {item.category}
                                                </span>
                                            </td>
                                            <td className="p-3.5 text-right">
                                                <span className="px-2 py-0.5 bg-red-100 text-red-700 text-xs font-bold rounded-full">
                                                    {item.stock} {item.uom}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                    {filteredLowStock.length === 0 && (
                                        <tr>
                                            <td colSpan={5} className="p-12 text-center text-slate-400">
                                                All inventory items are well stocked (above 10 units).
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

const KpiCard = ({ title, value, subtitle, icon, bgColor, onClick }) => (
    <div
        onClick={onClick}
        className={`bg-white p-3 sm:p-4 rounded-xl border border-slate-200/90 shadow-xs flex items-center gap-2.5 sm:gap-3.5 transition-all w-full max-w-full min-w-0 ${
            onClick ? 'cursor-pointer hover:border-indigo-300 hover:shadow-sm' : ''
        }`}
    >
        <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-lg ${bgColor} flex items-center justify-center shrink-0`}>
            {icon}
        </div>
        <div className="min-w-0 flex-1">
            <h3 className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider truncate leading-tight">{title}</h3>
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0 mt-0.5">
                <span className="text-base sm:text-xl font-bold text-slate-800 tracking-tight">{value}</span>
                {subtitle && <span className="text-[10px] sm:text-xs text-slate-500 font-medium truncate hidden xs:inline">{subtitle}</span>}
            </div>
        </div>
    </div>
);  