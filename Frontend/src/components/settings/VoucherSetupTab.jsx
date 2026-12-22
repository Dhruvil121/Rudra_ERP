import { useState } from 'react';
import { Loader2, Save, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useVoucherSetup, useSaveVoucherSetup } from '../../hooks/useAccountingData';
import { useFeedback } from '../../context/FeedbackContext';

const CATEGORIES = [
    { key: 'sales_invoice', label: 'Sales Invoice' },
    { key: 'challan', label: 'Delivery Challan' },
    { key: 'purchase_bill', label: 'Purchase Bill' },
    { key: 'sales_return', label: 'Sales Return' },
    { key: 'credit_note', label: 'Credit Note' },
    { key: 'debit_note', label: 'Debit Note' },
    { key: 'receipt', label: 'Cash/Bank Receipt' },
    { key: 'payment', label: 'Cash/Bank Payment' },
];

export default function VoucherSetupTab() {
    const { data: setupData, isLoading } = useVoucherSetup();
    const saveMutation = useSaveVoucherSetup();
    const { showToast } = useFeedback();

    const [selectedKey, setSelectedKey] = useState('sales_invoice');
    const [overrides, setOverrides] = useState(null);
    const draft = overrides ?? setupData ?? {};

    const currentRule = draft[selectedKey] || {
        defaultCashDebit: 'Debit',
        freeQtyRequired: false,
        negativeStockWarning: true,
        blockNegativeStock: false,
        autoUpdateMasterRate: true,
        autoAlignNumber: true,
        defaultGstRate: 18,
        prefix: 'INV',
        nextNumber: 1001,
    };

    const setField = (field, val) => {
        setOverrides((prev) => {
            const base = prev ?? JSON.parse(JSON.stringify(setupData || {}));
            return {
                ...base,
                [selectedKey]: {
                    ...(base[selectedKey] || currentRule),
                    [field]: val,
                },
            };
        });
    };

    const handleSave = async () => {
        try {
            const saved = await saveMutation.mutateAsync(draft);
            setOverrides(JSON.parse(JSON.stringify(saved || draft)));
            showToast('Voucher Setup rules saved and active across all forms!', 'success');
        } catch (err) {
            showToast(err.message || 'Failed to save voucher setup', 'error');
        }
    };

    const handleReset = async () => {
        try {
            const fresh = await saveMutation.mutateAsync({ reset: true });
            setOverrides(JSON.parse(JSON.stringify(fresh)));
            showToast('Voucher Setup reset to factory defaults', 'success');
        } catch (err) {
            showToast(err.message || 'Reset failed', 'error');
        }
    };

    if (isLoading) {
        return (
            <div className="p-12 flex justify-center bg-white rounded-md border border-slate-300">
                <Loader2 className="w-6 h-6 animate-spin text-[#0d9488]" />
            </div>
        );
    }

    return (
        <div className="bg-white rounded-md border border-slate-300 shadow-2xs overflow-hidden">
            <div className="px-4 py-2.5 bg-[#0f2942] text-white flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide">
                    <SlidersHorizontal className="w-4 h-4 text-teal-300" />
                    Voucher Setup &amp; Entry Controls
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={handleReset}
                        disabled={saveMutation.isPending}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white/10 hover:bg-white/20 border border-white/20 rounded text-[11px] font-bold cursor-pointer"
                    >
                        <RotateCcw className="w-3 h-3" /> Reset Defaults
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saveMutation.isPending}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-[#0d9488] hover:bg-[#0f766e] rounded text-[11px] font-bold cursor-pointer"
                    >
                        {saveMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                        Save Setup
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12">
                {/* Left Categories */}
                <div className="md:col-span-3 border-b md:border-b-0 md:border-r border-slate-300 bg-slate-50 p-2 space-y-1">
                    {CATEGORIES.map((c) => {
                        const active = selectedKey === c.key;
                        return (
                            <button
                                key={c.key}
                                type="button"
                                onClick={() => setSelectedKey(c.key)}
                                className={`w-full text-left px-3 py-2 rounded text-xs font-bold transition-colors cursor-pointer ${
                                    active
                                        ? 'bg-[#0f2942] text-white'
                                        : 'text-slate-700 hover:bg-slate-200/70'
                                }`}
                            >
                                {c.label}
                            </button>
                        );
                    })}
                </div>

                {/* Right Setting Table */}
                <div className="md:col-span-9 overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700 uppercase">
                                <th className="p-3">Setting Description</th>
                                <th className="p-3 w-56">Value</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                            <tr>
                                <td className="p-3 font-semibold text-slate-800">Default Cash / Debit Mode</td>
                                <td className="p-3">
                                    <select
                                        value={currentRule.defaultCashDebit || 'Debit'}
                                        onChange={(e) => setField('defaultCashDebit', e.target.value)}
                                        className="w-full px-2.5 py-1 border border-slate-300 rounded font-bold bg-white"
                                    >
                                        <option value="Debit">Debit (Credit Party A/c)</option>
                                        <option value="Cash">Cash (Auto Cash Receipt/Pay)</option>
                                    </select>
                                </td>
                            </tr>
                            <tr>
                                <td className="p-3 font-semibold text-slate-800">Document Number Prefix</td>
                                <td className="p-3">
                                    <input
                                        value={currentRule.prefix || ''}
                                        onChange={(e) => setField('prefix', e.target.value.toUpperCase())}
                                        className="w-full px-2.5 py-1 border border-slate-300 rounded font-mono font-bold uppercase"
                                    />
                                </td>
                            </tr>
                            <tr>
                                <td className="p-3 font-semibold text-slate-800">Next Auto Voucher Number</td>
                                <td className="p-3">
                                    <input
                                        type="number"
                                        min="1"
                                        value={currentRule.nextNumber || 1001}
                                        onChange={(e) => setField('nextNumber', Number(e.target.value || 1001))}
                                        className="w-full px-2.5 py-1 border border-slate-300 rounded font-bold"
                                    />
                                </td>
                            </tr>
                            <tr>
                                <td className="p-3 font-semibold text-slate-800">Default GST Rate (%)</td>
                                <td className="p-3">
                                    <select
                                        value={currentRule.defaultGstRate ?? 18}
                                        onChange={(e) => setField('defaultGstRate', Number(e.target.value))}
                                        className="w-full px-2.5 py-1 border border-slate-300 rounded font-bold bg-white"
                                    >
                                        {[0, 5, 12, 18, 28].map((r) => (
                                            <option key={r} value={r}>{r}%</option>
                                        ))}
                                    </select>
                                </td>
                            </tr>
                            {[
                                ['freeQtyRequired', 'Free Quantity Column Required?'],
                                ['autoAlignNumber', 'Auto Align / Increment Bill Number?'],
                                ['autoUpdateMasterRate', 'Online Master Rate Update (Purchase / Sales Rate)?'],
                                ['negativeStockWarning', 'Show Negative Stock Warning?'],
                                ['blockNegativeStock', 'Strictly Block Negative Stock Save?'],
                            ].map(([field, label]) => (
                                <tr key={field}>
                                    <td className="p-3 font-semibold text-slate-800">{label}</td>
                                    <td className="p-3">
                                        <select
                                            value={currentRule[field] ? 'yes' : 'no'}
                                            onChange={(e) => setField(field, e.target.value === 'yes')}
                                            className="w-full px-2.5 py-1 border border-slate-300 rounded font-bold bg-white"
                                        >
                                            <option value="yes">Yes</option>
                                            <option value="no">No</option>
                                        </select>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
