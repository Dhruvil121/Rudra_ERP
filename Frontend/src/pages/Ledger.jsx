import { useState, useMemo } from 'react';
import { BookOpen, Plus, Trash2, Printer, Search, Loader2, X, Check, Wallet, Landmark } from 'lucide-react';
import { useLedgerData, useCreateLedgerVoucher, useDeleteLedgerVoucher, useBillingDocs } from '../hooks/useAccountingData';
import { useCustomerList } from '../hooks/useCustomerData';
import { useFeedback } from '../context/FeedbackContext';

const formatINR = (n) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function LedgerModule() {
    const { data: ledgerData, isLoading } = useLedgerData();
    const { data: allDocs = [] } = useBillingDocs('all');
    const { data: customers = [] } = useCustomerList();
    const createVoucher = useCreateLedgerVoucher();
    const deleteVoucher = useDeleteLedgerVoucher();
    const { showToast, showConfirm } = useFeedback();

    const [activeTab, setActiveTab] = useState('parties'); // 'parties' | 'vouchers'
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedPartyKey, setSelectedPartyKey] = useState(null);
    const [showForm, setShowForm] = useState(false);

    const [form, setForm] = useState({
        voucherType: 'receipt',
        date: new Date().toISOString().slice(0, 10),
        partyName: '',
        partyCode: '',
        paymentMode: 'Cash',
        referenceNo: '',
        amount: '',
        linkedDocId: '',
        linkedDocNo: '',
        narration: '',
    });

    const summary = ledgerData?.summary || { totalReceivable: 0, totalPayable: 0, cashBalance: 0, bankBalance: 0 };
    const partyLedgers = useMemo(() => ledgerData?.partyLedgers || [], [ledgerData]);
    const vouchers = useMemo(() => ledgerData?.vouchers || [], [ledgerData]);

    const filteredParties = useMemo(() => {
        if (!searchTerm.trim()) return partyLedgers;
        const q = searchTerm.toLowerCase();
        return partyLedgers.filter(
            (p) => p.partyName?.toLowerCase().includes(q) || p.partyCode?.toLowerCase().includes(q)
        );
    }, [partyLedgers, searchTerm]);

    const openBills = useMemo(
        () => allDocs.filter((d) => d.status !== 'Paid' && d.status !== 'Cancelled' && d.docType !== 'challan'),
        [allDocs]
    );

    const selectedParty = useMemo(
        () => partyLedgers.find((p) => p.key === selectedPartyKey) || null,
        [partyLedgers, selectedPartyKey]
    );

    const handlePickBill = (docId) => {
        const doc = openBills.find((d) => String(d._id) === String(docId));
        if (!doc) {
            setForm((p) => ({ ...p, linkedDocId: '', linkedDocNo: '' }));
            return;
        }
        const pendingAmt = Math.max(0, Number(doc.grandTotal || 0) - Number(doc.paidAmount || 0));
        setForm((p) => ({
            ...p,
            linkedDocId: doc._id,
            linkedDocNo: doc.docNo,
            partyName: doc.partyName,
            partyCode: doc.partyCode || '',
            voucherType: doc.docType === 'purchase_bill' ? 'payment' : 'receipt',
            amount: pendingAmt > 0 ? String(pendingAmt) : p.amount,
        }));
    };

    const handleSave = async (e) => {
        e.preventDefault();
        if (!form.partyName.trim() || Number(form.amount) <= 0) {
            showToast('Please enter Party Name and a valid Amount', 'warning');
            return;
        }
        try {
            await createVoucher.mutateAsync({ ...form, amount: Number(form.amount) });
            showToast(`${form.voucherType === 'receipt' ? 'Receipt' : 'Payment'} voucher saved!`, 'success');
            setShowForm(false);
            setForm({
                voucherType: 'receipt',
                date: new Date().toISOString().slice(0, 10),
                partyName: '',
                partyCode: '',
                paymentMode: 'Cash',
                referenceNo: '',
                amount: '',
                linkedDocId: '',
                linkedDocNo: '',
                narration: '',
            });
        } catch (err) {
            showToast(err.message || 'Failed to save voucher', 'error');
        }
    };

    const handleDeleteVoucher = async (v) => {
        const ok = await showConfirm(`Delete voucher ${v.voucherNo}?`, 'This updates Cash/Bank and Party Ledger balances.');
        if (!ok) return;
        try {
            await deleteVoucher.mutateAsync(v._id);
            showToast(`Deleted ${v.voucherNo}`, 'success');
        } catch (err) {
            showToast(err.message || 'Delete failed', 'error');
        }
    };

    return (
        <div className="space-y-3.5 w-full min-w-0 pb-10">
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3 border-b border-slate-300">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-[#0f2942] text-teal-300 rounded-md shrink-0">
                        <BookOpen className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900">Party Ledger &amp; Cash / Bank Book</h1>
                        <p className="text-xs sm:text-sm text-slate-500">
                            Live Receivables, Payables, Receipts, Payments &amp; Party Khata Statement
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold rounded-md cursor-pointer"
                    >
                        <Printer className="w-3.5 h-3.5" /> Print Ledger
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowForm((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded-md cursor-pointer"
                    >
                        <Plus className="w-3.5 h-3.5" /> Receipt / Payment
                    </button>
                </div>
            </div>

            {/* 4 Financial KPIs */}
            <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Total Receivable (Dr)</div>
                    <div className="text-lg font-black text-emerald-700 tabular-nums mt-0.5">{formatINR(summary.totalReceivable)}</div>
                    <div className="text-[11px] text-slate-500">To Collect from Parties</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Total Payable (Cr)</div>
                    <div className="text-lg font-black text-rose-700 tabular-nums mt-0.5">{formatINR(summary.totalPayable)}</div>
                    <div className="text-[11px] text-slate-500">Due to Suppliers</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs flex items-center justify-between">
                    <div>
                        <div className="text-[10px] font-bold text-slate-500 uppercase">Cash Balance</div>
                        <div className="text-lg font-black text-[#0f2942] tabular-nums mt-0.5">{formatINR(summary.cashBalance)}</div>
                    </div>
                    <Wallet className="w-6 h-6 text-[#0d9488] opacity-80" />
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs flex items-center justify-between">
                    <div>
                        <div className="text-[10px] font-bold text-slate-500 uppercase">Bank / UPI Balance</div>
                        <div className="text-lg font-black text-[#0f2942] tabular-nums mt-0.5">{formatINR(summary.bankBalance)}</div>
                    </div>
                    <Landmark className="w-6 h-6 text-[#0f2942] opacity-80" />
                </div>
            </div>

            {/* Receipt / Payment Entry Form */}
            {showForm && (
                <form onSubmit={handleSave} className="no-print erp-form bg-white rounded-md border border-slate-300 p-4 shadow-sm space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                        <h2 className="text-sm font-black text-[#0f2942] uppercase">Record Cash / Bank Voucher</h2>
                        <div className="flex items-center gap-2">
                            <select
                                value={form.linkedDocId}
                                onChange={(e) => handlePickBill(e.target.value)}
                                className="px-2.5 py-1 bg-teal-50 border border-teal-300 text-teal-900 rounded-md font-bold"
                            >
                                <option value="">Settle Against Unpaid Bill (Optional)...</option>
                                {openBills.map((d) => (
                                    <option key={d._id} value={d._id}>
                                        {d.docNo} — {d.partyName} ({formatINR(Number(d.grandTotal) - Number(d.paidAmount || 0))})
                                    </option>
                                ))}
                            </select>
                            <button type="button" onClick={() => setShowForm(false)} className="text-slate-500 cursor-pointer">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Voucher Type</label>
                            <select
                                value={form.voucherType}
                                onChange={(e) => setForm((p) => ({ ...p, voucherType: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-bold"
                            >
                                <option value="receipt">Receipt (Money In)</option>
                                <option value="payment">Payment (Money Out)</option>
                            </select>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Party Name *</label>
                            <input
                                list="ledger-parties"
                                value={form.partyName}
                                onChange={(e) => setForm((p) => ({ ...p, partyName: e.target.value }))}
                                placeholder="Customer or Supplier..."
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-semibold"
                                required
                            />
                            <datalist id="ledger-parties">
                                {customers.map((c) => (
                                    <option key={c._id} value={c.firmName} />
                                ))}
                            </datalist>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Amount (₹) *</label>
                            <input
                                type="number"
                                step="0.01"
                                min="1"
                                value={form.amount}
                                onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                                placeholder="0.00"
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-right font-black"
                                required
                            />
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-1">Payment Mode</label>
                            <select
                                value={form.paymentMode}
                                onChange={(e) => setForm((p) => ({ ...p, paymentMode: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-semibold"
                            >
                                <option value="Cash">Cash</option>
                                <option value="Bank Transfer">Bank Transfer (NEFT/RTGS)</option>
                                <option value="UPI">UPI</option>
                                <option value="Cheque">Cheque</option>
                            </select>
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
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                            value={form.narration}
                            onChange={(e) => setForm((p) => ({ ...p, narration: e.target.value }))}
                            placeholder="Narration / UTR / Cheque No..."
                            className="flex-1 min-w-[220px] px-2.5 py-1.5 border border-slate-300 rounded-md"
                        />
                        <button
                            type="submit"
                            disabled={createVoucher.isPending}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0d9488] hover:bg-[#0f766e] text-white font-bold rounded-md cursor-pointer"
                        >
                            {createVoucher.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            Save Voucher
                        </button>
                    </div>
                </form>
            )}

            {/* Tabs & Search */}
            <div className="no-print bg-white p-2.5 rounded-md border border-slate-300 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2.5">
                <div className="flex gap-1 p-0.5 bg-slate-100 rounded-md border border-slate-200">
                    <button
                        type="button"
                        onClick={() => setActiveTab('parties')}
                        className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                            activeTab === 'parties' ? 'bg-[#0f2942] text-white' : 'text-slate-600'
                        }`}
                    >
                        Party Khata ({partyLedgers.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('vouchers')}
                        className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                            activeTab === 'vouchers' ? 'bg-[#0f2942] text-white' : 'text-slate-600'
                        }`}
                    >
                        Cash &amp; Bank Vouchers ({vouchers.length})
                    </button>
                </div>

                <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 absolute left-3 top-2 text-slate-400" />
                    <input
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search Party Name or Code..."
                        className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md"
                    />
                </div>
            </div>

            {isLoading ? (
                <div className="p-10 flex justify-center bg-white rounded-md border border-slate-300">
                    <Loader2 className="w-6 h-6 animate-spin text-[#0d9488]" />
                </div>
            ) : activeTab === 'parties' ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                    <div className="lg:col-span-7 bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700 uppercase">
                                    <th className="p-3">Party Name</th>
                                    <th className="p-3 text-right">Total Dr</th>
                                    <th className="p-3 text-right">Total Cr</th>
                                    <th className="p-3 text-right">Closing Balance</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {filteredParties.map((p) => (
                                    <tr
                                        key={p.key}
                                        onClick={() => setSelectedPartyKey(p.key)}
                                        className={`cursor-pointer hover:bg-teal-50/50 ${
                                            selectedPartyKey === p.key ? 'bg-teal-50 font-semibold' : ''
                                        }`}
                                    >
                                        <td className="p-3">
                                            <div className="font-bold text-slate-900">{p.partyName}</div>
                                            {p.partyCode && <div className="text-[10px] text-slate-500">{p.partyCode}</div>}
                                        </td>
                                        <td className="p-3 text-right tabular-nums">{formatINR(p.totalDebit)}</td>
                                        <td className="p-3 text-right tabular-nums">{formatINR(p.totalCredit)}</td>
                                        <td className="p-3 text-right font-black tabular-nums whitespace-nowrap">
                                            <span className={p.netBalance >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                                                {formatINR(Math.abs(p.netBalance))} {p.netBalance >= 0 ? 'Dr' : 'Cr'}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                                {filteredParties.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="p-8 text-center text-slate-400">
                                            No party ledger entries yet. Create a Sales Invoice, Purchase Bill, or Receipt/Payment voucher.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    <div className="lg:col-span-5 bg-white rounded-md border border-slate-300 p-3.5 shadow-2xs">
                        {selectedParty ? (
                            <div className="space-y-3">
                                <div className="border-b border-slate-200 pb-2">
                                    <h3 className="text-sm font-black text-[#0f2942]">{selectedParty.partyName} — Statement</h3>
                                    <p className="text-[11px] text-slate-500">
                                        Net Balance:{' '}
                                        <strong className={selectedParty.netBalance >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                                            {formatINR(Math.abs(selectedParty.netBalance))} {selectedParty.netBalance >= 0 ? 'Receivable (Dr)' : 'Payable (Cr)'}
                                        </strong>
                                    </p>
                                </div>
                                <div className="space-y-1.5 max-h-[380px] overflow-y-auto">
                                    {selectedParty.entries.map((en) => (
                                        <div key={en.id} className="p-2 bg-slate-50 border border-slate-200 rounded text-xs flex justify-between gap-2">
                                            <div>
                                                <div className="font-bold text-slate-800">{en.refNo} • {en.type}</div>
                                                <div className="text-[10px] text-slate-500">
                                                    {new Date(en.date).toLocaleDateString('en-IN')} {en.note ? `• ${en.note}` : ''}
                                                </div>
                                            </div>
                                            <div className="text-right font-black tabular-nums whitespace-nowrap">
                                                {en.debit > 0 ? (
                                                    <span className="text-emerald-700">+{formatINR(en.debit)} Dr</span>
                                                ) : (
                                                    <span className="text-rose-700">-{formatINR(en.credit)} Cr</span>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div className="h-48 flex items-center justify-center text-xs text-slate-400 text-center">
                                Click any party row on the left to inspect their full Khata statement.
                            </div>
                        )}
                    </div>
                </div>
            ) : (
                <div className="bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700 uppercase">
                                <th className="p-3">Voucher No. &amp; Date</th>
                                <th className="p-3">Type</th>
                                <th className="p-3">Party</th>
                                <th className="p-3">Mode</th>
                                <th className="p-3 text-right">Amount</th>
                                <th className="p-3 text-right">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                            {vouchers.map((v) => (
                                <tr key={v._id} className="hover:bg-slate-50">
                                    <td className="p-3 whitespace-nowrap">
                                        <div className="font-bold text-[#0f2942]">{v.voucherNo}</div>
                                        <div className="text-[11px] text-slate-500">{new Date(v.date).toLocaleDateString('en-IN')}</div>
                                    </td>
                                    <td className="p-3">
                                        <span
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                                v.voucherType === 'receipt' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                                            }`}
                                        >
                                            {v.voucherType}
                                        </span>
                                    </td>
                                    <td className="p-3 font-semibold text-slate-900">
                                        {v.partyName}
                                        {v.linkedDocNo && <span className="ml-1.5 text-[10px] text-[#0d9488]">({v.linkedDocNo})</span>}
                                    </td>
                                    <td className="p-3 text-slate-600">{v.paymentMode}</td>
                                    <td className="p-3 text-right font-black tabular-nums">{formatINR(v.amount)}</td>
                                    <td className="p-3 text-right">
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteVoucher(v)}
                                            className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded cursor-pointer"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {vouchers.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="p-10 text-center text-slate-400">
                                        No cash/bank vouchers recorded yet.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
