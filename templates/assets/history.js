function jsonDifferences(before, after) {
    const leavesOf = (value, path = '', leaves = new Map()) => {
        const keys = null !== value && 'object' === typeof value ? Object.keys(value) : [];
        if (!keys.length) {
            leaves.set(path, value);
        }
        keys.forEach((key) => leavesOf(value[key], Array.isArray(value) ? `${path}[${key}]` : path ? `${path}.${key}` : key, leaves));

        return leaves;
    };

    const old = leavesOf(before);
    const current = leavesOf(after);

    return [...new Set([...old.keys(), ...current.keys()])]
        .filter((path) => old.has(path) !== current.has(path) || JSON.stringify(old.get(path)) !== JSON.stringify(current.get(path)))
        .map((path) => ({ path, before: old.get(path), after: current.get(path) }));
}

function apiDocHistory() {
    const storageKey = apiDocStorageKey('history');
    const visibleEntries = 15;
    const visibleDifferences = 50;
    const keptCharacters = 50_000;
    const shownCharacters = 200;
    const storedHistory = apiDocStorage.read(storageKey) ?? [];
    let isStored = true;

    const parse = (text) => {
        try {
            return JSON.parse(text);
        } catch (e) {
            return undefined;
        }
    };

    const pretty = (text) => {
        const value = parse(text);

        return undefined === value ? text : JSON.stringify(value, null, 2);
    };

    const save = (entries) => {
        isStored = apiDocStorage.write(storageKey, entries);

        return entries;
    };

    const entryOf = ({ pathName: path, method, parameters, requestBody, requestContentType }, duration, specSelectors) => {
        const response = specSelectors.responseFor(path, method);
        const url = new URL(specSelectors.requestFor(path, method)?.get('url') ?? path, location.href);
        const body = 'string' === typeof requestBody ? requestBody : null;

        return {
            id: `${Date.now()}-${Math.random()}`,
            at: Date.now(),
            method: method.toUpperCase(),
            path,
            url: decodeURI(url.pathname + url.search),
            parameters: JSON.parse(JSON.stringify(parameters ?? {})),
            requestBody: body?.slice(0, keptCharacters) ?? null,
            isRequestBodyCut: body?.length > keptCharacters,
            contentType: requestContentType ?? null,
            status: response.get('status') ?? null,
            duration: response.get('duration') ?? duration,
        };
    };

    const clearBodyEditor = (element) => apiDocWhenRendered(() => element.querySelector('textarea.body-param__text'), (editor) => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(editor, '');
        editor.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const restore = (entry, operation, system) => {
        const { specActions, oas3Actions, layoutActions } = system;
        const pathMethod = [entry.path, entry.method.toLowerCase()];

        specActions.clearResponse(...pathMethod);
        specActions.clearRequest(...pathMethod);
        operation.getIn(['operation', 'parameters'])?.forEach((parameter) => {
            specActions.changeParamByIdentity(pathMethod, parameter, entry.parameters[`${parameter.get('in')}.${parameter.get('name')}`], false);
        });
        if (entry.requestBody) {
            if (entry.contentType) {
                oas3Actions.setRequestContentType({ value: entry.contentType, pathMethod });
            }
            oas3Actions.setRequestBodyValue({ value: entry.requestBody, pathMethod });
        }
        apiDocTagsOf(operation).forEach((tag) => layoutActions.show(['operations', tag, operation.getIn(['operation', 'operationId']), 'try-it-out'], true));
        apiDocNavigation(system).openOperation(operation, (element) => {
            if (!entry.requestBody && operation.hasIn(['operation', 'requestBody'])) {
                clearBodyEditor(element);
            }
        });
    };

    const show = (value) => {
        const text = JSON.stringify(value) ?? 'absent';

        return text.length > shownCharacters ? `${text.slice(0, shownCharacters)}…` : text;
    };
    const latest = (apiDocSelectors) => (isStored && apiDocStorage.read(storageKey)) || apiDocSelectors.history();
    const statusOf = (entry) => null === entry.status ? 'No response' : String(entry.status);
    const isFailed = (entry) => null === entry.status || entry.status >= 400;
    const timeOf = (entry) => apiDocMoment(new Date(entry.at), 'medium');

    const requestDifferences = (previous, entry) => {
        const input = ({ parameters, requestBody }) => Object.fromEntries([...Object.entries(parameters), ['body', requestBody && (parse(requestBody) ?? requestBody)]]
            .filter(([, value]) => '' !== (value ?? '')));

        return jsonDifferences(input(previous), input(entry)).filter(({ path }) => path);
    };

    const Comparison = ({ React, previous, entry }) => {
        const h = React.createElement;
        const differences = React.useMemo(() => requestDifferences(previous, entry), [previous, entry]);
        const hidden = differences.length - visibleDifferences;

        const row = (label, before, after, isDifferent) => h('tr', { key: label, className: isDifferent ? 'is-different' : undefined },
            h('th', { scope: 'row' }, label),
            h('td', null, before),
            h('td', null, after));

        return h('div', { className: 'api-doc-history__comparison' },
            h('table', null,
                h('thead', null, h('tr', null, h('td', null), h('th', { scope: 'col' }, `Previous, ${timeOf(previous)}`), h('th', { scope: 'col' }, 'This one'))),
                h('tbody', null,
                    row('Status', statusOf(previous), statusOf(entry), previous.status !== entry.status),
                    row('Time', `${previous.duration} ms`, `${entry.duration} ms`, false),
                    differences.slice(0, visibleDifferences).map(({ path, before, after }) => row(path.replace(/^(path|query|header|cookie)\./, ''), show(before), show(after), true)))),
            !differences.length && h('p', null, 'Both requests sent the same values.'),
            hidden > 0 && h('p', null, `and ${hidden} more`));
    };

    const Entry = ({ system, entry, previous, operation, isOpen, onToggle, onRestore }) => {
        const { React } = system;
        const h = React.createElement;
        const [isComparing, setIsComparing] = React.useState(false);
        const parameters = Object.entries(entry.parameters).filter(([, value]) => '' !== (value ?? ''));
        const block = (title, text) => h(React.Fragment, null,
            h('h4', null, title),
            h('pre', { tabIndex: 0, 'aria-label': title }, pretty(text)));

        return h('li', { className: 'api-doc-history__entry' },
            h('button', { type: 'button', className: 'api-doc-history__summary', 'aria-expanded': isOpen, onClick: onToggle },
                h('svg', { className: 'api-doc-icon api-doc-chevron', viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false }, h('path', { d: 'M6 9l6 6 6-6' })),
                h('span', { className: 'api-doc-method', 'data-method': entry.method.toLowerCase() }, entry.method),
                h('span', { className: 'api-doc-history__request' }, entry.url),
                h('span', { className: 'api-doc-history__meta' },
                    h('span', { className: isFailed(entry) ? 'api-doc-history__failed' : undefined }, statusOf(entry)),
                    ` · ${entry.duration} ms · ${timeOf(entry)}`)),
            isOpen && h('div', { className: 'api-doc-history__details' },
                h('div', { className: 'api-doc-history__actions' },
                    operation && !entry.isRequestBodyCut
                        ? h('button', { type: 'button', className: 'api-doc-button api-doc-button--primary', onClick: () => onRestore(entry, operation) }, 'Open with these values')
                        : h('p', null, operation ? 'The request body was too long to keep, so this request can’t be opened again.' : 'This endpoint no longer exists.'),
                    previous && h('button', { type: 'button', className: 'api-doc-button', 'aria-expanded': isComparing, onClick: () => setIsComparing(!isComparing) }, 'Compare with previous')),
                isComparing && previous && h(Comparison, { React, previous, entry }),
                parameters.length > 0 && h(React.Fragment, null,
                    h('h4', null, 'Parameters'),
                    h('ul', null, parameters.map(([key, value]) => h('li', { key }, h('code', null, key.replace(/^[^.]+\./, '')), ` ${'string' === typeof value ? value : JSON.stringify(value)}`)))),
                entry.requestBody && block('Request body', entry.requestBody),
                entry.isRequestBodyCut && h('p', null, 'First 50 KB kept.')));
    };

    const History = (system) => {
        const { React, specSelectors, apiDocSelectors, apiDocActions } = system;
        const h = React.createElement;
        const dialog = React.useRef(null);
        const backdrop = useApiDocBackdrop(React, dialog);
        const heading = React.useRef(null);
        const undo = React.useRef(null);
        const clear = React.useRef(null);
        const [openId, setOpenId] = React.useState(null);
        const [cleared, setCleared] = React.useState(null);
        const entries = apiDocSelectors.history();
        const operations = specSelectors.operations();
        const operationsByKey = React.useMemo(() => new Map(operations.toArray().map((operation) => [apiDocOperationKey(operation), operation])), [operations]);
        const keyOf = ({ method, path }) => `${method} ${path}`;

        React.useEffect(() => {
            const button = document.querySelector('.api-doc-history-open');
            const open = () => {
                dialog.current.showModal();
                heading.current.focus();
            };
            button.hidden = false;
            button.addEventListener('click', open);

            return () => button.removeEventListener('click', open);
        }, []);

        const clearHistory = () => {
            setCleared(entries);
            apiDocActions.setHistory(save([]));
            requestAnimationFrame(() => undo.current.focus());
        };

        const undoClear = () => {
            apiDocActions.setHistory(save([...latest(apiDocSelectors), ...cleared].slice(0, visibleEntries)));
            setCleared(null);
            requestAnimationFrame(() => clear.current.focus());
        };

        const onRestore = (entry, operation) => {
            dialog.current.close();
            restore(entry, operation, system);
        };

        return h('dialog', {
            ref: dialog,
            className: 'api-doc-history',
            'aria-labelledby': 'api-doc-history-title',
            onClose: () => setCleared(null),
            ...backdrop,
        }, h('div', { className: 'api-doc-history__panel' },
            h('div', { className: 'api-doc-dialog__header' },
                h('h2', { id: 'api-doc-history-title', ref: heading, tabIndex: -1 }, 'Request history'),
                h('button', { type: 'button', className: 'api-doc-icon-button', 'aria-label': 'Close', onClick: () => dialog.current.close() }, '×')),
            h('div', { className: 'api-doc-history__content' },
                h('div', { className: 'api-doc-history__cleared' },
                    h('p', { role: 'status' }, cleared && 'History cleared.'),
                    cleared && h('button', { ref: undo, type: 'button', className: 'api-doc-button', onClick: undoClear }, 'Undo')),
                !entries.length && h('p', null, 'No requests yet. Requests you execute on this page appear here.'),
                h('ul', null, entries.map((entry, index) => h(Entry, {
                    key: entry.id,
                    system,
                    entry,
                    previous: entries.slice(index + 1).find((other) => keyOf(other) === keyOf(entry)),
                    operation: operationsByKey.get(keyOf(entry)),
                    isOpen: entry.id === openId,
                    onToggle: () => setOpenId(entry.id === openId ? null : entry.id),
                    onRestore,
                })))),
            h('div', { className: 'api-doc-history__footer' },
                h('p', null, `Last ${visibleEntries} requests, kept in this browser. Responses are not saved.`),
                !cleared && entries.length > 0 && h('button', { ref: clear, type: 'button', className: 'api-doc-button', onClick: clearHistory }, 'Clear history')),
        ));
    };

    return {
        afterLoad: (system) => apiDocStorage.listen(storageKey, (entries) => system.getSystem().apiDocActions.setHistory(entries)),
        components: { ApiDocHistory: History },
        statePlugins: {
            apiDoc: {
                actions: { setHistory: (entries) => ({ type: 'api_doc_history', payload: entries }) },
                reducers: { api_doc_history: (state, { payload }) => state.set('history', payload) },
                selectors: { history: (state) => state.get('history') ?? storedHistory },
            },
            spec: {
                wrapActions: {
                    executeRequest: (original, system) => async (request) => {
                        const startedAt = performance.now();
                        const result = await original(request);
                        const duration = Math.round(performance.now() - startedAt);
                        try {
                            const { specSelectors, apiDocSelectors, apiDocActions } = system.getSystem();
                            apiDocActions.setHistory(save([entryOf(request, duration, specSelectors), ...latest(apiDocSelectors)].slice(0, visibleEntries)));
                        } catch (e) {
                            console.warn('Request was not added to the history.', e);
                        }

                        return result;
                    },
                },
            },
        },
        wrapComponents: {
            BaseLayout: (Original, { React, getComponent }) => (props) => React.createElement(React.Fragment, null,
                React.createElement(Original, props),
                props.specSelectors.operations().size > 0 && React.createElement(getComponent('ApiDocHistory', true))),
        },
    };
}
