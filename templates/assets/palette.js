function searchApi(query, entries) {
    const needle = query.trim().toLowerCase();
    const words = needle.split(/\s+/).filter(Boolean);
    const rank = ({ name, deprecated }) => {
        const lowerName = name.toLowerCase();
        const match = lowerName === needle ? 0 : lowerName.startsWith(needle) ? 1 : 2;

        return deprecated ? match + 3 : match;
    };

    return words.length
        ? entries.filter(({ text }) => words.every((word) => text.toLowerCase().includes(word))).sort((a, b) => rank(a) - rank(b))
        : [];
}

function apiDocTagsOf(operation) {
    const tags = operation.getIn(['operation', 'tags'])?.toArray() ?? [];

    return tags.length ? [...new Set(tags)] : ['default'];
}

function countTags(operations) {
    const counts = new Map();
    operations.flatMap(apiDocTagsOf).forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1));

    return [...counts];
}

function apiDocWhenRendered(find, then, frames = 90) {
    const element = find();
    if (element) {
        then(element);
    } else if (frames) {
        requestAnimationFrame(() => apiDocWhenRendered(find, then, frames - 1));
    }
}

function apiDocHoldInView(find, milliseconds = 600) {
    const hold = new AbortController();
    // Deferred: the key press that got us here is still on its way to window.
    setTimeout(() => ['wheel', 'touchmove', 'pointerdown', 'keydown'].forEach((type) => window.addEventListener(type, () => hold.abort(), { signal: hold.signal, passive: true })));
    setTimeout(() => hold.abort(), milliseconds);

    const scroll = () => {
        if (!hold.signal.aborted) {
            find()?.scrollIntoView({ block: 'start' });
            requestAnimationFrame(scroll);
        }
    };
    scroll();
}

const apiDocFindTag = (tag) => document.querySelector(`.opblock-tag[data-tag="${CSS.escape(tag)}"]`);

const apiDocFindOperation = (tag, operationId) => apiDocFindTag(tag)?.closest('.opblock-tag-section')
    .querySelector(`.opblock[id$="-${CSS.escape(operationId)}"]`);

function useApiDocBackdrop(React, dialog) {
    const isPressed = React.useRef(false);

    return {
        onMouseDown: ({ target }) => {
            isPressed.current = target === dialog.current;
        },
        onClick: ({ target }) => isPressed.current && target === dialog.current && dialog.current.close(),
    };
}

function apiDocPopover(trigger, panel, { follows = false } = {}) {
    const place = () => {
        const { right, bottom } = trigger.getBoundingClientRect();
        panel.style.top = `${bottom + 6}px`;
        panel.style.right = `${document.documentElement.clientWidth - right}px`;
    };
    const controls = () => [...panel.querySelectorAll('button, input')].filter((control) => control.checkVisibility());
    const onMove = follows ? place : () => panel.hidePopover();

    const onBeforeToggle = ({ newState }) => {
        if ('open' === newState) {
            place();
        }
    };
    const onToggle = ({ newState }) => {
        const isOpen = 'open' === newState;
        trigger.setAttribute('aria-expanded', String(isOpen));
        ['scroll', 'resize'].forEach((type) => window[isOpen ? 'addEventListener' : 'removeEventListener'](type, onMove));
        if (isOpen) {
            controls()[0]?.focus({ preventScroll: true });
        }
    };
    const onFocusOut = ({ relatedTarget }) => {
        if (relatedTarget && trigger !== relatedTarget && !panel.contains(relatedTarget)) {
            panel.hidePopover();
        }
    };
    const onKeyDown = (event) => {
        const items = controls();
        const index = items.indexOf(document.activeElement);
        const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: -1 }[event.key];
        if (undefined !== next && 'menuitem' === items[0]?.getAttribute('role')) {
            event.preventDefault();
            items.at(next % items.length).focus();
        }
    };
    const listeners = { beforetoggle: onBeforeToggle, toggle: onToggle, focusout: onFocusOut, keydown: onKeyDown };

    trigger.popoverTargetElement = panel;
    Object.entries(listeners).forEach(([type, listener]) => panel.addEventListener(type, listener));

    return () => {
        Object.entries(listeners).forEach(([type, listener]) => panel.removeEventListener(type, listener));
        ['scroll', 'resize'].forEach((type) => window.removeEventListener(type, onMove));
    };
}

function apiDocNavigation(system) {
    const { specSelectors, layoutSelectors, layoutActions, apiDocActions } = system;

    const openOperation = (operation, onOpen = () => {}) => {
        const operationId = operation.getIn(['operation', 'operationId']);
        const listedTag = apiDocListedTag(specSelectors, operation);
        const tag = listedTag ?? apiDocTagsOf(operation)[0];
        if (!listedTag) {
            apiDocActions.clearFilters();
        }

        layoutActions.show(['operations-tag', tag], true);
        layoutActions.show(['operations', tag, operationId], true);
        layoutActions.scrollToVirtualizedOperation(['operations', tag, operationId]);
        apiDocWhenRendered(
            () => apiDocFindOperation(tag, operationId),
            (element) => {
                layoutActions.clearScrollToVirtualizedOperation();
                apiDocHoldInView(() => apiDocFindOperation(tag, operationId));
                element.querySelector('.opblock-summary-control').focus({ preventScroll: true });
                onOpen(element);
            },
        );
    };

    const openTag = (tag) => {
        const find = () => apiDocFindTag(tag);
        if (!specSelectors.taggedOperations().has(tag)) {
            apiDocActions.clearFilters();
        }

        layoutActions.show(['operations-tag', tag], true);
        apiDocWhenRendered(find, (element) => {
            apiDocHoldInView(find);
            element.querySelector('button').focus({ preventScroll: true });
        });
    };

    const openSchema = (name) => {
        const path = ['components', 'schemas'];
        if (!specSelectors.taggedOperations().size) {
            apiDocActions.clearFilters();
        }
        if (!layoutSelectors.isShown(path, false)) {
            layoutActions.show(path, true);
        }
        apiDocWhenRendered(
            () => document.querySelector(`#model-${CSS.escape(name)} .model-box-control`),
            (control) => {
                if ('false' === control.getAttribute('aria-expanded')) {
                    control.click();
                }
                apiDocWhenRendered(
                    () => document.querySelector(`#model-${CSS.escape(name)} .model-box-control[aria-expanded="true"]`),
                    (expanded) => {
                        apiDocHoldInView(() => expanded.closest('.model-container'));
                        expanded.focus({ preventScroll: true });
                    },
                );
            },
        );
    };

    return { openOperation, openTag, openSchema };
}

function apiDocPalette() {
    const visibleResults = 20;
    const visibleRecent = 5;
    const isMac = /mac/i.test(navigator.platform);

    const isTyping = (event) => {
        const element = event.composedPath()[0];

        return element.isContentEditable || element.matches?.('input, textarea, select');
    };

    const Palette = (props) => {
        const { React, specSelectors, apiDocSelectors } = props;
        const h = React.createElement;
        const [query, setQuery] = React.useState('');
        const [active, setActive] = React.useState(0);
        const dialog = React.useRef(null);
        const backdrop = useApiDocBackdrop(React, dialog);
        const operations = specSelectors.operations();
        const definitions = specSelectors.definitions();

        const endpoints = React.useMemo(() => operations.toArray().map((operation) => ({
            id: `api-doc-option-${operation.getIn(['operation', 'operationId'])}`,
            key: apiDocOperationKey(operation),
            name: operation.get('path'),
            method: operation.get('method'),
            summary: operation.getIn(['operation', 'summary']),
            deprecated: true === operation.getIn(['operation', 'deprecated']),
            text: [apiDocOperationKey(operation), operation.getIn(['operation', 'summary']), ...apiDocTagsOf(operation)].join(' '),
            open: () => apiDocNavigation(props).openOperation(operation),
        })), [operations]);
        const tags = React.useMemo(() => countTags(operations.toArray()).map(([name, count], index) => ({
            id: `api-doc-option-tag-${index}`,
            name,
            count,
            text: name,
            open: () => apiDocNavigation(props).openTag(name),
        })), [operations]);
        const schemas = React.useMemo(() => definitions.keySeq().toArray().map((name) => ({
            id: `api-doc-option-schema-${name}`,
            name,
            text: name,
            open: () => apiDocNavigation(props).openSchema(name),
        })), [definitions]);

        const pick = (keys) => keys.map((key) => endpoints.find((endpoint) => key === endpoint.key)).filter(Boolean);
        const favorites = apiDocSelectors.favorites();
        const recent = [...new Set(apiDocSelectors.history().map(({ method, path }) => `${method} ${path}`))]
            .filter((key) => !favorites.includes(key)).slice(0, visibleRecent);
        const isSearching = query.trim().length > 0;
        const groups = (isSearching
            ? [['Tags', searchApi(query, tags)], ['Endpoints', searchApi(query, endpoints)], ['Schemas', searchApi(query, schemas)]]
            : [['Favorites', pick(favorites)], ['Recent', pick(recent)]]
        ).filter(([, results]) => results.length).map(([title, results]) => ({
            title,
            results: results.slice(0, visibleResults),
            hidden: Math.max(0, results.length - visibleResults),
        }));
        const options = groups.flatMap(({ results }) => results);
        const total = groups.reduce((count, { results, hidden }) => count + results.length + hidden, 0);
        const current = options[active];

        React.useEffect(() => {
            const button = document.querySelector('.api-doc-search');
            const open = () => {
                setQuery('');
                setActive(0);
                dialog.current.showModal();
            };
            const openByKey = (event) => {
                if (event.defaultPrevented || event.isComposing || document.querySelector(':modal')) {
                    return;
                }

                const isCommand = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && 'k' === event.key.toLowerCase();
                const isSlash = '/' === event.key && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event);
                if (isCommand || isSlash) {
                    event.preventDefault();
                    open();
                }
            };

            button.querySelector('kbd').textContent = isMac ? '⌘K' : 'Ctrl K';
            button.hidden = false;
            button.addEventListener('click', open);
            document.addEventListener('keydown', openByKey);

            return () => {
                button.removeEventListener('click', open);
                document.removeEventListener('keydown', openByKey);
            };
        }, []);

        React.useEffect(() => {
            if (current && dialog.current.open) {
                document.getElementById(current.id)?.scrollIntoView({ block: 'nearest' });
            }
        }, [current?.id]);

        const choose = (option) => {
            dialog.current.close();
            option.open();
        };

        const move = (event) => {
            if (event.nativeEvent.isComposing) {
                return;
            }

            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (step && options.length) {
                event.preventDefault();
                setActive((active + step + options.length) % options.length);
            } else if ('Enter' === event.key) {
                event.preventDefault();
                if (current) {
                    choose(current);
                }
            }
        };

        const renderOption = (option) => h('div', {
            key: option.id,
            id: option.id,
            role: 'option',
            'aria-selected': option === current,
            className: `api-doc-palette__option${option.method ? '' : ' api-doc-palette__option--plain'}`,
            onClick: () => choose(option),
            onMouseMove: () => setActive(options.indexOf(option)),
        },
            option.method && h('span', { className: 'api-doc-method', 'data-method': option.method }, option.method.toUpperCase()),
            h('span', { className: 'api-doc-palette__name' },
                option.name.split(/(?=\/)/).map((part, index) => h(React.Fragment, { key: index }, index > 0 && h('wbr'), part))),
            option.count && h('span', { className: 'api-doc-palette__count' }, `${option.count} ${1 === option.count ? 'endpoint' : 'endpoints'}`),
            option.deprecated && h('span', { className: 'api-doc-badge' }, 'Deprecated'),
            option.summary && h('span', { className: 'api-doc-palette__summary' }, option.summary));

        const emptyText = isSearching ? `Nothing matches “${query.trim()}”.` : 'Type a path, a summary, a tag or a schema name.';

        return h('dialog', {
            ref: dialog,
            className: 'api-doc-palette',
            'aria-label': 'Go to endpoint, tag or schema',
            ...backdrop,
        }, h('div', { className: 'api-doc-palette__panel' },
            h('input', {
                type: 'text',
                role: 'combobox',
                autoComplete: 'off',
                spellCheck: false,
                placeholder: 'Go to endpoint, tag or schema',
                'aria-label': 'Go to endpoint, tag or schema',
                'aria-expanded': options.length > 0,
                'aria-controls': 'api-doc-palette-results',
                'aria-autocomplete': 'list',
                'aria-activedescendant': current?.id,
                value: query,
                onChange: (event) => {
                    setQuery(event.target.value);
                    setActive(0);
                },
                onKeyDown: move,
            }),
            h('p', { className: 'api-doc-palette__status', role: 'status' },
                !options.length ? emptyText : isSearching ? `${total} ${1 === total ? 'result' : 'results'}` : ''),
            h('div', { id: 'api-doc-palette-results', className: 'api-doc-palette__results', role: 'listbox', 'aria-label': 'Results' },
                groups.map(({ title, results, hidden }) => h('div', { key: title, role: 'group', 'aria-label': title },
                    h('p', { className: 'api-doc-palette__title', 'aria-hidden': true }, title),
                    results.map(renderOption),
                    hidden > 0 && h('p', { className: 'api-doc-palette__more', 'aria-hidden': true }, `and ${hidden} more, keep typing`)))),
            h('p', { className: 'api-doc-palette__keys', 'aria-hidden': true }, '↑↓ move   Enter open   Esc close'),
        ));
    };

    return {
        components: { ApiDocPalette: Palette },
        wrapComponents: {
            BaseLayout: (Original, { React, getComponent }) => (props) => React.createElement(React.Fragment, null,
                React.createElement(Original, props),
                props.specSelectors.operations().size > 0 && React.createElement(getComponent('ApiDocPalette', true))),
        },
    };
}
