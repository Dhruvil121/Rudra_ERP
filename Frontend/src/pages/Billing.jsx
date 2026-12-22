import { useState, useMemo, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
    Receipt, Plus, Printer, Trash2, Search, CheckCircle2,
    FileText, Loader2, X, Check, History, AlertTriangle
} from 'lucide-react';
import {
    useBillingDocs,
    useCreateBillingDoc,
    useUpdateBillingDoc,
    useDeleteBillingDoc,
    useLedgerData,
    useVoucherSetup,
} from '../hooks/useAccountingData';
import { useOrders } from '../hooks/useOrderData';
import { useCustomerList } from '../hooks/useCustomerData';
import { useInventory } from '../hooks/useInventoryData';
import { useFeedback } from '../context/FeedbackContext';

const formatINR = (n) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const emptyRow = (gstRate = 18) => ({
    itemCode: '',
    description: '',
    hsnCode: '8302',
    qty: 1,
    freeQty: 0,
    uom: 'Set',
    rate: 0,
    gstRate,
    inventoryGroupId: '',
    inventorySubItemId: '',
});

export default function BillingModule() {
    const location = useLocation();
    const navigate = useNavigate();
    const { data: allDocs = [], isLoading } = useBillingDocs('all');
    const { data: orders = [] } = useOrders();
    const { data: customers = [] } = useCustomerList();
    const { data: inventory = [] } = useInventory();
    const { data: ledgerData } = useLedgerData();
    const { data: voucherSetup } = useVoucherSetup();
    const createMutation = useCreateBillingDoc();
    const updateMutation = useUpdateBillingDoc();
    const deleteMutation = useDeleteBillingDoc();
    const { showToast, showConfirm } = useFeedback();

    const [activeTab, setActiveTab] = useState('sales_invoice');
    const [searchTerm, setSearchTerm] = useState('');
    const [showForm, setShowForm] = useState(false);
    const [showHistoryModal, setShowHistoryModal] = useState(false);
    const [printDoc, setPrintDoc] = useState(null);

    const salesRule = voucherSetup?.sales_invoice || {};
    const freeQtyEnabled = salesRule.freeQtyRequired !== false;

    const [form, setForm] = useState({
        docType: 'sales_invoice',
        cashOrDebit: 'Debit',
        invType: 'Tax Invoice',
        date: new Date().toISOString().slice(0, 10),
        docRefNo: '',
        docRefDate: '',
        revisedVoucher: false,
        transportName: '',
        lrNo: '',
        lrDate: '',
        deliveryAt: '',
        partyName: '',
        partyCode: '',
        partyGstin: '',
        partyCity: '',
        linkedOrderId: '',
        linkedPiNo: '',
        placeOfSupply: 'Gujarat (24)',
        gstType: 'CGST_SGST',
        syncStock: true,
        notes: '',
        items: [emptyRow(18)],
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
                    uom: s.uom || 'Pcs',
                    stock: Number(s.stock || 0),
                    salesRate: Number(s.salesRate || s.unitCost || 0),
                });
            });
        });
        return list;
    }, [inventory]);

    // Pre-fill from Dispatch / Orders / Customers cross-module links
    useEffect(() => {
        const st = location.state;
        if (!st) return;

        const targetType = st.docType === 'challan' ? 'challan' : 'sales_invoice';

        const timer = setTimeout(() => {
            setActiveTab(targetType);

            if (st.orderId && orders.length > 0) {
                const ord = orders.find((o) => String(o._id) === String(st.orderId));
                if (ord) {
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
                        freeQty: 0,
                        uom: it.unitType || 'Set',
                        rate: Number(it.rate || 0),
                        gstRate: targetType === 'challan' ? 0 : (salesRule.defaultGstRate ?? 18),
                        inventoryGroupId: '',
                        inventorySubItemId: '',
                    }));
                    setForm({
                        docType: targetType,
                        cashOrDebit: salesRule.defaultCashDebit || 'Debit',
                        invType: targetType === 'challan' ? 'Challan' : 'Tax Invoice',
                        date: new Date().toISOString().slice(0, 10),
                        docRefNo: ord.piNo || '',
                        docRefDate: ord.date ? new Date(ord.date).toISOString().slice(0, 10) : '',
                        revisedVoucher: false,
                        transportName: st.transportName || '',
                        lrNo: '',
                        lrDate: '',
                        deliveryAt: st.city || ord.city || cust?.city || '',
                        partyName: ord.name || cust?.firmName || '',
                        partyCode: ord.partyCode || cust?.partyCode || '',
                        partyGstin: cust?.gstNo || '',
                        partyCity: st.city || ord.city || cust?.city || '',
                        linkedOrderId: ord._id,
                        linkedPiNo: ord.piNo || '',
                        placeOfSupply: cust?.state ? cust.state : 'Gujarat (24)',
                        gstType: targetType === 'challan' ? 'EXEMPT' : 'CGST_SGST',
                        syncStock: !ord.inventorySynced, // Avoid double-deducting already-Assembled Orders!
                        notes: st.batchNo ? `From Dispatch Batch ${st.batchNo}` : '',
                        items: mappedItems.length > 0 ? mappedItems : [emptyRow()],
                    });
                    setShowForm(true);
                    navigate('/billing', { replace: true, state: null });
                }
            } else if (st.partyName) {
                const cust = customers.find((c) => c.firmName === st.partyName || (st.partyCode && c.partyCode === st.partyCode));
                setForm((p) => ({
                    ...p,
                    docType: targetType,
                    partyName: st.partyName,
                    partyCode: st.partyCode || cust?.partyCode || '',
                    partyGstin: cust?.gstNo || '',
                    partyCity: cust?.city || '',
                    deliveryAt: cust?.city || '',
                    syncStock: true,
                }));
                setShowForm(true);
                navigate('/billing', { replace: true, state: null });
            }
        }, 0);

        return () => clearTimeout(timer);
    }, [location.state, orders, customers, navigate, salesRule.defaultCashDebit, salesRule.defaultGstRate]);

    const partyLedgerMatch = useMemo(() => {
        const list = ledgerData?.partyLedgers || [];
        const code = (form.partyCode || '').trim().toUpperCase();
        const name = (form.partyName || '').trim().toUpperCase();
        if (!code && !name) return null;
        return list.find((p) => (code && p.partyCode?.toUpperCase() === code) || p.partyName?.toUpperCase() === name) || null;
    }, [ledgerData, form.partyCode, form.partyName]);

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
        const rule = voucherSetup?.[type] || {};
        setForm({
            docType: type,
            cashOrDebit: rule.defaultCashDebit || 'Debit',
            invType: type === 'challan' ? 'Challan' : 'Tax Invoice',
            date: new Date().toISOString().slice(0, 10),
            docRefNo: '',
            docRefDate: '',
            revisedVoucher: false,
            transportName: '',
            lrNo: '',
            lrDate: '',
            deliveryAt: '',
            partyName: '',
            partyCode: '',
            partyGstin: '',
            partyCity: '',
            linkedOrderId: '',
            linkedPiNo: '',
            placeOfSupply: 'Gujarat (24)',
            gstType: type === 'challan' ? 'EXEMPT' : 'CGST_SGST',
            syncStock: true,
            notes: '',
            items: [emptyRow(type === 'challan' ? 0 : (rule.defaultGstRate ?? 18))],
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
            freeQty: 0,
            uom: it.unitType || 'Set',
            rate: Number(it.rate || 0),
            gstRate: form.gstType === 'EXEMPT' ? 0 : (salesRule.defaultGstRate ?? 18),
            inventoryGroupId: '',
            inventorySubItemId: '',
        }));
        setForm((prev) => ({
            ...prev,
            linkedOrderId: ord._id,
            linkedPiNo: ord.piNo || '',
            docRefNo: ord.piNo || '',
            docRefDate: ord.date ? new Date(ord.date).toISOString().slice(0, 10) : '',
            partyName: ord.name || cust?.firmName || '',
            partyCode: ord.partyCode || cust?.partyCode || '',
            partyGstin: cust?.gstNo || '',
            partyCity: ord.city || cust?.city || '',
            deliveryAt: ord.city || cust?.city || '',
            syncStock: !ord.inventorySynced, // OFF if already assembled so no double-deduction!
            items: mappedItems.length > 0 ? mappedItems : [emptyRow()],
        }));
        showToast(
            ord.inventorySynced
                ? `Imported ${ord.piNo} (Already Assembled — Stock deduction defaulted OFF)`
                : `Imported ${ord.piNo} items!`,
            'success'
        );
    };

    const handleCustomerPick = (partyName) => {
        const cust = customers.find((c) => c.firmName === partyName);
        setForm((prev) => ({
            ...prev,
            partyName,
            partyCode: cust?.partyCode || prev.partyCode,
            partyGstin: cust?.gstNo || prev.partyGstin,
            partyCity: cust?.city || prev.partyCity,
            deliveryAt: cust?.city || prev.deliveryAt,
        }));
    };

    const handlePickProduct = (idx, subId) => {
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
                              rate: found.salesRate || r.rate,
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

    const handleSave = async (e, andPrint = false) => {
        e.preventDefault();
        if (!form.partyName.trim()) {
            showToast('Please enter Party / Customer Name', 'warning');
            return;
        }
        try {
            const saved = await createMutation.mutateAsync(form);
            if (saved?.stockWarnings?.length > 0 && salesRule.negativeStockWarning !== false) {
                showToast(`Saved with Low/Negative Stock Warning: ${saved.stockWarnings.join(', ')}`, 'warning');
            } else {
                showToast(
                    form.cashOrDebit === 'Cash'
                        ? `${saved.docNo} saved & auto Cash Receipt posted!`
                        : `${saved.docNo} saved & synced to Ledger / GST!`,
                    'success'
                );
            }
            setShowForm(false);
            if (andPrint && saved) {
                setPrintDoc(saved);
                setTimeout(() => window.print(), 150);
            }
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
        const ok = await showConfirm(
            `Delete ${doc.docNo}?`,
            doc.stockSynced
                ? 'This will delete the invoice, REVERSE linked Inventory stock, and remove any auto Cash receipt.'
                : 'This will remove the document from Billing, Ledger & GST.'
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
            {/* Header */}
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3 border-b border-slate-300">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-[#0f2942] text-teal-300 rounded-md shrink-0">
                        <Receipt className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900">Sales Invoice &amp; Delivery Challan</h1>
                        <p className="text-xs sm:text-sm text-slate-500">
                            Closed-loop billing linked to Orders, Dispatch, Stock Ledger, Party Khata &amp; GSTR-1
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
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Output GST (GSTR-1)</div>
                    <div className="text-lg font-black text-[#0d9488] tabular-nums mt-0.5">{formatINR(stats.totalGst)}</div>
                    <div className="text-[11px] text-slate-500">CGST / SGST / IGST</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Pending Receivable</div>
                    <div className="text-lg font-black text-amber-700 tabular-nums mt-0.5">{formatINR(stats.unpaid)}</div>
                    <div className="text-[11px] text-slate-500">Unpaid / Partial</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Delivery Challans</div>
                    <div className="text-lg font-black text-slate-800 tabular-nums mt-0.5">{stats.challanCount}</div>
                    <div className="text-[11px] text-slate-500">Issued Slips</div>
                </div>
            </div>

            {/* Enhanced Plus-Style Sales Bill Entry Form */}
            {showForm && (
                <form
                    onSubmit={(e) => handleSave(e, false)}
                    className="no-print erp-form bg-white rounded-md border-2 border-[#0f2942]/30 p-3.5 shadow-sm space-y-3"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-sm font-black text-[#0f2942] uppercase">
                                {form.docType === 'challan' ? 'Add Delivery Challan' : 'Add Sales Bill (Tax Invoice)'}
                            </h2>
                            {partyLedgerMatch && (
                                <span className={`px-2 py-0.5 rounded text-[11px] font-black border ${partyLedgerMatch.netBalance >= 0 ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-emerald-50 text-emerald-800 border-emerald-300'}`}>
                                    Bal.: {formatINR(Math.abs(partyLedgerMatch.netBalance))} {partyLedgerMatch.netBalance >= 0 ? 'Dr' : 'Cr'}
                                </span>
                            )}
                            {form.partyName && (
                                <button
                                    type="button"
                                    onClick={() => setShowHistoryModal(true)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded text-[11px] font-bold text-slate-700 cursor-pointer"
                                >
                                    <History className="w-3 h-3" /> History
                                </button>
                            )}
                        </div>
                        <div className="flex items-center gap-2">
                            <select
                                value={form.linkedOrderId}
                                onChange={(e) => handleImportOrder(e.target.value)}
                                className="px-2.5 py-1 text-xs font-bold bg-teal-50 border border-teal-300 text-teal-900 rounded-md outline-none"
                            >
                                <option value="">Import from Order (PI)...</option>
                                {orders.map((o) => (
                                    <option key={o._id} value={o._id}>
                                        {o.piNo} — {o.name} {o.inventorySynced ? '(Assembled)' : ''}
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

                    {/* Row 1: Cash/Debit, Party A/c, Inv Type, Bill Date, Doc No/Date */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-xs">
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Cash / Debit</label>
                            <select
                                value={form.cashOrDebit}
                                onChange={(e) => setForm((p) => ({ ...p, cashOrDebit: e.target.value }))}
                                className="w-full px-2 py-1 border border-slate-300 rounded font-bold bg-white"
                            >
                                <option value="Debit">Debit (Credit Party)</option>
                                <option value="Cash">Cash (Auto Receipt)</option>
                            </select>
                        </div>
                        <div className="col-span-2">
                            <label className="font-bold text-slate-600 block mb-0.5">Party A/c. *</label>
                            <input
                                list="billing-customers"
                                value={form.partyName}
                                onChange={(e) => handleCustomerPick(e.target.value)}
                                placeholder="Select or type party..."
                                className="w-full px-2 py-1 border border-slate-300 rounded font-semibold bg-white"
                                required
                            />
                            <datalist id="billing-customers">
                                {customers.map((c) => (
                                    <option key={c._id} value={c.firmName} />
                                ))}
                            </datalist>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Inv Type</label>
                            <select
                                value={form.invType}
                                onChange={(e) => setForm((p) => ({ ...p, invType: e.target.value }))}
                                className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-semibold"
                            >
                                <option value="Tax Invoice">Tax Invoice</option>
                                <option value="Retail Invoice">Retail Invoice</option>
                                <option value="Bill of Supply">Bill of Supply</option>
                                <option value="Challan">Delivery Challan</option>
                            </select>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Bill Date</label>
                            <input
                                type="date"
                                value={form.date}
                                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                                className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">GST Mode</label>
                            <select
                                value={form.gstType}
                                onChange={(e) => setForm((p) => ({ ...p, gstType: e.target.value }))}
                                className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-semibold"
                            >
                                <option value="CGST_SGST">CGST + SGST</option>
                                <option value="IGST">IGST</option>
                                <option value="EXEMPT">Exempt / Non-GST</option>
                            </select>
                        </div>
                    </div>

                    {/* Row 2: Transport, LR No, LR Date, Delivery At, Doc No/Date, GSTIN */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs bg-slate-50 p-2 rounded border border-slate-200">
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Transport</label>
                            <input
                                value={form.transportName}
                                onChange={(e) => setForm((p) => ({ ...p, transportName: e.target.value }))}
                                placeholder="e.g. VRL / Traveller"
                                className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">L.R. No.</label>
                            <input
                                value={form.lrNo}
                                onChange={(e) => setForm((p) => ({ ...p, lrNo: e.target.value }))}
                                placeholder="LR / Docket"
                                className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">L.R. Date</label>
                            <input
                                type="date"
                                value={form.lrDate}
                                onChange={(e) => setForm((p) => ({ ...p, lrDate: e.target.value }))}
                                className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Delivery At</label>
                            <input
                                value={form.deliveryAt}
                                onChange={(e) => setForm((p) => ({ ...p, deliveryAt: e.target.value }))}
                                placeholder="City"
                                className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Doc. No. (PO/PI)</label>
                            <input
                                value={form.docRefNo}
                                onChange={(e) => setForm((p) => ({ ...p, docRefNo: e.target.value }))}
                                placeholder="Ref No."
                                className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5">Party GSTIN</label>
                            <input
                                value={form.partyGstin}
                                onChange={(e) => setForm((p) => ({ ...p, partyGstin: e.target.value.toUpperCase() }))}
                                placeholder="24AAAAA0000A1Z5"
                                className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono uppercase"
                            />
                        </div>
                    </div>

                    {/* Product Entry Grid */}
                    <div className="overflow-x-auto border border-slate-300 rounded">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-[#0f2942] text-white text-[11px] font-bold uppercase">
                                    <th className="p-2 w-40">Link Inventory</th>
                                    <th className="p-2 min-w-[160px]">Product Name / Desc</th>
                                    <th className="p-2 w-20">HSN</th>
                                    <th className="p-2 w-16 text-right">Qty</th>
                                    {freeQtyEnabled && <th className="p-2 w-16 text-right">Free</th>}
                                    <th className="p-2 w-16">UOM</th>
                                    <th className="p-2 w-24 text-right">Rate (₹)</th>
                                    <th className="p-2 w-16 text-right">GST %</th>
                                    <th className="p-2 w-24 text-right">Amount</th>
                                    <th className="p-2 w-8"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {form.items.map((row, idx) => {
                                    const lineTaxable = Number(row.qty || 0) * Number(row.rate || 0);
                                    const lineTax = form.gstType === 'EXEMPT' ? 0 : (lineTaxable * Number(row.gstRate || 0)) / 100;
                                    return (
                                        <tr key={idx}>
                                            <td className="p-1">
                                                <select
                                                    value={row.inventorySubItemId}
                                                    onChange={(e) => handlePickProduct(idx, e.target.value)}
                                                    className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white text-[11px]"
                                                >
                                                    <option value="">-- Direct / Link --</option>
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
                                                    placeholder="Product description..."
                                                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                                                    required
                                                />
                                            </td>
                                            <td className="p-1">
                                                <input
                                                    value={row.hsnCode}
                                                    onChange={(e) => updateRow(idx, 'hsnCode', e.target.value)}
                                                    className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white font-mono"
                                                />
                                            </td>
                                            <td className="p-1">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={row.qty}
                                                    onChange={(e) => updateRow(idx, 'qty', e.target.value)}
                                                    className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white text-right font-bold"
                                                />
                                            </td>
                                            {freeQtyEnabled && (
                                                <td className="p-1">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        value={row.freeQty || 0}
                                                        onChange={(e) => updateRow(idx, 'freeQty', e.target.value)}
                                                        className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white text-right"
                                                    />
                                                </td>
                                            )}
                                            <td className="p-1">
                                                <input
                                                    value={row.uom}
                                                    onChange={(e) => updateRow(idx, 'uom', e.target.value)}
                                                    className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white"
                                                />
                                            </td>
                                            <td className="p-1">
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    value={row.rate}
                                                    onChange={(e) => updateRow(idx, 'rate', e.target.value)}
                                                    className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white text-right font-bold"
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
                                                    className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white text-right"
                                                />
                                            </td>
                                            <td className="p-1.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                                {formatINR(lineTaxable + lineTax)}
                                            </td>
                                            <td className="p-1 text-center">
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

                    {/* Footer: Add Row + Stock Deduction Toggle + Narration + OK/Print */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                            <button
                                type="button"
                                onClick={() => setForm((p) => ({ ...p, items: [...p.items, emptyRow(p.gstType === 'EXEMPT' ? 0 : 18)] }))}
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
                                Deduct linked stock from Inventory
                                {!form.syncStock && form.linkedOrderId && (
                                    <span className="text-[10px] text-amber-700 font-bold inline-flex items-center gap-0.5">
                                        <AlertTriangle className="w-3 h-3" /> (Off: already assembled)
                                    </span>
                                )}
                            </label>
                            <input
                                value={form.notes}
                                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                                placeholder="Narration / remarks..."
                                className="px-2.5 py-1 border border-slate-300 rounded w-56"
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs">
                            <span>Sub: <strong>{formatINR(liveTotals.sub)}</strong></span>
                            <span>GST: <strong>{formatINR(liveTotals.tax)}</strong></span>
                            <span className="text-sm font-black text-[#0f2942]">Bill Amt: {formatINR(liveTotals.grand)}</span>
                            <button
                                type="submit"
                                disabled={createMutation.isPending}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0d9488] hover:bg-[#0f766e] text-white font-bold rounded cursor-pointer"
                            >
                                {createMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                OK / Save
                            </button>
                            <button
                                type="button"
                                disabled={createMutation.isPending}
                                onClick={(e) => handleSave(e, true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white font-bold rounded cursor-pointer"
                            >
                                <Printer className="w-3.5 h-3.5" /> Save &amp; Print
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

            {/* Register Table */}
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
                                    <th className="p-2.5">Date &amp; C/D</th>
                                    <th className="p-2.5">Bill No.</th>
                                    <th className="p-2.5">Party / Customer</th>
                                    <th className="p-2.5">PI / LR / Transport</th>
                                    <th className="p-2.5 text-right">Taxable</th>
                                    <th className="p-2.5 text-right">GST</th>
                                    <th className="p-2.5 text-right">Bill Amt</th>
                                    <th className="p-2.5 text-center">Status</th>
                                    <th className="p-2.5 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {docs.map((doc) => {
                                    const gst = Number(doc.cgstTotal || 0) + Number(doc.sgstTotal || 0) + Number(doc.igstTotal || 0);
                                    return (
                                        <tr key={doc._id} className="hover:bg-slate-50">
                                            <td className="p-2.5 whitespace-nowrap">
                                                <div>{doc.date ? new Date(doc.date).toLocaleDateString('en-IN') : '-'}</div>
                                                <span className={`text-[10px] font-bold uppercase ${doc.cashOrDebit === 'Cash' ? 'text-teal-700' : 'text-slate-500'}`}>
                                                    {doc.cashOrDebit || 'Debit'}
                                                </span>
                                            </td>
                                            <td className="p-2.5 font-bold text-[#0f2942] whitespace-nowrap">
                                                <div>{doc.docNo}</div>
                                                {doc.stockSynced && (
                                                    <span className="text-[9px] text-teal-700 font-bold">Stock Synced</span>
                                                )}
                                            </td>
                                            <td className="p-2.5">
                                                <div className="font-semibold text-slate-900">{doc.partyName}</div>
                                                {doc.partyGstin && <div className="text-[10px] font-mono text-slate-500">{doc.partyGstin}</div>}
                                            </td>
                                            <td className="p-2.5 text-[11px] text-slate-600">
                                                {doc.linkedPiNo && <div className="font-bold text-[#0d9488]">{doc.linkedPiNo}</div>}
                                                {(doc.transportName || doc.lrNo) && (
                                                    <div>{[doc.transportName, doc.lrNo && `LR:${doc.lrNo}`].filter(Boolean).join(' • ')}</div>
                                                )}
                                            </td>
                                            <td className="p-2.5 text-right tabular-nums">{formatINR(doc.subtotal)}</td>
                                            <td className="p-2.5 text-right tabular-nums text-slate-600">{formatINR(gst)}</td>
                                            <td className="p-2.5 text-right font-black text-slate-900 tabular-nums">{formatINR(doc.grandTotal)}</td>
                                            <td className="p-2.5 text-center whitespace-nowrap">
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
                                            <td className="p-2.5 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center gap-1">
                                                    {doc.status !== 'Paid' && doc.docType === 'sales_invoice' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleMarkPaid(doc)}
                                                            className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded text-[10px] font-bold cursor-pointer"
                                                        >
                                                            <CheckCircle2 className="w-3.5 h-3.5 inline mr-0.5" />
                                                            Paid
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setPrintDoc(doc);
                                                            setTimeout(() => window.print(), 120);
                                                        }}
                                                        className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded cursor-pointer"
                                                        title="Print"
                                                    >
                                                        <Printer className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(doc)}
                                                        className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded cursor-pointer"
                                                        title="Delete & Reverse"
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
                                        <td colSpan={9} className="p-10 text-center text-slate-400">
                                            No {activeTab === 'challan' ? 'Delivery Challans' : 'Sales Invoices'} yet.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Party History Modal */}
            {showHistoryModal && (
                <div className="no-print fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowHistoryModal(false)}>
                    <div className="bg-white rounded-md border border-slate-300 shadow-2xl w-full max-w-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
                        <div className="px-4 py-2.5 bg-[#0f2942] text-white flex justify-between items-center text-xs font-bold">
                            <span>History: {form.partyName}</span>
                            <button type="button" onClick={() => setShowHistoryModal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
                        </div>
                        <div className="p-3 max-h-80 overflow-y-auto space-y-1.5 text-xs">
                            {(partyLedgerMatch?.entries || []).slice(0, 15).map((en) => (
                                <div key={en.id} className="flex justify-between p-2 bg-slate-50 border border-slate-200 rounded">
                                    <div>
                                        <div className="font-bold">{en.refNo} • {en.type}</div>
                                        <div className="text-[10px] text-slate-500">{new Date(en.date).toLocaleDateString('en-IN')}</div>
                                    </div>
                                    <div className="font-black tabular-nums">
                                        {en.debit > 0 ? <span className="text-emerald-700">+{formatINR(en.debit)} Dr</span> : <span className="text-rose-700">-{formatINR(en.credit)} Cr</span>}
                                    </div>
                                </div>
                            ))}
                            {(!partyLedgerMatch || partyLedgerMatch.entries.length === 0) && (
                                <div className="text-center text-slate-400 py-8">No previous ledger entries found for this party.</div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Printable GST Tax Invoice / Delivery Challan */}
            {printDoc && (
                <div className="print-only p-6 text-slate-900 space-y-4">
                    <div className="flex justify-between items-start border-b-2 border-slate-900 pb-3">
                        <div>
                            <h1 className="text-xl font-black uppercase">Rudra Hardware Enterprise</h1>
                            <p className="text-xs text-slate-600">{printDoc.invType || (printDoc.docType === 'challan' ? 'DELIVERY CHALLAN' : 'TAX INVOICE (GST)')}</p>
                        </div>
                        <div className="text-right text-xs">
                            <div><strong>Doc No:</strong> {printDoc.docNo}</div>
                            <div><strong>Date:</strong> {new Date(printDoc.date).toLocaleDateString('en-IN')}</div>
                            <div><strong>Mode:</strong> {printDoc.cashOrDebit || 'Debit'}</div>
                            {printDoc.linkedPiNo && <div><strong>Order PI:</strong> {printDoc.linkedPiNo}</div>}
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-xs border border-slate-300 p-3">
                        <div>
                            <div><strong>Bill To:</strong> {printDoc.partyName} {printDoc.partyCode ? `(${printDoc.partyCode})` : ''}</div>
                            {printDoc.partyGstin && <div><strong>GSTIN:</strong> {printDoc.partyGstin}</div>}
                            <div><strong>Place of Supply:</strong> {printDoc.placeOfSupply}</div>
                        </div>
                        <div className="text-right">
                            {printDoc.transportName && <div><strong>Transport:</strong> {printDoc.transportName}</div>}
                            {printDoc.lrNo && <div><strong>L.R. No:</strong> {printDoc.lrNo}</div>}
                            {printDoc.deliveryAt && <div><strong>Delivery At:</strong> {printDoc.deliveryAt}</div>}
                        </div>
                    </div>
                    <table className="w-full border-collapse text-xs">
                        <thead>
                            <tr className="bg-slate-100 border border-slate-400">
                                <th className="p-2 border border-slate-300">#</th>
                                <th className="p-2 border border-slate-300 text-left">Description</th>
                                <th className="p-2 border border-slate-300">HSN</th>
                                <th className="p-2 border border-slate-300 text-right">Qty</th>
                                <th className="p-2 border border-slate-300 text-right">Free</th>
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
                                    <td className="p-2 border border-slate-300 text-right">{it.freeQty || 0}</td>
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
