import { useState, useMemo } from 'react';
import { ShoppingBag, Plus, Trash2, Search, CheckCircle2, Loader2, X, Check, PackageCheck } from 'lucide-react';
import { useBillingDocs, useCreateBillingDoc, useUpdateBillingDoc, useDeleteBillingDoc } from '../hooks/useAccountingData';
import { useInventory } from '../hooks/useInventoryData';
import { useFeedback } from '../context/FeedbackContext';

const formatINR = (n) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const emptyRow = () => ({
    itemCode: '',
    description: '',
    hsnCode: '7407',
    qty: 1,
    uom: 'Pcs',
    rate: 0,
    gstRate: 18,
    inventoryGroupId: '',
    inventorySubItemId: '',
});

export default function PurchaseModule() {
    const { data: docs = [], isLoading } = useBillingDocs('purchase_bill');
    const { data: inventory = [] } = useInventory();
    const createMutation = useCreateBillingDoc();
    const updateMutation = useUpdateBillingDoc();
    const deleteMutation = useDeleteBillingDoc();
    const { showToast, showConfirm } = useFeedback();

    const [searchTerm, setSearchTerm] = useState('');
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState({
        docType: 'purchase_bill',
        docNo: '',
        date: new Date().toISOString().slice(0, 10),
        partyName: '',
        partyGstin: '',
        gstType: 'CGST_SGST',
        syncStock: true,
        notes: '',
        items: [emptyRow()],
    });

    const flatInventory = useMemo(() => {
        const out = [];
        inventory.forEach((g) => {
            (g.subItems || []).forEach((s) => {
                out.push({
                    groupId: g._id,
                    subId: s._id,
                    itemCode: s.itemCode || '',
                    name: s.name || '',
                    uom: s.uom || 'Pcs',
                    unitCost: Number(s.unitCost || 0),
                });
            });
        });
        return out;
    }, [inventory]);

    const filtered = useMemo(() => {
        if (!searchTerm.trim()) return docs;
        const q = searchTerm.toLowerCase();
        return docs.filter(
            (d) =>
                d.docNo?.toLowerCase().includes(q) ||
                d.partyName?.toLowerCase().includes(q) ||
                d.partyGstin?.toLowerCase().includes(q)
        );
    }, [docs, searchTerm]);

    const stats = useMemo(() => {
        const total = docs.reduce((s, d) => s + Number(d.grandTotal || 0), 0);
        const itc = docs.reduce(
            (s, d) => s + Number(d.cgstTotal || 0) + Number(d.sgstTotal || 0) + Number(d.igstTotal || 0),
            0
        );
        const payable = docs.reduce((s, d) => s + Math.max(0, Number(d.grandTotal || 0) - Number(d.paidAmount || 0)), 0);
        return { count: docs.length, total, itc, payable };
    }, [docs]);

    const handlePickInventoryItem = (idx, subId) => {
        const found = flatInventory.find((it) => String(it.subId) === String(subId));
        setForm((prev) => ({
            ...prev,
            items: prev.items.map((r, i) =>
                i === idx
                    ? found
                        ? {
                              ...r,
                              inventoryGroupId: found.groupId,
                              inventorySubItemId: found.subId,
                              itemCode: found.itemCode,
                              description: found.name,
                              uom: found.uom,
                              rate: found.unitCost || r.rate,
                          }
                        : { ...r, inventoryGroupId: '', inventorySubItemId: '' }
                    : r
            ),
        }));
    };

    const updateRow = (idx, key, val) => {
        setForm((prev) => ({
            ...prev,
            items: prev.items.map((r, i) => (i === idx ? { ...r, [key]: val } : r)),
        }));
    };

    const handleSave = async (e) => {
        e.preventDefault();
        if (!form.partyName.trim()) {
            showToast('Please enter Vendor / Supplier Name', 'warning');
            return;
        }
        try {
            await createMutation.mutateAsync(form);
            showToast('Purchase Bill saved & Inventory stock updated!', 'success');
            setShowForm(false);
            setForm({
                docType: 'purchase_bill',
                docNo: '',
                date: new Date().toISOString().slice(0, 10),
                partyName: '',
                partyGstin: '',
                gstType: 'CGST_SGST',
                syncStock: true,
                notes: '',
                items: [emptyRow()],
            });
        } catch (err) {
            showToast(err.message || 'Failed to save purchase bill', 'error');
        }
    };

    const handleMarkPaid = async (doc) => {
        try {
            await updateMutation.mutateAsync({ id: doc._id, paidAmount: doc.grandTotal, status: 'Paid' });
            showToast(`${doc.docNo} marked as Paid`, 'success');
        } catch (err) {
            showToast(err.message || 'Update failed', 'error');
        }
    };

    const handleDelete = async (doc) => {
        const ok = await showConfirm(`Delete Purchase Bill ${doc.docNo}?`, 'This removes the bill from Purchase & GSTR-2.');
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
                        <ShoppingBag className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900">Purchase Entry &amp; Vendor Bills</h1>
                        <p className="text-xs sm:text-sm text-slate-500">
                            Record raw material &amp; after-market purchases with automatic Master Inventory inward sync
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => setShowForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded-md shadow-2xs cursor-pointer self-start sm:self-auto"
                >
                    <Plus className="w-3.5 h-3.5" /> New Purchase Bill
                </button>
            </div>

            {/* KPIs */}
            <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Total Purchases</div>
                    <div className="text-lg font-black text-[#0f2942] tabular-nums mt-0.5">{formatINR(stats.total)}</div>
                    <div className="text-[11px] text-slate-500">{stats.count} Vendor Bills</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Input Tax Credit (GSTR-2)</div>
                    <div className="text-lg font-black text-[#0d9488] tabular-nums mt-0.5">{formatINR(stats.itc)}</div>
                    <div className="text-[11px] text-slate-500">Claimable Input GST</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Vendor Payable Balance</div>
                    <div className="text-lg font-black text-rose-700 tabular-nums mt-0.5">{formatINR(stats.payable)}</div>
                    <div className="text-[11px] text-slate-500">Pending Supplier Bills</div>
                </div>
            </div>

            {/* Form */}
            {showForm && (
                <form onSubmit={handleSave} className="no-print erp-form bg-white rounded-md border border-slate-300 p-4 shadow-sm space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                        <h2 className="text-sm font-black text-[#0f2942] uppercase">New Vendor Purchase Bill</h2>
                        <button type="button" onClick={() => setShowForm(false)} className="text-slate-500 hover:text-slate-800 cursor-pointer">
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Supplier / Vendor Name *</label>
                            <input
                                value={form.partyName}
                                onChange={(e) => setForm((p) => ({ ...p, partyName: e.target.value }))}
                                placeholder="Vendor firm name..."
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                                required
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Supplier Bill No. (Optional)</label>
                            <input
                                value={form.docNo}
                                onChange={(e) => setForm((p) => ({ ...p, docNo: e.target.value }))}
                                placeholder="Auto-generated if blank"
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Vendor GSTIN</label>
                            <input
                                value={form.partyGstin}
                                onChange={(e) => setForm((p) => ({ ...p, partyGstin: e.target.value.toUpperCase() }))}
                                placeholder="24BBBBB0000B1Z2"
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono uppercase"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Bill Date &amp; GST</label>
                            <div className="flex gap-1.5">
                                <input
                                    type="date"
                                    value={form.date}
                                    onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                                    className="w-1/2 px-2 py-1.5 border border-slate-300 rounded-md"
                                />
                                <select
                                    value={form.gstType}
                                    onChange={(e) => setForm((p) => ({ ...p, gstType: e.target.value }))}
                                    className="w-1/2 px-2 py-1.5 border border-slate-300 rounded-md font-semibold"
                                >
                                    <option value="CGST_SGST">CGST+SGST</option>
                                    <option value="IGST">IGST</option>
                                    <option value="EXEMPT">Exempt</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-300 rounded-md">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700 uppercase">
                                    <th className="p-2 w-48">Link Inventory Item (Auto Stock +)</th>
                                    <th className="p-2">Description</th>
                                    <th className="p-2 w-20 text-right">Qty</th>
                                    <th className="p-2 w-24 text-right">Rate (₹)</th>
                                    <th className="p-2 w-20 text-right">GST %</th>
                                    <th className="p-2 w-10"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {form.items.map((row, idx) => (
                                    <tr key={idx}>
                                        <td className="p-1.5">
                                            <select
                                                value={row.inventorySubItemId}
                                                onChange={(e) => handlePickInventoryItem(idx, e.target.value)}
                                                className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                                            >
                                                <option value="">-- Optional Stock Link --</option>
                                                {flatInventory.map((it) => (
                                                    <option key={it.subId} value={it.subId}>
                                                        {it.itemCode ? `${it.itemCode} - ` : ''}{it.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </td>
                                        <td className="p-1.5">
                                            <input
                                                value={row.description}
                                                onChange={(e) => updateRow(idx, 'description', e.target.value)}
                                                placeholder="Raw material / item name..."
                                                className="w-full px-2 py-1 border border-slate-300 rounded"
                                                required
                                            />
                                        </td>
                                        <td className="p-1.5">
                                            <input
                                                type="number"
                                                min="0"
                                                value={row.qty}
                                                onChange={(e) => updateRow(idx, 'qty', e.target.value)}
                                                className="w-full px-2 py-1 border border-slate-300 rounded text-right font-bold"
                                            />
                                        </td>
                                        <td className="p-1.5">
                                            <input
                                                type="number"
                                                step="0.01"
                                                min="0"
                                                value={row.rate}
                                                onChange={(e) => updateRow(idx, 'rate', e.target.value)}
                                                className="w-full px-2 py-1 border border-slate-300 rounded text-right font-bold"
                                            />
                                        </td>
                                        <td className="p-1.5">
                                            <input
                                                type="number"
                                                min="0"
                                                max="28"
                                                value={form.gstType === 'EXEMPT' ? 0 : row.gstRate}
                                                disabled={form.gstType === 'EXEMPT'}
                                                onChange={(e) => updateRow(idx, 'gstRate', e.target.value)}
                                                className="w-full px-2 py-1 border border-slate-300 rounded text-right"
                                            />
                                        </td>
                                        <td className="p-1.5 text-center">
                                            {form.items.length > 1 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                                                    className="text-rose-500 hover:text-rose-700 cursor-pointer"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                            <button
                                type="button"
                                onClick={() => setForm((p) => ({ ...p, items: [...p.items, emptyRow()] }))}
                                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-md cursor-pointer"
                            >
                                + Add Item Row
                            </button>
                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                                <input
                                    type="checkbox"
                                    checked={form.syncStock}
                                    onChange={(e) => setForm((p) => ({ ...p, syncStock: e.target.checked }))}
                                />
                                Auto-add linked items to Master Inventory
                            </label>
                        </div>
                        <button
                            type="submit"
                            disabled={createMutation.isPending}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0d9488] hover:bg-[#0f766e] text-white text-xs font-bold rounded-md cursor-pointer"
                        >
                            {createMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            Save Purchase Bill
                        </button>
                    </div>
                </form>
            )}

            {/* Search & List */}
            <div className="no-print bg-white p-2.5 rounded-md border border-slate-300 flex items-center justify-between gap-2">
                <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 absolute left-3 top-2 text-slate-400" />
                    <input
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search Bill No, Vendor, GSTIN..."
                        className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md"
                    />
                </div>
                <span className="text-xs font-semibold text-slate-500">{filtered.length} Bills</span>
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
                                    <th className="p-3">Bill No. &amp; Date</th>
                                    <th className="p-3">Vendor / Supplier</th>
                                    <th className="p-3">Stock Sync</th>
                                    <th className="p-3 text-right">Taxable</th>
                                    <th className="p-3 text-right">Input GST</th>
                                    <th className="p-3 text-right">Grand Total</th>
                                    <th className="p-3 text-center">Status</th>
                                    <th className="p-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {filtered.map((doc) => {
                                    const gst = Number(doc.cgstTotal || 0) + Number(doc.sgstTotal || 0) + Number(doc.igstTotal || 0);
                                    return (
                                        <tr key={doc._id} className="hover:bg-slate-50">
                                            <td className="p-3 whitespace-nowrap">
                                                <div className="font-bold text-[#0f2942]">{doc.docNo}</div>
                                                <div className="text-[11px] text-slate-500">{new Date(doc.date).toLocaleDateString('en-IN')}</div>
                                            </td>
                                            <td className="p-3">
                                                <div className="font-semibold text-slate-900">{doc.partyName}</div>
                                                {doc.partyGstin && <div className="text-[10px] font-mono text-slate-500">GSTIN: {doc.partyGstin}</div>}
                                            </td>
                                            <td className="p-3 whitespace-nowrap">
                                                {doc.stockSynced ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-teal-50 text-teal-800 rounded text-[10px] font-bold">
                                                        <PackageCheck className="w-3 h-3" /> Stock Added
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-400">Manual</span>
                                                )}
                                            </td>
                                            <td className="p-3 text-right tabular-nums">{formatINR(doc.subtotal)}</td>
                                            <td className="p-3 text-right tabular-nums text-slate-600">{formatINR(gst)}</td>
                                            <td className="p-3 text-right font-black text-slate-900 tabular-nums">{formatINR(doc.grandTotal)}</td>
                                            <td className="p-3 text-center whitespace-nowrap">
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                                        doc.status === 'Paid' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                                                    }`}
                                                >
                                                    {doc.status}
                                                </span>
                                            </td>
                                            <td className="p-3 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center gap-1">
                                                    {doc.status !== 'Paid' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleMarkPaid(doc)}
                                                            className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded text-[10px] font-bold cursor-pointer"
                                                        >
                                                            <CheckCircle2 className="w-3.5 h-3.5 inline mr-0.5" /> Paid
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(doc)}
                                                        className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded cursor-pointer"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                                {filtered.length === 0 && (
                                    <tr>
                                        <td colSpan={8} className="p-10 text-center text-slate-400">
                                            No purchase bills recorded yet. Click &ldquo;New Purchase Bill&rdquo; to add one.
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
