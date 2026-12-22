import React, { useMemo, useState } from 'react';
import {
    Activity,
    AlertTriangle,
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    Bookmark,
    Boxes,
    Calendar,
    CheckCircle2,
    ClipboardList,
    Download,
    Factory,
    FileSpreadsheet,
    Filter,
    Layers,
    Megaphone,
    Package,
    Printer,
    RefreshCw,
    RotateCcw,
    Search,
    ShieldAlert,
    SlidersHorizontal,
    Trash2,
    Truck,
    Users,
    X
} from 'lucide-react';
import { useReports } from '../hooks/useReportsData';
import { ACTIONS, useAuth } from '../context/AuthContext';

const PRESET_STORAGE_KEY = 'rudra_custom_report_presets_v1';

const getTodayIst = () => {
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(new Date());
    } catch {
        return new Date().toISOString().split('T')[0];
    }
};

const formatDisplayDate = (val, includeTime = false) => {
    if (!val || val === '-') return '-';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {})
    });
};

const formatCurrency = (n) =>
    `₹${Number(n || 0).toLocaleString('en-IN', {
        maximumFractionDigits: 2
    })}`;

const formatNumber = (n) =>
    Number(n || 0).toLocaleString('en-IN', {
        maximumFractionDigits: 2
    });

const getBadgeClass = (value) => {
    const v = String(value || '').toLowerCase();
    if (['dispatched', 'healthy', 'active', 'synced', 'won', 'completed'].some((k) => v.includes(k))) {
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (['urgent', 'low stock', 'lost', 'rejected'].some((k) => v.includes(k))) {
        return 'bg-rose-50 text-rose-700 border-rose-200';
    }
    if (['in progress', 'approved', 'assembled', 'quoted', 'follow_up'].some((k) => v.includes(k))) {
        return 'bg-blue-50 text-blue-700 border-blue-200';
    }
    if (['pending', 'mixed', 'new', 'contacted', 'inactive'].some((k) => v.includes(k))) {
        return 'bg-amber-50 text-amber-700 border-amber-200';
    }
    return 'bg-slate-100 text-slate-700 border-slate-200';
};

// Generic dataset definitions covering every ERP domain
const REPORT_SCHEMAS = {
    logs: {
        key: 'logs',
        label: 'Production Logs',
        category: 'Production',
        description: 'End-to-end PI-wise manufacturing throughput, wastage, weight, and process cost.',
        icon: ClipboardList,
        filters: [
            { key: 'status', label: 'Status' },
            { key: 'priority', label: 'Priority' },
            { key: 'city', label: 'City' }
        ],
        groupBy: [
            { key: 'customerName', label: 'Customer' },
            { key: 'rudraCode', label: 'Rudra Code' },
            { key: 'status', label: 'Status' },
            { key: 'stage', label: 'Current Stage' },
            { key: 'city', label: 'City' },
            { key: 'priority', label: 'Priority' }
        ],
        columns: [
            { key: 'batchNo', label: 'PI No.', type: 'code' },
            { key: 'customerName', label: 'Customer', type: 'string' },
            { key: 'partyCode', label: 'Party Code', type: 'code' },
            { key: 'city', label: 'City', type: 'string' },
            { key: 'rudraCode', label: 'Rudra Code', type: 'code' },
            { key: 'orderSets', label: 'Order Sets', type: 'number', sum: true },
            { key: 'stage', label: 'Stage', type: 'string' },
            { key: 'priority', label: 'Priority', type: 'badge' },
            { key: 'inputQty', label: 'Input Pcs', type: 'number', sum: true },
            { key: 'outputQty', label: 'Output Pcs', type: 'number', sum: true },
            { key: 'extraQty', label: 'Extra Pcs', type: 'number', sum: true },
            { key: 'rejectionQty', label: 'Rejection Pcs', type: 'number', sum: true },
            { key: 'rawKg', label: 'Weight (Kg)', type: 'weight', sum: true },
            { key: 'boxes', label: 'Boxes', type: 'number', sum: true },
            { key: 'totalCost', label: 'Process Cost', type: 'currency', sum: true },
            { key: 'status', label: 'Status', type: 'badge' },
            { key: 'date', label: 'Updated Date', type: 'date', defaultHidden: true }
        ]
    },
    ordersReport: {
        key: 'ordersReport',
        label: 'Order Register (PI)',
        category: 'Orders',
        description: 'All Proforma Invoices with line items, sizes, city, sync state, and dispatch status.',
        icon: Package,
        filters: [
            { key: 'status', label: 'Status' },
            { key: 'orderPriority', label: 'Priority' },
            { key: 'city', label: 'City' },
            { key: 'inventorySynced', label: 'Inventory Sync' }
        ],
        groupBy: [
            { key: 'customerName', label: 'Customer' },
            { key: 'city', label: 'City' },
            { key: 'status', label: 'Status' },
            { key: 'orderPriority', label: 'Priority' },
            { key: 'inventorySynced', label: 'Inventory Sync' }
        ],
        columns: [
            { key: 'piNo', label: 'PI No.', type: 'code' },
            { key: 'date', label: 'Order Date', type: 'date' },
            { key: 'customerName', label: 'Customer', type: 'string' },
            { key: 'partyCode', label: 'Party Code', type: 'code' },
            { key: 'brandName', label: 'Brand', type: 'string', defaultHidden: true },
            { key: 'city', label: 'City', type: 'string' },
            { key: 'rudraCodes', label: 'Rudra Codes', type: 'code' },
            { key: 'sizes', label: 'Sizes', type: 'string' },
            { key: 'itemsCount', label: 'Line Items', type: 'number', sum: true },
            { key: 'totalQty', label: 'Total Sets', type: 'number', sum: true },
            { key: 'orderPriority', label: 'Priority', type: 'badge' },
            { key: 'inventorySynced', label: 'Inv Sync', type: 'badge' },
            { key: 'status', label: 'Status', type: 'badge' },
            { key: 'box', label: 'Box Note', type: 'string', defaultHidden: true },
            { key: 'remarks', label: 'Remarks', type: 'string', defaultHidden: true }
        ]
    },
    processStepsReport: {
        key: 'processStepsReport',
        label: 'Process & Job Work',
        category: 'Production',
        description: 'Step-by-step job work ledger: vendor/party given qty, received qty, pending WIP, and cost.',
        icon: Factory,
        filters: [
            { key: 'processName', label: 'Stage' },
            { key: 'partyName', label: 'Vendor / Party' },
            { key: 'seqStatus', label: 'Sequence Status' },
            { key: 'priority', label: 'Priority' }
        ],
        groupBy: [
            { key: 'partyName', label: 'Vendor / Party' },
            { key: 'processName', label: 'Process Stage' },
            { key: 'rudraCode', label: 'Rudra Code' },
            { key: 'piNo', label: 'PI No.' },
            { key: 'customerName', label: 'Customer' },
            { key: 'seqStatus', label: 'Status' }
        ],
        columns: [
            { key: 'piNo', label: 'PI No.', type: 'code' },
            { key: 'customerName', label: 'Customer', type: 'string' },
            { key: 'rudraCode', label: 'Rudra Code', type: 'code' },
            { key: 'sizeVariant', label: 'Size', type: 'string' },
            { key: 'stepNo', label: 'Step #', type: 'number' },
            { key: 'processName', label: 'Process Stage', type: 'string' },
            { key: 'partyName', label: 'Vendor / Party', type: 'string' },
            { key: 'givenQty', label: 'Given Pcs', type: 'number', sum: true },
            { key: 'receivedQty', label: 'Received Pcs', type: 'number', sum: true },
            { key: 'pendingQty', label: 'Pending WIP', type: 'number', sum: true },
            { key: 'rejection', label: 'Rejection', type: 'number', sum: true },
            { key: 'extra', label: 'Extra Pcs', type: 'number', sum: true },
            { key: 'kg', label: 'Weight (Kg)', type: 'weight', sum: true },
            { key: 'rate', label: 'Rate', type: 'currency', defaultHidden: true },
            { key: 'totalCost', label: 'Job Cost', type: 'currency', sum: true },
            { key: 'seqStatus', label: 'Status', type: 'badge' },
            { key: 'date', label: 'Date', type: 'date', defaultHidden: true }
        ]
    },
    stageBreakdown: {
        key: 'stageBreakdown',
        label: 'Stage Yield Summary',
        category: 'Production',
        description: 'Stage-wise aggregated production efficiency, pending WIP, rejection, and yield %. ',
        icon: Activity,
        filters: [{ key: 'stageName', label: 'Stage' }],
        groupBy: [],
        columns: [
            { key: 'stageName', label: 'Process Stage', type: 'string' },
            { key: 'ordersCount', label: 'Jobs Count', type: 'number', sum: true },
            { key: 'inputPcs', label: 'Total Input', type: 'number', sum: true },
            { key: 'outputPcs', label: 'Total Output', type: 'number', sum: true },
            { key: 'pendingPcs', label: 'Pending WIP', type: 'number', sum: true },
            { key: 'extraPcs', label: 'Extra Pcs', type: 'number', sum: true },
            { key: 'rejectionPcs', label: 'Rejection Pcs', type: 'number', sum: true },
            { key: 'yieldPct', label: 'Yield %', type: 'percent', avg: true },
            { key: 'rawKg', label: 'Weight (Kg)', type: 'weight', sum: true },
            { key: 'totalCost', label: 'Stage Cost', type: 'currency', sum: true }
        ]
    },
    assemblingReport: {
        key: 'assemblingReport',
        label: 'Assembling & Packing',
        category: 'Logistics',
        description: 'Final assembly batches, rejected pool additions, box & carton packing counts.',
        icon: Layers,
        filters: [
            { key: 'status', label: 'Status' },
            { key: 'stockSource', label: 'Stock Source' },
            { key: 'dispatchCity', label: 'Dispatch City' }
        ],
        groupBy: [
            { key: 'customerName', label: 'Customer' },
            { key: 'finishedItemCode', label: 'Product Code' },
            { key: 'boxTypeName', label: 'Box Type' },
            { key: 'dispatchCity', label: 'City' },
            { key: 'transportName', label: 'Transport' },
            { key: 'status', label: 'Status' }
        ],
        columns: [
            { key: 'batchNo', label: 'Batch No.', type: 'code' },
            { key: 'piNo', label: 'PI No.', type: 'code' },
            { key: 'customerName', label: 'Customer', type: 'string' },
            { key: 'finishedItemCode', label: 'Rudra Code', type: 'code' },
            { key: 'receivedQty', label: 'Received Sets', type: 'number', sum: true },
            { key: 'rejectedQty', label: 'Rejected Pcs', type: 'number', sum: true },
            { key: 'assembledSets', label: 'Assembled Sets', type: 'number', sum: true },
            { key: 'boxTypeName', label: 'Box Category', type: 'string' },
            { key: 'totalBoxes', label: 'Total Boxes', type: 'number', sum: true },
            { key: 'cartonTypeName', label: 'Carton Type', type: 'string', defaultHidden: true },
            { key: 'totalCartons', label: 'Cartons', type: 'number', sum: true },
            { key: 'dispatchCity', label: 'City', type: 'string' },
            { key: 'transportName', label: 'Transport', type: 'string' },
            { key: 'status', label: 'Status', type: 'badge' },
            { key: 'date', label: 'Date', type: 'date' }
        ]
    },
    dispatchReport: {
        key: 'dispatchReport',
        label: 'Dispatch & Logistics',
        category: 'Logistics',
        description: 'Dispatched shipments with city, transport mode, boxes, cartons, and auto timestamp.',
        icon: Truck,
        filters: [
            { key: 'dispatchCity', label: 'Dispatch City' },
            { key: 'transportName', label: 'Transport' },
            { key: 'sourceType', label: 'Dispatch Type' }
        ],
        groupBy: [
            { key: 'dispatchCity', label: 'Dispatch City' },
            { key: 'transportName', label: 'Transport Mode' },
            { key: 'customerName', label: 'Customer' },
            { key: 'rudraCode', label: 'Product Code' },
            { key: 'sourceType', label: 'Dispatch Type' }
        ],
        columns: [
            { key: 'piNo', label: 'PI No.', type: 'code' },
            { key: 'batchNo', label: 'Batch No.', type: 'code' },
            { key: 'customerName', label: 'Customer', type: 'string' },
            { key: 'partyCode', label: 'Party Code', type: 'code' },
            { key: 'rudraCode', label: 'Product Code', type: 'code' },
            { key: 'dispatchedSets', label: 'Dispatched Sets', type: 'number', sum: true },
            { key: 'totalBoxes', label: 'Boxes', type: 'number', sum: true },
            { key: 'totalCartons', label: 'Cartons', type: 'number', sum: true },
            { key: 'dispatchCity', label: 'City', type: 'string' },
            { key: 'transportName', label: 'Transport', type: 'string' },
            { key: 'sourceType', label: 'Flow Type', type: 'badge' },
            { key: 'dispatchedAt', label: 'Dispatch Date & Time', type: 'datetime' },
            { key: 'remarks', label: 'Remarks', type: 'string', defaultHidden: true }
        ]
    },
    inventoryReport: {
        key: 'inventoryReport',
        label: 'Stock & Valuation',
        category: 'Inventory',
        description: 'Complete master inventory valuation, reserved stock, net available, weight, and location.',
        icon: Boxes,
        filters: [
            { key: 'category', label: 'Category' },
            { key: 'groupName', label: 'Item Group' },
            { key: 'isLowStock', label: 'Stock Health' },
            { key: 'inventoryType', label: 'Store Type' }
        ],
        groupBy: [
            { key: 'category', label: 'Category' },
            { key: 'groupName', label: 'Item Group' },
            { key: 'isLowStock', label: 'Stock Health' },
            { key: 'inventoryType', label: 'Store Type' },
            { key: 'uom', label: 'UOM' }
        ],
        columns: [
            { key: 'itemCode', label: 'Item Code', type: 'code' },
            { key: 'name', label: 'Item Name', type: 'string' },
            { key: 'groupName', label: 'Group', type: 'string' },
            { key: 'category', label: 'Category', type: 'badge' },
            { key: 'uom', label: 'UOM', type: 'string' },
            { key: 'stock', label: 'Physical Stock', type: 'number', sum: true },
            { key: 'reservedInProcess', label: 'Reserved WIP', type: 'number', sum: true },
            { key: 'netAvailable', label: 'Net Available', type: 'number', sum: true },
            { key: 'minStockQty', label: 'Min Qty', type: 'number', defaultHidden: true },
            { key: 'isLowStock', label: 'Health', type: 'badge' },
            { key: 'unitCost', label: 'Unit Cost', type: 'currency' },
            { key: 'totalValue', label: 'Stock Value', type: 'currency', sum: true },
            { key: 'totalWeightKg', label: 'Total Wt (Kg)', type: 'weight', sum: true },
            { key: 'location', label: 'Rack / Loc', type: 'string', defaultHidden: true }
        ]
    },
    lowStockReport: {
        key: 'lowStockReport',
        label: 'Low Stock & Reorder',
        category: 'Inventory',
        description: 'Items at or below minimum threshold with exact shortfall quantity and reorder cost estimate.',
        icon: AlertTriangle,
        filters: [
            { key: 'category', label: 'Category' },
            { key: 'groupName', label: 'Item Group' }
        ],
        groupBy: [
            { key: 'category', label: 'Category' },
            { key: 'groupName', label: 'Item Group' }
        ],
        columns: [
            { key: 'itemCode', label: 'Item Code', type: 'code' },
            { key: 'name', label: 'Item Name', type: 'string' },
            { key: 'groupName', label: 'Group', type: 'string' },
            { key: 'category', label: 'Category', type: 'badge' },
            { key: 'uom', label: 'UOM', type: 'string' },
            { key: 'stock', label: 'Current Stock', type: 'number', sum: true },
            { key: 'minStockQty', label: 'Min Required', type: 'number', sum: true },
            { key: 'shortfallQty', label: 'Shortfall Qty', type: 'number', sum: true },
            { key: 'unitCost', label: 'Unit Cost', type: 'currency' },
            { key: 'reorderCost', label: 'Est. Reorder Cost', type: 'currency', sum: true },
            { key: 'location', label: 'Location', type: 'string' }
        ]
    },
    rejectedPoolReport: {
        key: 'rejectedPoolReport',
        label: 'Rejected / Rework Pool',
        category: 'Inventory',
        description: 'Rejection inventory grouped by Product (Rudra Code) with active soft-hold reservations.',
        icon: ShieldAlert,
        filters: [{ key: 'groupName', label: 'Product Group' }],
        groupBy: [{ key: 'groupName', label: 'Product Group' }],
        columns: [
            { key: 'itemCode', label: 'Item Code', type: 'code' },
            { key: 'name', label: 'Part / Variant', type: 'string' },
            { key: 'groupName', label: 'Product Group', type: 'string' },
            { key: 'uom', label: 'UOM', type: 'string' },
            { key: 'stock', label: 'Rejected Stock', type: 'number', sum: true },
            { key: 'reservedInProcess', label: 'Soft-Hold Reserved', type: 'number', sum: true },
            { key: 'netAvailable', label: 'Net Reclaimable', type: 'number', sum: true },
            { key: 'unitCost', label: 'Scrap Rate', type: 'currency' },
            { key: 'totalValue', label: 'Pool Value', type: 'currency', sum: true },
            { key: 'totalWeightKg', label: 'Weight (Kg)', type: 'weight', sum: true }
        ]
    },
    customerSummary: {
        key: 'customerSummary',
        label: 'Customer & Party Ledger',
        category: 'Parties',
        description: 'Client & Vendor performance: orders placed, sets ordered vs dispatched, and job-work load.',
        icon: Users,
        filters: [
            { key: 'group', label: 'Account Group' },
            { key: 'city', label: 'City' },
            { key: 'status', label: 'Status' }
        ],
        groupBy: [
            { key: 'city', label: 'City' },
            { key: 'state', label: 'State' },
            { key: 'group', label: 'Account Group' },
            { key: 'status', label: 'Status' }
        ],
        columns: [
            { key: 'partyCode', label: 'Party Code', type: 'code' },
            { key: 'firmName', label: 'Firm / Party Name', type: 'string' },
            { key: 'brandName', label: 'Brand', type: 'string', defaultHidden: true },
            { key: 'group', label: 'Group', type: 'badge' },
            { key: 'city', label: 'City', type: 'string' },
            { key: 'state', label: 'State', type: 'string', defaultHidden: true },
            { key: 'mobileNo', label: 'Mobile', type: 'string' },
            { key: 'totalOrders', label: 'Orders', type: 'number', sum: true },
            { key: 'totalSets', label: 'Ordered Sets', type: 'number', sum: true },
            { key: 'dispatchedSets', label: 'Dispatched Sets', type: 'number', sum: true },
            { key: 'pendingOrders', label: 'Pending PIs', type: 'number', sum: true },
            { key: 'assignedProcessSteps', label: 'Job Steps', type: 'number', sum: true },
            { key: 'pendingProcessPcs', label: 'WIP Pcs', type: 'number', sum: true },
            { key: 'openingBalance', label: 'Opening Bal', type: 'currency', sum: true, defaultHidden: true },
            { key: 'status', label: 'Status', type: 'badge' }
        ]
    },
    bomReport: {
        key: 'bomReport',
        label: 'BOM & Unit Costing',
        category: 'Master',
        description: 'Product recipes showing in-house parts, Fitting Kit (AM) cost, Packaging cost, and total BOM cost.',
        icon: FileSpreadsheet,
        filters: [
            { key: 'isActive', label: 'Status' },
            { key: 'defaultFinishing', label: 'Finishing' }
        ],
        groupBy: [
            { key: 'defaultFinishing', label: 'Finishing' },
            { key: 'isActive', label: 'Status' }
        ],
        columns: [
            { key: 'finishedItemCode', label: 'Rudra Code', type: 'code' },
            { key: 'productName', label: 'Product Name', type: 'string' },
            { key: 'defaultSize', label: 'Size', type: 'string' },
            { key: 'defaultFinishing', label: 'Finishing', type: 'string' },
            { key: 'hsnSac', label: 'HSN / SAC', type: 'code' },
            { key: 'inHouseCount', label: 'In-House Parts', type: 'number', sum: true },
            { key: 'inHousePcsPerSet', label: 'Pcs / Set', type: 'number', sum: true },
            { key: 'fittingKitCount', label: 'Fitting Kit Items', type: 'number', sum: true },
            { key: 'fittingKitCost', label: 'Fitting Kit Cost', type: 'currency', sum: true },
            { key: 'packagingCount', label: 'Pkg Items', type: 'number', sum: true },
            { key: 'packagingCost', label: 'Packaging Cost', type: 'currency', sum: true },
            { key: 'totalUnitCost', label: 'Total BOM Cost', type: 'currency', sum: true },
            { key: 'isActive', label: 'Status', type: 'badge' }
        ]
    },
    leadsReport: {
        key: 'leadsReport',
        label: 'Marketplace Leads',
        category: 'CRM',
        description: 'IndiaMART / Justdial / TradeIndia / Direct inquiries by status, city, and product.',
        icon: Megaphone,
        filters: [
            { key: 'source', label: 'Lead Source' },
            { key: 'status', label: 'Lead Status' },
            { key: 'city', label: 'City' }
        ],
        groupBy: [
            { key: 'source', label: 'Lead Source' },
            { key: 'status', label: 'Lead Status' },
            { key: 'city', label: 'City' },
            { key: 'product', label: 'Product' }
        ],
        columns: [
            { key: 'date', label: 'Lead Date', type: 'date' },
            { key: 'source', label: 'Source', type: 'badge' },
            { key: 'customerName', label: 'Contact Name', type: 'string' },
            { key: 'company', label: 'Company', type: 'string' },
            { key: 'mobile', label: 'Mobile', type: 'string' },
            { key: 'city', label: 'City', type: 'string' },
            { key: 'state', label: 'State', type: 'string', defaultHidden: true },
            { key: 'product', label: 'Product Inquiry', type: 'string' },
            { key: 'status', label: 'Status', type: 'badge' },
            { key: 'message', label: 'Requirement Note', type: 'string' }
        ]
    }
};

const QUICK_BLUEPRINTS = [
    {
        id: 'bp_pending_vendors',
        title: 'Vendor WIP Load',
        subtitle: 'Process jobs grouped by Vendor / Party',
        reportKey: 'processStepsReport',
        groupBy: 'partyName',
        filters: {},
        customRule: { enabled: true, field: 'pendingQty', operator: 'gt', value: '0' }
    },
    {
        id: 'bp_city_dispatch',
        title: 'City Dispatch Mix',
        subtitle: 'All dispatches grouped by destination City',
        reportKey: 'dispatchReport',
        groupBy: 'dispatchCity',
        filters: {},
        customRule: { enabled: false, field: '', operator: 'contains', value: '' }
    },
    {
        id: 'bp_transport_summary',
        title: 'Transport Courier Summary',
        subtitle: 'Dispatches grouped by Transport / Courier',
        reportKey: 'dispatchReport',
        groupBy: 'transportName',
        filters: {},
        customRule: { enabled: false, field: '', operator: 'contains', value: '' }
    },
    {
        id: 'bp_low_stock',
        title: 'Reorder Shortfall Sheet',
        subtitle: 'Low-stock raw & packaging items to purchase',
        reportKey: 'lowStockReport',
        groupBy: '',
        filters: {},
        customRule: { enabled: false, field: '', operator: 'contains', value: '' }
    },
    {
        id: 'bp_urgent_orders',
        title: 'Urgent Orders Only',
        subtitle: 'High-priority PIs needing fast tracking',
        reportKey: 'ordersReport',
        groupBy: '',
        filters: { orderPriority: 'urgent' },
        customRule: { enabled: false, field: '', operator: 'contains', value: '' }
    },
    {
        id: 'bp_cat_valuation',
        title: 'Category Stock Value',
        subtitle: 'Inventory value rolled up by Category',
        reportKey: 'inventoryReport',
        groupBy: 'category',
        filters: {},
        customRule: { enabled: false, field: '', operator: 'contains', value: '' }
    }
];

const DEFAULT_CUSTOM_RULE = {
    enabled: false,
    field: '',
    operator: 'contains',
    value: ''
};

export default function ReportsModule() {
    const { hasPermission, isAdmin } = useAuth();
    const canView = isAdmin || hasPermission('reports', ACTIONS.VIEW);
    const canExport = isAdmin || hasPermission('reports', ACTIONS.EXPORT);
    const canPrint = isAdmin || hasPermission('reports', ACTIONS.PRINT);

    // Core Timeframe State
    const [reportType, setReportType] = useState('all'); // 'daily' | 'monthly' | 'range' | 'all'
    const [selectedDate, setSelectedDate] = useState(getTodayIst);
    const [fromDate, setFromDate] = useState(getTodayIst);
    const [toDate, setToDate] = useState(getTodayIst);

    // Generic Report Builder State
    const [activeReportKey, setActiveReportKey] = useState('logs');
    const [searchQuery, setSearchQuery] = useState('');
    const [dropdownFilters, setDropdownFilters] = useState({});
    const [customRule, setCustomRule] = useState(DEFAULT_CUSTOM_RULE);
    const [groupByField, setGroupByField] = useState('');
    const [sortConfig, setSortConfig] = useState({ key: '', dir: 'desc' });
    const [showAdvancedBuilder, setShowAdvancedBuilder] = useState(false);
    const [showColumnPicker, setShowColumnPicker] = useState(false);

    // Per-report hidden column overrides
    const [hiddenColsByReport, setHiddenColsByReport] = useState({});

    // Saved User Custom Templates (localStorage)
    const [savedPresets, setSavedPresets] = useState(() => {
        try {
            const raw = localStorage.getItem(PRESET_STORAGE_KEY);
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });
    const [presetNameInput, setPresetNameInput] = useState('');
    const [showSavePresetBox, setShowSavePresetBox] = useState(false);

    const formattedQueryDate = useMemo(() => {
        if (reportType === 'daily') return selectedDate;
        if (reportType === 'monthly') return selectedDate.slice(0, 7);
        return '';
    }, [reportType, selectedDate]);

    const { data: reportData, isLoading, isFetching, refetch } = useReports(
        reportType,
        formattedQueryDate,
        fromDate,
        toDate
    );

    const activeSchema = REPORT_SCHEMAS[activeReportKey] || REPORT_SCHEMAS.logs;

    // Extract raw rows for currently selected dataset
    const rawRows = useMemo(() => {
        if (!reportData) return [];
        if (activeReportKey === 'lowStockReport') {
            const inv = reportData.inventoryReport || [];
            return inv
                .filter((r) => r.isLowStock === 'Low Stock' && r.category !== 'Rejected')
                .map((r) => {
                    const shortfallQty = Math.max(
                        0,
                        Number(r.minStockQty || 0) - Number(r.stock || 0)
                    );
                    const reorderCost = Number((shortfallQty * Number(r.unitCost || 0)).toFixed(2));
                    return { ...r, shortfallQty, reorderCost };
                });
        }
        return reportData[activeReportKey] || [];
    }, [reportData, activeReportKey]);

    // Build dynamic dropdown options from current dataset
    const dynamicFilterOptions = useMemo(() => {
        const result = {};
        activeSchema.filters.forEach((f) => {
            const uniqueVals = Array.from(
                new Set(
                    rawRows
                        .map((row) => String(row[f.key] ?? '').trim())
                        .filter((v) => v && v !== '-')
                )
            ).sort((a, b) => a.localeCompare(b));
            result[f.key] = uniqueVals;
        });
        return result;
    }, [activeSchema, rawRows]);

    // Visible columns (adjusting for GroupBy mode dynamically!)
    const activeColumns = useMemo(() => {
        if (groupByField) {
            const groupMeta = activeSchema.groupBy.find((g) => g.key === groupByField) || {
                key: groupByField,
                label: 'Group'
            };
            const numericCols = activeSchema.columns.filter((c) => c.sum || c.avg);
            return [
                { key: '__groupValue', label: groupMeta.label, type: 'string' },
                { key: '__recordCount', label: 'Records', type: 'number', sum: true },
                ...numericCols
            ];
        }

        const customHidden = hiddenColsByReport[activeReportKey];
        if (Array.isArray(customHidden)) {
            const visible = activeSchema.columns.filter((c) => !customHidden.includes(c.key));
            return visible.length > 0 ? visible : activeSchema.columns;
        }
        return activeSchema.columns.filter((c) => !c.defaultHidden);
    }, [activeSchema, activeReportKey, groupByField, hiddenColsByReport]);

    // Step 1 Filtering (Search + Dropdowns + Custom Condition Rule)
    const filteredRawRows = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();

        return rawRows.filter((row) => {
            // Dropdown filters
            for (const f of activeSchema.filters) {
                const selectedVal = dropdownFilters[f.key];
                if (selectedVal && selectedVal !== 'all') {
                    if (String(row[f.key] ?? '').trim() !== selectedVal) {
                        return false;
                    }
                }
            }

            // Custom field condition filter
            if (customRule.enabled && customRule.field && customRule.value !== '') {
                const rawCell = row[customRule.field];
                const cellStr = String(rawCell ?? '').toLowerCase();
                const targetStr = String(customRule.value).trim().toLowerCase();
                const cellNum = Number(rawCell);
                const targetNum = Number(customRule.value);

                if (customRule.operator === 'contains' && !cellStr.includes(targetStr)) {
                    return false;
                }
                if (customRule.operator === 'eq' && cellStr !== targetStr) {
                    return false;
                }
                if (customRule.operator === 'neq' && cellStr === targetStr) {
                    return false;
                }
                if (
                    customRule.operator === 'gt' &&
                    !(Number.isFinite(cellNum) && Number.isFinite(targetNum) && cellNum > targetNum)
                ) {
                    return false;
                }
                if (
                    customRule.operator === 'lt' &&
                    !(Number.isFinite(cellNum) && Number.isFinite(targetNum) && cellNum < targetNum)
                ) {
                    return false;
                }
            }

            // Free-text global search across all columns
            if (q) {
                const matches = activeSchema.columns.some((col) =>
                    String(row[col.key] ?? '')
                        .toLowerCase()
                        .includes(q)
                );
                if (!matches) return false;
            }

            return true;
        });
    }, [rawRows, searchQuery, dropdownFilters, customRule, activeSchema]);

    // Step 2 Grouping (Rollup Aggregation) + Step 3 Sorting
    const processedRows = useMemo(() => {
        let rows = filteredRawRows;

        if (groupByField) {
            const numericCols = activeSchema.columns.filter((c) => c.sum || c.avg);
            const buckets = new Map();

            filteredRawRows.forEach((row) => {
                const groupVal = String(row[groupByField] ?? '').trim() || 'Unspecified';
                if (!buckets.has(groupVal)) {
                    const init = {
                        id: `grp_${groupVal}`,
                        __groupValue: groupVal,
                        __recordCount: 0
                    };
                    numericCols.forEach((c) => {
                        init[c.key] = 0;
                    });
                    buckets.set(groupVal, init);
                }

                const b = buckets.get(groupVal);
                b.__recordCount += 1;
                numericCols.forEach((c) => {
                    b[c.key] = Number((b[c.key] + Number(row[c.key] || 0)).toFixed(2));
                });
            });

            rows = Array.from(buckets.values()).map((b) => {
                const finalized = { ...b };
                numericCols.forEach((c) => {
                    if (c.avg && finalized.__recordCount > 0) {
                        finalized[c.key] = Number(
                            (finalized[c.key] / finalized.__recordCount).toFixed(1)
                        );
                    }
                });
                return finalized;
            });
        }

        if (!sortConfig.key) return rows;

        const colMeta = activeColumns.find((c) => c.key === sortConfig.key);
        const dirFactor = sortConfig.dir === 'asc' ? 1 : -1;

        return [...rows].sort((a, b) => {
            const av = a[sortConfig.key];
            const bv = b[sortConfig.key];
            if (
                colMeta &&
                ['number', 'currency', 'weight', 'percent'].includes(colMeta.type)
            ) {
                return (Number(av || 0) - Number(bv || 0)) * dirFactor;
            }
            if (colMeta && ['date', 'datetime'].includes(colMeta.type)) {
                return (new Date(av || 0).getTime() - new Date(bv || 0).getTime()) * dirFactor;
            }
            return String(av ?? '').localeCompare(String(bv ?? '')) * dirFactor;
        });
    }, [filteredRawRows, groupByField, activeSchema, sortConfig, activeColumns]);

    // Step 4 Column Totals Footer
    const columnTotals = useMemo(() => {
        const totals = {};
        activeColumns.forEach((col) => {
            if (col.sum) {
                const total = processedRows.reduce((acc, r) => acc + Number(r[col.key] || 0), 0);
                totals[col.key] = Number(total.toFixed(2));
            } else if (col.avg && processedRows.length > 0) {
                const avg =
                    processedRows.reduce((acc, r) => acc + Number(r[col.key] || 0), 0) /
                    processedRows.length;
                totals[col.key] = Number(avg.toFixed(1));
            }
        });
        return totals;
    }, [activeColumns, processedRows]);

    const formatCellValue = (row, col) => {
        const val = row[col.key];
        if (col.type === 'currency') return formatCurrency(val);
        if (col.type === 'weight') return `${formatNumber(val)} Kg`;
        if (col.type === 'percent') return `${Number(val || 0).toFixed(1)}%`;
        if (col.type === 'number') return formatNumber(val);
        if (col.type === 'date') return formatDisplayDate(val, false);
        if (col.type === 'datetime') return formatDisplayDate(val, true);
        return val === undefined || val === null || val === '' ? '-' : String(val);
    };

    const switchReportDataset = (key) => {
        setActiveReportKey(key);
        setDropdownFilters({});
        setGroupByField('');
        setSortConfig({ key: '', dir: 'desc' });
        setCustomRule(DEFAULT_CUSTOM_RULE);
        setShowColumnPicker(false);
    };

    const applyBlueprint = (bp) => {
        setActiveReportKey(bp.reportKey);
        setDropdownFilters(bp.filters || {});
        setGroupByField(bp.groupBy || '');
        setCustomRule(bp.customRule || DEFAULT_CUSTOM_RULE);
        setSortConfig({ key: '', dir: 'desc' });
        setSearchQuery('');
    };

    const handleResetFilters = () => {
        setSearchQuery('');
        setDropdownFilters({});
        setGroupByField('');
        setCustomRule(DEFAULT_CUSTOM_RULE);
        setSortConfig({ key: '', dir: 'desc' });
    };

    const handleToggleSort = (colKey) => {
        setSortConfig((prev) => {
            if (prev.key !== colKey) return { key: colKey, dir: 'desc' };
            if (prev.dir === 'desc') return { key: colKey, dir: 'asc' };
            return { key: '', dir: 'desc' };
        });
    };

    const handleToggleColumn = (colKey) => {
        setHiddenColsByReport((prev) => {
            const currentHidden = Array.isArray(prev[activeReportKey])
                ? prev[activeReportKey]
                : activeSchema.columns.filter((c) => c.defaultHidden).map((c) => c.key);
            const nextHidden = currentHidden.includes(colKey)
                ? currentHidden.filter((k) => k !== colKey)
                : [...currentHidden, colKey];
            return { ...prev, [activeReportKey]: nextHidden };
        });
    };

    const handleShowAllColumns = () => {
        setHiddenColsByReport((prev) => ({ ...prev, [activeReportKey]: [] }));
    };

    const handleResetDefaultColumns = () => {
        setHiddenColsByReport((prev) => {
            const copy = { ...prev };
            delete copy[activeReportKey];
            return copy;
        });
    };

    const handleSavePreset = () => {
        const name = presetNameInput.trim();
        if (!name) return;
        const newPreset = {
            id: `user_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${savedPresets.length + 1}`,
            title: name,
            subtitle: `${activeSchema.label}${groupByField ? ` (Grouped by ${groupByField})` : ''}`,
            reportKey: activeReportKey,
            groupBy: groupByField,
            filters: dropdownFilters,
            customRule,
            hiddenCols: hiddenColsByReport[activeReportKey] || null
        };
        const updated = [...savedPresets, newPreset];
        setSavedPresets(updated);
        try {
            localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(updated));
        } catch {
            // ignore storage errors
        }
        setPresetNameInput('');
        setShowSavePresetBox(false);
    };

    const handleLoadSavedPreset = (preset) => {
        applyBlueprint(preset);
        if (Array.isArray(preset.hiddenCols)) {
            setHiddenColsByReport((prev) => ({
                ...prev,
                [preset.reportKey]: preset.hiddenCols
            }));
        }
    };

    const handleDeletePreset = (e, id) => {
        e.stopPropagation();
        const updated = savedPresets.filter((p) => p.id !== id);
        setSavedPresets(updated);
        try {
            localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(updated));
        } catch {
            // ignore
        }
    };

    const sanitizeCsvCell = (val) => {
        const str = String(val ?? '-').replace(/(\r\n|\n|\r)/gm, ' ');
        if (str.includes(',') || str.includes('"')) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    };

    const handleExportCSV = () => {
        if (!canExport || processedRows.length === 0) return;

        const headers = activeColumns.map((c) => sanitizeCsvCell(c.label));
        const bodyRows = processedRows.map((row) =>
            activeColumns.map((col) => sanitizeCsvCell(formatCellValue(row, col)))
        );

        const hasAnyTotals = Object.keys(columnTotals).length > 0;
        const totalRow = hasAnyTotals
            ? [
                  activeColumns.map((col, idx) => {
                      if (idx === 0) return sanitizeCsvCell(`TOTAL (${processedRows.length})`);
                      if (columnTotals[col.key] !== undefined) {
                          return sanitizeCsvCell(
                              formatCellValue({ [col.key]: columnTotals[col.key] }, col)
                          );
                      }
                      return '';
                  })
              ]
            : [];

        const csvLines = [headers, ...bodyRows, ...totalRow].map((r) => r.join(','));
        const csvContent = `\uFEFF${csvLines.join('\n')}`;
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        const scopeTag =
            reportType === 'range'
                ? `${fromDate}_to_${toDate}`
                : reportType === 'all'
                ? 'all_time'
                : formattedQueryDate || 'today';
        link.setAttribute(
            'download',
            `Rudra_ERP_${activeReportKey}${groupByField ? `_by_${groupByField}` : ''}_${scopeTag}.csv`
        );
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    const handlePrintOrPDF = () => {
        if (!canPrint) return;
        window.print();
    };

    const summary = reportData?.summary || {};
    const timeframeLabel =
        reportType === 'daily'
            ? `Daily: ${selectedDate}`
            : reportType === 'monthly'
            ? `Monthly: ${selectedDate.slice(0, 7)}`
            : reportType === 'range'
            ? `Range: ${fromDate} to ${toDate}`
            : 'All-Time Ledger';

    if (!canView) {
        return (
            <div className="p-8 text-center bg-white rounded-2xl border border-slate-200">
                <p className="text-slate-600 font-semibold">
                    You do not have permission to view Reports.
                </p>
            </div>
        );
    }

    return (
        <div className="w-full max-w-[1600px] mx-auto space-y-3.5 pb-10 overflow-x-hidden">
            {/* TOP HEADER + TIMEFRAME CONTROLS + ACTIONS */}
            <div className="bg-white rounded-md border border-slate-300 shadow-2xs p-3.5 sm:p-4 no-print">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-bold">
                                <SlidersHorizontal size={12} />
                                Generic Report Studio
                            </span>
                            <span className="text-[11px] font-medium text-slate-400">
                                12 Live Datasets • Dynamic Group By • Custom Filters • Export & Print
                            </span>
                        </div>
                        <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 mt-1 tracking-tight">
                            {activeSchema.label}
                        </h1>
                        <p className="text-xs text-slate-500 mt-0.5">
                            {activeSchema.description}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => refetch()}
                            disabled={isFetching}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition-all cursor-pointer disabled:opacity-50"
                        >
                            <RefreshCw size={14} className={isFetching ? 'animate-spin' : ''} />
                            Refresh
                        </button>

                        {canPrint && (
                            <button
                                type="button"
                                onClick={handlePrintOrPDF}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition-all cursor-pointer"
                            >
                                <Printer size={14} />
                                Print / Save PDF
                            </button>
                        )}

                        {canExport && (
                            <button
                                type="button"
                                onClick={handleExportCSV}
                                disabled={processedRows.length === 0}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold shadow-2xs transition-all cursor-pointer disabled:opacity-50"
                            >
                                <Download size={14} />
                                Export Excel (CSV)
                            </button>
                        )}
                    </div>
                </div>

                {/* Timeframe Switcher */}
                <div className="mt-3 pt-3 border-t border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-0.5 rounded-md border border-slate-300 w-fit">
                        {[
                            { id: 'all', label: 'All Time' },
                            { id: 'daily', label: 'Daily' },
                            { id: 'monthly', label: 'Monthly' },
                            { id: 'range', label: 'Date Range' }
                        ].map((mode) => (
                            <button
                                key={mode.id}
                                type="button"
                                onClick={() => setReportType(mode.id)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                    reportType === mode.id
                                        ? 'bg-white text-indigo-700 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                {mode.label}
                            </button>
                        ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {reportType === 'daily' && (
                            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                                <Calendar size={14} className="text-slate-400" />
                                <input
                                    type="date"
                                    value={selectedDate}
                                    onChange={(e) => setSelectedDate(e.target.value)}
                                    className="bg-transparent text-xs font-semibold text-slate-700 outline-none"
                                />
                            </div>
                        )}
                        {reportType === 'monthly' && (
                            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                                <Calendar size={14} className="text-slate-400" />
                                <input
                                    type="month"
                                    value={selectedDate.slice(0, 7)}
                                    onChange={(e) => setSelectedDate(`${e.target.value}-01`)}
                                    className="bg-transparent text-xs font-semibold text-slate-700 outline-none"
                                />
                            </div>
                        )}
                        {reportType === 'range' && (
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                                    <span className="text-[11px] font-bold text-slate-400">FROM</span>
                                    <input
                                        type="date"
                                        value={fromDate}
                                        onChange={(e) => setFromDate(e.target.value)}
                                        className="bg-transparent text-xs font-semibold text-slate-700 outline-none"
                                    />
                                </div>
                                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                                    <span className="text-[11px] font-bold text-slate-400">TO</span>
                                    <input
                                        type="date"
                                        value={toDate}
                                        onChange={(e) => setToDate(e.target.value)}
                                        className="bg-transparent text-xs font-semibold text-slate-700 outline-none"
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* GLOBAL LIVE KPI STRIP */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 no-print">
                <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Orders & Sets</p>
                    <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-1">
                        {summary.totalOrders ?? 0} PIs
                    </p>
                    <p className="text-[11px] font-semibold text-indigo-600 mt-0.5">
                        {formatNumber(summary.totalOrderSets || 0)} Sets Ordered
                    </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Process Output</p>
                    <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-1">
                        {summary.goodOutput || '0 Pcs'}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                        Scrap: {summary.scrapRate || '0%'} ({summary.waste || '0 Pcs'})
                    </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Assembled & Packed</p>
                    <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-1">
                        {formatNumber(summary.totalAssembledSets || 0)} Sets
                    </p>
                    <p className="text-[11px] font-semibold text-blue-600 mt-0.5">
                        {summary.assembly || '0 Boxes'} • {formatNumber(summary.totalCartons || 0)} Cartons
                    </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Dispatched</p>
                    <p className="text-lg sm:text-xl font-extrabold text-emerald-700 mt-1">
                        {formatNumber(summary.dispatchedSets || 0)} Sets
                    </p>
                    <p className="text-[11px] font-semibold text-emerald-600 mt-0.5">
                        {summary.dispatchedCount ?? 0} Shipments • {summary.pendingOrdersCount ?? 0} Pending
                    </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Stock Valuation</p>
                    <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-1">
                        {formatCurrency(summary.inventoryValuation || 0)}
                    </p>
                    <p className="text-[11px] font-semibold text-amber-600 mt-0.5">
                        {summary.lowStockCount ?? 0} Low Stock • {formatNumber(summary.rejectedPoolStock || 0)} Rej Pool
                    </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Parties, BOM & CRM</p>
                    <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-1">
                        {summary.totalCustomers ?? 0} Parties
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                        {summary.totalBOMs ?? 0} BOMs • {summary.totalLeads ?? 0} Leads
                    </p>
                </div>
            </div>

            {/* REPORT SOURCE SELECTOR + ONE-CLICK GENERIC BLUEPRINTS */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-4 no-print">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h2 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
                        1. Choose Report Dataset
                    </h2>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setShowSavePresetBox((v) => !v)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                        >
                            <Bookmark size={13} />
                            Save Current Setup
                        </button>
                    </div>
                </div>

                {showSavePresetBox && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                        <input
                            type="text"
                            placeholder="Preset name (e.g. Rajkot Monthly Dispatch, Urgent Pending)..."
                            value={presetNameInput}
                            onChange={(e) => setPresetNameInput(e.target.value)}
                            className="flex-1 bg-white border border-indigo-200 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
                        />
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handleSavePreset}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
                            >
                                Save Template
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowSavePresetBox(false)}
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                )}

                {/* All 12 Dataset Cards / Buttons */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2">
                    {Object.values(REPORT_SCHEMAS).map((schema) => {
                        const Icon = schema.icon;
                        const isActive = activeReportKey === schema.key;
                        const count =
                            schema.key === 'lowStockReport'
                                ? (reportData?.inventoryReport || []).filter(
                                      (r) => r.isLowStock === 'Low Stock' && r.category !== 'Rejected'
                                  ).length
                                : (reportData?.[schema.key] || []).length;

                        return (
                            <button
                                key={schema.key}
                                type="button"
                                onClick={() => switchReportDataset(schema.key)}
                                className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                    isActive
                                        ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                                        : 'bg-slate-50/70 border-slate-200/80 text-slate-700 hover:bg-white hover:border-slate-300'
                                }`}
                            >
                                <div className="flex items-center gap-2 min-w-0">
                                    <Icon
                                        size={15}
                                        className={isActive ? 'text-slate-200 shrink-0' : 'text-slate-600 shrink-0'}
                                    />
                                    <span className="text-xs font-bold truncate">{schema.label}</span>
                                </div>
                                <span
                                    className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md shrink-0 ${
                                        isActive
                                            ? 'bg-white/20 text-white'
                                            : 'bg-white text-slate-600 border border-slate-200'
                                    }`}
                                >
                                    {count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* One-Click Blueprints + User Saved Presets */}
                <div className="pt-2 border-t border-slate-100">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                        Quick Report Templates (1-Click Auto Group & Filter)
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                        {QUICK_BLUEPRINTS.map((bp) => (
                            <button
                                key={bp.id}
                                type="button"
                                title={bp.subtitle}
                                onClick={() => applyBlueprint(bp)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-slate-300 text-xs font-semibold text-slate-700 hover:text-slate-950 transition-colors cursor-pointer"
                            >
                                <FileSpreadsheet size={12} className="text-slate-500" />
                                {bp.title}
                            </button>
                        ))}
                        {savedPresets.map((preset) => (
                            <div
                                key={preset.id}
                                onClick={() => handleLoadSavedPreset(preset)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') handleLoadSavedPreset(preset);
                                }}
                                title={preset.subtitle}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-semibold text-emerald-800 cursor-pointer"
                            >
                                <Bookmark size={12} />
                                {preset.title}
                                <button
                                    type="button"
                                    onClick={(e) => handleDeletePreset(e, preset.id)}
                                    className="ml-1 text-emerald-600 hover:text-rose-600"
                                    aria-label="Delete saved template"
                                >
                                    <Trash2 size={11} />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* GENERIC QUERY BUILDER: SEARCH + FILTERS + GROUP BY + CUSTOM CONDITION + COLUMNS */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-3 no-print">
                <div className="flex flex-col xl:flex-row xl:items-center gap-3">
                    {/* Global Search */}
                    <div className="relative flex-1 min-w-[220px]">
                        <Search
                            size={15}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={`Search anything inside ${activeSchema.label}...`}
                            className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-400 text-xs sm:text-sm font-medium text-slate-800 outline-none transition-all"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>

                    {/* Dynamic Dataset Filters */}
                    <div className="flex flex-wrap items-center gap-2">
                        {activeSchema.filters.map((f) => {
                            const opts = dynamicFilterOptions[f.key] || [];
                            return (
                                <select
                                    key={f.key}
                                    value={dropdownFilters[f.key] || 'all'}
                                    onChange={(e) =>
                                        setDropdownFilters((prev) => ({
                                            ...prev,
                                            [f.key]: e.target.value
                                        }))
                                    }
                                    className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 outline-none focus:border-indigo-400 cursor-pointer"
                                >
                                    <option value="all">All {f.label}</option>
                                    {opts.map((val) => (
                                        <option key={val} value={val}>
                                            {val}
                                        </option>
                                    ))}
                                </select>
                            );
                        })}

                        {/* Dynamic Group-By Selector */}
                        {activeSchema.groupBy.length > 0 && (
                            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50/60">
                                <Layers size={14} className="text-indigo-600 shrink-0" />
                                <select
                                    value={groupByField}
                                    onChange={(e) => {
                                        setGroupByField(e.target.value);
                                        setSortConfig({ key: '', dir: 'desc' });
                                    }}
                                    className="bg-transparent text-xs font-bold text-indigo-800 outline-none cursor-pointer"
                                >
                                    <option value="">Group By: None (Raw Rows)</option>
                                    {activeSchema.groupBy.map((g) => (
                                        <option key={g.key} value={g.key}>
                                            Group By: {g.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        {/* Advanced Rule Toggle */}
                        <button
                            type="button"
                            onClick={() => setShowAdvancedBuilder((v) => !v)}
                            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                                customRule.enabled || showAdvancedBuilder
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                        >
                            <Filter size={14} />
                            Condition
                        </button>

                        {/* Column Chooser Toggle */}
                        {!groupByField && (
                            <button
                                type="button"
                                onClick={() => setShowColumnPicker((v) => !v)}
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                                    showColumnPicker
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                }`}
                            >
                                <SlidersHorizontal size={14} />
                                Columns ({activeColumns.length}/{activeSchema.columns.length})
                            </button>
                        )}

                        {/* Reset */}
                        {(searchQuery ||
                            groupByField ||
                            customRule.enabled ||
                            Object.values(dropdownFilters).some((v) => v && v !== 'all')) && (
                            <button
                                type="button"
                                onClick={handleResetFilters}
                                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                            >
                                <RotateCcw size={13} />
                                Reset
                            </button>
                        )}
                    </div>
                </div>

                {/* Custom Field Condition Rule Drawer */}
                {showAdvancedBuilder && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center gap-2.5">
                        <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider shrink-0">
                            Generic Condition:
                        </span>
                        <select
                            value={customRule.field || activeSchema.columns[0]?.key || ''}
                            onChange={(e) =>
                                setCustomRule((prev) => ({
                                    ...prev,
                                    enabled: true,
                                    field: e.target.value
                                }))
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none"
                        >
                            {activeSchema.columns.map((c) => (
                                <option key={c.key} value={c.key}>
                                    {c.label}
                                </option>
                            ))}
                        </select>

                        <select
                            value={customRule.operator}
                            onChange={(e) =>
                                setCustomRule((prev) => ({
                                    ...prev,
                                    enabled: true,
                                    operator: e.target.value
                                }))
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none"
                        >
                            <option value="contains">Contains</option>
                            <option value="eq">Equals (=)</option>
                            <option value="neq">Not Equals (!=)</option>
                            <option value="gt">Greater Than (&gt;)</option>
                            <option value="lt">Less Than (&lt;)</option>
                        </select>

                        <input
                            type="text"
                            value={customRule.value}
                            onChange={(e) =>
                                setCustomRule((prev) => ({
                                    ...prev,
                                    enabled: e.target.value.trim().length > 0,
                                    field: prev.field || activeSchema.columns[0]?.key || '',
                                    value: e.target.value
                                }))
                            }
                            placeholder="Enter value (e.g. 100 or Rajkot)..."
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 outline-none"
                        />

                        {customRule.enabled && (
                            <button
                                type="button"
                                onClick={() => setCustomRule(DEFAULT_CUSTOM_RULE)}
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-rose-600 text-xs font-bold cursor-pointer"
                            >
                                Clear Rule
                            </button>
                        )}
                    </div>
                )}

                {/* Column Customizer Panel */}
                {showColumnPicker && !groupByField && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                                Toggle Report Columns (Applies to Table, CSV & Print PDF)
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleShowAllColumns}
                                    className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                                >
                                    Show All
                                </button>
                                <span className="text-slate-300">|</span>
                                <button
                                    type="button"
                                    onClick={handleResetDefaultColumns}
                                    className="text-xs font-bold text-slate-600 hover:underline cursor-pointer"
                                >
                                    Reset Default
                                </button>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                            {activeSchema.columns.map((col) => {
                                const isChecked = activeColumns.some((c) => c.key === col.key);
                                return (
                                    <label
                                        key={col.key}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                                            isChecked
                                                ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                                                : 'bg-white border-slate-200 text-slate-500'
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isChecked}
                                            onChange={() => handleToggleColumn(col.key)}
                                            className="accent-indigo-600"
                                        />
                                        {col.label}
                                    </label>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Live Result Summary Meta Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
                    <div className="flex items-center gap-2 flex-wrap">
                        <CheckCircle2 size={14} className="text-emerald-600" />
                        <span>
                            Showing <strong className="text-slate-900">{processedRows.length}</strong>{' '}
                            {groupByField ? 'grouped rows' : 'records'}
                            {groupByField
                                ? ` (from ${filteredRawRows.length} matching records)`
                                : ` (out of ${rawRows.length} total)`}
                        </span>
                    </div>
                    <span className="font-semibold text-slate-500">{timeframeLabel}</span>
                </div>
            </div>

            {/* DATA PRESENTATION: LOADING / EMPTY / MOBILE CARDS + DESKTOP TABLE */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden no-print">
                {isLoading ? (
                    <div className="p-12 text-center space-y-2">
                        <RefreshCw size={24} className="animate-spin text-indigo-600 mx-auto" />
                        <p className="text-sm font-semibold text-slate-500">
                            Generating {activeSchema.label}...
                        </p>
                    </div>
                ) : processedRows.length === 0 ? (
                    <div className="p-12 text-center space-y-2">
                        <FileSpreadsheet size={32} className="text-slate-300 mx-auto" />
                        <p className="text-sm font-bold text-slate-700">
                            No matching records found for {activeSchema.label}
                        </p>
                        <p className="text-xs text-slate-500">
                            Try switching Timeframe to <strong>All Time</strong> or clearing active filters.
                        </p>
                    </div>
                ) : (
                    <>
                        {/* Mobile & Tablet Cards (< xl) */}
                        <div className="block xl:hidden divide-y divide-slate-100">
                            {/* Mobile Totals Banner */}
                            {Object.keys(columnTotals).length > 0 && (
                                <div className="p-3.5 bg-indigo-50/70 border-b border-indigo-100">
                                    <p className="text-[11px] font-extrabold text-indigo-700 uppercase tracking-wider mb-2">
                                        Summary Totals ({processedRows.length} Rows)
                                    </p>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                        {activeColumns
                                            .filter((c) => columnTotals[c.key] !== undefined)
                                            .slice(0, 6)
                                            .map((col) => (
                                                <div
                                                    key={col.key}
                                                    className="bg-white rounded-lg p-2 border border-indigo-100"
                                                >
                                                    <p className="text-[10px] font-semibold text-slate-400 uppercase truncate">
                                                        {col.label}
                                                    </p>
                                                    <p className="text-xs font-extrabold text-slate-900 mt-0.5">
                                                        {formatCellValue(
                                                            { [col.key]: columnTotals[col.key] },
                                                            col
                                                        )}
                                                    </p>
                                                </div>
                                            ))}
                                    </div>
                                </div>
                            )}

                            {processedRows.map((row, idx) => {
                                const primaryCol = activeColumns[0];
                                const secondaryCol = activeColumns[1];
                                const badgeCol = activeColumns.find((c) => c.type === 'badge');
                                const detailCols = activeColumns.filter(
                                    (c) =>
                                        c.key !== primaryCol?.key &&
                                        c.key !== secondaryCol?.key &&
                                        c.key !== badgeCol?.key
                                );

                                return (
                                    <div key={row.id || idx} className="p-4 space-y-2.5">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-sm font-extrabold text-slate-900 break-words">
                                                    {primaryCol ? formatCellValue(row, primaryCol) : '-'}
                                                </p>
                                                {secondaryCol && (
                                                    <p className="text-xs font-semibold text-slate-500 mt-0.5 break-words">
                                                        {secondaryCol.label}: {formatCellValue(row, secondaryCol)}
                                                    </p>
                                                )}
                                            </div>
                                            {badgeCol && (
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${getBadgeClass(
                                                        row[badgeCol.key]
                                                    )}`}
                                                >
                                                    {formatCellValue(row, badgeCol)}
                                                </span>
                                            )}
                                        </div>

                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                                            {detailCols.map((col) => (
                                                <div
                                                    key={col.key}
                                                    className="bg-slate-50 rounded-lg px-2.5 py-1.5"
                                                >
                                                    <p className="text-[10px] font-bold text-slate-400 uppercase truncate">
                                                        {col.label}
                                                    </p>
                                                    <p className="text-xs font-bold text-slate-800 mt-0.5 break-words">
                                                        {formatCellValue(row, col)}
                                                    </p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Desktop Sortable Data Table (xl+) */}
                        <div className="hidden xl:block overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200">
                                        {activeColumns.map((col) => {
                                            const isNumeric = [
                                                'number',
                                                'currency',
                                                'weight',
                                                'percent'
                                            ].includes(col.type);
                                            const isSorted = sortConfig.key === col.key;
                                            return (
                                                <th
                                                    key={col.key}
                                                    onClick={() => handleToggleSort(col.key)}
                                                    className={`px-3.5 py-3 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider select-none cursor-pointer hover:bg-slate-100/80 whitespace-nowrap ${
                                                        isNumeric ? 'text-right' : 'text-left'
                                                    }`}
                                                >
                                                    <div
                                                        className={`inline-flex items-center gap-1 ${
                                                            isNumeric ? 'justify-end' : ''
                                                        }`}
                                                    >
                                                        <span>{col.label}</span>
                                                        {isSorted ? (
                                                            sortConfig.dir === 'asc' ? (
                                                                <ArrowUp size={12} className="text-indigo-600" />
                                                            ) : (
                                                                <ArrowDown size={12} className="text-indigo-600" />
                                                            )
                                                        ) : (
                                                            <ArrowUpDown size={11} className="text-slate-300" />
                                                        )}
                                                    </div>
                                                </th>
                                            );
                                        })}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs">
                                    {processedRows.map((row, idx) => (
                                        <tr
                                            key={row.id || idx}
                                            className="hover:bg-indigo-50/30 transition-colors"
                                        >
                                            {activeColumns.map((col) => {
                                                const isNumeric = [
                                                    'number',
                                                    'currency',
                                                    'weight',
                                                    'percent'
                                                ].includes(col.type);
                                                const formatted = formatCellValue(row, col);

                                                if (col.type === 'badge') {
                                                    return (
                                                        <td key={col.key} className="px-3.5 py-2.5 whitespace-nowrap">
                                                            <span
                                                                className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${getBadgeClass(
                                                                    row[col.key]
                                                                )}`}
                                                            >
                                                                {formatted}
                                                            </span>
                                                        </td>
                                                    );
                                                }

                                                if (col.type === 'code') {
                                                    return (
                                                        <td
                                                            key={col.key}
                                                            className="px-3.5 py-2.5 font-mono font-bold text-indigo-700 whitespace-nowrap"
                                                        >
                                                            {formatted}
                                                        </td>
                                                    );
                                                }

                                                return (
                                                    <td
                                                        key={col.key}
                                                        className={`px-3.5 py-2.5 font-medium text-slate-700 ${
                                                            isNumeric
                                                                ? 'text-right font-bold tabular-nums whitespace-nowrap'
                                                                : 'max-w-[260px] truncate'
                                                        }`}
                                                        title={formatted}
                                                    >
                                                        {formatted}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                                {Object.keys(columnTotals).length > 0 && (
                                    <tfoot>
                                        <tr className="bg-slate-900 text-white text-xs font-extrabold">
                                            {activeColumns.map((col, idx) => {
                                                const isNumeric = [
                                                    'number',
                                                    'currency',
                                                    'weight',
                                                    'percent'
                                                ].includes(col.type);
                                                if (idx === 0) {
                                                    return (
                                                        <td key={col.key} className="px-3.5 py-3 whitespace-nowrap">
                                                            TOTAL ({processedRows.length} rows)
                                                        </td>
                                                    );
                                                }
                                                const tot = columnTotals[col.key];
                                                return (
                                                    <td
                                                        key={col.key}
                                                        className={`px-3.5 py-3 whitespace-nowrap ${
                                                            isNumeric ? 'text-right tabular-nums' : ''
                                                        }`}
                                                    >
                                                        {tot !== undefined
                                                            ? `${col.avg ? 'Avg ' : ''}${formatCellValue(
                                                                  { [col.key]: tot },
                                                                  col
                                                              )}`
                                                            : ''}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>
                    </>
                )}
            </div>

            {/* FORMAL A4 PRINT SHEET (Visible ONLY during window.print() / Save PDF) */}
            <div className="print-only p-4 text-slate-900">
                <div className="border-b-2 border-slate-900 pb-3 mb-4 flex items-start justify-between gap-4">
                    <div>
                        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                            Rudra ERP — Management Report
                        </p>
                        <h1 className="text-xl font-extrabold text-slate-900">
                            {activeSchema.label}
                            {groupByField ? ` (Grouped by ${groupByField})` : ''}
                        </h1>
                        <p className="text-xs text-slate-600 mt-0.5">{activeSchema.description}</p>
                    </div>
                    <div className="text-right text-[11px] text-slate-700 space-y-0.5">
                        <p>
                            <strong>Timeframe:</strong> {timeframeLabel}
                        </p>
                        <p>
                            <strong>Records:</strong> {processedRows.length}
                        </p>
                        <p>
                            <strong>Printed:</strong> {formatDisplayDate(new Date().toISOString(), true)}
                        </p>
                    </div>
                </div>

                <table className="w-full border-collapse border border-slate-400 text-[10px]">
                    <thead>
                        <tr className="bg-slate-100">
                            {activeColumns.map((col) => {
                                const isNumeric = [
                                    'number',
                                    'currency',
                                    'weight',
                                    'percent'
                                ].includes(col.type);
                                return (
                                    <th
                                        key={col.key}
                                        className={`border border-slate-400 px-2 py-1.5 font-bold uppercase ${
                                            isNumeric ? 'text-right' : 'text-left'
                                        }`}
                                    >
                                        {col.label}
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody>
                        {processedRows.map((row, idx) => (
                            <tr key={row.id || idx} className="print-break-inside-avoid">
                                {activeColumns.map((col) => {
                                    const isNumeric = [
                                        'number',
                                        'currency',
                                        'weight',
                                        'percent'
                                    ].includes(col.type);
                                    return (
                                        <td
                                            key={col.key}
                                            className={`border border-slate-300 px-2 py-1 ${
                                                isNumeric ? 'text-right font-semibold' : 'text-left'
                                            }`}
                                        >
                                            {formatCellValue(row, col)}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                    {Object.keys(columnTotals).length > 0 && (
                        <tfoot>
                            <tr className="bg-slate-200 font-bold">
                                {activeColumns.map((col, idx) => {
                                    const isNumeric = [
                                        'number',
                                        'currency',
                                        'weight',
                                        'percent'
                                    ].includes(col.type);
                                    if (idx === 0) {
                                        return (
                                            <td key={col.key} className="border border-slate-400 px-2 py-1.5">
                                                TOTAL ({processedRows.length})
                                            </td>
                                        );
                                    }
                                    const tot = columnTotals[col.key];
                                    return (
                                        <td
                                            key={col.key}
                                            className={`border border-slate-400 px-2 py-1.5 ${
                                                isNumeric ? 'text-right' : 'text-left'
                                            }`}
                                        >
                                            {tot !== undefined
                                                ? formatCellValue({ [col.key]: tot }, col)
                                                : ''}
                                        </td>
                                    );
                                })}
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>
        </div>
    );
}
