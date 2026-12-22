/**
 * Auto-generate a unique Party Code from Firm Name initials + City 1st letter + auto-incrementing number.
 * Example: Firm "Shree Krishna Hardware", City "Rajkot", 8 existing parties -> "SKHR9".
 */
export function extractFirmInitials(firmName) {
    const words = String(firmName || '')
        .trim()
        .split(/[\s\-_&.,/\\()]+/)
        .filter(Boolean);

    return words
        .map((word) => word.replace(/[^a-zA-Z0-9]/g, '')[0])
        .filter(Boolean)
        .join('')
        .toUpperCase();
}

export function extractCityInitial(city) {
    const cleaned = String(city || '').trim().replace(/[^a-zA-Z0-9]/g, '');
    return cleaned ? cleaned[0].toUpperCase() : '';
}

export function getNextPartyNumber(existingCustomers = []) {
    const list = Array.isArray(existingCustomers) ? existingCustomers : [];
    let maxAutoSeq = 0;

    for (const c of list) {
        const code = String(c?.partyCode || c || '').trim().toUpperCase();
        // Match generated pattern without hyphen (e.g. SKHR9 -> 9)
        const match = code.match(/^[A-Z]+(\d+)$/);
        if (match) {
            const num = parseInt(match[1], 10);
            if (!Number.isNaN(num) && num > maxAutoSeq) {
                maxAutoSeq = num;
            }
        }
    }

    return Math.max(list.length + 1, maxAutoSeq + 1);
}

export function generatePartyCode({ firmName, city, existingCustomers = [], fallbackPrefix = '' } = {}) {
    const firmInitials = extractFirmInitials(firmName);
    if (!firmInitials && !fallbackPrefix) {
        return '';
    }

    const baseInitials = firmInitials || String(fallbackPrefix).toUpperCase();
    const cityInitial = extractCityInitial(city);
    const prefix = `${baseInitials}${cityInitial}`;

    const list = Array.isArray(existingCustomers) ? existingCustomers : [];
    const existingCodes = new Set(
        list
            .map((c) => String(c?.partyCode || c || '').trim().toUpperCase())
            .filter(Boolean)
    );

    let seq = getNextPartyNumber(list);
    while (existingCodes.has(`${prefix}${seq}`)) {
        seq += 1;
    }

    return `${prefix}${seq}`;
}
