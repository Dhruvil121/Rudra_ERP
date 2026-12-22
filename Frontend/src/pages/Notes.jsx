import { useState, useMemo } from 'react';
import { RotateCcw, Plus, Trash2, Loader2, X, Check, Printer, PackageCheck } from 'lucide-react';
import { useBillingDocs, useCreateBillingDoc, useDeleteBillingDoc } from '../hooks/useAccountingData';
import { useCustomerList } from '../hooks/useCustomerData';
import { useInventory } from '../hooks/useInventoryData';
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
    const { data: inventory = [] } = useInventory();
    const createMutation = useCreateBillingDoc();
    const deleteMutation = useDeleteBillingDoc();
    const { showToast, showConfirm } = useFeedback();

    const [activeType, setActiveType] = useState('sales_return');
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState({
        docType: 'sales_return',
        date: new Date().toISOString().slice(0, 10),
        docRefNo: '',
        docRefDate: '',
        partyName: '',
        partyGstin: '',
        gstType: 'CGST_SGST',
        syncStock: true,
        notes: '',
        inventoryGroupId: '',
        inventorySubItemId: '',
        itemCode: '',
        description: '',
        qty: 1,
        rate: 0,
        gstRate: 18,
    });

    const flatInventory = useMemo(() => {
        const list = [];
        inventory.forEach((g) => {
            (g.subItems || []).forEach((s) => {
                list.push({
                    groupId: g._id,
                    subId: s._id,
                    itemCode: s.itemCode || '',
                    name: s.name || '',
                    salesRate: Number(s.salesRate || s.unitCost || 0),
                });
            });
        });
        return list;
    }, [inventory]);

    const docs = useMemo(() => allDocs.filter((d) => d.docType === activeType), [allDocs, activeType]);
    const totalAmt = useMemo(() => docs.reduce((s, d) => s + Number(d.grandTotal || 0), 0), [docs]);

    const handlePickItem = (subId) => {
        const found = flatInventory.find((it) => String(it.subId) === String(subId));
        setForm((p) => ({
            ...p,
            inventoryGroupId: found?.groupId || '',
            inventorySubItemId: found?.subId || '',
            itemCode: found?.itemCode || '',
            description: found?.name || p.description,
            rate: found?.salesRate || p.rate,
        }));
    };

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
                docRefNo: form.docRefNo,
                docRefDate: form.docRefDate || undefined,
                partyName: form.partyName,
                partyGstin: form.partyGstin,
                gstType: form.gstType,
                syncStock: form.docType === 'sales_return' ? form.syncStock : false,
                notes: form.notes,
                items: [
                    {
                        itemCode: form.itemCode,
                        description: form.description,
                        qty: Number(form.qty || 1),
                        uom: 'Pcs',
                        rate: Number(form.rate || 0),
                        gstRate: Number(form.gstRate || 0),
                        inventoryGroupId: form.inventoryGroupId,
                        inventorySubItemId: form.inventorySubItemId,
                    },
                ],
            });
            showToast('Entry saved & synced to Party Ledger / GST / Stock!', 'success');
            setShowForm(false);
        } catch (err) {
            showToast(err.message || 'Failed to save note', 'error');
        }
    };

    const handleDelete = async (doc) => {
        const ok = await showConfirm(
            `Delete ${doc.docNo}?`,
            doc.stockSynced
                ? 'This removes the note AND reverses the returned stock from Inventory.'
                : 'This removes the adjustment from Party Ledger & GST.'
        );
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
                            Closed-loop returns &amp; adjustments synced to Inventory, Party Khata &amp; Net GST
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs font-bold rounded-md cursor-pointer"
                    >
                        <Printer className="w-3.5 h-3.5" /> Print
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setForm((p) => ({ ...p, docType: activeType }));
                            setShowForm((v) => !v);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded-md cursor-pointer"
                    >
                        <Plus className="w-3.5 h-3.5" /> New Entry
                    </button>
                </div>
            </div>

            {showForm && (
                <form onSubmit={handleSave} className="no-print erp-form bg-white rounded-md border-2 border-[#0f2942]/30 p-4 shadow-sm space-y-3 text-xs">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                        <h2 className="text-sm font-black text-[#0f2942] uppercase">Create Return / Note</h2>
                        <button type="button" onClick={() => setShowForm(false)} className="text-slate-500 cursor-pointer">
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Document Type</label>
                            <select
                                value={form.docType}
                                onChange={(e) => setForm((p) => ({ ...p, docType: e.target.value }))}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded font-bold bg-white"
                            >
                                {NOTE_TYPES.map((t) => (
                                    <option key={t.id} value={t.id}>{t.label}</option>
                                ))}
                            </select>
                        </div>
                        <div className="col-span-2 sm:col-span-1 lg:col-span-2">
                            <label className="font-bold text-slate-600 block mb-0.5">Party Name *</label>
                            <input
                                list="notes-parties"
                                value={form.partyName}
                                onChange={(e) => setForm((p) => ({ ...p, partyName: e.target.value }))}
                                placeholder="Customer or Vendor..."
                                className="w-full px-2 py-1.5 border border-slate-300 rounded font-semibold"
                                required
                            />
                            <datalist id="notes-parties">
                                {customers.map((c) => (
                                    <option key={c._id} value={c.firmName} />
                                ))}
                            </datalist>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Vou. Date</label>
                            <input
                                type="date"
                                value={form.date}
                                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Orig. Bill / Doc No.</label>
                            <input
                                value={form.docRefNo}
                                onChange={(e) => setForm((p) => ({ ...p, docRefNo: e.target.value }))}
                                placeholder="e.g. INV-1001"
                                className="w-full px-2 py-1.5 border border-slate-300 rounded"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        {form.docType === 'sales_return' && (
                            <div className="sm:col-span-3">
                                <label className="font-bold text-slate-600 block mb-0.5">Link Returned Stock</label>
                                <select
                                    value={form.inventorySubItemId}
                                    onChange={(e) => handlePickItem(e.target.value)}
                                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                                >
                                    <option value="">-- Optional Stock Link --</option>
                                    {flatInventory.map((it) => (
                                        <option key={it.subId} value={it.subId}>
                                            {it.itemCode ? `${it.itemCode} - ` : ''}{it.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <div className={form.docType === 'sales_return' ? 'sm:col-span-4' : 'sm:col-span-7'}>
                            <label className="font-bold text-slate-600 block mb-0.5">Item / Reason *</label>
                            <input
                                value={form.description}
                                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                                placeholder="Damaged return / Rate difference..."
                                className="w-full px-2 py-1.5 border border-slate-300 rounded"
                                required
                            />
                        </div>
                        <div className="sm:col-span-1">
                            <label className="font-bold text-slate-600 block mb-0.5">Qty</label>
                            <input
                                type="number"
                                min="1"
                                value={form.qty}
                                onChange={(e) => setForm((p) => ({ ...p, qty: e.target.value }))}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded text-right font-bold"
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="font-bold text-slate-600 block mb-0.5">Rate (₹)</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.rate}
                                onChange={(e) => setForm((p) => ({ ...p, rate: e.target.value }))}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded text-right font-bold"
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="font-bold text-slate-600 block mb-0.5">GST %</label>
                            <select
                                value={form.gstType === 'EXEMPT' ? 'EXEMPT' : String(form.gstRate)}
                                onChange={(e) => {
                                    if (e.target.value === 'EXEMPT') {
                                        setForm((p) => ({ ...p, gstType: 'EXEMPT', gstRate: 0 }));
                                    } else {
                                        setForm((p) => ({ ...p, gstType: 'CGST_SGST', gstRate: Number(e.target.value) }));
                                    }
                                }}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded font-bold bg-white"
                            >
                                <option value="EXEMPT">0% (No GST)</option>
                                <option value="5">5%</option>
                                <option value="12">12%</option>
                                <option value="18">18%</option>
                                <option value="28">28%</option>
                            </select>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                        {form.docType === 'sales_return' ? (
                            <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={form.syncStock}
                                    onChange={(e) => setForm((p) => ({ ...p, syncStock: e.target.checked }))}
                                />
                                Add returned qty back into Master Inventory
                            </label>
                        ) : <span />}
                        <button
                            type="submit"
                            disabled={createMutation.isPending}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0d9488] hover:bg-[#0f766e] text-white font-bold rounded cursor-pointer"
                        >
                            {createMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            Save Entry
                        </button>
                    </div>
                </form>
            )}

            <div className="no-print bg-white p-2 rounded-md border border-slate-300 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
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
                <span className="text-xs font-black text-[#0f2942] px-2">Total: {formatINR(totalAmt)}</span>
            </div>

            <div className="bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs">
                {isLoading ? (
                    <div className="p-10 flex justify-center">
                        <Loader2 className="w-6 h-6 animate-spin text-[#0d9488]" />
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700 uppercase">
                                    <th className="p-2.5">Vou Date</th>
                                    <th className="p-2.5">Bill / Note No.</th>
                                    <th className="p-2.5">Doc No.</th>
                                    <th className="p-2.5">Account Name</th>
                                    <th className="p-2.5">Particulars</th>
                                    <th className="p-2.5">Stock</th>
                                    <th className="p-2.5 text-right">Bill Amount</th>
                                    <th className="no-print p-2.5 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {docs.map((doc) => (
                                    <tr key={doc._id} className="hover:bg-slate-50">
                                        <td className="p-2.5 whitespace-nowrap">{new Date(doc.date).toLocaleDateString('en-IN')}</td>
                                        <td className="p-2.5 font-bold text-[#0f2942] whitespace-nowrap">{doc.docNo}</td>
                                        <td className="p-2.5 text-slate-600 whitespace-nowrap">{doc.docRefNo || '-'}</td>
                                        <td className="p-2.5 font-semibold text-slate-900">{doc.partyName}</td>
                                        <td className="p-2.5 text-slate-600">{(doc.items || []).map((i) => i.description).join(', ')}</td>
                                        <td className="p-2.5 whitespace-nowrap">
                                            {doc.stockSynced ? (
                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-teal-50 text-teal-800 rounded text-[10px] font-bold">
                                                    <PackageCheck className="w-3 h-3" /> Returned
                                                </span>
                                            ) : (
                                                <span className="text-slate-400">-</span>
                                            )}
                                        </td>
                                        <td className="p-2.5 text-right font-black tabular-nums">{formatINR(doc.grandTotal)}</td>
                                        <td className="no-print p-2.5 text-right">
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
                                        <td colSpan={8} className="p-10 text-center text-slate-400">
                                            No entries recorded in this category yet.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                            {docs.length > 0 && (
                                <tfoot>
                                    <tr className="bg-[#0f2942] text-white font-black text-xs">
                                        <td colSpan={6} className="p-2.5 text-right uppercase">Total</td>
                                        <td className="p-2.5 text-right tabular-nums">{formatINR(totalAmt)}</td>
                                        <td className="no-print" />
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
