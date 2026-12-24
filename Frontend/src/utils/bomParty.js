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

export function parseBomVersionScore(versionStr) {
    const str = String(versionStr || '1.0').trim().replace(/^v/i, '');
    const match = str.match(/^(\d+)(?:\.(\d+))?/);
    if (!match) return 10000;
    const maj = parseInt(match[1], 10) || 1;
    const min = match[2] !== undefined ? parseInt(match[2], 10) : 0;
    return maj * 10000 + min;
}

export function computeNextBomVersion(bomsOrVersions = []) {
    let maxMajor = 1;
    let maxMinor = 0;
    let found = false;
    for (const item of bomsOrVersions) {
        const raw = typeof item === 'object' ? item?.version : item;
        const str = String(raw || '').trim().replace(/^v/i, '');
        const match = str.match(/^(\d+)(?:\.(\d+))?/);
        if (!match) continue;
        found = true;
        const maj = parseInt(match[1], 10);
        const min = match[2] !== undefined ? parseInt(match[2], 10) : 0;
        if (maj > maxMajor || (maj === maxMajor && min > maxMinor)) {
            maxMajor = maj;
            maxMinor = min;
        }
    }
    return found ? `${maxMajor}.${maxMinor + 1}` : '1.0';
}

export function normalizeInHouseSignature(parts = []) {
    return (Array.isArray(parts) ? parts : [])
        .filter((p) => p && String(p.fieldName || '').trim() !== '')
        .map((p) => ({
            fieldName: String(p.fieldName || '').trim().replace(/\s+/g, ' ').toUpperCase(),
            sizeDetails: String(p.sizeDetails || '').trim().replace(/\s+/g, ' ').toUpperCase(),
            partCode: String(p.partCode || '').trim().replace(/\s+/g, ' ').toUpperCase(),
            qtyInPieces: Number(p.qtyInPieces ?? p.qtyPerSet ?? 0),
            weightPerPcGrams: Number(p.weightPerPcGrams || 0),
            processName: String(p.processName || '').trim().replace(/\s+/g, ' ').toUpperCase(),
        }));
}

export function didInHousePartsChange(oldParts = [], newParts = []) {
    return (
        JSON.stringify(normalizeInHouseSignature(oldParts)) !==
        JSON.stringify(normalizeInHouseSignature(newParts))
    );
}

export function getBomsForCode(boms = [], rudraCode = '') {
    const clean = String(rudraCode || '').trim().toUpperCase();
    if (!clean) return [];
    return (boms || [])
        .filter((b) => String(b.finishedItemCode || '').trim().toUpperCase() === clean)
        .sort((a, b) => {
            const vDiff = parseBomVersionScore(b.version) - parseBomVersionScore(a.version);
            if (vDiff !== 0) return vDiff;
            return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0);
        });
}

export function formatBomOptionLabel(bom) {
    if (!bom) return '';
    const v = `v${bom.version || '1.0'}`;
    const mappings = getBomPartyMappings(bom);
    const partyLabel = mappings
        .map((m) => [m.partyCode, m.partyItemCode ? `(${m.partyItemCode})` : ''].filter(Boolean).join(' '))
        .filter(Boolean)
        .join(', ');
    const partsCount = Array.isArray(bom.inHouseParts) ? bom.inHouseParts.length : 0;
    return `${v}${partyLabel ? ` • ${partyLabel}` : ' • Generic'} • ${partsCount} parts`;
}

/**
 * Returns true if this party has already placed at least one saved order
 * containing the given Rudra Code (excluding excludeOrderId when editing).
 */
export function hasPartyOrderedCode(orders = [], { partyCode = '', partyName = '', rudraCode = '', excludeOrderId = '' } = {}) {
    const cleanRudra = String(rudraCode || '').trim().toUpperCase();
    const cleanCode = String(partyCode || '').trim().toUpperCase();
    const cleanName = String(partyName || '').trim().toLowerCase();
    if (!cleanRudra || (!cleanCode && !cleanName)) return false;

    const excludeStr = String(excludeOrderId || '').trim();
    return (orders || []).some((o) => {
        if (!o) return false;
        if (excludeStr && String(o._id || o.id || '') === excludeStr) return false;
        const oCode = String(o.partyCode || '').trim().toUpperCase();
        const oName = String(o.name || '').trim().toLowerCase();
        const sameParty =
            (cleanCode && oCode && oCode === cleanCode) ||
            (cleanName && oName && oName === cleanName && (!cleanCode || !oCode));
        if (!sameParty) return false;
        return (o.items || []).some(
            (it) => String(it?.rudraCode || '').trim().toUpperCase() === cleanRudra
        );
    });
}

/**
 * Finds the matching Inventory sub-item metadata for a BOM In-House Part row.
 * Uses inventorySubItemId first, then exact name (case-insensitive) fallback.
 */
export function resolveInventoryOptionForPart(inventory = [], part = {}) {
    const subId = String(part?.inventorySubItemId || '').trim();
    const fName = String(part?.fieldName || '').trim().toUpperCase();
    let nameMatch = null;
    for (const grp of inventory || []) {
        for (const sub of grp?.subItems || []) {
            if (subId && String(sub._id || sub.id || '') === subId) {
                return { group: grp, sub };
            }
            if (!nameMatch && fName && String(sub.name || '').trim().toUpperCase() === fName) {
                nameMatch = { group: grp, sub };
            }
        }
    }
    return nameMatch;
}
