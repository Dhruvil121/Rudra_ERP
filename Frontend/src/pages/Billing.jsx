import { useState, useMemo } from 'react';
import { Receipt, Plus, Printer, Trash2, Search, CheckCircle2, FileText, Loader2, X, Check } from 'lucide-react';
import { useBillingDocs, useCreateBillingDoc, useUpdateBillingDoc, useDeleteBillingDoc } from '../hooks/useAccountingData';
import { useOrders } from '../hooks/useOrderData';
import { useCustomerList } from '../hooks/useCustomerData';
import { useFeedback } from '../context/FeedbackContext';

const formatINR = (n) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const emptyRow = () => ({
    itemCode: '',
    description: '',
    hsnCode: '8302',
    qty: 1,
    uom: 'Set',
    rate: 0,
    gstRate: 18,
});

export default function BillingModule() {
    const { data: allDocs = [], isLoading } = useBillingDocs('all');
    const { data: orders = [] } = useOrders();
    const { data: customers = [] } = useCustomerList();
    const createMutation = useCreateBillingDoc();
    const updateMutation = useUpdateBillingDoc();
    const deleteMutation = useDeleteBillingDoc();
    const { showToast, showConfirm } = useFeedback();

    const [activeTab, setActiveTab] = useState('sales_invoice'); // 'sales_invoice' | 'challan'
    const [searchTerm, setSearchTerm] = useState('');
    const [showForm, setShowForm] = useState(false);
    const [printDoc, setPrintDoc] = useState(null);

    const [form, setForm] = useState({
        docType: 'sales_invoice',
        date: new Date().toISOString().slice(0, 10),
        dueDate: '',
        partyName: '',
        partyCode: '',
        partyGstin: '',
        partyCity: '',
        linkedOrderId: '',
        linkedPiNo: '',
        placeOfSupply: 'Gujarat (24)',
        gstType: 'CGST_SGST',
        notes: '',
        items: [emptyRow()],
    });

    const docs = useMemo(
        () =>
            allDocs.filter((d) => {
                if (d.docType !== activeTab) return false;
                if (!searchTerm.trim()) return true;
                const q = searchTerm.toLowerCase();
                return (
                    d.docNo?.toLowerCase().includes(q) ||
                    d.partyName?.toLowerCase().includes(q) ||
                    d.linkedPiNo?.toLowerCase().includes(q)
                );
            }),
        [allDocs, activeTab, searchTerm]
    );

    const stats = useMemo(() => {
        const invoices = allDocs.filter((d) => d.docType === 'sales_invoice' && d.status !== 'Cancelled');
        const challans = allDocs.filter((d) => d.docType === 'challan' && d.status !== 'Cancelled');
        const totalSales = invoices.reduce((s, d) => s + Number(d.grandTotal || 0), 0);
        const totalGst = invoices.reduce(
            (s, d) => s + Number(d.cgstTotal || 0) + Number(d.sgstTotal || 0) + Number(d.igstTotal || 0),
            0
        );
        const unpaid = invoices.reduce((s, d) => s + Math.max(0, Number(d.grandTotal || 0) - Number(d.paidAmount || 0)), 0);
        return { invoiceCount: invoices.length, challanCount: challans.length, totalSales, totalGst, unpaid };
    }, [allDocs]);

    const liveTotals = useMemo(() => {
        let sub = 0;
        let tax = 0;
        form.items.forEach((it) => {
            const taxable = Number(it.qty || 0) * Number(it.rate || 0);
            const gst = form.gstType === 'EXEMPT' ? 0 : (taxable * Number(it.gstRate || 0)) / 100;
            sub += taxable;
            tax += gst;
        });
        return { sub, tax, grand: Math.round(sub + tax) };
    }, [form.items, form.gstType]);

    const openNewForm = (type = activeTab) => {
        setForm({
            docType: type,
            date: new Date().toISOString().slice(0, 10),
            dueDate: '',
            partyName: '',
            partyCode: '',
            partyGstin: '',
            partyCity: '',
            linkedOrderId: '',
            linkedPiNo: '',
            placeOfSupply: 'Gujarat (24)',
            gstType: type === 'challan' ? 'EXEMPT' : 'CGST_SGST',
            notes: '',
            items: [emptyRow()],
        });
        setShowForm(true);
    };

    const handleImportOrder = (orderId) => {
        const ord = orders.find((o) => String(o._id) === String(orderId));
        if (!ord) return;
        const cust = customers.find(
            (c) =>
                (ord.partyCode && c.partyCode === ord.partyCode) ||
                c.firmName?.toLowerCase() === ord.name?.toLowerCase()
        );
        const mappedItems = (ord.items || []).map((it) => ({
            itemCode: it.rudraCode || '',
            description: `${it.rudraCode || ''} ${it.size ? `(${it.size})` : ''} ${it.finishing || ''}`.trim() || 'Hardware Set',
            hsnCode: '8302',
            qty: Number(it.qty || 1),
            uom: it.unitType || 'Set',
            rate: Number(it.rate || 0),
            gstRate: form.gstType === 'EXEMPT' ? 0 : 18,
        }));
        setForm((prev) => ({
            ...prev,
            linkedOrderId: ord._id,
            linkedPiNo: ord.piNo || '',
            partyName: ord.name || cust?.firmName || '',
            partyCode: ord.partyCode || cust?.partyCode || '',
            partyGstin: cust?.gstNo || '',
            partyCity: ord.city || cust?.city || '',
            items: mappedItems.length > 0 ? mappedItems : [emptyRow()],
        }));
        showToast(`Imported items from ${ord.piNo}`, 'success');
    };

    const handleCustomerPick = (partyName) => {
        const cust = customers.find((c) => c.firmName === partyName);
        setForm((prev) => ({
            ...prev,
            partyName,
            partyCode: cust?.partyCode || prev.partyCode,
            partyGstin: cust?.gstNo || prev.partyGstin,
            partyCity: cust?.city || prev.partyCity,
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
            showToast('Please enter Party / Customer Name', 'warning');
            return;
        }
        try {
            await createMutation.mutateAsync(form);
            showToast(
                form.docType === 'challan' ? 'Delivery Challan saved!' : 'Sales Tax Invoice created!',
                'success'
            );
            setShowForm(false);
        } catch (err) {
            showToast(err.message || 'Failed to save document', 'error');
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
        const ok = await showConfirm(`Delete ${doc.docNo}?`, 'This will remove the document from billing & ledger.');
        if (!ok) return;
        try {
            await deleteMutation.mutateAsync(doc._id);
            showToast(`Deleted ${doc.docNo}`, 'success');
        } catch (err) {
            showToast(err.message || 'Delete failed', 'error');
        }
    };

    const triggerPrint = (doc) => {
        setPrintDoc(doc);
        setTimeout(() => window.print(), 120);
    };

    return (
        <div className="space-y-3.5 w-full min-w-0 pb-10">
            {/* Header */}
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3 border-b border-slate-300">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-[#0f2942] text-teal-300 rounded-md shrink-0">
                        <Receipt className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900">Sales Invoice &amp; Delivery Challan</h1>
                        <p className="text-xs sm:text-sm text-slate-500">
                            GST Tax Billing (CGST/SGST/IGST) &amp; Challans linked directly to Orders
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => openNewForm('challan')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-bold rounded-md cursor-pointer"
                    >
                        <FileText className="w-3.5 h-3.5 text-[#0d9488]" /> + Delivery Challan
                    </button>
                    <button
                        type="button"
                        onClick={() => openNewForm('sales_invoice')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded-md shadow-2xs cursor-pointer"
                    >
                        <Plus className="w-3.5 h-3.5" /> New Sales Invoice
                    </button>
                </div>
            </div>

            {/* KPI Strip */}
            <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Total Sales Billed</div>
                    <div className="text-lg font-black text-[#0f2942] tabular-nums mt-0.5">{formatINR(stats.totalSales)}</div>
                    <div className="text-[11px] text-slate-500">{stats.invoiceCount} Tax Invoices</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Output GST Collected</div>
                    <div className="text-lg font-black text-[#0d9488] tabular-nums mt-0.5">{formatINR(stats.totalGst)}</div>
                    <div className="text-[11px] text-slate-500">GSTR-1 Ready</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Pending Receivable</div>
                    <div className="text-lg font-black text-amber-700 tabular-nums mt-0.5">{formatINR(stats.unpaid)}</div>
                    <div className="text-[11px] text-slate-500">Unpaid / Partial Bills</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Delivery Challans</div>
                    <div className="text-lg font-black text-slate-800 tabular-nums mt-0.5">{stats.challanCount}</div>
                    <div className="text-[11px] text-slate-500">Issued Dispatch Slips</div>
                </div>
            </div>

            {/* Create Form */}
            {showForm && (
                <form onSubmit={handleSave} className="no-print erp-form bg-white rounded-md border border-slate-300 p-4 shadow-sm space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                        <h2 className="text-sm font-black text-[#0f2942] uppercase">
                            {form.docType === 'challan' ? 'New Delivery Challan' : 'New GST Sales Invoice'}
                        </h2>
                        <div className="flex items-center gap-2">
                            <select
                                value={form.linkedOrderId}
                                onChange={(e) => handleImportOrder(e.target.value)}
                                className="px-2.5 py-1 text-xs font-bold bg-teal-50 border border-teal-300 text-teal-900 rounded-md outline-none"
                            >
                                <option value="">Import items from Order (PI)...</option>
                                {orders.map((o) => (
                                    <option key={o._id} value={o._id}>
                                        {o.piNo} — {o.name}
                                    </option>
                                ))}
                            </select>
                            <button
                                type="button"
                                onClick={() => setShowForm(false)}
                                className="p-1 text-slate-500 hover:text-slate-800 rounded cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Customer / Party *</label>
                            <input
                                list="billing-customers"
                                value={form.partyName}
                                onChange={(e) => handleCustomerPick(e.target.value)}
                                placeholder="Select or type party..."
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-semibold"
                                required
                            />
                            <datalist id="billing-customers">
                                {customers.map((c) => (
                                    <option key={c._id} value={c.firmName} />
                                ))}
                            </datalist>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Party GSTIN</label>
                            <input
                                value={form.partyGstin}
                                onChange={(e) => setForm((p) => ({ ...p, partyGstin: e.target.value.toUpperCase() }))}
                                placeholder="24AAAAA0000A1Z5"
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-mono uppercase"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Date</label>
                            <input
                                type="date"
                                value={form.date}
                                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">GST Mode</label>
                            <select
                                value={form.gstType}
                                onChange={(e) => setForm((p) => ({ ...p, gstType: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-semibold"
                            >
                                <option value="CGST_SGST">Intra-State (CGST + SGST)</option>
                                <option value="IGST">Inter-State (IGST)</option>
                                <option value="EXEMPT">Non-GST / Exempt</option>
                            </select>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Place of Supply</label>
                            <input
                                value={form.placeOfSupply}
                                onChange={(e) => setForm((p) => ({ ...p, placeOfSupply: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                            />
                        </div>
                    </div>

                    {/* Line Items */}
                    <div className="overflow-x-auto border border-slate-300 rounded-md">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700 uppercase">
                                    <th className="p-2">Description / Rudra Code</th>
                                    <th className="p-2 w-24">HSN</th>
                                    <th className="p-2 w-20 text-right">Qty</th>
                                    <th className="p-2 w-20">UOM</th>
                                    <th className="p-2 w-28 text-right">Rate (₹)</th>
                                    <th className="p-2 w-20 text-right">GST %</th>
                                    <th className="p-2 w-28 text-right">Amount (₹)</th>
                                    <th className="p-2 w-10"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {form.items.map((row, idx) => {
                                    const lineTaxable = Number(row.qty || 0) * Number(row.rate || 0);
                                    const lineTax = form.gstType === 'EXEMPT' ? 0 : (lineTaxable * Number(row.gstRate || 0)) / 100;
                                    return (
                                        <tr key={idx}>
                                            <td className="p-1.5">
                                                <input
                                                    value={row.description}
                                                    onChange={(e) => updateRow(idx, 'description', e.target.value)}
                                                    placeholder="Product description..."
                                                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                                                    required
                                                />
                                            </td>
                                            <td className="p-1.5">
                                                <input
                                                    value={row.hsnCode}
                                                    onChange={(e) => updateRow(idx, 'hsnCode', e.target.value)}
                                                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                                                />
                                            </td>
                                            <td className="p-1.5">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={row.qty}
                                                    onChange={(e) => updateRow(idx, 'qty', e.target.value)}
                                                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-right font-bold"
                                                />
                                            </td>
                                            <td className="p-1.5">
                                                <input
                                                    value={row.uom}
                                                    onChange={(e) => updateRow(idx, 'uom', e.target.value)}
                                                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                                                />
                                            </td>
                                            <td className="p-1.5">
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    value={row.rate}
                                                    onChange={(e) => updateRow(idx, 'rate', e.target.value)}
                                                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-right font-bold"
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
                                                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-right"
                                                />
                                            </td>
                                            <td className="p-2 text-right font-bold text-slate-900 tabular-nums">
                                                {formatINR(lineTaxable + lineTax)}
                                            </td>
                                            <td className="p-1.5 text-center">
                                                {form.items.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setForm((p) => ({
                                                                ...p,
                                                                items: p.items.filter((_, i) => i !== idx),
                                                            }))
                                                        }
                                                        className="text-rose-500 hover:text-rose-700 cursor-pointer"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <button
                            type="button"
                            onClick={() => setForm((p) => ({ ...p, items: [...p.items, emptyRow()] }))}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-md cursor-pointer"
                        >
                            + Add Item Row
                        </button>
                        <div className="flex flex-wrap items-center gap-4 text-xs">
                            <span>Taxable: <strong>{formatINR(liveTotals.sub)}</strong></span>
                            <span>GST: <strong>{formatINR(liveTotals.tax)}</strong></span>
                            <span className="text-sm font-black text-[#0f2942]">Grand Total: {formatINR(liveTotals.grand)}</span>
                            <button
                                type="submit"
                                disabled={createMutation.isPending}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0d9488] hover:bg-[#0f766e] text-white font-bold rounded-md cursor-pointer"
                            >
                                {createMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                Save Document
                            </button>
                        </div>
                    </div>
                </form>
            )}

            {/* Tabs & Search */}
            <div className="no-print bg-white p-2.5 rounded-md border border-slate-300 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2.5">
                <div className="flex gap-1 p-0.5 bg-slate-100 rounded-md border border-slate-200">
                    <button
                        type="button"
                        onClick={() => setActiveTab('sales_invoice')}
                        className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                            activeTab === 'sales_invoice' ? 'bg-[#0f2942] text-white' : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        Sales Tax Invoices ({stats.invoiceCount})
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('challan')}
                        className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                            activeTab === 'challan' ? 'bg-[#0f2942] text-white' : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        Delivery Challans ({stats.challanCount})
                    </button>
                </div>

                <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 absolute left-3 top-2 text-slate-400" />
                    <input
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search Invoice No, Party, PI..."
                        className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md"
                    />
                </div>
            </div>

            {/* Table */}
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
                                    <th className="p-3">Doc No. &amp; Date</th>
                                    <th className="p-3">Party / Customer</th>
                                    <th className="p-3">Linked PI</th>
                                    <th className="p-3 text-right">Taxable</th>
                                    <th className="p-3 text-right">GST</th>
                                    <th className="p-3 text-right">Grand Total</th>
                                    <th className="p-3 text-center">Status</th>
                                    <th className="p-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {docs.map((doc) => {
                                    const gst = Number(doc.cgstTotal || 0) + Number(doc.sgstTotal || 0) + Number(doc.igstTotal || 0);
                                    return (
                                        <tr key={doc._id} className="hover:bg-slate-50">
                                            <td className="p-3 whitespace-nowrap">
                                                <div className="font-bold text-[#0f2942]">{doc.docNo}</div>
                                                <div className="text-[11px] text-slate-500">
                                                    {doc.date ? new Date(doc.date).toLocaleDateString('en-IN') : '-'}
                                                </div>
                                            </td>
                                            <td className="p-3">
                                                <div className="font-semibold text-slate-900">{doc.partyName}</div>
                                                {doc.partyGstin && <div className="text-[10px] font-mono text-slate-500">GSTIN: {doc.partyGstin}</div>}
                                            </td>
                                            <td className="p-3 font-semibold text-[#0d9488] whitespace-nowrap">{doc.linkedPiNo || '-'}</td>
                                            <td className="p-3 text-right tabular-nums">{formatINR(doc.subtotal)}</td>
                                            <td className="p-3 text-right tabular-nums text-slate-600">{formatINR(gst)}</td>
                                            <td className="p-3 text-right font-black text-slate-900 tabular-nums">{formatINR(doc.grandTotal)}</td>
                                            <td className="p-3 text-center whitespace-nowrap">
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                                        doc.status === 'Paid'
                                                            ? 'bg-emerald-100 text-emerald-800'
                                                            : doc.status === 'Partial'
                                                            ? 'bg-amber-100 text-amber-800'
                                                            : 'bg-rose-100 text-rose-700'
                                                    }`}
                                                >
                                                    {doc.status}
                                                </span>
                                            </td>
                                            <td className="p-3 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center gap-1">
                                                    {doc.status !== 'Paid' && doc.docType === 'sales_invoice' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleMarkPaid(doc)}
                                                            className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded text-[10px] font-bold cursor-pointer"
                                                            title="Mark Paid"
                                                        >
                                                            <CheckCircle2 className="w-3.5 h-3.5 inline mr-0.5" />
                                                            Paid
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => triggerPrint(doc)}
                                                        className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded cursor-pointer"
                                                        title="Print GST Invoice"
                                                    >
                                                        <Printer className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(doc)}
                                                        className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded cursor-pointer"
                                                        title="Delete"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                                {docs.length === 0 && (
                                    <tr>
                                        <td colSpan={8} className="p-10 text-center text-slate-400">
                                            No {activeTab === 'challan' ? 'Delivery Challans' : 'Sales Invoices'} yet. Click &ldquo;New Sales Invoice&rdquo; to create one.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Print-Only GST Tax Invoice / Delivery Challan */}
            {printDoc && (
                <div className="print-only p-6 text-slate-900 space-y-4">
                    <div className="flex justify-between items-start border-b-2 border-slate-900 pb-3">
                        <div>
                            <h1 className="text-xl font-black uppercase">Rudra Hardware Enterprise</h1>
                            <p className="text-xs text-slate-600">
                                {printDoc.docType === 'challan' ? 'DELIVERY CHALLAN' : 'TAX INVOICE (GST)'}
                            </p>
                        </div>
                        <div className="text-right text-xs">
                            <div><strong>Doc No:</strong> {printDoc.docNo}</div>
                            <div><strong>Date:</strong> {new Date(printDoc.date).toLocaleDateString('en-IN')}</div>
                            {printDoc.linkedPiNo && <div><strong>Order PI:</strong> {printDoc.linkedPiNo}</div>}
                        </div>
                    </div>
                    <div className="text-xs border border-slate-300 p-3">
                        <div><strong>Bill To:</strong> {printDoc.partyName} {printDoc.partyCode ? `(${printDoc.partyCode})` : ''}</div>
                        {printDoc.partyGstin && <div><strong>GSTIN:</strong> {printDoc.partyGstin}</div>}
                        <div><strong>Place of Supply:</strong> {printDoc.placeOfSupply}</div>
                    </div>
                    <table className="w-full border-collapse text-xs">
                        <thead>
                            <tr className="bg-slate-100 border border-slate-400">
                                <th className="p-2 border border-slate-300">#</th>
                                <th className="p-2 border border-slate-300 text-left">Description</th>
                                <th className="p-2 border border-slate-300">HSN</th>
                                <th className="p-2 border border-slate-300 text-right">Qty</th>
                                <th className="p-2 border border-slate-300 text-right">Rate</th>
                                <th className="p-2 border border-slate-300 text-right">GST %</th>
                                <th className="p-2 border border-slate-300 text-right">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(printDoc.items || []).map((it, i) => (
                                <tr key={i} className="border border-slate-300">
                                    <td className="p-2 border border-slate-300 text-center">{i + 1}</td>
                                    <td className="p-2 border border-slate-300">{it.description}</td>
                                    <td className="p-2 border border-slate-300 text-center">{it.hsnCode}</td>
                                    <td className="p-2 border border-slate-300 text-right">{it.qty} {it.uom}</td>
                                    <td className="p-2 border border-slate-300 text-right">{formatINR(it.rate)}</td>
                                    <td className="p-2 border border-slate-300 text-right">{it.gstRate}%</td>
                                    <td className="p-2 border border-slate-300 text-right font-bold">{formatINR(it.lineTotal)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <div className="text-right text-xs space-y-1 pt-2 border-t border-slate-400">
                        <div>Taxable Subtotal: <strong>{formatINR(printDoc.subtotal)}</strong></div>
                        {printDoc.cgstTotal > 0 && <div>CGST: <strong>{formatINR(printDoc.cgstTotal)}</strong> | SGST: <strong>{formatINR(printDoc.sgstTotal)}</strong></div>}
                        {printDoc.igstTotal > 0 && <div>IGST: <strong>{formatINR(printDoc.igstTotal)}</strong></div>}
                        <div className="text-base font-black">Grand Total: {formatINR(printDoc.grandTotal)}</div>
                    </div>
                </div>
            )}
        </div>
    );
}
