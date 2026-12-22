// Factory Route Card Templates derived directly from the 15-sheet Route Card Excel workbook

export const EXCEL_ROUTE_CARD_TEMPLATES = [
    {
        id: 'rc-ss-matt',
        name: 'SS MATT',
        finish: 'SS MATT',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'LITE', 'NICKLE', 'DULL', 'MATT', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'LITE', 'NICKLE', 'DULL', 'MATT', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-ss-glossy',
        name: 'SS GLOSSY',
        finish: 'SS GLOSSY',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'LITE', 'NICKLE', 'DULL', 'GLOSSY', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'LITE', 'NICKLE', 'DULL', 'GLOSSY', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-z-black',
        name: 'Z.BLACK',
        finish: 'Z.BLACK',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'DULL', 'Z.BLACK', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'DULL', 'Z.BLACK', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-china-black',
        name: 'CHINA BLACK',
        finish: 'CHINA BLACK',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'LITE', 'NICKLE', 'LITE', 'CHINA BLACK', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'LITE', 'NICKLE', 'LITE', 'CHINA BLACK', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-china-black-spray',
        name: 'CHINA BLACK (SPRAY)',
        finish: 'CHINA BLACK SPRAY',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'LITE', 'CHINA BLACK', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'LITE', 'CHINA BLACK', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-ab-matt',
        name: 'AB MATT',
        finish: 'AB MATT',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'DULL', 'AB', 'DULL', 'MATT', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'DULL', 'AB', 'DULL', 'MATT', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-ab-glossy',
        name: 'AB GLOSSY',
        finish: 'AB GLOSSY',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE LITE', 'AB', 'DULL', 'GLOSSY', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE LITE', 'AB', 'DULL', 'GLOSSY', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-bn-matt',
        name: 'BN MATT',
        finish: 'BN MATT',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE DULL', 'BN', 'MATT', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE DULL', 'BN', 'MATT', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-pvd',
        name: 'PVD (R. GOLD)',
        finish: 'PVD R. GOLD',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE LITE', 'PVD', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE LITE', 'PVD', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-pvd-matt',
        name: 'PVD MATT',
        finish: 'PVD GOLD MATT',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE LITE', 'PVD', 'PVD MATT', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE LITE', 'PVD', 'PVD MATT', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-satin-black',
        name: 'SATIN BLACK',
        finish: 'SATIN BLACK',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE LITE', 'S.BLACK', 'MATT', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE LITE', 'S.BLACK', 'MATT', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-single',
        name: 'SINGLE (KNOB)',
        finish: 'PVD GOLD',
        hallLabels: { rHall: 'KNOB', kHall: 'EXTRA' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE LITE', 'S.BLACK', 'MATT', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE', 'NICKLE LITE', 'S.BLACK', 'MATT', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-2-pcs',
        name: '2 PCS (HANDLE/LEG + FACHRI + DABBI)',
        finish: 'S. B MATT / GLOSSY',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE/LEG',
                steps: ['BUFF', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'FACHRI',
                steps: ['BUFF', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['BUFF', 'ASSEMBLE', 'PACKING']
            }
        ]
    },
    {
        id: 'rc-other',
        name: 'OTHER (MACHINING -> NICKLE)',
        finish: 'OTHER',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'BUFF LITE', 'NICKLE']
            }
        ]
    },
    {
        id: 'rc-common',
        name: 'COMMON ROUTE CARD',
        finish: 'COMMON FINISH',
        hallLabels: { rHall: 'R-HALL', kHall: 'K-HALL' },
        sections: [
            {
                section: 'HANDLE',
                steps: ['MACHINING', 'BUFF', 'NICKLE', 'DULL', 'GLOSSY', 'ASSEMBLE', 'PACKING']
            },
            {
                section: 'DABBI',
                steps: ['MACHINING', 'BUFF', 'NICKLE', 'DULL', 'GLOSSY', 'ASSEMBLE', 'PACKING']
            }
        ]
    }
];

const ROUTE_CARD_STORAGE_KEY = 'rudra_route_card_templates_v1';

export const loadRouteCardTemplates = () => {
    try {
        const raw = localStorage.getItem(ROUTE_CARD_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
                const customOnes = parsed.filter((p) => !EXCEL_ROUTE_CARD_TEMPLATES.some((d) => d.id === p.id));
                return [...EXCEL_ROUTE_CARD_TEMPLATES, ...customOnes];
            }
        }
        return EXCEL_ROUTE_CARD_TEMPLATES;
    } catch {
        return EXCEL_ROUTE_CARD_TEMPLATES;
    }
};

export const saveRouteCardTemplate = (template) => {
    try {
        const all = loadRouteCardTemplates();
        const customOnly = all.filter((t) => !EXCEL_ROUTE_CARD_TEMPLATES.some((d) => d.id === t.id));
        const idx = customOnly.findIndex(
            (t) => t.id === template.id || t.name.toLowerCase() === template.name.toLowerCase()
        );
        if (idx >= 0) {
            customOnly[idx] = { ...template, id: customOnly[idx].id };
        } else {
            customOnly.push({
                ...template,
                id: template.id || `rc-custom-${Math.random().toString(36).slice(2, 8)}`
            });
        }
        localStorage.setItem(ROUTE_CARD_STORAGE_KEY, JSON.stringify(customOnly));
        return [...EXCEL_ROUTE_CARD_TEMPLATES, ...customOnly];
    } catch {
        return EXCEL_ROUTE_CARD_TEMPLATES;
    }
};

export const deleteRouteCardTemplate = (id) => {
    try {
        const customOnly = loadRouteCardTemplates()
            .filter((t) => !EXCEL_ROUTE_CARD_TEMPLATES.some((d) => d.id === t.id))
            .filter((t) => t.id !== id);
        localStorage.setItem(ROUTE_CARD_STORAGE_KEY, JSON.stringify(customOnly));
        return [...EXCEL_ROUTE_CARD_TEMPLATES, ...customOnly];
    } catch {
        return EXCEL_ROUTE_CARD_TEMPLATES;
    }
};

const normalizeFinishText = (val) =>
    String(val || '')
        .toUpperCase()
        .replace(/[.\-_()/]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

export const findMatchingRouteCardTemplate = (
    templates = [],
    finishVal = '',
    optionOrSize = '',
    { fallbackToCommon = false } = {}
) => {
    const list = Array.isArray(templates) ? templates : [];
    if (list.length === 0) return null;

    const finNorm = normalizeFinishText(finishVal);
    const optNorm = normalizeFinishText(optionOrSize);
    if (!finNorm) {
        return fallbackToCommon ? (list.find((t) => t.id === 'rc-common') || list[0]) : null;
    }

    const isKnobOrSingle = optNorm.includes('KNOB') || optNorm.includes('SINGLE');
    if (isKnobOrSingle) {
        const singleTpl = list.find((t) => t.id === 'rc-single');
        if (singleTpl) return singleTpl;
    }

    const nonSingle = list.filter((t) => t.id !== 'rc-single');

    // 1. Exact normalized match on template finish or name
    const exact = nonSingle.find(
        (t) =>
            normalizeFinishText(t.finish) === finNorm ||
            normalizeFinishText(t.name) === finNorm
    );
    if (exact) return exact;

    // 2. Containment match
    const partial = nonSingle.find((t) => {
        const tf = normalizeFinishText(t.finish);
        const tn = normalizeFinishText(t.name);
        return (
            (tf && (tf.includes(finNorm) || finNorm.includes(tf))) ||
            (tn && (tn.includes(finNorm) || finNorm.includes(tn)))
        );
    });
    if (partial) return partial;

    // 3. Keyword shorthand matching (PVD GOLD, AB, BN, SS, CHINA, SATIN, Z.BLACK)
    let targetId = '';
    if (finNorm.includes('BN')) targetId = 'rc-bn-matt';
    else if (finNorm.includes('PVD') && finNorm.includes('MATT')) targetId = 'rc-pvd-matt';
    else if (finNorm.includes('PVD') || finNorm.includes('GOLD')) targetId = 'rc-pvd';
    else if (finNorm.includes('AB') && finNorm.includes('MATT')) targetId = 'rc-ab-matt';
    else if (finNorm.includes('AB')) targetId = 'rc-ab-glossy';
    else if (finNorm.includes('SS') && finNorm.includes('GLOSS')) targetId = 'rc-ss-glossy';
    else if (finNorm.includes('SS')) targetId = 'rc-ss-matt';
    else if (finNorm.includes('CHINA') && finNorm.includes('SPRAY')) targetId = 'rc-china-black-spray';
    else if (finNorm.includes('CHINA')) targetId = 'rc-china-black';
    else if (finNorm.includes('SATIN') || finNorm.includes('S BLACK')) targetId = 'rc-satin-black';
    else if (finNorm.includes('Z BLACK') || finNorm.includes('ZBLACK') || finNorm.includes('BLACK')) targetId = 'rc-z-black';

    if (targetId) {
        const byKeyword = list.find((t) => t.id === targetId);
        if (byKeyword) return byKeyword;
    }

    return fallbackToCommon ? (list.find((t) => t.id === 'rc-common') || list[0]) : null;
};

export const inferGroupForStage = (stageName) => {
    const s = String(stageName || '').toLowerCase();
    if (s.includes('machin') || s.includes('cut') || s.includes('turn')) return 'turning';
    if (s.includes('buff')) return 'buffing';
    if (s.includes('nick') || s.includes('pvd') || s.includes('black') || s.includes('dull') || s.includes('ab') || s.includes('bn') || s.includes('matt') || s.includes('gloss') || s.includes('lite')) return 'plating';
    if (s.includes('assemb')) return 'assembling';
    if (s.includes('pack')) return 'packaging';
    return 'all';
};

export const ROUTE_CARD_DEFAULT_FIELDS = [
    'size',
    'startDate',
    'partyName',
    'batchNumber',
    'qc',
    'inputQty',
    'pending',
    'rejection',
    'extra',
    'output',
    'rejectionReason',
    'supSign'
];
