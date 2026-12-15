import React, { useMemo, useState } from 'react';
import { Bookmark, Layers, Plus, Printer, Trash2 } from 'lucide-react';
import { deleteRouteCardTemplate } from '../../config/routeCardTemplates';

const computeDaysDiff = (startStr, endStr) => {
    if (!startStr || !endStr) return '-';
    const s = new Date(startStr);
    const e = new Date(endStr);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return '-';
    const days = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
    return days >= 0 ? `${days} Days` : '-';
};

const SECTION_DEFAULT_ORDER = ['HANDLE', 'HANDLE/LEG', 'FACHRI', 'DABBI', 'GENERAL'];

export default function RouteCardView({
    order,
    activeVariant,
    sequence,
    routeCardMeta,
    onUpdateMeta,
    onFieldChange,
    onStepUpdate,
    onAddSectionStep,
    onRemoveStep,
    routeCardTemplates,
    onApplyRouteCardTemplate,
    onSaveRouteCardTemplate,
    onRefreshTemplates,
    customers = [],
    defaultOrderQty = 0,
    isDispatched = false,
    canSave = false
}) {
    const [selectedTemplateId, setSelectedTemplateId] = useState('');
    const [singleSectionOnly, setSingleSectionOnly] = useState(false);
    const [showSaveTpl, setShowSaveTpl] = useState(false);
    const [customTplName, setCustomTplName] = useState('');

    const jobNo = routeCardMeta.jobNo || order?.piNo || '-';
    const logoName = routeCardMeta.logo || order?.brandName || '';
    const partyName = routeCardMeta.partyName || order?.name || '';
    const partyCode = routeCardMeta.partyCode || activeVariant?.partyCode || order?.partyCode || '';
    const partCode =
        routeCardMeta.partCode ||
        (activeVariant ? `${activeVariant.rudraCode} ${activeVariant.size || ''}`.trim() : order?.items?.[0]?.rudraCode || '');
    const finishName = routeCardMeta.finish || activeVariant?.finishing || order?.items?.[0]?.finishing || '';
    const planQty = routeCardMeta.planQty !== undefined && routeCardMeta.planQty !== '' ? routeCardMeta.planQty : defaultOrderQty;

    // Group steps cleanly by Route Card part section (HANDLE / DABBI / FACHRI / GENERAL)
    const sectionGroups = useMemo(() => {
        const buckets = new Map();
        (sequence || []).forEach((step) => {
            const sec = String(step.partSection || step.fields?.partSection || 'GENERAL').toUpperCase().trim() || 'GENERAL';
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
    }, [sequence]);

    const totalDaysLabel = computeDaysDiff(routeCardMeta.startDate, routeCardMeta.endDate);

    // Compute live total produced from last steps of sections
    const liveTotalProd = useMemo(() => {
        if (routeCardMeta.totalProd !== undefined && routeCardMeta.totalProd !== '') {
            return routeCardMeta.totalProd;
        }
        if (sectionGroups.length === 0) return 0;
        const primary = sectionGroups[0].steps;
        const last = primary[primary.length - 1];
        return Number(last?.fields?.output ?? last?.fields?.extra ?? 0);
    }, [routeCardMeta.totalProd, sectionGroups]);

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

    return (
        <div className="space-y-4 no-print">
            {/* ROUTE CARD TEMPLATE PICKER BAR */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg">
                            <Layers className="w-4 h-4" />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold text-slate-900">
                                Factory Route Card Templates (Finish-Wise Pipeline)
                            </h3>
                            <p className="text-xs text-slate-500">
                                Excel format ke 15 finish routes me se select karein ya apna custom Route Card template save karein.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer">
                            <input
                                type="checkbox"
                                checked={singleSectionOnly}
                                onChange={(e) => setSingleSectionOnly(e.target.checked)}
                                className="accent-slate-900"
                            />
                            Single Section Only
                        </label>

                        <button
                            type="button"
                            onClick={() => setShowSaveTpl((v) => !v)}
                            disabled={sequence.length === 0}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                            <Bookmark className="w-3.5 h-3.5" />
                            Save as Template
                        </button>

                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                        >
                            <Printer className="w-3.5 h-3.5" />
                            Print Route Card
                        </button>
                    </div>
                </div>

                {showSaveTpl && (
                    <div className="flex flex-col sm:flex-row gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                        <input
                            type="text"
                            value={customTplName}
                            onChange={(e) => setCustomTplName(e.target.value)}
                            placeholder="New Route Card Template Name (e.g. ROSE GOLD HANDLE)..."
                            className="flex-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-medium outline-none focus:border-slate-900"
                        />
                        <button
                            type="button"
                            onClick={handleSaveTplClick}
                            className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                        >
                            Save Template
                        </button>
                    </div>
                )}

                {/* Horizontal Quick Template Chips */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(routeCardTemplates || []).map((tpl) => {
                        const isCustom = !tpl.id.startsWith('rc-') || tpl.id.startsWith('rc-custom-');
                        const active = selectedTemplateId === tpl.id;
                        return (
                            <div
                                key={tpl.id}
                                className={`inline-flex items-center gap-1 rounded-lg border text-xs font-semibold transition-colors ${
                                    active
                                        ? 'bg-slate-900 border-slate-900 text-white'
                                        : 'bg-slate-50 hover:bg-white border-slate-200 text-slate-700'
                                }`}
                            >
                                <button
                                    type="button"
                                    disabled={isDispatched || !canSave}
                                    onClick={() => handleTriggerApply(tpl.id)}
                                    className="px-2.5 py-1.5 cursor-pointer disabled:opacity-50"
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
                                        className="pr-2 text-rose-500 hover:text-rose-700"
                                        title="Delete custom template"
                                    >
                                        <Trash2 className="w-3 h-3" />
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* EXCEL-STYLE INTERACTIVE ROUTE CARD SHEET */}
            <div className="bg-white rounded-xl border-2 border-slate-800 shadow-sm overflow-hidden">
                {/* Top Header Grid Matching Excel */}
                <div className="grid grid-cols-1 lg:grid-cols-12 border-b-2 border-slate-800">
                    <div className="lg:col-span-6 bg-red-600 text-white px-4 py-2.5 flex items-center justify-between">
                        <span className="text-lg font-black tracking-widest uppercase">ROUTE CARD</span>
                        <span className="text-xs font-bold bg-white/20 px-2 py-0.5 rounded">
                            {finishName || 'FINISH PENDING'}
                        </span>
                    </div>
                    <div className="lg:col-span-6 grid grid-cols-3 divide-x divide-slate-300 bg-slate-50 text-xs">
                        <div className="p-2">
                            <span className="text-[10px] font-bold text-slate-500 block uppercase">Start Date</span>
                            <input
                                type="date"
                                value={routeCardMeta.startDate || ''}
                                onChange={(e) => onUpdateMeta({ startDate: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-transparent font-bold text-slate-900 outline-none text-xs mt-0.5"
                            />
                        </div>
                        <div className="p-2">
                            <span className="text-[10px] font-bold text-slate-500 block uppercase">End Date</span>
                            <input
                                type="date"
                                value={routeCardMeta.endDate || ''}
                                onChange={(e) => onUpdateMeta({ endDate: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-transparent font-bold text-slate-900 outline-none text-xs mt-0.5"
                            />
                        </div>
                        <div className="p-2">
                            <span className="text-[10px] font-bold text-slate-500 block uppercase">Total Days</span>
                            <span className="font-black text-slate-900 block mt-0.5">{totalDaysLabel}</span>
                        </div>
                    </div>
                </div>

                {/* Metadata Grid (JOB NO, LOGO, PARTY, PART, FINISH, PLAN/PROD, CARRET, DEPT, ZONE) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 divide-x divide-y divide-slate-300 border-b border-slate-300 text-xs">
                    <MetaCell
                        label="JOB NO"
                        value={jobNo}
                        onChange={(v) => onUpdateMeta({ jobNo: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="LOGO"
                        value={logoName}
                        onChange={(v) => onUpdateMeta({ logo: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="PLAN QTY"
                        type="number"
                        value={planQty}
                        onChange={(v) => onUpdateMeta({ planQty: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="TOTAL PROD"
                        type="number"
                        value={liveTotalProd}
                        onChange={(v) => onUpdateMeta({ totalProd: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="NO OF CARRET"
                        value={routeCardMeta.noOfCarret || ''}
                        onChange={(v) => onUpdateMeta({ noOfCarret: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="QTY EACH CARRET"
                        value={routeCardMeta.qtyEachCarret || ''}
                        onChange={(v) => onUpdateMeta({ qtyEachCarret: v })}
                        disabled={isDispatched}
                    />

                    <MetaCell
                        label="PARTY NAME"
                        value={partyName}
                        onChange={(v) => onUpdateMeta({ partyName: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="PARTY CODE"
                        value={partyCode}
                        onChange={(v) => onUpdateMeta({ partyCode: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="L PRODUCE"
                        value={routeCardMeta.lProduce ?? ''}
                        onChange={(v) => onUpdateMeta({ lProduce: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="L REJ"
                        value={routeCardMeta.lRej ?? ''}
                        onChange={(v) => onUpdateMeta({ lRej: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="DEPT"
                        value={routeCardMeta.dept || ''}
                        onChange={(v) => onUpdateMeta({ dept: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="ZONE"
                        value={routeCardMeta.zone || ''}
                        onChange={(v) => onUpdateMeta({ zone: v })}
                        disabled={isDispatched}
                    />

                    <MetaCell
                        label="PART CODE"
                        value={partCode}
                        onChange={(v) => onUpdateMeta({ partCode: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="FINISH"
                        value={finishName}
                        onChange={(v) => onUpdateMeta({ finish: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="R PRODUCE"
                        value={routeCardMeta.rProduce ?? ''}
                        onChange={(v) => onUpdateMeta({ rProduce: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="R REJ"
                        value={routeCardMeta.rRej ?? ''}
                        onChange={(v) => onUpdateMeta({ rRej: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="NO OF DISH"
                        value={routeCardMeta.noOfDish || ''}
                        onChange={(v) => onUpdateMeta({ noOfDish: v })}
                        disabled={isDispatched}
                    />
                    <MetaCell
                        label="QTY EACH DISH"
                        value={routeCardMeta.qtyEachDish || ''}
                        onChange={(v) => onUpdateMeta({ qtyEachDish: v })}
                        disabled={isDispatched}
                    />
                </div>

                {/* R-HALL / K-HALL / KNOB Summary Strip */}
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-300 border-b-2 border-slate-800 bg-slate-50/70 text-xs">
                    <div className="p-2.5 grid grid-cols-4 gap-2 items-center">
                        <div>
                            <span className="text-[10px] font-bold text-slate-500 block">HALL / KNOB 1</span>
                            <input
                                type="text"
                                placeholder="R-HALL / KNOB"
                                value={routeCardMeta.rHallLabel ?? 'R-HALL'}
                                onChange={(e) => onUpdateMeta({ rHallLabel: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-white border border-slate-200 rounded px-2 py-1 font-bold text-slate-800 mt-0.5"
                            />
                        </div>
                        <div>
                            <span className="text-[10px] font-bold text-slate-500 block">SPEC / TYPE</span>
                            <input
                                type="text"
                                placeholder="e.g. SLIM / SS"
                                value={routeCardMeta.rHallSpec || ''}
                                onChange={(e) => onUpdateMeta({ rHallSpec: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-white border border-slate-200 rounded px-2 py-1 font-semibold mt-0.5"
                            />
                        </div>
                        <div>
                            <span className="text-[10px] font-bold text-slate-500 block">PLAN QTY</span>
                            <input
                                type="number"
                                value={routeCardMeta.rHallPlanQty ?? ''}
                                onChange={(e) => onUpdateMeta({ rHallPlanQty: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-white border border-slate-200 rounded px-2 py-1 font-bold mt-0.5"
                            />
                        </div>
                        <div>
                            <span className="text-[10px] font-bold text-slate-500 block">PRODUCE / REJ</span>
                            <input
                                type="text"
                                placeholder="Prod / Rej"
                                value={routeCardMeta.rHallProd || ''}
                                onChange={(e) => onUpdateMeta({ rHallProd: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-white border border-slate-200 rounded px-2 py-1 font-semibold mt-0.5"
                            />
                        </div>
                    </div>

                    <div className="p-2.5 grid grid-cols-4 gap-2 items-center">
                        <div>
                            <span className="text-[10px] font-bold text-slate-500 block">HALL / KEY 2</span>
                            <input
                                type="text"
                                placeholder="K-HALL"
                                value={routeCardMeta.kHallLabel ?? 'K-HALL'}
                                onChange={(e) => onUpdateMeta({ kHallLabel: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-white border border-slate-200 rounded px-2 py-1 font-bold text-slate-800 mt-0.5"
                            />
                        </div>
                        <div>
                            <span className="text-[10px] font-bold text-slate-500 block">SPEC / TYPE</span>
                            <input
                                type="text"
                                placeholder="e.g. SLIM SQ."
                                value={routeCardMeta.kHallSpec || ''}
                                onChange={(e) => onUpdateMeta({ kHallSpec: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-white border border-slate-200 rounded px-2 py-1 font-semibold mt-0.5"
                            />
                        </div>
                        <div>
                            <span className="text-[10px] font-bold text-slate-500 block">PLAN QTY</span>
                            <input
                                type="number"
                                value={routeCardMeta.kHallPlanQty ?? ''}
                                onChange={(e) => onUpdateMeta({ kHallPlanQty: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-white border border-slate-200 rounded px-2 py-1 font-bold mt-0.5"
                            />
                        </div>
                        <div>
                            <span className="text-[10px] font-bold text-slate-500 block">PRODUCE / REJ</span>
                            <input
                                type="text"
                                placeholder="Prod / Rej"
                                value={routeCardMeta.kHallProd || ''}
                                onChange={(e) => onUpdateMeta({ kHallProd: e.target.value })}
                                disabled={isDispatched}
                                className="w-full bg-white border border-slate-200 rounded px-2 py-1 font-semibold mt-0.5"
                            />
                        </div>
                    </div>
                </div>

                {/* PROCESS SECTIONS (HANDLE, DABBI, FACHRI, etc.) */}
                {sectionGroups.length === 0 ? (
                    <div className="p-10 text-center text-slate-400 text-sm">
                        Select any Route Card Template above (e.g. <strong>SS MATT</strong>, <strong>PVD MATT</strong>, <strong>AB GLOSSY</strong>, <strong>Z.BLACK</strong>) to populate HANDLE &amp; DABBI steps automatically.
                    </div>
                ) : (
                    sectionGroups.map((group) => (
                        <div key={group.section} className="border-b-2 border-slate-800 last:border-b-0">
                            <div className="overflow-x-auto">
                                <table className="w-full border-collapse text-left text-xs min-w-[920px]">
                                    <thead>
                                        <tr className="bg-amber-300 text-slate-950 font-black uppercase text-[11px] border-b border-slate-800">
                                            <th className="p-2 border-r border-slate-700 w-36">
                                                PROCESS NAME ({group.section})
                                            </th>
                                            <th className="p-2 border-r border-slate-700 w-32">START DATE</th>
                                            <th className="p-2 border-r border-slate-700 w-40">OPERATOR / PARTY</th>
                                            <th className="p-2 border-r border-slate-700 w-28">BATCH NO.</th>
                                            <th className="p-2 border-r border-slate-700 w-20">QC</th>
                                            <th className="p-2 border-r border-slate-700 w-24 text-right">PLAN QTY</th>
                                            <th className="p-2 border-r border-slate-700 w-24 text-right">PROD. QTY</th>
                                            <th className="p-2 border-r border-slate-700 w-24 text-right">REJ. QTY</th>
                                            <th className="p-2 border-r border-slate-700">REJECTION REASON</th>
                                            <th className="p-2 border-r border-slate-700 w-24">SUP. SIGN</th>
                                            {!isDispatched && canSave && (
                                                <th className="p-2 w-10 text-center">DEL</th>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200">
                                        {group.steps.map((step) => {
                                            const f = step.fields || {};
                                            return (
                                                <tr key={step.stepId} className="hover:bg-slate-50/80">
                                                    <td className="p-1.5 border-r border-slate-200 font-bold">
                                                        <input
                                                            type="text"
                                                            value={step.processName || ''}
                                                            disabled={isDispatched || !canSave}
                                                            onChange={(e) =>
                                                                onStepUpdate(step.stepId, { processName: e.target.value })
                                                            }
                                                            className="w-full px-1.5 py-1 bg-transparent font-bold text-slate-900 outline-none focus:bg-white focus:ring-1 focus:ring-slate-400 rounded"
                                                        />
                                                    </td>
                                                    <td className="p-1.5 border-r border-slate-200">
                                                        <input
                                                            type="date"
                                                            value={f.startDate || ''}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onFieldChange(step.stepId, 'startDate', e.target.value)
                                                            }
                                                            className="w-full px-1 py-1 bg-transparent text-slate-700 outline-none focus:bg-white rounded"
                                                        />
                                                    </td>
                                                    <td className="p-1.5 border-r border-slate-200">
                                                        <input
                                                            type="text"
                                                            list="rc-party-list"
                                                            placeholder="Operator / Party"
                                                            value={step.partyName || f.partyName || ''}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onStepUpdate(step.stepId, { partyName: e.target.value })
                                                            }
                                                            className="w-full px-1.5 py-1 bg-transparent font-medium text-slate-800 outline-none focus:bg-white rounded"
                                                        />
                                                    </td>
                                                    <td className="p-1.5 border-r border-slate-200">
                                                        <input
                                                            type="text"
                                                            placeholder="Batch"
                                                            value={f.batchNumber || ''}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onFieldChange(step.stepId, 'batchNumber', e.target.value)
                                                            }
                                                            className="w-full px-1.5 py-1 bg-transparent text-slate-700 outline-none focus:bg-white rounded"
                                                        />
                                                    </td>
                                                    <td className="p-1.5 border-r border-slate-200">
                                                        <input
                                                            type="text"
                                                            placeholder="OK"
                                                            value={f.qc || ''}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onFieldChange(step.stepId, 'qc', e.target.value)
                                                            }
                                                            className="w-full px-1.5 py-1 bg-transparent font-semibold text-slate-700 outline-none focus:bg-white rounded"
                                                        />
                                                    </td>
                                                    <td className="p-1.5 border-r border-slate-200">
                                                        <input
                                                            type="number"
                                                            value={f.inputQty ?? ''}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onFieldChange(step.stepId, 'inputQty', Number(e.target.value))
                                                            }
                                                            className="w-full px-1.5 py-1 bg-transparent font-bold text-right text-slate-900 outline-none focus:bg-white rounded"
                                                        />
                                                    </td>
                                                    <td className="p-1.5 border-r border-slate-200">
                                                        <input
                                                            type="number"
                                                            value={f.extra ?? f.output ?? ''}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onFieldChange(step.stepId, 'extra', Number(e.target.value))
                                                            }
                                                            className="w-full px-1.5 py-1 bg-transparent font-bold text-right text-emerald-700 outline-none focus:bg-white rounded"
                                                        />
                                                    </td>
                                                    <td className="p-1.5 border-r border-slate-200">
                                                        <input
                                                            type="number"
                                                            value={f.rejection ?? ''}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onFieldChange(step.stepId, 'rejection', Number(e.target.value))
                                                            }
                                                            className="w-full px-1.5 py-1 bg-transparent font-bold text-right text-rose-700 outline-none focus:bg-white rounded"
                                                        />
                                                    </td>
                                                    <td className="p-1.5 border-r border-slate-200">
                                                        <input
                                                            type="text"
                                                            placeholder="Reason"
                                                            value={f.rejectionReason || ''}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onFieldChange(step.stepId, 'rejectionReason', e.target.value)
                                                            }
                                                            className="w-full px-1.5 py-1 bg-transparent text-slate-700 outline-none focus:bg-white rounded"
                                                        />
                                                    </td>
                                                    <td className="p-1.5 border-r border-slate-200">
                                                        <input
                                                            type="text"
                                                            placeholder="Sign"
                                                            value={f.supSign || ''}
                                                            disabled={isDispatched}
                                                            onChange={(e) =>
                                                                onFieldChange(step.stepId, 'supSign', e.target.value)
                                                            }
                                                            className="w-full px-1.5 py-1 bg-transparent text-slate-700 outline-none focus:bg-white rounded"
                                                        />
                                                    </td>
                                                    {!isDispatched && canSave && (
                                                        <td className="p-1.5 text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => onRemoveStep(step.stepId)}
                                                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                                                title="Remove row"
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

                            {!isDispatched && canSave && (
                                <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => onAddSectionStep(group.section)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                                    >
                                        <Plus className="w-3 h-3" /> Add {group.section} Step
                                    </button>
                                </div>
                            )}
                        </div>
                    ))
                )}

                <datalist id="rc-party-list">
                    {customers.map((c) => (
                        <option key={c._id} value={c.firmName || c.personalName}>
                            {c.group ? `[${c.group}]` : ''} {c.city || ''}
                        </option>
                    ))}
                </datalist>

                {/* NOTE Footer */}
                <div className="p-3 bg-slate-50 border-t border-slate-300 flex items-center gap-2 text-xs">
                    <span className="font-black text-slate-800 uppercase shrink-0">NOTE:</span>
                    <input
                        type="text"
                        placeholder="Add special instructions, carrier note, plating instructions..."
                        value={routeCardMeta.note || ''}
                        disabled={isDispatched}
                        onChange={(e) => onUpdateMeta({ note: e.target.value })}
                        className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 font-medium text-slate-800 outline-none focus:border-slate-900"
                    />
                </div>
            </div>
        </div>
    );
}

function MetaCell({ label, value, onChange, type = 'text', disabled }) {
    return (
        <div className="p-2 bg-white">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">{label}</span>
            <input
                type={type}
                value={value}
                disabled={disabled}
                onChange={(e) => onChange(e.target.value)}
                className="w-full bg-transparent font-bold text-slate-900 outline-none mt-0.5 text-xs"
            />
        </div>
    );
}

// Formal A4 Printable Route Card Sheet (Excel Format — visible ONLY in window.print())
export function RouteCardPrintSheet({
    order,
    activeVariant,
    sequence,
    routeCardMeta = {},
    defaultOrderQty = 0
}) {
    const jobNo = routeCardMeta.jobNo || order?.piNo || '-';
    const logoName = routeCardMeta.logo || order?.brandName || '-';
    const partyName = routeCardMeta.partyName || order?.name || '-';
    const partyCode = routeCardMeta.partyCode || activeVariant?.partyCode || order?.partyCode || '-';
    const partCode =
        routeCardMeta.partCode ||
        (activeVariant ? `${activeVariant.rudraCode} ${activeVariant.size || ''}`.trim() : order?.items?.[0]?.rudraCode || '-');
    const finishName = routeCardMeta.finish || activeVariant?.finishing || order?.items?.[0]?.finishing || '-';
    const planQty = routeCardMeta.planQty !== undefined && routeCardMeta.planQty !== '' ? routeCardMeta.planQty : defaultOrderQty;

    const sectionGroups = useMemo(() => {
        const buckets = new Map();
        (sequence || []).forEach((step) => {
            const sec = String(step.partSection || step.fields?.partSection || 'GENERAL').toUpperCase().trim() || 'GENERAL';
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
    }, [sequence]);

    return (
        <div className="print-only p-2 text-slate-950 text-[10px]">
            <table className="w-full border-collapse border-2 border-slate-900 mb-2">
                <tbody>
                    <tr>
                        <td colSpan={4} className="bg-red-600 text-white font-black text-base px-3 py-1.5 border border-slate-900 tracking-wider">
                            ROUTE CARD
                        </td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">
                            START DATE: <span className="font-normal">{routeCardMeta.startDate || '-'}</span>
                        </td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">
                            END DATE: <span className="font-normal">{routeCardMeta.endDate || '-'}</span>
                        </td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">
                            DAYS: <span className="font-normal">{computeDaysDiff(routeCardMeta.startDate, routeCardMeta.endDate)}</span>
                        </td>
                    </tr>
                    <tr>
                        <td className="border border-slate-900 px-2 py-1 font-bold">JOB NO: {jobNo}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">LOGO: {logoName}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">PLAN QTY: {planQty}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">TOTAL PROD: {routeCardMeta.totalProd || ''}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">NO OF CARRET: {routeCardMeta.noOfCarret || ''}</td>
                        <td colSpan={2} className="border border-slate-900 px-2 py-1 font-bold">
                            QTY EACH CARRET: {routeCardMeta.qtyEachCarret || ''}
                        </td>
                    </tr>
                    <tr>
                        <td className="border border-slate-900 px-2 py-1 font-bold">PARTY NAME: {partyName}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">PARTY CODE: {partyCode}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">L PRODUCE: {routeCardMeta.lProduce ?? ''}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">L REJ: {routeCardMeta.lRej ?? ''}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">DEPT: {routeCardMeta.dept || ''}</td>
                        <td colSpan={2} className="border border-slate-900 px-2 py-1 font-bold">ZONE: {routeCardMeta.zone || ''}</td>
                    </tr>
                    <tr>
                        <td className="border border-slate-900 px-2 py-1 font-bold">PART CODE: {partCode}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">FINISH: {finishName}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">R PRODUCE: {routeCardMeta.rProduce ?? ''}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">R REJ: {routeCardMeta.rRej ?? ''}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">NO OF DISH: {routeCardMeta.noOfDish || ''}</td>
                        <td colSpan={2} className="border border-slate-900 px-2 py-1 font-bold">QTY EACH DISH: {routeCardMeta.qtyEachDish || ''}</td>
                    </tr>
                    <tr className="bg-slate-100">
                        <td className="border border-slate-900 px-2 py-1 font-bold">{routeCardMeta.rHallLabel || 'R-HALL'}: {routeCardMeta.rHallSpec || ''}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">PLAN QTY: {routeCardMeta.rHallPlanQty ?? ''}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">PRODUCE/REJ: {routeCardMeta.rHallProd || ''}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">{routeCardMeta.kHallLabel || 'K-HALL'}: {routeCardMeta.kHallSpec || ''}</td>
                        <td className="border border-slate-900 px-2 py-1 font-bold">PLAN QTY: {routeCardMeta.kHallPlanQty ?? ''}</td>
                        <td colSpan={2} className="border border-slate-900 px-2 py-1 font-bold">PRODUCE/REJ: {routeCardMeta.kHallProd || ''}</td>
                    </tr>
                </tbody>
            </table>

            {sectionGroups.map((group) => (
                <table key={group.section} className="w-full border-collapse border-2 border-slate-900 mb-2">
                    <thead>
                        <tr className="bg-amber-300 font-black uppercase text-[9px]">
                            <th className="border border-slate-900 px-1.5 py-1 text-left">PROCESS NAME ({group.section})</th>
                            <th className="border border-slate-900 px-1.5 py-1 text-left">START DATE</th>
                            <th className="border border-slate-900 px-1.5 py-1 text-left">OPERATOR / PARTY</th>
                            <th className="border border-slate-900 px-1.5 py-1 text-left">BATCH NO.</th>
                            <th className="border border-slate-900 px-1.5 py-1 text-left">QC</th>
                            <th className="border border-slate-900 px-1.5 py-1 text-right">PLAN QTY</th>
                            <th className="border border-slate-900 px-1.5 py-1 text-right">PROD. QTY</th>
                            <th className="border border-slate-900 px-1.5 py-1 text-right">REJ. QTY</th>
                            <th className="border border-slate-900 px-1.5 py-1 text-left">REJECTION REASON</th>
                            <th className="border border-slate-900 px-1.5 py-1 text-left">SUP. SIGN</th>
                        </tr>
                    </thead>
                    <tbody>
                        {group.steps.map((s, idx) => (
                            <tr key={s.stepId || idx} className="print-break-inside-avoid">
                                <td className="border border-slate-900 px-1.5 py-1 font-bold">{s.processName}</td>
                                <td className="border border-slate-900 px-1.5 py-1">{s.fields?.startDate || ''}</td>
                                <td className="border border-slate-900 px-1.5 py-1">{s.partyName || s.fields?.partyName || ''}</td>
                                <td className="border border-slate-900 px-1.5 py-1">{s.fields?.batchNumber || ''}</td>
                                <td className="border border-slate-900 px-1.5 py-1">{s.fields?.qc || ''}</td>
                                <td className="border border-slate-900 px-1.5 py-1 text-right font-bold">{s.fields?.inputQty ?? ''}</td>
                                <td className="border border-slate-900 px-1.5 py-1 text-right font-bold">{s.fields?.extra ?? s.fields?.output ?? ''}</td>
                                <td className="border border-slate-900 px-1.5 py-1 text-right">{s.fields?.rejection ?? ''}</td>
                                <td className="border border-slate-900 px-1.5 py-1">{s.fields?.rejectionReason || ''}</td>
                                <td className="border border-slate-900 px-1.5 py-1">{s.fields?.supSign || ''}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            ))}

            <div className="border-2 border-slate-900 px-2.5 py-1.5 font-bold">
                NOTE: <span className="font-normal">{routeCardMeta.note || ''}</span>
            </div>
        </div>
    );
}
