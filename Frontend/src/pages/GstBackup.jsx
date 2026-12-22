import { useState, useMemo } from 'react';
import { FileSpreadsheet, Download, DatabaseBackup, Printer, Loader2 } from 'lucide-react';
import { useBillingDocs } from '../hooks/useAccountingData';
import api from '../services/api/apiClient';
import { useFeedback } from '../context/FeedbackContext';

const formatINR = (n) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function GstBackupModule() {
    const { data: allDocs = [], isLoading } = useBillingDocs('all');
    const { showToast } = useFeedback();
    const [activeTab, setActiveTab] = useState('gstr1'); // 'gstr1' | 'gstr2'
    const [backingUp, setBackingUp] = useState(false);

    const gstr1Docs = useMemo(
        () => allDocs.filter((d) => d.docType === 'sales_invoice' && d.status !== 'Cancelled'),
        [allDocs]
    );
    const gstr2Docs = useMemo(
        () => allDocs.filter((d) => d.docType === 'purchase_bill' && d.status !== 'Cancelled'),
        [allDocs]
    );

    const gstSummary = useMemo(() => {
        const sumTax = (arr) =>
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
        const out = sumTax(gstr1Docs);
        const inp = sumTax(gstr2Docs);
        const outputGst = out.cgst + out.sgst + out.igst;
        const inputGst = inp.cgst + inp.sgst + inp.igst;
        return { out, inp, outputGst, inputGst, netPayable: outputGst - inputGst };
    }, [gstr1Docs, gstr2Docs]);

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
            showToast('Full ERP JSON Backup downloaded!', 'success');
        } catch (err) {
            showToast(err.message || 'Backup export failed', 'error');
        } finally {
            setBackingUp(false);
        }
    };

    const handleExportCsv = () => {
        const rows = activeTab === 'gstr1' ? gstr1Docs : gstr2Docs;
        const header = ['Doc No', 'Date', 'Party Name', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Grand Total'];
        const csvLines = [
            header.join(','),
            ...rows.map((d) =>
                [
                    d.docNo,
                    new Date(d.date).toISOString().slice(0, 10),
                    `"${(d.partyName || '').replace(/"/g, '""')}"`,
                    d.partyGstin || '',
                    d.subtotal || 0,
                    d.cgstTotal || 0,
                    d.sgstTotal || 0,
                    d.igstTotal || 0,
                    d.grandTotal || 0,
                ].join(',')
            ),
        ];
        const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rudra-${activeTab}-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(`${activeTab.toUpperCase()} CSV exported!`, 'success');
    };

    const activeRows = activeTab === 'gstr1' ? gstr1Docs : gstr2Docs;

    return (
        <div className="space-y-3.5 w-full min-w-0 pb-10">
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3 border-b border-slate-300">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-[#0f2942] text-teal-300 rounded-md shrink-0">
                        <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900">GST Summary (GSTR-1 / GSTR-2) &amp; Data Backup</h1>
                        <p className="text-xs sm:text-sm text-slate-500">
                            Outward Sales GST, Inward Purchase ITC, CSV Filing Export &amp; One-Click Full ERP Backup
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

            {/* GST KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">GSTR-1 Output GST (Sales)</div>
                    <div className="text-lg font-black text-[#0f2942] tabular-nums mt-0.5">{formatINR(gstSummary.outputGst)}</div>
                    <div className="text-[11px] text-slate-500">Taxable Sales: {formatINR(gstSummary.out.taxable)}</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">GSTR-2 Input ITC (Purchase)</div>
                    <div className="text-lg font-black text-[#0d9488] tabular-nums mt-0.5">{formatINR(gstSummary.inputGst)}</div>
                    <div className="text-[11px] text-slate-500">Taxable Purchases: {formatINR(gstSummary.inp.taxable)}</div>
                </div>
                <div className="bg-white p-3 rounded-md border border-slate-300 shadow-2xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Net GST Liability / Credit</div>
                    <div className={`text-lg font-black tabular-nums mt-0.5 ${gstSummary.netPayable >= 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {formatINR(Math.abs(gstSummary.netPayable))} {gstSummary.netPayable >= 0 ? 'Payable' : 'ITC Credit'}
                    </div>
                    <div className="text-[11px] text-slate-500">Output GST minus Input ITC</div>
                </div>
            </div>

            {/* Switcher */}
            <div className="no-print bg-white p-2 rounded-md border border-slate-300 flex gap-1.5">
                <button
                    type="button"
                    onClick={() => setActiveTab('gstr1')}
                    className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                        activeTab === 'gstr1' ? 'bg-[#0f2942] text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                >
                    GSTR-1 Outward Sales ({gstr1Docs.length})
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('gstr2')}
                    className={`px-3 py-1.5 rounded text-xs font-bold cursor-pointer ${
                        activeTab === 'gstr2' ? 'bg-[#0f2942] text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                >
                    GSTR-2 Inward Purchases ({gstr2Docs.length})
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
                                <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700 uppercase">
                                    <th className="p-3">Doc No. &amp; Date</th>
                                    <th className="p-3">Party &amp; GSTIN</th>
                                    <th className="p-3 text-right">Taxable</th>
                                    <th className="p-3 text-right">CGST</th>
                                    <th className="p-3 text-right">SGST</th>
                                    <th className="p-3 text-right">IGST</th>
                                    <th className="p-3 text-right">Grand Total</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {activeRows.map((d) => (
                                    <tr key={d._id} className="hover:bg-slate-50">
                                        <td className="p-3 whitespace-nowrap">
                                            <div className="font-bold text-[#0f2942]">{d.docNo}</div>
                                            <div className="text-[11px] text-slate-500">{new Date(d.date).toLocaleDateString('en-IN')}</div>
                                        </td>
                                        <td className="p-3">
                                            <div className="font-semibold text-slate-900">{d.partyName}</div>
                                            <div className="text-[10px] font-mono text-slate-500">{d.partyGstin || 'Unregistered / B2C'}</div>
                                        </td>
                                        <td className="p-3 text-right tabular-nums">{formatINR(d.subtotal)}</td>
                                        <td className="p-3 text-right tabular-nums">{formatINR(d.cgstTotal)}</td>
                                        <td className="p-3 text-right tabular-nums">{formatINR(d.sgstTotal)}</td>
                                        <td className="p-3 text-right tabular-nums">{formatINR(d.igstTotal)}</td>
                                        <td className="p-3 text-right font-black tabular-nums">{formatINR(d.grandTotal)}</td>
                                    </tr>
                                ))}
                                {activeRows.length === 0 && (
                                    <tr>
                                        <td colSpan={7} className="p-10 text-center text-slate-400">
                                            No {activeTab.toUpperCase()} documents recorded yet.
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
