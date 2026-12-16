const apiDocStorage = {
    read: (key) => {
        try {
            const value = JSON.parse(localStorage.getItem(key));

            return Array.isArray(value) ? value : null;
        } catch (e) {
            return null;
        }
    },
    write: (key, value) => {
        try {
            localStorage.setItem(key, JSON.stringify(value));

            return true;
        } catch (e) {
            return false;
        }
    },
    listen: (key, update) => window.addEventListener('storage', (event) => {
        if (null === event.key || key === event.key) {
            update(apiDocStorage.read(key) ?? []);
        }
    }),
};

const apiDocStorageKey = (name) => `better-api-doc:${location.pathname}:${name}`;

const apiDocFavoritesTag = 'Favorites';

const apiDocOperationKey = (operation) => `${operation.get('method').toUpperCase()} ${operation.get('path')}`;

const apiDocListedTag = (specSelectors, operation) => {
    const tags = specSelectors.taggedOperations();
    const key = apiDocOperationKey(operation);

    return apiDocTagsOf(operation).find((tag) => tags.getIn([tag, 'operations'])?.some((listed) => key === apiDocOperationKey(listed)));
};

const apiDocMethods = ['get', 'post', 'put', 'patch', 'delete'];

const apiDocNoFilters = { methods: [], deprecated: 'all', isNewOnly: false };

function filtersFromQuery(search) {
    const query = new URLSearchParams(search);
    const deprecated = query.get('deprecated');

    return {
        text: query.get('q') ?? '',
        methods: (query.get('method') ?? '').toLowerCase().split(',').filter((method) => apiDocMethods.includes(method)),
        deprecated: ['hide', 'only'].includes(deprecated) ? deprecated : apiDocNoFilters.deprecated,
        isNewOnly: '1' === query.get('new'),
    };
}

function queryFromFilters({ text, methods, deprecated, isNewOnly }, search) {
    const query = new URLSearchParams(search);
    const values = { q: text, method: methods.join(','), deprecated: 'all' === deprecated ? '' : deprecated, new: isNewOnly ? '1' : '' };
    Object.entries(values).forEach(([key, value]) => value ? query.set(key, value) : query.delete(key));

    return query.size ? `?${query.toString().replaceAll('%2C', ',')}` : '';
}

function apiDocEndpoints({ isNew }) {
    const favoritesKey = apiDocStorageKey('favorites');
    const narrow = window.matchMedia('(max-width: 860.98px)');
    const deprecatedOptions = { all: 'All', hide: 'Active', only: 'Deprecated' };
    const { text: linkedText, ...linkedFilters } = filtersFromQuery(location.search);

    const storedFavorites = apiDocStorage.read(favoritesKey) ?? [];
    let isStored = true;
    let skipsHash = false;

    const toggled = (values, value) => values.includes(value) ? values.filter((other) => other !== value) : [...values, value];

    const isDeprecated = (operation) => true === operation.getIn(['operation', 'deprecated']);

    const matches = ({ methods, deprecated, isNewOnly }, operation) => (!methods.length || methods.includes(operation.get('method')))
        && ('all' === deprecated || ('only' === deprecated) === isDeprecated(operation))
        && (!isNewOnly || isNew(operation));

    const countOf = ({ methods, deprecated, isNewOnly }) => methods.length + ('all' === deprecated ? 0 : 1) + (isNewOnly ? 1 : 0);

    const opensSections = (filters, text) => filters.methods.length > 0 || 'only' === filters.deprecated || filters.isNewOnly || text?.length > 0;

    const withFavorites = (tags, favorites) => {
        const listed = tags.toList().flatMap((tag) => tag.get('operations'));
        const operations = listed.clear().concat(favorites.map((key) => listed.find((operation) => key === apiDocOperationKey(operation))).filter(Boolean));

        return operations.size
            ? tags.clear().set(apiDocFavoritesTag, tags.first().delete('tagDetails').set('operations', operations)).concat(tags)
            : tags;
    };

    const operationById = (system, operationId) => system.getSystem().specSelectors.operations()
        .find((operation) => operationId === operation.getIn(['operation', 'operationId']));

    const filteredTag = 'operations-tag-filtered';

    const shownKey = (system, key) => {
        const { apiDocSelectors, layoutSelectors } = system.getSystem();
        const filters = [apiDocSelectors.filters(), layoutSelectors.currentFilter()];

        return 'operations-tag' === key[0] && opensSections(...filters)
            ? [filteredTag, JSON.stringify(filters), key[1]]
            : key;
    };

    const linkedOperation = () => {
        try {
            return decodeURIComponent(location.hash).split('/').slice(1);
        } catch (e) {
            return [];
        }
    };

    const revealLinkedOperation = (system, isPageLoad) => {
        const [linkedTag, operationId] = linkedOperation();
        const operation = operationId && operationById(system, operationId);
        const listedTag = operation && apiDocListedTag(system.specSelectors, operation);
        if (operation && !listedTag) {
            apiDocNavigation(system.getSystem()).openOperation(operation);
        } else if (operation && isPageLoad) {
            const find = () => apiDocFindOperation(linkedTag, operationId) ?? apiDocFindOperation(listedTag, operationId);
            apiDocWhenRendered(find, () => apiDocHoldInView(find));
        }
    };

    const focusFilter = () => document.querySelector('.operation-filter-input').focus({ preventScroll: true });

    const clearButton = (h, apiDocActions, props = {}) => h('button', {
        type: 'button',
        className: 'api-doc-link-button',
        onClick: () => {
            apiDocActions.clearFilters();
            focusFilter();
        },
        ...props,
    }, 'Clear filters');

    return {
        afterLoad: (system) => {
            apiDocStorage.listen(favoritesKey, (favorites) => system.getSystem().apiDocActions.setFavorites(favorites));
            if (linkedText) {
                system.getSystem().layoutActions.updateFilter(linkedText);
            }
        },
        components: {
            ApiDocFavorite: ({ path: specPath, apiDocSelectors, apiDocActions, React }) => {
                const h = React.createElement;
                const key = `${specPath.get(2).toUpperCase()} ${specPath.get(1)}`;
                const isFavorite = apiDocSelectors.favorites().includes(key);

                const toggle = ({ currentTarget: button }) => {
                    const favorites = [...document.querySelectorAll(`[id^="operations-${apiDocFavoritesTag}-"] .api-doc-star`)];
                    const index = favorites.indexOf(button);
                    apiDocActions.toggleFavorite(key);
                    if (-1 !== index) {
                        const next = favorites[index + 1] ?? favorites[index - 1] ?? document.querySelector('.operation-filter-input');
                        requestAnimationFrame(() => next.focus());
                    }
                };

                return h('button', { type: 'button', className: 'api-doc-star', 'aria-pressed': isFavorite, 'aria-label': `Favorite: ${key}`, 'data-tooltip': 'Favorite', onClick: toggle },
                    h('svg', { viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false },
                        h('path', { d: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z' })));
            },
        },
        statePlugins: {
            apiDoc: {
                actions: {
                    setFilters: (filters) => ({ type: 'api_doc_filters', payload: filters }),
                    changeFilters: (changes) => ({ apiDocActions, apiDocSelectors }) => {
                        apiDocActions.setFilters({ ...apiDocSelectors.filters(), ...changes });
                    },
                    clearFilters: () => ({ apiDocActions, layoutActions }) => {
                        apiDocActions.setFilters(apiDocNoFilters);
                        layoutActions.updateFilter('');
                    },
                    setFavorites: (favorites) => ({ type: 'api_doc_favorites', payload: favorites }),
                    toggleFavorite: (key) => ({ apiDocActions, apiDocSelectors }) => {
                        const shown = apiDocSelectors.favorites();
                        const others = ((isStored && apiDocStorage.read(favoritesKey)) || shown).filter((other) => other !== key);
                        const favorites = shown.includes(key) ? others : [...others, key];
                        isStored = apiDocStorage.write(favoritesKey, favorites);
                        apiDocActions.setFavorites(favorites);
                    },
                },
                reducers: {
                    api_doc_filters: (state, { payload }) => state.set('filters', payload),
                    api_doc_favorites: (state, { payload }) => state.set('favorites', payload),
                },
                selectors: {
                    filters: (state) => state.get('filters') ?? linkedFilters,
                    favorites: (state) => state.get('favorites') ?? storedFavorites,
                },
            },
            spec: {
                wrapSelectors: {
                    taggedOperations: (original, system) => (state, ...args) => {
                        const { apiDocSelectors } = system.getSystem();
                        const filters = apiDocSelectors.filters();
                        const tags = original(...args)
                            .map((tag) => tag.update('operations', (operations) => operations.filter((operation) => matches(filters, operation)).sortBy(isDeprecated)))
                            .filter((tag) => tag.get('operations').size);

                        return withFavorites(tags, apiDocSelectors.favorites());
                    },
                },
            },
            layout: {
                wrapActions: {
                    show: (original, system) => (key, ...args) => original(shownKey(system, key), ...args),
                },
                wrapSelectors: {
                    isShown: (original, system) => (state, thing, byDefault) => {
                        const key = shownKey(system, [thing].flat());
                        const isOpen = filteredTag === key[0] || ('operations-tag' === key[0] && apiDocFavoritesTag === key[1]);

                        return original(key, isOpen ? true : byDefault);
                    },
                    urlHashArrayFromIsShownKey: (original, system) => (state, key) => {
                        if (skipsHash) {
                            return [];
                        }

                        const [type, tag, operationId] = filteredTag === key[0] ? ['operations-tag', key[2]] : key;
                        if (filteredTag === key[0] && apiDocFavoritesTag !== tag) {
                            return [tag];
                        }
                        if (apiDocFavoritesTag !== tag) {
                            return original(key);
                        }

                        return 'operations' === type ? [apiDocTagsOf(operationById(system, operationId))[0], operationId] : [];
                    },
                },
            },
        },
        wrapComponents: {
            FilterContainer: (Original, { React, getSystem }) => (props) => {
                const h = React.createElement;
                const { specSelectors, layoutSelectors, layoutActions, apiDocSelectors, apiDocActions } = props;
                const [isNarrow, setIsNarrow] = React.useState(() => narrow.matches);
                const strip = React.useRef(null);
                const trigger = React.useRef(null);
                const panel = React.useRef(null);
                const operations = specSelectors.operations();
                const filters = apiDocSelectors.filters();
                const text = layoutSelectors.currentFilter();
                const query = 'string' === typeof text ? text : '';
                const count = countOf(filters);
                const tags = specSelectors.taggedOperations();
                const visible = new Set(tags.toList().flatMap((tag) => tag.get('operations')).map(apiDocOperationKey)).size;
                const isFiltered = count > 0 || query.length > 0;
                const openTags = tags.keySeq().map((tag) => ['operations-tag', tag])
                    .filter((key) => layoutSelectors.isShown(key, false)).toArray();

                React.useEffect(() => {
                    const update = () => setIsNarrow(narrow.matches);
                    narrow.addEventListener('change', update);

                    return () => narrow.removeEventListener('change', update);
                }, []);

                React.useEffect(() => isNarrow ? apiDocPopover(trigger.current, panel.current, { follows: true }) : undefined, [isNarrow]);

                React.useEffect(() => {
                    const bars = [document.querySelector('.api-doc-header'), strip.current];
                    const measure = () => {
                        const height = bars.filter((bar) => 'sticky' === getComputedStyle(bar).position).reduce((sum, bar) => sum + bar.offsetHeight, 0);
                        document.documentElement.style.setProperty('--doc-sticky-height', `${height}px`);
                    };
                    const observer = new ResizeObserver(measure);
                    bars.forEach((bar) => observer.observe(bar));
                    window.addEventListener('resize', measure);

                    return () => {
                        observer.disconnect();
                        window.removeEventListener('resize', measure);
                    };
                }, []);

                React.useEffect(() => {
                    const sync = () => {
                        const search = queryFromFilters({ ...filters, text: query }, location.search);
                        if (search !== location.search) {
                            history.replaceState(history.state, '', `${location.pathname}${search}${location.hash}`);
                        }
                    };
                    sync();
                    window.addEventListener('popstate', sync);

                    return () => window.removeEventListener('popstate', sync);
                }, [filters, query]);

                React.useEffect(() => {
                    const reveal = () => revealLinkedOperation(getSystem());
                    revealLinkedOperation(getSystem(), true);
                    window.addEventListener('hashchange', reveal);

                    return () => window.removeEventListener('hashchange', reveal);
                }, [operations.size > 0]);

                const countText = [isFiltered ? `${visible} of ${operations.size}` : operations.size, h('span', { key: 'unit', className: isFiltered ? 'api-doc-visually-hidden' : undefined }, ' endpoints')];
                const result = h('div', { className: 'api-doc-filters__result' },
                    h('p', { role: 'status' }, countText),
                    clearButton(h, apiDocActions, { hidden: !isFiltered || !visible }),
                    h('button', {
                        type: 'button',
                        className: 'api-doc-link-button api-doc-link-button--quiet',
                        hidden: !openTags.length,
                        onClick: () => {
                            openTags.forEach((key, index) => {
                                skipsHash = index < openTags.length - 1;
                                layoutActions.show(key, false);
                            });
                            focusFilter();
                        },
                    }, 'Collapse all'));

                return h(React.Fragment, null,
                    h('div', { ref: strip, className: 'api-doc-filters' },
                        h('div', { className: 'api-doc-filters__text' },
                            h('label', null, h('span', { className: 'api-doc-visually-hidden' }, 'Filter list'), h(Original, props)),
                            query && h('button', {
                                type: 'button',
                                className: 'api-doc-filters__clear-text',
                                'aria-label': 'Clear the text filter',
                                onClick: () => {
                                    layoutActions.updateFilter('');
                                    focusFilter();
                                },
                            }, '×')),
                        isNarrow && h('button', { ref: trigger, type: 'button', className: 'api-doc-button api-doc-filters__toggle', 'aria-expanded': false },
                            'Filters', count > 0 && h('span', { className: 'api-doc-count' }, count, h('span', { className: 'api-doc-visually-hidden' }, ' active')),
                            h('svg', { className: 'api-doc-icon api-doc-chevron', viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false }, h('path', { d: 'M6 9l6 6 6-6' }))),
                        h('div', { ref: panel, key: isNarrow, className: `api-doc-filters__controls${isNarrow ? ' api-doc-popover' : ''}`, popover: isNarrow ? 'auto' : undefined },
                            h('div', { className: 'api-doc-segments', role: 'group', 'aria-label': 'Methods' },
                                apiDocMethods.filter((method) => operations.some((operation) => method === operation.get('method'))).map((method) => h('button', {
                                    key: method,
                                    type: 'button',
                                    className: 'api-doc-segment',
                                    'data-method': method,
                                    'aria-pressed': filters.methods.includes(method),
                                    onClick: () => apiDocActions.changeFilters({ methods: toggled(filters.methods, method) }),
                                }, method.toUpperCase()))),
                            h('div', { className: 'api-doc-segments', role: 'radiogroup', 'aria-label': 'Deprecated endpoints' },
                                Object.entries(deprecatedOptions).map(([value, label]) => h('label', { key: value, className: 'api-doc-segment' },
                                    h('input', {
                                        type: 'radio',
                                        name: 'api-doc-deprecated',
                                        className: 'api-doc-visually-hidden',
                                        checked: value === filters.deprecated,
                                        onChange: () => apiDocActions.changeFilters({ deprecated: value }),
                                    }), label))),
                            operations.some(isNew) && h('div', { className: 'api-doc-segments' },
                                h('button', { type: 'button', className: 'api-doc-segment', 'aria-pressed': filters.isNewOnly, onClick: () => apiDocActions.changeFilters({ isNewOnly: !filters.isNewOnly }) }, 'New only')),
                            isNarrow && isFiltered && h('div', { className: 'api-doc-filters__summary' },
                                h('p', null, countText),
                                clearButton(h, apiDocActions, {
                                    onClick: () => {
                                        apiDocActions.clearFilters();
                                        panel.current.querySelector('button').focus();
                                    },
                                }))),
                        !isNarrow && result),
                    isNarrow && h('div', { className: 'wrapper' }, result),
                );
            },
            operations: (Original, { React, apiDocActions }) => (props) => {
                const h = React.createElement;

                return props.specSelectors.taggedOperations().size || !props.specSelectors.operations().size
                    ? h(Original, props)
                    : h('div', { className: 'api-doc-no-endpoints' },
                        h('p', null, 'No endpoints match these filters.'),
                        clearButton(h, apiDocActions, { className: 'api-doc-button' }));
            },
            OperationSummary: (Original, { React, getComponent }) => (props) => React.createElement(Original, {
                ...props,
                getComponent: (name, ...rest) => 'JumpToPath' === name ? getComponent('ApiDocFavorite', true) : props.getComponent(name, ...rest),
            }),
            OperationSummaryPath: (Original, system) => (props) => {
                const { operationProps } = props;
                const isFavoriteRow = apiDocFavoritesTag === operationProps.get('tag');

                return system.React.createElement(Original, {
                    ...props,
                    operationProps: isFavoriteRow
                        ? operationProps.set('tag', apiDocTagsOf(operationById(system, operationProps.get('operationId')))[0])
                        : operationProps,
                });
            },
        },
    };
}
