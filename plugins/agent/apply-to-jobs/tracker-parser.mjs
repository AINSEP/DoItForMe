const jobApplicationTypeId = 'job-application';
const maxTrackerRows = 500;
function cells({ line }) {
    return line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/)
        .map((cell) => cell.replaceAll('\\|', '|').trim());
}
function plain({ text }) {
    return text.replace(/\[([^\]]+)\]\((?:[^)]|\\\))+-?\)/g, '$1').replace(/<br\s*\/?>/gi, '\n').replace(/\*\*|__|\x60/g, '').trim();
}
function tableHeader({ line, separator }) {
    if (!line.includes('|') || !separator.includes('|'))
        return;
    const headings = cells({ line });
    const divider = cells({ line: separator });
    if (divider.length !== headings.length || !divider.every((cell) => /^:?-{3,}:?$/.test(cell)))
        return;
    return trackerColumns(headings.map((text) => plain({ text })));
}
function trackerColumns(headings) {
    const normalized = headings.map((text) => text.toLowerCase().replace(/[^a-z]/g, ''));
    const column = ({ names }) => normalized.findIndex((name) => names.includes(name));
    const columns = {
        company: column({ names: ['company', 'employer', 'organization'] }),
        role: column({ names: ['role', 'job', 'position', 'title', 'jobtitle'] }),
        status: column({ names: ['status', 'currentstatus', 'applicationstatus'] }),
        url: column({ names: ['url', 'link', 'posting', 'joburl'] }),
        req: column({ names: ['req', 'reqid', 'jobid', 'jobreqid', 'requisitionid'] }),
        ats: column({ names: ['ats', 'platform'] }),
        deadline: column({ names: ['deadline', 'closingdate'] }),
        pay: column({ names: ['pay', 'salary', 'compensation'] }),
        location: column({ names: ['location', 'schedule', 'locationschedule'] }),
        terms: column({ names: ['terms', 'keyterms'] }),
    };
    if ([columns.company, columns.role, columns.status].includes(-1))
        return;
    return { columns, width: headings.length };
}
const statusPatterns = [
    ['skipped', /^(?:skipped|declined|passed on)\b/],
    ['new', /^(?:new|not (?:yet )?applied|to apply)\b/],
    ['waiting-on-you', /\b(?:(?:not|never|likely|probably|possibly|maybe)\s+(?:yet\s+)?submitted|unconfirmed|unverified|not (?:yet )?confirmed|no (?:confirmation|proof)|not (?:yet )?ready to submit)\b/],
    ['waiting-on-you', /^submitted[\s(]*(?:likely|probably|possibly|maybe)\b/],
    ['ready-to-submit', /\b(?:ready (?:for you )?to submit|ready for submission)\b/],
    ['submitted', /(?:^|[.!]\s+)submitted(?=\s*(?:$|[.!(:—–-]|by\b|on\b|\d|confirmed\b|successfully\b))/],
    ['follow-up', /^(?:interview|follow[- ]up)\b/],
    ['done', /^(?:done|withdrawn|rejected|closed)\b/],
    ['drafting', /^(?:draft|drafting)\b/],
    ['screening', /^screen(?:ed|ing)?\b/],
    ['in-progress', /^in progress\b/],
];
function mapStatus({ text }) {
    const normalized = text.toLowerCase().replace(/^[^a-z]+/, '');
    if (!normalized)
        return 'new';
    return statusPatterns.find(([, pattern]) => pattern.test(normalized))?.[0] ?? 'waiting-on-you';
}
function sourceUrl({ row, columns }) {
    const cells = [row[columns.url], row[columns.role], row[columns.company]];
    return cells.join(' ').match(/https?:\/\/[^\s)\]<>]+/i)?.[0];
}
function fieldsFromRow({ row, columns, clean }) {
    const cell = (column) => clean(row[column] ?? '');
    const entries = [
        ['company', cell(columns.company)], ['role', cell(columns.role)], ['req-id', cell(columns.req)],
        ['ats', cell(columns.ats)], ['deadline', cell(columns.deadline)], ['pay', cell(columns.pay)],
        ['location-schedule', cell(columns.location)], ['key-terms', cell(columns.terms)],
    ];
    return Object.fromEntries(entries.filter(([, value]) => value).map(([key, value]) => [key, value.slice(0, 4_000)]));
}
function parseRow({ row, columns, line, csv = false }) {
    const clean = csv ? (text) => text.trim() : (text) => plain({ text });
    const fields = fieldsFromRow({ row, columns, clean });
    const { company, role } = fields;
    if (!company || !role)
        return;
    const trackerStatus = clean(row[columns.status] ?? '').slice(0, 15_900);
    const status = mapStatus({ text: trackerStatus });
    const input = {
        typeId: jobApplicationTypeId, title: `${role} · ${company}`.slice(0, 120), status, fields,
        sourceUrl: sourceUrl({ row, columns }) ?? null,
        ...(status === 'skipped' ? { reason: trackerStatus } : {}),
        ...(status === 'submitted' ? { evidence: `${csv ? 'CSV' : 'Markdown'} tracker: ${trackerStatus}` } : {}),
    };
    return { line, input, trackerStatus };
}
function parseTable({ lines, start, table, rows }) {
    let line = start;
    let ignored = 0;
    for (; line < lines.length; line++) {
        const content = lines[line] ?? '';
        if (!content.trim() || !content.includes('|'))
            break;
        const header = tableHeader({ line: content, separator: lines[line + 1] ?? '' });
        if (header)
            break;
        const row = cells({ line: content });
        const task = row.length === table.width ? parseRow({ row, columns: table.columns, line: line + 1 }) : undefined;
        if (task)
            rows.push(task);
        else
            ignored++;
        if (rows.length > maxTrackerRows)
            throw new Error(`Choose a tracker with up to ${maxTrackerRows} rows.`);
    }
    return { line, ignored };
}
function updateFence({ line, fence }) {
    const marker = /^\s*(\x60{3,}|~{3,})/.exec(line)?.[1]?.[0];
    return { marker, fence: marker && fence === marker ? undefined : fence ?? marker };
}
function parseCsvRows([headings = [], ...records]) {
    const table = trackerColumns(headings);
    const rows = table ? records.flatMap((row, index) => {
        const task = row.length === table.width && parseRow({ row, columns: table.columns, line: index + 2, csv: true });
        return task ? [task] : [];
    }) : [];
    if (!rows.length)
        throw new Error('No CSV tracker rows found. Include Company, Role, and Status columns.');
    return { rows, ignored: records.length - rows.length };
}
export function parseTracker({ markdown, csvRows }) {
    if (csvRows) return parseCsvRows(csvRows);
    const lines = markdown.split(/\r?\n/);
    const rows = [];
    let ignored = 0;
    let fence;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? '';
        const state = updateFence({ line, fence });
        fence = state.fence;
        if (fence || state.marker)
            continue;
        const table = tableHeader({ line, separator: lines[i + 1] ?? '' });
        if (!table)
            continue;
        const result = parseTable({ lines, start: i + 2, table, rows });
        ignored += result.ignored;
        i = result.line - 1;
    }
    if (!rows.length)
        throw new Error('No tracker rows found. Choose a markdown table with Company, Role, and Status columns.');
    return { rows, ignored };
}
