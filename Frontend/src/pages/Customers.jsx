import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, Edit2, Trash2, ArrowLeft, Building2, Check, X, Loader2, Printer, Tag, Phone, Mail, MapPin, BookOpen, FileText } from 'lucide-react';
import { PermissionGuard } from '../components/auth/PermissionGuard';
import { ACTIONS } from '../context/AuthContext';
import { useCustomerList, useCreateCustomer, useUpdateCustomer, useDeleteCustomer } from '../hooks/useCustomerData';
import { generatePartyCode } from '../utils/partyCode';
import { useLedgerData } from '../hooks/useAccountingData';
import { useFeedback } from '../context/FeedbackContext';

export default function CustomerModule() {
    const [view, setView] = useState('list');
    const [selectedCustomer, setSelectedCustomer] = useState(null);

    const handleNavigate = (newView, customer = null) => {
        setSelectedCustomer(customer);
        setView(newView);
    };

    return (
        <div className="w-full">
            {view === 'list' && <CustomerList onNavigate={handleNavigate} />}
            {view === 'detail' && <CustomerDetail customer={selectedCustomer} onNavigate={handleNavigate} />}
            {view === 'form' && <CustomerForm customer={selectedCustomer} onNavigate={handleNavigate} />}
        </div>
    );
}

// ==========================================
// 1. LIST VIEW
// ==========================================
function CustomerList({ onNavigate }) {
    const [searchTerm, setSearchTerm] = useState('');
    const { data: customers, isLoading, isError } = useCustomerList();

    const filteredCustomers = (customers || []).filter(c => {
        // Exclude process/job-work vendors (buffing, cutting, plating, sundry_creditors, etc.)
        const grp = (c.group || 'sundry_debtors').toLowerCase().trim();
        if (grp !== 'sundry_debtors') return false;

        const term = searchTerm.toLowerCase();
        return (
            c.partyCode?.toLowerCase().includes(term) ||
            c.firmName?.toLowerCase().includes(term) ||
            c.brandName?.toLowerCase().includes(term) ||
            c.personalName?.toLowerCase().includes(term) ||
            c.mobileNo?.includes(term)
        );
    });

    return (
        <div className="space-y-3.5 w-full max-w-full min-w-0">
            <div className="no-print flex flex-col sm:flex-row justify-between sm:items-center gap-3 pb-3 border-b border-slate-300">
                <div>
                    <h1 className="text-lg sm:text-xl font-bold text-slate-900">Customers (Party Master)</h1>
                    <p className="text-xs sm:text-sm text-slate-500">
                        Code-Based Customer Master <span className="text-slate-400 ml-1">{filteredCustomers.length} active</span>
                    </p>
                </div>
                <div className="no-print flex items-center gap-2 self-start sm:self-auto">
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="flex items-center justify-center gap-2 px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs sm:text-sm font-semibold rounded-md hover:bg-slate-50 transition-colors"
                    >
                        <Printer className="w-4 h-4 text-slate-500" /> Print List
                    </button>
                    <PermissionGuard module="customer" action={ACTIONS.ADD}>
                        <button
                            onClick={() => onNavigate('form')}
                            className="flex items-center justify-center gap-2 px-3.5 py-1.5 bg-blue-600 text-white text-xs sm:text-sm font-semibold rounded-md hover:bg-blue-700 transition-colors"
                        >
                            <Plus className="w-4 h-4" /> New Customer
                        </button>
                    </PermissionGuard>
                </div>
            </div>

            <div className="no-print flex flex-wrap justify-between items-center gap-3 bg-white p-2.5 rounded-md shadow-2xs border border-slate-300 w-full">
                <div className="flex items-center gap-3 flex-1 w-full">
                    <div className="relative w-full sm:w-96 lg:max-w-md">
                        <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                        <input
                            type="text"
                            placeholder="Search Party Code, Firm, Brand, Mobile..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-blue-500"
                        />
                    </div>
                </div>
                <span className="text-xs font-semibold text-slate-500 px-2">
                    Showing <strong className="text-slate-800">{filteredCustomers.length}</strong> parties
                </span>
            </div>

            {isLoading && (
                <div className="flex justify-center items-center py-12">
                    <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
                </div>
            )}

            {isError && (
                <div className="p-6 text-center text-red-500 font-medium bg-red-50 rounded-md">
                    Failed to load customers. Make sure the backend is running.
                </div>
            )}

            {!isLoading && !isError && (
                <div className="no-print grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-1">
                    {filteredCustomers.map(customer => (
                        <div
                            key={customer._id}
                            onClick={() => onNavigate('detail', customer)}
                            className="group bg-white p-4 rounded-xl shadow-xs border border-slate-200/80 hover:border-indigo-400 hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col justify-between"
                        >
                            <div>
                                <div className="flex items-center justify-between gap-2 mb-2.5">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100/60 flex items-center justify-center shrink-0 text-indigo-600">
                                            <Building2 className="w-4 h-4" />
                                        </div>
                                        <h3 className="font-bold text-slate-800 text-sm truncate group-hover:text-indigo-600 transition-colors">
                                            {customer.firmName || customer.personalName || 'Unnamed Customer'}
                                        </h3>
                                    </div>
                                    {customer.partyCode && (
                                        <span className="px-2 py-0.5 bg-indigo-50 border border-indigo-200/60 text-indigo-700 text-[11px] font-bold rounded-md shrink-0">
                                            {customer.partyCode}
                                        </span>
                                    )}
                                </div>

                                <div className="space-y-1 pl-10 text-xs text-slate-500">
                                    {customer.brandName && (
                                        <p className="font-medium text-slate-700 truncate flex items-center gap-1.5">
                                            <Tag className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            <span>Brand: <span className="font-semibold text-slate-800">{customer.brandName}</span></span>
                                        </p>
                                    )}
                                    {customer.mobileNo && (
                                        <p className="truncate text-slate-500 flex items-center gap-1.5">
                                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            <span>{customer.mobileNo}</span>
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-100 text-xs">
                                <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full uppercase tracking-wider ${
                                    customer.status?.toLowerCase() === 'inactive'
                                        ? 'bg-slate-100 text-slate-500'
                                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                                }`}>
                                    {customer.status || 'Active'}
                                </span>
                                {customer.group && (
                                    <span className="text-[11px] font-medium text-slate-400 capitalize">
                                        {customer.group.replace('_', ' ')}
                                    </span>
                                )}
                            </div>
                        </div>
                    ))}

                    {filteredCustomers.length === 0 && !isLoading && (
                        <div className="col-span-full text-center py-12 text-slate-400 bg-white rounded-xl border border-slate-200">
                            No customers found. Create your first customer to get started.
                        </div>
                    )}
                </div>
            )}

            {/* Print-Only Customer Directory */}
            <div className="print-only p-4">
                <div className="flex justify-between items-start border-b-2 border-slate-800 pb-3 mb-4">
                    <div>
                        <h1 className="text-xl font-black text-slate-900">Rudra Enterprise — Customer Directory</h1>
                        <p className="text-xs text-slate-600">Printed on {new Date().toLocaleString('en-IN')}</p>
                    </div>
                    <div className="text-xs font-bold text-slate-800">Total Customers: {filteredCustomers.length}</div>
                </div>
                <table className="w-full text-left border-collapse text-xs">
                    <thead>
                        <tr className="bg-slate-100 font-bold uppercase text-slate-700">
                            <th className="p-2 border border-slate-300">#</th>
                            <th className="p-2 border border-slate-300">Party Code</th>
                            <th className="p-2 border border-slate-300">Firm / Customer Name</th>
                            <th className="p-2 border border-slate-300">Brand</th>
                            <th className="p-2 border border-slate-300">Mobile No.</th>
                            <th className="p-2 border border-slate-300">City / State</th>
                            <th className="p-2 border border-slate-300">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredCustomers.map((c, idx) => (
                            <tr key={c._id || idx}>
                                <td className="p-2 border border-slate-300">{idx + 1}</td>
                                <td className="p-2 border border-slate-300 font-bold">{c.partyCode || '-'}</td>
                                <td className="p-2 border border-slate-300 font-semibold">{c.firmName || c.personalName || '-'}</td>
                                <td className="p-2 border border-slate-300">{c.brandName || '-'}</td>
                                <td className="p-2 border border-slate-300">{c.mobileNo || '-'}</td>
                                <td className="p-2 border border-slate-300">{c.city || c.state || '-'}</td>
                                <td className="p-2 border border-slate-300">{c.status || 'Active'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ==========================================
// 2. DETAIL VIEW
// ==========================================
function CustomerDetail({ customer, onNavigate }) {
    const navigate = useNavigate();
    const deleteCustomer = useDeleteCustomer();
    const { data: ledgerData } = useLedgerData();
    const { showConfirm, showToast } = useFeedback();

    if (!customer) return null;

    const matchedLedger = (ledgerData?.partyLedgers || []).find((p) => {
        if (customer.partyCode && p.partyCode && p.partyCode.toUpperCase() === customer.partyCode.toUpperCase()) return true;
        return (p.partyName || '').toLowerCase() === (customer.firmName || customer.personalName || '').toLowerCase();
    });
    const openingBal = Number(customer.openingBalance || 0);
    const openingType = (customer.balanceType || 'Debit').toLowerCase() === 'credit' ? 'CR' : 'DR';
    const closingBal = Number(matchedLedger?.netBalance ?? (openingType === 'CR' ? -openingBal : openingBal));

    const handleDelete = async () => {
        const isConfirmed = await showConfirm({
            title: 'Delete Customer',
            message: `Are you sure you want to delete "${customer.firmName}"?`,
            type: 'danger',
            confirmText: 'Delete'
        });

        if (!isConfirmed) return;
        try {
            await deleteCustomer.mutateAsync(customer._id);
            showToast('Customer deleted successfully', 'success');
            onNavigate('list');
        } catch (err) {
            showToast('Failed to delete customer: ' + err.message, 'error');
        }
    };

    return (
        <div className="space-y-3.5 max-w-5xl mx-auto w-full min-w-0">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-white px-3.5 py-2.5 rounded-md border border-slate-300 shadow-2xs">
                <div className="flex items-center gap-2 text-sm min-w-0 flex-wrap">
                    <button onClick={() => onNavigate('list')} className="text-slate-400 hover:text-slate-600 transition-colors shrink-0">
                        <ArrowLeft className="w-4 h-4" />
                    </button>
                    <span className="text-slate-400 cursor-pointer shrink-0" onClick={() => onNavigate('list')}>Customers</span>
                    <span className="text-slate-300">›</span>
                    <span className="font-semibold text-slate-800 truncate">{customer.firmName}</span>
                    {customer.partyCode && (
                        <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 text-xs font-bold rounded uppercase shrink-0">
                            {customer.partyCode}
                        </span>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => navigate('/billing', { state: { partyName: customer.firmName || customer.personalName, partyCode: customer.partyCode || '' } })}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0f2942] hover:bg-[#173a5c] text-white text-sm font-medium rounded-sm cursor-pointer"
                    >
                        <FileText className="w-3.5 h-3.5 text-teal-300" /> New Sales Bill
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate('/ledger')}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-50 hover:bg-teal-100 border border-teal-300 text-teal-900 text-sm font-medium rounded-sm cursor-pointer"
                    >
                        <BookOpen className="w-3.5 h-3.5" /> Open Khata
                    </button>
                    <span className="px-3 py-1.5 bg-slate-800 text-white text-xs font-bold rounded-sm uppercase tracking-wide">
                        {customer.status || 'Active'}
                    </span>
                    <PermissionGuard module="customer" action={ACTIONS.EDIT}>
                        <button onClick={() => onNavigate('form', customer)} className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 text-white text-sm font-medium rounded-sm hover:bg-slate-700">
                            <Edit2 className="w-3.5 h-3.5" /> Edit
                        </button>
                    </PermissionGuard>
                    <PermissionGuard module="customer" action={ACTIONS.DELETE}>
                        <button
                            onClick={handleDelete}
                            disabled={deleteCustomer.isPending}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 text-white text-sm font-medium rounded-sm hover:bg-red-700 disabled:opacity-50"
                        >
                            <Trash2 className="w-3.5 h-3.5" /> {deleteCustomer.isPending ? 'Deleting...' : 'Delete'}
                        </button>
                    </PermissionGuard>
                </div>
            </div>

            {/* Live Khata Balance Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white px-4 py-3 rounded-sm border border-slate-300 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 uppercase">Opening Balance</span>
                    <span className="text-sm font-black text-slate-800 tabular-nums">
                        ₹{openingBal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {openingType}
                    </span>
                </div>
                <div className="bg-white px-4 py-3 rounded-sm border border-slate-300 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 uppercase">Live Closing Balance</span>
                    <span className={`text-sm font-black tabular-nums ${closingBal >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        ₹{Math.abs(closingBal).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {closingBal >= 0 ? 'DR (Receivable)' : 'CR (Payable)'}
                    </span>
                </div>
            </div>

            <div className="bg-white rounded-sm border border-slate-200">
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50">
                    <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Customer Info</h2>
                </div>
                <div className="p-6">
                    <div className="max-w-xl flex flex-col">
                        <InfoRow label="Party Code" value={customer.partyCode} />
                        <InfoRow label="Firm Name" value={customer.firmName} />
                        <InfoRow label="Brand Name" value={customer.brandName} />
                        <InfoRow label="Default Box" value={customer.defaultBox} />
                        <InfoRow label="Personal Name" value={customer.personalName} />
                        <InfoRow label="Mobile" value={customer.mobileNo} icon={<Phone className="w-3.5 h-3.5 text-slate-400" />} />
                        <InfoRow label="Email" value={customer.email} icon={<Mail className="w-3.5 h-3.5 text-slate-400" />} />
                        <InfoRow label="GST No." value={customer.gstNo} />
                        <InfoRow label="Address" value={`${customer.address || ''}, ${customer.city || ''}, ${customer.state || ''}`} icon={<MapPin className="w-3.5 h-3.5 text-slate-400" />} />
                        <InfoRow label="Group" value={customer.group?.replace('_', ' ').toUpperCase()} />
                    </div>
                </div>
            </div>
        </div>
    );
}

const InfoRow = ({ label, value, icon }) => (
    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-0 py-2.5 border-b border-slate-50 last:border-0 hover:bg-slate-50">
        <div className="w-full sm:w-1/3 sm:text-right sm:pr-6 text-xs sm:text-sm font-medium text-slate-400 flex sm:justify-end items-center gap-1.5">
            {icon && <span>{icon}</span>} {label}
        </div>
        <div className="w-full sm:w-2/3 text-sm font-semibold text-slate-800 break-words">
            {value || '-'}
        </div>
    </div>
);

// ==========================================
// 3. FORM VIEW
// ==========================================
function CustomerForm({ customer, onNavigate }) {
    const isEditing = !!customer;
    const createCustomer = useCreateCustomer();
    const updateCustomer = useUpdateCustomer();
    const { data: existingCustomers = [] } = useCustomerList();
    const [isManualPartyCode, setIsManualPartyCode] = useState(Boolean(isEditing && customer?.partyCode));
    const [error, setError] = useState('');

    const [formData, setFormData] = useState({
        partyCode: customer?.partyCode || '',
        firmName: customer?.firmName || '',
        brandName: customer?.brandName || '',
        defaultBox: customer?.defaultBox || '',
        gstNo: customer?.gstNo || '',
        group: customer?.group || 'sundry_debtors',
        personalName: customer?.personalName || '',
        mobileNo: customer?.mobileNo || '',
        email: customer?.email || '',
        address: customer?.address || '',
        city: customer?.city || '',
        state: customer?.state || '',
    });

    const resolvedPartyCode = (!isEditing && !isManualPartyCode)
        ? generatePartyCode({
            firmName: formData.firmName,
            city: formData.city,
            existingCustomers,
        })
        : formData.partyCode;

    const handleResetAutoPartyCode = () => {
        setIsManualPartyCode(false);
        setFormData(prev => ({
            ...prev,
            partyCode: '',
        }));
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        if (name === 'partyCode') {
            setIsManualPartyCode(true);
            setFormData(prev => ({ ...prev, partyCode: value.toUpperCase() }));
            return;
        }
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const [groups, setGroups] = useState([
        { value: 'sundry_debtors', label: 'Sundry Debtors' },
        { value: 'sundry_creditors', label: 'Sundry Creditors' },
        { value: 'retail_clients', label: 'Retail Clients' }
    ]);
    const [isAddingGroup, setIsAddingGroup] = useState(false);
    const [newGroup, setNewGroup] = useState('');

    const handleAddGroup = () => {
        if (newGroup.trim()) {
            const value = newGroup.trim().toLowerCase().replace(/\s+/g, '_');
            setGroups(prev => [...prev, { value, label: newGroup.trim() }]);
            setFormData(prev => ({ ...prev, group: value }));
            setNewGroup('');
            setIsAddingGroup(false);
        }
    };

    const STATE_OPTIONS = [
        { value: 'gujarat', label: 'Gujarat' },
        { value: 'maharashtra', label: 'Maharashtra' },
        { value: 'rajasthan', label: 'Rajasthan' },
        { value: 'delhi', label: 'Delhi' },
        { value: 'karnataka', label: 'Karnataka' },
    ];

    const handleSave = async () => {
        setError('');

        if (!formData.firmName.trim() || !formData.mobileNo.trim() || !formData.group) {
            setError('Firm Name, Mobile No, and Group are required.');
            return;
        }

        try {
            const payload = {
                ...formData,
                partyCode: resolvedPartyCode.trim().toUpperCase(),
            };
            if (isEditing) {
                await updateCustomer.mutateAsync({ id: customer._id, ...payload });
            } else {
                await createCustomer.mutateAsync(payload);
            }
            onNavigate('list');
        } catch (err) {
            setError(err.message || 'Failed to save customer');
        }
    };

    const isPending = createCustomer.isPending || updateCustomer.isPending;

    return (
        <div className="erp-form space-y-3.5 max-w-5xl mx-auto w-full min-w-0">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-white px-3.5 py-2.5 rounded-md border border-slate-300 sticky top-0 z-10 shadow-2xs">
                <div className="flex items-center gap-2 text-sm min-w-0">
                    <button onClick={() => onNavigate(isEditing ? 'detail' : 'list', customer)} className="text-slate-400 hover:text-slate-600 shrink-0">
                        <ArrowLeft className="w-4 h-4" />
                    </button>
                    <span className="text-slate-400 shrink-0">Customers</span>
                    <span className="text-slate-300">›</span>
                    <span className="font-semibold text-slate-800 truncate">{isEditing ? customer.firmName : 'New Customer'}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => onNavigate(isEditing ? 'detail' : 'list', customer)} className="flex items-center gap-1.5 px-4 py-1.5 bg-white border border-slate-200 text-slate-600 text-sm font-medium rounded-sm hover:bg-slate-50">
                        <X className="w-4 h-4" /> Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={isPending}
                        className="flex items-center gap-1.5 px-4 py-1.5 bg-slate-800 text-white text-sm font-medium rounded-sm hover:bg-slate-700 shadow-sm disabled:opacity-50"
                    >
                        {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                        {isEditing ? 'Save Changes' : 'Add Customer'}
                    </button>
                </div>
            </div>

            {error && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-600 rounded-md text-sm font-medium">
                    {error}
                </div>
            )}

            <form className="space-y-6 pb-12" onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
                <div className="bg-white rounded-sm border border-slate-200">
                    <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50">
                        <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Business & Code Details</h2>
                    </div>
                    <div className="p-6 max-w-2xl mx-auto">
                        <FormRow label="Party Code">
                            <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                    <input
                                        type="text"
                                        name="partyCode"
                                        value={resolvedPartyCode}
                                        onChange={handleChange}
                                        placeholder="Auto: Firm initials + City + No."
                                        className="w-full px-3 py-1.5 text-sm font-bold uppercase border border-slate-200 rounded-sm focus:outline-none focus:border-indigo-500 bg-slate-50/40"
                                    />
                                    {!isEditing && isManualPartyCode && (
                                        <button
                                            type="button"
                                            onClick={handleResetAutoPartyCode}
                                            className="px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-sm hover:bg-indigo-100 whitespace-nowrap"
                                            title="Reset to auto-generated Party Code"
                                        >
                                            Auto
                                        </button>
                                    )}
                                </div>
                                {!isEditing && (
                                    <p className="text-[11px] text-slate-400 font-medium">
                                        {isManualPartyCode
                                            ? 'Manual override active — click Auto to sync from Firm Name + City.'
                                            : 'Auto-generated from each word 1st letter in Firm Name + City 1st letter + next Party No.'}
                                    </p>
                                )}
                            </div>
                        </FormRow>
                        <FormRow label="Firm Name" required>
                            <input type="text" name="firmName" value={formData.firmName} onChange={handleChange} className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400" />
                        </FormRow>
                        <FormRow label="Brand Name">
                            <input type="text" name="brandName" value={formData.brandName} onChange={handleChange} placeholder="Auto-fills in Orders" className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400" />
                        </FormRow>
                        <FormRow label="Default Box">
                            <input type="text" name="defaultBox" value={formData.defaultBox} onChange={handleChange} placeholder="e.g. White Plain / Branded Box" className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400" />
                        </FormRow>
                        <FormRow label="GST No.">
                            <input type="text" name="gstNo" value={formData.gstNo} onChange={handleChange} className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400 uppercase" />
                        </FormRow>

                        <FormRow label="Group" required>
                            <div className="flex gap-2">
                                {!isAddingGroup ? (
                                    <>
                                        <select name="group" value={formData.group} onChange={handleChange} className="flex-1 px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400">
                                            <option value="">Select...</option>
                                            {groups.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
                                        </select>
                                        <button type="button" onClick={() => setIsAddingGroup(true)} className="p-1.5 bg-slate-100 text-slate-600 rounded-sm hover:bg-slate-200">
                                            <Plus className="w-4 h-4" />
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <input type="text" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="New group..." className="flex-1 px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400" />
                                        <button type="button" onClick={handleAddGroup} className="px-3 py-1.5 bg-slate-800 text-white text-sm rounded-sm">Add</button>
                                        <button type="button" onClick={() => setIsAddingGroup(false)} className="px-3 py-1.5 bg-slate-100 text-slate-600 text-sm rounded-sm">Cancel</button>
                                    </>
                                )}
                            </div>
                        </FormRow>
                    </div>
                </div>

                <div className="bg-white rounded-sm border border-slate-200">
                    <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50">
                        <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Contact & Location</h2>
                    </div>
                    <div className="p-6 max-w-2xl mx-auto">
                        <FormRow label="Personal Name">
                            <input type="text" name="personalName" value={formData.personalName} onChange={handleChange} className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400" />
                        </FormRow>
                        <FormRow label="Mobile No." required>
                            <input type="tel" name="mobileNo" value={formData.mobileNo} onChange={handleChange} className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400" />
                        </FormRow>
                        <FormRow label="Email">
                            <input type="email" name="email" value={formData.email} onChange={handleChange} className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400" />
                        </FormRow>
                        <FormRow label="Address">
                            <textarea rows={3} name="address" value={formData.address} onChange={handleChange} className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400 resize-none"></textarea>
                        </FormRow>
                        <FormRow label="City">
                            <input type="text" name="city" value={formData.city} onChange={handleChange} className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400" />
                        </FormRow>
                        <FormRow label="State">
                            <select name="state" value={formData.state} onChange={handleChange} className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-sm focus:outline-none focus:border-slate-400">
                                <option value="">Select State...</option>
                                {STATE_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                            </select>
                        </FormRow>
                    </div>
                </div>
            </form>
        </div>
    );
}

const FormRow = ({ label, required, children }) => (
    <div className="flex flex-col sm:flex-row sm:items-start gap-1.5 sm:gap-0 py-2.5 sm:py-3">
        <div className="w-full sm:w-1/3 sm:text-right sm:pr-6 sm:pt-1.5 text-xs sm:text-sm font-medium text-slate-500">
            {label} {required && <span className="text-red-500">*</span>}
        </div>
        <div className="w-full sm:w-2/3">{children}</div>
    </div>
);