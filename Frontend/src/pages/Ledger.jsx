import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    BookOpen, Plus, Trash2, Printer, Search, Loader2, X, Check,
    Wallet, Landmark, ArrowDownLeft, ArrowUpRight, Users, ExternalLink, Calendar
} from 'lucide-react';
import { useLedgerData, useCreateLedgerVoucher, useDeleteLedgerVoucher, useBillingDocs } from '../hooks/useAccountingData';
import { useCustomerList } from '../hooks/useCustomerData';
import { useFeedback } from '../context/FeedbackContext';

const formatINR = (n) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatBalDrCr = (val) => {
    const num = Number(val || 0);
    if (Math.abs(num) < 0.01) return '₹0.00';
    return `${formatINR(Math.abs(num))} ${num >= 0 ? 'DR' : 'CR'}`;
};

const dayName = (dateVal) => {
    const d = new Date(dateVal);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('en-IN', { weekday: 'short' });
};

const todayIso = () => new Date().toISOString().slice(0, 10);

const voucherCodeShort = (v) => {
    const isCash = v.paymentMode === 'Cash';
    if (v.voucherType === 'receipt') return isCash ? 'CRct' : 'BRct';
    if (v.voucherType === 'payment') return isCash ? 'CPmt' : 'BPmt';
    return (v.voucherType || 'VCH').slice(0, 4).toUpperCase();
};

export default function LedgerModule() {
    const navigate = useNavigate();
    const [activeTab, setActiveTab] = useState('account_ledger'); // 'account_ledger' | 'receivable' | 'payable' | 'cash_bank' | 'account_master'
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedAccountKey, setSelectedAccountKey] = useState(null);

    // Cash / Bank register state
    const [cbAccount, setCbAccount] = useState('Bank / UPI Account'); // 'Cash Account' | 'Bank / UPI Account'
    const [cbTypeFilter, setCbTypeFilter] = useState('all'); // 'all' | 'receipt' | 'payment'
    const [showVoucherForm, setShowVoucherForm] = useState(false);

    const [form, setForm] = useState({
        voucherType: 'receipt',
        date: todayIso(),
        partyName: '',
        partyCode: '',
        paymentMode: 'Bank Transfer',
        accountName: 'Bank / UPI Account',
        chequeNo: '',
        referenceNo: '',
        amount: '',
        linkedDocId: '',
        linkedDocNo: '',
        narration: '',
    });

    const { data: ledgerData, isLoading } = useLedgerData({ from: fromDate, to: toDate });
    const { data: allDocs = [] } = useBillingDocs('all');
    const { data: customers = [] } = useCustomerList();
    const createVoucher = useCreateLedgerVoucher();
    const deleteVoucher = useDeleteLedgerVoucher();
    const { showToast, showConfirm } = useFeedback();

    const summary = ledgerData?.summary || {
        totalReceivable: 0,
        totalPayable: 0,
        cashBalance: 0,
        bankBalance: 0,
        salesTotal: 0,
        purchaseTotal: 0,
    };
    const partyLedgers = useMemo(() => ledgerData?.partyLedgers || [], [ledgerData]);
    const receivables = useMemo(() => ledgerData?.receivables || [], [ledgerData]);
    const payables = useMemo(() => ledgerData?.payables || [], [ledgerData]);
    const systemAccounts = useMemo(() => ledgerData?.systemAccounts || [], [ledgerData]);
    const accountMaster = useMemo(() => ledgerData?.accountMaster || [], [ledgerData]);
    const vouchers = useMemo(() => ledgerData?.vouchers || [], [ledgerData]);

    const q = searchTerm.trim().toLowerCase();

    const filteredAllAccounts = useMemo(() => {
        if (!q) return accountMaster;
        return accountMaster.filter(
            (a) =>
                a.partyName?.toLowerCase().includes(q) ||
                a.partyCode?.toLowerCase().includes(q) ||
                a.city?.toLowerCase().includes(q) ||
                a.group?.toLowerCase().includes(q)
        );
    }, [accountMaster, q]);

    const filteredReceivables = useMemo(() => {
        if (!q) return receivables;
        return receivables.filter(
            (r) =>
                r.partyName?.toLowerCase().includes(q) ||
                r.partyCode?.toLowerCase().includes(q) ||
                r.city?.toLowerCase().includes(q)
        );
    }, [receivables, q]);

    const filteredPayables = useMemo(() => {
        if (!q) return payables;
        return payables.filter(
            (p) =>
                p.partyName?.toLowerCase().includes(q) ||
                p.partyCode?.toLowerCase().includes(q) ||
                p.city?.toLowerCase().includes(q)
        );
    }, [payables, q]);

    const cbVouchers = useMemo(() => {
        return vouchers.filter((v) => {
            const isCash = v.paymentMode === 'Cash';
            const matchAcct = cbAccount === 'Cash Account' ? isCash : !isCash;
            if (!matchAcct) return false;
            if (cbTypeFilter !== 'all' && v.voucherType !== cbTypeFilter) return false;
            if (q) {
                return (
                    v.partyName?.toLowerCase().includes(q) ||
                    v.voucherNo?.toLowerCase().includes(q) ||
                    v.chequeNo?.toLowerCase().includes(q) ||
                    v.narration?.toLowerCase().includes(q)
                );
            }
            return true;
        });
    }, [vouchers, cbAccount, cbTypeFilter, q]);

    const cbLiveBalance = cbAccount === 'Cash Account' ? summary.cashBalance : summary.bankBalance;
    const cbTotalAmount = useMemo(
        () => cbVouchers.reduce((s, v) => s + Number(v.amount || 0), 0),
        [cbVouchers]
    );

    const openBills = useMemo(
        () => allDocs.filter((d) => d.status !== 'Paid' && d.status !== 'Cancelled' && d.docType !== 'challan'),
        [allDocs]
    );

    const selectedAccount = useMemo(
        () => accountMaster.find((a) => a.key === selectedAccountKey) || null,
        [accountMaster, selectedAccountKey]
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
            amount: pendingAmt > 0 ? String(pendingAmt.toFixed(2)) : p.amount,
        }));
    };

    const openQuickVoucher = (opts = {}) => {
        const isCash = opts.accountName === 'Cash Account' || opts.paymentMode === 'Cash';
        setForm({
            voucherType: opts.voucherType || 'receipt',
            date: todayIso(),
            partyName: opts.partyName || '',
            partyCode: opts.partyCode || '',
            paymentMode: isCash ? 'Cash' : 'Bank Transfer',
            accountName: isCash ? 'Cash Account' : 'Bank / UPI Account',
            chequeNo: '',
            referenceNo: '',
            amount: opts.amount ? String(Number(opts.amount).toFixed(2)) : '',
            linkedDocId: '',
            linkedDocNo: '',
            narration: opts.narration || '',
        });
        setShowVoucherForm(true);
    };

    const handleSaveVoucher = async (e) => {
        e.preventDefault();
        if (!form.partyName.trim() || Number(form.amount) <= 0) {
            showToast('Please enter Account / Party Name and a valid Amount', 'warning');
            return;
        }
        try {
            const payload = {
                ...form,
                accountName: form.paymentMode === 'Cash' ? 'Cash Account' : 'Bank / UPI Account',
                amount: Number(form.amount),
            };
            await createVoucher.mutateAsync(payload);
            showToast(
                `${form.voucherType === 'receipt' ? 'Receipt' : 'Payment'} voucher saved${form.linkedDocNo ? ` & applied to ${form.linkedDocNo}` : ''}!`,
                'success'
            );
            setShowVoucherForm(false);
            setForm((p) => ({
                ...p,
                partyName: '',
                partyCode: '',
                chequeNo: '',
                referenceNo: '',
                amount: '',
                linkedDocId: '',
                linkedDocNo: '',
                narration: '',
            }));
        } catch (err) {
            showToast(err.message || 'Failed to save voucher', 'error');
        }
    };

    const handleDeleteVoucher = async (v) => {
        const extra = v.linkedDocNo
            ? ` Linked bill ${v.linkedDocNo} paid amount & status will automatically revert.`
            : ' Cash/Bank & Party Ledger balances will update automatically.';
        const ok = await showConfirm(`Delete voucher ${v.voucherNo}?`, extra);
        if (!ok) return;
        try {
            await deleteVoucher.mutateAsync(v._id);
            showToast(`Deleted ${v.voucherNo}${v.linkedDocNo ? ` & reverted ${v.linkedDocNo}` : ''}`, 'success');
        } catch (err) {
            showToast(err.message || 'Delete failed', 'error');
        }
    };

    const totalFilteredReceivable = useMemo(
        () => filteredReceivables.reduce((s, r) => s + Number(r.pendingAmount || 0), 0),
        [filteredReceivables]
    );
    const totalFilteredPayable = useMemo(
        () => filteredPayables.reduce((s, p) => s + Number(p.pendingAmount || 0), 0),
        [filteredPayables]
    );

    const tabs = [
        { id: 'account_ledger', label: `Account Ledger (${accountMaster.length})` },
        { id: 'receivable', label: `Receivable Namewise (${receivables.length})` },
        { id: 'payable', label: `Payable Namewise (${payables.length})` },
        { id: 'cash_bank', label: `Cash / Bank Entry (${vouchers.length})` },
        { id: 'account_master', label: `Account Master (${accountMaster.length})` },
    ];

    return (
        <div className="space-y-3 w-full min-w-0 pb-10">
            {/* Header */}
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-2.5 pb-2.5 border-b border-slate-300">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-[#0f2942] text-teal-300 rounded-md shrink-0">
                        <BookOpen className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900">Unified Finance &amp; Account Ledger</h1>
                        <p className="text-xs text-slate-500">
                            Account Ledger, Receivable/Payable Namewise, Cash/Bank Entry &amp; Account Master (Opening Balances)
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold rounded-md cursor-pointer"
                    >
                        <Printer className="w-3.5 h-3.5" /> Print View
                    </button>
                    <button
                        type="button"
                        onClick={() => openQuickVoucher({ voucherType: 'receipt', accountName: cbAccount })}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded-md cursor-pointer"
                    >
                        <Plus className="w-3.5 h-3.5" /> Receipt / Payment
                    </button>
                </div>
            </div>

            {/* 4 Financial KPIs */}
            <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-2">
                <button
                    type="button"
                    onClick={() => setActiveTab('receivable')}
                    className="bg-white p-2.5 rounded-md border border-slate-300 hover:border-emerald-500 text-left shadow-2xs cursor-pointer transition-colors"
                >
                    <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                        <ArrowDownLeft className="w-3 h-3 text-emerald-600" /> Receivable (Dr)
                    </div>
                    <div className="text-base sm:text-lg font-black text-emerald-700 tabular-nums mt-0.5">{formatINR(summary.totalReceivable)}</div>
                    <div className="text-[10px] text-slate-500">{receivables.length} parties pending</div>
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('payable')}
                    className="bg-white p-2.5 rounded-md border border-slate-300 hover:border-rose-500 text-left shadow-2xs cursor-pointer transition-colors"
                >
                    <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                        <ArrowUpRight className="w-3 h-3 text-rose-600" /> Payable (Cr)
                    </div>
                    <div className="text-base sm:text-lg font-black text-rose-700 tabular-nums mt-0.5">{formatINR(summary.totalPayable)}</div>
                    <div className="text-[10px] text-slate-500">{payables.length} vendors due</div>
                </button>
                <button
                    type="button"
                    onClick={() => { setCbAccount('Cash Account'); setActiveTab('cash_bank'); }}
                    className="bg-white p-2.5 rounded-md border border-slate-300 hover:border-[#0d9488] text-left shadow-2xs flex items-center justify-between cursor-pointer transition-colors"
                >
                    <div>
                        <div className="text-[10px] font-bold text-slate-500 uppercase">Cash Balance</div>
                        <div className="text-base sm:text-lg font-black text-[#0f2942] tabular-nums mt-0.5">{formatBalDrCr(summary.cashBalance)}</div>
                    </div>
                    <Wallet className="w-5 h-5 text-[#0d9488] opacity-85 shrink-0" />
                </button>
                <button
                    type="button"
                    onClick={() => { setCbAccount('Bank / UPI Account'); setActiveTab('cash_bank'); }}
                    className="bg-white p-2.5 rounded-md border border-slate-300 hover:border-[#0f2942] text-left shadow-2xs flex items-center justify-between cursor-pointer transition-colors"
                >
                    <div>
                        <div className="text-[10px] font-bold text-slate-500 uppercase">Bank / UPI Balance</div>
                        <div className="text-base sm:text-lg font-black text-[#0f2942] tabular-nums mt-0.5">{formatBalDrCr(summary.bankBalance)}</div>
                    </div>
                    <Landmark className="w-5 h-5 text-[#0f2942] opacity-85 shrink-0" />
                </button>
            </div>

            {/* Inline Receipt / Payment Entry Drawer */}
            {showVoucherForm && (
                <form onSubmit={handleSaveVoucher} className="no-print erp-form bg-white rounded-md border-2 border-[#0f2942]/30 p-3.5 shadow-sm space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                        <h2 className="text-xs font-black text-[#0f2942] uppercase tracking-wide">
                            Cash / Bank Voucher Entry ({form.voucherType === 'receipt' ? 'Receipt / Money In' : 'Payment / Money Out'})
                        </h2>
                        <div className="flex flex-wrap items-center gap-2">
                            <select
                                value={form.linkedDocId}
                                onChange={(e) => handlePickBill(e.target.value)}
                                className="px-2 py-1 bg-teal-50 border border-teal-300 text-teal-900 rounded font-bold text-[11px]"
                            >
                                <option value="">Settle Against Unpaid Bill (Optional)...</option>
                                {openBills.map((d) => (
                                    <option key={d._id} value={d._id}>
                                        {d.docNo} — {d.partyName} ({formatINR(Number(d.grandTotal) - Number(d.paidAmount || 0))})
                                    </option>
                                ))}
                            </select>
                            <button type="button" onClick={() => setShowVoucherForm(false)} className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5 text-[11px]">Type</label>
                            <select
                                value={form.voucherType}
                                onChange={(e) => setForm((p) => ({ ...p, voucherType: e.target.value }))}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded font-bold bg-white"
                            >
                                <option value="receipt">Receipt (In)</option>
                                <option value="payment">Payment (Out)</option>
                            </select>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5 text-[11px]">Date</label>
                            <input
                                type="date"
                                value={form.date}
                                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded"
                            />
                        </div>
                        <div className="lg:col-span-2">
                            <label className="font-bold text-slate-600 block mb-0.5 text-[11px]">Account Name (Party) *</label>
                            <input
                                list="ledger-parties-list"
                                value={form.partyName}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    const match = customers.find((c) => (c.firmName || '').toLowerCase() === val.toLowerCase());
                                    setForm((p) => ({ ...p, partyName: val, partyCode: match?.partyCode || p.partyCode }));
                                }}
                                placeholder="Customer or Supplier..."
                                className="w-full px-2 py-1.5 border border-slate-300 rounded font-semibold"
                                required
                            />
                            <datalist id="ledger-parties-list">
                                {customers.map((c) => (
                                    <option key={c._id} value={c.firmName} />
                                ))}
                            </datalist>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5 text-[11px]">Mode</label>
                            <select
                                value={form.paymentMode}
                                onChange={(e) => {
                                    const mode = e.target.value;
                                    setForm((p) => ({
                                        ...p,
                                        paymentMode: mode,
                                        accountName: mode === 'Cash' ? 'Cash Account' : 'Bank / UPI Account',
                                    }));
                                }}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded font-semibold bg-white"
                            >
                                <option value="Cash">Cash</option>
                                <option value="Bank Transfer">Bank (NEFT/RTGS)</option>
                                <option value="UPI">UPI</option>
                                <option value="Cheque">Cheque</option>
                            </select>
                        </div>
                        <div>
                            <label className="font-bold text-slate-600 block mb-0.5 text-[11px]">Amount (₹) *</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={form.amount}
                                onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                                placeholder="0.00"
                                className="w-full px-2 py-1.5 border border-slate-300 rounded text-right font-black tabular-nums"
                                required
                            />
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            value={form.chequeNo}
                            onChange={(e) => setForm((p) => ({ ...p, chequeNo: e.target.value }))}
                            placeholder="Chq. No. / UTR No."
                            className="w-full sm:w-44 px-2 py-1.5 border border-slate-300 rounded font-mono"
                        />
                        <input
                            value={form.narration}
                            onChange={(e) => setForm((p) => ({ ...p, narration: e.target.value }))}
                            placeholder="Narration / Remark..."
                            className="flex-1 min-w-[200px] px-2 py-1.5 border border-slate-300 rounded"
                        />
                        <button
                            type="submit"
                            disabled={createVoucher.isPending}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0d9488] hover:bg-[#0f766e] text-white font-bold rounded cursor-pointer"
                        >
                            {createVoucher.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            Save Voucher
                        </button>
                    </div>
                </form>
            )}

            {/* Tabs + Date Range + Search Bar */}
            <div className="no-print bg-white p-2 rounded-md border border-slate-300 space-y-2">
                <div className="flex flex-wrap gap-1 p-0.5 bg-slate-100 rounded border border-slate-200">
                    {tabs.map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setActiveTab(t.id)}
                            className={`px-2.5 py-1.5 rounded text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                                activeTab === t.id ? 'bg-[#0f2942] text-white shadow-2xs' : 'text-slate-700 hover:bg-slate-200'
                            }`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-500" />
                        <span className="font-bold text-slate-600">From</span>
                        <input
                            type="date"
                            value={fromDate}
                            onChange={(e) => setFromDate(e.target.value)}
                            className="px-2 py-1 border border-slate-300 rounded bg-slate-50 text-xs"
                        />
                        <span className="font-bold text-slate-600">To</span>
                        <input
                            type="date"
                            value={toDate}
                            onChange={(e) => setToDate(e.target.value)}
                            className="px-2 py-1 border border-slate-300 rounded bg-slate-50 text-xs"
                        />
                        {(fromDate || toDate) && (
                            <button
                                type="button"
                                onClick={() => { setFromDate(''); setToDate(''); }}
                                className="px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            >
                                Clear Dates
                            </button>
                        )}
                    </div>
                    <div className="relative w-full sm:w-64">
                        <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
                        <input
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Search Account, City, Chq No..."
                            className="w-full pl-8 pr-2.5 py-1 text-xs bg-slate-50 border border-slate-300 rounded"
                        />
                    </div>
                </div>
            </div>

            {isLoading ? (
                <div className="p-10 flex justify-center bg-white rounded-md border border-slate-300">
                    <Loader2 className="w-6 h-6 animate-spin text-[#0d9488]" />
                </div>
            ) : activeTab === 'account_ledger' ? (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
                    <div className="xl:col-span-7 bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-[#4b5563] text-white text-[11px] font-bold uppercase">
                                        <th className="p-2 border-r border-slate-500">Account Name</th>
                                        <th className="p-2 border-r border-slate-500">City</th>
                                        <th className="p-2 border-r border-slate-500 text-right">Opening</th>
                                        <th className="p-2 border-r border-slate-500 text-right">Total Dr</th>
                                        <th className="p-2 border-r border-slate-500 text-right">Total Cr</th>
                                        <th className="p-2 text-right">Closing</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                    {filteredAllAccounts.map((acc) => {
                                        const isSystem = String(acc.key || '').startsWith('SYS-');
                                        return (
                                            <tr
                                                key={acc.key}
                                                onClick={() => setSelectedAccountKey(acc.key)}
                                                className={`cursor-pointer hover:bg-teal-50/70 ${
                                                    selectedAccountKey === acc.key ? 'bg-teal-100/70 font-semibold' : isSystem ? 'bg-slate-50/60' : ''
                                                }`}
                                            >
                                                <td className="p-2 border-r border-slate-100">
                                                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                                        <span>{acc.partyName}</span>
                                                        {isSystem && (
                                                            <span className="px-1.5 py-0 text-[9px] font-bold bg-[#0f2942] text-teal-200 rounded uppercase">SYS</span>
                                                        )}
                                                    </div>
                                                    <div className="text-[10px] text-slate-500">
                                                        {acc.group}{acc.partyCode ? ` • ${acc.partyCode}` : ''}
                                                    </div>
                                                </td>
                                                <td className="p-2 border-r border-slate-100 text-slate-600">{acc.city || '-'}</td>
                                                <td className="p-2 border-r border-slate-100 text-right tabular-nums whitespace-nowrap text-slate-600">
                                                    {formatBalDrCr(acc.openingNet)}
                                                </td>
                                                <td className="p-2 border-r border-slate-100 text-right tabular-nums whitespace-nowrap">
                                                    {acc.totalDebit ? formatINR(acc.totalDebit) : '-'}
                                                </td>
                                                <td className="p-2 border-r border-slate-100 text-right tabular-nums whitespace-nowrap">
                                                    {acc.totalCredit ? formatINR(acc.totalCredit) : '-'}
                                                </td>
                                                <td className="p-2 text-right font-black tabular-nums whitespace-nowrap">
                                                    <span className={acc.netBalance >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                                                        {formatBalDrCr(acc.netBalance)}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {filteredAllAccounts.length === 0 && (
                                        <tr>
                                            <td colSpan={6} className="p-8 text-center text-slate-400">
                                                No matching accounts found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Right Side: Selected Account Statement */}
                    <div className="xl:col-span-5 bg-white rounded-md border border-slate-300 p-3 shadow-2xs">
                        {selectedAccount ? (
                            <div className="space-y-2.5">
                                <div className="border-b border-slate-200 pb-2 flex items-start justify-between gap-2">
                                    <div>
                                        <h3 className="text-sm font-black text-[#0f2942]">{selectedAccount.partyName} — Statement</h3>
                                        <p className="text-[11px] text-slate-500">
                                            {selectedAccount.group}{selectedAccount.city ? ` • ${selectedAccount.city}` : ''}
                                        </p>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <div className="text-[10px] font-bold text-slate-400 uppercase">Closing</div>
                                        <div className={`text-sm font-black tabular-nums ${selectedAccount.netBalance >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                            {formatBalDrCr(selectedAccount.netBalance)}
                                        </div>
                                    </div>
                                </div>

                                {!String(selectedAccount.key || '').startsWith('SYS-') && (
                                    <div className="no-print flex flex-wrap gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => openQuickVoucher({
                                                voucherType: selectedAccount.netBalance >= 0 ? 'receipt' : 'payment',
                                                partyName: selectedAccount.partyName,
                                                partyCode: selectedAccount.partyCode,
                                                amount: Math.abs(selectedAccount.netBalance) > 0 ? Math.abs(selectedAccount.netBalance) : '',
                                            })}
                                            className="px-2.5 py-1 bg-[#0d9488] text-white text-[11px] font-bold rounded cursor-pointer"
                                        >
                                            {selectedAccount.netBalance >= 0 ? '+ Collect Receipt' : '+ Pay Vendor'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => navigate('/billing', {
                                                state: { partyName: selectedAccount.partyName, partyCode: selectedAccount.partyCode },
                                            })}
                                            className="px-2.5 py-1 bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-bold rounded cursor-pointer"
                                        >
                                            + New Sales Bill
                                        </button>
                                    </div>
                                )}

                                {Math.abs(Number(selectedAccount.openingNet || 0)) > 0.01 && (
                                    <div className="p-2 bg-amber-50 border border-amber-200 rounded text-xs flex justify-between font-bold text-amber-900">
                                        <span>Opening Balance</span>
                                        <span className="tabular-nums">{formatBalDrCr(selectedAccount.openingNet)}</span>
                                    </div>
                                )}

                                <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
                                    {(selectedAccount.entries || []).map((en) => (
                                        <div key={en.id} className="p-2 bg-slate-50 border border-slate-200 rounded text-xs flex justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="font-bold text-slate-800 truncate">{en.refNo} • {en.type}</div>
                                                <div className="text-[10px] text-slate-500">
                                                    {new Date(en.date).toLocaleDateString('en-IN')}{en.note ? ` • ${en.note}` : ''}
                                                </div>
                                            </div>
                                            <div className="text-right font-black tabular-nums whitespace-nowrap shrink-0">
                                                {en.debit > 0 ? (
                                                    <span className="text-emerald-700">+{formatINR(en.debit)} DR</span>
                                                ) : (
                                                    <span className="text-rose-700">-{formatINR(en.credit)} CR</span>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                    {(selectedAccount.entries || []).length === 0 && (
                                        <div className="p-6 text-center text-xs text-slate-400">
                                            {String(selectedAccount.key || '').startsWith('SYS-')
                                                ? 'System control account aggregated automatically from all Sales, Purchases, GST & Vouchers.'
                                                : 'No voucher entries inside this date range.'}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="h-52 flex items-center justify-center text-xs text-slate-400 text-center px-4">
                                Click any account row on the left to inspect its full Khata Statement &amp; quick actions.
                            </div>
                        )}
                    </div>
                </div>
            ) : activeTab === 'receivable' ? (
                <div className="bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs">
                    <div className="bg-[#0f2942] text-white px-3 py-2 flex items-center justify-between text-xs">
                        <span className="font-bold uppercase tracking-wide">Receivable Namewise (Sundry Debtors Pending)</span>
                        <span className="font-black text-teal-300 tabular-nums">Total: {formatINR(totalFilteredReceivable)}</span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-[#4b5563] text-white text-[11px] font-bold uppercase">
                                    <th className="p-2.5 border-r border-slate-500">Party Name</th>
                                    <th className="p-2.5 border-r border-slate-500">City</th>
                                    <th className="p-2.5 border-r border-slate-500 text-right">Pending Amount</th>
                                    <th className="no-print p-2.5 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {filteredReceivables.map((r) => (
                                    <tr key={r.key} className="hover:bg-teal-50/50">
                                        <td className="p-2.5 font-bold text-slate-900">
                                            {r.partyName}
                                            {r.partyCode && <span className="ml-1.5 text-[10px] font-mono text-slate-500">({r.partyCode})</span>}
                                        </td>
                                        <td className="p-2.5 text-slate-600">{r.city || '-'}</td>
                                        <td className="p-2.5 text-right font-black text-emerald-700 tabular-nums">{formatINR(r.pendingAmount)}</td>
                                        <td className="no-print p-2.5 text-right whitespace-nowrap">
                                            <div className="inline-flex gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => { setSelectedAccountKey(r.key); setActiveTab('account_ledger'); }}
                                                    className="px-2 py-1 bg-slate-100 border border-slate-300 text-slate-700 rounded text-[11px] font-bold cursor-pointer"
                                                >
                                                    Ledger
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openQuickVoucher({
                                                        voucherType: 'receipt',
                                                        partyName: r.partyName,
                                                        partyCode: r.partyCode,
                                                        amount: r.pendingAmount,
                                                    })}
                                                    className="px-2.5 py-1 bg-[#0d9488] hover:bg-[#0f766e] text-white rounded text-[11px] font-bold cursor-pointer"
                                                >
                                                    Collect Receipt
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {filteredReceivables.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="p-10 text-center text-slate-400">
                                            All customer receivables are settled (₹0.00 pending)!
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                            <tfoot>
                                <tr className="bg-slate-200 font-black text-slate-900 border-t-2 border-slate-400">
                                    <td colSpan={2} className="p-2.5 uppercase">Total Receivable</td>
                                    <td className="p-2.5 text-right text-emerald-800 tabular-nums">{formatINR(totalFilteredReceivable)}</td>
                                    <td className="no-print p-2.5" />
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>
            ) : activeTab === 'payable' ? (
                <div className="bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs">
                    <div className="bg-[#0f2942] text-white px-3 py-2 flex items-center justify-between text-xs">
                        <span className="font-bold uppercase tracking-wide">Payable Namewise (Sundry Creditors Due)</span>
                        <span className="font-black text-rose-300 tabular-nums">Total: {formatINR(totalFilteredPayable)}</span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-[#4b5563] text-white text-[11px] font-bold uppercase">
                                    <th className="p-2.5 border-r border-slate-500">Vendor Name</th>
                                    <th className="p-2.5 border-r border-slate-500">City</th>
                                    <th className="p-2.5 border-r border-slate-500 text-right">Pending Amount</th>
                                    <th className="no-print p-2.5 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {filteredPayables.map((p) => (
                                    <tr key={p.key} className="hover:bg-rose-50/40">
                                        <td className="p-2.5 font-bold text-slate-900">
                                            {p.partyName}
                                            {p.partyCode && <span className="ml-1.5 text-[10px] font-mono text-slate-500">({p.partyCode})</span>}
                                        </td>
                                        <td className="p-2.5 text-slate-600">{p.city || '-'}</td>
                                        <td className="p-2.5 text-right font-black text-rose-700 tabular-nums">{formatINR(p.pendingAmount)}</td>
                                        <td className="no-print p-2.5 text-right whitespace-nowrap">
                                            <div className="inline-flex gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => { setSelectedAccountKey(p.key); setActiveTab('account_ledger'); }}
                                                    className="px-2 py-1 bg-slate-100 border border-slate-300 text-slate-700 rounded text-[11px] font-bold cursor-pointer"
                                                >
                                                    Ledger
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openQuickVoucher({
                                                        voucherType: 'payment',
                                                        partyName: p.partyName,
                                                        partyCode: p.partyCode,
                                                        amount: p.pendingAmount,
                                                    })}
                                                    className="px-2.5 py-1 bg-rose-700 hover:bg-rose-800 text-white rounded text-[11px] font-bold cursor-pointer"
                                                >
                                                    Pay Bill
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {filteredPayables.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="p-10 text-center text-slate-400">
                                            No vendor payables outstanding!
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                            <tfoot>
                                <tr className="bg-slate-200 font-black text-slate-900 border-t-2 border-slate-400">
                                    <td colSpan={2} className="p-2.5 uppercase">Total Payable</td>
                                    <td className="p-2.5 text-right text-rose-800 tabular-nums">{formatINR(totalFilteredPayable)}</td>
                                    <td className="no-print p-2.5" />
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>
            ) : activeTab === 'cash_bank' ? (
                <div className="bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs space-y-0">
                    {/* Account Header Strip */}
                    <div className="bg-[#cfd6de] px-3 py-2 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-3">
                            <div className="flex items-center gap-1.5">
                                <span className="font-bold text-slate-700">Account</span>
                                <select
                                    value={cbAccount}
                                    onChange={(e) => setCbAccount(e.target.value)}
                                    className="px-2 py-1 bg-white border border-slate-400 rounded font-bold text-[#0f2942]"
                                >
                                    <option value="Bank / UPI Account">Bank / UPI Account</option>
                                    <option value="Cash Account">Cash Account</option>
                                </select>
                            </div>
                            <div className="font-bold text-slate-700">
                                Balance:{' '}
                                <span className={`font-black tabular-nums ${cbLiveBalance >= 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
                                    {formatBalDrCr(cbLiveBalance)}
                                </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <span className="font-bold text-slate-700">Receipt/Payment</span>
                                <select
                                    value={cbTypeFilter}
                                    onChange={(e) => setCbTypeFilter(e.target.value)}
                                    className="px-2 py-1 bg-white border border-slate-400 rounded font-bold"
                                >
                                    <option value="all">All Vouchers</option>
                                    <option value="receipt">Receipt Only</option>
                                    <option value="payment">Payment Only</option>
                                </select>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => openQuickVoucher({
                                voucherType: cbTypeFilter === 'payment' ? 'payment' : 'receipt',
                                accountName: cbAccount,
                            })}
                            className="no-print inline-flex items-center gap-1 px-3 py-1 bg-[#0f2942] text-white font-bold rounded cursor-pointer"
                        >
                            <Plus className="w-3.5 h-3.5" /> Add Row
                        </button>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-[#4b5563] text-white text-[11px] font-bold uppercase">
                                    <th className="p-2 border-r border-slate-500">Type</th>
                                    <th className="p-2 border-r border-slate-500">Date</th>
                                    <th className="p-2 border-r border-slate-500">Day</th>
                                    <th className="p-2 border-r border-slate-500">Vou No</th>
                                    <th className="p-2 border-r border-slate-500">Chq. No.</th>
                                    <th className="p-2 border-r border-slate-500">Account Name</th>
                                    <th className="p-2 border-r border-slate-500 text-right">Amount</th>
                                    <th className="no-print p-2 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {cbVouchers.map((v) => (
                                    <tr key={v._id} className="hover:bg-teal-50/40">
                                        <td className="p-2 border-r border-slate-100 whitespace-nowrap">
                                            <span
                                                className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase ${
                                                    v.voucherType === 'receipt' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                                }`}
                                            >
                                                {voucherCodeShort(v)}
                                            </span>
                                        </td>
                                        <td className="p-2 border-r border-slate-100 whitespace-nowrap tabular-nums">
                                            {new Date(v.date).toLocaleDateString('en-IN')}
                                        </td>
                                        <td className="p-2 border-r border-slate-100 text-slate-500 whitespace-nowrap">{dayName(v.date)}</td>
                                        <td className="p-2 border-r border-slate-100 font-bold text-[#0f2942] whitespace-nowrap">
                                            {v.voucherNo}
                                            {v.isAutoGenerated && (
                                                <span className="ml-1 px-1 py-0 bg-slate-200 text-slate-600 rounded text-[9px] font-bold">AUTO</span>
                                            )}
                                        </td>
                                        <td className="p-2 border-r border-slate-100 font-mono text-slate-600">{v.chequeNo || v.referenceNo || '-'}</td>
                                        <td className="p-2 border-r border-slate-100">
                                            <div className="font-semibold text-slate-900">{v.partyName}</div>
                                            {(v.linkedDocNo || v.narration) && (
                                                <div className="text-[10px] text-slate-500">
                                                    {v.linkedDocNo ? `Against ${v.linkedDocNo}` : ''}{v.linkedDocNo && v.narration ? ' • ' : ''}{v.narration || ''}
                                                </div>
                                            )}
                                        </td>
                                        <td className="p-2 border-r border-slate-100 text-right font-black tabular-nums whitespace-nowrap">
                                            <span className={v.voucherType === 'receipt' ? 'text-emerald-700' : 'text-rose-700'}>
                                                {formatINR(v.amount)}
                                            </span>
                                        </td>
                                        <td className="no-print p-2 text-right">
                                            <button
                                                type="button"
                                                title={v.linkedDocNo ? `Delete & revert ${v.linkedDocNo}` : 'Delete voucher'}
                                                onClick={() => handleDeleteVoucher(v)}
                                                className="p-1 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded cursor-pointer"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                {cbVouchers.length === 0 && (
                                    <tr>
                                        <td colSpan={8} className="p-10 text-center text-slate-400">
                                            No entries found in {cbAccount} for selected filters.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                            <tfoot>
                                <tr className="bg-slate-200 font-black border-t-2 border-slate-400">
                                    <td colSpan={6} className="p-2 uppercase text-slate-700">
                                        {cbAccount} Total ({cbVouchers.length} rows)
                                    </td>
                                    <td className="p-2 text-right tabular-nums text-[#0f2942]">{formatINR(cbTotalAmount)}</td>
                                    <td className="no-print p-2" />
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>
            ) : (
                /* Account Master Tab */
                <div className="bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs">
                    <div className="bg-[#cfd6de] px-3 py-2 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-bold text-[#0f2942]">
                            <Users className="w-4 h-4 text-[#0d9488]" />
                            Account Master Directory ({systemAccounts.length} System + {partyLedgers.length} Parties)
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/customers')}
                            className="no-print inline-flex items-center gap-1 px-2.5 py-1 bg-[#0f2942] text-white rounded text-[11px] font-bold cursor-pointer"
                        >
                            Manage Parties &amp; Opening Balances <ExternalLink className="w-3 h-3" />
                        </button>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-[#4b5563] text-white text-[11px] font-bold uppercase">
                                    <th className="p-2.5 border-r border-slate-500">Account Name</th>
                                    <th className="p-2.5 border-r border-slate-500">Group Name</th>
                                    <th className="p-2.5 border-r border-slate-500">City</th>
                                    <th className="p-2.5 border-r border-slate-500 text-right">Opening Balance</th>
                                    <th className="p-2.5 text-right">Current Closing</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {filteredAllAccounts.map((acc) => {
                                    const isSys = String(acc.key || '').startsWith('SYS-');
                                    return (
                                        <tr
                                            key={acc.key}
                                            onClick={() => { setSelectedAccountKey(acc.key); setActiveTab('account_ledger'); }}
                                            className="cursor-pointer hover:bg-teal-50/60"
                                        >
                                            <td className="p-2.5 border-r border-slate-100 font-bold text-slate-900">
                                                {acc.partyName}
                                                {acc.partyCode && <span className="ml-1.5 text-[10px] font-mono text-slate-500">({acc.partyCode})</span>}
                                                {isSys && <span className="ml-1.5 px-1.5 py-0 bg-[#0f2942] text-teal-200 rounded text-[9px] font-bold uppercase">System</span>}
                                            </td>
                                            <td className="p-2.5 border-r border-slate-100 text-slate-700">{acc.group}</td>
                                            <td className="p-2.5 border-r border-slate-100 text-slate-600">{acc.city || '-'}</td>
                                            <td className="p-2.5 border-r border-slate-100 text-right tabular-nums text-slate-700">
                                                {formatBalDrCr(acc.openingNet)}
                                            </td>
                                            <td className="p-2.5 text-right font-black tabular-nums">
                                                <span className={acc.netBalance >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                                                    {formatBalDrCr(acc.netBalance)}
                                                </span>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
