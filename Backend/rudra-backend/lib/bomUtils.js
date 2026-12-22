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
