import { useState, useMemo } from 'react';
import {
    Search, Plus, Edit2, Trash2, ArrowLeft, Package,
    Loader2, IndianRupee, Factory, ShoppingBag, RotateCcw, Layers,
    Scale, Calculator, ArrowRight, Check, X, RefreshCw, FileSpreadsheet, AlertTriangle, Boxes, Printer
} from 'lucide-react';
import { PermissionGuard } from '../components/auth/PermissionGuard';
import { ACTIONS } from '../context/authStore';
import {
    useInventory,
    useSaveInventory,
    useDeleteInventory,
    useQuickAddInventoryItem,
    useUpdateOrMoveInventoryItem,
    useInventoryTaxonomy,
    useSaveInventoryTaxonomy
} from '../hooks/useInventoryData';
import { useStockLedger } from '../hooks/useAccountingData';
import api from '../services/api/apiClient';
import { useFeedback } from '../context/FeedbackContext';
import { useBOMs } from '../hooks/useBOMMasterData';

const generateId = () => Math.random().toString(36).substring(2, 10);
const nz = (v) => (v === 0 || v === '0' || v === '' || v === null || v === undefined ? '' : v);

const DEFAULT_STORES = [
    { key: 'process', label: 'Process Store', isDefault: true },
    { key: 'aftermarket', label: 'After-Market', isDefault: true }
];

const DEFAULT_CATEGORIES = [
    { name: 'Raw Material', storeKey: 'process', isDefault: true },
    { name: 'Semi-Finished', storeKey: 'process', isDefault: true },
    { name: 'Component', storeKey: 'process', isDefault: true },
    { name: 'Consumable', storeKey: 'process', isDefault: true },
    { name: 'Rejected', storeKey: 'process', isDefault: true },
    { name: 'After-Market', storeKey: 'aftermarket', isDefault: true },
    { name: 'Packaging', storeKey: 'aftermarket', isDefault: true },
    { name: 'Finished Good', storeKey: 'aftermarket', isDefault: true }
];

const AFTERMARKET_CATEGORIES = ['After-Market', 'Packaging', 'Finished Good'];

const CATEGORY_BADGE_STYLES = {
    'Raw Material': 'bg-orange-100 text-orange-700',
    'Semi-Finished': 'bg-blue-100 text-blue-700',
    'After-Market': 'bg-emerald-100 text-emerald-700',
    'Packaging': 'bg-amber-100 text-amber-800 border border-amber-200',
    'Finished Good': 'bg-green-100 text-green-700',
    'Consumable': 'bg-purple-100 text-purple-700',
    'Component': 'bg-slate-100 text-slate-700',
    'Rejected': 'bg-red-100 text-red-700 ring-1 ring-red-300'
};

const isItemInTab = (item, tab) => {
    if (tab === 'all') return true;
    if (tab === 'rejected') return String(item.category || '').toLowerCase() === 'rejected';
    const inferredType =
        item.inventoryType ||
        (AFTERMARKET_CATEGORIES.includes(item.category) ? 'aftermarket' : 'process');
    return inferredType === tab;
};

export default function InventoryModule() {
    const [view, setView] = useState('list');
    const [selectedGroup, setSelectedGroup] = useState(null);
    const [calcModalData, setCalcModalData] = useState(null); // { item, group, onRowApply }
    const [itemModalData, setItemModalData] = useState(null);
    const [showTaxonomyModal, setShowTaxonomyModal] = useState(false);

    const { data: inventoryGroups = [], isLoading } = useInventory();
    const { data: taxonomyData } = useInventoryTaxonomy();
    const saveTaxonomyMutation = useSaveInventoryTaxonomy();
    const updateOrMoveItemMutation = useUpdateOrMoveInventoryItem();
    const quickAddItemMutation = useQuickAddInventoryItem();
    const { data: boms = [] } = useBOMs();
    const saveMutation = useSaveInventory();
    const deleteMutation = useDeleteInventory();
    const { showConfirm, showToast } = useFeedback();

    const taxonomy = useMemo(() => ({
        stores: Array.isArray(taxonomyData?.stores) && taxonomyData.stores.length > 0
            ? taxonomyData.stores
            : DEFAULT_STORES,
        categories: Array.isArray(taxonomyData?.categories) && taxonomyData.categories.length > 0
            ? taxonomyData.categories
            : DEFAULT_CATEGORIES,
    }), [taxonomyData]);

    const handleOpenItemModal = (mode = 'edit', item = null, group = null) => {
        const targetGroup = group || inventoryGroups.find((g) => g._id === item?.groupId) || null;
        if (mode === 'add') {
            const firstCat = taxonomy.categories[0] || DEFAULT_CATEGORIES[0];
            setItemModalData({
                mode: 'add',
                groupId: targetGroup?._id || '',
                targetGroupId: targetGroup?._id || '',
                newGroupName: '',
                renameGroupName: targetGroup?.groupName || '',
                itemId: '',
                itemCode: '',
                name: '',
                details: '',
                category: firstCat.name,
                inventoryType: firstCat.storeKey || 'process',
                stock: '',
                minStockQty: '',
                wh: '',
                side: '',
                row: '',
                mc: '',
                unitCost: '',
                salesRate: '',
                packType: '',
                fitCapacity: '',
                weightPer1000: '',
                totalWeightKg: '',
                uom: 'Pcs'
            });
            return;
        }
        setItemModalData({
            mode: 'edit',
            groupId: targetGroup?._id || item?.groupId || '',
            targetGroupId: targetGroup?._id || item?.groupId || '',
            newGroupName: '',
            renameGroupName: targetGroup?.groupName || item?.groupName || '',
            itemId: item?._id || item?.id || '',
            itemCode: item?.itemCode || '',
            name: item?.name || '',
            details: item?.details || '',
            category: item?.category || 'Raw Material',
            inventoryType:
                item?.inventoryType ||
                taxonomy.categories.find((c) => c.name === item?.category)?.storeKey ||
                (AFTERMARKET_CATEGORIES.includes(item?.category) ? 'aftermarket' : 'process'),
            stock: nz(item?.stock),
            minStockQty: nz(item?.minStockQty),
            wh: item?.wh || '',
            side: item?.side || '',
            row: item?.row || '',
            mc: item?.mc || '',
            unitCost: nz(item?.unitCost),
            salesRate: nz(item?.salesRate),
            packType: item?.packType || '',
            fitCapacity: nz(item?.fitCapacity),
            weightPer1000: nz(item?.weightPer1000),
            totalWeightKg: nz(item?.totalWeightKg),
            uom: item?.uom || 'Pcs'
        });
    };

    const handleNavigate = (newView, group = null) => {
        setSelectedGroup(group);
        setView(newView);
    };

    const handleOpenCalc = (item = null, group = null, onRowApply = null) => {
        setCalcModalData({ item, group, onRowApply });
    };

    const handleSaveGroup = async (formData) => {
        try {
            const saved = await saveMutation.mutateAsync(formData);
            showToast(
                formData._id ? 'Inventory group updated successfully' : 'New inventory group created',
                'success'
            );
            setSelectedGroup(saved);
            setView('list');
        } catch (err) {
            showToast(err.message || 'Failed to save inventory group', 'error');
        }
    };

    const handleDelete = async (id, groupName) => {
        const isConfirmed = await showConfirm({
            title: 'Delete Inventory Group',
            message: `Are you sure you want to delete "${groupName}" and all its items?`,
            type: 'danger',
            confirmText: 'Delete'
        });

        if (isConfirmed) {
            try {
                await deleteMutation.mutateAsync(id);
                showToast('Inventory group deleted successfully', 'success');
                handleNavigate('list');
            } catch {
                showToast('Failed to delete inventory group', 'error');
            }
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
        <div className="w-full max-w-7xl mx-auto">
            {view === 'list' && (
                <InventoryList
                    groups={inventoryGroups}
                    taxonomy={taxonomy}
                    onNavigate={handleNavigate}
                    onOpenCalc={handleOpenCalc}
                    onOpenItemModal={handleOpenItemModal}
                    onOpenTaxonomy={() => setShowTaxonomyModal(true)}
                />
            )}
            {view === 'detail' && (
                <InventoryDetail
                    group={
                        inventoryGroups.find(g => g._id === selectedGroup?._id) || selectedGroup
                    }
                    taxonomy={taxonomy}
                    onNavigate={handleNavigate}
                    onDelete={handleDelete}
                    onOpenCalc={handleOpenCalc}
                    onOpenItemModal={handleOpenItemModal}
                />
            )}
            {view === 'form' && (
                <InventoryForm
                    group={selectedGroup}
                    taxonomy={taxonomy}
                    onNavigate={handleNavigate}
                    onSave={handleSaveGroup}
                    isSaving={saveMutation.isPending}
                    onOpenCalc={handleOpenCalc}
                    onOpenTaxonomy={() => setShowTaxonomyModal(true)}
                />
            )}

            {/* Unified Add / Edit Item & Group Assignment Modal */}
            {itemModalData && (
                <InventoryItemModal
                    modalData={itemModalData}
                    setModalData={setItemModalData}
                    groups={inventoryGroups}
                    taxonomy={taxonomy}
                    onOpenTaxonomy={() => setShowTaxonomyModal(true)}
                    isSaving={updateOrMoveItemMutation.isPending || quickAddItemMutation.isPending}
                    onSave={async (payload) => {
                        try {
                            if (payload.mode === 'add') {
                                const code =
                                    String(payload.itemCode || '').trim().toUpperCase() ||
                                    `ITM-${Math.floor(100 + Math.random() * 900)}`;
                                const stockVal = Number(payload.stock) || 0;
                                const perPcWt = Number(payload.weightPer1000) || 0;
                                const totKg =
                                    perPcWt > 0
                                        ? Number((stockVal * perPcWt).toFixed(3))
                                        : Number(payload.totalWeightKg) || 0;
                                const res = await quickAddItemMutation.mutateAsync({
                                    groupId: payload.newGroupName?.trim()
                                        ? 'NEW_GROUP'
                                        : (payload.targetGroupId || payload.groupId || 'COMMON_STORE'),
                                    newGroupName: payload.newGroupName?.trim() || '',
                                    item: {
                                        itemCode: code,
                                        name: payload.name.trim(),
                                        details: payload.details || '',
                                        category: payload.category,
                                        inventoryType: payload.inventoryType,
                                        uom: payload.uom || 'Pcs',
                                        packType: payload.packType || '',
                                        fitCapacity: Number(payload.fitCapacity) || 0,
                                        unitCost: Number(payload.unitCost) || 0,
                                        salesRate: Number(payload.salesRate) || 0,
                                        stock: stockVal,
                                        minStockQty: payload.minStockQty === '' ? 0 : Number(payload.minStockQty),
                                        wh: payload.wh || '',
                                        side: payload.side || '',
                                        row: payload.row || '',
                                        mc: payload.mc || '',
                                        weightPer1000: perPcWt,
                                        totalWeightKg: totKg
                                    }
                                });
                                if (res?.group && selectedGroup && String(selectedGroup._id) === String(res.group._id)) {
                                    setSelectedGroup(res.group);
                                }
                                showToast(`Added "${payload.name}" to group "${res?.group?.groupName || 'Inventory'}"!`, 'success');
                            } else {
                                const res = await updateOrMoveItemMutation.mutateAsync({
                                    sourceGroupId: payload.groupId,
                                    itemId: payload.itemId,
                                    targetGroupId: payload.targetGroupId,
                                    newGroupName: payload.newGroupName?.trim() || '',
                                    renameSourceGroupName: payload.renameGroupName?.trim() || '',
                                    item: {
                                        itemCode: payload.itemCode,
                                        name: payload.name,
                                        details: payload.details,
                                        category: payload.category,
                                        inventoryType: payload.inventoryType,
                                        uom: payload.uom,
                                        packType: payload.packType,
                                        fitCapacity: payload.fitCapacity,
                                        unitCost: payload.unitCost,
                                        salesRate: payload.salesRate,
                                        stock: payload.stock,
                                        minStockQty: payload.minStockQty,
                                        wh: payload.wh,
                                        side: payload.side,
                                        row: payload.row,
                                        mc: payload.mc,
                                        weightPer1000: payload.weightPer1000,
                                        totalWeightKg: payload.totalWeightKg
                                    }
                                });
                                if (res?.group && selectedGroup && String(selectedGroup._id) === String(payload.groupId)) {
                                    setSelectedGroup(res.group);
                                }
                                showToast(
                                    res?.moved
                                        ? `Updated "${payload.name}" & moved to group "${res.group?.groupName}"!`
                                        : `Updated "${payload.name}" successfully!`,
                                    'success'
                                );
                            }
                            setItemModalData(null);
                        } catch (err) {
                            showToast(err.message || 'Failed to save item', 'error');
                        }
                    }}
                />
            )}

            {/* Category & Store Manager Modal (Add / Edit / Delete) */}
            {showTaxonomyModal && (
                <InventoryTaxonomyModal
                    taxonomy={taxonomy}
                    onClose={() => setShowTaxonomyModal(false)}
                    isSaving={saveTaxonomyMutation.isPending}
                    onSave={async (nextTax) => {
                        try {
                            await saveTaxonomyMutation.mutateAsync(nextTax);
                            showToast('Categories & Stores updated!', 'success');
                            setShowTaxonomyModal(false);
                        } catch (err) {
                            showToast(err.message || 'Failed to save Categories & Stores', 'error');
                        }
                    }}
                />
            )}

            {/* Global Weight ⇄ Pieces Conversion Tool */}
            {calcModalData && (
                <InventoryWeightCalculatorModal
                    isOpen={!!calcModalData}
                    onClose={() => setCalcModalData(null)}
                    initialItem={calcModalData.item}
                    initialGroup={calcModalData.group}
                    onRowApply={calcModalData.onRowApply}
                    groups={inventoryGroups}
                    boms={boms}
                    onSaveItemWeight={async (groupId, itemId, { stock, weightPer1000, totalWeightKg }) => {
                        const grp = inventoryGroups.find(g => g._id === groupId);
                        if (!grp) return;
                        const updatedSubItems = (grp.subItems || []).map(sub => {
                            if ((sub._id || sub.id) === itemId || sub.itemCode === itemId) {
                                return {
                                    ...sub,
                                    stock: Number(stock),
                                    weightPer1000: Number(weightPer1000),
                                    totalWeightKg: Number(totalWeightKg)
                                };
                            }
                            return sub;
                        });
                        await saveMutation.mutateAsync({ ...grp, subItems: updatedSubItems });
                        showToast(`Updated stock to ${stock} Pcs (${totalWeightKg} KG)!`, 'success');
                        setCalcModalData(null);
                    }}
                    showToast={showToast}
                />
            )}
        </div>
    );
}

// ==========================================
// 1. LIST VIEW (With Process vs After-Market & Rejected Pool Tabs)
// ==========================================
function InventoryList({ groups, taxonomy, onNavigate, onOpenCalc, onOpenItemModal, onOpenTaxonomy }) {
    const [searchTerm, setSearchTerm] = useState('');
    const [inventoryTab, setInventoryTab] = useState('all'); // 'all' | 'aftermarket' | 'packaging' | 'process' | 'rejected'
    const [viewMode, setViewMode] = useState('excel'); // 'excel' (Image 2 & 4 style) or 'groups'
    const [excelFilter, setExcelFilter] = useState('all'); // 'all' | 'fitting' | 'packaging' | 'raw' | 'low_stock'
    const [ledgerSubItemId, setLedgerSubItemId] = useState('');
    const [ledgerFrom, setLedgerFrom] = useState('');
    const [ledgerTo, setLedgerTo] = useState('');
    const { data: stockLedgerData, isLoading: stockLedgerLoading, refetch: refetchStockLedger } = useStockLedger({
        subItemId: ledgerSubItemId,
        from: ledgerFrom,
        to: ledgerTo,
    });
    const quickAddMutation = useQuickAddInventoryItem();
    const saveGroupMutation = useSaveInventory();
    const { showConfirm, showToast } = useFeedback();

    const handleStartEditFlatItem = (item) => {
        onOpenItemModal('edit', item, item.groupObj);
    };

    const handleQuickStockMove = async (item, delta) => {
        const moveQty = Number(delta);
        if (!moveQty || Number.isNaN(moveQty)) return;
        try {
            const grp = groups.find(g => g._id === item.groupId);
            if (!grp) return;
            const updatedSubItems = (grp.subItems || []).map(sub => {
                if ((sub._id || sub.id) === (item._id || item.id) || sub.itemCode === item.itemCode) {
                    const nextStock = Math.max(0, Number(sub.stock || 0) + moveQty);
                    const perPcWt = Number(sub.weightPer1000 || 0);
                    const nextTotKg = perPcWt > 0 ? Number((nextStock * perPcWt).toFixed(3)) : Number(sub.totalWeightKg || 0);
                    return { ...sub, stock: nextStock, totalWeightKg: nextTotKg };
                }
                return sub;
            });
            await saveGroupMutation.mutateAsync({ ...grp, subItems: updatedSubItems });
            // Log manual stock movement to Stock Ledger (In/Out)
            try {
                const updatedSub = updatedSubItems.find(
                    s => (s._id || s.id) === (item._id || item.id) || s.itemCode === item.itemCode
                );
                await api.post('/stock-ledger', {
                    date: new Date().toISOString(),
                    itemCode: item.itemCode || '',
                    itemName: item.name || '',
                    inventoryGroupId: String(grp._id || ''),
                    inventorySubItemId: String(item._id || item.id || ''),
                    refType: moveQty > 0 ? 'manual_in' : 'manual_out',
                    refNo: moveQty > 0 ? 'MANUAL-IN' : 'MANUAL-OUT',
                    partyName: 'Inventory Adjustment',
                    inQty: moveQty > 0 ? moveQty : 0,
                    outQty: moveQty < 0 ? Math.abs(moveQty) : 0,
                    closingQty: Number(updatedSub?.stock ?? item.stock ?? 0),
                    rate: Number(item.unitCost || 0),
                    note: 'Quick +IN / -OUT adjustment from Master Inventory',
                });
                refetchStockLedger();
            } catch {
                // Non-blocking audit log
            }
            showToast(`${moveQty > 0 ? '+' : ''}${moveQty} ${item.uom || 'Pcs'} ${moveQty > 0 ? 'IN' : 'OUT'} for ${item.name}`, 'success');
        } catch (err) {
            showToast(err.message || 'Failed to update stock', 'error');
        }
    };

    const handleDeleteFlatItem = async (item) => {
        const ok = await showConfirm({
            title: 'Delete Item',
            message: `Are you sure you want to delete "${item.name}" (${item.category}) from inventory?`,
            type: 'danger',
            confirmText: 'Delete'
        });
        if (!ok) return;

        try {
            const grp = groups.find(g => g._id === item.groupId);
            if (!grp) {
                showToast('Parent group not found', 'error');
                return;
            }
            const updatedSubItems = (grp.subItems || []).filter(
                sub => (sub._id || sub.id) !== (item._id || item.id) && sub.itemCode !== item.itemCode
            );
            await saveGroupMutation.mutateAsync({ ...grp, subItems: updatedSubItems });
            showToast(`Deleted "${item.name}" from inventory`, 'success');
        } catch (err) {
            showToast(err.message || 'Failed to delete item', 'error');
        }
    };

    // Fast inline add row state (No group name required!)
    const [inlineItem, setInlineItem] = useState({
        name: '',
        category: 'After-Market',
        stock: '',
        unitCost: '',
        weightPer1000: '',
        packType: '',
        fitCapacity: '',
        uom: 'Pcs'
    });

    const handleFastInlineAdd = async () => {
        if (!inlineItem.name.trim()) {
            showToast('Please enter an Item Name / Particulars', 'warning');
            return;
        }
        const prefix = inlineItem.category === 'Packaging' ? 'PKG-' : inlineItem.category === 'After-Market' ? 'AM-' : 'RM-';
        const itemCode = `${prefix}${Math.floor(100 + Math.random() * 900)}`;

        try {
            const stockQty = Number(inlineItem.stock) || 0;
            const perPcWt = Number(inlineItem.weightPer1000) || 0;
            const totalWtKg = perPcWt > 0 && stockQty > 0
                ? Number((stockQty * perPcWt).toFixed(3))
                : 0;
            const catMeta = taxonomy?.categories?.find((c) => c.name === inlineItem.category);

            await quickAddMutation.mutateAsync({
                groupId: 'COMMON_STORE',
                item: {
                    itemCode,
                    name: inlineItem.name.trim(),
                    category: inlineItem.category,
                    inventoryType: catMeta?.storeKey || (AFTERMARKET_CATEGORIES.includes(inlineItem.category) ? 'aftermarket' : 'process'),
                    stock: stockQty,
                    unitCost: Number(inlineItem.unitCost) || 0,
                    packType: inlineItem.category === 'Packaging' ? (inlineItem.packType || '') : '',
                    fitCapacity: inlineItem.category === 'Packaging' ? (Number(inlineItem.fitCapacity) || 0) : 0,
                    weightPer1000: perPcWt,
                    totalWeightKg: totalWtKg,
                    uom: inlineItem.uom || 'Pcs'
                }
            });
            showToast(`Added "${inlineItem.name}" to Inventory without group name!`, 'success');
            setInlineItem({
                name: '',
                category: inlineItem.category,
                stock: '',
                unitCost: '',
                weightPer1000: '',
                packType: '',
                fitCapacity: '',
                uom: 'Pcs'
            });
        } catch (err) {
            showToast(err.message || 'Failed to add item', 'error');
        }
    };

    // Flatten all items across all groups for high-density Excel Sheet View
    const allFlatItems = useMemo(() => {
        const list = [];
        groups.forEach(g => {
            (g.subItems || []).forEach(sub => {
                list.push({
                    ...sub,
                    groupName: g.groupName,
                    groupId: g._id,
                    groupObj: g
                });
            });
        });
        return list;
    }, [groups]);

    // Filtered flat items for Excel Sheet view
    const filteredFlatItems = useMemo(() => {
        const term = searchTerm.toLowerCase();
        return allFlatItems.filter(item => {
            const matchesSearch = !term ||
                item.name?.toLowerCase().includes(term) ||
                item.itemCode?.toLowerCase().includes(term) ||
                item.category?.toLowerCase().includes(term);
            if (!matchesSearch) return false;

            if (excelFilter === 'fitting') return item.category === 'After-Market';
            if (excelFilter === 'packaging') return item.category === 'Packaging';
            if (excelFilter === 'raw') return item.category === 'Raw Material' || item.category === 'Semi-Finished' || item.category === 'Component';
            if (excelFilter === 'low_stock') return Number(item.stock || 0) <= Number(item.minStockQty ?? 50);
            return true;
        });
    }, [allFlatItems, searchTerm, excelFilter]);

    // Compute tab counts & totals (supports dynamic custom stores)
    const tabStats = useMemo(() => {
        const byStore = {};
        (taxonomy?.stores || DEFAULT_STORES).forEach((s) => {
            byStore[s.key] = 0;
        });
        let rejectedItems = 0,
            reservedTotal = 0;

        groups.forEach(g => {
            (g.subItems || []).forEach(sub => {
                const stKey = sub.inventoryType || (AFTERMARKET_CATEGORIES.includes(sub.category) ? 'aftermarket' : 'process');
                byStore[stKey] = (byStore[stKey] || 0) + 1;
                if (String(sub.category || '').toLowerCase() === 'rejected') {
                    rejectedItems++;
                    reservedTotal += Number(sub.reservedInProcess || 0);
                }
            });
        });

        return { byStore, rejectedItems, reservedTotal };
    }, [groups, taxonomy]);

    // Filter groups so only groups containing items for the active tab (plus empty groups on 'all') appear
    const filteredGroups = useMemo(() => {
        const term = searchTerm.toLowerCase();

        return groups
            .map(g => {
                const tabSubItems = (g.subItems || []).filter(sub => isItemInTab(sub, inventoryTab));
                return {
                    ...g,
                    displaySubItems: tabSubItems
                };
            })
            .filter(g => {
                if (inventoryTab !== 'all' && g.displaySubItems.length === 0) return false;

                if (!term) return true;
                const matchesGroup =
                    g.groupName?.toLowerCase().includes(term) ||
                    g.groupId?.toLowerCase().includes(term);
                const matchesSubItem = g.displaySubItems.some(
                    sub =>
                        sub.itemCode?.toLowerCase().includes(term) ||
                        sub.name?.toLowerCase().includes(term) ||
                        sub.category?.toLowerCase().includes(term)
                );
                return matchesGroup || matchesSubItem;
            });
    }, [groups, inventoryTab, searchTerm]);

    // Flat list of Rejected / Rework items for the Rejected Pool tab
    const rejectedPoolItems = useMemo(() => {
        const list = [];
        groups.forEach(g => {
            (g.subItems || []).forEach(sub => {
                if (sub.category === 'Rejected') {
                    list.push({
                        ...sub,
                        groupName: g.groupName,
                        groupObj: g
                    });
                }
            });
        });
        return list;
    }, [groups]);

    const printableInventoryItems = useMemo(() => {
        if (viewMode === 'excel') return filteredFlatItems;
        if (inventoryTab === 'rejected') return rejectedPoolItems;
        return filteredGroups.flatMap(g =>
            (g.displaySubItems || []).map(sub => ({
                ...sub,
                groupName: g.groupName
            }))
        );
    }, [viewMode, inventoryTab, filteredFlatItems, rejectedPoolItems, filteredGroups]);

    return (
        <div className="space-y-4 pb-10 w-full max-w-full min-w-0">
            <div className="no-print space-y-4">
            <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-3 pb-3 border-b border-slate-300">
                <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-indigo-100 text-indigo-600 rounded-md shrink-0">
                        <Package className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900">Master Inventory</h1>
                        <p className="text-xs sm:text-sm text-slate-500">
                            Godown 1: Process Materials & Rejected Rework • Godown 2: After-Market & Finished Goods
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    {/* View Switch: Excel Sheet vs Grouped Cards */}
                    <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-300">
                        <button
                            type="button"
                            onClick={() => setViewMode('excel')}
                            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                                viewMode === 'excel'
                                    ? 'bg-white text-indigo-700 shadow-2xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <FileSpreadsheet className="w-3.5 h-3.5" /> Sheet
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('groups')}
                            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                                viewMode === 'groups'
                                    ? 'bg-white text-slate-800 shadow-2xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Layers className="w-3.5 h-3.5" /> Cards
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={() => onOpenCalc && onOpenCalc(null, null)}
                        className="flex items-center gap-1 px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold rounded-md shadow-2xs transition-colors whitespace-nowrap cursor-pointer"
                        title="Open Weight to Pieces Conversion Calculator"
                    >
                        <Scale className="w-3.5 h-3.5" /> Wt ⇄ Pcs
                    </button>

                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                    >
                        <Printer className="w-3.5 h-3.5 text-slate-500" /> Print
                    </button>

                    <PermissionGuard module="inventory" action={ACTIONS.ADD}>
                        <button
                            type="button"
                            onClick={onOpenTaxonomy}
                            className="flex items-center gap-1 px-2.5 py-1 bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap cursor-pointer"
                            title="Add, Edit or Delete Categories & Stores"
                        >
                            <Edit2 className="w-3.5 h-3.5 text-slate-600" /> Categories &amp; Stores
                        </button>
                        <button
                            onClick={() => onNavigate('form')}
                            className="flex items-center gap-1 px-2.5 py-1 bg-blue-600 text-white text-xs font-bold rounded-md hover:bg-blue-700 shadow-2xs transition-colors whitespace-nowrap cursor-pointer"
                        >
                            <Plus className="w-3.5 h-3.5" /> New Group
                        </button>
                    </PermissionGuard>
                </div>
            </div>

            {/* Inventory Type Tabs */}
            <div className="bg-white p-2.5 rounded-md shadow-2xs border border-slate-300 flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-2.5">
                <div className="flex flex-wrap gap-1 p-0.5 bg-slate-100 rounded-md border border-slate-200">
                    {(taxonomy?.stores || DEFAULT_STORES).map((st) => {
                        const count = tabStats.byStore?.[st.key] || 0;
                        const isActive = inventoryTab === st.key;
                        return (
                            <button
                                key={st.key}
                                type="button"
                                onClick={() => setInventoryTab(st.key)}
                                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                                    isActive
                                        ? st.key === 'aftermarket'
                                            ? 'bg-emerald-600 text-white shadow-2xs'
                                            : 'bg-blue-600 text-white shadow-2xs'
                                        : 'text-slate-600 hover:text-slate-800'
                                }`}
                            >
                                {st.key === 'aftermarket' ? (
                                    <ShoppingBag className="w-3.5 h-3.5" />
                                ) : (
                                    <Factory className="w-3.5 h-3.5" />
                                )}
                                {st.label} ({count})
                            </button>
                        );
                    })}

                    <button
                        onClick={() => setInventoryTab('rejected')}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${inventoryTab === 'rejected'
                                ? 'bg-amber-600 text-white shadow-2xs'
                                : 'text-slate-600 hover:text-slate-800'
                            }`}
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Rejected / Rework ({tabStats.rejectedItems})
                        {tabStats.reservedTotal > 0 && (
                            <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded-full text-[10px]">
                                {tabStats.reservedTotal} Reserved
                            </span>
                        )}
                    </button>

                    <button
                        onClick={() => setInventoryTab('all')}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${inventoryTab === 'all'
                                ? 'bg-slate-800 text-white shadow-2xs'
                                : 'text-slate-600 hover:text-slate-800'
                            }`}
                    >
                        <Layers className="w-3.5 h-3.5" />
                        All Groups ({groups.length})
                    </button>

                    <button
                        onClick={() => setInventoryTab('stock_ledger')}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${inventoryTab === 'stock_ledger'
                                ? 'bg-[#0f2942] text-white shadow-2xs'
                                : 'text-slate-600 hover:text-slate-800'
                            }`}
                    >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        Stock Ledger (In/Out)
                    </button>
                </div>

                <div className="relative w-full lg:w-72 shrink-0">
                    <Search className="w-4 h-4 absolute left-3 top-2 text-slate-400" />
                    <input
                        type="text"
                        placeholder="Search SKU, Group or Item..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-blue-500"
                    />
                </div>
            </div>

            {/* Category Legend Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-md text-xs text-slate-600">
                <div>
                    {inventoryTab === 'process' && (
                        <span>
                            <strong className="text-slate-800">Process Inventory (Factory Store):</strong> Raw Materials, In-House Semi-Finished Parts, Components, Consumables &amp; Rejected Rework Stock used inside manufacturing.
                        </span>
                    )}
                    {inventoryTab === 'aftermarket' && (
                        <span>
                            <strong className="text-slate-800">After-Market Inventory (Market Store):</strong> Bought-out hardware items (screws, springs, packing boxes) &amp; Finished Goods ready for dispatch.
                        </span>
                    )}
                    {inventoryTab === 'rejected' && (
                        <span>
                            <strong className="text-slate-800">Rejected / Rework Stock:</strong> Pieces reserved in an active Process stay in stock as <em>&ldquo;Reserved (In Process)&rdquo;</em> and are permanently deducted only when the order is <strong>Dispatched</strong>.
                        </span>
                    )}
                    {inventoryTab === 'all' && (
                        <span>Showing all Master Inventory groups across Process and After-Market stores.</span>
                    )}
                    {inventoryTab === 'stock_ledger' && (
                        <span>
                            <strong className="text-slate-800">Stock Movement Ledger (In/Out):</strong> Every Purchase Bill (+IN), Sales Invoice / Challan (−OUT), Sales Return (+IN) &amp; Manual +IN/−OUT move synced in real time.
                        </span>
                    )}
                </div>
            </div>

            {/* Dedicated Stock Ledger (In/Out) Tab */}
            {inventoryTab === 'stock_ledger' && (
                <div className="bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs">
                    <div className="no-print p-3 bg-[#cfd6de] border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                            <select
                                value={ledgerSubItemId}
                                onChange={(e) => setLedgerSubItemId(e.target.value)}
                                className="px-2.5 py-1.5 bg-white border border-slate-400 rounded font-bold text-[#0f2942] max-w-[260px]"
                            >
                                <option value="">All Items ({allFlatItems.length})</option>
                                {allFlatItems.map((it) => (
                                    <option key={String(it._id || it.itemCode)} value={String(it._id || '')}>
                                        {it.itemCode} — {it.name} (Stk: {it.stock})
                                    </option>
                                ))}
                            </select>
                            <input
                                type="date"
                                value={ledgerFrom}
                                onChange={(e) => setLedgerFrom(e.target.value)}
                                className="px-2 py-1 bg-white border border-slate-400 rounded"
                            />
                            <span className="font-bold text-slate-700">To</span>
                            <input
                                type="date"
                                value={ledgerTo}
                                onChange={(e) => setLedgerTo(e.target.value)}
                                className="px-2 py-1 bg-white border border-slate-400 rounded"
                            />
                            {(ledgerSubItemId || ledgerFrom || ledgerTo) && (
                                <button
                                    type="button"
                                    onClick={() => { setLedgerSubItemId(''); setLedgerFrom(''); setLedgerTo(''); }}
                                    className="px-2 py-1 text-rose-700 font-bold hover:bg-rose-50 rounded cursor-pointer"
                                >
                                    Clear
                                </button>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => refetchStockLedger()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0f2942] text-white rounded font-bold cursor-pointer"
                        >
                            <RefreshCw className="w-3.5 h-3.5" /> Refresh
                        </button>
                    </div>
                    {stockLedgerLoading ? (
                        <div className="p-10 flex justify-center">
                            <Loader2 className="w-6 h-6 animate-spin text-[#0d9488]" />
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-[#4b5563] text-white text-[11px] font-bold uppercase">
                                        <th className="p-2.5 border-r border-slate-500">Date</th>
                                        <th className="p-2.5 border-r border-slate-500">Ref No</th>
                                        <th className="p-2.5 border-r border-slate-500">Type</th>
                                        <th className="p-2.5 border-r border-slate-500">Item</th>
                                        <th className="p-2.5 border-r border-slate-500">Party</th>
                                        <th className="p-2.5 border-r border-slate-500 text-right">In Qty</th>
                                        <th className="p-2.5 border-r border-slate-500 text-right">Out Qty</th>
                                        <th className="p-2.5 border-r border-slate-500 text-right">Closing</th>
                                        <th className="p-2.5 border-r border-slate-500 text-right">Rate</th>
                                        <th className="p-2.5 text-right">Amount</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                    {(stockLedgerData?.rows || []).map((row) => (
                                        <tr key={row._id} className="hover:bg-teal-50/40">
                                            <td className="p-2 border-r border-slate-100 whitespace-nowrap tabular-nums">
                                                {new Date(row.date).toLocaleDateString('en-IN')}
                                            </td>
                                            <td className="p-2 border-r border-slate-100 font-bold text-[#0f2942] whitespace-nowrap">
                                                {row.refNo || '-'}
                                            </td>
                                            <td className="p-2 border-r border-slate-100 whitespace-nowrap">
                                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                                    Number(row.inQty) > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                                }`}>
                                                    {String(row.refType || '').replace(/_/g, ' ')}
                                                </span>
                                            </td>
                                            <td className="p-2 border-r border-slate-100">
                                                <div className="font-semibold text-slate-900">{row.itemName}</div>
                                                {row.itemCode && <div className="text-[10px] font-mono text-slate-500">{row.itemCode}</div>}
                                            </td>
                                            <td className="p-2 border-r border-slate-100 text-slate-600">{row.partyName || '-'}</td>
                                            <td className="p-2 border-r border-slate-100 text-right font-bold text-emerald-700 tabular-nums">
                                                {Number(row.inQty) > 0 ? Number(row.inQty).toLocaleString('en-IN') : '-'}
                                            </td>
                                            <td className="p-2 border-r border-slate-100 text-right font-bold text-rose-700 tabular-nums">
                                                {Number(row.outQty) > 0 ? Number(row.outQty).toLocaleString('en-IN') : '-'}
                                            </td>
                                            <td className="p-2 border-r border-slate-100 text-right font-black text-slate-900 tabular-nums">
                                                {Number(row.closingQty || 0).toLocaleString('en-IN')}
                                            </td>
                                            <td className="p-2 border-r border-slate-100 text-right tabular-nums">
                                                ₹{Number(row.rate || 0).toFixed(2)}
                                            </td>
                                            <td className="p-2 text-right font-semibold tabular-nums">
                                                ₹{Number(row.amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                            </td>
                                        </tr>
                                    ))}
                                    {(stockLedgerData?.rows || []).length === 0 && (
                                        <tr>
                                            <td colSpan={10} className="p-10 text-center text-slate-400">
                                                No stock movements logged yet. Create a Purchase Bill, Sales Invoice, Sales Return, or use +IN / -OUT!
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                                <tfoot>
                                    <tr className="bg-slate-200 font-black border-t-2 border-slate-400 text-slate-900">
                                        <td colSpan={5} className="p-2.5 uppercase">Total Movement Summary</td>
                                        <td className="p-2.5 text-right text-emerald-800 tabular-nums">
                                            +{Number(stockLedgerData?.summary?.totalIn || 0).toLocaleString('en-IN')}
                                        </td>
                                        <td className="p-2.5 text-right text-rose-800 tabular-nums">
                                            −{Number(stockLedgerData?.summary?.totalOut || 0).toLocaleString('en-IN')}
                                        </td>
                                        <td colSpan={3} className="p-2.5 text-right text-[#0f2942] tabular-nums">
                                            Net: {Number(stockLedgerData?.summary?.netMovement || 0) >= 0 ? '+' : ''}
                                            {Number(stockLedgerData?.summary?.netMovement || 0).toLocaleString('en-IN')}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* Dedicated Table View when on Rejected / Rework Pool Tab */}
            {inventoryTab === 'rejected' && (
                <div className="bg-white rounded-xl border border-amber-200 overflow-hidden shadow-sm">
                    <div className="px-4 sm:px-6 py-3 sm:py-4 bg-amber-50/70 border-b border-amber-100 flex justify-between items-center">
                        <h2 className="text-xs sm:text-sm font-bold text-amber-900 uppercase tracking-wider">
                            Rejected & Rework Stock Register (Provisional Soft-Hold Tracking)
                        </h2>
                    </div>
                    {/* Mobile Cards View */}
                    <div className="block md:hidden divide-y divide-amber-100">
                        {rejectedPoolItems.map(item => {
                            const total = Number(item.stock || 0);
                            const reserved = Number(item.reservedInProcess || 0);
                            const available = Math.max(0, total - reserved);
                            return (
                                <div key={item._id || item.itemCode} className="p-3.5 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-red-600 text-xs">{item.itemCode}</span>
                                        <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${available > 0 ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                                            {available} {item.uom} Available
                                        </span>
                                    </div>
                                    <div className="text-sm font-bold text-slate-800">{item.name}</div>
                                    <div className="flex items-center justify-between text-xs text-slate-500">
                                        <span>Group: <strong className="text-slate-700">{item.groupName}</strong></span>
                                        <span>Total: <strong>{total}</strong> | Hold: <strong>{reserved}</strong></span>
                                    </div>
                                    <div className="pt-1 text-right">
                                        <button
                                            onClick={() => onNavigate('detail', item.groupObj)}
                                            className="text-xs font-bold text-indigo-600 hover:underline"
                                        >
                                            Open Group →
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                        {rejectedPoolItems.length === 0 && (
                            <div className="p-8 text-center text-xs text-slate-400">
                                No rejected items currently in inventory.
                            </div>
                        )}
                    </div>
                    <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase">
                                    <th className="p-4">SKU / Item Code</th>
                                    <th className="p-4">Item Name</th>
                                    <th className="p-4">Group</th>
                                    <th className="p-4 text-right">Total Physical Stock</th>
                                    <th className="p-4 text-right">Used in Process (Soft-Hold)</th>
                                    <th className="p-4 text-right">Net Available to Use</th>
                                    <th className="p-4 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {rejectedPoolItems.map(item => {
                                    const total = Number(item.stock || 0);
                                    const reserved = Number(item.reservedInProcess || 0);
                                    const available = Math.max(0, total - reserved);
                                    return (
                                        <tr key={item._id || item.itemCode} className="hover:bg-slate-50">
                                            <td className="p-4 font-bold text-red-600">{item.itemCode}</td>
                                            <td className="p-4 text-sm font-semibold text-slate-800">{item.name}</td>
                                            <td className="p-4 text-sm text-slate-500">{item.groupName}</td>
                                            <td className="p-4 text-right text-sm font-bold text-slate-800">
                                                {total} {item.uom}
                                            </td>
                                            <td className="p-4 text-right">
                                                {reserved > 0 ? (
                                                    <span className="px-2.5 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-full">
                                                        🟡 {reserved} {item.uom} (In Process)
                                                    </span>
                                                ) : (
                                                    <span className="text-xs text-slate-400">0 {item.uom}</span>
                                                )}
                                            </td>
                                            <td className="p-4 text-right">
                                                <span className={`px-2.5 py-1 text-xs font-bold rounded-full ${available > 0 ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                                                    }`}>
                                                    {available} {item.uom} Available
                                                </span>
                                            </td>
                                            <td className="p-4 text-right">
                                                <button
                                                    onClick={() => onNavigate('detail', item.groupObj)}
                                                    className="text-xs font-bold text-indigo-600 hover:underline"
                                                >
                                                    Open Group →
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                                {rejectedPoolItems.length === 0 && (
                                    <tr>
                                        <td colSpan={7} className="p-12 text-center text-slate-400">
                                            No rejected items currently in inventory. Add an item with Category "Rejected / Rework" to track reusable scrap/rework stock.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* EXCEL SHEET VIEW (IMAGE 2 & 4 FORMAT) */}
            {inventoryTab !== 'stock_ledger' && viewMode === 'excel' && (
                <div className="space-y-4">
                    {/* Fast Inline Add Item (No Group Required!) */}
                    <div className="erp-form bg-slate-50 p-3.5 rounded-md border border-slate-300 shadow-2xs">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                                <Plus className="w-3.5 h-3.5 text-blue-600" />
                                Direct Item Quick-Add
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium">
                                Automatically assigns to Common Inventory Store
                            </span>
                        </div>
                        <div className="flex flex-wrap lg:flex-nowrap gap-2 items-center">
                            <div className="w-full sm:w-auto sm:flex-1 min-w-[170px]">
                                <input
                                    type="text"
                                    value={inlineItem.name}
                                    onChange={(e) => setInlineItem(p => ({ ...p, name: e.target.value }))}
                                    placeholder="Item Name (e.g. PVC Ring, Spring)..."
                                    className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md bg-white outline-none focus:border-blue-500 uppercase"
                                />
                            </div>
                            <div className="w-full sm:w-44 shrink-0 flex items-center gap-1">
                                <select
                                    value={inlineItem.category}
                                    onChange={(e) => setInlineItem(p => ({ ...p, category: e.target.value }))}
                                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-md bg-white outline-none text-slate-700"
                                >
                                    {(taxonomy?.categories || DEFAULT_CATEGORIES).map((c) => (
                                        <option key={c.name} value={c.name}>{c.name}</option>
                                    ))}
                                </select>
                                <button
                                    type="button"
                                    onClick={onOpenTaxonomy}
                                    title="Add, Edit or Delete Categories & Stores"
                                    className="p-1.5 bg-white border border-slate-300 rounded-md text-slate-600 hover:text-indigo-700 hover:border-indigo-300 shrink-0 cursor-pointer"
                                >
                                    <Edit2 className="w-3.5 h-3.5" />
                                </button>
                            </div>
                            <div className="w-[calc(50%-0.25rem)] sm:w-28 shrink-0">
                                <input
                                    type="number"
                                    min="0"
                                    value={inlineItem.stock || ''}
                                    onChange={(e) => setInlineItem(p => ({ ...p, stock: e.target.value }))}
                                    placeholder="Qty (Pcs)"
                                    className="w-full px-2.5 py-1.5 text-xs font-bold text-center border border-slate-300 rounded-md bg-white outline-none"
                                />
                            </div>
                            <div className="w-[calc(50%-0.25rem)] sm:w-28 shrink-0">
                                <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={inlineItem.unitCost || ''}
                                    onChange={(e) => setInlineItem(p => ({ ...p, unitCost: e.target.value }))}
                                    placeholder="Cost / Pc (₹)"
                                    className="w-full px-2.5 py-1.5 text-xs font-semibold text-right border border-slate-300 rounded-md bg-white outline-none"
                                />
                            </div>
                            <div className="w-[calc(50%-0.25rem)] sm:w-28 shrink-0">
                                <input
                                    type="number"
                                    step="0.001"
                                    min="0"
                                    value={inlineItem.weightPer1000 || ''}
                                    onChange={(e) => setInlineItem(p => ({ ...p, weightPer1000: e.target.value }))}
                                    placeholder="Wt/Pc (KG)"
                                    title="Per Piece Weight in KG (multiplied by Quantity)"
                                    className="w-full px-2.5 py-1.5 text-xs text-center border border-amber-300 rounded-md bg-amber-50/60 outline-none font-bold text-amber-900"
                                />
                            </div>
                            <div className="w-[calc(50%-0.25rem)] sm:w-32 shrink-0">
                                <button
                                    type="button"
                                    disabled={quickAddMutation.isPending}
                                    onClick={handleFastInlineAdd}
                                    className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-md shadow-2xs transition-all whitespace-nowrap cursor-pointer"
                                >
                                    {quickAddMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                                    Add Item
                                </button>
                            </div>
                        </div>
                        {inlineItem.category === 'Packaging' && (
                            <div className="mt-2.5 pt-2 border-t border-indigo-100 grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                                <select
                                    value={inlineItem.packType || ''}
                                    onChange={(e) => setInlineItem(p => ({ ...p, packType: e.target.value }))}
                                    className="px-2.5 py-1.5 text-xs font-bold border border-amber-300 rounded-lg bg-amber-50/70 text-amber-900 outline-none"
                                >
                                    <option value="">-- Packaging Type (Optional) --</option>
                                    <option value="box">📦 Box Category (Sets/Pcs fit in Box)</option>
                                    <option value="carton">🗃️ Carton Category (Boxes fit in Carton)</option>
                                    <option value="other">🛍️ Other Packaging (Bag / Tape)</option>
                                </select>
                                {(inlineItem.packType === 'box' || inlineItem.packType === 'carton') && (
                                    <input
                                        type="number"
                                        min="1"
                                        value={inlineItem.fitCapacity || ''}
                                        onChange={(e) => setInlineItem(p => ({ ...p, fitCapacity: e.target.value }))}
                                        placeholder={inlineItem.packType === 'box' ? 'Fits Sets/Pcs per Box (e.g. 20)' : 'Fits Boxes per Carton (e.g. 10)'}
                                        className="px-2.5 py-1.5 text-xs font-bold border border-amber-300 rounded-lg bg-white text-amber-950 outline-none"
                                    />
                                )}
                            </div>
                        )}
                        {(Number(inlineItem.stock) > 0 && (Number(inlineItem.unitCost) > 0 || Number(inlineItem.weightPer1000) > 0)) && (
                            <div className="mt-2.5 pt-2 border-t border-indigo-100 flex flex-wrap items-center gap-4 text-[11px] font-bold text-slate-600">
                                {Number(inlineItem.unitCost) > 0 && (
                                    <span className="text-indigo-700">
                                        Total Cost: ₹{(Number(inlineItem.stock) * Number(inlineItem.unitCost)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                        <span className="font-normal text-slate-400 ml-1">({inlineItem.stock} × ₹{inlineItem.unitCost})</span>
                                    </span>
                                )}
                                {Number(inlineItem.weightPer1000) > 0 && (
                                    <span className="text-amber-800">
                                        Total Weight: {Number((Number(inlineItem.stock) * Number(inlineItem.weightPer1000)).toFixed(3))} KG
                                        <span className="font-normal text-slate-400 ml-1">({inlineItem.stock} × {inlineItem.weightPer1000} kg/pc)</span>
                                    </span>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Excel Table Filter Tabs */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white p-2.5 rounded-md border border-slate-300 shadow-2xs">
                        <div className="flex flex-wrap gap-1.5">
                            <button
                                type="button"
                                onClick={() => setExcelFilter('all')}
                                className={`px-2.5 py-1.5 text-xs font-bold rounded-md transition-all whitespace-nowrap cursor-pointer ${
                                    excelFilter === 'all'
                                        ? 'bg-slate-800 text-white shadow-2xs'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                            >
                                All Items ({allFlatItems.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setExcelFilter('fitting')}
                                className={`px-2.5 py-1.5 text-xs font-bold rounded-md transition-all whitespace-nowrap cursor-pointer ${
                                    excelFilter === 'fitting'
                                        ? 'bg-emerald-600 text-white shadow-2xs'
                                        : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                }`}
                            >
                                Bolt &amp; Fitting Kit ({allFlatItems.filter(i => i.category === 'After-Market').length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setExcelFilter('packaging')}
                                className={`px-2.5 py-1.5 text-xs font-bold rounded-md transition-all whitespace-nowrap cursor-pointer ${
                                    excelFilter === 'packaging'
                                        ? 'bg-amber-600 text-white shadow-2xs'
                                        : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                                }`}
                            >
                                Packaging - Packing ({allFlatItems.filter(i => i.category === 'Packaging').length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setExcelFilter('raw')}
                                className={`px-2.5 py-1.5 text-xs font-bold rounded-md transition-all whitespace-nowrap cursor-pointer ${
                                    excelFilter === 'raw'
                                        ? 'bg-blue-600 text-white shadow-2xs'
                                        : 'bg-blue-50 text-blue-800 hover:bg-blue-100'
                                }`}
                            >
                                Raw Materials &amp; Factory ({allFlatItems.filter(i => ['Raw Material', 'Semi-Finished', 'Component'].includes(i.category)).length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setExcelFilter('low_stock')}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-md transition-all whitespace-nowrap cursor-pointer ${
                                    excelFilter === 'low_stock'
                                        ? 'bg-red-600 text-white shadow-2xs'
                                        : 'bg-red-50 text-red-800 hover:bg-red-100'
                                }`}
                            >
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Low / Out of Stock ({allFlatItems.filter(i => Number(i.stock || 0) <= Number(i.minStockQty ?? 50)).length})
                            </button>
                        </div>

                        <div className="text-xs text-slate-500 font-semibold">
                            Showing <strong className="text-slate-800 font-bold">{filteredFlatItems.length}</strong> items
                        </div>
                    </div>

                    {/* Mobile & Tablet Flat Inventory Cards (xl:hidden) */}
                    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                        <div className="block xl:hidden divide-y divide-slate-100">
                            {filteredFlatItems.map((item, idx) => {
                                const stock = Number(item.stock || 0);
                                const rate = Number(item.unitCost || 0);
                                const total = Number((stock * rate).toFixed(2));
                                const minQty = Number(item.minStockQty ?? 50);
                                const isOutOfStock = stock <= 0;
                                const isLow = stock > 0 && stock <= minQty;

                                return (
                                    <div key={item._id || idx} className="p-3.5 space-y-2 hover:bg-slate-50 transition-colors">
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <span className="font-bold text-indigo-600 text-sm truncate">{item.name}</span>
                                            </div>
                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase shrink-0 ${
                                                isOutOfStock
                                                    ? 'bg-red-100 text-red-800'
                                                    : isLow
                                                    ? 'bg-amber-100 text-amber-800'
                                                    : 'bg-emerald-100 text-emerald-800'
                                            }`}>
                                                {isOutOfStock ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                                            </span>
                                        </div>

                                        <div className="flex items-center justify-between text-xs text-slate-500">
                                            <span className="font-mono text-[11px] text-slate-600 font-semibold">{item.itemCode || '-'} • {item.groupName}</span>
                                            <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-[10px] font-bold rounded">
                                                {item.category}
                                            </span>
                                        </div>

                                        <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-50">
                                            <div>
                                                <span className="text-slate-400">Stock: </span>
                                                <strong className="text-slate-800 font-bold">{stock} {item.uom || 'Pcs'}</strong>
                                                {Number(item.totalWeightKg || 0) > 0 ? (
                                                    <span className="text-amber-700 font-semibold text-[11px]"> ({item.totalWeightKg} KG)</span>
                                                ) : Number(item.weightPer1000 || 0) > 0 && stock > 0 ? (
                                                    <span className="text-amber-700 font-semibold text-[11px]"> ({Number((stock * Number(item.weightPer1000)).toFixed(3))} KG)</span>
                                                ) : null}
                                            </div>
                                            <div>
                                                <span className="text-slate-400">Val: </span>
                                                <strong className="text-indigo-600 font-bold">₹{total.toLocaleString('en-IN')}</strong>
                                            </div>
                                        </div>

                                        {(item.wh || item.side || item.row || item.mc) && (
                                            <div className="text-[11px] text-slate-600 font-semibold">
                                                📍 {[item.wh && `WH:${item.wh}`, item.side && `${item.side}`, item.row && `R:${item.row}`, item.mc && `M/C:${item.mc}`].filter(Boolean).join(' • ')}
                                            </div>
                                        )}

                                        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-slate-50">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const q = window.prompt(`Add IN QTY for ${item.name}:`, '10');
                                                    if (q && Number(q) > 0) handleQuickStockMove(item, Number(q));
                                                }}
                                                className="px-2 py-1 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-md hover:bg-emerald-100"
                                            >
                                                +IN
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const q = window.prompt(`Deduct OUT QTY for ${item.name}:`, '10');
                                                    if (q && Number(q) > 0) handleQuickStockMove(item, -Number(q));
                                                }}
                                                className="px-2 py-1 bg-amber-50 text-amber-800 text-xs font-bold rounded-md hover:bg-amber-100"
                                            >
                                                -OUT
                                            </button>
                                            {item.category === 'Raw Material' && (
                                                <button
                                                    type="button"
                                                    onClick={() => onOpenCalc && onOpenCalc(item, item.groupObj)}
                                                    className="flex items-center gap-1 px-2.5 py-1 bg-amber-50 text-amber-700 text-xs font-semibold rounded-md hover:bg-amber-100"
                                                >
                                                    <Scale className="w-3.5 h-3.5" /> Calc
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => handleStartEditFlatItem(item)}
                                                className="flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-600 text-xs font-semibold rounded-md hover:bg-blue-100"
                                            >
                                                <Edit2 className="w-3.5 h-3.5" /> Edit
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteFlatItem(item)}
                                                className="flex items-center gap-1 px-2.5 py-1 bg-red-50 text-red-600 text-xs font-semibold rounded-md hover:bg-red-100"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" /> Delete
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                            {filteredFlatItems.length === 0 && (
                                <div className="p-8 text-center text-xs text-slate-400">
                                    No inventory items match the selected filter.
                                </div>
                            )}
                        </div>

                        {/* Spreadsheet Table — Desktop View */}
                        <div className="hidden xl:block overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-black text-slate-700 uppercase tracking-wide">
                                    <th className="py-2 px-1.5 w-8 text-center whitespace-nowrap">#</th>
                                    <th className="py-2 px-2 min-w-[140px]">Particulars</th>
                                    <th className="py-2 px-1.5 whitespace-nowrap">Loc / M/C</th>
                                    <th className="py-2 px-1.5 whitespace-nowrap">Category</th>
                                    <th className="py-2 px-1.5 text-center whitespace-nowrap">Stock</th>
                                    <th className="py-2 px-1.5 text-right whitespace-nowrap">Rate (₹)</th>
                                    <th className="py-2 px-1.5 text-right whitespace-nowrap">Total (₹)</th>
                                    <th className="py-2 px-1.5 text-center whitespace-nowrap">Wt (KG)</th>
                                    <th className="py-2 px-1.5 text-center whitespace-nowrap">Status</th>
                                    <th className="py-2 px-1.5 text-center whitespace-nowrap">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {filteredFlatItems.map((item, idx) => {
                                    const stock = Number(item.stock || 0);
                                    const rate = Number(item.unitCost || 0);
                                    const total = Number((stock * rate).toFixed(2));
                                    const minQty = Number(item.minStockQty ?? 50);
                                    const isOutOfStock = stock <= 0;
                                    const isLow = stock > 0 && stock <= minQty;

                                    return (
                                        <tr key={item._id || idx} className="hover:bg-slate-50 transition-colors">
                                            <td className="py-2 px-1.5 text-center text-xs font-bold text-slate-400">
                                                {idx + 1}
                                            </td>
                                            <td className="py-2 px-2 max-w-[200px]">
                                                <div className="text-xs font-bold text-slate-900 truncate" title={item.name}>{item.name}</div>
                                                <div className="text-[10px] text-slate-400 font-mono truncate">
                                                    {item.itemCode} • {item.groupName}
                                                    {Number(item.fitCapacity) > 0 && (
                                                        <span className="ml-1 px-1 py-0.5 bg-amber-100 text-amber-800 rounded font-sans font-bold text-[9px]">
                                                            {item.packType === 'carton' ? `${item.fitCapacity} Box/Ctn` : `${item.fitCapacity} Set/Box`}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="py-2 px-1.5 text-[11px] whitespace-nowrap">
                                                {(item.wh || item.side || item.row || item.mc) ? (
                                                    <div className="space-y-0.5">
                                                        {(item.wh || item.side || item.row) && (
                                                            <div className="font-bold text-slate-700">
                                                                {[item.wh && `WH:${item.wh}`, item.side && `${item.side}`, item.row && `R:${item.row}`].filter(Boolean).join('•')}
                                                            </div>
                                                        )}
                                                        {item.mc && <div className="text-[10px] text-slate-400">M/C: {item.mc}</div>}
                                                    </div>
                                                ) : (
                                                    <span className="text-slate-300">-</span>
                                                )}
                                            </td>
                                            <td className="py-2 px-1.5 whitespace-nowrap">
                                                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold uppercase whitespace-nowrap inline-block ${
                                                    CATEGORY_BADGE_STYLES[item.category] || 'bg-slate-100 text-slate-600'
                                                }`}>
                                                    {item.category}
                                                </span>
                                            </td>
                                            <td className="py-2 px-1.5 text-center whitespace-nowrap">
                                                <span className="text-xs font-black text-slate-800">
                                                    {stock.toLocaleString('en-IN')}
                                                </span>
                                                <span className="text-[10px] text-slate-400 font-normal ml-0.5">{item.uom || 'Pcs'}</span>
                                            </td>
                                            <td className="py-2 px-1.5 text-right text-xs font-semibold text-slate-700 whitespace-nowrap">
                                                ₹{rate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                            </td>
                                            <td className="py-2 px-1.5 text-right text-xs font-black text-indigo-700 whitespace-nowrap">
                                                ₹{total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                            </td>
                                            <td className="py-2 px-1.5 text-center text-[11px] whitespace-nowrap">
                                                {(() => {
                                                    const perPcWt = Number(item.weightPer1000 || 0);
                                                    const totWt = Number(item.totalWeightKg) > 0
                                                        ? Number(item.totalWeightKg)
                                                        : (perPcWt > 0 && stock > 0 ? Number((stock * perPcWt).toFixed(3)) : 0);
                                                    if (totWt > 0) {
                                                        return (
                                                            <div>
                                                                <span className="font-bold text-amber-800">{totWt} KG</span>
                                                                {perPcWt > 0 && (
                                                                    <div className="text-[9px] text-slate-400 font-medium">{perPcWt} kg/pc</div>
                                                                )}
                                                            </div>
                                                        );
                                                    }
                                                    if (perPcWt > 0) {
                                                        return <span className="text-slate-500 font-medium">{perPcWt} kg/pc</span>;
                                                    }
                                                    return <span className="text-slate-300 font-mono">-</span>;
                                                })()}
                                            </td>
                                            <td className="py-2 px-1.5 text-center whitespace-nowrap">
                                                {isOutOfStock ? (
                                                    <span className="px-1.5 py-0.5 bg-red-100 text-red-700 text-[10px] font-black rounded-full whitespace-nowrap inline-block">
                                                        Out of Stock
                                                    </span>
                                                ) : isLow ? (
                                                    <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-black rounded-full whitespace-nowrap inline-block">
                                                        Low Stock
                                                    </span>
                                                ) : (
                                                    <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-black rounded-full whitespace-nowrap inline-block">
                                                        In Stock
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-2 px-1.5 text-center whitespace-nowrap">
                                                <div className="flex items-center justify-center gap-0.5 whitespace-nowrap shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const q = window.prompt(`Add IN QTY for ${item.name}:`, '10');
                                                            if (q && Number(q) > 0) handleQuickStockMove(item, Number(q));
                                                        }}
                                                        className="px-1.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-black rounded whitespace-nowrap shrink-0 cursor-pointer"
                                                        title="Stock IN (+)"
                                                    >
                                                        +IN
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const q = window.prompt(`Deduct OUT QTY for ${item.name}:`, '10');
                                                            if (q && Number(q) > 0) handleQuickStockMove(item, -Number(q));
                                                        }}
                                                        className="px-1.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[10px] font-black rounded whitespace-nowrap shrink-0 cursor-pointer"
                                                        title="Stock OUT (-)"
                                                    >
                                                        -OUT
                                                    </button>
                                                    {item.category === 'Raw Material' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => onOpenCalc && onOpenCalc(item, item.groupObj)}
                                                            className="p-1 hover:bg-amber-100 text-amber-700 rounded transition-colors cursor-pointer"
                                                            title="Weight ⇄ Pieces Calculator (Raw Material)"
                                                        >
                                                            <Scale className="w-3.5 h-3.5" />
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleStartEditFlatItem(item)}
                                                        className="p-1 hover:bg-blue-100 text-blue-600 rounded transition-colors cursor-pointer"
                                                        title="Edit Item"
                                                    >
                                                        <Edit2 className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteFlatItem(item)}
                                                        className="p-1 hover:bg-red-100 text-red-600 rounded transition-colors cursor-pointer"
                                                        title="Delete Item"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                                {filteredFlatItems.length === 0 && (
                                    <tr>
                                        <td colSpan="10" className="p-8 text-center text-slate-400">
                                            No inventory items match the selected filter. Use the bar above to add an item directly!
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                            {filteredFlatItems.length > 0 && (
                                <tfoot>
                                    <tr className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-800 text-xs">
                                        <td colSpan="4" className="p-3 uppercase">Total Valuation Summary:</td>
                                        <td className="p-3 text-center text-sm font-black text-slate-900">
                                            {filteredFlatItems.reduce((sum, i) => sum + Number(i.stock || 0), 0).toLocaleString('en-IN')} Pcs
                                        </td>
                                        <td className="p-3 text-right">-</td>
                                        <td className="p-3 text-right text-sm font-black text-indigo-700">
                                            ₹{filteredFlatItems.reduce((sum, i) => sum + (Number(i.stock || 0) * Number(i.unitCost || 0)), 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                        </td>
                                        <td className="p-3 text-center text-amber-800">
                                            {filteredFlatItems.reduce((sum, i) => sum + Number(i.totalWeightKg || 0), 0).toFixed(2)} KG
                                        </td>
                                        <td colSpan="2" className="p-3 text-center text-slate-400">Excel Mode</td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                        </div>
                    </div>
                </div>
            )}

            {/* Groups Grid (When viewMode === 'groups') */}
            {inventoryTab !== 'stock_ledger' && viewMode === 'groups' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredGroups.map(group => {
                    const itemsToCount = group.displaySubItems || group.subItems || [];
                    const groupValue =
                        itemsToCount.reduce(
                            (total, item) => total + Number(item.stock || 0) * Number(item.unitCost || 0),
                            0
                        ) || 0;
                    const reservedInGroup = itemsToCount.reduce(
                        (sum, item) => sum + Number(item.reservedInProcess || 0),
                        0
                    );

                    return (
                        <div
                            key={group._id}
                            onClick={() => onNavigate('detail', group)}
                            className="bg-white p-5 rounded-xl shadow-sm border border-slate-200 cursor-pointer hover:shadow-md hover:border-indigo-300 transition-all group"
                        >
                            <div className="flex justify-between items-start mb-4">
                                <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                                    <Package className="w-5 h-5" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                    {reservedInGroup > 0 && (
                                        <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-bold rounded-full">
                                            🟡 {reservedInGroup} In Process
                                        </span>
                                    )}
                                    <span className="px-2 py-1 bg-slate-100 text-slate-600 text-xs font-bold rounded uppercase tracking-wider">
                                        {group.groupId}
                                    </span>
                                </div>
                            </div>
                            <h3 className="font-bold text-slate-800 text-lg mb-1 truncate">
                                {group.groupName}
                            </h3>
                            <p className="text-sm text-slate-500 mb-4">
                                {itemsToCount.length} Item(s) in this view
                            </p>
                            <div className="pt-4 border-t border-slate-100 flex justify-between items-center">
                                <span className="text-xs text-slate-400 font-medium uppercase tracking-wider">
                                    Valuation
                                </span>
                                <span className="text-sm font-bold text-indigo-600 flex items-center">
                                    <IndianRupee className="w-3 h-3 mr-0.5" />
                                    {groupValue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                </span>
                            </div>
                        </div>
                    );
                })}
                {filteredGroups.length === 0 && (
                    <div className="col-span-full bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-400">
                        No inventory groups match this tab or search filter.
                    </div>
                )}
            </div>
            )}

            </div>

            {/* Print-Only Master Inventory Register */}
            <div className="print-only p-4">
                <div className="flex justify-between items-start border-b-2 border-slate-800 pb-3 mb-4">
                    <div>
                        <h1 className="text-xl font-black text-slate-900">Rudra Enterprise — Master Inventory Register</h1>
                        <p className="text-xs text-slate-600">
                            View: {viewMode.toUpperCase()} ({inventoryTab.toUpperCase()}) • Printed on {new Date().toLocaleString('en-IN')}
                        </p>
                    </div>
                    <div className="text-xs font-bold text-slate-800">Total Items: {printableInventoryItems.length}</div>
                </div>
                <table className="w-full text-left border-collapse text-[10px]">
                    <thead>
                        <tr className="bg-slate-100 font-bold uppercase text-slate-700">
                            <th className="p-1.5 border border-slate-300">#</th>
                            <th className="p-1.5 border border-slate-300">Item Code</th>
                            <th className="p-1.5 border border-slate-300">Particulars / Name</th>
                            <th className="p-1.5 border border-slate-300">Group</th>
                            <th className="p-1.5 border border-slate-300">Category</th>
                            <th className="p-1.5 border border-slate-300 text-right">Wt/Pc (KG)</th>
                            <th className="p-1.5 border border-slate-300 text-right">Stock</th>
                            <th className="p-1.5 border border-slate-300 text-right">Unit Cost (₹)</th>
                            <th className="p-1.5 border border-slate-300 text-right">Valuation (₹)</th>
                        </tr>
                    </thead>
                    <tbody>
                        {printableInventoryItems.map((item, idx) => {
                            const stk = Number(item.stock || 0);
                            const cst = Number(item.unitCost || 0);
                            return (
                                <tr key={item._id || `${item.itemCode}-${idx}`}>
                                    <td className="p-1.5 border border-slate-300">{idx + 1}</td>
                                    <td className="p-1.5 border border-slate-300 font-bold">{item.itemCode || '-'}</td>
                                    <td className="p-1.5 border border-slate-300 font-semibold">{item.name}</td>
                                    <td className="p-1.5 border border-slate-300">{item.groupName || '-'}</td>
                                    <td className="p-1.5 border border-slate-300">{item.category || '-'}</td>
                                    <td className="p-1.5 border border-slate-300 text-right">{Number(item.weightPer1000 || 0)}</td>
                                    <td className="p-1.5 border border-slate-300 text-right font-bold">{stk} {item.uom || 'Pcs'}</td>
                                    <td className="p-1.5 border border-slate-300 text-right">₹{cst}</td>
                                    <td className="p-1.5 border border-slate-300 text-right font-bold">₹{(stk * cst).toLocaleString('en-IN')}</td>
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
// 2. DETAIL VIEW (Shows Physical Stock, Reserved In Process & Net Available)
// ==========================================
function InventoryDetail({ group, taxonomy, onNavigate, onDelete, onOpenCalc, onOpenItemModal }) {
    const saveMutation = useSaveInventory();
    const { showConfirm, showToast } = useFeedback();

    if (!group) return null;

    const handleDeleteSubItem = async (item) => {
        const isConfirmed = await showConfirm({
            title: 'Remove Item from Group',
            message: `Remove "${item.name}" (${item.itemCode || '-'}) from "${group.groupName}"?`,
            type: 'danger',
            confirmText: 'Remove'
        });
        if (!isConfirmed) return;
        const targetId = String(item._id || item.id || '');
        const remaining = (group.subItems || []).filter((si) => {
            const siId = String(si._id || si.id || '');
            if (targetId && siId) return siId !== targetId;
            return si.itemCode !== item.itemCode || si.name !== item.name;
        });
        try {
            const saved = await saveMutation.mutateAsync({ ...group, subItems: remaining });
            onNavigate('detail', saved || { ...group, subItems: remaining });
            showToast(`Removed "${item.name}" from group`, 'success');
        } catch (err) {
            showToast(err.message || 'Failed to remove item', 'error');
        }
    };

    const groupValue =
        group.subItems?.reduce(
            (total, item) => total + Number(item.stock || 0) * Number(item.unitCost || 0),
            0
        ) || 0;

    return (
        <div className="space-y-6 pb-16">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-white px-4 sm:px-6 py-3 sm:py-4 rounded-xl border border-slate-200 shadow-sm">
                <div className="flex items-center gap-2 sm:gap-3 text-sm min-w-0">
                    <button
                        onClick={() => onNavigate('list')}
                        className="text-slate-400 hover:text-slate-600 shrink-0"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <span
                        className="text-slate-400 cursor-pointer hover:text-slate-600 hidden sm:inline shrink-0"
                        onClick={() => onNavigate('list')}
                    >
                        Master Inventory
                    </span>
                    <span className="text-slate-300 hidden sm:inline">›</span>
                    <span className="font-bold text-slate-800 text-base sm:text-lg truncate">{group.groupName}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => onOpenCalc && onOpenCalc(null, group)}
                        className="flex items-center gap-1.5 px-3 py-2 bg-amber-500 hover:bg-amber-600 text-slate-900 text-sm font-bold rounded-lg shadow-sm transition-colors"
                        title="Calculate weight to pieces for items in this group"
                    >
                        <Scale className="w-4 h-4" /> ⚖️ Weight Calc
                    </button>
                    <PermissionGuard module="inventory" action={ACTIONS.EDIT}>
                        <button
                            onClick={() => onNavigate('form', group)}
                            className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-white text-sm font-medium rounded-lg hover:bg-slate-700 transition-colors"
                        >
                            <Edit2 className="w-4 h-4" /> Edit Group & Items
                        </button>
                    </PermissionGuard>
                    <PermissionGuard module="inventory" action={ACTIONS.DELETE}>
                        <button
                            onClick={() => onDelete(group._id, group.groupName)}
                            className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-600 text-sm font-medium rounded-lg hover:bg-red-100 transition-colors"
                        >
                            <Trash2 className="w-4 h-4" /> Delete
                        </button>
                    </PermissionGuard>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="col-span-1 bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-6 self-start">
                    <div className="w-16 h-16 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4">
                        <Package className="w-8 h-8" />
                    </div>
                    <InfoRow label="Group Name" value={group.groupName} />
                    <InfoRow label="Group ID Code" value={group.groupId} />
                    <InfoRow
                        label="Total Valuation"
                        value={`₹ ${groupValue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`}
                        isHighlight
                    />
                    <InfoRow label="Description" value={group.details} />
                </div>

                <div className="col-span-1 lg:col-span-2 bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-100 bg-slate-50 flex flex-wrap justify-between items-center gap-2">
                        <h2 className="text-sm font-bold text-slate-600 uppercase tracking-wider">
                            Inventory Items ({group.subItems?.length || 0})
                        </h2>
                        <PermissionGuard module="inventory" action={ACTIONS.EDIT}>
                            <button
                                type="button"
                                onClick={() => onOpenItemModal && onOpenItemModal('add', null, group)}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors"
                            >
                                <Plus className="w-3.5 h-3.5" /> Add Item to Group
                            </button>
                        </PermissionGuard>
                    </div>
                    {/* Mobile Cards View */}
                    <div className="block md:hidden divide-y divide-slate-100">
                        {group.subItems?.map((item) => {
                            const stock = Number(item.stock || 0);
                            const reserved = Number(item.reservedInProcess || 0);
                            const netAvailable = Math.max(0, stock - reserved);
                            const value = stock * Number(item.unitCost || 0);
                            return (
                                <div key={item._id || item.itemCode} className="p-3.5 space-y-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-indigo-600 text-xs">{item.itemCode || '-'}</span>
                                        <span className="px-2 py-0.5 bg-slate-100 text-slate-700 text-[10px] font-bold rounded-full uppercase">
                                            {item.category || 'Raw Material'}
                                        </span>
                                    </div>
                                    <div className="text-sm font-bold text-slate-800">{item.name}</div>
                                    <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-50">
                                        <span>Stock: <strong>{stock}</strong> | Net: <strong className="text-emerald-700">{netAvailable}</strong> {item.uom}</span>
                                        <span className="font-bold text-indigo-600">₹{value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                                    </div>
                                    <PermissionGuard module="inventory" action={ACTIONS.EDIT}>
                                        <div className="flex justify-end gap-2 pt-1.5 border-t border-slate-50">
                                            <button
                                                type="button"
                                                onClick={() => onOpenItemModal && onOpenItemModal('edit', item, group)}
                                                className="px-2.5 py-1 text-xs font-bold text-blue-600 bg-blue-50 rounded-md hover:bg-blue-100 flex items-center gap-1"
                                            >
                                                <Edit2 className="w-3 h-3" /> Edit / Move
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteSubItem(item)}
                                                className="px-2.5 py-1 text-xs font-bold text-red-600 bg-red-50 rounded-md hover:bg-red-100 flex items-center gap-1"
                                            >
                                                <Trash2 className="w-3 h-3" /> Remove
                                            </button>
                                        </div>
                                    </PermissionGuard>
                                </div>
                            );
                        })}
                    </div>
                    <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-white border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                                    <th className="p-4">SKU / Code</th>
                                    <th className="p-4">Item Details</th>
                                    <th className="p-4 text-center">Store / Category</th>
                                    <th className="p-4 text-right">Unit Cost</th>
                                    <th className="p-4 text-right">Physical Stock</th>
                                    <th className="p-4 text-right">Net Available</th>
                                    <th className="p-4 text-right">Total Value</th>
                                    <th className="p-4 text-center">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {group.subItems?.map((item) => {
                                    const stock = Number(item.stock || 0);
                                    const reserved = Number(item.reservedInProcess || 0);
                                    const netAvailable = Math.max(0, stock - reserved);
                                    const value = stock * Number(item.unitCost || 0);
                                    const badgeStyle =
                                        CATEGORY_BADGE_STYLES[item.category] ||
                                        'bg-slate-100 text-slate-700';
                                    const storeType =
                                        item.inventoryType ||
                                        taxonomy?.categories?.find((c) => c.name === item.category)?.storeKey ||
                                        (AFTERMARKET_CATEGORIES.includes(item.category) ? 'aftermarket' : 'process');
                                    const storeLabel =
                                        taxonomy?.stores?.find((s) => s.key === storeType)?.label ||
                                        (storeType === 'aftermarket' ? 'After-Market' : 'Process Store');

                                    return (
                                        <tr key={item._id || item.itemCode} className="hover:bg-slate-50">
                                            <td className="p-4 font-bold text-indigo-600 text-sm">
                                                {item.itemCode || '-'}
                                            </td>
                                            <td className="p-4">
                                                <div className="text-sm font-bold text-slate-800">
                                                    {item.name}
                                                </div>
                                                {item.details && (
                                                    <div className="text-xs text-slate-500">
                                                        {item.details}
                                                    </div>
                                                )}
                                                {reserved > 0 && (
                                                    <span className="mt-1 inline-block px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-bold rounded-full">
                                                        🟡 {reserved} {item.uom} Used in Active Process (Pending Dispatch)
                                                    </span>
                                                )}
                                            </td>
                                            <td className="p-4 text-center">
                                                <span
                                                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${badgeStyle}`}
                                                >
                                                    {item.category || 'Raw Material'}
                                                </span>
                                                <span className="block text-[10px] text-slate-400 font-semibold uppercase mt-1">
                                                    {storeType === 'aftermarket' ? '🛒' : '🏭'} {storeLabel}
                                                </span>
                                            </td>
                                            <td className="p-4 text-sm font-semibold text-slate-600 text-right">
                                                ₹{Number(item.unitCost || 0).toLocaleString('en-IN')}
                                            </td>
                                            <td className="p-4 text-sm font-bold text-slate-800 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <span>{stock} <span className="text-xs text-slate-400 font-medium">{item.uom}</span></span>
                                                    <button
                                                        type="button"
                                                        onClick={() => onOpenCalc && onOpenCalc(item, group)}
                                                        className="p-1 hover:bg-amber-100 text-amber-700 rounded transition-colors"
                                                        title="Calculate / Convert Weight & Pieces"
                                                    >
                                                        <Scale className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                                {(Number(item.totalWeightKg) > 0 || Number(item.weightPer1000) > 0) && (
                                                    <div className="text-[11px] text-blue-700 font-bold pt-0.5">
                                                        {Number(item.totalWeightKg) > 0 && <span>⚖️ {item.totalWeightKg} KG </span>}
                                                        {Number(item.weightPer1000) > 0 && (
                                                            <span className="text-[10px] text-slate-400 font-normal">
                                                                ({item.weightPer1000} kg/pc)
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="p-4 text-sm font-bold text-emerald-700 text-right">
                                                {netAvailable}{' '}
                                                <span className="text-xs text-slate-400 font-medium">
                                                    {item.uom}
                                                </span>
                                            </td>
                                            <td className="p-4 text-sm font-bold text-indigo-600 text-right">
                                                ₹{value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                            </td>
                                            <td className="p-4 text-center">
                                                <PermissionGuard module="inventory" action={ACTIONS.EDIT}>
                                                    <div className="inline-flex items-center gap-1">
                                                        <button
                                                            type="button"
                                                            onClick={() => onOpenItemModal && onOpenItemModal('edit', item, group)}
                                                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                                                            title="Edit / Move / Rename Group"
                                                        >
                                                            <Edit2 className="w-4 h-4" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteSubItem(item)}
                                                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                                                            title="Remove item from group"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                </PermissionGuard>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}

const InfoRow = ({ label, value, isHighlight }) => (
    <div className="flex flex-col gap-1.5 pb-4 border-b border-slate-50 last:border-0 last:pb-0">
        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">{label}</span>
        <span
            className={`text-sm ${isHighlight ? 'font-bold text-indigo-600 text-xl' : 'font-semibold text-slate-800'
                }`}
        >
            {value || '-'}
        </span>
    </div>
);

// ==========================================
// 3. FORM VIEW (Supports Process vs After-Market & Rejected Category)
// ==========================================
const INITIAL_SUB_ITEM = {
    itemCode: '',
    name: '',
    category: 'Raw Material',
    inventoryType: 'process',
    details: '',
    stock: '',
    reservedInProcess: 0,
    uom: 'Pcs',
    unitCost: '',
    salesRate: '',
    minStockQty: '',
    weightPer1000: '',
    totalWeightKg: ''
};

function InventoryForm({ group, taxonomy, onNavigate, onSave, isSaving, onOpenCalc, onOpenTaxonomy }) {
    const isEditing = !!group;
    const { showToast } = useFeedback();
    const availableStores = taxonomy?.stores?.length ? taxonomy.stores : DEFAULT_STORES;
    const availableCategories = taxonomy?.categories?.length ? taxonomy.categories : DEFAULT_CATEGORIES;

    const [formData, setFormData] = useState(() => {
        if (group) {
            return {
                ...group,
                subItems:
                    group.subItems?.length > 0
                        ? group.subItems
                        : [{ ...INITIAL_SUB_ITEM, id: generateId() }]
            };
        }
        return {
            _id: '',
            groupId: '',
            groupName: '',
            details: '',
            subItems: [{ ...INITIAL_SUB_ITEM, id: generateId() }]
        };
    });

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubItemChange = (id, field, value) => {
        setFormData(prev => ({
            ...prev,
            subItems: prev.subItems.map(item => {
                if (item._id !== id && item.id !== id) return item;
                const updated = {
                    ...item,
                    [field]: field === 'itemCode' ? value.toUpperCase() : value
                };
                // Auto-sync inventoryType when category changes
                if (field === 'category') {
                    const matchedCat = availableCategories.find((c) => c.name === value);
                    updated.inventoryType = matchedCat?.storeKey || (AFTERMARKET_CATEGORIES.includes(value) ? 'aftermarket' : 'process');
                }
                // Automatic per-piece weight (KG) to total weight & pieces conversion
                const perPcWt = Number(field === 'weightPer1000' ? value : (item.weightPer1000 || 0));
                if (field === 'totalWeightKg' && perPcWt > 0) {
                    const kg = Number(value);
                    updated.stock = Math.round(kg / perPcWt);
                } else if (field === 'stock' && perPcWt > 0) {
                    const pcs = Number(value);
                    updated.totalWeightKg = Number((pcs * perPcWt).toFixed(3));
                } else if (field === 'weightPer1000' && perPcWt > 0) {
                    if (Number(item.stock) > 0) {
                        updated.totalWeightKg = Number((Number(item.stock) * perPcWt).toFixed(3));
                    } else if (Number(item.totalWeightKg) > 0) {
                        updated.stock = Math.round(Number(item.totalWeightKg) / perPcWt);
                    }
                }
                return updated;
            })
        }));
    };

    const handleSubmit = () => {
        if (!formData.groupName?.trim()) {
            showToast('Group Name is required', 'warning');
            return;
        }

        const validSubItems = formData.subItems
            .filter((item) => item.itemCode?.trim() && item.name?.trim())
            .map((item) => ({
                ...item,
                stock: Number(item.stock) || 0,
                unitCost: Number(item.unitCost) || 0,
                salesRate: Number(item.salesRate) || 0,
                minStockQty: item.minStockQty === '' || item.minStockQty === undefined ? 0 : Number(item.minStockQty),
                weightPer1000: Number(item.weightPer1000) || 0,
                totalWeightKg: Number(item.totalWeightKg) || 0
            }));

        if (validSubItems.length === 0) {
            showToast('Please enter at least one item with an Item Code and Name', 'warning');
            return;
        }

        onSave({
            ...formData,
            subItems: validSubItems
        });
    };

    return (
        <div className="erp-form space-y-4 pb-12">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-white px-4 py-2.5 rounded-md border border-slate-300 shadow-2xs sticky top-1 z-10">
                <div className="flex items-center gap-2 sm:gap-3 text-sm min-w-0">
                    <button
                        onClick={() => onNavigate(isEditing ? 'detail' : 'list', group)}
                        className="text-slate-400 hover:text-slate-600 shrink-0"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <span className="text-slate-400 hidden sm:inline">Inventory</span>
                    <span className="text-slate-300 hidden sm:inline">›</span>
                    <span className="font-bold text-slate-800 text-base truncate">
                        {isEditing ? group.groupName : 'New Master Group'}
                    </span>
                </div>
                <div className="flex gap-2 sm:gap-3 w-full sm:w-auto">
                    <button
                        type="button"
                        onClick={() => onNavigate(isEditing ? 'detail' : 'list', group)}
                        className="flex-1 sm:flex-initial px-4 py-1.5 bg-white border border-slate-300 text-slate-700 text-sm font-semibold rounded-md hover:bg-slate-50"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={isSaving}
                        onClick={handleSubmit}
                        className="flex-1 sm:flex-initial px-4 py-1.5 bg-blue-600 text-white text-sm font-bold rounded-md hover:bg-blue-700 shadow-2xs flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                        {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                        Save Group
                    </button>
                </div>
            </div>

            <div className="bg-white rounded-md shadow-2xs border border-slate-300 p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormInput
                    label="Group Name (e.g., Brass Sub-Parts, Fasteners, Rejected Rework)"
                    name="groupName"
                    value={formData.groupName}
                    onChange={handleInputChange}
                    required
                />
                <FormInput
                    label="Group Code ID"
                    name="groupId"
                    value={formData.groupId}
                    onChange={handleInputChange}
                    placeholder="Auto-generated if blank"
                />
                <div className="md:col-span-2">
                    <label className="text-sm font-bold text-slate-600 block mb-2">Description</label>
                    <input
                        type="text"
                        name="details"
                        value={formData.details || ''}
                        onChange={handleInputChange}
                        className="w-full px-4 py-3 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-100 bg-slate-50 flex flex-wrap justify-between items-center gap-2">
                    <h2 className="text-sm font-bold text-slate-600 uppercase tracking-wider">
                        Item Master Data
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                        {onOpenTaxonomy && (
                            <button
                                type="button"
                                onClick={onOpenTaxonomy}
                                className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
                            >
                                <Edit2 className="w-3.5 h-3.5 text-indigo-600" /> Manage Categories & Stores
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() =>
                                setFormData(p => ({
                                    ...p,
                                    subItems: [...p.subItems, { ...INITIAL_SUB_ITEM, id: generateId() }]
                                }))
                            }
                            className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
                        >
                            <Plus className="w-4 h-4" /> Add Item
                        </button>
                    </div>
                </div>
                <div className="p-4 sm:p-5 space-y-4 bg-slate-50/40">
                    {formData.subItems.map((item, idx) => {
                        const rowId = item._id || item.id;
                        const matchedCat = availableCategories.find((c) => c.name === item.category);
                        const invType =
                            item.inventoryType ||
                            matchedCat?.storeKey ||
                            (AFTERMARKET_CATEGORIES.includes(item.category) ? 'aftermarket' : 'process');
                        const hasSelectedCat = availableCategories.some((c) => c.name === (item.category || 'Raw Material'));
                        const hasSelectedStore = availableStores.some((s) => s.key === invType);
                        const itemTotalCost = Number(item.stock || 0) * Number(item.unitCost || 0);

                        return (
                            <div
                                key={rowId}
                                className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-4"
                            >
                                {/* Item Card Header */}
                                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                                    <div className="flex items-center gap-2">
                                        <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 text-xs font-black rounded-md">
                                            Item #{idx + 1}
                                        </span>
                                        {item.itemCode && (
                                            <span className="text-xs font-mono font-bold text-slate-500">
                                                {item.itemCode}
                                            </span>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setFormData(p => ({
                                                ...p,
                                                subItems: p.subItems.filter(
                                                    i => i._id !== rowId && i.id !== rowId
                                                )
                                            }))
                                        }
                                        disabled={formData.subItems.length === 1}
                                        className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40 transition-colors"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" /> Remove
                                    </button>
                                </div>

                                {/* Row 1: Identity & Classification */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-12 gap-3">
                                    <div className="xl:col-span-2">
                                        <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                                            Item Code (SKU) *
                                        </label>
                                        <input
                                            type="text"
                                            value={item.itemCode || ''}
                                            onChange={(e) =>
                                                handleSubItemChange(rowId, 'itemCode', e.target.value)
                                            }
                                            placeholder="e.g. R-001"
                                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 uppercase font-bold text-indigo-700"
                                        />
                                    </div>

                                    <div className="xl:col-span-3">
                                        <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                                            Item Name *
                                        </label>
                                        <input
                                            type="text"
                                            value={item.name || ''}
                                            onChange={(e) =>
                                                handleSubItemChange(rowId, 'name', e.target.value)
                                            }
                                            placeholder="e.g. Round Dabi / Grub Screw"
                                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 font-semibold"
                                        />
                                    </div>

                                    <div className="xl:col-span-2">
                                        <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                                            Specs / Dimensions
                                        </label>
                                        <input
                                            type="text"
                                            value={item.details || ''}
                                            onChange={(e) =>
                                                handleSubItemChange(rowId, 'details', e.target.value)
                                            }
                                            placeholder="Specs/Dimensions"
                                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500"
                                        />
                                    </div>

                                    <div className="xl:col-span-2">
                                        <div className="flex items-center justify-between mb-1">
                                            <label className="text-[11px] font-bold text-slate-500 uppercase">
                                                Category
                                            </label>
                                            {onOpenTaxonomy && (
                                                <button
                                                    type="button"
                                                    onClick={onOpenTaxonomy}
                                                    className="text-[10px] font-bold text-indigo-600 hover:underline"
                                                >
                                                    + / Edit
                                                </button>
                                            )}
                                        </div>
                                        <select
                                            value={item.category || 'Raw Material'}
                                            onChange={(e) =>
                                                handleSubItemChange(rowId, 'category', e.target.value)
                                            }
                                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none bg-white font-medium"
                                        >
                                            {availableStores.map((st) => {
                                                const stCats = availableCategories.filter((c) => (c.storeKey || 'process') === st.key);
                                                if (stCats.length === 0) return null;
                                                return (
                                                    <optgroup key={st.key} label={st.label}>
                                                        {stCats.map((c) => (
                                                            <option key={c.name} value={c.name}>
                                                                {c.name}
                                                            </option>
                                                        ))}
                                                    </optgroup>
                                                );
                                            })}
                                            {!hasSelectedCat && item.category && (
                                                <option value={item.category}>{item.category}</option>
                                            )}
                                        </select>
                                    </div>

                                    <div className="xl:col-span-2">
                                        <div className="flex items-center justify-between mb-1">
                                            <label className="text-[11px] font-bold text-slate-500 uppercase">
                                                Store
                                            </label>
                                            {onOpenTaxonomy && (
                                                <button
                                                    type="button"
                                                    onClick={onOpenTaxonomy}
                                                    className="text-[10px] font-bold text-indigo-600 hover:underline"
                                                >
                                                    + / Edit
                                                </button>
                                            )}
                                        </div>
                                        <select
                                            value={invType}
                                            onChange={(e) =>
                                                handleSubItemChange(rowId, 'inventoryType', e.target.value)
                                            }
                                            className={`w-full px-3 py-2 text-xs border rounded-lg outline-none font-bold uppercase ${invType === 'aftermarket'
                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                    : 'bg-blue-50 text-blue-700 border-blue-200'
                                                }`}
                                        >
                                            {availableStores.map((st) => (
                                                <option key={st.key} value={st.key}>
                                                    {st.key === 'aftermarket' ? '🛒' : '🏭'} {st.label}
                                                </option>
                                            ))}
                                            {!hasSelectedStore && invType && (
                                                <option value={invType}>{invType}</option>
                                            )}
                                        </select>
                                    </div>

                                    <div className="xl:col-span-1">
                                        <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                                            UOM
                                        </label>
                                        <select
                                            value={item.uom || 'Pcs'}
                                            onChange={(e) =>
                                                handleSubItemChange(rowId, 'uom', e.target.value)
                                            }
                                            className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg outline-none bg-white font-medium"
                                        >
                                            <option value="Pcs">Pcs</option>
                                            <option value="Kg">Kg</option>
                                            <option value="Set">Set</option>
                                            <option value="Box">Box</option>
                                            <option value="Mtrs">Mtrs</option>
                                            <option value="Ltrs">Ltrs</option>
                                        </select>
                                    </div>
                                </div>

                                {/* Row 2: Weight, Stock, Cost & Warehouse Location */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
                                    <div className="xl:col-span-2 bg-amber-50/40 p-2.5 rounded-lg border border-amber-200/70">
                                        <label className="text-[10px] font-bold text-amber-900 uppercase flex items-center gap-1 mb-1">
                                            <Scale className="w-3 h-3 text-amber-600" />
                                            Weight / Pc (KG)
                                        </label>
                                        <input
                                            type="number"
                                            step="0.001"
                                            min="0"
                                            value={nz(item.weightPer1000)}
                                            onChange={(e) =>
                                                handleSubItemChange(rowId, 'weightPer1000', e.target.value === '' ? '' : Number(e.target.value))
                                            }
                                            placeholder="e.g. 0.25"
                                            className="w-full px-2.5 py-1.5 text-sm border border-amber-200 rounded-md outline-none focus:ring-1 focus:ring-amber-500 font-semibold bg-white"
                                        />
                                        {Number(item.weightPer1000) > 0 && (
                                            <div className="text-[10px] text-amber-700 font-medium mt-1">
                                                = {(Number(item.weightPer1000) * 1000).toFixed(1)} g / pc
                                            </div>
                                        )}
                                    </div>

                                    <div className="xl:col-span-2 bg-amber-50/40 p-2.5 rounded-lg border border-amber-200/70">
                                        <div className="flex items-center justify-between mb-1">
                                            <label className="text-[10px] font-bold text-amber-900 uppercase">
                                                Total Wt (KG)
                                            </label>
                                            <span className="text-[10px] text-amber-600 font-semibold">Auto ⇄</span>
                                        </div>
                                        <div className="relative flex items-center">
                                            <input
                                                type="number"
                                                step="0.001"
                                                min="0"
                                                value={nz(item.totalWeightKg)}
                                                onChange={(e) =>
                                                    handleSubItemChange(rowId, 'totalWeightKg', e.target.value === '' ? '' : Number(e.target.value))
                                                }
                                                placeholder="Total KG"
                                                className="w-full pl-2.5 pr-8 py-1.5 text-sm border border-amber-200 rounded-md outline-none focus:ring-1 focus:ring-amber-500 font-bold text-amber-900 bg-white"
                                            />
                                            {onOpenCalc && (
                                                <button
                                                    type="button"
                                                    title="Open Weight ⇄ Pieces Calculator"
                                                    onClick={() =>
                                                        onOpenCalc(item, formData, (calcStock, wt1k, totKg) => {
                                                            handleSubItemChange(rowId, 'weightPer1000', wt1k);
                                                            handleSubItemChange(rowId, 'totalWeightKg', totKg);
                                                            handleSubItemChange(rowId, 'stock', calcStock);
                                                        })
                                                    }
                                                    className="absolute right-1 p-1 text-amber-600 hover:text-amber-800 hover:bg-amber-100 rounded transition-colors"
                                                >
                                                    <Calculator className="w-3.5 h-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="xl:col-span-2 p-2.5 rounded-lg border border-indigo-100 bg-indigo-50/30">
                                        <label className="text-[10px] font-bold text-indigo-800 uppercase block mb-1">
                                            Stock ({item.uom || 'Pcs'})
                                        </label>
                                        <input
                                            type="number"
                                            value={nz(item.stock)}
                                            onChange={(e) =>
                                                handleSubItemChange(rowId, 'stock', e.target.value === '' ? '' : Number(e.target.value))
                                            }
                                            className="w-full px-2.5 py-1.5 text-sm border border-indigo-200 rounded-md outline-none focus:ring-1 focus:ring-indigo-500 font-black text-indigo-700 bg-white"
                                        />
                                    </div>

                                    <div className="xl:col-span-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1.5">
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-600 uppercase block mb-0.5">
                                                Pur. Rate (₹)
                                            </label>
                                            <input
                                                type="number"
                                                step="0.01"
                                                value={nz(item.unitCost)}
                                                onChange={(e) =>
                                                    handleSubItemChange(rowId, 'unitCost', e.target.value === '' ? '' : Number(e.target.value))
                                                }
                                                className="w-full px-2 py-1 text-xs border border-slate-200 rounded-md outline-none focus:ring-1 focus:ring-indigo-500 font-bold text-slate-700 bg-white"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-emerald-700 uppercase block mb-0.5">
                                                Sales Rate (₹)
                                            </label>
                                            <input
                                                type="number"
                                                step="0.01"
                                                value={nz(item.salesRate)}
                                                onChange={(e) =>
                                                    handleSubItemChange(rowId, 'salesRate', e.target.value === '' ? '' : Number(e.target.value))
                                                }
                                                className="w-full px-2 py-1 text-xs border border-emerald-200 rounded-md outline-none focus:ring-1 focus:ring-emerald-500 font-bold text-emerald-700 bg-white"
                                            />
                                        </div>
                                        {itemTotalCost > 0 && (
                                            <div className="text-[10px] text-indigo-600 font-bold">
                                                Total: ₹{itemTotalCost.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                            </div>
                                        )}
                                    </div>

                                    <div className="col-span-2 sm:col-span-4 xl:col-span-4 grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/50">
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">WH</label>
                                            <input
                                                type="text"
                                                value={item.wh || ''}
                                                onChange={(e) => handleSubItemChange(rowId, 'wh', e.target.value)}
                                                placeholder="302"
                                                className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md bg-white font-semibold"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Side</label>
                                            <input
                                                type="text"
                                                value={item.side || ''}
                                                onChange={(e) => handleSubItemChange(rowId, 'side', e.target.value.toUpperCase())}
                                                placeholder="A"
                                                className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md bg-white font-semibold uppercase"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Row</label>
                                            <input
                                                type="text"
                                                value={item.row || ''}
                                                onChange={(e) => handleSubItemChange(rowId, 'row', e.target.value)}
                                                placeholder="1"
                                                className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md bg-white font-semibold"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Min Qty</label>
                                            <input
                                                type="number"
                                                min="0"
                                                value={nz(item.minStockQty)}
                                                onChange={(e) => handleSubItemChange(rowId, 'minStockQty', e.target.value === '' ? '' : Number(e.target.value))}
                                                className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md bg-white font-bold"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

const FormInput = ({ label, name, type = 'text', value, onChange, placeholder, required }) => (
    <div>
        <label className="text-sm font-bold text-slate-600 block mb-2">
            {label} {required && <span className="text-red-500">*</span>}
        </label>
        <input
            type={type}
            name={name}
            value={value || ''}
            onChange={onChange}
            placeholder={placeholder}
            required={required}
            className="w-full px-4 py-3 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
        />
    </div>
);

// ==========================================
// 4. ADVANCED WEIGHT ⇄ PIECES CONVERSION & BATCH ALLOCATOR (MODAL)
// ==========================================
const DEFAULT_HARDWARE_PRESETS = [
    { id: '1', label: 'Brass Handle', wt1k: 0.25, desc: '0.25 kg / pc' },
    { id: '2', label: 'Zinc Handle', wt1k: 0.12, desc: '0.12 kg / pc' },
    { id: '3', label: 'Brass Stud / Bush', wt1k: 0.018, desc: '0.018 kg / pc' },
    { id: '4', label: '4mm Machine Screw', wt1k: 0.0025, desc: '0.0025 kg / pc' },
    { id: '5', label: 'Casting Blank', wt1k: 0.045, desc: '0.045 kg / pc' },
    { id: '6', label: 'Scrap Runner / Ingot', wt1k: 0.06, desc: '0.06 kg / pc' },
];

function InventoryWeightCalculatorModal({
    isOpen,
    onClose,
    initialItem = null,
    initialGroup = null,
    onRowApply = null,
    groups = [],
    onSaveItemWeight = null,
    showToast = () => {}
}) {
    // 2 Clean Modes: 'kg_to_pcs' (Total KG -> Pieces) and 'pcs_to_kg' (Pieces -> Total KG)
    const [mode, setMode] = useState('kg_to_pcs');
    const [selectedGroupId, setSelectedGroupId] = useState(initialGroup?._id || initialGroup?.groupId || '');
    const [selectedItemId, setSelectedItemId] = useState(initialItem?._id || initialItem?.id || '');

    const currentGroup = groups.find(g => g._id === selectedGroupId || g.groupId === selectedGroupId) || initialGroup;
    const currentItem = currentGroup?.subItems?.find(i => (i._id || i.id) === selectedItemId || i.itemCode === selectedItemId) || initialItem;

    // Filter Raw Material items ONLY (user constraint: weight only for raw materials)
    const rawMaterialItems = (currentGroup?.subItems || []).filter(i => i.category === 'Raw Material');

    // --- 1. PRESETS MANAGEMENT (Stored in localStorage, full Add/Edit/Delete) ---
    const [presets, setPresets] = useState(() => {
        try {
            const saved = localStorage.getItem('rudra_weight_presets');
            if (saved) return JSON.parse(saved);
        } catch { /* ignore */ }
        return DEFAULT_HARDWARE_PRESETS;
    });

    const [showPresetManager, setShowPresetManager] = useState(false);
    const [editingPresetId, setEditingPresetId] = useState(null);
    const [presetForm, setPresetForm] = useState({ label: '', wt1k: '', desc: '' });

    const savePresetsToStorage = (updated) => {
        setPresets(updated);
        try {
            localStorage.setItem('rudra_weight_presets', JSON.stringify(updated));
        } catch { /* ignore */ }
    };

    const handleSavePreset = (e) => {
        e?.preventDefault();
        if (!presetForm.label.trim() || !presetForm.wt1k) {
            showToast('Preset name and 1,000 Pcs Weight are required', 'warning');
            return;
        }
        const numWt = Number(presetForm.wt1k);
        if (numWt <= 0) {
            showToast('Weight must be greater than 0', 'warning');
            return;
        }

        if (editingPresetId) {
            const updated = presets.map(p =>
                p.id === editingPresetId
                    ? { ...p, label: presetForm.label.trim(), wt1k: numWt, desc: presetForm.desc.trim() || `${numWt}g / pc` }
                    : p
            );
            savePresetsToStorage(updated);
            showToast(`Updated preset "${presetForm.label}"`, 'success');
        } else {
            const newP = {
                id: Math.random().toString(36).substring(2, 9),
                label: presetForm.label.trim(),
                wt1k: numWt,
                desc: presetForm.desc.trim() || `${numWt}g / pc`
            };
            savePresetsToStorage([...presets, newP]);
            showToast(`Added new preset "${newP.label}"`, 'success');
        }

        setEditingPresetId(null);
        setPresetForm({ label: '', wt1k: '', desc: '' });
    };

    const handleDeletePreset = (id, label) => {
        const updated = presets.filter(p => p.id !== id);
        savePresetsToStorage(updated);
        showToast(`Deleted preset "${label}"`, 'info');
    };

    // --- 2. WEIGHT CONVERSION STATE ---
    const [weightPer1000, setWeightPer1000] = useState(() => {
        if (initialItem?.weightPer1000 > 0) return initialItem.weightPer1000;
        return 0.25;
    });

    const [totalWeightKg, setTotalWeightKg] = useState(() => {
        if (initialItem?.totalWeightKg > 0) return initialItem.totalWeightKg;
        if (initialItem?.stock > 0 && initialItem?.weightPer1000 > 0) {
            return Number((initialItem.stock * initialItem.weightPer1000).toFixed(3));
        }
        return 100;
    });

    const [pieces, setPieces] = useState(() => {
        if (initialItem?.stock > 0) return initialItem.stock;
        return 400;
    });

    const handleItemSelect = (itemId) => {
        setSelectedItemId(itemId);
        const item = currentGroup?.subItems?.find(i => (i._id || i.id) === itemId);
        if (item) {
            if (item.weightPer1000 > 0) setWeightPer1000(item.weightPer1000);
            if (item.totalWeightKg > 0) setTotalWeightKg(item.totalWeightKg);
            if (item.stock > 0) setPieces(item.stock);
        }
    };

    const numWt1k = Number(weightPer1000) || 0;
    const numTotalKg = Number(totalWeightKg) || 0;
    const numPcs = Number(pieces) || 0;

    const calculatedPieces = numWt1k > 0 ? Math.round(numTotalKg / numWt1k) : 0;
    const calculatedTotalKg = numWt1k > 0 ? Number((numPcs * numWt1k).toFixed(3)) : 0;
    const singlePieceGrams = Number((numWt1k * 1000).toFixed(1));

    const finalPieces = mode === 'kg_to_pcs' ? calculatedPieces : numPcs;
    const finalKg = mode === 'kg_to_pcs' ? numTotalKg : calculatedTotalKg;

    const handleApply = () => {
        if (numWt1k <= 0) {
            showToast('Please enter a valid 1000 Pieces Weight (> 0)', 'warning');
            return;
        }

        if (onRowApply) {
            onRowApply(finalPieces, numWt1k, finalKg);
            showToast(`Applied: ${finalPieces} Pcs (${finalKg} KG) to row`, 'success');
            onClose();
            return;
        }

        if (onSaveItemWeight && (selectedItemId || currentItem)) {
            const targetGrpId = currentGroup?._id || currentGroup?.groupId;
            const targetItemId = selectedItemId || currentItem?._id || currentItem?.id;
            onSaveItemWeight(targetGrpId, targetItemId, {
                stock: finalPieces,
                weightPer1000: numWt1k,
                totalWeightKg: finalKg
            });
            return;
        }

        showToast(`Calculated: ${finalPieces} Pcs (${finalKg} KG)`, 'info');
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
            <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92vh]">
                {/* Header */}
                <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-amber-600 via-amber-500 to-orange-500 text-white flex items-center justify-between gap-2 shadow-xs">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-white/20 rounded-xl backdrop-blur-md">
                            <Scale className="w-6 h-6 text-white" />
                        </div>
                        <div>
                            <h2 className="text-base font-black tracking-wide flex items-center gap-2">
                                Weight ⇄ Pieces Calculator
                            </h2>
                            <p className="text-xs text-amber-100 font-medium">
                                Fast hardware converter: Total KG = Quantity × Weight per Piece (KG)
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 hover:bg-white/20 rounded-lg text-white/80 hover:text-white transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-4">
                    {/* Item Selector (Optional) */}
                    {groups.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                            <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                    Inventory Group
                                </label>
                                <select
                                    value={selectedGroupId}
                                    onChange={(e) => {
                                        setSelectedGroupId(e.target.value);
                                        setSelectedItemId('');
                                    }}
                                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-medium outline-none"
                                >
                                    <option value="">-- Select Group --</option>
                                    {groups.map(g => (
                                        <option key={g._id} value={g._id}>{g.groupName}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                    Raw Material Sub-Item
                                </label>
                                <select
                                    value={selectedItemId}
                                    onChange={(e) => handleItemSelect(e.target.value)}
                                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-medium outline-none"
                                >
                                    <option value="">-- Select Raw Material --</option>
                                    {rawMaterialItems.map(it => (
                                        <option key={it._id || it.id} value={it._id || it.id}>
                                            [{it.itemCode}] {it.name} (Cur: {it.stock || 0} Pcs)
                                        </option>
                                    ))}
                                    {rawMaterialItems.length === 0 && currentItem && (
                                        <option value={currentItem._id || currentItem.id}>
                                            {currentItem.name}
                                        </option>
                                    )}
                                </select>
                            </div>
                        </div>
                    )}

                    {/* Mode Toggle Tabs (Clean 2-Way) */}
                    <div className="flex flex-col sm:flex-row border border-slate-200 rounded-xl p-1 bg-slate-100 gap-1">
                        <button
                            type="button"
                            onClick={() => setMode('kg_to_pcs')}
                            className={`flex-1 py-2 px-3 text-xs font-black rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                                mode === 'kg_to_pcs'
                                    ? 'bg-white text-amber-800 shadow-sm border border-slate-200'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Scale className="w-3.5 h-3.5 text-amber-600" />
                            Total Weight (KG) ➔ Calculate Pieces
                        </button>
                        <button
                            type="button"
                            onClick={() => setMode('pcs_to_kg')}
                            className={`flex-1 py-2 px-3 text-xs font-black rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                                mode === 'pcs_to_kg'
                                    ? 'bg-white text-indigo-800 shadow-sm border border-slate-200'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <RefreshCw className="w-3.5 h-3.5 text-indigo-600" />
                            Quantity (Pieces) ➔ Calculate Total KG
                        </button>
                    </div>

                    {/* Preset Manager Drawer / Panel */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[11px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                                <Scale className="w-3.5 h-3.5 text-slate-600" />
                                Quick Hardware Standard Presets (1k Pcs Weight)
                            </span>
                            <button
                                type="button"
                                onClick={() => {
                                    setShowPresetManager(!showPresetManager);
                                    setEditingPresetId(null);
                                    setPresetForm({ label: '', wt1k: '', desc: '' });
                                }}
                                className="px-2.5 py-1 text-[11px] bg-white border border-slate-300 text-slate-700 font-bold rounded-lg hover:bg-slate-100 transition-colors"
                            >
                                {showPresetManager ? 'Hide Manager' : '⚙️ Add / Edit Presets'}
                            </button>
                        </div>

                        {/* Preset Chips */}
                        <div className="flex flex-wrap gap-1.5">
                            {presets.map((preset) => (
                                <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() => setWeightPer1000(preset.wt1k)}
                                    className={`px-3 py-1.5 text-xs rounded-lg border font-bold transition-all flex items-center gap-1.5 ${
                                        Number(weightPer1000) === preset.wt1k
                                            ? 'bg-amber-500 text-white border-amber-600 shadow-sm'
                                            : 'bg-white border-slate-200 text-slate-700 hover:border-amber-300 hover:bg-amber-50'
                                    }`}
                                >
                                    <span>{preset.label}</span>
                                    <span className="text-[10px] opacity-80 font-normal">({preset.wt1k} kg)</span>
                                </button>
                            ))}
                        </div>

                        {/* Full Preset Manager Form (Add / Edit / Delete) */}
                        {showPresetManager && (
                            <div className="mt-3 pt-3 border-t border-slate-200 space-y-3 bg-white p-3 rounded-lg">
                                <form onSubmit={handleSavePreset} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                                    <div className="sm:col-span-5">
                                        <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                            Preset Name / Part
                                        </label>
                                        <input
                                            type="text"
                                            value={presetForm.label}
                                            onChange={(e) => setPresetForm(p => ({ ...p, label: e.target.value }))}
                                            placeholder="e.g. Rose Mortise Handle, 5mm Stud"
                                            className="w-full px-2.5 py-1.5 text-xs border rounded-lg outline-none font-semibold"
                                        />
                                    </div>
                                    <div className="sm:col-span-3">
                                        <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                            1k Wt in KG *
                                        </label>
                                        <input
                                            type="number"
                                            step="0.001"
                                            min="0.001"
                                            value={presetForm.wt1k}
                                            onChange={(e) => setPresetForm(p => ({ ...p, wt1k: e.target.value }))}
                                            placeholder="e.g. 180"
                                            className="w-full px-2.5 py-1.5 text-xs font-bold border rounded-lg outline-none"
                                        />
                                    </div>
                                    <div className="sm:col-span-4 flex gap-1.5">
                                        <button
                                            type="submit"
                                            className="flex-1 py-1.5 bg-amber-600 text-white font-bold text-xs rounded-lg hover:bg-amber-700 shadow-xs"
                                        >
                                            {editingPresetId ? 'Update Preset' : '+ Save Preset'}
                                        </button>
                                        {editingPresetId && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setEditingPresetId(null);
                                                    setPresetForm({ label: '', wt1k: '', desc: '' });
                                                }}
                                                className="px-2 py-1.5 bg-slate-200 text-slate-700 text-xs rounded-lg font-semibold"
                                            >
                                                Cancel
                                            </button>
                                        )}
                                    </div>
                                </form>

                                {/* Presets List with Edit & Delete */}
                                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                                    {presets.map(p => (
                                        <div key={p.id} className="p-2 flex items-center justify-between text-xs hover:bg-slate-50">
                                            <div>
                                                <span className="font-bold text-slate-800">{p.label}</span>
                                                <span className="text-slate-400 ml-2">({p.wt1k} kg / 1k pcs)</span>
                                            </div>
                                            <div className="flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setEditingPresetId(p.id);
                                                        setPresetForm({ label: p.label, wt1k: p.wt1k, desc: p.desc || '' });
                                                    }}
                                                    className="p-1 text-blue-600 hover:bg-blue-50 rounded"
                                                    title="Edit Preset"
                                                >
                                                    <Edit2 className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeletePreset(p.id, p.label)}
                                                    className="p-1 text-red-500 hover:bg-red-50 rounded"
                                                    title="Delete Preset"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Standard Weight Inputs */}
                    <div className="bg-amber-50/50 border border-amber-200 p-4 rounded-xl space-y-3">
                        <div>
                            <div className="flex justify-between items-center mb-1">
                                <label className="text-xs font-bold text-amber-900 uppercase tracking-wide">
                                    Per Piece Weight in KG *
                                </label>
                                <span className="text-xs text-amber-700 font-semibold">
                                    Single Piece Weight: <strong>{singlePieceGrams} Grams</strong>
                                </span>
                            </div>
                            <div className="relative flex items-center">
                                <input
                                    type="number"
                                    step="0.001"
                                    min="0.001"
                                    value={weightPer1000}
                                    onChange={(e) => setWeightPer1000(e.target.value)}
                                    placeholder="e.g. 0.25"
                                    className="w-full px-3.5 py-2.5 text-base font-black border-2 border-amber-300 rounded-xl outline-none focus:border-amber-500 bg-white"
                                />
                                <span className="absolute right-3 text-xs font-bold text-amber-800">
                                    KG / Pc
                                </span>
                            </div>
                        </div>

                        {/* Two-Way Input Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                            {mode === 'kg_to_pcs' ? (
                                <>
                                    <div>
                                        <label className="text-xs font-bold text-slate-700 block mb-1">
                                            Total Raw Material Weight (KG) *
                                        </label>
                                        <div className="relative flex items-center">
                                            <input
                                                type="number"
                                                step="0.01"
                                                min="0.01"
                                                value={totalWeightKg}
                                                onChange={(e) => setTotalWeightKg(e.target.value)}
                                                placeholder="e.g. 100"
                                                className="w-full px-3.5 py-2.5 text-base font-black border border-slate-300 rounded-xl outline-none focus:border-indigo-500 bg-white"
                                            />
                                            <span className="absolute right-3 text-xs font-bold text-slate-500">
                                                KG Total
                                            </span>
                                        </div>
                                        <span className="text-[10px] text-slate-400 mt-0.5 block">
                                            Total weighed mass on factory scale
                                        </span>
                                    </div>
                                    <div>
                                        <label className="text-xs font-bold text-slate-700 block mb-1">
                                            Calculated Total Pieces (Pcs)
                                        </label>
                                        <div className="px-3.5 py-2.5 text-base font-black bg-emerald-50 border-2 border-emerald-300 text-emerald-800 rounded-xl flex items-center justify-between">
                                            <span>{calculatedPieces.toLocaleString('en-IN')}</span>
                                            <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                                                Pieces
                                            </span>
                                        </div>
                                        <span className="text-[10px] text-emerald-700 mt-0.5 block font-medium">
                                            Formula: {numTotalKg} ÷ {numWt1k}
                                        </span>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div>
                                        <label className="text-xs font-bold text-slate-700 block mb-1">
                                            Quantity of Pieces (Pcs) *
                                        </label>
                                        <div className="relative flex items-center">
                                            <input
                                                type="number"
                                                min="1"
                                                value={pieces}
                                                onChange={(e) => setPieces(e.target.value)}
                                                placeholder="e.g. 400"
                                                className="w-full px-3.5 py-2.5 text-base font-black border border-slate-300 rounded-xl outline-none focus:border-indigo-500 bg-white"
                                            />
                                            <span className="absolute right-3 text-xs font-bold text-slate-500">
                                                Pcs
                                            </span>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="text-xs font-bold text-slate-700 block mb-1">
                                            Calculated Total Weight (KG)
                                        </label>
                                        <div className="px-3.5 py-2.5 text-base font-black bg-blue-50 border-2 border-blue-300 text-blue-800 rounded-xl flex items-center justify-between">
                                            <span>{calculatedTotalKg.toLocaleString('en-IN')}</span>
                                            <span className="text-xs font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded">
                                                KG
                                            </span>
                                        </div>
                                        <span className="text-[10px] text-blue-700 mt-0.5 block font-medium">
                                            Formula: {numPcs} × {numWt1k} KG/Pc
                                        </span>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Summary Outcome Box */}
                    <div className="p-4 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-xl flex items-center justify-between">
                        <div>
                            <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider block">
                                Calculated Result Summary
                            </span>
                            <div className="flex items-center gap-3 mt-1">
                                <span className="text-2xl font-black text-amber-900">
                                    {finalPieces.toLocaleString('en-IN')} <span className="text-sm font-bold text-amber-700">Pieces</span>
                                </span>
                                <span className="text-slate-400 font-bold">⇄</span>
                                <span className="text-xl font-black text-amber-950">
                                    {finalKg.toLocaleString('en-IN')} <span className="text-sm font-bold text-amber-700">KG</span>
                                </span>
                            </div>
                        </div>
                        <div className="text-right text-xs text-amber-800">
                            <div>Weight / Pc: <strong>{numWt1k} kg/pc</strong></div>
                            <div>Piece Wt: <strong>{singlePieceGrams} g</strong></div>
                        </div>
                    </div>
                </div>

                {/* Footer Actions */}
                <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 border border-slate-300 text-slate-700 font-semibold text-sm rounded-xl hover:bg-slate-100 transition-colors"
                    >
                        Close / Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleApply}
                        className="flex items-center gap-2 px-6 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-black text-sm rounded-xl shadow-md transition-colors"
                    >
                        <Check className="w-4 h-4" />
                        {onRowApply
                            ? 'Apply to Current Row'
                            : (selectedItemId || currentItem)
                            ? 'Save & Update Item in Inventory'
                            : 'Done'}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ==========================================
// 5. UNIFIED ADD / EDIT ITEM + GROUP MODAL
// ==========================================
function InventoryItemModal({
    modalData,
    setModalData,
    groups = [],
    taxonomy,
    onOpenTaxonomy,
    isSaving,
    onSave
}) {
    const { showToast } = useFeedback();
    const isAdd = modalData.mode === 'add';
    const [groupAction, setGroupAction] = useState('existing');
    const [isRenamingGroup, setIsRenamingGroup] = useState(false);

    const availableStores = taxonomy?.stores?.length ? taxonomy.stores : DEFAULT_STORES;
    const availableCategories = taxonomy?.categories?.length ? taxonomy.categories : DEFAULT_CATEGORIES;
    const hasSelectedCat = availableCategories.some((c) => c.name === modalData.category);
    const hasSelectedStore = availableStores.some((s) => s.key === modalData.inventoryType);

    const handleSubmit = (e) => {
        e?.preventDefault();
        if (!String(modalData.name || '').trim()) {
            showToast('Particulars (Item Name) is required', 'warning');
            return;
        }
        if (groupAction === 'new' && !String(modalData.newGroupName || '').trim()) {
            showToast('Enter a Group Name for the new group', 'warning');
            return;
        }

        const payload = {
            ...modalData,
            newGroupName: groupAction === 'new' ? modalData.newGroupName : '',
            renameGroupName: groupAction === 'existing' && isRenamingGroup && !isAdd ? modalData.renameGroupName : ''
        };
        onSave(payload);
    };

    const currentGroupObj = groups.find((g) => String(g._id) === String(modalData.targetGroupId || modalData.groupId));

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
            <form
                onSubmit={handleSubmit}
                className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
            >
                <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2">
                        {isAdd ? <Plus className="w-4 h-4 text-emerald-400" /> : <Edit2 className="w-4 h-4 text-blue-400" />}
                        <h3 className="font-bold text-sm uppercase tracking-wide">
                            {isAdd ? 'Add New Inventory Item' : 'Edit Inventory Item & Group'}
                        </h3>
                    </div>
                    <button
                        type="button"
                        onClick={() => setModalData(null)}
                        className="p-1 text-slate-400 hover:text-white rounded-lg"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-5 space-y-4 overflow-y-auto">
                    <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <label className="text-[11px] font-bold text-indigo-900 uppercase">
                                Group Assignment
                            </label>
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setGroupAction('existing');
                                        setIsRenamingGroup(false);
                                    }}
                                    className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                                        groupAction === 'existing'
                                            ? 'bg-indigo-600 text-white'
                                            : 'bg-white text-indigo-700 border border-indigo-200'
                                    }`}
                                >
                                    Select Group
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setGroupAction('new');
                                        setIsRenamingGroup(false);
                                    }}
                                    className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                                        groupAction === 'new'
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-white text-emerald-700 border border-emerald-200'
                                    }`}
                                >
                                    + New Group
                                </button>
                            </div>
                        </div>

                        {groupAction === 'existing' ? (
                            <div className="space-y-2">
                                <div className="flex gap-2 items-center">
                                    <select
                                        value={modalData.targetGroupId || ''}
                                        onChange={(e) => {
                                            const nextGid = e.target.value;
                                            const foundG = groups.find((g) => String(g._id) === String(nextGid));
                                            setModalData((p) => ({
                                                ...p,
                                                targetGroupId: nextGid,
                                                renameGroupName: foundG?.groupName || ''
                                            }));
                                            setIsRenamingGroup(false);
                                        }}
                                        className="flex-1 px-3 py-2 text-xs font-bold border border-indigo-200 rounded-lg bg-white text-slate-800"
                                    >
                                        <option value="">Common Raw Material Store (Auto)</option>
                                        {groups.map((g) => (
                                            <option key={g._id} value={g._id}>
                                                {g.groupName} ({g.subItems?.length || 0} items)
                                            </option>
                                        ))}
                                    </select>
                                    {!isAdd && modalData.targetGroupId && String(modalData.targetGroupId) === String(modalData.groupId) && (
                                        <button
                                            type="button"
                                            onClick={() => setIsRenamingGroup((v) => !v)}
                                            className={`px-2.5 py-2 text-[11px] font-bold rounded-lg border transition-colors ${
                                                isRenamingGroup
                                                    ? 'bg-amber-500 text-white border-amber-500'
                                                    : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100'
                                            }`}
                                            title="Rename this group"
                                        >
                                            Rename
                                        </button>
                                    )}
                                </div>
                                {isRenamingGroup && !isAdd && (
                                    <input
                                        type="text"
                                        value={modalData.renameGroupName || ''}
                                        onChange={(e) => setModalData((p) => ({ ...p, renameGroupName: e.target.value }))}
                                        placeholder="Enter updated group name..."
                                        className="w-full px-3 py-1.5 text-xs font-bold border border-amber-300 rounded-lg bg-amber-50 text-slate-900"
                                    />
                                )}
                                {!isAdd && modalData.targetGroupId && String(modalData.targetGroupId) !== String(modalData.groupId) && (
                                    <p className="text-[11px] text-indigo-700 font-semibold">
                                        Item will move to &ldquo;{currentGroupObj?.groupName || 'selected group'}&rdquo; on save.
                                    </p>
                                )}
                            </div>
                        ) : (
                            <input
                                type="text"
                                value={modalData.newGroupName || ''}
                                onChange={(e) => setModalData((p) => ({ ...p, newGroupName: e.target.value }))}
                                placeholder="Enter New Group Name (e.g. 9046 or Brass Handles)"
                                className="w-full px-3 py-2 text-xs font-bold border border-emerald-300 rounded-lg bg-white text-slate-900"
                            />
                        )}
                        <p className="text-[10px] text-indigo-700/80">
                            Tip: Match Group Name with Order &ldquo;2. (Company / Rudra)&rdquo; code to auto-deduct stock on new orders.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase block mb-1">Item Code / SKU</label>
                            <input
                                type="text"
                                value={modalData.itemCode || ''}
                                onChange={(e) => setModalData((p) => ({ ...p, itemCode: e.target.value.toUpperCase() }))}
                                placeholder="e.g. 9055"
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-bold text-indigo-700 bg-slate-50 uppercase"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase block mb-1">Size / Details</label>
                            <input
                                type="text"
                                value={modalData.details || ''}
                                onChange={(e) => setModalData((p) => ({ ...p, details: e.target.value }))}
                                placeholder="e.g. 8 inch / MH"
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-medium"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="text-xs font-bold text-slate-500 uppercase block mb-1">Particulars (Item Name) *</label>
                        <input
                            type="text"
                            required
                            value={modalData.name || ''}
                            onChange={(e) => setModalData((p) => ({ ...p, name: e.target.value }))}
                            placeholder="Item name..."
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-semibold"
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-bold text-slate-500 uppercase">Category</label>
                                {onOpenTaxonomy && (
                                    <button
                                        type="button"
                                        onClick={onOpenTaxonomy}
                                        className="text-[10px] font-bold text-indigo-600 hover:underline"
                                    >
                                        + / Edit
                                    </button>
                                )}
                            </div>
                            <select
                                value={modalData.category || 'Raw Material'}
                                onChange={(e) => {
                                    const nextCat = e.target.value;
                                    const found = availableCategories.find((c) => c.name === nextCat);
                                    setModalData((p) => ({
                                        ...p,
                                        category: nextCat,
                                        inventoryType:
                                            found?.storeKey ||
                                            (AFTERMARKET_CATEGORIES.includes(nextCat) ? 'aftermarket' : 'process')
                                    }));
                                }}
                                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-semibold"
                            >
                                {availableStores.map((st) => {
                                    const stCats = availableCategories.filter((c) => (c.storeKey || 'process') === st.key);
                                    if (stCats.length === 0) return null;
                                    return (
                                        <optgroup key={st.key} label={st.label}>
                                            {stCats.map((c) => (
                                                <option key={c.name} value={c.name}>
                                                    {c.name}
                                                </option>
                                            ))}
                                        </optgroup>
                                    );
                                })}
                                {!hasSelectedCat && modalData.category && (
                                    <option value={modalData.category}>{modalData.category}</option>
                                )}
                            </select>
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-bold text-slate-500 uppercase">Store</label>
                                {onOpenTaxonomy && (
                                    <button
                                        type="button"
                                        onClick={onOpenTaxonomy}
                                        className="text-[10px] font-bold text-indigo-600 hover:underline"
                                    >
                                        + / Edit
                                    </button>
                                )}
                            </div>
                            <select
                                value={modalData.inventoryType || 'process'}
                                onChange={(e) => setModalData((p) => ({ ...p, inventoryType: e.target.value }))}
                                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-semibold"
                            >
                                {availableStores.map((st) => (
                                    <option key={st.key} value={st.key}>
                                        {st.label}
                                    </option>
                                ))}
                                {!hasSelectedStore && modalData.inventoryType && (
                                    <option value={modalData.inventoryType}>{modalData.inventoryType}</option>
                                )}
                            </select>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase block mb-1">UOM</label>
                            <select
                                value={modalData.uom || 'Pcs'}
                                onChange={(e) => setModalData((p) => ({ ...p, uom: e.target.value }))}
                                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-semibold"
                            >
                                <option value="Pcs">Pcs</option>
                                <option value="Kg">Kg</option>
                                <option value="Set">Set</option>
                                <option value="Box">Box</option>
                                <option value="Mtrs">Mtrs</option>
                                <option value="Ltrs">Ltrs</option>
                            </select>
                        </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase block mb-1">Quantity / Stock</label>
                            <input
                                type="number"
                                value={nz(modalData.stock)}
                                onChange={(e) => {
                                    const newStk = e.target.value === '' ? '' : Number(e.target.value);
                                    const stkNum = Number(newStk) || 0;
                                    const perPc = Number(modalData.weightPer1000) || 0;
                                    setModalData((p) => ({
                                        ...p,
                                        stock: newStk,
                                        ...(perPc > 0
                                            ? { totalWeightKg: stkNum > 0 ? Number((stkNum * perPc).toFixed(3)) : '' }
                                            : {})
                                    }));
                                }}
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-bold"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase block mb-1">Pur. Cost (₹)</label>
                            <input
                                type="number"
                                step="0.01"
                                value={nz(modalData.unitCost)}
                                onChange={(e) => setModalData((p) => ({ ...p, unitCost: e.target.value === '' ? '' : Number(e.target.value) }))}
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-bold"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-emerald-700 uppercase block mb-1">Sales Rate (₹)</label>
                            <input
                                type="number"
                                step="0.01"
                                value={nz(modalData.salesRate)}
                                onChange={(e) => setModalData((p) => ({ ...p, salesRate: e.target.value === '' ? '' : Number(e.target.value) }))}
                                className="w-full px-3 py-2 text-sm border border-emerald-200 rounded-lg font-bold text-emerald-700"
                            />
                        </div>
                    </div>

                    <div className="p-3 bg-amber-50/60 border border-amber-200 rounded-xl space-y-2.5">
                        <span className="text-[11px] font-bold text-amber-800 uppercase block">
                            Weight & Cost Calculation (Per Piece × Stock)
                        </span>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold text-slate-600 block mb-1">Weight / Pc (KG)</label>
                                <input
                                    type="number"
                                    step="0.001"
                                    min="0"
                                    value={nz(modalData.weightPer1000)}
                                    onChange={(e) => {
                                        const newWt = e.target.value === '' ? '' : Number(e.target.value);
                                        const wtNum = Number(newWt) || 0;
                                        const stkNum = Number(modalData.stock) || 0;
                                        const kgNum = Number(modalData.totalWeightKg) || 0;
                                        setModalData((p) => {
                                            const upd = { ...p, weightPer1000: newWt };
                                            if (wtNum > 0) {
                                                if (stkNum > 0) upd.totalWeightKg = Number((stkNum * wtNum).toFixed(3));
                                                else if (kgNum > 0) upd.stock = Math.round(kgNum / wtNum);
                                            }
                                            return upd;
                                        });
                                    }}
                                    className="w-full px-2.5 py-1.5 text-sm border border-amber-200 rounded-lg font-bold bg-white"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold text-slate-600 block mb-1">Total Weight (KG)</label>
                                <input
                                    type="number"
                                    step="0.001"
                                    min="0"
                                    value={nz(modalData.totalWeightKg)}
                                    onChange={(e) => {
                                        const newKg = e.target.value === '' ? '' : Number(e.target.value);
                                        const kgNum = Number(newKg) || 0;
                                        const wtNum = Number(modalData.weightPer1000) || 0;
                                        setModalData((p) => ({
                                            ...p,
                                            totalWeightKg: newKg,
                                            ...(wtNum > 0 ? { stock: kgNum > 0 ? Math.round(kgNum / wtNum) : '' } : {})
                                        }));
                                    }}
                                    className="w-full px-2.5 py-1.5 text-sm border border-amber-200 rounded-lg font-bold bg-white"
                                />
                            </div>
                        </div>
                        <div className="flex items-center justify-between text-xs pt-1 border-t border-amber-200/50">
                            <span className="font-bold text-indigo-700">
                                Total Cost: ₹{((Number(modalData.stock) || 0) * (Number(modalData.unitCost) || 0)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                            <span className="font-bold text-amber-800">
                                Total Wt: {Number(modalData.totalWeightKg) || 0} KG
                            </span>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Pack Type (Box / Carton)</label>
                            <select
                                value={modalData.packType || ''}
                                onChange={(e) => setModalData((p) => ({ ...p, packType: e.target.value }))}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white font-semibold"
                            >
                                <option value="">None</option>
                                <option value="Box">Inner Box</option>
                                <option value="Carton">Master Carton</option>
                            </select>
                        </div>
                        <div>
                            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Fit Capacity / Unit</label>
                            <input
                                type="number"
                                min="0"
                                value={nz(modalData.fitCapacity)}
                                onChange={(e) => setModalData((p) => ({ ...p, fitCapacity: e.target.value === '' ? '' : Number(e.target.value) }))}
                                placeholder="e.g. 20"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-bold"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-5 gap-2">
                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase block mb-1">WH</label>
                            <input
                                type="text"
                                value={modalData.wh || ''}
                                onChange={(e) => setModalData((p) => ({ ...p, wh: e.target.value }))}
                                placeholder="1"
                                className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg font-semibold"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase block mb-1">Side</label>
                            <input
                                type="text"
                                value={modalData.side || ''}
                                onChange={(e) => setModalData((p) => ({ ...p, side: e.target.value.toUpperCase() }))}
                                placeholder="A"
                                className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg font-semibold uppercase"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase block mb-1">Row</label>
                            <input
                                type="text"
                                value={modalData.row || ''}
                                onChange={(e) => setModalData((p) => ({ ...p, row: e.target.value }))}
                                placeholder="1"
                                className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg font-semibold"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase block mb-1">M/C</label>
                            <input
                                type="text"
                                value={modalData.mc || ''}
                                onChange={(e) => setModalData((p) => ({ ...p, mc: e.target.value }))}
                                placeholder="32/33"
                                className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg font-semibold"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase block mb-1">Min Qty</label>
                            <input
                                type="number"
                                min="0"
                                value={nz(modalData.minStockQty)}
                                onChange={(e) => setModalData((p) => ({ ...p, minStockQty: e.target.value === '' ? '' : Number(e.target.value) }))}
                                className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg font-bold"
                            />
                        </div>
                    </div>
                </div>

                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => setModalData(null)}
                        className="px-4 py-2 text-sm font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={isSaving}
                        className="px-5 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                    >
                        {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                        {isAdd ? 'Add Item to Group' : 'Save Changes'}
                    </button>
                </div>
            </form>
        </div>
    );
}

// ==========================================
// 6. CATEGORY & STORE TAXONOMY MANAGER MODAL
// ==========================================
function InventoryTaxonomyModal({ taxonomy, onClose, isSaving, onSave }) {
    const { showToast } = useFeedback();
    const [activeSection, setActiveSection] = useState('categories');
    const [stores, setStores] = useState(() =>
        (taxonomy?.stores?.length ? taxonomy.stores : DEFAULT_STORES).map((s) => ({ ...s }))
    );
    const [categories, setCategories] = useState(() =>
        (taxonomy?.categories?.length ? taxonomy.categories : DEFAULT_CATEGORIES).map((c) => ({ ...c }))
    );
    const [renamedCategories, setRenamedCategories] = useState([]);
    const [renamedStores, setRenamedStores] = useState([]);

    const [newCatName, setNewCatName] = useState('');
    const [newCatStoreKey, setNewCatStoreKey] = useState(() => stores[0]?.key || 'process');
    const [editingCatIdx, setEditingCatIdx] = useState(null);
    const [editingCatDraft, setEditingCatDraft] = useState({ name: '', storeKey: 'process' });

    const [newStoreLabel, setNewStoreLabel] = useState('');
    const [editingStoreIdx, setEditingStoreIdx] = useState(null);
    const [editingStoreLabel, setEditingStoreLabel] = useState('');

    const handleAddCategory = () => {
        const trimmed = newCatName.trim();
        if (!trimmed) {
            showToast('Enter a category name', 'warning');
            return;
        }
        if (categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
            showToast('This category already exists', 'warning');
            return;
        }
        setCategories((prev) => [...prev, { name: trimmed, storeKey: newCatStoreKey || stores[0]?.key || 'process', isDefault: false }]);
        setNewCatName('');
    };

    const handleSaveEditCategory = (idx) => {
        const trimmed = editingCatDraft.name.trim();
        if (!trimmed) {
            showToast('Category name cannot be empty', 'warning');
            return;
        }
        const duplicate = categories.some((c, i) => i !== idx && c.name.toLowerCase() === trimmed.toLowerCase());
        if (duplicate) {
            showToast('Another category with this name already exists', 'warning');
            return;
        }
        const oldName = categories[idx]?.name;
        if (oldName && oldName !== trimmed) {
            setRenamedCategories((prev) => [...prev, { oldName, newName: trimmed }]);
        }
        setCategories((prev) =>
            prev.map((c, i) => (i === idx ? { ...c, name: trimmed, storeKey: editingCatDraft.storeKey } : c))
        );
        setEditingCatIdx(null);
    };

    const handleDeleteCategory = (idx) => {
        if (categories.length <= 1) {
            showToast('Keep at least one category', 'warning');
            return;
        }
        setCategories((prev) => prev.filter((_, i) => i !== idx));
        if (editingCatIdx === idx) setEditingCatIdx(null);
    };

    const handleAddStore = () => {
        const trimmed = newStoreLabel.trim();
        if (!trimmed) {
            showToast('Enter a store name', 'warning');
            return;
        }
        let slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || `store_${Date.now()}`;
        if (stores.some((s) => s.key === slug)) {
            slug = `${slug}_${Math.floor(10 + Math.random() * 90)}`;
        }
        if (stores.some((s) => s.label.toLowerCase() === trimmed.toLowerCase())) {
            showToast('This store already exists', 'warning');
            return;
        }
        setStores((prev) => [...prev, { key: slug, label: trimmed, isDefault: false }]);
        setNewStoreLabel('');
    };

    const handleSaveEditStore = (idx) => {
        const trimmed = editingStoreLabel.trim();
        if (!trimmed) {
            showToast('Store name cannot be empty', 'warning');
            return;
        }
        setStores((prev) => prev.map((s, i) => (i === idx ? { ...s, label: trimmed } : s)));
        setEditingStoreIdx(null);
    };

    const handleDeleteStore = (idx) => {
        if (stores.length <= 1) {
            showToast('Keep at least one store', 'warning');
            return;
        }
        const removingKey = stores[idx]?.key;
        const remaining = stores.filter((_, i) => i !== idx);
        const fallbackKey = remaining[0]?.key || 'process';
        setStores(remaining);
        setCategories((prev) => prev.map((c) => (c.storeKey === removingKey ? { ...c, storeKey: fallbackKey } : c)));
        if (newCatStoreKey === removingKey) setNewCatStoreKey(fallbackKey);
        if (removingKey && fallbackKey !== removingKey) {
            setRenamedStores((prev) => [...prev, { oldKey: removingKey, newKey: fallbackKey }]);
        }
        if (editingStoreIdx === idx) setEditingStoreIdx(null);
    };

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-900/65 backdrop-blur-sm animate-fade-in">
            <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
                <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
                    <div>
                        <h3 className="font-bold text-sm uppercase tracking-wide">Manage Categories & Stores</h3>
                        <p className="text-[11px] text-slate-300">Default manual options stay available; add, rename, or remove anytime</p>
                    </div>
                    <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white rounded-lg">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="px-5 pt-3 pb-2 bg-slate-50 border-b border-slate-200 flex gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => setActiveSection('categories')}
                        className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                            activeSection === 'categories'
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                        Categories ({categories.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveSection('stores')}
                        className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                            activeSection === 'stores'
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                        Stores ({stores.length})
                    </button>
                </div>

                <div className="p-5 space-y-4 overflow-y-auto flex-1">
                    {activeSection === 'categories' ? (
                        <>
                            <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl flex flex-col sm:flex-row gap-2">
                                <input
                                    type="text"
                                    value={newCatName}
                                    onChange={(e) => setNewCatName(e.target.value)}
                                    placeholder="New category name (e.g. Brass Rod)"
                                    className="flex-1 px-3 py-2 text-xs font-semibold border border-indigo-200 rounded-lg bg-white"
                                />
                                <select
                                    value={newCatStoreKey}
                                    onChange={(e) => setNewCatStoreKey(e.target.value)}
                                    className="px-2.5 py-2 text-xs font-bold border border-indigo-200 rounded-lg bg-white"
                                >
                                    {stores.map((s) => (
                                        <option key={s.key} value={s.key}>{s.label}</option>
                                    ))}
                                </select>
                                <button
                                    type="button"
                                    onClick={handleAddCategory}
                                    className="px-3.5 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg flex items-center justify-center gap-1"
                                >
                                    <Plus className="w-3.5 h-3.5" /> Add
                                </button>
                            </div>

                            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                                {categories.map((cat, idx) => {
                                    const storeObj = stores.find((s) => s.key === cat.storeKey);
                                    const isEditingRow = editingCatIdx === idx;
                                    return (
                                        <div key={`${cat.name}-${idx}`} className="p-3 flex items-center justify-between gap-2 bg-white hover:bg-slate-50">
                                            {isEditingRow ? (
                                                <div className="flex-1 flex flex-col sm:flex-row gap-2">
                                                    <input
                                                        type="text"
                                                        value={editingCatDraft.name}
                                                        onChange={(e) => setEditingCatDraft((d) => ({ ...d, name: e.target.value }))}
                                                        className="flex-1 px-2.5 py-1.5 text-xs font-bold border border-indigo-300 rounded-md"
                                                    />
                                                    <select
                                                        value={editingCatDraft.storeKey}
                                                        onChange={(e) => setEditingCatDraft((d) => ({ ...d, storeKey: e.target.value }))}
                                                        className="px-2 py-1.5 text-xs font-semibold border border-indigo-300 rounded-md bg-white"
                                                    >
                                                        {stores.map((s) => (
                                                            <option key={s.key} value={s.key}>{s.label}</option>
                                                        ))}
                                                    </select>
                                                    <div className="flex gap-1">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSaveEditCategory(idx)}
                                                            className="px-2.5 py-1 text-xs font-bold bg-emerald-600 text-white rounded-md"
                                                        >
                                                            Save
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingCatIdx(null)}
                                                            className="px-2 py-1 text-xs font-semibold bg-slate-100 text-slate-600 rounded-md"
                                                        >
                                                            Cancel
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <>
                                                    <div className="min-w-0">
                                                        <div className="text-xs font-bold text-slate-800 truncate">{cat.name}</div>
                                                        <div className="text-[10px] text-slate-500">
                                                            Store: <span className="font-semibold text-indigo-700">{storeObj?.label || cat.storeKey}</span>
                                                            {cat.isDefault ? ' • Manual Default' : ' • Custom'}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-1 shrink-0">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setEditingCatIdx(idx);
                                                                setEditingCatDraft({ name: cat.name, storeKey: cat.storeKey || 'process' });
                                                            }}
                                                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-md"
                                                            title="Edit category"
                                                        >
                                                            <Edit2 className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteCategory(idx)}
                                                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                                                            title="Delete category"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex gap-2">
                                <input
                                    type="text"
                                    value={newStoreLabel}
                                    onChange={(e) => setNewStoreLabel(e.target.value)}
                                    placeholder="New store name (e.g. Packaging Warehouse)"
                                    className="flex-1 px-3 py-2 text-xs font-semibold border border-emerald-200 rounded-lg bg-white"
                                />
                                <button
                                    type="button"
                                    onClick={handleAddStore}
                                    className="px-3.5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1"
                                >
                                    <Plus className="w-3.5 h-3.5" /> Add Store
                                </button>
                            </div>

                            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                                {stores.map((st, idx) => {
                                    const isEditingRow = editingStoreIdx === idx;
                                    return (
                                        <div key={`${st.key}-${idx}`} className="p-3 flex items-center justify-between gap-2 bg-white hover:bg-slate-50">
                                            {isEditingRow ? (
                                                <div className="flex-1 flex gap-2">
                                                    <input
                                                        type="text"
                                                        value={editingStoreLabel}
                                                        onChange={(e) => setEditingStoreLabel(e.target.value)}
                                                        className="flex-1 px-2.5 py-1.5 text-xs font-bold border border-indigo-300 rounded-md"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => handleSaveEditStore(idx)}
                                                        className="px-2.5 py-1 text-xs font-bold bg-emerald-600 text-white rounded-md"
                                                    >
                                                        Save
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setEditingStoreIdx(null)}
                                                        className="px-2 py-1 text-xs font-semibold bg-slate-100 text-slate-600 rounded-md"
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            ) : (
                                                <>
                                                    <div className="min-w-0">
                                                        <div className="text-xs font-bold text-slate-800 truncate">{st.label}</div>
                                                        <div className="text-[10px] text-slate-500">
                                                            Key: <span className="font-mono">{st.key}</span>
                                                            {st.isDefault ? ' • Manual Default' : ' • Custom'}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-1 shrink-0">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setEditingStoreIdx(idx);
                                                                setEditingStoreLabel(st.label);
                                                            }}
                                                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-md"
                                                            title="Edit store name"
                                                        >
                                                            <Edit2 className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteStore(idx)}
                                                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                                                            title="Delete store"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </div>

                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => onSave({ stores, categories, renamedCategories, renamedStores })}
                        className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs disabled:opacity-50 flex items-center gap-1.5"
                    >
                        {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Save Categories & Stores
                    </button>
                </div>
            </div>
        </div>
    );
}