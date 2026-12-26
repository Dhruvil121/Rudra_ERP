import React, { useMemo, useState } from 'react';
import {
    Bookmark,
    Calendar,
    ChevronDown,
    ChevronUp,
    Layers,
    Plus,
    Printer,
    Trash2
} from 'lucide-react';
import {
    deleteRouteCardTemplate,
    findMatchingRouteCardTemplate
} from '../../config/routeCardTemplates';

const getTodayStr = () => {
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

const computeDaysDiff = (startStr, endStr) => {
    if (!startStr || !endStr) return '-';
    const s = new Date(startStr);
    const e = new Date(endStr);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return '-';
    const days = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
    return days >= 0 ? `${days} Days` : '-';
};

const SECTION_DEFAULT_ORDER = ['HANDLE', 'HANDLE/LEG', 'FACHRI', 'DABBI', 'GENERAL'];

const nz = (v) => (v === 0 || v === '0' || v === '' || v === null || v === undefined ? '' : v);

// eslint-disable-next-line react-refresh/only-export-components
export function resolveRouteCardBomParts({ bomInHouseParts = [], routeCardMeta = {}, headerPlanQty = '' }) {
    const savedRows = Array.isArray(routeCardMeta?.bomPartRows) ? routeCardMeta.bomPartRows : [];
    const numPlan = Number(headerPlanQty) || 0;

    const findSaved = (partKey, normName, idx) => {
        const byKey = savedRows.find((r) => r && r.partKey === partKey);
        if (byKey) return byKey;
        const byName = savedRows.find((r) => r && String(r.fieldName || '').trim().toUpperCase() === normName);
        if (byName) return byName;
        const atIdx = savedRows[idx];
        if (atIdx && String(atIdx.fieldName || '').trim().toUpperCase() === normName) return atIdx;
        return null;
    };

    const validBomParts = (Array.isArray(bomInHouseParts) ? bomInHouseParts : [])
        .filter((p) => p && String(p.fieldName || '').trim() !== '');

    if (validBomParts.length > 0) {
        const seenCounts = new Map();
        return validBomParts.map((part, idx) => {
            const cleanName = String(part.fieldName || '').trim();
            const normName = cleanName.toUpperCase();
            const count = (seenCounts.get(normName) || 0) + 1;
            seenCounts.set(normName, count);
            const partKey = count > 1 ? `${normName}#${count}` : normName;

            const saved = findSaved(partKey, normName, idx);
            const qtyPerSet = Number(part.qtyPerSet ?? part.qtyInPieces ?? part.qtyPerUnit ?? 0);
            const autoPlanQty = qtyPerSet > 0 && numPlan > 0 ? Number((qtyPerSet * numPlan).toFixed(2)) : '';
            const useManualPlan =
                Boolean(saved?.planQtyManual) && saved?.planQty !== '' && saved?.planQty !== undefined;

            return {
                partKey,
                fieldName: cleanName,
                qtyPerSet,
                planQty: useManualPlan ? nz(saved.planQty) : autoPlanQty,
                planQtyManual: useManualPlan,
                produceQty: nz(saved?.produceQty),
                rej: nz(saved?.rej),
                noOfDish: nz(saved?.noOfDish),
                qtyInEachDish: nz(saved?.qtyInEachDish)
            };
        });
    }

    if (savedRows.length > 0) {
        return savedRows
            .filter((r) => r && String(r.fieldName || '').trim() !== '')
            .map((r, idx) => {
                const cleanName = String(r.fieldName || '').trim();
                const normName = cleanName.toUpperCase();
                const qtyPerSet = Number(r.qtyPerSet || 0);
                const useManualPlan =
                    Boolean(r.planQtyManual) && r.planQty !== '' && r.planQty !== undefined;
                const autoPlanQty = qtyPerSet > 0 && numPlan > 0 ? Number((qtyPerSet * numPlan).toFixed(2)) : '';
                return {
                    partKey: r.partKey || `${normName}#${idx + 1}`,
                    fieldName: cleanName,
                    qtyPerSet,
                    planQty: useManualPlan || qtyPerSet <= 0 ? nz(r.planQty) : autoPlanQty,
                    planQtyManual: useManualPlan,
                    produceQty: nz(r.produceQty),
                    rej: nz(r.rej),
                    noOfDish: nz(r.noOfDish),
                    qtyInEachDish: nz(r.qtyInEachDish)
                };
            });
    }

    return [];
}

// eslint-disable-next-line react-refresh/only-export-components
export function recalcBomPartRowsForPlanQty(bomPartRows, nextPlanQty) {
    if (!Array.isArray(bomPartRows) || bomPartRows.length === 0) return bomPartRows;
    const numPlan =
        nextPlanQty === '' || nextPlanQty === null || nextPlanQty === undefined
            ? 0
            : Math.max(0, Number(nextPlanQty) || 0);
    return bomPartRows.map((row) => {
        const qtyPerSet = Number(row?.qtyPerSet || 0);
        return {
            ...row,
            planQtyManual: false,
            planQty: qtyPerSet > 0 && numPlan > 0 ? Number((qtyPerSet * numPlan).toFixed(2)) : ''
        };
    });
}

const formatPrintDate = (val) => {
    if (!val) return '';
    const str = String(val).trim();
    const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
    return str;
};

const groupStepsBySection = (sequence) => {
    const buckets = new Map();
    (sequence || []).forEach((step) => {
        const sec =
            String(step.partSection || step.fields?.partSection || 'GENERAL')
                .toUpperCase()
                .trim() || 'GENERAL';
        if (!buckets.has(sec)) buckets.set(sec, []);
        buckets.get(sec).push(step);
    });
    const sortedKeys = Array.from(buckets.keys()).sort((a, b) => {
        const ia = SECTION_DEFAULT_ORDER.indexOf(a);
        const ib = SECTION_DEFAULT_ORDER.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.localeCompare(b);
    });
    return sortedKeys.map((sec) => ({ section: sec, steps: buckets.get(sec) }));
};

const resolveRouteCardHeader = ({
    order,
    activeVariant,
    routeCardMeta = {},
    resolvedDefaults = {},
    sectionGroups = [],
    defaultOrderQty = 0
}) => {
    const jobNo = routeCardMeta.jobNo || order?.piNo || '-';
    const logoName = routeCardMeta.logo || order?.brandName || '';
    const partyCode = routeCardMeta.partyCode || resolvedDefaults.partyCode || order?.partyCode || '';
    const rawItemCode = routeCardMeta.itemCode ?? resolvedDefaults.itemCode ?? activeVariant?.itemPartyCode ?? '';
    const itemCode =
        String(rawItemCode || '').trim().toUpperCase() !== String(partyCode || '').trim().toUpperCase()
            ? rawItemCode
            : '';
    const size = routeCardMeta.size ?? resolvedDefaults.size ?? activeVariant?.rawSize ?? order?.items?.[0]?.size ?? '';

    const defaultPartCode =
        resolvedDefaults.partCode || activeVariant?.rudraCode || order?.items?.[0]?.rudraCode || '';
    let partCode = routeCardMeta.partCode || defaultPartCode;
    // If legacy saved partCode mashed "9046 ROSE" together while Size is now shown separately, strip trailing size cleanly
    if (size && defaultPartCode && partCode.toUpperCase() === `${defaultPartCode} ${size}`.trim().toUpperCase()) {
        partCode = defaultPartCode;
    }

    const finishName =
        routeCardMeta.finish || resolvedDefaults.finish || activeVariant?.finishing || order?.items?.[0]?.finishing || '';
    const planQty =
        routeCardMeta.planQty !== undefined && routeCardMeta.planQty !== ''
            ? routeCardMeta.planQty
            : defaultOrderQty;

    let liveTotalProd = 0;
    if (routeCardMeta.totalProd !== undefined && routeCardMeta.totalProd !== '') {
        liveTotalProd = routeCardMeta.totalProd;
    } else if (sectionGroups.length > 0) {
        const primary = sectionGroups[0].steps;
        const last = primary[primary.length - 1];
        liveTotalProd = Number(last?.fields?.output ?? last?.fields?.extra ?? 0);
    }

    return {
        jobNo,
        logoName,
        partyCode,
        itemCode,
        partCode,
        size,
        finishName,
        planQty: nz(planQty),
        liveTotalProd: nz(liveTotalProd),
        totalDaysLabel: computeDaysDiff(routeCardMeta.startDate, routeCardMeta.endDate),
        rHallLabel: routeCardMeta.rHallLabel || 'R-HALL',
        kHallLabel: routeCardMeta.kHallLabel || 'K-HALL',
        rHallNoOfDish: nz(routeCardMeta.rHallNoOfDish ?? routeCardMeta.noOfDish),
        rHallQtyEachDish: nz(routeCardMeta.rHallQtyEachDish ?? routeCardMeta.qtyEachDish)
    };
};

export default function RouteCardView({
    order,
    activeVariant,
    sequence,
    routeCardMeta,
    resolvedDefaults = {},
    bomInHouseParts = [],
    onUpdateMeta,
    onFieldChange,
    onStepUpdate,
    onOperatorCommit,
    onAddSectionStep,
    onRemoveStep,
    routeCardTemplates,
    onApplyRouteCardTemplate,
    onSaveRouteCardTemplate,
    onRefreshTemplates,
    operatorsByProcess = {},
    defaultOrderQty = 0,
    isDispatched = false,
    canSave = false
}) {
    const [selectedTemplateId, setSelectedTemplateId] = useState('');
    const [singleSectionOnly, setSingleSectionOnly] = useState(false);
    const [showExtraHeader, setShowExtraHeader] = useState(true);
    const [showSaveTpl, setShowSaveTpl] = useState(false);
    const [customTplName, setCustomTplName] = useState('');

    // Build strict per-process-name datalists strictly from names previously entered
    // against that exact Process Name (saved in DB + currently entered in this Route Card).
    const stepPartyDatalists = useMemo(() => {
        const mergedByProc = new Map();
        const addName = (procKey, rawName) => {
            const cleanProc = String(procKey || '').trim().toUpperCase();
            const cleanName = String(rawName || '').trim();
            if (!cleanProc || !cleanName) return;
            if (!mergedByProc.has(cleanProc)) mergedByProc.set(cleanProc, new Map());
            const nameMap = mergedByProc.get(cleanProc);
            const lower = cleanName.toLowerCase();
            if (!nameMap.has(lower)) nameMap.set(lower, cleanName);
        };

        Object.entries(operatorsByProcess || {}).forEach(([procKey, list]) => {
            (Array.isArray(list) ? list : []).forEach((nm) => addName(procKey, nm));
        });
        (sequence || []).forEach((s) => {
            addName(s?.processName, s?.partyName || s?.fields?.partyName);
        });

        const map = new Map();
        (sequence || []).forEach((step) => {
            const procKey = String(step?.processName || '').trim().toUpperCase();
            const safeId = procKey.replace(/[^a-zA-Z0-9_-]/g, '_') || 'STEP';
            const listId = `rc-op-${safeId}`;
            const namesMap = mergedByProc.get(procKey);
            const options = namesMap
                ? Array.from(namesMap.values()).sort((a, b) =>
                      a.localeCompare(b, 'en', { sensitivity: 'base' })
                  )
                : [];
            map.set(step.stepId, { listId, options });
        });
        return map;
    }, [operatorsByProcess, sequence]);

    // Group steps cleanly by Route Card section (HANDLE / DABBI / FACHRI / GENERAL)
    const sectionGroups = useMemo(() => groupStepsBySection(sequence), [sequence]);

    const {
        jobNo,
        logoName,
        partyCode,
        itemCode,
        partCode,
        size,
        finishName,
        planQty,
        liveTotalProd,
        totalDaysLabel,
        rHallLabel,
        kHallLabel,
        rHallNoOfDish,
        rHallQtyEachDish
    } = useMemo(
        () =>
            resolveRouteCardHeader({
                order,
                activeVariant,
                routeCardMeta,
                resolvedDefaults,
                sectionGroups,
                defaultOrderQty
            }),
        [order, activeVariant, routeCardMeta, resolvedDefaults, sectionGroups, defaultOrderQty]
    );

    const bomPartRows = useMemo(
        () =>
            resolveRouteCardBomParts({
                bomInHouseParts,
                routeCardMeta,
                headerPlanQty: planQty
            }),
        [bomInHouseParts, routeCardMeta, planQty]
    );

    const handleBomPartRowChange = (partKey, field, rawVal) => {
        const nextRows = bomPartRows.map((r) => {
            if (r.partKey !== partKey) return r;
            if (field === 'planQty') {
                return {
                    ...r,
                    planQty: rawVal === '' ? '' : Number(rawVal),
                    planQtyManual: rawVal !== ''
                };
            }
            return {
                ...r,
                [field]: rawVal === '' ? '' : Number(rawVal)
            };
        });
        onUpdateMeta({ bomPartRows: nextRows });
    };

    // Auto-detect suggested finish template from Order Finishing
    const suggestedTemplate = useMemo(
        () => findMatchingRouteCardTemplate(routeCardTemplates, finishName, size),
        [finishName, size, routeCardTemplates]
    );

    const activeTemplateId =
        selectedTemplateId ||
        routeCardMeta?.templateId ||
        (sequence.length > 0 && suggestedTemplate ? suggestedTemplate.id : '') ||
        '';

    // Show ONLY finish templates whose order has been placed (no extra un-ordered finishes)
    const orderedTemplates = useMemo(() => {
        const templates = routeCardTemplates || [];
        const variantSpecs = [];
        if (Array.isArray(order?.items) && order.items.length > 0) {
            order.items.forEach((it) => {
                if (it?.finishing || it?.size) {
                    variantSpecs.push({ finishing: it.finishing || '', size: it.size || '' });
                }
            });
        }
        if (variantSpecs.length === 0 && (activeVariant?.finishing || finishName)) {
            variantSpecs.push({
                finishing: activeVariant?.finishing || finishName || '',
                size: activeVariant?.rawSize || size || ''
            });
        }

        const matched = [];
        const seenIds = new Set();
        variantSpecs.forEach((spec) => {
            if (!spec.finishing) return;
            const tpl = findMatchingRouteCardTemplate(templates, spec.finishing, spec.size);
            if (tpl && !seenIds.has(tpl.id)) {
                seenIds.add(tpl.id);
                matched.push(tpl);
            }
        });

        const cleanFinishes = variantSpecs
            .map((v) => String(v.finishing || '').trim().toUpperCase())
            .filter(Boolean);
        templates.forEach((tpl) => {
            if (!String(tpl.id || '').startsWith('rc-custom-') || seenIds.has(tpl.id)) return;
            const tplFinish = String(tpl.finish || tpl.name || '').trim().toUpperCase();
            if (cleanFinishes.some((f) => tplFinish.includes(f) || f.includes(tplFinish))) {
                seenIds.add(tpl.id);
                matched.push(tpl);
            }
        });

        if (activeTemplateId && !seenIds.has(activeTemplateId)) {
            const appliedTpl = templates.find((t) => t.id === activeTemplateId);
            if (appliedTpl) matched.push(appliedTpl);
        }

        return matched;
    }, [routeCardTemplates, order, activeVariant, finishName, size, activeTemplateId]);

    const handleTriggerApply = (tplId) => {
        if (!tplId) return;
        onApplyRouteCardTemplate(tplId, { singleSectionOnly });
        setSelectedTemplateId(tplId);
    };

    const handleSaveTplClick = () => {
        if (!customTplName.trim()) return;
        onSaveRouteCardTemplate(customTplName.trim(), finishName);
        setCustomTplName('');
        setShowSaveTpl(false);
    };

    // Excel-style Enter / ArrowUp / ArrowDown navigation between rows in the same section column
    const handleExcelKeyNav = (e, sectionKey, rowIdx, colIdx) => {
        if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        const targetRow = e.key === 'ArrowUp' ? rowIdx - 1 : rowIdx + 1;
        const nextInput = document.querySelector(
            `[data-rc-cell="${sectionKey}-${targetRow}-${colIdx}"]`
        );
        if (nextInput) {
            e.preventDefault();
            nextInput.focus();
            if (typeof nextInput.select === 'function' && nextInput.type !== 'date') {
                nextInput.select();
            }
        }
    };

    return (
        <div className="space-y-3 no-print">
            {/* FAST 1-LINE ROUTE CARD TEMPLATE SELECTOR BAR */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 shrink-0">
                            <Layers className="w-3.5 h-3.5 text-slate-600" />
                            Template:
                        </span>

                        <select
                            value={activeTemplateId}
                            disabled={isDispatched || !canSave || orderedTemplates.length === 0}
                            onChange={(e) => handleTriggerApply(e.target.value)}
                            className="text-xs font-bold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 outline-none focus:border-slate-900 cursor-pointer disabled:opacity-60"
                        >
                            <option value="">
                                {orderedTemplates.length > 0
                                    ? 'Select Ordered Finish Route Card...'
                                    : `Ordered Finish: ${finishName || 'Not Specified'}`}
                            </option>
                            {orderedTemplates.map((t) => (
                                <option key={t.id} value={t.id}>
                                    {t.name} ({t.sections?.map((s) => s.section).join(' + ')})
                                </option>
                            ))}
                        </select>

                        {suggestedTemplate && (
                            activeTemplateId === suggestedTemplate.id && sequence.length > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold">
                                    Auto Finish: {suggestedTemplate.name}
                                </span>
                            ) : !isDispatched && canSave ? (
                                <button
                                    type="button"
                                    onClick={() => handleTriggerApply(suggestedTemplate.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-bold cursor-pointer"
                                >
                                    Apply Match: {suggestedTemplate.name}
                                </button>
                            ) : null
                        )}

                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer shrink-0">
                            <input
                                type="checkbox"
                                checked={singleSectionOnly}
                                onChange={(e) => setSingleSectionOnly(e.target.checked)}
                                className="accent-slate-900"
                            />
                            Single Part Only
                        </label>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={() => setShowSaveTpl((v) => !v)}
                            disabled={sequence.length === 0}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                            <Bookmark className="w-3.5 h-3.5" />
                            Save Template
                        </button>
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                        >
                            <Printer className="w-3.5 h-3.5" />
                            Print Card
                        </button>
                    </div>
                </div>

                {showSaveTpl && (
                    <div className="flex flex-col sm:flex-row gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                        <input
                            type="text"
                            value={customTplName}
                            onChange={(e) => setCustomTplName(e.target.value)}
                            placeholder="Custom Template Name (e.g. ROSE GOLD 12 INCH)..."
                            className="flex-1 bg-white border border-slate-300 rounded-md px-2.5 py-1 text-xs font-medium outline-none"
                        />
                        <button
                            type="button"
                            onClick={handleSaveTplClick}
                            className="px-3.5 py-1 rounded-md bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                        >
                            Save
                        </button>
                    </div>
                )}

                {/* Quick Ordered Finish Pills (ONLY finishes present in this Order) */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {orderedTemplates.length === 0 ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-600">
                            Ordered Finish: {finishName || 'Not Specified in Order'}
                        </span>
                    ) : (
                        orderedTemplates.map((tpl) => {
                            const isCustom = !tpl.id.startsWith('rc-') || tpl.id.startsWith('rc-custom-');
                            const active = activeTemplateId === tpl.id;
                            return (
                                <div
                                    key={tpl.id}
                                    className={`inline-flex items-center rounded-md border text-[11px] font-bold shrink-0 transition-colors ${
                                        active
                                            ? 'bg-slate-900 border-slate-900 text-white'
                                            : 'bg-slate-50 hover:bg-white border-slate-200 text-slate-700'
                                    }`}
                                >
                                    <button
                                        type="button"
                                        disabled={isDispatched || !canSave}
                                        onClick={() => handleTriggerApply(tpl.id)}
                                        className="px-2.5 py-1 cursor-pointer disabled:opacity-50"
                                    >
                                        {tpl.name}
                                    </button>
                                    {isCustom && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                deleteRouteCardTemplate(tpl.id);
                                                if (onRefreshTemplates) onRefreshTemplates();
                                            }}
                                            className="pr-1.5 text-rose-500 hover:text-rose-700"
                                            title="Delete template"
                                        >
                                            <Trash2 className="w-3 h-3" />
                                        </button>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            {/* EXCEL SHEET ROUTE CARD CONTAINER */}
            <div className="bg-white rounded-lg border-2 border-slate-800 shadow-sm overflow-hidden">
                {/* Row 1 Banner (Matches Excel Top Row: Red ROUTE CARD + Dates + Total Days) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-slate-800">
                    <div className="lg:col-span-6 bg-red-600 text-white px-3 py-1.5 flex items-center justify-between">
                        <span className="text-sm sm:text-base font-black tracking-widest uppercase">
                            ROUTE CARD
                        </span>
                        <span className="text-[11px] font-bold bg-black/20 px-2 py-0.5 rounded">
                            {[partCode, itemCode ? `(${itemCode})` : '', size, finishName].filter(Boolean).join(' • ') || 'FINISH'}
                        </span>
                    </div>
                    <div className="lg:col-span-6 grid grid-cols-3 divide-x divide-slate-400 bg-slate-50 text-[11px]">
                        <label className="px-2 py-1 flex items-center gap-1.5">
                            <span className="font-bold text-slate-600 shrink-0">START:</span>
                            <input
                                type="date"
                                value={routeCardMeta.startDate || ''}
                                onChange={(e) => onUpdateMeta({ startDate: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-transparent font-bold text-slate-900 outline-none"
                            />
                        </label>
                        <label className="px-2 py-1 flex items-center gap-1.5">
                            <span className="font-bold text-slate-600 shrink-0">END:</span>
                            <input
                                type="date"
                                value={routeCardMeta.endDate || ''}
                                onChange={(e) => onUpdateMeta({ endDate: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-transparent font-bold text-slate-900 outline-none"
                            />
                        </label>
                        <div className="px-2 py-1 flex items-center justify-between">
                            <span className="font-bold text-slate-600">TOTAL DAYS:</span>
                            <span className="font-black text-slate-900">{totalDaysLabel}</span>
                        </div>
                    </div>
                </div>

                {/* Compact Core Excel Header Bar (Party Name hidden; includes Party Code, Item Code & Size) */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 divide-x divide-y divide-slate-300 border-b border-slate-400 text-[11px]">
                    <ExcelInlineCell
                        label="JOB NO"
                        value={jobNo}
                        onChange={(v) => onUpdateMeta({ jobNo: v })}
                        disabled={isDispatched}
                    />
                    <ExcelInlineCell
                        label="LOGO"
                        value={logoName}
                        onChange={(v) => onUpdateMeta({ logo: v })}
                        disabled={isDispatched}
                    />
                    <ExcelInlineCell
                        label="PARTY CODE"
                        value={partyCode}
                        onChange={(v) => onUpdateMeta({ partyCode: v })}
                        disabled={isDispatched}
                    />
                    <ExcelInlineCell
                        label="ITEM CODE"
                        value={itemCode}
                        placeholder="Party Item Code"
                        onChange={(v) => onUpdateMeta({ itemCode: v })}
                        disabled={isDispatched}
                    />
                    <ExcelInlineCell
                        label="PART CODE"
                        value={partCode}
                        onChange={(v) => onUpdateMeta({ partCode: v })}
                        disabled={isDispatched}
                    />
                    <ExcelInlineCell
                        label="SIZE"
                        value={size}
                        placeholder="e.g. ROSE / 12&quot;"
                        onChange={(v) => onUpdateMeta({ size: v })}
                        disabled={isDispatched}
                    />
                    <ExcelInlineCell
                        label="FINISH"
                        value={finishName}
                        onChange={(v) => onUpdateMeta({ finish: v })}
                        disabled={isDispatched}
                    />
                    <ExcelInlineCell
                        label="PLAN QTY"
                        type="number"
                        value={planQty}
                        onChange={(v) => onUpdateMeta({ planQty: v })}
                        disabled={isDispatched}
                    />
                    <ExcelInlineCell
                        label="TOTAL PROD"
                        type="number"
                        value={liveTotalProd}
                        onChange={(v) => onUpdateMeta({ totalProd: v })}
                        disabled={isDispatched}
                    />
                </div>

                {/* Collapsible Secondary Excel Metadata (Carret, Dish, L/R Produce, R-Hall/K-Hall, Dept/Zone) */}
                <div className="bg-slate-50 border-b border-slate-400">
                    <button
                        type="button"
                        onClick={() => setShowExtraHeader((v) => !v)}
                        className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                        <span>
                            {bomPartRows.length > 0
                                ? `Carret, Dept/Zone, L/R Rej & Produce & In-House BOM Parts (${bomPartRows.length})`
                                : 'Carret, Dept/Zone, L/R Rej & Produce, R-Hall & K-Hall Details'}
                        </span>
                        {showExtraHeader ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                        )}
                    </button>

                    {showExtraHeader && (
                        <div className="border-t border-slate-300 bg-white divide-y divide-slate-300">
                            {/* Row 1: Carret, Dept & Zone */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-slate-300 text-[11px]">
                                <ExcelInlineCell label="NO OF CARRET" value={routeCardMeta.noOfCarret || ''} onChange={(v) => onUpdateMeta({ noOfCarret: v })} disabled={isDispatched} />
                                <ExcelInlineCell label="QTY EACH CARRET" value={routeCardMeta.qtyEachCarret || ''} onChange={(v) => onUpdateMeta({ qtyEachCarret: v })} disabled={isDispatched} />
                                <ExcelInlineCell label="DEPT" value={routeCardMeta.dept || ''} onChange={(v) => onUpdateMeta({ dept: v })} disabled={isDispatched} />
                                <ExcelInlineCell label="ZONE" value={routeCardMeta.zone || ''} onChange={(v) => onUpdateMeta({ zone: v })} disabled={isDispatched} />
                            </div>
                            {/* Row 2: L REJ & R REJ first, followed by L PRODUCE & R PRODUCE */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-slate-300 text-[11px]">
                                <ExcelInlineCell label="L REJ" type="number" value={routeCardMeta.lRej ?? ''} onChange={(v) => onUpdateMeta({ lRej: v })} disabled={isDispatched} />
                                <ExcelInlineCell label="R REJ" type="number" value={routeCardMeta.rRej ?? ''} onChange={(v) => onUpdateMeta({ rRej: v })} disabled={isDispatched} />
                                <ExcelInlineCell label="L PRODUCE" type="number" value={routeCardMeta.lProduce ?? ''} onChange={(v) => onUpdateMeta({ lProduce: v })} disabled={isDispatched} />
                                <ExcelInlineCell label="R PRODUCE" type="number" value={routeCardMeta.rProduce ?? ''} onChange={(v) => onUpdateMeta({ rProduce: v })} disabled={isDispatched} />
                            </div>
                            {/* Rows 3+: Dynamic BOM In-House Factory Parts (auto-multiplied by PLAN QTY), with R-HALL / K-HALL fallback */}
                            {bomPartRows.length > 0 ? (
                                bomPartRows.map((row, idx) => (
                                    <div key={row.partKey} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-x divide-y lg:divide-y-0 divide-slate-300 text-[11px]">
                                        <div className="px-2 py-1.5 bg-slate-100/90">
                                            <div className="flex items-center justify-between gap-1">
                                                <span className="text-[9px] font-extrabold text-slate-600 uppercase tracking-wide">
                                                    PART #{idx + 1}
                                                </span>
                                                {row.qtyPerSet > 0 && (
                                                    <span className="text-[9px] font-black text-indigo-700 bg-indigo-100/80 px-1.5 py-0.5 rounded">
                                                        ×{row.qtyPerSet} / Set
                                                    </span>
                                                )}
                                            </div>
                                            <div className="font-black text-slate-900 text-xs mt-0.5 truncate" title={row.fieldName}>
                                                {row.fieldName}
                                            </div>
                                        </div>
                                        <ExcelInlineCell
                                            label={
                                                !row.planQtyManual && row.qtyPerSet > 0 && Number(planQty) > 0
                                                    ? `PLAN QTY (${row.qtyPerSet}×${planQty})`
                                                    : 'PLAN QTY'
                                            }
                                            type="number"
                                            value={row.planQty}
                                            onChange={(v) => handleBomPartRowChange(row.partKey, 'planQty', v)}
                                            disabled={isDispatched}
                                        />
                                        <ExcelInlineCell
                                            label="PRODUCE QTY"
                                            type="number"
                                            value={row.produceQty}
                                            onChange={(v) => handleBomPartRowChange(row.partKey, 'produceQty', v)}
                                            disabled={isDispatched}
                                        />
                                        <ExcelInlineCell
                                            label="REJ"
                                            type="number"
                                            value={row.rej}
                                            onChange={(v) => handleBomPartRowChange(row.partKey, 'rej', v)}
                                            disabled={isDispatched}
                                        />
                                        <ExcelInlineCell
                                            label="NO OF DISH"
                                            type="number"
                                            value={row.noOfDish}
                                            onChange={(v) => handleBomPartRowChange(row.partKey, 'noOfDish', v)}
                                            disabled={isDispatched}
                                        />
                                        <ExcelInlineCell
                                            label="QTY IN EACH DISH"
                                            type="number"
                                            value={row.qtyInEachDish}
                                            onChange={(v) => handleBomPartRowChange(row.partKey, 'qtyInEachDish', v)}
                                            disabled={isDispatched}
                                        />
                                    </div>
                                ))
                            ) : (
                                <>
                                    {[
                                        {
                                            prefix: 'rHall',
                                            label: rHallLabel,
                                            nameVal: routeCardMeta.rHallProd || '',
                                            planVal: routeCardMeta.rHallPlanQty ?? '',
                                            produceVal: routeCardMeta.rHallProduceQty ?? '',
                                            rejVal: routeCardMeta.rHallRej ?? '',
                                            dishVal: rHallNoOfDish,
                                            qtyDishVal: rHallQtyEachDish,
                                            onDishChange: (v) => onUpdateMeta({ rHallNoOfDish: v, noOfDish: v }),
                                            onQtyDishChange: (v) => onUpdateMeta({ rHallQtyEachDish: v, qtyEachDish: v })
                                        },
                                        {
                                            prefix: 'kHall',
                                            label: kHallLabel,
                                            nameVal: routeCardMeta.kHallProd || '',
                                            planVal: routeCardMeta.kHallPlanQty ?? '',
                                            produceVal: routeCardMeta.kHallProduceQty ?? '',
                                            rejVal: routeCardMeta.kHallRej ?? '',
                                            dishVal: routeCardMeta.kHallNoOfDish ?? '',
                                            qtyDishVal: routeCardMeta.kHallQtyEachDish ?? '',
                                            onDishChange: (v) => onUpdateMeta({ kHallNoOfDish: v }),
                                            onQtyDishChange: (v) => onUpdateMeta({ kHallQtyEachDish: v })
                                        }
                                    ].map((row) => (
                                        <div key={row.prefix} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-x divide-y lg:divide-y-0 divide-slate-300 text-[11px]">
                                            <ExcelInlineCell
                                                label={row.label}
                                                placeholder="e.g. DS / SLIM"
                                                highlight
                                                value={row.nameVal}
                                                onChange={(v) => onUpdateMeta({ [`${row.prefix}Prod`]: v })}
                                                disabled={isDispatched}
                                            />
                                            <ExcelInlineCell
                                                label="PLAN QTY"
                                                type="number"
                                                value={row.planVal}
                                                onChange={(v) => onUpdateMeta({ [`${row.prefix}PlanQty`]: v })}
                                                disabled={isDispatched}
                                            />
                                            <ExcelInlineCell
                                                label="PRODUCE QTY"
                                                type="number"
                                                value={row.produceVal}
                                                onChange={(v) => onUpdateMeta({ [`${row.prefix}ProduceQty`]: v })}
                                                disabled={isDispatched}
                                            />
                                            <ExcelInlineCell
                                                label="REJ"
                                                type="number"
                                                value={row.rejVal}
                                                onChange={(v) => onUpdateMeta({ [`${row.prefix}Rej`]: v })}
                                                disabled={isDispatched}
                                            />
                                            <ExcelInlineCell
                                                label="NO OF DISH"
                                                type="number"
                                                value={row.dishVal}
                                                onChange={row.onDishChange}
                                                disabled={isDispatched}
                                            />
                                            <ExcelInlineCell
                                                label="QTY IN EACH DISH"
                                                type="number"
                                                value={row.qtyDishVal}
                                                onChange={row.onQtyDishChange}
                                                disabled={isDispatched}
                                            />
                                        </div>
                                    ))}
                                    <div className="px-3 py-1 bg-indigo-50/50 text-[10px] text-indigo-700 font-medium">
                                        Tip: Add parts under BOM → 1. In-House Factory Parts for this Rudra Code to auto-load parts &amp; multiplied Plan Qty here.
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>

                {/* PROCESS SPREADSHEET TABLES (HANDLE / DABBI / FACHRI / GENERAL) */}
                {sectionGroups.length === 0 ? (
                    <div className="p-8 text-center text-slate-500 text-xs sm:text-sm space-y-2">
                        <p className="font-bold text-slate-700">
                            No Route Card stages loaded yet.
                        </p>
                        <p>
                            Upar kisi bhi finish template pill (jaise <strong>SS MATT</strong>, <strong>Z.BLACK</strong>, <strong>PVD</strong>, <strong>AB GLOSSY</strong>) par 1 click karein — poora Handle &amp; Dabbi Route Card turant ready ho jayega.
                        </p>
                    </div>
                ) : (
                    sectionGroups.map((group) => {
                        const firstPlan = Number(group.steps[0]?.fields?.inputQty || 0);
                        const lastStep = group.steps[group.steps.length - 1];
                        const finalProd = Number(lastStep?.fields?.extra ?? lastStep?.fields?.output ?? 0);
                        const totalSecRej = group.steps.reduce(
                            (s, st) => s + Number(st.fields?.rejection || 0),
                            0
                        );

                        return (
                            <div key={group.section} className="border-b-2 border-slate-800 last:border-b-0">
                                {/* Desktop / Tablet Spreadsheet Grid */}
                                <div className="hidden md:block overflow-x-auto">
                                    <table className="w-full border-collapse text-left text-xs min-w-[900px]">
                                        <thead>
                                            <tr className="bg-amber-200/95 text-slate-950 font-black uppercase text-[10px] border-b border-slate-800">
                                                <th className="px-2 py-1.5 border-r border-slate-600 w-36">
                                                    PROCESS NAME ({group.section})
                                                </th>
                                                <th className="px-2 py-1.5 border-r border-slate-600 w-32">
                                                    START DATE
                                                </th>
                                                <th className="px-2 py-1.5 border-r border-slate-600 w-40">
                                                    OPERATOR NAME / PARTY
                                                </th>
                                                <th className="px-2 py-1.5 border-r border-slate-600 w-28">
                                                    BATCH NUMBER
                                                </th>
                                                <th className="px-2 py-1.5 border-r border-slate-600 w-16">
                                                    QC
                                                </th>
                                                <th className="px-2 py-1.5 border-r border-slate-600 w-20 text-right">
                                                    PLAN QTY
                                                </th>
                                                <th className="px-2 py-1.5 border-r border-slate-600 w-20 text-right">
                                                    PROD. QTY
                                                </th>
                                                <th className="px-2 py-1.5 border-r border-slate-600 w-20 text-right">
                                                    REJ. QTY.
                                                </th>
                                                <th className="px-2 py-1.5 border-r border-slate-600">
                                                    REJECTION REASON
                                                </th>
                                                <th className="px-2 py-1.5 border-r border-slate-600 w-20">
                                                    SUP. SIGN
                                                </th>
                                                {!isDispatched && canSave && (
                                                    <th className="px-1.5 py-1.5 w-8 text-center">DEL</th>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-300">
                                            {group.steps.map((step, rowIdx) => {
                                                const f = step.fields || {};
                                                const secKey = group.section;
                                                return (
                                                    <tr key={step.stepId} className="hover:bg-blue-50/30">
                                                        <td className="p-0.5 border-r border-slate-300 bg-slate-50/70">
                                                            <input
                                                                type="text"
                                                                data-rc-cell={`${secKey}-${rowIdx}-0`}
                                                                onKeyDown={(e) => handleExcelKeyNav(e, secKey, rowIdx, 0)}
                                                                value={step.processName || ''}
                                                                disabled={isDispatched || !canSave}
                                                                onChange={(e) =>
                                                                    onStepUpdate(step.stepId, {
                                                                        processName: e.target.value
                                                                    })
                                                                }
                                                                className="w-full px-2 py-1 bg-transparent font-bold text-slate-900 outline-none focus:bg-white focus:ring-1 focus:ring-slate-900"
                                                            />
                                                        </td>
                                                        <td className="p-0.5 border-r border-slate-300">
                                                            <div className="flex items-center">
                                                                <input
                                                                    type="date"
                                                                    data-rc-cell={`${secKey}-${rowIdx}-1`}
                                                                    onKeyDown={(e) => handleExcelKeyNav(e, secKey, rowIdx, 1)}
                                                                    value={f.startDate || ''}
                                                                    disabled={isDispatched}
                                                                    onChange={(e) =>
                                                                        onFieldChange(step.stepId, 'startDate', e.target.value)
                                                                    }
                                                                    className="w-full px-1 py-1 bg-transparent text-slate-800 outline-none focus:bg-white text-[11px]"
                                                                />
                                                                {!f.startDate && !isDispatched && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            onFieldChange(step.stepId, 'startDate', getTodayStr())
                                                                        }
                                                                        title="Fill Today's Date"
                                                                        className="px-1 text-slate-400 hover:text-slate-900 shrink-0 cursor-pointer"
                                                                    >
                                                                        <Calendar className="w-3 h-3" />
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td className="p-0.5 border-r border-slate-300">
                                                            <input
                                                                type="text"
                                                                list={stepPartyDatalists.get(step.stepId)?.listId || undefined}
                                                                data-rc-cell={`${secKey}-${rowIdx}-2`}
                                                                onKeyDown={(e) => handleExcelKeyNav(e, secKey, rowIdx, 2)}
                                                                placeholder="Name / Party"
                                                                value={step.partyName || f.partyName || ''}
                                                                disabled={isDispatched}
                                                                onFocus={(e) => {
                                                                    e.target.dataset.initialVal = e.target.value;
                                                                }}
                                                                onBlur={(e) => {
                                                                    const prev = String(e.target.dataset.initialVal || '').trim();
                                                                    const next = String(e.target.value || '').trim();
                                                                    if (prev !== next) {
                                                                        onOperatorCommit?.(step.stepId, e.target.value);
                                                                    }
                                                                }}
                                                                onChange={(e) =>
                                                                    onStepUpdate(step.stepId, {
                                                                        partyName: e.target.value
                                                                    })
                                                                }
                                                                className="w-full px-2 py-1 bg-transparent font-medium text-slate-800 outline-none focus:bg-white focus:ring-1 focus:ring-slate-900"
                                                            />
                                                        </td>
                                                        <td className="p-0.5 border-r border-slate-300">
                                                            <input
                                                                type="text"
                                                                data-rc-cell={`${secKey}-${rowIdx}-3`}
                                                                onKeyDown={(e) => handleExcelKeyNav(e, secKey, rowIdx, 3)}
                                                                value={f.batchNumber || ''}
                                                                disabled={isDispatched}
                                                                onChange={(e) =>
                                                                    onFieldChange(step.stepId, 'batchNumber', e.target.value)
                                                                }
                                                                className="w-full px-2 py-1 bg-transparent text-slate-700 outline-none focus:bg-white"
                                                            />
                                                        </td>
                                                        <td className="p-0.5 border-r border-slate-300">
                                                            <input
                                                                type="text"
                                                                data-rc-cell={`${secKey}-${rowIdx}-4`}
                                                                onKeyDown={(e) => handleExcelKeyNav(e, secKey, rowIdx, 4)}
                                                                placeholder="OK"
                                                                value={f.qc || ''}
                                                                disabled={isDispatched}
                                                                onChange={(e) =>
                                                                    onFieldChange(step.stepId, 'qc', e.target.value)
                                                                }
                                                                className="w-full px-1.5 py-1 bg-transparent font-semibold text-slate-700 outline-none focus:bg-white"
                                                            />
                                                        </td>
                                                        <td className="p-0.5 border-r border-slate-300 bg-slate-50/40">
                                                            <input
                                                                type="number"
                                                                data-rc-cell={`${secKey}-${rowIdx}-5`}
                                                                onKeyDown={(e) => handleExcelKeyNav(e, secKey, rowIdx, 5)}
                                                                value={nz(f.inputQty)}
                                                                disabled={isDispatched}
                                                                onChange={(e) =>
                                                                    onFieldChange(
                                                                        step.stepId,
                                                                        'inputQty',
                                                                        e.target.value === '' ? '' : Number(e.target.value)
                                                                    )
                                                                }
                                                                className="w-full px-2 py-1 bg-transparent font-bold text-right text-slate-900 outline-none focus:bg-white focus:ring-1 focus:ring-slate-900 tabular-nums"
                                                            />
                                                        </td>
                                                        <td className="p-0.5 border-r border-slate-300 bg-emerald-50/35">
                                                            <input
                                                                type="number"
                                                                data-rc-cell={`${secKey}-${rowIdx}-6`}
                                                                onKeyDown={(e) => handleExcelKeyNav(e, secKey, rowIdx, 6)}
                                                                value={nz(f.extra ?? f.output)}
                                                                disabled={isDispatched}
                                                                onChange={(e) =>
                                                                    onFieldChange(
                                                                        step.stepId,
                                                                        'extra',
                                                                        e.target.value === '' ? '' : Number(e.target.value)
                                                                    )
                                                                }
                                                                className="w-full px-2 py-1 bg-transparent font-bold text-right text-emerald-800 outline-none focus:bg-white focus:ring-1 focus:ring-emerald-600 tabular-nums"
                                                            />
                                                        </td>
                                                        <td className="p-0.5 border-r border-slate-300 bg-rose-50/35">
                                                            <input
                                                                type="number"
                                                                data-rc-cell={`${secKey}-${rowIdx}-7`}
                                                                onKeyDown={(e) => handleExcelKeyNav(e, secKey, rowIdx, 7)}
                                                                value={nz(f.rejection)}
                                                                disabled={isDispatched}
                                                                onChange={(e) =>
                                                                    onFieldChange(
                                                                        step.stepId,
                                                                        'rejection',
                                                                        e.target.value === '' ? '' : Number(e.target.value)
                                                                    )
                                                                }
                                                                className="w-full px-2 py-1 bg-transparent font-bold text-right text-rose-700 outline-none focus:bg-white focus:ring-1 focus:ring-rose-600 tabular-nums"
                                                            />
                                                        </td>
                                                        <td className="p-0.5 border-r border-slate-300">
                                                            <input
                                                                type="text"
                                                                data-rc-cell={`${secKey}-${rowIdx}-8`}
                                                                onKeyDown={(e) => handleExcelKeyNav(e, secKey, rowIdx, 8)}
                                                                value={f.rejectionReason || ''}
                                                                disabled={isDispatched}
                                                                onChange={(e) =>
                                                                    onFieldChange(step.stepId, 'rejectionReason', e.target.value)
                                                                }
                                                                className="w-full px-2 py-1 bg-transparent text-slate-700 outline-none focus:bg-white"
                                                            />
                                                        </td>
                                                        <td className="p-0.5 border-r border-slate-300">
                                                            <input
                                                                type="text"
                                                                data-rc-cell={`${secKey}-${rowIdx}-9`}
                                                                onKeyDown={(e) => handleExcelKeyNav(e, secKey, rowIdx, 9)}
                                                                value={f.supSign || ''}
                                                                disabled={isDispatched}
                                                                onChange={(e) =>
                                                                    onFieldChange(step.stepId, 'supSign', e.target.value)
                                                                }
                                                                className="w-full px-1.5 py-1 bg-transparent text-slate-700 outline-none focus:bg-white"
                                                            />
                                                        </td>
                                                        {!isDispatched && canSave && (
                                                            <td className="p-0.5 text-center">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onRemoveStep(step.stepId)}
                                                                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                                                    title="Delete row"
                                                                >
                                                                    <Trash2 className="w-3.5 h-3.5" />
                                                                </button>
                                                            </td>
                                                        )}
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>

                                {/* Mobile Compact Card Editor (< md) */}
                                <div className="block md:hidden divide-y divide-slate-200">
                                    <div className="px-3 py-2 bg-amber-200 text-slate-950 font-black text-xs uppercase flex items-center justify-between">
                                        <span>PROCESS ({group.section})</span>
                                        <span className="text-[11px]">
                                            Plan: {firstPlan} | Out: {finalProd} | Rej: {totalSecRej}
                                        </span>
                                    </div>
                                    {group.steps.map((step, rowIdx) => {
                                        const f = step.fields || {};
                                        return (
                                            <div key={step.stepId} className="p-3 space-y-2 text-xs">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 flex-1 min-w-0">
                                                        <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                                            {rowIdx + 1}
                                                        </span>
                                                        <input
                                                            type="text"
                                                            value={step.processName || ''}
                                                            disabled={isDispatched || !canSave}
                                                            onChange={(e) =>
                                                                onStepUpdate(step.stepId, {
                                                                    processName: e.target.value
                                                                })
                                                            }
                                                            className="font-bold text-slate-900 bg-transparent border-b border-transparent focus:border-slate-400 outline-none w-full"
                                                        />
                                                    </div>
                                                    {!isDispatched && canSave && (
                                                        <button
                                                            type="button"
                                                            onClick={() => onRemoveStep(step.stepId)}
                                                            className="text-slate-400 hover:text-rose-600 p-1"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    )}
                                                </div>

                                                <div className="grid grid-cols-3 gap-2">
                                                    <div>
                                                        <span className="text-[10px] font-bold text-slate-500 block">PLAN QTY</span>
                                                        <input
                                                            type="number"
                                                            value={nz(f.inputQty)}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onFieldChange(step.stepId, 'inputQty', e.target.value === '' ? '' : Number(e.target.value))
                                                            }
                                                            className="w-full px-2 py-1 border border-slate-200 rounded bg-slate-50 font-bold"
                                                        />
                                                    </div>
                                                    <div>
                                                        <span className="text-[10px] font-bold text-emerald-700 block">PROD. QTY</span>
                                                        <input
                                                            type="number"
                                                            value={nz(f.extra ?? f.output)}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onFieldChange(step.stepId, 'extra', e.target.value === '' ? '' : Number(e.target.value))
                                                            }
                                                            className="w-full px-2 py-1 border border-emerald-200 rounded bg-emerald-50/50 font-bold text-emerald-800"
                                                        />
                                                    </div>
                                                    <div>
                                                        <span className="text-[10px] font-bold text-rose-700 block">REJ. QTY</span>
                                                        <input
                                                            type="number"
                                                            value={nz(f.rejection)}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onFieldChange(step.stepId, 'rejection', e.target.value === '' ? '' : Number(e.target.value))
                                                            }
                                                            className="w-full px-2 py-1 border border-rose-200 rounded bg-rose-50/50 font-bold text-rose-700"
                                                        />
                                                    </div>
                                                </div>

                                                <div className="grid grid-cols-2 gap-2">
                                                    <input
                                                        type="text"
                                                        list={stepPartyDatalists.get(step.stepId)?.listId || undefined}
                                                        placeholder="Operator / Party"
                                                        value={step.partyName || f.partyName || ''}
                                                        disabled={isDispatched}
                                                        onChange={(e) =>
                                                            onStepUpdate(step.stepId, { partyName: e.target.value })
                                                        }
                                                        className="w-full px-2 py-1 border border-slate-200 rounded"
                                                    />
                                                    <input
                                                        type="date"
                                                        value={f.startDate || ''}
                                                        disabled={isDispatched}
                                                        onChange={(e) =>
                                                            onFieldChange(step.stepId, 'startDate', e.target.value)
                                                        }
                                                        className="w-full px-2 py-1 border border-slate-200 rounded"
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Section Footer Strip: Add Row + Live Section Totals */}
                                <div className="px-3 py-1.5 bg-slate-100/90 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                    {!isDispatched && canSave ? (
                                        <button
                                            type="button"
                                            onClick={() => onAddSectionStep(group.section)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold cursor-pointer"
                                        >
                                            <Plus className="w-3 h-3" /> Add {group.section} Row
                                        </button>
                                    ) : (
                                        <span className="font-bold text-slate-500">{group.section} Summary</span>
                                    )}

                                    <div className="flex items-center gap-3 font-bold text-slate-700">
                                        <span>Plan: {firstPlan}</span>
                                        <span className="text-emerald-700">Final Prod: {finalProd}</span>
                                        <span className="text-rose-700">Rej: {totalSecRej}</span>
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}

                {Array.from(
                    new Map(
                        Array.from(stepPartyDatalists.values()).map((entry) => [entry.listId, entry])
                    ).values()
                ).map(({ listId, options }) => (
                    <datalist key={listId} id={listId}>
                        {options.map((name) => (
                            <option key={name} value={name} />
                        ))}
                    </datalist>
                ))}

                {/* NOTE Footer */}
                <div className="px-3 py-2 bg-slate-50 border-t border-slate-300 flex items-center gap-2 text-xs">
                    <span className="font-black text-slate-800 uppercase shrink-0">NOTE:</span>
                    <input
                        type="text"
                        placeholder="Add shop-floor note, special finish instruction..."
                        value={routeCardMeta.note || ''}
                        disabled={isDispatched}
                        onChange={(e) => onUpdateMeta({ note: e.target.value })}
                        className="w-full bg-white border border-slate-300 rounded px-2.5 py-1 font-medium text-slate-800 outline-none focus:border-slate-900"
                    />
                </div>
            </div>
        </div>
    );
}

function ExcelInlineCell({
    label,
    value,
    onChange,
    type = 'text',
    placeholder = '',
    highlight = false,
    disabled
}) {
    return (
        <div className={`px-2 py-1.5 ${highlight ? 'bg-slate-100/90' : 'bg-white'}`}>
            <span className="text-[9px] font-extrabold text-slate-600 uppercase tracking-wide block">
                {label}
            </span>
            <input
                type={type}
                value={type === 'number' ? nz(value) : (value ?? '')}
                placeholder={placeholder}
                disabled={disabled}
                onChange={(e) => onChange(e.target.value)}
                className="w-full bg-transparent font-bold text-slate-900 placeholder:font-normal placeholder:text-slate-400 outline-none text-xs mt-0.5"
            />
        </div>
    );
}

// Formal A4 Printable Route Card Sheet (Exact Excel / Physical Job Card Format — visible ONLY in window.print())
export function RouteCardPrintSheet({
    order,
    activeVariant,
    sequence,
    routeCardMeta = {},
    resolvedDefaults = {},
    bomInHouseParts = [],
    defaultOrderQty = 0
}) {
    const sectionGroups = useMemo(() => groupStepsBySection(sequence), [sequence]);
    const header = useMemo(
        () =>
            resolveRouteCardHeader({
                order,
                activeVariant,
                routeCardMeta,
                resolvedDefaults,
                sectionGroups,
                defaultOrderQty
            }),
        [order, activeVariant, routeCardMeta, resolvedDefaults, sectionGroups, defaultOrderQty]
    );

    const bomPartRows = useMemo(
        () =>
            resolveRouteCardBomParts({
                bomInHouseParts,
                routeCardMeta,
                headerPlanQty: header.planQty
            }),
        [bomInHouseParts, routeCardMeta, header.planQty]
    );

    const hallRows = [
        {
            label: header.rHallLabel,
            nameVal: routeCardMeta.rHallProd || '',
            planVal: nz(routeCardMeta.rHallPlanQty),
            produceVal: nz(routeCardMeta.rHallProduceQty),
            rejVal: nz(routeCardMeta.rHallRej),
            dishVal: nz(header.rHallNoOfDish),
            qtyDishVal: nz(header.rHallQtyEachDish)
        },
        {
            label: header.kHallLabel,
            nameVal: routeCardMeta.kHallProd || '',
            planVal: nz(routeCardMeta.kHallPlanQty),
            produceVal: nz(routeCardMeta.kHallProduceQty),
            rejVal: nz(routeCardMeta.kHallRej),
            dishVal: nz(routeCardMeta.kHallNoOfDish),
            qtyDishVal: nz(routeCardMeta.kHallQtyEachDish)
        }
    ];

    return (
        <div className="print-only route-card-print-sheet text-slate-950 text-[10px] leading-snug bg-white">
            <div className="space-y-2.5 flex-1 flex flex-col">
                <table className="w-full table-fixed border-collapse border-2 border-slate-900">
                    <colgroup>
                        <col style={{ width: '8.5%' }} />
                        <col style={{ width: '8.5%' }} />
                        <col style={{ width: '8%' }} />
                        <col style={{ width: '8.5%' }} />
                        <col style={{ width: '8.5%' }} />
                        <col style={{ width: '7.5%' }} />
                        <col style={{ width: '8.5%' }} />
                        <col style={{ width: '7.5%' }} />
                        <col style={{ width: '9.5%' }} />
                        <col style={{ width: '7.5%' }} />
                        <col style={{ width: '9%' }} />
                        <col style={{ width: '8.5%' }} />
                    </colgroup>
                    <tbody>
                        {/* Row 1: ROUTE CARD banner + START DATE + END DATE + TOTAL DAYS */}
                        <tr>
                            <td
                                colSpan={6}
                                className="bg-red-600 text-white font-black text-base px-3 py-2 border border-slate-900 tracking-widest text-center"
                            >
                                ROUTE CARD
                            </td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-100 text-[9px]">
                                START DATE
                            </td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-semibold text-center">
                                {formatPrintDate(routeCardMeta.startDate)}
                            </td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-100 text-[9px]">
                                END DATE
                            </td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-semibold text-center">
                                {formatPrintDate(routeCardMeta.endDate)}
                            </td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-100 text-[9px]">
                                TOTAL DAYS
                            </td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-semibold text-center">
                                {header.totalDaysLabel === '-' ? '' : header.totalDaysLabel}
                            </td>
                        </tr>

                        {/* Row 2: JOB NO | LOGO | PLAN QTY | TOTAL PROD | NO OF CARRET */}
                        <tr>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">JOB NO</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold">{header.jobNo}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">LOGO</td>
                            <td className="border border-slate-900 px-1.5 py-1.5">{header.logoName}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">PLAN QTY</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold text-center">{header.planQty}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">TOTAL PROD</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold text-center">{header.liveTotalProd || ''}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">NO OF CARRET</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 text-center">{routeCardMeta.noOfCarret || ''}</td>
                            <td colSpan={2} className="border border-slate-900 px-1.5 py-1.5" />
                        </tr>

                        {/* Row 3: PARTY CODE | ITEM CODE | L PRODUCE | L REJ | QTY EACH CARRET | DEPT */}
                        <tr>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">PARTY CODE</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold">{header.partyCode}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">ITEM CODE</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold">{header.itemCode}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">L PRODUCE</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 text-center">{nz(routeCardMeta.lProduce)}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">L REJ</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 text-center">{nz(routeCardMeta.lRej)}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">QTY EACH CARRET</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 text-center">{routeCardMeta.qtyEachCarret || ''}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">DEPT:</td>
                            <td className="border border-slate-900 px-1.5 py-1.5">{routeCardMeta.dept || ''}</td>
                        </tr>

                        {/* Row 4: PART CODE | FINISH | R PRODUCE | R REJ | SIZE | ZONE */}
                        <tr>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">PART CODE</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold">{header.partCode}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">FINISH</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold">{header.finishName}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">R PRODUCE</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 text-center">{nz(routeCardMeta.rProduce)}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">R REJ</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 text-center">{nz(routeCardMeta.rRej)}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">SIZE</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold">{header.size}</td>
                            <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">ZONE:</td>
                            <td className="border border-slate-900 px-1.5 py-1.5">{routeCardMeta.zone || ''}</td>
                        </tr>

                        {/* Rows 5+: Dynamic BOM In-House Parts (or R-HALL / K-HALL fallback) */}
                        {bomPartRows.length > 0
                            ? bomPartRows.map((row) => (
                                  <tr key={row.partKey}>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-100 uppercase text-[9px] truncate">
                                          {row.fieldName}
                                      </td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-semibold text-center text-[9px]">
                                          {row.qtyPerSet > 0 ? `${row.qtyPerSet} Pcs/Set` : ''}
                                      </td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">PLAN QTY</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold text-center">{nz(row.planQty)}</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">PRODUCE QTY</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 text-center">{nz(row.produceQty)}</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">REJ</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 text-center">{nz(row.rej)}</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">NO OF DISH</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 text-center">{nz(row.noOfDish)}</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">QTY IN EACH DISH</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 text-center">{nz(row.qtyInEachDish)}</td>
                                  </tr>
                              ))
                            : hallRows.map((row) => (
                                  <tr key={row.label}>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-100 text-[9px]">{row.label}</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-semibold">{row.nameVal}</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">PLAN QTY</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 text-center">{row.planVal}</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">PRODUCE QTY</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 text-center">{row.produceVal}</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">REJ</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 text-center">{row.rejVal}</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">NO OF DISH</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 text-center">{row.dishVal}</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 font-bold bg-slate-50 text-[9px]">QTY IN EACH DISH</td>
                                      <td className="border border-slate-900 px-1.5 py-1.5 text-center">{row.qtyDishVal}</td>
                                  </tr>
                              ))}
                    </tbody>
                </table>

                {sectionGroups.map((group) => (
                    <table
                        key={group.section}
                        className="w-full table-fixed border-collapse border-2 border-slate-900 print-break-inside-avoid"
                    >
                        <colgroup>
                            <col style={{ width: '14%' }} />
                            <col style={{ width: '9.5%' }} />
                            <col style={{ width: '16%' }} />
                            <col style={{ width: '9.5%' }} />
                            <col style={{ width: '5%' }} />
                            <col style={{ width: '7.5%' }} />
                            <col style={{ width: '7.5%' }} />
                            <col style={{ width: '6.5%' }} />
                            <col style={{ width: '14.5%' }} />
                            <col style={{ width: '10%' }} />
                        </colgroup>
                        <thead>
                            <tr className="bg-amber-300 font-black uppercase text-[9px]">
                                <th className="border border-slate-900 px-2 py-1.5 text-left">
                                    PROCESS NAME ({group.section})
                                </th>
                                <th className="border border-slate-900 px-1.5 py-1.5 text-left">START DATE</th>
                                <th className="border border-slate-900 px-1.5 py-1.5 text-left">
                                    OPERATOR NAME / PARTY
                                </th>
                                <th className="border border-slate-900 px-1.5 py-1.5 text-left">BATCH NO.</th>
                                <th className="border border-slate-900 px-1 py-1.5 text-center">QC</th>
                                <th className="border border-slate-900 px-1.5 py-1.5 text-right">PLAN QTY</th>
                                <th className="border border-slate-900 px-1.5 py-1.5 text-right">PROD. QTY</th>
                                <th className="border border-slate-900 px-1.5 py-1.5 text-right">REJ. QTY.</th>
                                <th className="border border-slate-900 px-1.5 py-1.5 text-left">
                                    REJECTION REASON
                                </th>
                                <th className="border border-slate-900 px-1.5 py-1.5 text-left">SUP. SIGN</th>
                            </tr>
                        </thead>
                        <tbody>
                            {group.steps.map((s, idx) => (
                                <tr key={s.stepId || idx} className="h-7 print-break-inside-avoid">
                                    <td className="border border-slate-900 px-2 py-1.5 font-bold">
                                        {s.processName}
                                    </td>
                                    <td className="border border-slate-900 px-1.5 py-1.5">
                                        {formatPrintDate(s.fields?.startDate)}
                                    </td>
                                    <td className="border border-slate-900 px-1.5 py-1.5 font-medium">
                                        {s.partyName || s.fields?.partyName || ''}
                                    </td>
                                    <td className="border border-slate-900 px-1.5 py-1.5">
                                        {s.fields?.batchNumber || ''}
                                    </td>
                                    <td className="border border-slate-900 px-1 py-1.5 text-center">
                                        {s.fields?.qc || ''}
                                    </td>
                                    <td className="border border-slate-900 px-1.5 py-1.5 text-right font-bold">
                                        {nz(s.fields?.inputQty)}
                                    </td>
                                    <td className="border border-slate-900 px-1.5 py-1.5 text-right font-bold">
                                        {nz(s.fields?.extra ?? s.fields?.output)}
                                    </td>
                                    <td className="border border-slate-900 px-1.5 py-1.5 text-right">
                                        {nz(s.fields?.rejection)}
                                    </td>
                                    <td className="border border-slate-900 px-1.5 py-1.5">
                                        {s.fields?.rejectionReason || ''}
                                    </td>
                                    <td className="border border-slate-900 px-1.5 py-1.5">
                                        {s.fields?.supSign || ''}
                                    </td>
                                </tr>
                            ))}
                            {[0, 1].map((blankIdx) => (
                                <tr key={`blank-${blankIdx}`} className="h-7 print-break-inside-avoid">
                                    {Array.from({ length: 10 }).map((_, emptyIdx) => (
                                        <td key={emptyIdx} className="border border-slate-900 px-1.5 py-1.5" />
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ))}
            </div>

            <div className="border-2 border-slate-900 px-3 py-2 font-bold text-[10px] mt-2 print-break-inside-avoid">
                NOTE: <span className="font-normal">{routeCardMeta.note || ''}</span>
            </div>
        </div>
    );
}
