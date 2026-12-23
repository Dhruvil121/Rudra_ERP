// Shared formatting, unit options, and date helpers for Order, Assembling, and Matrix views

export const UNIT_OPTIONS = [
    { value: 'Set', label: 'Set', short: 'SET' },
    { value: 'Pieces', label: 'Pieces', short: 'PCS' }
];

export const OPTION_SUGGESTIONS = [
    'MH',
    'R.SIDE',
    'R.HANDLE',
    'L/R',
    'SINGLE',
    'SET',
    '6"',
    '8"',
    '10"',
    '12"',
    '18"'
];

export const FINISH_SUGGESTIONS = [
    'AB GLOSSY',
    'AB MATT',
    'BN MATT',
    'CP',
    'MATT',
    'Z.BLACK',
    'PVD GOLD',
    'PVD R.GOLD',
    'PVD MATT',
    'SS MATT',
    'SS GLOSSY',
    'SATIN BLACK',
    'CHINA BLACK',
    'GREY',
    'SN',
    'PT',
    'TM',
    'HG'
];

export const normalizeUnitType = (val) => {
    const s = String(val || '').trim().toLowerCase();
    return s === 'pieces' || s === 'pcs' || s === 'pc' || s === 'piece' ? 'Pieces' : 'Set';
};

export const normalizeUnitShort = (val) =>
    normalizeUnitType(val) === 'Pieces' ? 'PCS' : 'SET';

/**
 * Format ordered quantity cleanly, including Left/Right split for Pieces:
 *   e.g. "50 PCS (L:30 / R:20)" or "20 SET"
 */
export const formatOrderQty = (item = {}) => {
    const unit = normalizeUnitType(item.unitType);
    const short = normalizeUnitShort(unit);
    const left = Math.max(0, Number(item.leftQty || 0));
    const right = Math.max(0, Number(item.rightQty || 0));
    const total = unit === 'Pieces' && (left > 0 || right > 0)
        ? left + right
        : Number(item.qty || 0);

    if (unit === 'Pieces' && (left > 0 || right > 0)) {
        return `${total} ${short} (L:${left} / R:${right})`;
    }
    return `${total} ${short}`;
};

/**
 * Format product string cleanly as:
 *   {PartyCode} ({RudraCode}) {Variant/Size} {SET|PCS} {Finish}
 * Example: "178332 (9024) MH SET AB GLOSSY" or "178332 (9024) PCS Z.BLACK"
 */
export const formatOrderProductName = (item = {}, fallbackPartyCode = '') => {
    const pCode = String(item.partyCode || fallbackPartyCode || '').trim().toUpperCase();
    const rCode = String(item.rudraCode || '').trim().toUpperCase();
    const sizePart = String(item.size || '').trim().toUpperCase();
    const unitShort = normalizeUnitShort(item.unitType);
    const finishPart = String(item.finishing || '').trim().toUpperCase();

    const head = pCode
        ? rCode
            ? `${pCode} (${rCode})`
            : pCode
        : rCode
            ? `(${rCode})`
            : 'ITEM';

    const parts = [head];
    if (sizePart) parts.push(sizePart);
    parts.push(unitShort);
    if (finishPart) parts.push(finishPart);

    return parts.filter(Boolean).join(' ');
};

export const toIsoDateStr = (val) => {
    if (!val) return '';
    const str = String(val).trim();
    const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

    const dmyMatch = str.match(/^(\d{2})[/-](\d{2})[/-](\d{2,4})/);
    if (dmyMatch) {
        const year = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
        return `${year}-${dmyMatch[2]}-${dmyMatch[1]}`;
    }

    try {
        const d = new Date(str);
        if (Number.isNaN(d.getTime())) return '';
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(d);
    } catch {
        return '';
    }
};

export const formatSheetDate = (isoDate) => {
    if (!isoDate) return '-';
    const match = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[3]}/${match[2]}/${match[1].slice(2)}`;
    return String(isoDate);
};

export const getIstTodayIso = (offsetDays = 0) => {
    try {
        const dt = new Date(Date.now() + Number(offsetDays || 0) * 24 * 60 * 60 * 1000);
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(dt);
    } catch {
        const dt = new Date(Date.now() + Number(offsetDays || 0) * 24 * 60 * 60 * 1000);
        return dt.toISOString().split('T')[0];
    }
};

export const getIstNextDayIso = () => getIstTodayIso(1);

export const isTodayOrNextDayIso = (val) => {
    const iso = toIsoDateStr(val);
    if (!iso) return false;
    return iso === getIstTodayIso(0) || iso === getIstNextDayIso();
};
