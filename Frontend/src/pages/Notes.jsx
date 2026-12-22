import { useState, useMemo } from 'react';
import { RotateCcw, Plus, Trash2, Loader2, X, Check } from 'lucide-react';
import { useBillingDocs, useCreateBillingDoc, useDeleteBillingDoc } from '../hooks/useAccountingData';
import { useCustomerList } from '../hooks/useCustomerData';
import { useFeedback } from '../context/FeedbackContext';

const formatINR = (n) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const NOTE_TYPES = [
    { id: 'sales_return', label: 'Sales Return' },
    { id: 'credit_note', label: 'Credit Note' },
    { id: 'debit_note', label: 'Debit Note' },
];

export default function NotesModule() {
    const { data: allDocs = [], isLoading } = useBillingDocs('all');
    const { data: customers = [] } = useCustomerList();
    const createMutation = useCreateBillingDoc();
    const deleteMutation = useDeleteBillingDoc();
    const { showToast, showConfirm } = useFeedback();

    const [activeType, setActiveType] = useState('sales_return');
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState({
        docType: 'sales_return',
        date: new Date().toISOString().slice(0, 10),
        partyName: '',
        partyGstin: '',
        gstType: 'CGST_SGST',
        notes: '',
        description: '',
        qty: 1,
        rate: 0,
        gstRate: 18,
    });

    const docs = useMemo(() => allDocs.filter((d) => d.docType === activeType), [allDocs, activeType]);

    const handleSave = async (e) => {
        e.preventDefault();
        if (!form.partyName.trim() || !form.description.trim()) {
            showToast('Please enter Party Name and Reason / Item Description', 'warning');
            return;
        }
        try {
            await createMutation.mutateAsync({
                docType: form.docType,
                date: form.date,
                partyName: form.partyName,
                partyGstin: form.partyGstin,
                gstType: form.gstType,
                notes: form.notes,
                items: [
                    {
                        description: form.description,
                        qty: Number(form.qty || 1),
                        uom: 'Pcs',
                        rate: Number(form.rate || 0),
                        gstRate: Number(form.gstRate || 0),
                    },
                ],
            });
            showToast('Note / Return saved and synced to Party Ledger!', 'success');
            setShowForm(false);
        } catch (err) {
            showToast(err.message || 'Failed to save note', 'error');
        }
    };

    const handleDelete = async (doc) => {
        const ok = await showConfirm(`Delete ${doc.docNo}?`, 'This removes the adjustment from Party Ledger.');
        if (!ok) return;
        try {
            await deleteMutation.mutateAsync(doc._id);
            showToast(`Deleted ${doc.docNo}`, 'success');
        } catch (err) {
            showToast(err.message || 'Delete failed', 'error');
        }
    };

    return (
        <div className="space-y-3.5 w-full min-w-0 pb-10">
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3 border-b border-slate-300">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-[#0f2942] text-teal-300 rounded-md shrink-0">
                        <RotateCcw className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900">Sales Return, Credit &amp; Debit Notes</h1>
                        <p className="text-xs sm:text-sm text-slate-500">
                            Issue returns and ledger adjustments automatically reflected in Party Khata &amp; GST
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => {
                        setForm((p) => ({ ...p, docType: activeType }));
                        setShowForm((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded-md cursor-pointer self-start sm:self-auto"
                >
                    <Plus className="w-3.5 h-3.5" /> New Entry
                </button>
            </div>

            {showForm && (
                <form onSubmit={handleSave} className="no-print erp-form bg-white rounded-md border border-slate-300 p-4 shadow-sm space-y-3 text-xs">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                        <h2 className="text-sm font-black text-[#0f2942] uppercase">Create Return / Note</h2>
                        <button type="button" onClick={() => setShowForm(false)} className="text-slate-500 cursor-pointer">
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Document Type</label>
                            <select
                                value={form.docType}
                                onChange={(e) => setForm((p) => ({ ...p, docType: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-bold"
                            >
                                {NOTE_TYPES.map((t) => (
                                    <option key={t.id} value={t.id}>{t.label}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Party Name *</label>
                            <input
                                list="notes-parties"
                                value={form.partyName}
                                onChange={(e) => setForm((p) => ({ ...p, partyName: e.target.value }))}
                                placeholder="Customer or Vendor..."
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                                required
                            />
                            <datalist id="notes-parties">
                                {customers.map((c) => (
                                    <option key={c._id} value={c.firmName} />
                                ))}
                            </datalist>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Date</label>
                            <input
                                type="date"
                                value={form.date}
                                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">GST Mode</label>
                            <select
                                value={form.gstType}
                                onChange={(e) => setForm((p) => ({ ...p, gstType: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                            >
                                <option value="CGST_SGST">CGST + SGST</option>
                                <option value="IGST">IGST</option>
                                <option value="EXEMPT">Without GST</option>
                            </select>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <div className="sm:col-span-5">
                            <label className="font-bold text-slate-600 block mb-1">Item / Reason *</label>
                            <input
                                value={form.description}
                                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                                placeholder="e.g. Damaged pieces return / Rate difference..."
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                                required
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="font-bold text-slate-600 block mb-1">Qty</label>
                            <input
                                type="number"
                                min="1"
                                value={form.qty}
                                onChange={(e) => setForm((p) => ({ ...p, qty: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-right font-bold"
                            />
                        </div>
                        <div className="sm:col-span-3">
                            <label className="font-bold text-slate-600 block mb-1">Rate / Value (₹)</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.rate}
                                onChange={(e) => setForm((p) => ({ ...p, rate: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-right font-bold"
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="font-bold text-slate-600 block mb-1">GST %</label>
                            <input
                                type="number"
                                min="0"
                                max="28"
                                value={form.gstType === 'EXEMPT' ? 0 : form.gstRate}
                                disabled={form.gstType === 'EXEMPT'}
                                onChange={(e) => setForm((p) => ({ ...p, gstRate: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-right"
                            />
                        </div>
                    </div>
                    <div className="flex justify-end">
                        <button
                            type="submit"
                            disabled={createMutation.isPending}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0d9488] hover:bg-[#0f766e] text-white font-bold rounded-md cursor-pointer"
                        >
                            {createMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            Save Entry
                        </button>
                    </div>
                </form>
            )}

            <div className="no-print bg-white p-2 rounded-md border border-slate-300 flex flex-wrap gap-1.5">
                {NOTE_TYPES.map((t) => {
                    const count = allDocs.filter((d) => d.docType === t.id).length;
                    return (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setActiveType(t.id)}
                            className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                                activeType === t.id ? 'bg-[#0f2942] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                        >
                            {t.label} ({count})
                        </button>
                    );
                })}
            </div>

            <div className="no-print bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs">
                {isLoading ? (
                    <div className="p-10 flex justify-center">
                        <Loader2 className="w-6 h-6 animate-spin text-[#0d9488]" />
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700 uppercase">
                                    <th className="p-3">Note No. &amp; Date</th>
                                    <th className="p-3">Party</th>
                                    <th className="p-3">Particulars</th>
                                    <th className="p-3 text-right">Amount</th>
                                    <th className="p-3 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {docs.map((doc) => (
                                    <tr key={doc._id} className="hover:bg-slate-50">
                                        <td className="p-3 whitespace-nowrap">
                                            <div className="font-bold text-[#0f2942]">{doc.docNo}</div>
                                            <div className="text-[11px] text-slate-500">{new Date(doc.date).toLocaleDateString('en-IN')}</div>
                                        </td>
                                        <td className="p-3 font-semibold text-slate-900">{doc.partyName}</td>
                                        <td className="p-3 text-slate-600">{(doc.items || []).map((i) => i.description).join(', ')}</td>
                                        <td className="p-3 text-right font-black tabular-nums">{formatINR(doc.grandTotal)}</td>
                                        <td className="p-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => handleDelete(doc)}
                                                className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded cursor-pointer"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                {docs.length === 0 && (
                                    <tr>
                                        <td colSpan={5} className="p-10 text-center text-slate-400">
                                            No entries recorded in this category yet.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
