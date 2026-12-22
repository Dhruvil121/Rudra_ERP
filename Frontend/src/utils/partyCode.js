/**
 * Auto-generate a unique Party Code in the format:
 *   {FIRM_INITIALS}-{NUMBER}-{CITY_INITIAL}
 * Example: Firm "Rudra Enterprise", City "Rajkot", 8 existing parties -> "RE-9-R".
 * If City is omitted -> "RE-9".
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
        if (!code) continue;

        // Match {FIRM}-{NUM}-{CITY} (e.g. RE-9-R -> 9)
        const middleMatch = code.match(/^[A-Z0-9]+-(\d+)-[A-Z0-9]+$/);
        if (middleMatch) {
            const num = parseInt(middleMatch[1], 10);
            if (!Number.isNaN(num) && num > maxAutoSeq) maxAutoSeq = num;
            continue;
        }

        // Match {FIRM}-{NUM} when no city yet (excluding legacy PC-xxx / VN-xxx)
        if (!/^(PC|VN)-/i.test(code)) {
            const tailHyphenMatch = code.match(/^[A-Z0-9]+-(\d+)$/);
            if (tailHyphenMatch) {
                const num = parseInt(tailHyphenMatch[1], 10);
                if (!Number.isNaN(num) && num > maxAutoSeq) maxAutoSeq = num;
                continue;
            }
        }

        // Also respect previous unhyphenated pattern if present (e.g. SKHR9 -> 9)
        const plainMatch = code.match(/^[A-Z]+(\d+)$/);
        if (plainMatch) {
            const num = parseInt(plainMatch[1], 10);
            if (!Number.isNaN(num) && num > maxAutoSeq) maxAutoSeq = num;
        }
    }

    return Math.max(list.length + 1, maxAutoSeq + 1);
}

const formatPartyCodeParts = (firmInitials, seq, cityInitial) => {
    return cityInitial ? `${firmInitials}-${seq}-${cityInitial}` : `${firmInitials}-${seq}`;
};

export function generatePartyCode({ firmName, city, existingCustomers = [], fallbackPrefix = '' } = {}) {
    const firmInitials = extractFirmInitials(firmName);
    if (!firmInitials && !fallbackPrefix) {
        return '';
    }

    const baseInitials = firmInitials || String(fallbackPrefix).toUpperCase();
    const cityInitial = extractCityInitial(city);

    const list = Array.isArray(existingCustomers) ? existingCustomers : [];
    const existingCodes = new Set(
        list
            .map((c) => String(c?.partyCode || c || '').trim().toUpperCase())
            .filter(Boolean)
    );

    let seq = getNextPartyNumber(list);
    while (existingCodes.has(formatPartyCodeParts(baseInitials, seq, cityInitial))) {
        seq += 1;
    }

    return formatPartyCodeParts(baseInitials, seq, cityInitial);
}
