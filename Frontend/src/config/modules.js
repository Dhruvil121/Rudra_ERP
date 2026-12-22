import { ShoppingCart, Settings, Users, Box, Layers, Truck, FileText, Megaphone, Receipt, ShoppingBag, BookOpen, RotateCcw, FileSpreadsheet } from 'lucide-react';

/**
 * @typedef {Object} ModuleConfig
 * @property {string} id
 * @property {string} title
 * @property {string} description
 * @property {string} path
 * @property {Object} icon - Lucide React component
 * @property {'blue' | 'green' | 'purple' | 'orange' | 'red'} theme
 * @property {string[]} actions - Available permission actions for this module
 */

/** @type {ModuleConfig[]} */
export const ERP_MODULES = [
    {
        id: 'customer',
        title: 'Customer',
        description: 'Manage Customers & Parties',
        path: '/customers',
        icon: Users,
        theme: 'purple',
        actions: ['view', 'add', 'edit', 'delete', 'print'],
    },
    {
        id: 'order',
        title: 'Order',
        description: 'Manage New & Existing Orders',
        path: '/orders',
        icon: ShoppingCart,
        theme: 'blue',
        actions: ['view', 'add', 'edit', 'delete', 'approve', 'print'],
    },
    {
        id: 'inventory',
        title: 'Inventory',
        description: 'Manage Stock & Inventory',
        path: '/inventory',
        icon: Box,
        theme: 'orange',
        actions: ['view', 'add', 'edit', 'delete', 'export'],
    },
    {
        id: 'process',
        title: 'Process',
        description: 'Manage Manufacturing Processes',
        path: '/process',
        icon: Settings,
        theme: 'green',
        actions: ['view', 'add', 'edit'],
    },
    {
        id: 'assembling',
        title: 'Assembling',
        description: 'Manage Final Assembly',
        path: '/assembling',
        icon: Layers,
        theme: 'blue',
        actions: ['view', 'add', 'edit'],
    },
    {
        id: 'dispatch',
        title: 'Dispatch',
        description: 'Manage Dispatched Batches & Transport',
        path: '/dispatch',
        icon: Truck,
        theme: 'green',
        actions: ['view', 'add', 'edit', 'print'],
    },
    {
        id: 'reports',
        title: 'Reports',
        description: 'View Reports',
        path: '/reports',
        icon: FileText,
        theme: 'red',
        actions: ['view', 'export', 'print'],
    },
    {
        id: 'leads',
        title: 'Marketplace Leads',
        description: 'Manage external leads from IndiaMART, Justdial, etc.',
        path: '/leads',
        icon: Megaphone,
        theme: 'blue',
        actions: ['view', 'edit'],
    },
    {
        id: 'BOM',
        title: 'BOM',
        description: 'Manage Bill of Materials',
        path: '/BOM',
        icon: Box,
        theme: 'green',
        actions: ['view', 'add', 'edit', 'delete', 'print'],
    },
    {
        id: 'billing',
        title: 'Sales Invoice',
        description: 'GST Tax Invoices & Delivery Challans',
        path: '/billing',
        icon: Receipt,
        theme: 'blue',
        actions: ['view', 'add', 'edit', 'delete', 'print'],
    },
    {
        id: 'purchase',
        title: 'Purchase Bills',
        description: 'Vendor Purchases & Auto Stock Inward',
        path: '/purchase',
        icon: ShoppingBag,
        theme: 'orange',
        actions: ['view', 'add', 'edit', 'delete', 'print'],
    },
    {
        id: 'ledger',
        title: 'Party Ledger',
        description: 'Receivables, Payables, Cash & Bank Book',
        path: '/ledger',
        icon: BookOpen,
        theme: 'purple',
        actions: ['view', 'add', 'delete', 'print'],
    },
    {
        id: 'notes',
        title: 'Returns & Notes',
        description: 'Sales Returns, Credit & Debit Notes',
        path: '/notes',
        icon: RotateCcw,
        theme: 'red',
        actions: ['view', 'add', 'delete', 'print'],
    },
    {
        id: 'gst_backup',
        title: 'GST & Backup',
        description: 'GSTR-1, GSTR-2 Summary & Data Export',
        path: '/gst-backup',
        icon: FileSpreadsheet,
        theme: 'green',
        actions: ['view', 'export', 'print'],
    }
];

export const FACTORY_PROCESSES = [
    "Cutting",
    "Drilling",
    "Turning",
    "Polish",
    "Buffing",
    "Plating",
    "Packing",
    "Quality Check",
    "Painting",
    "Assembling",
];