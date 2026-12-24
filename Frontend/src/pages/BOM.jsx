import { useState, useMemo } from 'react';
import {
    Search, Plus, Edit2, Trash2, ArrowLeft, Check, X, FileJson,
    Loader2, Factory, Package, ArrowRight, Boxes, Layers,
    DollarSign, AlertCircle, Printer, Copy, Lock, ChevronDown, ChevronRight
} from 'lucide-react';
import { PermissionGuard } from '../components/auth/PermissionGuard';
import { ACTIONS } from '../context/authStore';
import { useBOMs, useSaveBOM, useDeleteBOM } from '../hooks/useBOMMasterData';
import { useInventory, useQuickAddInventoryItem } from '../hooks/useInventoryData';
import { useOrders } from '../hooks/useOrderData';
import { useCustomerList } from '../hooks/useCustomerData';
import { useFeedback } from '../context/FeedbackContext';
import { STANDARD_FITTING_KIT_PRESETS, STANDARD_PACKAGING_PRESETS } from '../utils/defaultKitPresets';
import {
    getBomPartyMappings,
    getBomsForCode,
    computeNextBomVersion,
    didInHousePartsChange,
    parseBomVersionScore,
    resolveInventoryOptionForPart
} from '../utils/bomParty';

const generateRowId = () => Math.random().toString(36).substring(2, 10);
const INITIAL_PARTY_MAPPING = { partyId: '', partyName: '', partyCode: '', partyItemCode: '' };

const buildPresetRows = (presets, invItems, templateRow) =>
    presets.map((p) => {
        const matched = (invItems || []).find(
            (it) => it.name?.trim().toUpperCase() === p.fieldName.trim().toUpperCase()
        );
        return {
            ...templateRow,
            ...p,
            id: generateRowId(),
            inventorySubItemId: matched?._id || matched?.id || '',
            inventoryGroupId: matched?.groupId || '',
            unit: matched?.uom || p.unit || 'Pcs'
        };
    });

export default function BOMModule() {
    const [view, setView] = useState('list');
    const [selectedBOM, setSelectedBOM] = useState(null);

    const { data: boms = [], isLoading } = useBOMs();
    const saveMutation = useSaveBOM();
    const deleteMutation = useDeleteBOM();

    const handleNavigate = (newView, bom = null) => {
        setSelectedBOM(bom);
        setView(newView);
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
                <BOMList
                    boms={boms}
                    onNavigate={handleNavigate}
                    onDelete={deleteMutation.mutateAsync}
                />
            )}
            {view === 'form' && (
                <BOMForm
                    initialData={selectedBOM}
                    boms={boms}
                    onNavigate={handleNavigate}
                    onSave={saveMutation.mutateAsync}
                />
            )}
        </div>
    );
}

// ==========================================
// 1. LIST VIEW
// ==========================================
function BOMList({ boms, onNavigate, onDelete }) {
    const [searchTerm, setSearchTerm] = useState('');
    const [listMode, setListMode] = useState('grouped'); // 'grouped' | 'all'
    const [expandedCodes, setExpandedCodes] = useState({});
    const { showConfirm, showToast } = useFeedback();

    const filteredBOMs = boms
        .filter(b => {
            const q = searchTerm.toLowerCase();
            const mappings = getBomPartyMappings(b);
            return (
                b.finishedItemCode?.toLowerCase().includes(q) ||
                b.productName?.toLowerCase().includes(q) ||
                String(b.version || '').toLowerCase().includes(q) ||
                mappings.some(
                    (m) =>
                        m.partyCode.toLowerCase().includes(q) ||
                        m.partyName.toLowerCase().includes(q) ||
                        m.partyItemCode.toLowerCase().includes(q)
                )
            );
        })
        .sort((a, b) => {
            const codeCmp = String(a.finishedItemCode || '').localeCompare(String(b.finishedItemCode || ''));
            if (codeCmp !== 0) return codeCmp;
            return parseBomVersionScore(b.version) - parseBomVersionScore(a.version);
        });

    const groupedBOMs = useMemo(() => {
        const map = new Map();
        filteredBOMs.forEach((bom) => {
            const code = String(bom.finishedItemCode || 'UNKNOWN').trim().toUpperCase();
            if (!map.has(code)) map.set(code, []);
            map.get(code).push(bom);
        });
        return Array.from(map.entries()).map(([code, versions]) => ({
            code,
            versions: versions.sort((a, b) => parseBomVersionScore(b.version) - parseBomVersionScore(a.version)),
            latest: versions[0]
        }));
    }, [filteredBOMs]);

    const handleCreateNewVersion = (sourceBom) => {
        const siblings = getBomsForCode(boms, sourceBom.finishedItemCode);
        const nextVer = computeNextBomVersion(siblings);
        onNavigate('form', {
            ...sourceBom,
            _id: undefined,
            _isNewVersionClone: true,
            _versionSourceId: sourceBom._id,
            _sourceVersion: sourceBom.version || '1.0',
            version: nextVer,
            changeNote: '',
            partyMappings: []
        });
    };

    const toggleExpand = (code) => {
        setExpandedCodes((prev) => ({ ...prev, [code]: !prev[code] }));
    };

    const handleDelete = async (bom) => {
        const ok = await showConfirm({
            title: 'Delete BOM Recipe',
            message: `Delete BOM recipe for "${bom.finishedItemCode}"?`,
            type: 'danger',
            confirmText: 'Delete'
        });
        if (!ok) return;
        try {
            await onDelete(bom._id);
            showToast('BOM deleted successfully', 'success');
        } catch (e) {
            showToast(e.message || 'Failed to delete BOM', 'error');
        }
    };

    return (
        <div className="space-y-4 max-w-7xl mx-auto w-full max-w-full min-w-0">
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-4 border-b border-slate-200">
                <div className="flex items-center gap-3">
                    <div className="p-3 bg-indigo-100 text-indigo-600 rounded-xl shrink-0">
                        <FileJson className="w-6 h-6" />
                    </div>
                    <div>
                        <h1 className="text-xl font-bold text-slate-800">Bill of Materials (BOM)</h1>
                        <p className="text-sm text-slate-500">
                            1. In-House Parts (Process) • 2. Bolt & Fitting Kit • 3. Packaging (Paking)
                        </p>
                    </div>
                </div>
                <div className="no-print flex items-center gap-2 self-start sm:self-auto">
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="flex items-center justify-center gap-2 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 text-sm font-semibold rounded-lg hover:bg-slate-50 shadow-xs"
                    >
                        <Printer className="w-4 h-4 text-slate-500" /> Print List
                    </button>
                    <PermissionGuard module="bom" action={ACTIONS.ADD}>
                        <button
                            onClick={() => onNavigate('form')}
                            className="flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 shadow-sm"
                        >
                            <Plus className="w-4 h-4" /> Create Recipe
                        </button>
                    </PermissionGuard>
                </div>
            </div>

            <div className="no-print bg-white p-3 rounded-xl shadow-sm border border-slate-200 flex flex-wrap items-center justify-between gap-3 w-full">
                <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                    <input
                        type="text"
                        placeholder="Search Rudra Code, Version, Party Code, Party Item Code..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                </div>
                <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
                    <button
                        type="button"
                        onClick={() => setListMode('grouped')}
                        className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                            listMode === 'grouped'
                                ? 'bg-slate-900 text-white shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        Grouped by Code ({groupedBOMs.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setListMode('all')}
                        className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                            listMode === 'all'
                                ? 'bg-slate-900 text-white shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        All Versions ({filteredBOMs.length})
                    </button>
                </div>
            </div>

            {listMode === 'grouped' && (
                <div className="no-print space-y-3">
                    {groupedBOMs.map(({ code, versions, latest }) => {
                        const isExpanded = expandedCodes[code] ?? (versions.length > 1 || Boolean(searchTerm));
                        return (
                            <div key={code} className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                                <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                                    <button
                                        type="button"
                                        onClick={() => toggleExpand(code)}
                                        className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                                    >
                                        {isExpanded ? (
                                            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                                        ) : (
                                            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                                        )}
                                        <span className="px-2.5 py-0.5 bg-indigo-600 text-white text-sm font-black rounded-md">
                                            {code}
                                        </span>
                                        <div className="min-w-0">
                                            <div className="text-sm font-bold text-slate-800 truncate">
                                                {latest?.productName || code}
                                                {latest?.defaultSize && (
                                                    <span className="ml-2 text-xs font-semibold text-slate-500">
                                                        • Size: {latest.defaultSize}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                                <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded-full">
                                                    {versions.length} {versions.length === 1 ? 'Version' : 'Versions'}
                                                </span>
                                                {versions.map((v) => (
                                                    <span
                                                        key={v._id}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            onNavigate('form', v);
                                                        }}
                                                        className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-slate-300 text-slate-700 hover:border-indigo-500 hover:text-indigo-700 cursor-pointer"
                                                    >
                                                        v{v.version || '1.0'}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    </button>
                                    <PermissionGuard module="bom" action={ACTIONS.ADD}>
                                        <button
                                            type="button"
                                            onClick={() => handleCreateNewVersion(latest)}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-50 text-xs font-bold rounded-lg cursor-pointer"
                                        >
                                            <Copy className="w-3.5 h-3.5" /> + New Version
                                        </button>
                                    </PermissionGuard>
                                </div>

                                {isExpanded && (
                                    <div className="divide-y divide-slate-100">
                                        {versions.map((bom) => {
                                            const fittingCost = (bom.components || []).reduce((sum, c) => sum + (Number(c.total) || (Number(c.quantity || 1) * Number(c.rate || 0))), 0);
                                            const packingCost = (bom.packaging || []).reduce((sum, p) => sum + (Number(p.total) || (Number(p.quantity || 1) * Number(p.rate || 0))), 0);
                                            const totalCost = fittingCost + packingCost;
                                            const mappings = getBomPartyMappings(bom);
                                            return (
                                                <div key={bom._id} className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70">
                                                    <div className="space-y-1.5 flex-1 min-w-0">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="px-2 py-0.5 bg-slate-900 text-white text-[11px] font-black rounded">
                                                                v{bom.version || '1.0'}
                                                            </span>
                                                            {mappings.length > 0 ? (
                                                                mappings.map((m, idx) => (
                                                                    <span key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-800 text-[11px] font-semibold">
                                                                        {m.partyCode && <strong className="font-mono text-indigo-700">{m.partyCode}</strong>}
                                                                        {m.partyName && <span>{m.partyName}</span>}
                                                                        {m.partyItemCode && <span className="text-teal-700 font-bold">→ {m.partyItemCode}</span>}
                                                                    </span>
                                                                ))
                                                            ) : (
                                                                <span className="text-[11px] text-slate-400 font-medium">Generic (All Parties)</span>
                                                            )}
                                                            {bom.changeNote && (
                                                                <span className="text-[10px] text-slate-500 italic">({bom.changeNote})</span>
                                                            )}
                                                        </div>
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            {(bom.inHouseParts || []).map((pt, pIdx) => (
                                                                <span key={pIdx} className="px-2 py-0.5 bg-blue-50 border border-blue-200/80 text-blue-800 text-[10px] font-bold rounded">
                                                                    {String(pt.fieldName || '').trim()}
                                                                    {pt.sizeDetails ? ` (${String(pt.sizeDetails).trim()})` : ''} ×{pt.qtyInPieces || 1}
                                                                </span>
                                                            ))}
                                                            {totalCost > 0 && (
                                                                <span className="text-[11px] font-bold text-slate-600 ml-1">
                                                                    ₹{totalCost.toFixed(2)}/Set
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        <PermissionGuard module="bom" action={ACTIONS.ADD}>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleCreateNewVersion(bom)}
                                                                title="Create new version from this BOM (keeps base code, name & size fixed)"
                                                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md cursor-pointer"
                                                            >
                                                                <Copy className="w-3 h-3" /> New Ver.
                                                            </button>
                                                        </PermissionGuard>
                                                        <PermissionGuard module="bom" action={ACTIONS.EDIT}>
                                                            <button
                                                                type="button"
                                                                onClick={() => onNavigate('form', bom)}
                                                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                                                            >
                                                                <Edit2 className="w-3 h-3" /> Edit
                                                            </button>
                                                        </PermissionGuard>
                                                        <PermissionGuard module="bom" action={ACTIONS.DELETE}>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDelete(bom)}
                                                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                                                                title="Delete this version"
                                                            >
                                                                <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        </PermissionGuard>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                    {groupedBOMs.length === 0 && (
                        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                            No BOM recipes found matching your search.
                        </div>
                    )}
                </div>
            )}

            {listMode === 'all' && (
            <div className="no-print bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs w-full">
                {/* Mobile & Tablet Cards View (xl:hidden) */}
                <div className="block xl:hidden divide-y divide-slate-100">
                    {filteredBOMs.map((bom) => {
                        const fittingCost = (bom.components || []).reduce((sum, c) => sum + (Number(c.total) || (Number(c.quantity || 1) * Number(c.rate || 0))), 0);
                        const packingCost = (bom.packaging || []).reduce((sum, p) => sum + (Number(p.total) || (Number(p.quantity || 1) * Number(p.rate || 0))), 0);
                        const totalCost = fittingCost + packingCost;
                        const mappings = getBomPartyMappings(bom);

                        return (
                            <div key={bom._id} className="p-3.5 space-y-2.5 hover:bg-slate-50/60 transition-colors">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        {mappings[0]?.partyItemCode && (
                                            <span className="px-1.5 py-0.5 bg-teal-50 text-teal-800 border border-teal-200 text-xs font-bold rounded">
                                                {mappings[0].partyItemCode}
                                            </span>
                                        )}
                                        <span className="font-bold text-indigo-600 text-sm">({bom.finishedItemCode})</span>
                                        {mappings.length > 1 && (
                                            <span className="px-1.5 py-0.5 bg-indigo-50 text-indigo-700 text-[10px] font-bold rounded">
                                                {mappings.length} Parties
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-[10px] text-slate-400 font-semibold">v{bom.version}</span>
                                        <span
                                            className={`px-2 py-0.5 text-[10px] font-bold rounded-full uppercase ${
                                                bom.isActive
                                                    ? 'bg-green-100 text-green-700'
                                                    : 'bg-red-100 text-red-700'
                                            }`}
                                        >
                                            {bom.isActive ? 'Active' : 'Inactive'}
                                        </span>
                                    </div>
                                </div>

                                <div className="text-xs font-semibold text-slate-800">
                                    {bom.productName || 'Recipe Item'}
                                </div>
                                {mappings.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">
                                        {mappings.map((m, mIdx) => (
                                            <span key={mIdx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                                                {m.partyCode && <strong className="font-mono text-indigo-700">{m.partyCode}</strong>}
                                                {m.partyName && <span>{m.partyName}</span>}
                                                {m.partyItemCode && <span className="text-teal-700 font-bold">→ {m.partyItemCode}</span>}
                                            </span>
                                        ))}
                                    </div>
                                )}

                                {(bom.defaultSize || bom.defaultFinishing) && (
                                    <div className="text-[11px] text-slate-500">
                                        {bom.defaultSize ? `Size: ${bom.defaultSize} ` : ''}
                                        {bom.defaultFinishing ? `• Finish: ${bom.defaultFinishing}` : ''}
                                    </div>
                                )}

                                <div className="flex items-center gap-1.5 flex-wrap text-xs pt-1">
                                    <span className="px-2 py-0.5 bg-blue-50 text-blue-700 text-[10px] font-bold rounded-full">
                                        {bom.inHouseParts?.length || 0} In-House
                                    </span>
                                    <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 text-[10px] font-bold rounded-full">
                                        {bom.components?.length || 0} Fittings
                                    </span>
                                    <span className="px-2 py-0.5 bg-amber-50 text-amber-700 text-[10px] font-bold rounded-full">
                                        {bom.packaging?.length || 0} Pkg
                                    </span>
                                </div>

                                <div className="flex items-center justify-between pt-2 border-t border-slate-50 text-xs">
                                    <span className="text-slate-500 font-medium">
                                        Unit Cost: <strong className="text-slate-800 font-bold">{totalCost > 0 ? `₹${totalCost.toFixed(2)}` : '-'}</strong>
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <PermissionGuard module="bom" action={ACTIONS.ADD}>
                                            <button
                                                type="button"
                                                onClick={() => handleCreateNewVersion(bom)}
                                                className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded"
                                            >
                                                <Copy className="w-3 h-3" /> Ver+
                                            </button>
                                        </PermissionGuard>
                                        <PermissionGuard module="bom" action={ACTIONS.EDIT}>
                                            <button
                                                onClick={() => onNavigate('form', bom)}
                                                className="p-1 text-slate-400 hover:text-blue-600 rounded"
                                            >
                                                <Edit2 className="w-4 h-4" />
                                            </button>
                                        </PermissionGuard>
                                        <PermissionGuard module="bom" action={ACTIONS.DELETE}>
                                            <button
                                                onClick={() => handleDelete(bom)}
                                                className="p-1 text-slate-400 hover:text-red-600 rounded"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </PermissionGuard>
                                    </div>
                                </div>
                            </div>
                        );
                    })}

                    {filteredBOMs.length === 0 && (
                        <div className="p-8 text-center text-xs text-slate-400">
                            No BOM recipes found matching your search.
                        </div>
                    )}
                </div>

                {/* Desktop Table View (hidden lg:block) */}
                <div className="hidden xl:block overflow-x-auto w-full">
                    <table className="w-full text-left border-collapse min-w-[750px]">
                    <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                            <th className="p-4">Rudra Code</th>
                            <th className="p-4">Party &amp; Party Item Code</th>
                            <th className="p-4">Product Name / Specs</th>
                            <th className="p-4 text-center">In-House Parts</th>
                            <th className="p-4 text-center">Fitting Kit (AM)</th>
                            <th className="p-4 text-center">Packaging (Paking)</th>
                            <th className="p-4 text-right">Est. Unit Cost</th>
                            <th className="p-4">Version</th>
                            <th className="p-4">Status</th>
                            <th className="p-4 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {filteredBOMs.map((bom) => {
                            const fittingCost = (bom.components || []).reduce((sum, c) => sum + (Number(c.total) || (Number(c.quantity || 1) * Number(c.rate || 0))), 0);
                            const packingCost = (bom.packaging || []).reduce((sum, p) => sum + (Number(p.total) || (Number(p.quantity || 1) * Number(p.rate || 0))), 0);
                            const totalCost = fittingCost + packingCost;
                            const mappings = getBomPartyMappings(bom);

                            return (
                                <tr key={bom._id} className="hover:bg-slate-50">
                                    <td className="p-4 font-bold text-indigo-600">{bom.finishedItemCode}</td>
                                    <td className="p-4">
                                        {mappings.length > 0 ? (
                                            <div className="space-y-1.5">
                                                {mappings.map((m, mIdx) => (
                                                    <div key={mIdx} className={mIdx > 0 ? 'pt-1 border-t border-slate-100' : ''}>
                                                        <div className="text-xs font-bold text-slate-800">
                                                            {m.partyCode && (
                                                                <span className="mr-1.5 px-1.5 py-0.5 bg-slate-100 text-slate-800 rounded font-mono">
                                                                    {m.partyCode}
                                                                </span>
                                                            )}
                                                            {m.partyName || ''}
                                                        </div>
                                                        {m.partyItemCode && (
                                                            <div className="text-[11px] font-bold text-teal-700 mt-0.5">
                                                                Item Code: {m.partyItemCode}
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <span className="text-xs text-slate-400">Generic (All Parties)</span>
                                        )}
                                    </td>
                                    <td className="p-4">
                                        <div className="text-sm font-semibold text-slate-800">{bom.productName || '-'}</div>
                                        <div className="text-xs text-slate-400">
                                            {bom.defaultSize ? `Size: ${bom.defaultSize} ` : ''}
                                            {bom.defaultFinishing ? `• Finish: ${bom.defaultFinishing}` : ''}
                                        </div>
                                    </td>
                                    <td className="p-4 text-center">
                                        <span className="px-2.5 py-1 bg-blue-50 text-blue-700 text-xs font-bold rounded-full">
                                            {bom.inHouseParts?.length || 0} Parts
                                        </span>
                                    </td>
                                    <td className="p-4 text-center">
                                        <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-full">
                                            {bom.components?.length || 0} Items
                                        </span>
                                    </td>
                                    <td className="p-4 text-center">
                                        <span className="px-2.5 py-1 bg-amber-50 text-amber-700 text-xs font-bold rounded-full">
                                            {bom.packaging?.length || 0} Pkg Items
                                        </span>
                                    </td>
                                    <td className="p-4 text-right text-sm font-black text-slate-800">
                                        {totalCost > 0 ? `₹${totalCost.toFixed(2)}` : '-'}
                                    </td>
                                    <td className="p-4 text-sm text-slate-600">v{bom.version}</td>
                                    <td className="p-4">
                                        <span
                                            className={`px-2 py-1 text-xs font-bold rounded-full uppercase ${
                                                bom.isActive
                                                    ? 'bg-green-100 text-green-700'
                                                    : 'bg-red-100 text-red-700'
                                            }`}
                                        >
                                            {bom.isActive ? 'Active' : 'Inactive'}
                                        </span>
                                    </td>
                                    <td className="p-4 flex justify-end gap-2">
                                        <PermissionGuard module="bom" action={ACTIONS.ADD}>
                                            <button
                                                type="button"
                                                onClick={() => handleCreateNewVersion(bom)}
                                                title="Create New Version (keeps code, name & size fixed)"
                                                className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded"
                                            >
                                                <Copy className="w-3 h-3" /> Ver+
                                            </button>
                                        </PermissionGuard>
                                        <PermissionGuard module="bom" action={ACTIONS.EDIT}>
                                            <button
                                                onClick={() => onNavigate('form', bom)}
                                                className="p-1.5 text-slate-400 hover:text-blue-600"
                                            >
                                                <Edit2 className="w-4 h-4" />
                                            </button>
                                        </PermissionGuard>
                                        <PermissionGuard module="bom" action={ACTIONS.DELETE}>
                                            <button
                                                onClick={() => handleDelete(bom)}
                                                className="p-1.5 text-slate-400 hover:text-red-600"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </PermissionGuard>
                                    </td>
                                </tr>
                            );
                        })}
                        {filteredBOMs.length === 0 && (
                            <tr>
                                <td colSpan="10" className="p-8 text-center text-slate-400">
                                    No BOM recipes found matching your search.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
                </div>
            </div>
            )}

            {/* Print-Only BOM Master List */}
            <div className="print-only p-4">
                <div className="flex justify-between items-start border-b-2 border-slate-800 pb-3 mb-4">
                    <div>
                        <h1 className="text-xl font-black text-slate-900">Rudra Enterprise — Master BOM Recipes</h1>
                        <p className="text-xs text-slate-600">Printed on {new Date().toLocaleString('en-IN')}</p>
                    </div>
                    <div className="text-xs font-bold text-slate-800">Total Recipes: {filteredBOMs.length}</div>
                </div>
                <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                        <tr className="bg-slate-100 font-bold uppercase text-slate-700">
                            <th className="p-2 border border-slate-300">#</th>
                            <th className="p-2 border border-slate-300">Rudra Code</th>
                            <th className="p-2 border border-slate-300">Party / Item Code</th>
                            <th className="p-2 border border-slate-300">Product Name</th>
                            <th className="p-2 border border-slate-300">Size / Finish</th>
                            <th className="p-2 border border-slate-300 text-center">In-House Parts</th>
                            <th className="p-2 border border-slate-300 text-center">Fitting Kit</th>
                            <th className="p-2 border border-slate-300 text-center">Packaging</th>
                            <th className="p-2 border border-slate-300 text-right">Est. Cost</th>
                            <th className="p-2 border border-slate-300">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredBOMs.map((bom, idx) => {
                            const fittingCost = (bom.components || []).reduce((sum, c) => sum + (Number(c.total) || (Number(c.quantity || 1) * Number(c.rate || 0))), 0);
                            const packingCost = (bom.packaging || []).reduce((sum, p) => sum + (Number(p.total) || (Number(p.quantity || 1) * Number(p.rate || 0))), 0);
                            const totalCost = fittingCost + packingCost;
                            return (
                                <tr key={bom._id || idx}>
                                    <td className="p-2 border border-slate-300">{idx + 1}</td>
                                    <td className="p-2 border border-slate-300 font-bold">{bom.finishedItemCode}</td>
                                    <td className="p-2 border border-slate-300">
                                        {getBomPartyMappings(bom)
                                            .map((m) => [m.partyCode, m.partyName, m.partyItemCode ? `Item: ${m.partyItemCode}` : ''].filter(Boolean).join(' • '))
                                            .filter(Boolean)
                                            .join(' | ') || 'Generic'}
                                    </td>
                                    <td className="p-2 border border-slate-300">{bom.productName || '-'}</td>
                                    <td className="p-2 border border-slate-300">{[bom.defaultSize, bom.defaultFinishing].filter(Boolean).join(' • ') || '-'}</td>
                                    <td className="p-2 border border-slate-300 text-center">{bom.inHouseParts?.length || 0}</td>
                                    <td className="p-2 border border-slate-300 text-center">{bom.components?.length || 0}</td>
                                    <td className="p-2 border border-slate-300 text-center">{bom.packaging?.length || 0}</td>
                                    <td className="p-2 border border-slate-300 text-right">{totalCost > 0 ? `₹${totalCost.toFixed(2)}` : '-'}</td>
                                    <td className="p-2 border border-slate-300">{bom.isActive ? 'Active' : 'Inactive'}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ==========================================
// 2. 3-PART SPLIT BOM FORM (In-House | Fitting Kit | Packaging)
// ==========================================
const nz = (v) => (v === 0 || v === '0' || v === '' || v === null || v === undefined ? '' : v);

const INITIAL_IN_HOUSE = {
    id: '',
    fieldName: '',
    sizeDetails: '',
    partCode: '',
    inventoryGroupId: '',
    inventorySubItemId: '',
    qtyInPieces: 1,
    weightPerPcGrams: '',
    processName: ''
};

const INITIAL_AFTER_MARKET = {
    id: '',
    fieldName: '',
    inventoryGroupId: '',
    inventorySubItemId: '',
    quantity: 1,
    rate: '',
    total: '',
    unit: 'Pcs',
    remarks: ''
};

const INITIAL_PACKAGING = {
    id: '',
    fieldName: '',
    inventoryGroupId: '',
    inventorySubItemId: '',
    quantity: 1,
    rate: '',
    total: '',
    unit: 'Pcs',
    remarks: ''
};

function BOMForm({ initialData, boms = [], onNavigate, onSave }) {
    const isNewVersionClone = Boolean(initialData?._isNewVersionClone);
    const isEditing = Boolean(initialData && initialData._id && !isNewVersionClone);
    const [forceOverwrite, setForceOverwrite] = useState(false);
    const { data: inventory = [] } = useInventory();
    const { data: orders = [] } = useOrders();
    const { data: customers = [] } = useCustomerList();
    const quickAddItemMutation = useQuickAddInventoryItem();
    const { showToast } = useFeedback();

    const clientList = useMemo(
        () => customers.filter((c) => !c.group || c.group === 'sundry_debtors'),
        [customers]
    );

    const allSubItems = useMemo(() => {
        return inventory.flatMap(group =>
            (group.subItems || []).map(sub => ({
                ...sub,
                groupName: group.groupName,
                groupId: group._id
            }))
        );
    }, [inventory]);

    const fittingInventoryItems = useMemo(() => {
        return allSubItems.filter(i => i.category === 'After-Market');
    }, [allSubItems]);

    const packagingInventoryItems = useMemo(() => {
        return allSubItems.filter(i => i.category === 'Packaging');
    }, [allSubItems]);

    const [formData, setFormData] = useState(() => {
        if (initialData) {
            const initialMappings = getBomPartyMappings(initialData);
            return {
                ...initialData,
                partyMappings:
                    initialMappings.length > 0
                        ? initialMappings.map((m) => ({ ...m, id: generateRowId() }))
                        : [{ ...INITIAL_PARTY_MAPPING, id: generateRowId() }],
                inHouseParts:
                    initialData.inHouseParts?.length > 0
                        ? initialData.inHouseParts
                        : [{ ...INITIAL_IN_HOUSE, id: generateRowId() }],
                components:
                    initialData.components?.length > 0
                        ? initialData.components.map(c => ({
                              ...c,
                              rate: c.rate ?? 0,
                              total: c.total ?? Number(((Number(c.quantity) || 1) * (Number(c.rate) || 0)).toFixed(2))
                          }))
                        : buildPresetRows(STANDARD_FITTING_KIT_PRESETS, allSubItems, INITIAL_AFTER_MARKET),
                packaging:
                    initialData.packaging?.length > 0
                        ? initialData.packaging.map(p => ({
                              ...p,
                              rate: p.rate ?? 0,
                              total: p.total ?? Number(((Number(p.quantity) || 1) * (Number(p.rate) || 0)).toFixed(2))
                          }))
                        : buildPresetRows(STANDARD_PACKAGING_PRESETS, allSubItems, INITIAL_PACKAGING)
            };
        }
        return {
            finishedItemCode: '',
            partyMappings: [{ ...INITIAL_PARTY_MAPPING, id: generateRowId() }],
            productName: '',
            defaultSize: '',
            defaultFinishing: '',
            hsnSac: '',
            version: '1.0',
            isActive: true,
            inHouseParts: [{ ...INITIAL_IN_HOUSE, id: generateRowId() }],
            components: buildPresetRows(STANDARD_FITTING_KIT_PRESETS, allSubItems, INITIAL_AFTER_MARKET),
            packaging: buildPresetRows(STANDARD_PACKAGING_PRESETS, allSubItems, INITIAL_PACKAGING)
        };
    });

    const [quickModal, setQuickModal] = useState({
        open: false,
        targetType: 'afterMarket', // 'finishedCode' | 'inHouse' | 'afterMarket' | 'packaging'
        rowId: null,
        groupId: 'COMMON_STORE',
        newGroupName: '',
        itemCode: '',
        name: '',
        category: 'After-Market',
        uom: 'Pcs',
        unitCost: '',
        stock: ''
    });

    const finishedCodeSuggestions = useMemo(() => {
        const map = new Map();
        allSubItems
            .filter(i => i.category === 'Finished Good' || i.itemCode)
            .forEach(i => {
                if (i.itemCode) {
                    map.set(i.itemCode.toUpperCase(), {
                        code: i.itemCode.toUpperCase(),
                        name: i.name,
                        size: '',
                        finishing: ''
                    });
                }
            });

        orders.forEach(o => {
            (o.items || []).forEach(it => {
                if (it.rudraCode && !map.has(it.rudraCode.toUpperCase())) {
                    map.set(it.rudraCode.toUpperCase(), {
                        code: it.rudraCode.toUpperCase(),
                        name: `Order Item (${it.size || ''} ${it.finishing || ''})`.trim(),
                        size: it.size,
                        finishing: it.finishing,
                        hsnSac: it.hsnSac
                    });
                }
            });
        });
        return Array.from(map.values());
    }, [allSubItems, orders]);

    // Section 1: In-House Factory Parts Handlers (strictly synced with Inventory group items)
    const handleInHouseChange = (id, field, value) => {
        setFormData(prev => ({
            ...prev,
            inHouseParts: prev.inHouseParts.map(part =>
                (part._id === id || part.id === id) ? { ...part, [field]: value } : part
            )
        }));
    };

    const handleInHouseInventorySelect = (id, selectedSubId) => {
        if (!selectedSubId) {
            setFormData(prev => ({
                ...prev,
                inHouseParts: prev.inHouseParts.map(part =>
                    (part._id === id || part.id === id)
                        ? { ...part, inventorySubItemId: '', inventoryGroupId: '', fieldName: '', sizeDetails: '', partCode: '' }
                        : part
                )
            }));
            return;
        }
        if (selectedSubId === '__legacy__') return;
        const found = allSubItems.find((s) => String(s._id || s.id) === String(selectedSubId));
        if (!found) return;
        setFormData(prev => ({
            ...prev,
            inHouseParts: prev.inHouseParts.map(part => {
                if (part._id !== id && part.id !== id) return part;
                const nextWt =
                    part.weightPerPcGrams && Number(part.weightPerPcGrams) > 0
                        ? part.weightPerPcGrams
                        : Number(found.weightPer1000) > 0
                        ? Number(found.weightPer1000)
                        : '';
                return {
                    ...part,
                    inventorySubItemId: found._id || found.id,
                    inventoryGroupId: found.groupId || '',
                    fieldName: found.name || '',
                    sizeDetails: found.details || '',
                    partCode: found.itemCode || '',
                    weightPerPcGrams: nextWt
                };
            })
        }));
    };

    const addInHouseRow = () => {
        setFormData(prev => ({
            ...prev,
            inHouseParts: [...prev.inHouseParts, { ...INITIAL_IN_HOUSE, id: generateRowId() }]
        }));
    };

    const removeInHouseRow = (id) => {
        if (formData.inHouseParts.length === 1) return;
        setFormData(prev => ({
            ...prev,
            inHouseParts: prev.inHouseParts.filter(p => p._id !== id && p.id !== id)
        }));
    };

    // Section 2: Bolt & Fitting Kit Handlers (Auto-syncs with Inventory Items)
    const handleCompChange = (id, field, value) => {
        setFormData(prev => ({
            ...prev,
            components: prev.components.map(comp => {
                if (comp._id !== id && comp.id !== id) return comp;
                const updated = { ...comp, [field]: value };

                // If user selected or typed an item name, auto-sync rate and unit from Inventory!
                if (field === 'fieldName' && typeof value === 'string') {
                    const matched = fittingInventoryItems.find(
                        it => it.name?.trim().toUpperCase() === value.trim().toUpperCase() ||
                              it.itemCode?.trim().toUpperCase() === value.trim().toUpperCase()
                    );
                    if (matched) {
                        updated.fieldName = matched.name;
                        updated.rate = Number(matched.unitCost) || 0;
                        updated.unit = matched.uom || updated.unit || 'Pcs';
                        updated.inventorySubItemId = matched._id || matched.id;
                        updated.inventoryGroupId = matched.groupId;
                        const q = Number(updated.quantity) || 1;
                        updated.total = Number((q * (Number(matched.unitCost) || 0)).toFixed(2));
                    }
                }

                if (field === 'quantity' || field === 'rate') {
                    const q = field === 'quantity' ? Number(value) : Number(comp.quantity || 0);
                    const r = field === 'rate' ? Number(value) : Number(comp.rate || 0);
                    updated.total = Number((q * r).toFixed(2));
                }
                return updated;
            })
        }));
    };

    const addComponentRow = () => {
        setFormData(prev => ({
            ...prev,
            components: [...prev.components, { ...INITIAL_AFTER_MARKET, id: generateRowId() }]
        }));
    };

    const removeComponentRow = (id) => {
        setFormData(prev => ({
            ...prev,
            components: prev.components.filter(c => c._id !== id && c.id !== id)
        }));
    };

    const loadFittingKitPreset = () => {
        setFormData(prev => ({
            ...prev,
            components: buildPresetRows(STANDARD_FITTING_KIT_PRESETS, fittingInventoryItems, INITIAL_AFTER_MARKET)
        }));
        showToast('Standard Bolt & Fitting Kit Preset loaded (12 items, ₹45.50)!', 'success');
    };

    // Section 3: Packaging Handlers (Auto-syncs with Inventory Items)
    const handlePackagingChange = (id, field, value) => {
        setFormData(prev => ({
            ...prev,
            packaging: prev.packaging.map(pack => {
                if (pack._id !== id && pack.id !== id) return pack;
                const updated = { ...pack, [field]: value };

                // If user selected or typed a packaging item name, auto-sync rate and unit from Inventory!
                if (field === 'fieldName' && typeof value === 'string') {
                    const matched = packagingInventoryItems.find(
                        it => it.name?.trim().toUpperCase() === value.trim().toUpperCase() ||
                              it.itemCode?.trim().toUpperCase() === value.trim().toUpperCase()
                    );
                    if (matched) {
                        updated.fieldName = matched.name;
                        updated.rate = Number(matched.unitCost) || 0;
                        updated.unit = matched.uom || updated.unit || 'Pcs';
                        updated.inventorySubItemId = matched._id || matched.id;
                        updated.inventoryGroupId = matched.groupId;
                        const q = Number(updated.quantity) || 1;
                        updated.total = Number((q * (Number(matched.unitCost) || 0)).toFixed(2));
                    }
                }

                if (field === 'quantity' || field === 'rate') {
                    const q = field === 'quantity' ? Number(value) : Number(pack.quantity || 0);
                    const r = field === 'rate' ? Number(value) : Number(pack.rate || 0);
                    updated.total = Number((q * r).toFixed(2));
                }
                return updated;
            })
        }));
    };

    const addPackagingRow = () => {
        setFormData(prev => ({
            ...prev,
            packaging: [...prev.packaging, { ...INITIAL_PACKAGING, id: generateRowId() }]
        }));
    };

    const removePackagingRow = (id) => {
        setFormData(prev => ({
            ...prev,
            packaging: prev.packaging.filter(p => p._id !== id && p.id !== id)
        }));
    };

    const loadPackagingPreset = () => {
        setFormData(prev => ({
            ...prev,
            packaging: buildPresetRows(STANDARD_PACKAGING_PRESETS, packagingInventoryItems, INITIAL_PACKAGING)
        }));
        showToast('Standard Packaging Preset loaded (9 items, ₹74.20)!', 'success');
    };

    // Quick Add Modal Trigger
    const openQuickAddModal = (targetType, rowId = null, prefillName = '') => {
        const defaultCategory =
            targetType === 'finishedCode'
                ? 'Finished Good'
                : targetType === 'inHouse'
                ? 'Semi-Finished'
                : targetType === 'packaging'
                ? 'Packaging'
                : 'After-Market';

        const prefix =
            targetType === 'finishedCode'
                ? 'R-'
                : targetType === 'inHouse'
                ? 'SF-'
                : targetType === 'packaging'
                ? 'PKG-'
                : 'AM-';
        const randomNum = Math.floor(100 + Math.random() * 900);

        setQuickModal({
            open: true,
            targetType,
            rowId,
            groupId: 'COMMON_STORE',
            newGroupName: '',
            itemCode:
                prefillName && targetType === 'finishedCode'
                    ? prefillName.toUpperCase()
                    : `${prefix}${randomNum}`,
            name: prefillName || '',
            category: defaultCategory,
            uom: targetType === 'packaging' ? 'Pcs' : 'Pcs',
            unitCost: '',
            stock: ''
        });
    };

    const handleQuickModalSubmit = async () => {
        if (!quickModal.itemCode.trim() || !quickModal.name.trim()) {
            showToast('Item Code and Name are required', 'warning');
            return;
        }
        try {
            const result = await quickAddItemMutation.mutateAsync({
                groupId: quickModal.groupId,
                newGroupName: quickModal.newGroupName,
                item: {
                    itemCode: quickModal.itemCode.trim().toUpperCase(),
                    name: quickModal.name.trim(),
                    category: quickModal.category,
                    uom: quickModal.uom,
                    unitCost: Number(quickModal.unitCost) || 0,
                    stock: Number(quickModal.stock) || 0
                }
            });

            const createdSub = result.subItem;
            const createdGroup = result.group;

            if (quickModal.targetType === 'finishedCode') {
                setFormData(prev => ({
                    ...prev,
                    finishedItemCode: createdSub.itemCode,
                    productName: createdSub.name
                }));
            } else if (quickModal.targetType === 'inHouse' && quickModal.rowId) {
                handleInHouseChange(quickModal.rowId, 'fieldName', createdSub.name);
                handleInHouseChange(quickModal.rowId, 'sizeDetails', createdSub.details || '');
                handleInHouseChange(quickModal.rowId, 'partCode', createdSub.itemCode);
                handleInHouseChange(quickModal.rowId, 'inventorySubItemId', createdSub._id);
                handleInHouseChange(quickModal.rowId, 'inventoryGroupId', createdGroup._id);
            } else if (quickModal.targetType === 'afterMarket' && quickModal.rowId) {
                handleCompChange(quickModal.rowId, 'fieldName', createdSub.name);
                handleCompChange(quickModal.rowId, 'inventorySubItemId', createdSub._id);
                handleCompChange(quickModal.rowId, 'inventoryGroupId', createdGroup._id);
                handleCompChange(quickModal.rowId, 'unit', createdSub.uom || 'Pcs');
                handleCompChange(quickModal.rowId, 'rate', Number(createdSub.unitCost) || 0);
            } else if (quickModal.targetType === 'packaging' && quickModal.rowId) {
                handlePackagingChange(quickModal.rowId, 'fieldName', createdSub.name);
                handlePackagingChange(quickModal.rowId, 'inventorySubItemId', createdSub._id);
                handlePackagingChange(quickModal.rowId, 'inventoryGroupId', createdGroup._id);
                handlePackagingChange(quickModal.rowId, 'unit', createdSub.uom || 'Pcs');
                handlePackagingChange(quickModal.rowId, 'rate', Number(createdSub.unitCost) || 0);
            }

            showToast(`Added "${createdSub.name}" to Inventory without group requirement!`, 'success');
            setQuickModal(prev => ({ ...prev, open: false }));
        } catch (err) {
            showToast(err.message || 'Failed to add item to inventory', 'error');
        }
    };

    const handleSave = async () => {
        if (!formData.finishedItemCode.trim()) {
            showToast('Finished Product Code (Rudra Code) is required', 'warning');
            return;
        }

        const cleanInHouse = formData.inHouseParts
            .filter(p => p.fieldName && p.fieldName.trim() !== '')
            .map((part) => {
                const rest = { ...part };
                delete rest.id;
                return {
                    ...rest,
                    qtyInPieces: Number(rest.qtyInPieces) || 0,
                    weightPerPcGrams: Number(rest.weightPerPcGrams) || 0
                };
            });

        const cleanComponents = formData.components
            .filter(c => c.inventorySubItemId || (c.fieldName && c.fieldName.trim() !== ''))
            .map((c) => {
                const rest = { ...c };
                delete rest.id;
                rest.quantity = Number(rest.quantity) || 0;
                rest.rate = Number(rest.rate) || 0;
                rest.total = Number(rest.total) || Number((rest.quantity * rest.rate).toFixed(2));
                if (!rest.inventorySubItemId && rest.fieldName) {
                    const matched = allSubItems.find(
                        (it) => it.name?.trim().toUpperCase() === rest.fieldName.trim().toUpperCase()
                    );
                    if (matched) {
                        rest.inventorySubItemId = matched._id || matched.id;
                        rest.inventoryGroupId = matched.groupId;
                    }
                }
                return rest;
            });

        const cleanPackaging = formData.packaging
            .filter(p => p.inventorySubItemId || (p.fieldName && p.fieldName.trim() !== ''))
            .map((p) => {
                const rest = { ...p };
                delete rest.id;
                rest.quantity = Number(rest.quantity) || 0;
                rest.rate = Number(rest.rate) || 0;
                rest.total = Number(rest.total) || Number((rest.quantity * rest.rate).toFixed(2));
                if (!rest.inventorySubItemId && rest.fieldName) {
                    const matched = allSubItems.find(
                        (it) => it.name?.trim().toUpperCase() === rest.fieldName.trim().toUpperCase()
                    );
                    if (matched) {
                        rest.inventorySubItemId = matched._id || matched.id;
                        rest.inventoryGroupId = matched.groupId;
                    }
                }
                return rest;
            });

        if (cleanInHouse.length === 0 && cleanComponents.length === 0 && cleanPackaging.length === 0) {
            showToast('Please add at least one In-House Part, Fitting Item, or Packaging Item', 'warning');
            return;
        }

        const cleanPartyMappings = (formData.partyMappings || [])
            .map((m) => ({
                ...(m._id ? { _id: m._id } : {}),
                partyId: String(m.partyId || '').trim(),
                partyName: String(m.partyName || '').trim(),
                partyCode: String(m.partyCode || '').trim().toUpperCase(),
                partyItemCode: String(m.partyItemCode || '').trim().toUpperCase(),
            }))
            .filter((m) => m.partyName || m.partyCode || m.partyItemCode);

        const primaryParty = cleanPartyMappings[0] || INITIAL_PARTY_MAPPING;
        const willAutoVersion = isEditing && didInHousePartsChange(initialData?.inHouseParts, cleanInHouse) && !forceOverwrite;

        try {
            const saved = await onSave({
                ...formData,
                finishedItemCode: formData.finishedItemCode.trim().toUpperCase(),
                partyId: primaryParty.partyId,
                partyName: primaryParty.partyName,
                partyCode: primaryParty.partyCode,
                partyItemCode: primaryParty.partyItemCode,
                partyMappings: cleanPartyMappings,
                inHouseParts: cleanInHouse,
                components: cleanComponents,
                packaging: cleanPackaging,
                ...(isNewVersionClone
                    ? { saveAsNewVersion: true, _versionSourceId: initialData._versionSourceId }
                    : willAutoVersion
                    ? { saveAsNewVersion: true }
                    : isEditing && forceOverwrite
                    ? { forceOverwrite: true }
                    : {})
            });
            if (saved?._createdNewVersion) {
                showToast(
                    `Created new BOM version v${saved.version} (previous v${saved._previousVersion} kept safe)!`,
                    'success'
                );
            } else {
                showToast('BOM Recipe saved and synced with In-House, Fitting & Packaging!', 'success');
            }
            onNavigate('list');
        } catch (error) {
            showToast(error.message || 'Failed to save BOM', 'error');
        }
    };

    const siblingVersions = useMemo(
        () => getBomsForCode(boms, formData.finishedItemCode),
        [boms, formData.finishedItemCode]
    );
    const nextAutoVersion = useMemo(
        () => computeNextBomVersion(siblingVersions),
        [siblingVersions]
    );
    const inHousePartsChanged = useMemo(
        () => isEditing && didInHousePartsChange(initialData?.inHouseParts, formData.inHouseParts),
        [isEditing, initialData?.inHouseParts, formData.inHouseParts]
    );
    const baseFieldsLocked = isNewVersionClone;

    // Calculate recipe live cost summaries
    const totalFittingCost = useMemo(() => {
        return (formData.components || []).reduce((sum, c) => sum + (Number(c.total) || (Number(c.quantity || 1) * Number(c.rate || 0))), 0);
    }, [formData.components]);

    const totalPackagingCost = useMemo(() => {
        return (formData.packaging || []).reduce((sum, p) => sum + (Number(p.total) || (Number(p.quantity || 1) * Number(p.rate || 0))), 0);
    }, [formData.packaging]);

    const grandRecipeCost = totalFittingCost + totalPackagingCost;

    return (
        <div className="erp-form space-y-4 max-w-[1550px] mx-auto pb-12 w-full min-w-0">
            {/* Top Bar */}
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-white px-4 py-2.5 rounded-md border border-slate-300 sticky top-0 z-20 shadow-2xs">
                <div className="flex items-center gap-2 text-sm min-w-0">
                    <button onClick={() => onNavigate('list')} className="text-slate-400 hover:text-slate-600 shrink-0">
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <span className="text-slate-400 hidden sm:inline shrink-0">Master BOM</span>
                    <span className="text-slate-300 hidden sm:inline">»</span>
                    <span className="font-bold text-slate-800 text-base truncate">
                        {isNewVersionClone
                            ? `New Version v${formData.version}: ${formData.finishedItemCode}`
                            : isEditing
                            ? `Edit Recipe: ${formData.finishedItemCode} (v${formData.version || '1.0'})`
                            : 'New Split-BOM Recipe'}
                    </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        onClick={() => onNavigate('list')}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-white border border-slate-300 text-slate-700 text-sm font-semibold rounded-md hover:bg-slate-50"
                    >
                        <X className="w-4 h-4" /> Cancel
                    </button>
                    <PermissionGuard module="bom" action={isEditing ? ACTIONS.EDIT : ACTIONS.ADD}>
                        <button
                            onClick={handleSave}
                            className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 text-white text-sm font-bold rounded-md hover:bg-blue-700 shadow-2xs transition-all"
                        >
                            <Check className="w-4 h-4" />{' '}
                            {isNewVersionClone
                                ? `Save as v${formData.version}`
                                : inHousePartsChanged && !forceOverwrite
                                ? `Save as New v${nextAutoVersion}`
                                : 'Save & Sync Recipe'}
                        </button>
                    </PermissionGuard>
                </div>
            </div>

            {/* Version Switcher & Auto-Versioning Notice */}
            {(siblingVersions.length > 0 || isNewVersionClone || inHousePartsChanged) && (
                <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 space-y-2">
                    {siblingVersions.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap text-xs">
                                <span className="font-bold text-indigo-900 uppercase tracking-wide mr-1">
                                    Versions for {formData.finishedItemCode}:
                                </span>
                                {siblingVersions.map((sv) => {
                                    const isCurrent = !isNewVersionClone && String(sv._id) === String(formData._id);
                                    const pCodes = getBomPartyMappings(sv).map((m) => m.partyCode || m.partyName).filter(Boolean).join(', ');
                                    return (
                                        <button
                                            key={sv._id}
                                            type="button"
                                            onClick={() => onNavigate('form', sv)}
                                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold border cursor-pointer ${
                                                isCurrent
                                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                                    : 'bg-white text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                                            }`}
                                        >
                                            v{sv.version || '1.0'}{pCodes ? ` • ${pCodes}` : ''}
                                        </button>
                                    );
                                })}
                            </div>
                            {!isNewVersionClone && isEditing && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        onNavigate('form', {
                                            ...formData,
                                            _id: undefined,
                                            _isNewVersionClone: true,
                                            _versionSourceId: formData._id,
                                            _sourceVersion: formData.version || '1.0',
                                            version: nextAutoVersion,
                                            changeNote: '',
                                            partyMappings: []
                                        })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-100 text-[11px] font-bold rounded-md cursor-pointer"
                                >
                                    <Copy className="w-3 h-3" /> + New Ver. (v{nextAutoVersion})
                                </button>
                            )}
                        </div>
                    )}

                    {isNewVersionClone && (
                        <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
                            <Lock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            <span>
                                Creating new version <strong>v{formData.version}</strong> from <strong>v{initialData._sourceVersion || '1.0'}</strong> — Base Rudra Code, Product Name &amp; Default Size are fixed. Select party &amp; edit 1. In-House Factory Parts below.
                            </span>
                        </div>
                    )}

                    {inHousePartsChanged && (
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 text-xs">
                            <span className="font-bold text-amber-900">
                                1. In-House Factory Parts changed → Saving will automatically create <strong>Ver. {nextAutoVersion}</strong> (keeping <strong>Ver. {formData.version || '1.0'}</strong> safe for older orders).
                            </span>
                            <label className="inline-flex items-center gap-1.5 font-semibold text-amber-800 cursor-pointer shrink-0">
                                <input
                                    type="checkbox"
                                    checked={forceOverwrite}
                                    onChange={(e) => setForceOverwrite(e.target.checked)}
                                    className="accent-amber-600"
                                />
                                Overwrite v{formData.version || '1.0'} instead
                            </label>
                        </div>
                    )}
                </div>
            )}

            {/* Header: Finished Product Code (Rudra Code) */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                <div className="grid grid-cols-1 md:grid-cols-6 gap-4 items-end">
                    <div className="md:col-span-2">
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1 mb-1.5">
                            Finished Product Code (Rudra Code) * {baseFieldsLocked && <Lock className="w-3 h-3 text-indigo-600" />}
                        </label>
                        <div className="flex gap-1.5">
                            <input
                                list="finished-code-suggestions"
                                type="text"
                                readOnly={baseFieldsLocked}
                                value={formData.finishedItemCode}
                                onChange={(e) => {
                                    if (baseFieldsLocked) return;
                                    const val = e.target.value.toUpperCase();
                                    setFormData(p => ({ ...p, finishedItemCode: val }));
                                    const match = finishedCodeSuggestions.find(i => i.code === val);
                                    if (match) {
                                        setFormData(p => ({
                                            ...p,
                                            finishedItemCode: match.code,
                                            productName: match.name || p.productName,
                                            defaultSize: match.size || p.defaultSize,
                                            defaultFinishing: match.finishing || p.defaultFinishing,
                                            hsnSac: match.hsnSac || p.hsnSac
                                        }));
                                    }
                                }}
                                placeholder="e.g. 9055, R-001"
                                className={`w-full px-3 py-2 text-sm font-bold border rounded-lg outline-none uppercase ${
                                    baseFieldsLocked
                                        ? 'bg-slate-100 border-slate-300 text-indigo-800 cursor-not-allowed'
                                        : 'text-indigo-700 border-slate-200 focus:border-indigo-500'
                                }`}
                            />
                            <datalist id="finished-code-suggestions">
                                {finishedCodeSuggestions.map(s => (
                                    <option key={s.code} value={s.code}>
                                        {s.name}
                                    </option>
                                ))}
                            </datalist>
                            <button
                                type="button"
                                onClick={() => openQuickAddModal('finishedCode', null, formData.finishedItemCode)}
                                title="Register New Finished Rudra Code in Inventory"
                                className="px-2.5 py-2 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 rounded-lg shrink-0"
                            >
                                <Plus className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    <div>
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1 mb-1.5">
                            Product Name {baseFieldsLocked && <Lock className="w-3 h-3 text-indigo-600" />}
                        </label>
                        <input
                            type="text"
                            readOnly={baseFieldsLocked}
                            value={formData.productName || ''}
                            onChange={(e) => !baseFieldsLocked && setFormData(p => ({ ...p, productName: e.target.value }))}
                            placeholder="e.g. mortise"
                            className={`w-full px-3 py-2 text-sm border rounded-lg outline-none font-medium ${
                                baseFieldsLocked
                                    ? 'bg-slate-100 border-slate-300 text-slate-700 cursor-not-allowed'
                                    : 'border-slate-200 focus:border-indigo-500'
                            }`}
                        />
                    </div>

                    <div>
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1 mb-1.5">
                            Default Size {baseFieldsLocked && <Lock className="w-3 h-3 text-indigo-600" />}
                        </label>
                        <input
                            type="text"
                            readOnly={baseFieldsLocked}
                            value={formData.defaultSize || ''}
                            onChange={(e) => !baseFieldsLocked && setFormData(p => ({ ...p, defaultSize: e.target.value }))}
                            placeholder="e.g. 6 Inch"
                            className={`w-full px-3 py-2 text-sm border rounded-lg outline-none ${
                                baseFieldsLocked
                                    ? 'bg-slate-100 border-slate-300 text-slate-700 cursor-not-allowed'
                                    : 'border-slate-200 focus:border-indigo-500'
                            }`}
                        />
                    </div>

                    <div>
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                            Default Finish
                        </label>
                        <input
                            type="text"
                            value={formData.defaultFinishing || ''}
                            onChange={(e) => setFormData(p => ({ ...p, defaultFinishing: e.target.value }))}
                            placeholder="e.g. Antique / Rose Gold"
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 outline-none"
                        />
                    </div>

                    <div className="flex items-center justify-between gap-2 pb-1">
                        <div className="w-20">
                            <label className="text-xs font-bold text-slate-500 uppercase block mb-1">Ver.</label>
                            <input
                                type="text"
                                value={formData.version}
                                onChange={(e) => setFormData(p => ({ ...p, version: e.target.value }))}
                                className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg outline-none font-bold text-center"
                            />
                        </div>
                        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer pt-5">
                            <input
                                type="checkbox"
                                checked={formData.isActive}
                                onChange={(e) => setFormData(p => ({ ...p, isActive: e.target.checked }))}
                                className="w-4 h-4 text-indigo-600 rounded"
                            />
                            Active
                        </label>
                    </div>
                </div>

                {/* Multi-Party Mappings: Party (Customer), Party Code (Client Code) & Party Item Code */}
                <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                                Party &amp; Party Item Code Mappings
                            </span>
                            <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 text-[10px] font-bold rounded-full">
                                {(formData.partyMappings || []).filter((m) => m.partyName || m.partyCode || m.partyItemCode).length} Linked
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() =>
                                setFormData((p) => ({
                                    ...p,
                                    partyMappings: [
                                        ...(p.partyMappings || []),
                                        { ...INITIAL_PARTY_MAPPING, id: generateRowId() }
                                    ]
                                }))
                            }
                            className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors"
                        >
                            <Plus className="w-3.5 h-3.5" /> Add Party
                        </button>
                    </div>

                    <div className="space-y-2.5">
                        {(formData.partyMappings || []).map((mapping, idx) => {
                            const rowKey = mapping._id || mapping.id || idx;
                            return (
                                <div key={rowKey} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                                    <div className="md:col-span-4">
                                        <label className={`text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5 ${idx > 0 ? 'md:hidden' : ''}`}>
                                            Party (Customer Master)
                                        </label>
                                        <input
                                            list="bom-party-list"
                                            type="text"
                                            value={mapping.partyName || ''}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                const match = clientList.find(
                                                    (c) => (c.firmName || '').toLowerCase() === val.trim().toLowerCase()
                                                );
                                                setFormData((p) => ({
                                                    ...p,
                                                    partyMappings: (p.partyMappings || []).map((row, rIdx) =>
                                                        rIdx === idx
                                                            ? {
                                                                  ...row,
                                                                  partyName: match ? match.firmName : val,
                                                                  partyId: match ? match._id : '',
                                                                  partyCode: match ? (match.partyCode || '').toUpperCase() : row.partyCode
                                                              }
                                                            : row
                                                    )
                                                }));
                                            }}
                                            placeholder="Select or search created customer..."
                                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 outline-none font-semibold"
                                        />
                                    </div>

                                    <div className="md:col-span-4">
                                        <label className={`text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5 ${idx > 0 ? 'md:hidden' : ''}`}>
                                            Party Code (Client Code)
                                        </label>
                                        <input
                                            list="bom-party-code-list"
                                            type="text"
                                            value={mapping.partyCode || ''}
                                            onChange={(e) => {
                                                const codeVal = e.target.value.toUpperCase();
                                                const match = clientList.find(
                                                    (c) => (c.partyCode || '').toUpperCase() === codeVal.trim()
                                                );
                                                setFormData((p) => ({
                                                    ...p,
                                                    partyMappings: (p.partyMappings || []).map((row, rIdx) =>
                                                        rIdx === idx
                                                            ? {
                                                                  ...row,
                                                                  partyCode: codeVal,
                                                                  partyId: match ? match._id : row.partyId,
                                                                  partyName: match ? match.firmName : row.partyName
                                                              }
                                                            : row
                                                    )
                                                }));
                                            }}
                                            placeholder="Auto from Customer e.g. RE-9-R"
                                            className="w-full px-3 py-2 text-sm font-bold text-indigo-700 border border-slate-200 rounded-lg focus:border-indigo-500 outline-none uppercase"
                                        />
                                    </div>

                                    <div className="md:col-span-3">
                                        <label className={`text-xs font-bold text-teal-800 uppercase tracking-wider block mb-1.5 ${idx > 0 ? 'md:hidden' : ''}`}>
                                            Party Item Code (For Party)
                                        </label>
                                        <input
                                            type="text"
                                            value={mapping.partyItemCode || ''}
                                            onChange={(e) => {
                                                const itemCodeVal = e.target.value.toUpperCase();
                                                setFormData((p) => ({
                                                    ...p,
                                                    partyMappings: (p.partyMappings || []).map((row, rIdx) =>
                                                        rIdx === idx ? { ...row, partyItemCode: itemCodeVal } : row
                                                    )
                                                }));
                                            }}
                                            placeholder="e.g. 178332"
                                            className="w-full px-3 py-2 text-sm font-bold text-teal-900 bg-teal-50/40 border border-teal-300 rounded-lg focus:border-teal-600 outline-none uppercase"
                                        />
                                    </div>

                                    <div className="md:col-span-1 flex justify-end">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setFormData((p) => ({
                                                    ...p,
                                                    partyMappings:
                                                        (p.partyMappings || []).length > 1
                                                            ? p.partyMappings.filter((_, rIdx) => rIdx !== idx)
                                                            : [{ ...INITIAL_PARTY_MAPPING, id: generateRowId() }]
                                                }))
                                            }
                                            title={(formData.partyMappings || []).length > 1 ? 'Remove Party Row' : 'Clear Party Row'}
                                            className="p-2.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg border border-transparent hover:border-red-100 transition-colors"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <datalist id="bom-party-list">
                        {clientList.map((c) => (
                            <option key={c._id} value={c.firmName}>
                                {c.partyCode ? `${c.partyCode} • ` : ''}{c.city || ''}
                            </option>
                        ))}
                    </datalist>
                    <datalist id="bom-party-code-list">
                        {clientList.filter((c) => c.partyCode).map((c) => (
                            <option key={c._id} value={c.partyCode}>
                                {c.firmName}
                            </option>
                        ))}
                    </datalist>
                </div>

                {/* Live Recipe Cost Strip */}
                <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                        <div>
                            <span className="text-slate-400 font-bold block">1. IN-HOUSE PARTS:</span>
                            <span className="font-extrabold text-blue-700 text-sm">{formData.inHouseParts.length} Parts</span>
                        </div>
                        <div>
                            <span className="text-slate-400 font-bold block">2. FITTING KIT (AM):</span>
                            <span className="font-extrabold text-emerald-700 text-sm">₹{totalFittingCost.toFixed(2)}</span>
                        </div>
                        <div>
                            <span className="text-slate-400 font-bold block">3. PACKAGING (PAKING):</span>
                            <span className="font-extrabold text-amber-700 text-sm">₹{totalPackagingCost.toFixed(2)}</span>
                        </div>
                    </div>
                    <div className="bg-slate-900 text-white px-4 py-2 rounded-xl flex items-center gap-2">
                        <DollarSign className="w-4 h-4 text-amber-400" />
                        <span>ESTIMATED HARDWARE + PACKING COST:</span>
                        <span className="font-black text-amber-400 text-base">₹{grandRecipeCost.toFixed(2)} / Set</span>
                    </div>
                </div>
            </div>

            {/* 3-CARD BOM RECIPE GRID */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">

                {/* 1. IN-HOUSE FACTORY PARTS -> PROCESS MODULE */}
                <div className="bg-white rounded-xl border-2 border-blue-200 overflow-hidden shadow-sm flex flex-col">
                    <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-blue-100 bg-blue-50/70 flex flex-wrap justify-between items-center gap-2">
                        <div className="flex items-center gap-2.5">
                            <div className="p-2 bg-blue-600 text-white rounded-lg">
                                <Factory className="w-4 h-4" />
                            </div>
                            <div>
                                <h2 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                                    1. In-House Factory Parts
                                </h2>
                                <p className="text-xs text-blue-700 font-medium">
                                    Round Dabi, Key Hole → Process Module
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={addInHouseRow}
                            className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white text-xs font-bold rounded-lg hover:bg-blue-700 shadow-sm"
                        >
                            <Plus className="w-3.5 h-3.5" /> Add Part
                        </button>
                    </div>

                    <div className="p-3 overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                                    <th className="pb-2 pr-2 min-w-[170px]">Field Name (Inventory)</th>
                                    <th className="pb-2 px-1 min-w-[110px]">Size / Details</th>
                                    <th className="pb-2 px-1 w-16 text-center">Qty Pcs</th>
                                    <th className="pb-2 px-1 w-16 text-center">Wt (g)</th>
                                    <th className="pb-2 px-1 w-24">Process</th>
                                    <th className="pb-2 w-8 text-center">Act</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {formData.inHouseParts.map((part) => {
                                    const rowId = part._id || part.id;
                                    const matchedInv = resolveInventoryOptionForPart(inventory, part);
                                    const selectVal = matchedInv
                                        ? String(matchedInv.sub._id || matchedInv.sub.id)
                                        : part.fieldName
                                        ? '__legacy__'
                                        : '';
                                    return (
                                        <tr key={rowId} className="hover:bg-slate-50">
                                            <td className="py-2 pr-1">
                                                <div className="flex gap-1">
                                                    <select
                                                        value={selectVal}
                                                        onChange={(e) => handleInHouseInventorySelect(rowId, e.target.value)}
                                                        className="w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:border-blue-500 outline-none cursor-pointer"
                                                    >
                                                        <option value="">-- Select Inventory Item --</option>
                                                        {selectVal === '__legacy__' && (
                                                            <option value="__legacy__">
                                                                {part.fieldName} (Not in Inventory)
                                                            </option>
                                                        )}
                                                        {inventory
                                                            .filter((g) => (g.subItems || []).length > 0)
                                                            .map((g) => (
                                                                <optgroup key={g._id || g.groupId} label={g.groupName}>
                                                                    {(g.subItems || []).map((sub) => (
                                                                        <option key={sub._id || sub.id} value={String(sub._id || sub.id)}>
                                                                            {sub.name}{sub.details ? ` — ${sub.details}` : ''}
                                                                        </option>
                                                                    ))}
                                                                </optgroup>
                                                            ))}
                                                    </select>
                                                    <button
                                                        type="button"
                                                        onClick={() => openQuickAddModal('inHouse', rowId, part.fieldName)}
                                                        title="Add New Item to Inventory"
                                                        className="p-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg shrink-0"
                                                    >
                                                        <Plus className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    type="text"
                                                    value={part.sizeDetails ?? matchedInv?.sub?.details ?? ''}
                                                    onChange={(e) => handleInHouseChange(rowId, 'sizeDetails', e.target.value)}
                                                    placeholder="Size / Details"
                                                    className="w-full px-2 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg focus:border-blue-500 outline-none"
                                                />
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    type="number"
                                                    min="1"
                                                    value={nz(part.qtyInPieces)}
                                                    onChange={(e) => handleInHouseChange(rowId, 'qtyInPieces', e.target.value === '' ? '' : Number(e.target.value))}
                                                    placeholder="1"
                                                    className="w-full px-1.5 py-1.5 text-xs font-bold text-blue-700 text-center border border-slate-200 rounded-lg outline-none"
                                                />
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.1"
                                                    value={nz(part.weightPerPcGrams)}
                                                    onChange={(e) => handleInHouseChange(rowId, 'weightPerPcGrams', e.target.value === '' ? '' : Number(e.target.value))}
                                                    placeholder="g"
                                                    className="w-full px-1.5 py-1.5 text-xs text-center border border-slate-200 rounded-lg outline-none"
                                                />
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    type="text"
                                                    value={part.processName || ''}
                                                    onChange={(e) => handleInHouseChange(rowId, 'processName', e.target.value)}
                                                    placeholder="Process"
                                                    className="w-full px-1.5 py-1.5 text-xs border border-slate-200 rounded-lg outline-none"
                                                />
                                            </td>
                                            <td className="py-2 text-center">
                                                <button
                                                    type="button"
                                                    onClick={() => removeInHouseRow(rowId)}
                                                    disabled={formData.inHouseParts.length === 1}
                                                    className="p-1 text-slate-400 hover:text-red-500 disabled:opacity-30"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* 2. BOLT & FITTING KIT (AFTER-MARKET REQUIREMENTS - Image 2 Style) */}
                <div className="bg-white rounded-xl border-2 border-emerald-200 overflow-hidden shadow-sm flex flex-col">
                    <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-emerald-100 bg-emerald-50/70 flex flex-wrap justify-between items-center gap-2">
                        <div className="flex items-center gap-2.5">
                            <div className="p-2 bg-emerald-600 text-white rounded-lg">
                                <Package className="w-4 h-4" />
                            </div>
                            <div>
                                <h2 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                                    2. Bolt & Fitting Kit (AM)
                                </h2>
                                <p className="text-xs text-emerald-700 font-medium">
                                    Screws, Springs, Rods (Image 2)
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={loadFittingKitPreset}
                                title="Load standard preset items from Image 2"
                                className="px-2 py-1 bg-white border border-emerald-300 text-emerald-800 text-[11px] font-bold rounded-lg hover:bg-emerald-100"
                            >
                                ⚡ Preset
                            </button>
                            <button
                                type="button"
                                onClick={addComponentRow}
                                className="flex items-center gap-1 px-2.5 py-1 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 shadow-sm"
                            >
                                <Plus className="w-3.5 h-3.5" /> Add
                            </button>
                        </div>
                    </div>

                    <div className="p-3 overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                                    <th className="pb-2 pr-1">Particulars</th>
                                    <th className="pb-2 px-1 w-14 text-center">Qty</th>
                                    <th className="pb-2 px-1 w-16 text-right">Rate</th>
                                    <th className="pb-2 px-1 w-16 text-right">Total</th>
                                    <th className="pb-2 w-8 text-center">Act</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {formData.components.map((comp) => {
                                    const rowId = comp._id || comp.id;
                                    return (
                                        <tr key={rowId} className="hover:bg-slate-50">
                                            <td className="py-2 pr-1">
                                                <div className="flex gap-1">
                                                    <input
                                                        list={`fitting-datalist-${rowId}`}
                                                        type="text"
                                                        value={comp.fieldName}
                                                        onChange={(e) => handleCompChange(rowId, 'fieldName', e.target.value)}
                                                        placeholder="e.g. PVC RING, SPRING"
                                                        className="w-full px-2 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg outline-none uppercase"
                                                    />
                                                    <datalist id={`fitting-datalist-${rowId}`}>
                                                        {fittingInventoryItems.map(fit => (
                                                            <option key={fit._id || fit.itemCode} value={fit.name}>
                                                                Rate: ₹{fit.unitCost} • Stock: {fit.stock} {fit.uom}
                                                            </option>
                                                        ))}
                                                    </datalist>
                                                    <button
                                                        type="button"
                                                        onClick={() => openQuickAddModal('afterMarket', rowId, comp.fieldName)}
                                                        title="Quick Add to Inventory without group name"
                                                        className="p-1.5 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 rounded-lg shrink-0"
                                                    >
                                                        <Plus className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    value={nz(comp.quantity)}
                                                    onChange={(e) => handleCompChange(rowId, 'quantity', e.target.value === '' ? '' : Number(e.target.value))}
                                                    className="w-full px-1 py-1.5 text-xs font-bold text-center border border-slate-200 rounded-lg outline-none"
                                                />
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    value={nz(comp.rate)}
                                                    onChange={(e) => handleCompChange(rowId, 'rate', e.target.value === '' ? '' : Number(e.target.value))}
                                                    className="w-full px-1 py-1.5 text-xs text-right border border-slate-200 rounded-lg outline-none"
                                                />
                                            </td>
                                            <td className="py-2 px-1 text-right text-xs font-black text-emerald-700">
                                                ₹{(Number(comp.total) || (Number(comp.quantity || 1) * Number(comp.rate || 0))).toFixed(2)}
                                            </td>
                                            <td className="py-2 text-center">
                                                <button
                                                    type="button"
                                                    onClick={() => removeComponentRow(rowId)}
                                                    className="p-1 text-slate-400 hover:text-red-500"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    <div className="px-4 py-2.5 bg-emerald-50 border-t border-emerald-100 flex justify-between items-center text-xs">
                        <span className="font-bold text-emerald-900">Fitting Kit Sub-Total:</span>
                        <span className="font-black text-emerald-800 text-sm">₹{totalFittingCost.toFixed(2)}</span>
                    </div>
                </div>

                {/* 3. PACKAGING REQUIREMENTS (PAKING - Image 4 Style) */}
                <div className="bg-white rounded-xl border-2 border-amber-200 overflow-hidden shadow-sm flex flex-col">
                    <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-amber-100 bg-amber-50/70 flex flex-wrap justify-between items-center gap-2">
                        <div className="flex items-center gap-2.5">
                            <div className="p-2 bg-amber-600 text-white rounded-lg">
                                <Boxes className="w-4 h-4" />
                            </div>
                            <div>
                                <h2 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                                    3. Packaging (Paking)
                                </h2>
                                <p className="text-xs text-amber-700 font-medium">
                                    Bags, Print Box, Cartun (Image 4)
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={loadPackagingPreset}
                                title="Load standard preset packaging from Image 4"
                                className="px-2 py-1 bg-white border border-amber-300 text-amber-800 text-[11px] font-bold rounded-lg hover:bg-amber-100"
                            >
                                ⚡ Preset
                            </button>
                            <button
                                type="button"
                                onClick={addPackagingRow}
                                className="flex items-center gap-1 px-2.5 py-1 bg-amber-600 text-white text-xs font-bold rounded-lg hover:bg-amber-700 shadow-sm"
                            >
                                <Plus className="w-3.5 h-3.5" /> Add
                            </button>
                        </div>
                    </div>

                    <div className="p-3 overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                                    <th className="pb-2 pr-1">Particulars</th>
                                    <th className="pb-2 px-1 w-14 text-center">Qty</th>
                                    <th className="pb-2 px-1 w-16 text-right">Rate</th>
                                    <th className="pb-2 px-1 w-16 text-right">Total</th>
                                    <th className="pb-2 w-8 text-center">Act</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {formData.packaging.map((pack) => {
                                    const rowId = pack._id || pack.id;
                                    return (
                                        <tr key={rowId} className="hover:bg-slate-50">
                                            <td className="py-2 pr-1">
                                                <div className="flex gap-1">
                                                    <input
                                                        list={`pack-datalist-${rowId}`}
                                                        type="text"
                                                        value={pack.fieldName}
                                                        onChange={(e) => handlePackagingChange(rowId, 'fieldName', e.target.value)}
                                                        placeholder="e.g. CLOTH BAG, PRINT BOX"
                                                        className="w-full px-2 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg outline-none uppercase"
                                                    />
                                                    <datalist id={`pack-datalist-${rowId}`}>
                                                        {packagingInventoryItems.map(pkg => (
                                                            <option key={pkg._id || pkg.itemCode} value={pkg.name}>
                                                                Rate: ₹{pkg.unitCost} • Stock: {pkg.stock} {pkg.uom}
                                                            </option>
                                                        ))}
                                                    </datalist>
                                                    <button
                                                        type="button"
                                                        onClick={() => openQuickAddModal('packaging', rowId, pack.fieldName)}
                                                        title="Quick Add Packaging Item to Inventory"
                                                        className="p-1.5 bg-amber-50 text-amber-600 hover:bg-amber-100 rounded-lg shrink-0"
                                                    >
                                                        <Plus className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    value={nz(pack.quantity)}
                                                    onChange={(e) => handlePackagingChange(rowId, 'quantity', e.target.value === '' ? '' : Number(e.target.value))}
                                                    className="w-full px-1 py-1.5 text-xs font-bold text-center border border-slate-200 rounded-lg outline-none"
                                                />
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    value={nz(pack.rate)}
                                                    onChange={(e) => handlePackagingChange(rowId, 'rate', e.target.value === '' ? '' : Number(e.target.value))}
                                                    className="w-full px-1 py-1.5 text-xs text-right border border-slate-200 rounded-lg outline-none"
                                                />
                                            </td>
                                            <td className="py-2 px-1 text-right text-xs font-black text-amber-700">
                                                ₹{(Number(pack.total) || (Number(pack.quantity || 1) * Number(pack.rate || 0))).toFixed(2)}
                                            </td>
                                            <td className="py-2 text-center">
                                                <button
                                                    type="button"
                                                    onClick={() => removePackagingRow(rowId)}
                                                    className="p-1 text-slate-400 hover:text-red-500"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    <div className="px-4 py-2.5 bg-amber-50 border-t border-amber-100 flex justify-between items-center text-xs">
                        <span className="font-bold text-amber-900">Packaging Sub-Total:</span>
                        <span className="font-black text-amber-800 text-sm">₹{totalPackagingCost.toFixed(2)}</span>
                    </div>
                </div>

            </div>

            {/* QUICK-ADD INVENTORY MODAL (WITHOUT MANDATORY GROUP NAME) */}
            {quickModal.open && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 animate-fade-in">
                    <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden border border-slate-100">
                        <div className="px-6 py-4 bg-slate-900 text-white flex justify-between items-center">
                            <div>
                                <h3 className="font-bold text-base flex items-center gap-2">
                                    <Package className="w-4 h-4 text-slate-300" />
                                    {quickModal.targetType === 'finishedCode'
                                        ? 'Register Finished Product'
                                        : quickModal.targetType === 'packaging'
                                        ? 'Add Packaging Item to Inventory'
                                        : quickModal.targetType === 'inHouse'
                                        ? 'Register Factory Part'
                                        : 'Add Bolt & Fitting Item to Inventory'}
                                </h3>
                                <p className="text-xs text-slate-300">
                                    Adds directly to Inventory • No group required
                                </p>
                            </div>
                            <button onClick={() => setQuickModal(p => ({ ...p, open: false }))}>
                                <X className="w-5 h-5 text-slate-400 hover:text-white" />
                            </button>
                        </div>

                        <div className="p-6 space-y-4">
                            <div>
                                <label className="text-xs font-bold text-slate-500 uppercase block mb-1">
                                    Inventory Repository / Store
                                </label>
                                <select
                                    value={quickModal.groupId}
                                    onChange={(e) => setQuickModal(p => ({ ...p, groupId: e.target.value }))}
                                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-semibold text-slate-800 outline-none"
                                >
                                    <option value="COMMON_STORE">
                                        ⚡ Common Store (Fitting & Packaging) — No Group Needed
                                    </option>
                                    {inventory.map(g => (
                                        <option key={g._id} value={g._id}>
                                            {g.groupName}
                                        </option>
                                    ))}
                                    <option value="NEW_GROUP">+ Create New Custom Group...</option>
                                </select>
                            </div>

                            {quickModal.groupId === 'NEW_GROUP' && (
                                <div>
                                    <label className="text-xs font-bold text-slate-500 uppercase block mb-1">
                                        New Group Name (Optional)
                                    </label>
                                    <input
                                        type="text"
                                        value={quickModal.newGroupName}
                                        onChange={(e) => setQuickModal(p => ({ ...p, newGroupName: e.target.value }))}
                                        placeholder="Leave blank for automatic Common Store"
                                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                                    />
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs font-bold text-slate-500 uppercase block mb-1">
                                        Item Code / SKU *
                                    </label>
                                    <input
                                        type="text"
                                        value={quickModal.itemCode}
                                        onChange={(e) => setQuickModal(p => ({ ...p, itemCode: e.target.value.toUpperCase() }))}
                                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-bold uppercase text-indigo-700"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-500 uppercase block mb-1">
                                        Category
                                    </label>
                                    <select
                                        value={quickModal.category}
                                        onChange={(e) => setQuickModal(p => ({ ...p, category: e.target.value }))}
                                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-medium"
                                    >
                                        <option value="Packaging">Packaging (Paking)</option>
                                        <option value="After-Market">After-Market (Fitting Kit)</option>
                                        <option value="Raw Material">Raw Material</option>
                                        <option value="Semi-Finished">Semi-Finished (In-House)</option>
                                        <option value="Finished Good">Finished Good</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="text-xs font-bold text-slate-500 uppercase block mb-1">
                                    Item Name / Particulars *
                                </label>
                                <input
                                    type="text"
                                    value={quickModal.name}
                                    onChange={(e) => setQuickModal(p => ({ ...p, name: e.target.value }))}
                                    placeholder="e.g. PVC RING, CLOTH BAG MORTISH"
                                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-semibold"
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="text-xs font-bold text-slate-500 uppercase block mb-1">UOM</label>
                                    <select
                                        value={quickModal.uom}
                                        onChange={(e) => setQuickModal(p => ({ ...p, uom: e.target.value }))}
                                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-medium"
                                    >
                                        <option value="Pcs">Pcs</option>
                                        <option value="Box">Box</option>
                                        <option value="Set">Set</option>
                                        <option value="Kg">Kg</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-500 uppercase block mb-1">Cost (₹)</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        value={nz(quickModal.unitCost)}
                                        onChange={(e) => setQuickModal(p => ({ ...p, unitCost: e.target.value }))}
                                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-semibold"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-500 uppercase block mb-1">Stock</label>
                                    <input
                                        type="number"
                                        value={nz(quickModal.stock)}
                                        onChange={(e) => setQuickModal(p => ({ ...p, stock: e.target.value }))}
                                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-semibold"
                                    />
                                </div>
                            </div>

                            <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setQuickModal(p => ({ ...p, open: false }))}
                                    className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-semibold text-slate-600"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={quickAddItemMutation.isPending}
                                    onClick={handleQuickModalSubmit}
                                    className="px-5 py-2 bg-indigo-600 text-white rounded-lg text-sm font-black hover:bg-indigo-700 flex items-center gap-1.5 shadow-sm"
                                >
                                    {quickAddItemMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                                    Create & Select
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
