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

export function sanitizeBomPayload(body) {
    const clean = { ...body };
    if (!clean._id) delete clean._id;

    if (Array.isArray(clean.inHouseParts)) {
        clean.inHouseParts = sanitizeSubItems(clean.inHouseParts);
    }

    if (Array.isArray(clean.components)) {
        clean.components = sanitizeSubItems(clean.components, { requireInventoryIds: true });
    }

    if (Array.isArray(clean.packaging)) {
        clean.packaging = sanitizeSubItems(clean.packaging);
    }

    return clean;
}
