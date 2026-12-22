import { useState, useMemo } from 'react';
import { ShoppingBag, Plus, Trash2, Search, CheckCircle2, Loader2, X, Check, PackageCheck, Printer } from 'lucide-react';
import { useBillingDocs, useCreateBillingDoc, useUpdateBillingDoc, useDeleteBillingDoc, useLedgerData } from '../hooks/useAccountingData';
import { useCustomerList } from '../hooks/useCustomerData';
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
    const { data: customers = [] } = useCustomerList();
    const { data: inventory = [] } = useInventory();
    const { data: ledgerData } = useLedgerData();
    const createMutation = useCreateBillingDoc();
    const updateMutation = useUpdateBillingDoc();
    const deleteMutation = useDeleteBillingDoc();
    const { showToast, showConfirm } = useFeedback();

    const [searchTerm, setSearchTerm] = useState('');
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState({
        docType: 'purchase_bill',
        cashOrDebit: 'Debit',
        invType: 'Tax Invoice',
        docNo: '',
        docRefNo: '',
        date: new Date().toISOString().slice(0, 10),
        partyName: '',
        partyCode: '',
        partyGstin: '',
        partyCity: '',
        gstType: 'CGST_SGST',
        syncStock: true,
        notes: '',
        items: [emptyRow()],
    });

    const vendorOptions = useMemo(() => {
        const sorted = [...customers].sort((a, b) => {
            const av = (a.group || '').toLowerCase() === 'sundry_debtors' ? 1 : 0;
            const bv = (b.group || '').toLowerCase() === 'sundry_debtors' ? 1 : 0;
            return av - bv;
        });
        return sorted;
    }, [customers]);

    const partyLedgerMatch = useMemo(() => {
        const list = ledgerData?.partyLedgers || [];
        const name = (form.partyName || '').trim().toUpperCase();
        if (!name) return null;
        return list.find((p) => p.partyName?.toUpperCase() === name) || null;
    }, [ledgerData, form.partyName]);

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
                    stock: Number(s.stock || 0),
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

    const handleVendorPick = (val) => {
        const found = vendorOptions.find((v) => v.firmName === val);
        setForm((p) => ({
            ...p,
            partyName: val,
            partyCode: found?.partyCode || p.partyCode,
            partyGstin: found?.gstNo || p.partyGstin,
            partyCity: found?.city || p.partyCity,
        }));
    };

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
            const saved = await createMutation.mutateAsync(form);
            showToast(
                form.cashOrDebit === 'Cash'
                    ? `${saved.docNo} saved, Stock added & auto Cash Payment posted!`
                    : `${saved.docNo} saved, Stock Ledger updated & Vendor Khata synced!`,
                'success'
            );
            setShowForm(false);
            setForm({
                docType: 'purchase_bill',
                cashOrDebit: 'Debit',
                invType: 'Tax Invoice',
                docNo: '',
                docRefNo: '',
                date: new Date().toISOString().slice(0, 10),
                partyName: '',
                partyCode: '',
                partyGstin: '',
                partyCity: '',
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
        const ok = await showConfirm(
            `Delete Purchase Bill ${doc.docNo}?`,
            doc.stockSynced
                ? 'This deletes the bill, REVERSES added Inventory stock, and removes any auto Cash payment.'
                : 'This removes the bill from Purchase & GSTR-2.'
        );
        if (!ok) return;
        try {
            await deleteMutation.mutateAsync(doc._id);
            showToast(`Deleted ${doc.docNo}${doc.stockSynced ? ' & reversed stock' : ''}`, 'success');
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
                            Closed-loop stock inward synced to Stock Ledger, Vendor Payable Khata &amp; GSTR-2 ITC
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs font-bold rounded-md cursor-pointer"
                    >
                        <Printer className="w-3.5 h-3.5" /> Print Register
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowForm((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded-md shadow-2xs cursor-pointer"
                    >
                        <Plus className="w-3.5 h-3.5" /> New Purchase Bill
                    </button>
                </div>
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
                <form onSubmit={handleSave} className="no-print erp-form bg-white rounded-md border-2 border-[#0f2942]/30 p-3.5 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                        <div className="flex items-center gap-2">
                            <h2 className="text-sm font-black text-[#0f2942] uppercase">Add Purchase Bill</h2>
                            {partyLedgerMatch && (
                                <span className={`px-2 py-0.5 rounded text-[11px] font-black border ${partyLedgerMatch.netBalance < 0 ? 'bg-rose-50 text-rose-700 border-rose-300' : 'bg-slate-100 text-slate-700 border-slate-300'}`}>
                                    Bal.: {formatINR(Math.abs(partyLedgerMatch.netBalance))} {partyLedgerMatch.netBalance >= 0 ? 'Dr' : 'Cr'}
                                </span>
                            )}
                        </div>
                        <button type="button" onClick={() => setShowForm(false)} className="text-slate-500 hover:text-slate-800 cursor-pointer">
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Cash / Debit</label>
                            <select
                                value={form.cashOrDebit}
                                onChange={(e) => setForm((p) => ({ ...p, cashOrDebit: e.target.value }))}
                                className="w-full px-2 py-1 border border-slate-300 rounded font-bold bg-white"
                            >
                                <option value="Debit">Debit (Credit Vendor)</option>
                                <option value="Cash">Cash (Auto Pay)</option>
                            </select>
                        </div>
                        <div className="col-span-2">
                            <label className="font-bold text-slate-600 block mb-0.5">Supplier / Vendor A/c. *</label>
                            <input
                                list="purchase-vendors"
                                value={form.partyName}
                                onChange={(e) => handleVendorPick(e.target.value)}
                                placeholder="Select vendor or type name..."
                                className="w-full px-2 py-1 border border-slate-300 rounded font-semibold"
                                required
                            />
                            <datalist id="purchase-vendors">
                                {vendorOptions.map((v) => (
                                    <option key={v._id} value={v.firmName} />
                                ))}
                            </datalist>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Supplier Bill No.</label>
                            <input
                                value={form.docNo}
                                onChange={(e) => setForm((p) => ({ ...p, docNo: e.target.value }))}
                                placeholder="Auto if blank"
                                className="w-full px-2 py-1 border border-slate-300 rounded"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Bill Date</label>
                            <input
                                type="date"
                                value={form.date}
                                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                                className="w-full px-2 py-1 border border-slate-300 rounded"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">GST Mode</label>
                            <select
                                value={form.gstType}
                                onChange={(e) => setForm((p) => ({ ...p, gstType: e.target.value }))}
                                className="w-full px-2 py-1 border border-slate-300 rounded font-semibold bg-white"
                            >
                                <option value="CGST_SGST">CGST + SGST</option>
                                <option value="IGST">IGST</option>
                                <option value="EXEMPT">Exempt</option>
                            </select>
                        </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-300 rounded">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-[#0f2942] text-white text-[11px] font-bold uppercase">
                                    <th className="p-2 w-52">Link Inventory (Auto +Stock)</th>
                                    <th className="p-2">Product / Raw Material</th>
                                    <th className="p-2 w-20 text-right">Qty</th>
                                    <th className="p-2 w-24 text-right">Rate (₹)</th>
                                    <th className="p-2 w-20 text-right">GST %</th>
                                    <th className="p-2 w-10"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {form.items.map((row, idx) => (
                                    <tr key={idx}>
                                        <td className="p-1">
                                            <select
                                                value={row.inventorySubItemId}
                                                onChange={(e) => handlePickInventoryItem(idx, e.target.value)}
                                                className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white text-[11px]"
                                            >
                                                <option value="">-- Optional Stock Link --</option>
                                                {flatInventory.map((it) => (
                                                    <option key={it.subId} value={it.subId}>
                                                        {it.itemCode ? `${it.itemCode} - ` : ''}{it.name} ({it.stock})
                                                    </option>
                                                ))}
                                            </select>
                                        </td>
                                        <td className="p-1">
                                            <input
                                                value={row.description}
                                                onChange={(e) => updateRow(idx, 'description', e.target.value)}
                                                placeholder="Raw material / item name..."
                                                className="w-full px-2 py-1 border border-slate-300 rounded"
                                                required
                                            />
                                        </td>
                                        <td className="p-1">
                                            <input
                                                type="number"
                                                min="0"
                                                value={row.qty}
                                                onChange={(e) => updateRow(idx, 'qty', e.target.value)}
                                                className="w-full px-1.5 py-1 border border-slate-300 rounded text-right font-bold"
                                            />
                                        </td>
                                        <td className="p-1">
                                            <input
                                                type="number"
                                                step="0.01"
                                                min="0"
                                                value={row.rate}
                                                onChange={(e) => updateRow(idx, 'rate', e.target.value)}
                                                className="w-full px-1.5 py-1 border border-slate-300 rounded text-right font-bold"
                                            />
                                        </td>
                                        <td className="p-1">
                                            <input
                                                type="number"
                                                min="0"
                                                max="28"
                                                value={form.gstType === 'EXEMPT' ? 0 : row.gstRate}
                                                disabled={form.gstType === 'EXEMPT'}
                                                onChange={(e) => updateRow(idx, 'gstRate', e.target.value)}
                                                className="w-full px-1.5 py-1 border border-slate-300 rounded text-right"
                                            />
                                        </td>
                                        <td className="p-1 text-center">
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

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={() => setForm((p) => ({ ...p, items: [...p.items, emptyRow()] }))}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-bold rounded cursor-pointer"
                            >
                                + Add Row
                            </button>
                            <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={form.syncStock}
                                    onChange={(e) => setForm((p) => ({ ...p, syncStock: e.target.checked }))}
                                />
                                Auto-add linked items to Master Inventory &amp; Stock Ledger
                            </label>
                        </div>
                        <button
                            type="submit"
                            disabled={createMutation.isPending}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0d9488] hover:bg-[#0f766e] text-white font-bold rounded cursor-pointer"
                        >
                            {createMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            Save Purchase Bill
                        </button>
                    </div>
                </form>
            )}

            {/* Search & List (Plus Voucher List layout) */}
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
                                    <th className="p-2.5">Date</th>
                                    <th className="p-2.5">C/D</th>
                                    <th className="p-2.5">Bill No.</th>
                                    <th className="p-2.5">Tax Type</th>
                                    <th className="p-2.5">Account Name (Vendor)</th>
                                    <th className="p-2.5">City</th>
                                    <th className="p-2.5">Stock</th>
                                    <th className="p-2.5 text-right">Bill Amount</th>
                                    <th className="p-2.5 text-center">Status</th>
                                    <th className="no-print p-2.5 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {filtered.map((doc) => (
                                    <tr key={doc._id} className="hover:bg-slate-50">
                                        <td className="p-2.5 whitespace-nowrap">{new Date(doc.date).toLocaleDateString('en-IN')}</td>
                                        <td className="p-2.5 font-bold text-slate-600">{doc.cashOrDebit || 'Debit'}</td>
                                        <td className="p-2.5 font-bold text-[#0f2942] whitespace-nowrap">{doc.docNo}</td>
                                        <td className="p-2.5 text-[11px] text-slate-600">{doc.invType || 'Tax Invoice'}</td>
                                        <td className="p-2.5 font-semibold text-slate-900">
                                            {doc.partyName}
                                            {doc.partyGstin && <div className="text-[10px] font-mono text-slate-500">{doc.partyGstin}</div>}
                                        </td>
                                        <td className="p-2.5 text-slate-600">{doc.partyCity || '-'}</td>
                                        <td className="p-2.5 whitespace-nowrap">
                                            {doc.stockSynced ? (
                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-teal-50 text-teal-800 rounded text-[10px] font-bold">
                                                    <PackageCheck className="w-3 h-3" /> Inward
                                                </span>
                                            ) : (
                                                <span className="text-slate-400">Manual</span>
                                            )}
                                        </td>
                                        <td className="p-2.5 text-right font-black text-slate-900 tabular-nums">{formatINR(doc.grandTotal)}</td>
                                        <td className="p-2.5 text-center whitespace-nowrap">
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                                    doc.status === 'Paid' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                                                }`}
                                            >
                                                {doc.status}
                                            </span>
                                        </td>
                                        <td className="no-print p-2.5 text-right whitespace-nowrap">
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
                                                    title="Delete & Reverse Stock"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {filtered.length === 0 && (
                                    <tr>
                                        <td colSpan={10} className="p-10 text-center text-slate-400">
                                            No purchase bills recorded yet.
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
