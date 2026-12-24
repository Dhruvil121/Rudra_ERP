/**
 * Determines whether actual floor work has started on a ProcessSequence.
 * Loading a blank Route Card template (empty steps + default start date)
 * stays "Pending" until the 1st work entry is added (e.g. Operator Name / Party).
 */
export function hasProcessWorkStarted(steps = [], routeCardMeta = {}) {
    const hasStepWork = (Array.isArray(steps) ? steps : []).some((s) => {
        const party = String(s?.partyName || s?.fields?.partyName || "").trim();
        const batch = String(s?.fields?.batchNumber || "").trim();
        const rej = Number(s?.fields?.rejection || 0);
        const given = Number(s?.givenQty ?? s?.fields?.givenQty ?? 0);
        const received = Number(s?.receivedQty ?? s?.fields?.receivedQty ?? 0);
        return Boolean(party || batch || rej > 0 || given > 0 || received > 0);
    });
    return hasStepWork || Boolean(String(routeCardMeta?.endDate || "").trim());
}
