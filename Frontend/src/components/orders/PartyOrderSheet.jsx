import { Fragment, useMemo, useState } from 'react';
import {
    Calendar,
    Edit2,
    Filter,
    Plus,
    Printer,
    RotateCcw,
    Search,
    Trash2,
    Truck,
    X,
    ExternalLink,
    Check
} from 'lucide-react';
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
} from '../../utils/orderFormat';
import { collectClientItemSuggestions, findClientProductMapping } from '../../utils/bomParty';

const inDateRange = (isoDate, fromDate, toDate) => {
    if (!fromDate && !toDate) return true;
    if (!isoDate) return false;
    if (fromDate && isoDate < fromDate) return false;
    if (toDate && isoDate > toDate) return false;
    return true;
};

/**
 * Allocate dispatched Assembly quantities cleanly across matching Order line items
 * without ever double-counting a single dispatch batch across multiple items.
 */
const resolveOrderItemDispatches = (order, assemblies) => {
    const items = order.items || [];
    const perItemDispatches = items.map(() => []);
    const orderFallbackDate = toIsoDateStr(order.updatedAt) || toIsoDateStr(order.date) || toIsoDateStr(order.createdAt);

    const dispatchedAsms = (assemblies || []).filter(
        (a) => a.status === 'Dispatched' && String(a.orderId || '') === String(order._id || '')
    );

    const allocatedPerItem = items.map(() => 0);

    dispatchedAsms.forEach((asm) => {
        let remaining = Number(asm.assembledSets || 0);
        if (remaining <= 0) return;

        const asmDate = toIsoDateStr(asm.dispatchedAt) || toIsoDateStr(asm.updatedAt) || orderFallbackDate;
        const asmCode = String(asm.finishedItemCode || '').trim().toUpperCase();
        const asmFinish = String(asm.finishing || '').trim().toUpperCase();
        const asmItemId = String(asm.orderItemId || '').trim();

        const baseLog = {
            date: asmDate,
            source: 'assembly',
            batchNo: asm.batchNo || '',
            city: asm.dispatchCity || order.city || '',
            transport: asm.transportName || '',
            piNo: order.piNo,
            orderId: order._id
        };

        // 1. Exact orderItemId match first
        if (asmItemId) {
            const idx = items.findIndex((it) => String(it._id || it.id || '') === asmItemId);
            if (idx >= 0) {
                perItemDispatches[idx].push({ ...baseLog, qty: remaining });
                allocatedPerItem[idx] += remaining;
                return;
            }
        }

        // 2. Match by Rudra Code (+ Finishing when provided)
        let candidateIndices = items
            .map((it, idx) => ({ it, idx }))
            .filter(({ it }) => {
                const rCode = String(it.rudraCode || '').trim().toUpperCase();
                if (asmCode && rCode && rCode !== asmCode) return false;
                if (asmFinish && String(it.finishing || '').trim().toUpperCase() !== asmFinish) {
                    return false;
                }
                return true;
            })
            .map(({ idx }) => idx);

        if (candidateIndices.length === 0) {
            candidateIndices = items
                .map((it, idx) => ({ it, idx }))
                .filter(({ it }) => !asmCode || String(it.rudraCode || '').trim().toUpperCase() === asmCode)
                .map(({ idx }) => idx);
        }

        if (candidateIndices.length === 0 && items.length > 0) {
            candidateIndices = [0];
        }

        // Distribute up to each candidate's ordered capacity, overflow onto first match
        for (let i = 0; i < candidateIndices.length && remaining > 0; i++) {
            const idx = candidateIndices[i];
            const ordered = Number(items[idx]?.qty || 0);
            const room = Math.max(0, ordered - allocatedPerItem[idx]);
            const take = i === candidateIndices.length - 1 ? remaining : Math.min(remaining, room);
            if (take > 0) {
                perItemDispatches[idx].push({ ...baseLog, qty: take });
                allocatedPerItem[idx] += take;
                remaining -= take;
            }
        }

        if (remaining > 0 && candidateIndices.length > 0) {
            const firstIdx = candidateIndices[0];
            perItemDispatches[firstIdx].push({ ...baseLog, qty: remaining });
            allocatedPerItem[firstIdx] += remaining;
        }
    });

    // Include item-level manual dispatchLogs / dispatchedQty or fallback for directly dispatched orders
    items.forEach((item, idx) => {
        const manualLogs = Array.isArray(item.dispatchLogs) ? item.dispatchLogs : [];
        if (manualLogs.length > 0) {
            manualLogs.forEach((log) => {
                const q = Number(log.qty || 0);
                if (q > 0) {
                    perItemDispatches[idx].push({
                        date: toIsoDateStr(log.date) || orderFallbackDate,
                        qty: q,
                        source: 'manual',
                        note: log.note || '',
                        piNo: order.piNo,
                        orderId: order._id
                    });
                    allocatedPerItem[idx] += q;
                }
            });
        } else if (Number(item.dispatchedQty || 0) > 0) {
            const q = Number(item.dispatchedQty || 0);
            perItemDispatches[idx].push({
                date: orderFallbackDate,
                qty: q,
                source: 'manual',
                piNo: order.piNo,
                orderId: order._id
            });
            allocatedPerItem[idx] += q;
        } else if (order.status === 'Dispatched' && allocatedPerItem[idx] === 0 && dispatchedAsms.length === 0) {
            const q = Number(item.qty || 0);
            if (q > 0) {
                perItemDispatches[idx].push({
                    date: orderFallbackDate,
                    qty: q,
                    source: 'order',
                    piNo: order.piNo,
                    orderId: order._id
                });
                allocatedPerItem[idx] += q;
            }
        }
    });

    return perItemDispatches;
};

export default function PartyOrderSheet({
    orders = [],
    assemblies = [],
    customers = [],
    boms = [],
    inventory = [],
    canAdd = false,
    canEdit = false,
    canDelete = false,
    onOpenOrderDetail,
    onEditOrder,
    onDeleteOrder,
    onSaveOrder,
    onNotify
}) {
    const todayIso = getIstTodayIso();
    const tomorrowIso = getIstNextDayIso();

    const [selectedPartyKey, setSelectedPartyKey] = useState('ALL');
    const [matrixMode, setMatrixMode] = useState('order'); // 'order' | 'dispatch'
    const [pendingFilter, setPendingFilter] = useState('all'); // 'all' | 'pending' | 'completed'
    const [searchTerm, setSearchTerm] = useState('');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');

    // Quick Dated Order Modal
    const [quickOrderModal, setQuickOrderModal] = useState({
        open: false,
        customerName: '',
        partyCode: '',
        date: todayIso,
        itemPartyCode: '',
        rudraCode: '',
        unitType: 'Set',
        size: '',
        finishing: '',
        qty: '',
        leftQty: '',
        rightQty: '',
        priority: 'normal'
    });
    const [savingQuickOrder, setSavingQuickOrder] = useState(false);

    // Quick Dispatch Modal (per product row)
    const [dispatchModalRow, setDispatchModalRow] = useState(null);
    const [dispatchInput, setDispatchInput] = useState({
        orderId: '',
        date: toIsoDateStr(new Date()),
        qty: '',
        note: ''
    });
    const [savingDispatch, setSavingDispatch] = useState(false);

    // Cell Inspection Popover Modal
    const [cellDetail, setCellDetail] = useState(null);

    const quickPartyItemSuggestions = useMemo(() => {
        return collectClientItemSuggestions({
            boms,
            orders,
            partyCode: quickOrderModal.partyCode,
            partyName: quickOrderModal.customerName
        });
    }, [boms, orders, quickOrderModal.partyCode, quickOrderModal.customerName]);

    // Product suggestions from BOM + Inventory + Past Orders
    const rudraSuggestions = useMemo(() => {
        const map = new Map();
        boms.forEach((b) => {
            if (!b.finishedItemCode) return;
            map.set(b.finishedItemCode.toUpperCase(), {
                code: b.finishedItemCode.toUpperCase(),
                name: b.productName || 'BOM Item',
                size: b.defaultSize || '',
                finishing: b.defaultFinishing || ''
            });
        });
        inventory.forEach((g) => {
            (g.subItems || []).forEach((sub) => {
                if (sub.itemCode && !map.has(sub.itemCode.toUpperCase())) {
                    map.set(sub.itemCode.toUpperCase(), {
                        code: sub.itemCode.toUpperCase(),
                        name: sub.name || sub.itemCode,
                        size: sub.details || '',
                        finishing: ''
                    });
                }
            });
        });
        return Array.from(map.values());
    }, [boms, inventory]);

    // Build all product-level aggregated rows across orders + dispatches
    const { allRows, partyTabs } = useMemo(() => {
        const productMap = new Map();
        const partyStatsMap = new Map();

        (orders || []).forEach((order) => {
            const customerName = String(order.name || 'Unnamed Party').trim();
            const partyKey = customerName.toUpperCase();
            const orderDate = toIsoDateStr(order.date) || toIsoDateStr(order.createdAt);
            const itemDispatches = resolveOrderItemDispatches(order, assemblies);

            if (!partyStatsMap.has(partyKey)) {
                partyStatsMap.set(partyKey, {
                    key: partyKey,
                    label: customerName,
                    partyCode: order.partyCode || '',
                    totalOrder: 0,
                    totalDispatch: 0
                });
            }
            const partyStat = partyStatsMap.get(partyKey);

            (order.items || []).forEach((item, idx) => {
                const itemPartyCode = String(item.partyCode || '').trim().toUpperCase();
                const rudraCode = String(item.rudraCode || '').trim().toUpperCase();
                const unitType = normalizeUnitType(item.unitType);
                const size = String(item.size || '').trim().toUpperCase();
                const finishing = String(item.finishing || '').trim().toUpperCase();
                const left = Number(item.leftQty || 0);
                const right = Number(item.rightQty || 0);
                const qty = unitType === 'Pieces' && (left > 0 || right > 0) ? left + right : Number(item.qty || 0);

                const key = [partyKey, itemPartyCode, rudraCode, unitType, size, finishing].join('||');
                const groupKey = [partyKey, itemPartyCode, rudraCode].join('||');

                if (!productMap.has(key)) {
                    productMap.set(key, {
                        key,
                        groupKey,
                        partyKey,
                        customerName,
                        headerPartyCode: order.partyCode || '',
                        itemPartyCode,
                        rudraCode,
                        unitType,
                        unitShort: normalizeUnitShort(unitType),
                        size,
                        finishing,
                        displayName: formatOrderProductName({
                            ...item,
                            partyCode: itemPartyCode,
                            rudraCode,
                            unitType,
                            size,
                            finishing
                        }),
                        orderEntries: [],
                        dispatchEntries: [],
                        orderItemRefs: []
                    });
                }

                const entry = productMap.get(key);
                if (qty > 0 || entry.orderEntries.length === 0) {
                    entry.orderEntries.push({
                        date: orderDate,
                        qty,
                        leftQty: left,
                        rightQty: right,
                        orderId: order._id,
                        itemId: String(item._id || item.id || idx),
                        piNo: order.piNo,
                        priority: item.priority || 'normal',
                        order
                    });
                }
                entry.orderItemRefs.push({
                    order,
                    itemIndex: idx,
                    itemId: String(item._id || item.id || idx),
                    orderedQty: qty
                });

                const dispatches = itemDispatches[idx] || [];
                dispatches.forEach((d) => entry.dispatchEntries.push(d));

                partyStat.totalOrder += qty;
                partyStat.totalDispatch += dispatches.reduce((s, d) => s + Number(d.qty || 0), 0);
            });
        });

        const sortedRows = Array.from(productMap.values()).sort((a, b) => {
            if (a.partyKey !== b.partyKey) return a.partyKey.localeCompare(b.partyKey);
            if (a.groupKey !== b.groupKey) return a.groupKey.localeCompare(b.groupKey);
            return a.displayName.localeCompare(b.displayName);
        });

        const tabs = Array.from(partyStatsMap.values()).sort((a, b) =>
            a.label.localeCompare(b.label)
        );

        return { allRows: sortedRows, partyTabs: tabs };
    }, [orders, assemblies]);

    // Filter rows by active Party tab, Date Range, Pending Status, and Search Term
    // Matrix columns strictly show ONLY Current Day (Today) & Next Day (Tomorrow)
    const { visibleRows, dateColumns, grandTotals } = useMemo(() => {
        const term = searchTerm.trim().toLowerCase();
        const allowedColumns = [todayIso, tomorrowIso];

        const computed = [];
        allRows.forEach((row) => {
            if (selectedPartyKey !== 'ALL' && row.partyKey !== selectedPartyKey) return;

            if (term) {
                const hay = [
                    row.displayName,
                    row.customerName,
                    row.itemPartyCode,
                    row.rudraCode,
                    row.finishing,
                    row.size,
                    row.orderItemRefs.map((r) => r.order.piNo).join(' ')
                ]
                    .join(' ')
                    .toLowerCase();
                if (!hay.includes(term)) return;
            }

            const filteredOrderEntries = row.orderEntries.filter((e) =>
                inDateRange(e.date, fromDate, toDate)
            );
            const filteredDispatchEntries = row.dispatchEntries.filter((e) =>
                inDateRange(e.date, fromDate, toDate)
            );

            // Exclude rows that have zero activity inside an explicitly set date range
            if ((fromDate || toDate) && filteredOrderEntries.length === 0 && filteredDispatchEntries.length === 0) {
                return;
            }

            const orderQty = filteredOrderEntries.reduce((s, e) => s + Number(e.qty || 0), 0);
            const leftQtySum = filteredOrderEntries.reduce((s, e) => s + Number(e.leftQty || 0), 0);
            const rightQtySum = filteredOrderEntries.reduce((s, e) => s + Number(e.rightQty || 0), 0);
            const dispatchQty = filteredDispatchEntries.reduce((s, e) => s + Number(e.qty || 0), 0);
            const pendingQty = Math.max(0, orderQty - dispatchQty);

            if (pendingFilter === 'pending' && pendingQty <= 0) return;
            if (pendingFilter === 'completed' && (orderQty === 0 || pendingQty > 0)) return;

            const activeCellMap = new Map();
            const sourceList = matrixMode === 'dispatch' ? filteredDispatchEntries : filteredOrderEntries;
            sourceList.forEach((e) => {
                if (!e.date || !allowedColumns.includes(e.date)) return;
                if (!activeCellMap.has(e.date)) {
                    activeCellMap.set(e.date, { qty: 0, leftQty: 0, rightQty: 0, entries: [] });
                }
                const cell = activeCellMap.get(e.date);
                cell.qty += Number(e.qty || 0);
                cell.leftQty += Number(e.leftQty || 0);
                cell.rightQty += Number(e.rightQty || 0);
                cell.entries.push(e);
            });

            computed.push({
                ...row,
                orderQty,
                leftQtySum,
                rightQtySum,
                dispatchQty,
                pendingQty,
                activeCellMap,
                filteredOrderEntries,
                filteredDispatchEntries
            });
        });

        const sortedDates = allowedColumns;

        const totals = {
            orderQty: 0,
            dispatchQty: 0,
            pendingQty: 0,
            byDate: {}
        };
        sortedDates.forEach((d) => {
            totals.byDate[d] = 0;
        });

        computed.forEach((r) => {
            totals.orderQty += r.orderQty;
            totals.dispatchQty += r.dispatchQty;
            totals.pendingQty += r.pendingQty;
            sortedDates.forEach((d) => {
                totals.byDate[d] += r.activeCellMap.get(d)?.qty || 0;
            });
        });

        return { visibleRows: computed, dateColumns: sortedDates, grandTotals: totals };
    }, [allRows, selectedPartyKey, searchTerm, fromDate, toDate, pendingFilter, matrixMode, todayIso, tomorrowIso]);

    const openQuickOrder = (prefill = {}) => {
        const activeTab = partyTabs.find((t) => t.key === selectedPartyKey);
        const custMatch =
            customers.find((c) => c.firmName?.toUpperCase() === (prefill.customerName || activeTab?.label || '').toUpperCase()) ||
            null;
        const requestedDate = prefill.date && isTodayOrNextDayIso(prefill.date) ? prefill.date : todayIso;

        setQuickOrderModal({
            open: true,
            customerName: prefill.customerName || activeTab?.label || '',
            partyCode: prefill.headerPartyCode || custMatch?.partyCode || activeTab?.partyCode || '',
            date: requestedDate,
            itemPartyCode: prefill.itemPartyCode || '',
            rudraCode: prefill.rudraCode || '',
            unitType: prefill.unitType || 'Set',
            size: prefill.size || '',
            finishing: prefill.finishing || '',
            qty: prefill.qty || '',
            leftQty: prefill.leftQty || '',
            rightQty: prefill.rightQty || '',
            priority: 'normal'
        });
    };

    const findPastPartyItemMapping = (clientCode, clientName, { rudraCode, itemPartyCode } = {}) => {
        return findClientProductMapping({
            boms,
            orders,
            partyCode: clientCode,
            partyName: clientName,
            rudraCode,
            partyItemCode: itemPartyCode
        });
    };

    const handleQuickCustomerPick = (firmName) => {
        const match = customers.find((c) => c.firmName?.toLowerCase() === firmName.toLowerCase());
        setQuickOrderModal((prev) => {
            const nextHeader = (match?.partyCode || prev.partyCode || '').trim().toUpperCase();
            const currentItemParty = (prev.itemPartyCode || '').trim().toUpperCase();
            const prevAutoMapped = prev.rudraCode && currentItemParty
                ? findPastPartyItemMapping(prev.partyCode, prev.customerName, { rudraCode: prev.rudraCode })?.partyCode?.toUpperCase() || ''
                : '';
            const past = prev.rudraCode
                ? findPastPartyItemMapping(nextHeader, firmName, { rudraCode: prev.rudraCode })
                : null;
            const nextItemParty = !currentItemParty || (prevAutoMapped && currentItemParty === prevAutoMapped)
                ? (past?.partyCode?.toUpperCase() || '')
                : prev.itemPartyCode;
            return {
                ...prev,
                customerName: firmName,
                partyCode: nextHeader,
                itemPartyCode: nextItemParty
            };
        });
    };

    const handleQuickRudraChange = (val) => {
        const upper = val.toUpperCase();
        const spec = rudraSuggestions.find((p) => p.code === upper);
        setQuickOrderModal((prev) => {
            const headerCode = (prev.partyCode || '').trim().toUpperCase();
            const past = findPastPartyItemMapping(headerCode, prev.customerName, { rudraCode: upper });
            return {
                ...prev,
                rudraCode: upper,
                itemPartyCode: prev.itemPartyCode || past?.partyCode?.toUpperCase() || '',
                size: prev.size || past?.size || spec?.size || '',
                finishing: prev.finishing || past?.finishing || spec?.finishing || ''
            };
        });
    };

    const handleSaveQuickOrder = async (e) => {
        e.preventDefault();
        const isPieces = normalizeUnitType(quickOrderModal.unitType) === 'Pieces';
        const leftVal = Math.max(0, Number(quickOrderModal.leftQty || 0));
        const rightVal = Math.max(0, Number(quickOrderModal.rightQty || 0));
        const totalQty = isPieces && (leftVal > 0 || rightVal > 0)
            ? leftVal + rightVal
            : Number(quickOrderModal.qty || 0);
        if (!quickOrderModal.customerName.trim() || !quickOrderModal.rudraCode.trim() || totalQty <= 0) {
            return;
        }
        setSavingQuickOrder(true);
        try {
            const cust = customers.find(
                (c) => c.firmName?.toLowerCase() === quickOrderModal.customerName.trim().toLowerCase()
            );
            const targetDate = toIsoDateStr(quickOrderModal.date) || todayIso;
            if (!isTodayOrNextDayIso(targetDate)) {
                if (onNotify) onNotify(`Order date can only be Today (${formatSheetDate(todayIso)}) or Next Day (${formatSheetDate(tomorrowIso)})`, 'warning');
                setSavingQuickOrder(false);
                return;
            }
            const cleanItemParty = (quickOrderModal.itemPartyCode || '').trim().toUpperCase();
            const cleanRudra = quickOrderModal.rudraCode.trim().toUpperCase();
            const newItem = {
                partyCode: cleanItemParty,
                rudraCode: cleanRudra,
                unitType: normalizeUnitType(quickOrderModal.unitType),
                size: quickOrderModal.size.trim(),
                finishing: quickOrderModal.finishing.trim().toUpperCase(),
                qty: String(totalQty),
                leftQty: isPieces ? leftVal : 0,
                rightQty: isPieces ? rightVal : 0,
                priority: quickOrderModal.priority || 'normal'
            };

            // If an un-dispatched order already exists for the exact same Customer + Date, append cleanly to it; else create new PI
            const sameDateOrder = orders.find(
                (o) =>
                    o.name?.trim().toLowerCase() === quickOrderModal.customerName.trim().toLowerCase() &&
                    toIsoDateStr(o.date) === targetDate &&
                    o.status !== 'Dispatched'
            );

            if (sameDateOrder && canEdit) {
                await onSaveOrder({
                    ...sameDateOrder,
                    items: [...(sameDateOrder.items || []), newItem]
                });
            } else {
                await onSaveOrder({
                    name: quickOrderModal.customerName.trim(),
                    partyCode: (quickOrderModal.partyCode || cust?.partyCode || '').trim().toUpperCase(),
                    date: targetDate,
                    brandName: cust?.brandName || '',
                    box: cust?.defaultBox || '',
                    city: cust?.city || '',
                    items: [newItem]
                });
            }

            setQuickOrderModal((p) => ({ ...p, open: false }));
            if (onNotify) onNotify('Dated order saved to Party Sheet & PI list!', 'success');
        } catch (err) {
            if (onNotify) onNotify(err.message || 'Failed to save order', 'error');
        } finally {
            setSavingQuickOrder(false);
        }
    };

    const openDispatchModal = (row) => {
        const defaultRef = row.orderItemRefs[row.orderItemRefs.length - 1];
        setDispatchInput({
            orderId: defaultRef?.order?._id || '',
            date: toIsoDateStr(new Date()),
            qty: row.pendingQty > 0 ? String(row.pendingQty) : '',
            note: ''
        });
        setDispatchModalRow(row);
    };

    const handleRecordManualDispatch = async (e) => {
        e.preventDefault();
        if (!dispatchModalRow || !dispatchInput.orderId || Number(dispatchInput.qty) <= 0) return;

        const targetRef = dispatchModalRow.orderItemRefs.find(
            (r) => String(r.order._id) === String(dispatchInput.orderId)
        );
        if (!targetRef) return;

        setSavingDispatch(true);
        try {
            const ord = targetRef.order;
            const addQty = Number(dispatchInput.qty);
            const nextItems = (ord.items || []).map((it, idx) => {
                if (idx !== targetRef.itemIndex) return it;
                const prevLogs = Array.isArray(it.dispatchLogs) ? it.dispatchLogs : [];
                const nextLogs = [
                    ...prevLogs,
                    {
                        date: dispatchInput.date || toIsoDateStr(new Date()),
                        qty: addQty,
                        note: dispatchInput.note.trim()
                    }
                ];
                const totalItemDispatched = nextLogs.reduce((s, l) => s + Number(l.qty || 0), 0);
                return {
                    ...it,
                    dispatchedQty: totalItemDispatched,
                    dispatchLogs: nextLogs
                };
            });

            await onSaveOrder({
                ...ord,
                items: nextItems
            });
            setDispatchModalRow(null);
            if (onNotify) onNotify(`Recorded dispatch of ${addQty} ${dispatchModalRow.unitShort}!`, 'success');
        } catch (err) {
            if (onNotify) onNotify(err.message || 'Failed to update dispatch qty', 'error');
        } finally {
            setSavingDispatch(false);
        }
    };

    const activePartyLabel =
        selectedPartyKey === 'ALL'
            ? 'ALL PARTIES'
            : partyTabs.find((t) => t.key === selectedPartyKey)?.label || selectedPartyKey;

    const clearDates = () => {
        setFromDate('');
        setToDate('');
    };

    return (
        <div className="space-y-3 w-full">
            {/* TOOLBAR & FILTERS */}
            <div className="no-print bg-white rounded-md border border-slate-300 p-2.5 sm:p-3 shadow-2xs space-y-2.5 w-full">
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
                    {/* Search + Date Filters */}
                    <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 flex-1 min-w-0">
                        <div className="relative flex-1 min-w-[140px] xl:max-w-[180px]">
                            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search code, finish..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full pl-8 pr-2 py-1 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-blue-500"
                            />
                        </div>

                        <div className="flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-md px-1.5 py-0.5 text-xs shrink-0">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="text-[10px] font-bold text-slate-500 uppercase">From</span>
                            <input
                                type="date"
                                value={fromDate}
                                onChange={(e) => setFromDate(e.target.value)}
                                className="bg-transparent font-semibold text-slate-700 outline-none text-[11px] w-[108px]"
                            />
                            <span className="text-[10px] font-bold text-slate-500 uppercase ml-0.5">To</span>
                            <input
                                type="date"
                                value={toDate}
                                onChange={(e) => setToDate(e.target.value)}
                                className="bg-transparent font-semibold text-slate-700 outline-none text-[11px] w-[108px]"
                            />
                            {(fromDate || toDate) && (
                                <button
                                    type="button"
                                    onClick={clearDates}
                                    title="Show All Dates"
                                    className="text-slate-400 hover:text-slate-700 ml-0.5"
                                >
                                    <RotateCcw className="w-3 h-3" />
                                </button>
                            )}
                        </div>

                        <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-md border border-slate-300 text-xs shrink-0">
                            <button
                                type="button"
                                onClick={() => setMatrixMode('order')}
                                className={`px-2 py-1 rounded font-bold transition-colors cursor-pointer whitespace-nowrap ${
                                    matrixMode === 'order'
                                        ? 'bg-slate-900 text-white'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                Order
                            </button>
                            <button
                                type="button"
                                onClick={() => setMatrixMode('dispatch')}
                                className={`px-2 py-1 rounded font-bold transition-colors cursor-pointer whitespace-nowrap ${
                                    matrixMode === 'dispatch'
                                        ? 'bg-emerald-700 text-white'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                Dispatch
                            </button>
                        </div>

                        <div className="flex items-center gap-1 text-xs shrink-0">
                            <Filter className="w-3.5 h-3.5 text-slate-400" />
                            <select
                                value={pendingFilter}
                                onChange={(e) => setPendingFilter(e.target.value)}
                                className="px-2 py-1 bg-slate-50 border border-slate-300 rounded-md font-semibold text-slate-700 outline-none cursor-pointer"
                            >
                                <option value="all">All Rows</option>
                                <option value="pending">Pending &gt; 0</option>
                                <option value="completed">Completed</option>
                            </select>
                        </div>
                    </div>

                    {/* Sheet Actions */}
                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap"
                        >
                            <Printer className="w-3.5 h-3.5" /> Print Sheet
                        </button>
                        {canAdd && (
                            <button
                                type="button"
                                onClick={() => openQuickOrder()}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-2xs cursor-pointer whitespace-nowrap"
                            >
                                <Plus className="w-3.5 h-3.5" /> Add Dated Order
                            </button>
                        )}
                    </div>
                </div>

                {/* GOOGLE-SHEETS STYLE PARTY TABS */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-slate-100">
                    <button
                        type="button"
                        onClick={() => setSelectedPartyKey('ALL')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 border transition-colors cursor-pointer ${
                            selectedPartyKey === 'ALL'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-white'
                        }`}
                    >
                        ALL PARTIES ({allRows.length})
                    </button>
                    {partyTabs.map((tab) => {
                        const pending = Math.max(0, tab.totalOrder - tab.totalDispatch);
                        const active = selectedPartyKey === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setSelectedPartyKey(tab.key)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 border transition-colors cursor-pointer ${
                                    active
                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-white'
                                }`}
                            >
                                <span>{tab.label}</span>
                                <span
                                    className={`px-1.5 py-0.2 rounded text-[10px] font-extrabold ${
                                        active
                                            ? 'bg-white/20 text-white'
                                            : pending > 0
                                            ? 'bg-amber-100 text-amber-800'
                                            : 'bg-emerald-100 text-emerald-700'
                                    }`}
                                >
                                    {pending > 0 ? `${pending} P` : 'OK'}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* KPI STRIP FOR SELECTED PARTY & DATES */}
            <div className="no-print grid grid-cols-3 gap-2.5 sm:gap-4">
                <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase">Total Order</span>
                    <span className="text-base sm:text-lg font-black text-slate-900 tabular-nums">
                        {grandTotals.orderQty}
                    </span>
                </div>
                <div className="bg-white rounded-xl border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-emerald-700 uppercase">Dispatched</span>
                    <span className="text-base sm:text-lg font-black text-emerald-700 tabular-nums">
                        {grandTotals.dispatchQty}
                    </span>
                </div>
                <div className="bg-white rounded-xl border border-amber-200 px-3.5 py-2.5 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-700 uppercase">Pending</span>
                    <span className="text-base sm:text-lg font-black text-amber-700 tabular-nums">
                        {grandTotals.pendingQty}
                    </span>
                </div>
            </div>

            {/* EXCEL MATRIX TABLE (Screen) */}
            <div className="no-print bg-white rounded-md border border-slate-400 shadow-2xs overflow-hidden w-full">
                <div className="overflow-x-auto w-full">
                    <table className="w-full border-collapse text-xs text-left" style={{ width: '100%' }}>
                        <thead>
                            <tr className="bg-amber-100 text-slate-900 font-black uppercase text-[11px] border-b-2 border-slate-400">
                                <th className="sticky left-0 z-20 bg-amber-100 px-3 py-2 border-r border-slate-300 min-w-[240px]">
                                    PRODUCT NAME ({activePartyLabel})
                                </th>
                                <th className="px-3 py-2 border-r border-slate-300 text-right w-20 whitespace-nowrap">
                                    ORDER
                                </th>
                                <th className="px-3 py-2 border-r border-slate-300 text-right w-24 whitespace-nowrap">
                                    DISPATCH
                                </th>
                                <th className="px-3 py-2 border-r-2 border-slate-400 text-right w-24 whitespace-nowrap">
                                    PENDING
                                </th>
                                {dateColumns.length === 0 ? (
                                    <th className="px-3 py-2 text-center text-slate-600 font-bold">
                                        {matrixMode === 'dispatch' ? 'NO DISPATCH DATES' : 'NO ORDER DATES'}
                                    </th>
                                ) : (
                                    dateColumns.map((d) => (
                                        <th
                                            key={d}
                                            className="px-2.5 py-2 border-r border-slate-300 text-center min-w-[96px] whitespace-nowrap"
                                        >
                                            <div>{formatSheetDate(d)}</div>
                                            <div className="text-[9px] font-bold text-slate-500">
                                                {d === todayIso ? 'TODAY' : d === tomorrowIso ? 'NEXT DAY' : ''}
                                            </div>
                                        </th>
                                    ))
                                )}
                            </tr>
                        </thead>
                        <tbody>
                            {visibleRows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={4 + Math.max(1, dateColumns.length)}
                                        className="p-10 text-center text-slate-400 font-medium"
                                    >
                                        No matching product orders for {activePartyLabel}
                                        {fromDate || toDate ? ' in this date range' : ''}.
                                    </td>
                                </tr>
                            ) : (
                                visibleRows.map((row, idx) => {
                                    const prevRow = visibleRows[idx - 1];
                                    const showGroupGap = prevRow && prevRow.groupKey !== row.groupKey;

                                    return (
                                        <Fragment key={row.key}>
                                            {showGroupGap && (
                                                <tr className="bg-slate-100/80 h-2.5 border-y border-slate-300">
                                                    <td colSpan={4 + Math.max(1, dateColumns.length)} />
                                                </tr>
                                            )}
                                            <tr className="border-b border-slate-300 hover:bg-blue-50/40 group">
                                                <td className="sticky left-0 z-10 bg-white group-hover:bg-blue-50/40 px-3 py-1.5 border-r border-slate-400 font-bold text-slate-900">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <div className="truncate">{row.displayName}</div>
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                {selectedPartyKey === 'ALL' && (
                                                                    <span className="text-[10px] font-semibold text-indigo-600">
                                                                        {row.customerName}
                                                                    </span>
                                                                )}
                                                                {row.unitType === 'Pieces' && (row.leftQtySum > 0 || row.rightQtySum > 0) && (
                                                                    <span className="text-[10px] font-bold text-teal-700">
                                                                        L:{row.leftQtySum} / R:{row.rightQtySum}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                        {canAdd && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    openQuickOrder({
                                                                        customerName: row.customerName,
                                                                        headerPartyCode: row.headerPartyCode,
                                                                        itemPartyCode: row.itemPartyCode,
                                                                        rudraCode: row.rudraCode,
                                                                        unitType: row.unitType,
                                                                        size: row.size,
                                                                        finishing: row.finishing
                                                                    })
                                                                }
                                                                title="Add dated order for this product"
                                                                className="opacity-0 group-hover:opacity-100 p-1 rounded bg-blue-50 text-blue-600 hover:bg-blue-100 shrink-0 cursor-pointer transition-opacity"
                                                            >
                                                                <Plus className="w-3 h-3" />
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-1.5 border-r border-slate-300 text-right font-extrabold text-slate-900 tabular-nums">
                                                    {row.orderQty}
                                                </td>
                                                <td className="px-3 py-1.5 border-r border-slate-300 text-right font-extrabold text-emerald-700 tabular-nums">
                                                    <div className="inline-flex items-center gap-1 justify-end">
                                                        <span>{row.dispatchQty}</span>
                                                        {canEdit && (
                                                            <button
                                                                type="button"
                                                                onClick={() => openDispatchModal(row)}
                                                                title="Record / View Dispatch Qty"
                                                                className="opacity-60 hover:opacity-100 p-0.5 text-emerald-700 hover:bg-emerald-100 rounded cursor-pointer"
                                                            >
                                                                <Truck className="w-3 h-3" />
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                                <td
                                                    className={`px-3 py-1.5 border-r-2 border-slate-400 text-right font-black tabular-nums ${
                                                        row.pendingQty > 0
                                                            ? 'bg-amber-50/70 text-amber-800'
                                                            : 'text-emerald-700'
                                                    }`}
                                                >
                                                    {row.pendingQty}
                                                </td>
                                                {dateColumns.length === 0 ? (
                                                    <td className="px-3 py-1.5 text-center text-slate-300">-</td>
                                                ) : (
                                                    dateColumns.map((d) => {
                                                        const cell = row.activeCellMap.get(d);
                                                        if (!cell || cell.qty <= 0) {
                                                            return (
                                                                <td
                                                                    key={d}
                                                                    onClick={() => {
                                                                        if (matrixMode === 'order' && canAdd) {
                                                                            openQuickOrder({
                                                                                customerName: row.customerName,
                                                                                headerPartyCode: row.headerPartyCode,
                                                                                itemPartyCode: row.itemPartyCode,
                                                                                rudraCode: row.rudraCode,
                                                                                unitType: row.unitType,
                                                                                size: row.size,
                                                                                finishing: row.finishing,
                                                                                date: d
                                                                            });
                                                                        }
                                                                    }}
                                                                    className={`px-2 py-1.5 border-r border-slate-200 text-center text-slate-300 ${
                                                                        matrixMode === 'order' && canAdd
                                                                            ? 'hover:bg-blue-50 cursor-pointer'
                                                                            : ''
                                                                    }`}
                                                                >
                                                                    {matrixMode === 'order' && canAdd ? (
                                                                        <span className="opacity-0 group-hover:opacity-100 text-[10px] text-blue-500 font-bold">
                                                                            +
                                                                        </span>
                                                                    ) : (
                                                                        ''
                                                                    )}
                                                                </td>
                                                            );
                                                        }

                                                        return (
                                                            <td
                                                                key={d}
                                                                onClick={() =>
                                                                    setCellDetail({
                                                                        row,
                                                                        date: d,
                                                                        mode: matrixMode,
                                                                        cell
                                                                    })
                                                                }
                                                                className={`px-2 py-1.5 border-r border-slate-200 text-right font-bold tabular-nums cursor-pointer transition-colors ${
                                                                    matrixMode === 'dispatch'
                                                                        ? 'bg-emerald-50/40 text-emerald-800 hover:bg-emerald-100'
                                                                        : 'bg-blue-50/30 text-slate-900 hover:bg-blue-100'
                                                                }`}
                                                            >
                                                                {cell.qty}
                                                            </td>
                                                        );
                                                    })
                                                )}
                                            </tr>
                                        </Fragment>
                                    );
                                })
                            )}
                        </tbody>
                        {visibleRows.length > 0 && (
                            <tfoot>
                                <tr className="bg-slate-800 text-white font-black text-xs border-t-2 border-slate-400">
                                    <td className="sticky left-0 z-10 bg-slate-800 px-3 py-2 border-r border-slate-600">
                                        TOTAL ({visibleRows.length} Products)
                                    </td>
                                    <td className="px-3 py-2 border-r border-slate-600 text-right tabular-nums">
                                        {grandTotals.orderQty}
                                    </td>
                                    <td className="px-3 py-2 border-r border-slate-600 text-right text-emerald-300 tabular-nums">
                                        {grandTotals.dispatchQty}
                                    </td>
                                    <td className="px-3 py-2 border-r-2 border-slate-600 text-right text-amber-300 tabular-nums">
                                        {grandTotals.pendingQty}
                                    </td>
                                    {dateColumns.length === 0 ? (
                                        <td />
                                    ) : (
                                        dateColumns.map((d) => (
                                            <td
                                                key={d}
                                                className="px-2 py-2 border-r border-slate-700 text-right tabular-nums"
                                            >
                                                {grandTotals.byDate[d] || 0}
                                            </td>
                                        ))
                                    )}
                                </tr>
                            </tfoot>
                        )}
                    </table>
                </div>
            </div>

            {/* PRINT-ONLY EXCEL LEDGER SHEET */}
            <div className="print-only p-2 text-slate-950 text-[9px]">
                <div className="flex justify-between items-center border-b-2 border-slate-900 pb-1.5 mb-2">
                    <div>
                        <h1 className="text-base font-black uppercase">
                            Rudra ERP — Party Order Date Sheet ({activePartyLabel})
                        </h1>
                        <p className="text-[10px] text-slate-700">
                            View: {matrixMode === 'dispatch' ? 'Dispatch Dates' : 'Order Dates'}
                            {fromDate || toDate
                                ? ` • Range: ${fromDate ? formatSheetDate(fromDate) : 'Start'} to ${toDate ? formatSheetDate(toDate) : 'Latest'}`
                                : ' • All Dates'}
                        </p>
                    </div>
                    <div className="text-right font-bold text-[10px]">
                        Order: {grandTotals.orderQty} | Dispatch: {grandTotals.dispatchQty} | Pending:{' '}
                        {grandTotals.pendingQty}
                    </div>
                </div>
                <table className="w-full border-collapse border-2 border-slate-900">
                    <thead>
                        <tr className="bg-[#fff200] font-black uppercase">
                            <th className="border border-slate-900 px-1.5 py-1 text-left">
                                PRODUCT NAME ({activePartyLabel})
                            </th>
                            <th className="border border-slate-900 px-1.5 py-1 text-right">ORDER</th>
                            <th className="border border-slate-900 px-1.5 py-1 text-right">DISPATCH</th>
                            <th className="border border-slate-900 px-1.5 py-1 text-right">PENDING</th>
                            {dateColumns.map((d) => (
                                <th key={d} className="border border-slate-900 px-1 py-1 text-center whitespace-nowrap">
                                    {formatSheetDate(d)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {visibleRows.map((row) => (
                            <tr key={row.key}>
                                <td className="border border-slate-900 px-1.5 py-0.5 font-bold">
                                    {row.displayName}
                                    {selectedPartyKey === 'ALL' ? ` — ${row.customerName}` : ''}
                                </td>
                                <td className="border border-slate-900 px-1.5 py-0.5 text-right font-bold">
                                    {row.orderQty}
                                </td>
                                <td className="border border-slate-900 px-1.5 py-0.5 text-right">
                                    {row.dispatchQty}
                                </td>
                                <td className="border border-slate-900 px-1.5 py-0.5 text-right font-bold">
                                    {row.pendingQty}
                                </td>
                                {dateColumns.map((d) => (
                                    <td key={d} className="border border-slate-900 px-1 py-0.5 text-right">
                                        {row.activeCellMap.get(d)?.qty || ''}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        <tr className="bg-slate-200 font-black">
                            <td className="border border-slate-900 px-1.5 py-1">TOTAL</td>
                            <td className="border border-slate-900 px-1.5 py-1 text-right">{grandTotals.orderQty}</td>
                            <td className="border border-slate-900 px-1.5 py-1 text-right">{grandTotals.dispatchQty}</td>
                            <td className="border border-slate-900 px-1.5 py-1 text-right">{grandTotals.pendingQty}</td>
                            {dateColumns.map((d) => (
                                <td key={d} className="border border-slate-900 px-1 py-1 text-right">
                                    {grandTotals.byDate[d] || 0}
                                </td>
                            ))}
                        </tr>
                    </tfoot>
                </table>
            </div>

            {/* QUICK DATED ORDER MODAL */}
            {quickOrderModal.open && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-xl w-full max-w-lg shadow-2xl overflow-hidden">
                        <div className="px-5 py-3.5 bg-slate-900 text-white flex justify-between items-center">
                            <h3 className="font-bold text-sm uppercase tracking-wide">
                                Add Dated Product Order
                            </h3>
                            <button
                                type="button"
                                onClick={() => setQuickOrderModal((p) => ({ ...p, open: false }))}
                            >
                                <X className="w-4 h-4 text-slate-300" />
                            </button>
                        </div>
                        <form onSubmit={handleSaveQuickOrder} className="p-5 space-y-3 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="font-bold text-slate-600 block mb-1">
                                        Customer / Party *
                                    </label>
                                    <input
                                        list="pos-customers"
                                        type="text"
                                        required
                                        value={quickOrderModal.customerName}
                                        onChange={(e) => handleQuickCustomerPick(e.target.value)}
                                        placeholder="e.g. OSWAL / EAGLE"
                                        className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-semibold outline-none focus:border-blue-500"
                                    />
                                    <datalist id="pos-customers">
                                        {customers.map((c) => (
                                            <option key={c._id} value={c.firmName} />
                                        ))}
                                    </datalist>
                                </div>
                                <div>
                                    <div className="flex items-center justify-between mb-1">
                                        <label className="font-bold text-slate-600">
                                            Order Date * (Today / Next Day)
                                        </label>
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => setQuickOrderModal((p) => ({ ...p, date: todayIso }))}
                                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                                    quickOrderModal.date === todayIso ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                                                }`}
                                            >
                                                Today
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setQuickOrderModal((p) => ({ ...p, date: tomorrowIso }))}
                                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                                    quickOrderModal.date === tomorrowIso ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                                                }`}
                                            >
                                                Next Day
                                            </button>
                                        </div>
                                    </div>
                                    <input
                                        type="date"
                                        required
                                        min={todayIso}
                                        max={tomorrowIso}
                                        value={quickOrderModal.date}
                                        onChange={(e) =>
                                            setQuickOrderModal((p) => ({ ...p, date: e.target.value }))
                                        }
                                        className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-semibold outline-none focus:border-blue-500"
                                    />
                                </div>
                            </div>

                            {/* Format Flow: 1. Party Item Code -> 2. Company (Rudra) -> 3. Size -> 4. Finish -> 5. Pieces/Set -> Qty (L/R if Pieces) */}
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="font-bold text-slate-600 block mb-1">
                                        1. Party Item Code
                                    </label>
                                    <input
                                        list="pos-party-item-codes"
                                        type="text"
                                        value={quickOrderModal.itemPartyCode}
                                        onChange={(e) => {
                                            const val = e.target.value.toUpperCase();
                                            setQuickOrderModal((p) => {
                                                const past = !p.rudraCode
                                                    ? findPastPartyItemMapping(p.partyCode, p.customerName, { itemPartyCode: val })
                                                    : null;
                                                return {
                                                    ...p,
                                                    itemPartyCode: val,
                                                    rudraCode: p.rudraCode || past?.rudraCode?.toUpperCase() || '',
                                                    size: p.size || past?.size || '',
                                                    finishing: p.finishing || past?.finishing || ''
                                                };
                                            });
                                        }}
                                        placeholder="e.g. 178332 (separate from client code)"
                                        className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-bold uppercase outline-none focus:border-blue-500"
                                    />
                                    <span className="block text-[10px] text-slate-500 mt-0.5">
                                        Client Party Code: <strong>{quickOrderModal.partyCode || '-'}</strong>
                                    </span>
                                    <datalist id="pos-party-item-codes">
                                        {quickPartyItemSuggestions.map((s) => (
                                            <option key={s.code} value={s.code}>
                                                {s.rudraCode ? `(${s.rudraCode}) ` : ''}{s.size} {s.finishing}
                                            </option>
                                        ))}
                                    </datalist>
                                </div>
                                <div>
                                    <label className="font-bold text-slate-600 block mb-1">
                                        2. Company (Rudra Code) *
                                    </label>
                                    <input
                                        list="pos-rudra-codes"
                                        type="text"
                                        required
                                        value={quickOrderModal.rudraCode}
                                        onChange={(e) => handleQuickRudraChange(e.target.value)}
                                        placeholder="e.g. 9024"
                                        className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-bold text-indigo-700 uppercase outline-none focus:border-blue-500"
                                    />
                                    <datalist id="pos-rudra-codes">
                                        {rudraSuggestions.map((r) => (
                                            <option key={r.code} value={r.code}>
                                                {r.name}
                                            </option>
                                        ))}
                                    </datalist>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="font-bold text-slate-600 block mb-1">
                                        3. Size / Option
                                    </label>
                                    <input
                                        list="pos-variants"
                                        type="text"
                                        value={quickOrderModal.size}
                                        onChange={(e) =>
                                            setQuickOrderModal((p) => ({ ...p, size: e.target.value }))
                                        }
                                        placeholder='e.g. MH, R.SIDE, 12"'
                                        className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-semibold outline-none focus:border-blue-500"
                                    />
                                    <datalist id="pos-variants">
                                        {OPTION_SUGGESTIONS.map((v) => (
                                            <option key={v} value={v} />
                                        ))}
                                    </datalist>
                                </div>
                                <div>
                                    <label className="font-bold text-slate-600 block mb-1">
                                        4. Finish
                                    </label>
                                    <input
                                        list="pos-finishes"
                                        type="text"
                                        value={quickOrderModal.finishing}
                                        onChange={(e) =>
                                            setQuickOrderModal((p) => ({ ...p, finishing: e.target.value }))
                                        }
                                        placeholder="e.g. AB GLOSSY"
                                        className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-semibold uppercase outline-none focus:border-blue-500"
                                    />
                                    <datalist id="pos-finishes">
                                        {FINISH_SUGGESTIONS.map((f) => (
                                            <option key={f} value={f} />
                                        ))}
                                    </datalist>
                                </div>
                                <div>
                                    <label className="font-bold text-slate-600 block mb-1">
                                        5. Pieces / Set *
                                    </label>
                                    <select
                                        value={quickOrderModal.unitType}
                                        onChange={(e) =>
                                            setQuickOrderModal((p) => {
                                                const nextUnit = e.target.value;
                                                if (nextUnit === 'Set') {
                                                    const sum = (Number(p.leftQty || 0) + Number(p.rightQty || 0)) || Number(p.qty || 0);
                                                    return { ...p, unitType: nextUnit, qty: sum ? String(sum) : p.qty, leftQty: '', rightQty: '' };
                                                }
                                                return { ...p, unitType: nextUnit };
                                            })
                                        }
                                        className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-bold text-slate-800 outline-none focus:border-blue-500"
                                    >
                                        {UNIT_OPTIONS.map((u) => (
                                            <option key={u.value} value={u.value}>
                                                {u.label} ({u.short})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            {normalizeUnitType(quickOrderModal.unitType) === 'Pieces' ? (
                                <div className="grid grid-cols-3 gap-3 p-2.5 bg-teal-50/70 border border-teal-200 rounded-lg items-end">
                                    <div>
                                        <label className="font-bold text-slate-700 block mb-1">
                                            Left Qty (L) *
                                        </label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={quickOrderModal.leftQty}
                                            onChange={(e) => {
                                                const leftVal = e.target.value;
                                                setQuickOrderModal((p) => ({
                                                    ...p,
                                                    leftQty: leftVal,
                                                    qty: String((Number(leftVal) || 0) + (Number(p.rightQty) || 0))
                                                }));
                                            }}
                                            placeholder=""
                                            className="w-full px-3 py-1.5 border border-teal-300 rounded-md font-black text-slate-900 bg-white outline-none focus:border-teal-600"
                                        />
                                    </div>
                                    <div>
                                        <label className="font-bold text-slate-700 block mb-1">
                                            Right Qty (R) *
                                        </label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={quickOrderModal.rightQty}
                                            onChange={(e) => {
                                                const rightVal = e.target.value;
                                                setQuickOrderModal((p) => ({
                                                    ...p,
                                                    rightQty: rightVal,
                                                    qty: String((Number(p.leftQty) || 0) + (Number(rightVal) || 0))
                                                }));
                                            }}
                                            placeholder=""
                                            className="w-full px-3 py-1.5 border border-teal-300 rounded-md font-black text-slate-900 bg-white outline-none focus:border-teal-600"
                                        />
                                    </div>
                                    <div className="bg-white px-3 py-1.5 border border-teal-300 rounded-md text-center">
                                        <div className="text-[10px] font-bold text-slate-500 uppercase">Total PCS</div>
                                        <div className="text-sm font-black text-[#0f2942] tabular-nums">
                                            {(Number(quickOrderModal.leftQty || 0) + Number(quickOrderModal.rightQty || 0)) || Number(quickOrderModal.qty || 0)}
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div>
                                    <label className="font-bold text-slate-600 block mb-1">
                                        6. Qty ({normalizeUnitShort(quickOrderModal.unitType)}) *
                                    </label>
                                    <input
                                        type="number"
                                        min="1"
                                        required
                                        value={quickOrderModal.qty}
                                        onChange={(e) =>
                                            setQuickOrderModal((p) => ({ ...p, qty: e.target.value }))
                                        }
                                        placeholder="e.g. 24"
                                        className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-black text-slate-900 outline-none focus:border-blue-500"
                                    />
                                </div>
                            )}

                            <div className="p-2.5 bg-yellow-50 border border-yellow-300 rounded-lg text-[11px] font-bold text-slate-800">
                                Preview:{' '}
                                <span className="text-indigo-700">
                                    {formatOrderProductName({
                                        partyCode: quickOrderModal.itemPartyCode,
                                        rudraCode: quickOrderModal.rudraCode,
                                        unitType: quickOrderModal.unitType,
                                        size: quickOrderModal.size,
                                        finishing: quickOrderModal.finishing
                                    })}
                                </span>{' '}
                                <span className="text-slate-600">({formatOrderQty(quickOrderModal)})</span>
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setQuickOrderModal((p) => ({ ...p, open: false }))}
                                    className="px-4 py-1.5 border border-slate-300 rounded-md font-semibold text-slate-600"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingQuickOrder}
                                    className="inline-flex items-center gap-1 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-bold disabled:opacity-50"
                                >
                                    <Check className="w-3.5 h-3.5" /> Save Order
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* QUICK DISPATCH LOG MODAL */}
            {dispatchModalRow && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-xl w-full max-w-md shadow-2xl overflow-hidden text-xs">
                        <div className="px-5 py-3.5 bg-emerald-700 text-white flex justify-between items-center">
                            <h3 className="font-bold text-sm">
                                Dispatch Tracking — {dispatchModalRow.displayName}
                            </h3>
                            <button type="button" onClick={() => setDispatchModalRow(null)}>
                                <X className="w-4 h-4 text-emerald-100" />
                            </button>
                        </div>
                        <div className="p-5 space-y-4">
                            <div className="grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-center font-bold">
                                <div>
                                    <div className="text-[10px] text-slate-500 uppercase">Order</div>
                                    <div className="text-sm text-slate-900">{dispatchModalRow.orderQty}</div>
                                </div>
                                <div>
                                    <div className="text-[10px] text-emerald-700 uppercase">Dispatched</div>
                                    <div className="text-sm text-emerald-700">{dispatchModalRow.dispatchQty}</div>
                                </div>
                                <div>
                                    <div className="text-[10px] text-amber-700 uppercase">Pending</div>
                                    <div className="text-sm text-amber-700">{dispatchModalRow.pendingQty}</div>
                                </div>
                            </div>

                            {dispatchModalRow.filteredDispatchEntries.length > 0 && (
                                <div className="space-y-1 max-h-32 overflow-y-auto">
                                    <div className="text-[10px] font-bold text-slate-500 uppercase">
                                        Dispatch History
                                    </div>
                                    {dispatchModalRow.filteredDispatchEntries.map((d, idx) => (
                                        <div
                                            key={idx}
                                            className="flex items-center justify-between px-2.5 py-1.5 bg-emerald-50/50 border border-emerald-200 rounded"
                                        >
                                            <span>
                                                <strong>{formatSheetDate(d.date)}</strong> • {d.piNo}{' '}
                                                {d.batchNo ? `(${d.batchNo})` : `(${d.source})`}
                                            </span>
                                            <span className="font-black text-emerald-800">{d.qty}</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <form onSubmit={handleRecordManualDispatch} className="space-y-2.5 border-t pt-3">
                                <div className="text-[10px] font-bold text-slate-500 uppercase">
                                    Record Partial / Direct Dispatch Entry
                                </div>
                                <div>
                                    <label className="font-semibold text-slate-600 block mb-1">Target PI Order</label>
                                    <select
                                        value={dispatchInput.orderId}
                                        onChange={(e) => setDispatchInput((p) => ({ ...p, orderId: e.target.value }))}
                                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-semibold"
                                    >
                                        {dispatchModalRow.orderItemRefs.map((ref) => (
                                            <option key={ref.order._id} value={ref.order._id}>
                                                {ref.order.piNo} ({formatSheetDate(toIsoDateStr(ref.order.date))}) — {ref.orderedQty} {dispatchModalRow.unitShort}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="grid grid-cols-2 gap-2.5">
                                    <div>
                                        <label className="font-semibold text-slate-600 block mb-1">Dispatch Date</label>
                                        <input
                                            type="date"
                                            value={dispatchInput.date}
                                            onChange={(e) => setDispatchInput((p) => ({ ...p, date: e.target.value }))}
                                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-semibold"
                                        />
                                    </div>
                                    <div>
                                        <label className="font-semibold text-slate-600 block mb-1">
                                            Qty Dispatched
                                        </label>
                                        <input
                                            type="number"
                                            min="1"
                                            required
                                            value={dispatchInput.qty}
                                            onChange={(e) => setDispatchInput((p) => ({ ...p, qty: e.target.value }))}
                                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-bold"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="font-semibold text-slate-600 block mb-1">Note / LR (Optional)</label>
                                    <input
                                        type="text"
                                        value={dispatchInput.note}
                                        onChange={(e) => setDispatchInput((p) => ({ ...p, note: e.target.value }))}
                                        placeholder="e.g. Partial dispatch by Tempo"
                                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                                    />
                                </div>
                                <div className="flex justify-end gap-2 pt-1">
                                    <button
                                        type="button"
                                        onClick={() => setDispatchModalRow(null)}
                                        className="px-3 py-1.5 border border-slate-300 rounded font-semibold"
                                    >
                                        Close
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={savingDispatch}
                                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold disabled:opacity-50"
                                    >
                                        Save Dispatch Qty
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* DATE CELL INSPECTION MODAL */}
            {cellDetail && (
                <div className="fixed inset-0 bg-black/45 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-xl w-full max-w-md shadow-2xl overflow-hidden text-xs">
                        <div className="px-5 py-3 bg-slate-900 text-white flex justify-between items-center">
                            <div>
                                <h3 className="font-bold text-sm">{cellDetail.row.displayName}</h3>
                                <p className="text-[11px] text-slate-300">
                                    {cellDetail.mode === 'dispatch' ? 'Dispatch' : 'Order'} Date:{' '}
                                    {formatSheetDate(cellDetail.date)} • Qty: {cellDetail.cell.qty}
                                </p>
                            </div>
                            <button type="button" onClick={() => setCellDetail(null)}>
                                <X className="w-4 h-4 text-slate-300" />
                            </button>
                        </div>
                        <div className="p-4 space-y-2 max-h-72 overflow-y-auto">
                            {cellDetail.cell.entries.map((entry, idx) => (
                                <div
                                    key={idx}
                                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-slate-50"
                                >
                                    <div>
                                        <div className="font-bold text-slate-800">
                                            {entry.piNo || 'Order'} {entry.batchNo ? `(${entry.batchNo})` : ''}
                                        </div>
                                        <div className="text-[11px] text-slate-500">
                                            Qty: <strong>{entry.qty}</strong> {cellDetail.row.unitShort}
                                            {(Number(entry.leftQty || 0) > 0 || Number(entry.rightQty || 0) > 0) && (
                                                <span className="ml-1 font-bold text-teal-700">(L:{entry.leftQty || 0} / R:{entry.rightQty || 0})</span>
                                            )}
                                            {entry.city ? ` • ${entry.city}` : ''}
                                            {entry.transport ? ` • ${entry.transport}` : ''}
                                        </div>
                                    </div>
                                    {entry.order && (
                                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                            {canEdit && onEditOrder && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setCellDetail(null);
                                                        onEditOrder(entry.order);
                                                    }}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-200 text-slate-800 hover:bg-slate-300 rounded font-bold cursor-pointer"
                                                >
                                                    <Edit2 className="w-3 h-3" /> Edit
                                                </button>
                                            )}
                                            {canDelete && onDeleteOrder && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setCellDetail(null);
                                                        onDeleteOrder(entry.order);
                                                    }}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-50 text-red-600 hover:bg-red-100 rounded font-bold cursor-pointer"
                                                >
                                                    <Trash2 className="w-3 h-3" /> Delete
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setCellDetail(null);
                                                    onOpenOrderDetail(entry.order);
                                                }}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded font-bold cursor-pointer"
                                            >
                                                View PI <ExternalLink className="w-3 h-3" />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ))}
                            {cellDetail.mode === 'order' && canAdd && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const r = cellDetail.row;
                                        const d = cellDetail.date;
                                        setCellDetail(null);
                                        openQuickOrder({
                                            customerName: r.customerName,
                                            headerPartyCode: r.headerPartyCode,
                                            itemPartyCode: r.itemPartyCode,
                                            rudraCode: r.rudraCode,
                                            unitType: r.unitType,
                                            size: r.size,
                                            finishing: r.finishing,
                                            date: d
                                        });
                                    }}
                                    className="w-full py-2 border border-dashed border-blue-400 text-blue-600 font-bold rounded-lg hover:bg-blue-50 cursor-pointer"
                                >
                                    + Add Another Order on {formatSheetDate(cellDetail.date)}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
