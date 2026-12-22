import { useState, useMemo } from 'react';
import { FileSpreadsheet, Download, DatabaseBackup, Printer, Loader2, ShieldCheck } from 'lucide-react';
import { useBillingDocs } from '../hooks/useAccountingData';
import api from '../services/api/apiClient';
import { useFeedback } from '../context/FeedbackContext';

const formatINR = (n) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const sumDocs = (arr) =>
    arr.reduce(
        (acc, d) => ({
            taxable: acc.taxable + Number(d.subtotal || 0),
            cgst: acc.cgst + Number(d.cgstTotal || 0),
            sgst: acc.sgst + Number(d.sgstTotal || 0),
            igst: acc.igst + Number(d.igstTotal || 0),
            total: acc.total + Number(d.grandTotal || 0),
        }),
        { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 }
    );

const subTax = (a, b) => ({
    taxable: Number((a.taxable - b.taxable).toFixed(2)),
    cgst: Number((a.cgst - b.cgst).toFixed(2)),
    sgst: Number((a.sgst - b.sgst).toFixed(2)),
    igst: Number((a.igst - b.igst).toFixed(2)),
    total: Number((a.total - b.total).toFixed(2)),
});

const DOC_LABEL = {
    sales_invoice: 'Sales Inv',
    sales_return: 'Sales Return (-)',
    credit_note: 'Credit Note (-)',
    purchase_bill: 'Purchase Bill',
    debit_note: 'Debit Note (-)',
};

export default function GstBackupModule() {
    const { data: allDocs = [], isLoading } = useBillingDocs('all');
    const { showToast } = useFeedback();
    const [activeTab, setActiveTab] = useState('gstr1'); // 'gstr1' | 'gstr2'
    const [backingUp, setBackingUp] = useState(false);

    const active = useMemo(() => allDocs.filter((d) => d.status !== 'Cancelled'), [allDocs]);

    const gstr1Sales = useMemo(() => active.filter((d) => d.docType === 'sales_invoice'), [active]);
    const gstr1Less = useMemo(
        () => active.filter((d) => d.docType === 'sales_return' || d.docType === 'credit_note'),
        [active]
    );
    const gstr1Rows = useMemo(
        () => [...gstr1Sales, ...gstr1Less].sort((a, b) => new Date(b.date) - new Date(a.date)),
        [gstr1Sales, gstr1Less]
    );

    const gstr2Purchases = useMemo(() => active.filter((d) => d.docType === 'purchase_bill'), [active]);
    const gstr2Less = useMemo(() => active.filter((d) => d.docType === 'debit_note'), [active]);
    const gstr2Rows = useMemo(
        () => [...gstr2Purchases, ...gstr2Less].sort((a, b) => new Date(b.date) - new Date(a.date)),
        [gstr2Purchases, gstr2Less]
    );

    const gstSummary = useMemo(() => {
        const salesGross = sumDocs(gstr1Sales);
        const salesRet = sumDocs(gstr1Less);
        const netOut = subTax(salesGross, salesRet);

        const purGross = sumDocs(gstr2Purchases);
        const purRet = sumDocs(gstr2Less);
        const netIn = subTax(purGross, purRet);

        const outputGst = Number((netOut.cgst + netOut.sgst + netOut.igst).toFixed(2));
        const inputGst = Number((netIn.cgst + netIn.sgst + netIn.igst).toFixed(2));

        return {
            salesGross,
            salesRet,
            netOut,
            purGross,
            purRet,
            netIn,
            outputGst,
            inputGst,
            netPayable: Number((outputGst - inputGst).toFixed(2)),
        };
    }, [gstr1Sales, gstr1Less, gstr2Purchases, gstr2Less]);

    const handleDownloadBackup = async () => {
        setBackingUp(true);
        try {
            const snapshot = await api.get('/backup');
            const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `rudra-erp-backup-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
            showToast('Full ERP JSON Backup downloaded (incl. Process, Stock Ledger & Voucher Setup)!', 'success');
        } catch (err) {
            showToast(err.message || 'Backup export failed', 'error');
        } finally {
            setBackingUp(false);
        }
    };

    const handleExportCsv = () => {
        const rows = activeTab === 'gstr1' ? gstr1Rows : gstr2Rows;
        const header = ['Doc Type', 'Doc No', 'Date', 'Party Name', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Grand Total'];
        const csvLines = [
            header.join(','),
            ...rows.map((d) => {
                const sign = ['sales_return', 'credit_note', 'debit_note'].includes(d.docType) ? -1 : 1;
                return [
                    `"${DOC_LABEL[d.docType] || d.docType}"`,
                    d.docNo,
                    new Date(d.date).toISOString().slice(0, 10),
                    `"${(d.partyName || '').replace(/"/g, '""')}"`,
                    d.partyGstin || '',
                    Number(d.subtotal || 0) * sign,
                    Number(d.cgstTotal || 0) * sign,
                    Number(d.sgstTotal || 0) * sign,
                    Number(d.igstTotal || 0) * sign,
                    Number(d.grandTotal || 0) * sign,
                ].join(',');
            }),
        ];
        const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rudra-${activeTab}-net-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(`${activeTab.toUpperCase()} Net CSV exported!`, 'success');
    };

    const activeRows = activeTab === 'gstr1' ? gstr1Rows : gstr2Rows;
    const activeNet = activeTab === 'gstr1' ? gstSummary.netOut : gstSummary.netIn;

    return (
        <div className="space-y-3.5 w-full min-w-0 pb-10">
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3 border-b border-slate-300">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-[#0f2942] text-teal-300 rounded-md shrink-0">
                        <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900">Net GST Filing (GSTR-1 / GSTR-2) &amp; Data Backup</h1>
                        <p className="text-xs text-slate-500">
                            Net Sales − (Sales Return + Credit Note) • Net Purchase − Debit Note • One-Click Full ERP Backup
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs font-bold rounded-md cursor-pointer"
                    >
                        <Printer className="w-3.5 h-3.5" /> Print
                    </button>
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-bold rounded-md cursor-pointer"
                    >
                        <Download className="w-3.5 h-3.5 text-[#0d9488]" /> Export {activeTab.toUpperCase()} CSV
                    </button>
                    <button
                        type="button"
                        disabled={backingUp}
                        onClick={handleDownloadBackup}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-xs font-bold rounded-md shadow-2xs cursor-pointer"
                    >
                        {backingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <DatabaseBackup className="w-3.5 h-3.5 text-teal-300" />}
                        One-Click Full Backup (JSON)
                    </button>
                </div>
            </div>

            {/* Backup Coverage Info */}
            <div className="no-print px-3 py-2 bg-teal-50/70 border border-teal-200 rounded-md text-[11px] text-teal-950 flex flex-wrap items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0d9488] shrink-0" />
                <span>
                    <strong>Full JSON Backup includes:</strong> Customers, Orders, Inventory, BOMs, Processes,{' '}
                    <code>processSequences</code>, Assembling, Commercial Docs, Ledger Vouchers,{' '}
                    <code>stockLedger</code> &amp; <code>voucherSetup</code>.
                </span>
            </div>

            {/* GST KPIs */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs space-y-1">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Net GSTR-1 Output GST</div>
                    <div className="text-lg font-black text-[#0f2942] tabular-nums">{formatINR(gstSummary.outputGst)}</div>
                    <div className="text-[11px] text-slate-600 tabular-nums">
                        Sales: {formatINR(gstSummary.salesGross.cgst + gstSummary.salesGross.sgst + gstSummary.salesGross.igst)}{' '}
                        <span className="text-rose-700">
                            − Ret/CN: {formatINR(gstSummary.salesRet.cgst + gstSummary.salesRet.sgst + gstSummary.salesRet.igst)}
                        </span>
                    </div>
                    <div className="text-[10px] text-slate-500">Net Taxable Sales: {formatINR(gstSummary.netOut.taxable)}</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs space-y-1">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Net GSTR-2 Input ITC</div>
                    <div className="text-lg font-black text-[#0d9488] tabular-nums">{formatINR(gstSummary.inputGst)}</div>
                    <div className="text-[11px] text-slate-600 tabular-nums">
                        Purchase: {formatINR(gstSummary.purGross.cgst + gstSummary.purGross.sgst + gstSummary.purGross.igst)}{' '}
                        <span className="text-rose-700">
                            − DN: {formatINR(gstSummary.purRet.cgst + gstSummary.purRet.sgst + gstSummary.purRet.igst)}
                        </span>
                    </div>
                    <div className="text-[10px] text-slate-500">Net Taxable Purchase: {formatINR(gstSummary.netIn.taxable)}</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs space-y-1">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Net GST Liability / ITC Credit</div>
                    <div className={`text-lg font-black tabular-nums ${gstSummary.netPayable >= 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {formatINR(Math.abs(gstSummary.netPayable))} {gstSummary.netPayable >= 0 ? 'Payable' : 'ITC Credit'}
                    </div>
                    <div className="text-[11px] text-slate-600 tabular-nums">
                        CGST {formatINR(gstSummary.netOut.cgst - gstSummary.netIn.cgst)} • SGST {formatINR(gstSummary.netOut.sgst - gstSummary.netIn.sgst)} • IGST {formatINR(gstSummary.netOut.igst - gstSummary.netIn.igst)}
                    </div>
                    <div className="text-[10px] text-slate-500">Net Output GST minus Net Input ITC</div>
                </div>
            </div>

            {/* Switcher */}
            <div className="no-print bg-white p-2 rounded-md border border-slate-300 flex flex-wrap gap-1.5">
                <button
                    type="button"
                    onClick={() => setActiveTab('gstr1')}
                    className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                        activeTab === 'gstr1' ? 'bg-[#0f2942] text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                >
                    GSTR-1 Net Outward ({gstr1Sales.length} Inv / {gstr1Less.length} Ret &amp; CN)
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('gstr2')}
                    className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                        activeTab === 'gstr2' ? 'bg-[#0f2942] text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                >
                    GSTR-2 Net Inward ({gstr2Purchases.length} Pur / {gstr2Less.length} DN)
                </button>
            </div>

            {/* GST Table */}
            <div className="bg-white rounded-md border border-slate-300 overflow-hidden shadow-2xs">
                {isLoading ? (
                    <div className="p-10 flex justify-center">
                        <Loader2 className="w-6 h-6 animate-spin text-[#0d9488]" />
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-[#4b5563] text-white text-[11px] font-bold uppercase">
                                    <th className="p-2.5 border-r border-slate-500">Doc Type</th>
                                    <th className="p-2.5 border-r border-slate-500">Doc No. &amp; Date</th>
                                    <th className="p-2.5 border-r border-slate-500">Party &amp; GSTIN</th>
                                    <th className="p-2.5 border-r border-slate-500 text-right">Taxable</th>
                                    <th className="p-2.5 border-r border-slate-500 text-right">CGST</th>
                                    <th className="p-2.5 border-r border-slate-500 text-right">SGST</th>
                                    <th className="p-2.5 border-r border-slate-500 text-right">IGST</th>
                                    <th className="p-2.5 text-right">Grand Total</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {activeRows.map((d) => {
                                    const isDeduction = ['sales_return', 'credit_note', 'debit_note'].includes(d.docType);
                                    const prefix = isDeduction ? '−' : '';
                                    return (
                                        <tr key={d._id} className={isDeduction ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50'}>
                                            <td className="p-2.5 border-r border-slate-100 whitespace-nowrap">
                                                <span
                                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                                        isDeduction ? 'bg-rose-100 text-rose-800' : 'bg-teal-100 text-teal-900'
                                                    }`}
                                                >
                                                    {DOC_LABEL[d.docType] || d.docType}
                                                </span>
                                            </td>
                                            <td className="p-2.5 border-r border-slate-100 whitespace-nowrap">
                                                <div className="font-bold text-[#0f2942]">{d.docNo}</div>
                                                <div className="text-[10px] text-slate-500">{new Date(d.date).toLocaleDateString('en-IN')}</div>
                                            </td>
                                            <td className="p-2.5 border-r border-slate-100">
                                                <div className="font-semibold text-slate-900">{d.partyName}</div>
                                                <div className="text-[10px] font-mono text-slate-500">{d.partyGstin || 'Unregistered / B2C'}</div>
                                            </td>
                                            <td className={`p-2.5 border-r border-slate-100 text-right tabular-nums ${isDeduction ? 'text-rose-700' : ''}`}>
                                                {prefix}{formatINR(d.subtotal)}
                                            </td>
                                            <td className={`p-2.5 border-r border-slate-100 text-right tabular-nums ${isDeduction ? 'text-rose-700' : ''}`}>
                                                {prefix}{formatINR(d.cgstTotal)}
                                            </td>
                                            <td className={`p-2.5 border-r border-slate-100 text-right tabular-nums ${isDeduction ? 'text-rose-700' : ''}`}>
                                                {prefix}{formatINR(d.sgstTotal)}
                                            </td>
                                            <td className={`p-2.5 border-r border-slate-100 text-right tabular-nums ${isDeduction ? 'text-rose-700' : ''}`}>
                                                {prefix}{formatINR(d.igstTotal)}
                                            </td>
                                            <td className={`p-2.5 text-right font-black tabular-nums ${isDeduction ? 'text-rose-700' : ''}`}>
                                                {prefix}{formatINR(d.grandTotal)}
                                            </td>
                                        </tr>
                                    );
                                })}
                                {activeRows.length === 0 && (
                                    <tr>
                                        <td colSpan={8} className="p-10 text-center text-slate-400">
                                            No {activeTab.toUpperCase()} documents recorded yet.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                            <tfoot>
                                <tr className="bg-slate-200 font-black border-t-2 border-slate-400 text-slate-900">
                                    <td colSpan={3} className="p-2.5 uppercase">
                                        Net {activeTab.toUpperCase()} Total ({activeRows.length} vouchers)
                                    </td>
                                    <td className="p-2.5 text-right tabular-nums">{formatINR(activeNet.taxable)}</td>
                                    <td className="p-2.5 text-right tabular-nums">{formatINR(activeNet.cgst)}</td>
                                    <td className="p-2.5 text-right tabular-nums">{formatINR(activeNet.sgst)}</td>
                                    <td className="p-2.5 text-right tabular-nums">{formatINR(activeNet.igst)}</td>
                                    <td className="p-2.5 text-right tabular-nums text-[#0f2942]">{formatINR(activeNet.total)}</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
