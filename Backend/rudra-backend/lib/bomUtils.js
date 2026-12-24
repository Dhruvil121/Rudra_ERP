const sanitizeSubItems = (items, { requireInventoryIds = false } = {}) => {
    if (!Array.isArray(items)) return items;
    const filtered = requireInventoryIds
        ? items.filter((item) => item.inventorySubItemId && item.inventoryGroupId)
        : items;

    return filtered.map((item) => {
        const cleanItem = { ...item };
        delete cleanItem.id;
        if (!cleanItem._id) delete cleanItem._id;
        if (!cleanItem.inventoryGroupId) delete cleanItem.inventoryGroupId;
        if (!cleanItem.inventorySubItemId) delete cleanItem.inventorySubItemId;
        return cleanItem;
    });
};

export function extractBomPartyMappings(bom) {
    if (!bom) return [];

    const fromArray = Array.isArray(bom.partyMappings)
        ? bom.partyMappings
              .map((entry) => {
                  const clean = {
                      partyId: String(entry?.partyId || '').trim(),
                      partyName: String(entry?.partyName || '').trim(),
                      partyCode: String(entry?.partyCode || '').trim().toUpperCase(),
                      partyItemCode: String(entry?.partyItemCode || '').trim().toUpperCase(),
                  };
                  if (entry?._id) clean._id = entry._id;
                  return clean;
              })
              .filter((m) => m.partyName || m.partyCode || m.partyItemCode)
        : [];

    if (fromArray.length > 0) {
        return fromArray;
    }

    const fallback = {
        partyId: String(bom.partyId || '').trim(),
        partyName: String(bom.partyName || '').trim(),
        partyCode: String(bom.partyCode || '').trim().toUpperCase(),
        partyItemCode: String(bom.partyItemCode || '').trim().toUpperCase(),
    };
    return (fallback.partyName || fallback.partyCode || fallback.partyItemCode) ? [fallback] : [];
}

export function pickMatchingBom(matchingBoms = [], partyCode = '', partyItemCode = '') {
    const pCodeUpper = String(partyCode || '').trim().toUpperCase();
    const pItemUpper = String(partyItemCode || '').trim().toUpperCase();

    return (
        matchingBoms.find((b) =>
            pItemUpper &&
            extractBomPartyMappings(b).some(
                (m) => m.partyItemCode === pItemUpper && (!pCodeUpper || m.partyCode === pCodeUpper)
            )
        ) ||
        matchingBoms.find((b) =>
            pCodeUpper &&
            extractBomPartyMappings(b).some((m) => m.partyCode === pCodeUpper)
        ) ||
        matchingBoms.find((b) => extractBomPartyMappings(b).length === 0) ||
        matchingBoms[0] ||
        null
    );
}

export function sanitizeBomPayload(body) {
    const clean = { ...body };
    if (!clean._id) delete clean._id;

    if (Array.isArray(clean.inHouseParts)) {
        clean.inHouseParts = sanitizeSubItems(clean.inHouseParts);
    }

    if (Array.isArray(clean.components)) {
        clean.components = sanitizeSubItems(clean.components);
    }

    if (Array.isArray(clean.packaging)) {
        clean.packaging = sanitizeSubItems(clean.packaging);
    }

    if (
        Array.isArray(clean.partyMappings) ||
        clean.partyId !== undefined ||
        clean.partyName !== undefined ||
        clean.partyCode !== undefined ||
        clean.partyItemCode !== undefined
    ) {
        const mappings = extractBomPartyMappings(clean);
        clean.partyMappings = mappings;
        const primary = mappings[0];
        clean.partyId = primary ? primary.partyId : '';
        clean.partyName = primary ? primary.partyName : '';
        clean.partyCode = primary ? primary.partyCode : '';
        clean.partyItemCode = primary ? primary.partyItemCode : '';
    }

    return clean;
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

export function computeNextBomVersion(existingVersions = []) {
    let maxMajor = 1;
    let maxMinor = 0;
    let foundAny = false;

    for (const raw of existingVersions) {
        const str = String(raw || '').trim().replace(/^v/i, '');
        const match = str.match(/^(\d+)(?:\.(\d+))?/);
        if (!match) continue;
        foundAny = true;
        const maj = parseInt(match[1], 10);
        const min = match[2] !== undefined ? parseInt(match[2], 10) : 0;
        if (maj > maxMajor || (maj === maxMajor && min > maxMinor)) {
            maxMajor = maj;
            maxMinor = min;
        }
    }

    if (!foundAny) return '1.0';
    return `${maxMajor}.${maxMinor + 1}`;
}
