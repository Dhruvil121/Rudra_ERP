/**
 * Helpers to normalize and match multi-party mappings on a BOM recipe.
 * Each BOM supports multiple { partyId, partyName, partyCode, partyItemCode } entries
 * alongside legacy top-level fields so Orders, BOM, and Assembling stay synced.
 */
export function getBomPartyMappings(bom) {
    if (!bom) return [];

    const fromArray = Array.isArray(bom.partyMappings)
        ? bom.partyMappings
              .map((m) => ({
                  partyId: String(m?.partyId || '').trim(),
                  partyName: String(m?.partyName || '').trim(),
                  partyCode: String(m?.partyCode || '').trim().toUpperCase(),
                  partyItemCode: String(m?.partyItemCode || '').trim().toUpperCase(),
              }))
              .filter((m) => m.partyName || m.partyCode || m.partyItemCode)
        : [];

    if (fromArray.length > 0) {
        return fromArray;
    }

    const legacy = {
        partyId: String(bom.partyId || '').trim(),
        partyName: String(bom.partyName || '').trim(),
        partyCode: String(bom.partyCode || '').trim().toUpperCase(),
        partyItemCode: String(bom.partyItemCode || '').trim().toUpperCase(),
    };

    return (legacy.partyName || legacy.partyCode || legacy.partyItemCode) ? [legacy] : [];
}

/**
 * Find the matching BOM recipe + specific party mapping entry for an Order / Assembly item.
 * Always checks exact Party Code before falling back to Firm Name.
 */
export function findBomWithPartyMatch(boms = [], { rudraCode = '', partyCode = '', partyName = '', partyItemCode = '' } = {}) {
    const rCode = String(rudraCode || '').trim().toUpperCase();
    const cCode = String(partyCode || '').trim().toUpperCase();
    const cName = String(partyName || '').trim().toLowerCase();
    const iCode = String(partyItemCode || '').trim().toUpperCase();

    const candidates = rCode
        ? (boms || []).filter((b) => (b.finishedItemCode || '').trim().toUpperCase() === rCode)
        : (boms || []);

    const matchesByCode = (m) => Boolean(cCode && m.partyCode === cCode);
    const matchesByNameFallback = (m) =>
        Boolean(cName && m.partyName.toLowerCase() === cName && (!cCode || !m.partyCode));

    const matchEntry = (m, allowNameFallback) => {
        const clientMatches = matchesByCode(m) || (allowNameFallback && matchesByNameFallback(m));
        if (iCode) {
            return (
                m.partyItemCode === iCode &&
                m.partyItemCode !== cCode &&
                (clientMatches || (!cCode && !cName) || (!m.partyCode && !m.partyName))
            );
        }
        return clientMatches;
    };

    for (const bom of candidates) {
        for (const m of getBomPartyMappings(bom)) {
            if (matchEntry(m, false)) return { bom, mapping: m };
        }
    }

    for (const bom of candidates) {
        for (const m of getBomPartyMappings(bom)) {
            if (matchEntry(m, true)) return { bom, mapping: m };
        }
    }

    if (rCode) {
        const generic = candidates.find((b) => getBomPartyMappings(b).length === 0) || candidates[0];
        if (generic) return { bom: generic, mapping: null };
    }

    return { bom: null, mapping: null };
}

/**
 * Resolve Party Item Code / Rudra Code / Size / Finishing for a client from BOMs + Order history.
 */
export function findClientProductMapping({ boms = [], orders = [], partyCode = '', partyName = '', rudraCode = '', partyItemCode = '' } = {}) {
    const cCode = String(partyCode || '').trim().toUpperCase();
    const cName = String(partyName || '').trim().toLowerCase();
    const rCode = String(rudraCode || '').trim().toUpperCase();
    const iCode = String(partyItemCode || '').trim().toUpperCase();

    if (!cCode && !cName && !iCode) return null;
    if (!rCode && !iCode) return null;

    const { bom, mapping } = findBomWithPartyMatch(boms, {
        rudraCode: rCode,
        partyCode: cCode,
        partyName: cName,
        partyItemCode: iCode,
    });
    if (bom && mapping?.partyItemCode && mapping.partyItemCode !== cCode) {
        return {
            partyCode: mapping.partyItemCode,
            rudraCode: (bom.finishedItemCode || '').trim().toUpperCase(),
            size: bom.defaultSize || '',
            finishing: bom.defaultFinishing || '',
        };
    }

    const pickOrderItem = (allowNameFallback) => {
        for (const o of orders || []) {
            const oCode = String(o.partyCode || '').trim().toUpperCase();
            const oName = String(o.name || '').trim().toLowerCase();
            const matchCode = cCode && oCode === cCode;
            const matchNameFallback = allowNameFallback && cName && oName === cName && (!cCode || !oCode);
            if (!matchCode && !matchNameFallback) continue;

            const found = (o.items || []).find((i) => {
                const ic = String(i.partyCode || '').trim().toUpperCase();
                if (!ic || ic === cCode) return false;
                return rCode
                    ? String(i.rudraCode || '').trim().toUpperCase() === rCode
                    : ic === iCode;
            });
            if (found) return found;
        }
        return null;
    };

    return pickOrderItem(false) || pickOrderItem(true);
}

/**
 * Collect distinct Party Item Code suggestions for the selected client from BOMs and Orders.
 */
export function collectClientItemSuggestions({ boms = [], orders = [], partyCode = '', partyName = '' } = {}) {
    const cCode = String(partyCode || '').trim().toUpperCase();
    const cName = String(partyName || '').trim().toLowerCase();
    if (!cCode && !cName) return [];

    const map = new Map();

    (boms || []).forEach((b) => {
        getBomPartyMappings(b).forEach((m) => {
            const matchCode = cCode && m.partyCode === cCode;
            const matchNameFallback = cName && m.partyName.toLowerCase() === cName && (!cCode || !m.partyCode);
            const ic = m.partyItemCode;
            if ((!matchCode && !matchNameFallback) || !ic || ic === cCode) return;
            map.set(ic, {
                code: ic,
                rudraCode: (b.finishedItemCode || '').trim().toUpperCase(),
                size: b.defaultSize || '',
                finishing: b.defaultFinishing || '',
            });
        });
    });

    (orders || []).forEach((o) => {
        const oCode = String(o.partyCode || '').trim().toUpperCase();
        const oName = String(o.name || '').trim().toLowerCase();
        const matchCode = cCode && oCode === cCode;
        const matchNameFallback = cName && oName === cName && (!cCode || !oCode);
        if (!matchCode && !matchNameFallback) return;

        (o.items || []).forEach((i) => {
            const ic = String(i.partyCode || '').trim().toUpperCase();
            if (!ic || ic === cCode || map.has(ic)) return;
            map.set(ic, {
                code: ic,
                rudraCode: String(i.rudraCode || '').trim().toUpperCase(),
                size: i.size || '',
                finishing: i.finishing || '',
            });
        });
    });

    return Array.from(map.values());
}
