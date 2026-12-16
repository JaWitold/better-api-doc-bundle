function apiDocChanges(recentChanges) {
    const week = 7 * 24 * 60 * 60 * 1000;
    const { generatedAt, since, operations } = recentChanges ?? {};
    const shownFor = since ? Math.max(week, Date.parse(generatedAt) - Date.parse(since)) : week;
    const isRecent = Date.now() - Date.parse(generatedAt) < shownFor;
    const changedOperations = isRecent ? operations : {};

    return {
        changedSince: since ? `since ${new Date(since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : 'recently',
        changeOf: (method, path) => changedOperations[`${method.toUpperCase()} ${path}`],
        isNew: (operation) => 'new' === changedOperations[apiDocOperationKey(operation)]?.type,
    };
}

function pathParts(path) {
    return path.match(/^\/v[\d.]+(?=\/)|\/|\{[^}]*\}|[^/{]+/g) ?? [];
}

function formatBytes(bytes) {
    const units = ['B', 'KB', 'MB', 'GB'];
    const power = Math.min(units.length - 1, Math.floor(Math.log2(Math.max(1, bytes)) / 10));
    const value = bytes / 1024 ** power;

    return `${power && value < 10 ? value.toFixed(1) : Math.round(value)} ${units[power]}`;
}

function apiDocLayout(validateBody, { changedSince, changeOf, isNew }) {
    const visibleDifferences = 5;
    const visibleChanges = 5;
    const copyFeedbackMilliseconds = 1500;
    const executingLabelDelay = 150;
    const highlightedCharacters = 100_000;
    const changeLabels = { new: 'New', updated: 'Updated', deprecated: 'Deprecated' };

    const copyText = async (text) => {
        if (navigator.clipboard) {
            return navigator.clipboard.writeText(text);
        }

        const focused = document.activeElement;
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.append(textarea);
        textarea.select();
        const isCopied = document.execCommand('copy');
        textarea.remove();
        focused?.focus({ preventScroll: true });
        if (!isCopied) {
            throw new Error('The browser refused to copy.');
        }
    };

    const typeName = (specPath) => {
        const [, path, method, part, code] = specPath.toJS();
        const words = [
            method,
            ...path.replace(/^\/v[\d.]+/, '').replace(/\{/g, 'by-').split(/[^A-Za-z0-9]+/),
            ...('requestBody' === part ? ['request'] : ['response', code.startsWith('2') ? '' : code]),
        ];

        return words.filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join('');
    };

    const CopyButton = ({ React, textOf, label = 'Copy', name, className = '' }) => {
        const h = React.createElement;
        const [feedback, setFeedback] = React.useState('');
        const timer = React.useRef(null);

        React.useEffect(() => () => clearTimeout(timer.current), []);

        const copy = async () => {
            try {
                await copyText(textOf());
                setFeedback('Copied ✓');
            } catch (e) {
                console.warn('The text was not copied.', e);
                setFeedback('Copy failed');
            }
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setFeedback(''), copyFeedbackMilliseconds);
        };

        return h('span', { className: `api-doc-copy ${className}` },
            h('button', { type: 'button', className: 'api-doc-button api-doc-button--ghost', 'aria-label': name, onClick: copy },
                h('span', { className: feedback ? 'is-replaced' : undefined }, label),
                feedback && h('span', null, feedback)),
            h('span', { className: 'api-doc-visually-hidden', role: 'status' }, feedback));
    };

    const copyTypesButton = (React) => ({ specPath, specSelectors }) => {
        const schema = 'components' === specPath.first()
            ? { $ref: `#/${specPath.join('/')}` }
            : specSelectors.specJson().getIn(specPath).toJS();
        const name = schema.$ref?.split('/').pop() ?? typeName(specPath);
        const label = 'responses' === specPath.get(3) ? `${name}, response ${specPath.get(4)}` : name;

        return React.createElement(CopyButton, {
            React,
            className: 'api-doc-copy-types',
            label: 'Copy as TypeScript',
            name: `Copy as TypeScript: ${label}`,
            textOf: () => schemaToTypeScript(name, schema, specSelectors.specJson().toJS()),
        });
    };

    const download = (text, fileName) => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([text]));
        link.download = fileName;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };

    const useDarkTheme = (React) => {
        const isDark = () => document.documentElement.classList.contains('dark-mode');
        const [value, setValue] = React.useState(isDark);

        React.useEffect(() => {
            const update = () => setValue(isDark());
            document.addEventListener('api-doc-theme', update);

            return () => document.removeEventListener('api-doc-theme', update);
        }, []);

        return value;
    };

    const bodyCheckId = (path, method) => `api-doc-body-check-${method}-${path}`.replace(/\W+/g, '-');

    const checkBody = ({ specSelectors, specPath, contentType, requestBodyValue }) => {
        const openApi = specSelectors.specJson();
        const schema = openApi.getIn([...specPath, 'content', contentType, 'schema']);
        if (!schema || !contentType.includes('json') || 'string' !== typeof (requestBodyValue ?? '')) {
            return null;
        }

        try {
            const text = (requestBodyValue ?? '').trim();
            let body = {};
            if (text) {
                try {
                    body = JSON.parse(text);
                } catch (e) {
                    return { state: 'invalid', summary: `Not valid JSON, you can still send it. ${e.message}`, differences: [] };
                }
            }

            const differences = validateBody(schema.toJS(), body, openApi.toJS());
            if (!differences.length) {
                return { state: 'matches', summary: text ? 'Matches the schema' : 'The body is empty', differences };
            }

            const count = 1 === differences.length ? '1 difference' : `${differences.length} differences`;

            return { state: 'differs', summary: `${text ? '' : 'The body is empty. '}${count} from the schema, you can still send it`, differences };
        } catch (e) {
            console.warn('Request body check failed.', e);

            return null;
        }
    };

    return {
        wrapComponents: {
            info: () => () => null,
            OperationTag: (Original, { React, getComponent, specSelectors }) => {
                const h = React.createElement;
                const EndpointCounts = React.createContext(null);

                const TagLink = (props) => {
                    const { visible, total, recent } = React.useContext(EndpointCounts);
                    const label = `${recent} new endpoint${1 === recent ? '' : 's'} ${changedSince}`;
                    const text = h(React.Fragment, null, props.text,
                        h('span', { className: 'api-doc-tag-count' }, visible < total ? `${visible} of ${total}` : total,
                            h('span', { className: 'api-doc-visually-hidden' }, 1 === total ? ' endpoint' : ' endpoints')),
                        recent > 0 && h('span', { className: 'api-doc-new-dot', role: 'img', 'aria-label': label, title: label }));

                    return h(getComponent('DeepLink'), { ...props, text });
                };

                const TagDescription = ({ source }) => {
                    const [expanded, setExpanded] = React.useState(false);
                    const [isCut, setIsCut] = React.useState(false);
                    const root = React.useRef(null);

                    React.useEffect(() => {
                        const text = root.current.querySelector('.renderedMarkdown');
                        if (expanded || !text) {
                            return undefined;
                        }

                        const observer = new ResizeObserver(() => setIsCut(text.scrollHeight > text.clientHeight));
                        observer.observe(text);

                        return () => observer.disconnect();
                    }, [expanded, source]);

                    const toggle = (event) => {
                        event.stopPropagation();
                        setExpanded(!expanded);
                    };

                    return h('div', { ref: root, className: `api-doc-tag-description${expanded ? ' is-expanded' : ''}` },
                        h(getComponent('Markdown', true), { source }),
                        isCut && h('button', { type: 'button', className: 'api-doc-tag-description__toggle', onClick: toggle },
                            expanded ? 'Show less' : 'Show more'),
                    );
                };

                const replacements = { DeepLink: TagLink, Markdown: TagDescription };

                return (props) => {
                    const operations = props.tagObj.get('operations');
                    const counts = {
                        visible: operations.size,
                        total: specSelectors.operations().count((operation) => props.tag === operation.getIn(['operation', 'tags', 0])) || operations.size,
                        recent: operations.count(isNew),
                    };

                    return h(EndpointCounts.Provider, { value: counts },
                        h(Original, {
                            ...props,
                            getComponent: (name, ...rest) => replacements[name] ?? props.getComponent(name, ...rest),
                        }),
                    );
                };
            },
            OperationSummaryPath: (Original, { React, getComponent: componentOf }) => {
                const h = React.createElement;
                const classNameOf = (part) => part.startsWith('/v') ? 'api-doc-path__prefix' : part.startsWith('{') ? 'api-doc-path__parameter' : undefined;

                const PathLink = (props) => h(componentOf('DeepLink'), {
                    ...props,
                    text: pathParts(props.text.filter((part) => 'string' === typeof part).join('')).map((part, index) => '/' === part
                        ? h(React.Fragment, { key: index }, h('wbr'), '/')
                        : h('span', { key: index, className: classNameOf(part) }, part)),
                });

                return (props) => {
                    const { method, path, deprecated } = props.operationProps.toObject();
                    const change = changeOf(method, path);
                    const getComponent = (name, ...rest) => 'DeepLink' === name ? PathLink : props.getComponent(name, ...rest);

                    return h(React.Fragment, null,
                        h(Original, { ...props, getComponent }),
                        deprecated && 'deprecated' !== change?.type && h('span', { className: 'api-doc-badge' }, 'Deprecated'),
                        change && h('span', { className: `api-doc-change api-doc-change--${change.type}`, title: changedSince }, changeLabels[change.type]),
                    );
                };
            },
            parameters: (Original, { React }) => (props) => {
                const h = React.createElement;
                const [path, method] = props.pathMethod;
                const changes = changeOf(method, path)?.changes ?? [];
                const hidden = changes.length - visibleChanges;

                return h(React.Fragment, null,
                    changes.length > 0 && h('div', { className: 'api-doc-change-list' },
                        h('p', null, `Changed ${changedSince}`),
                        h('ul', null,
                            changes.slice(0, visibleChanges).map((text) => h('li', { key: text },
                                text.split('`').map((part, index) => index % 2 ? h('code', { key: index }, part) : part))),
                            hidden > 0 && h('li', null, `and ${hidden} more`))),
                    h(Original, props),
                );
            },
            RequestBody: (Original, { React }) => {
                const h = React.createElement;

                return (props) => {
                    const [result, setResult] = React.useState(null);
                    const { isExecute, requestBodyValue, contentType } = props;
                    const checked = React.useRef(false);

                    React.useEffect(() => {
                        if (!isExecute) {
                            checked.current = false;
                            setResult(null);

                            return undefined;
                        }

                        const timer = setTimeout(() => setResult(checkBody(props)), checked.current ? 300 : 0);
                        checked.current = true;

                        return () => clearTimeout(timer);
                    }, [isExecute, requestBodyValue, contentType]);

                    const [isListOpen, setIsListOpen] = React.useState(false);
                    const differences = result?.differences ?? [];
                    const hidden = differences.length - visibleDifferences;
                    const item = ({ path, message }) => h(React.Fragment, null, h('code', null, path || 'body'), ` ${message}`);

                    return h(React.Fragment, null,
                        h(Original, props),
                        isExecute && h('div', { id: bodyCheckId(props.specPath.get(1), props.specPath.get(2)), className: 'api-doc-body-check', 'data-state': result?.state },
                            h('div', { className: 'api-doc-body-check__line' },
                                h('p', { role: 'status' }, result?.summary),
                                differences.length > 0 && h('button', { type: 'button', className: 'api-doc-link-button', 'aria-expanded': isListOpen, onClick: () => setIsListOpen(!isListOpen) }, isListOpen ? 'Hide' : 'Show')),
                            isListOpen && differences.length > 0 && h('ul', null,
                                differences.slice(0, visibleDifferences).map((difference) => h('li', { key: `${difference.path} ${difference.message}` }, item(difference))),
                                hidden > 0 && h('li', null, `and ${hidden} more`))),
                    );
                };
            },
            execute: (Original, { React }) => {
                const h = React.createElement;

                const Label = ({ isRunning }) => {
                    const [isSlow, setIsSlow] = React.useState(false);

                    React.useEffect(() => {
                        setIsSlow(false);
                        const timer = isRunning && setTimeout(() => setIsSlow(true), executingLabelDelay);

                        return () => clearTimeout(timer);
                    }, [isRunning]);

                    return isRunning && isSlow ? 'Executing…' : 'Execute';
                };

                return class extends Original {
                    render() {
                        const isRunning = true === this.props.disabled;

                        return React.cloneElement(super.render(), {
                            disabled: false,
                            'aria-disabled': isRunning,
                            'aria-describedby': this.props.operation.get('requestBody') ? bodyCheckId(this.props.path, this.props.method) : undefined,
                            onClick: () => isRunning || this.onClick(),
                        }, h(Label, { isRunning }));
                    }
                };
            },
            SyntaxHighlighter: (Original, { React, getComponent }) => (props) => {
                const theme = useDarkTheme(React) ? 'agate' : 'idea';

                return React.useMemo(() => props.children?.length > highlightedCharacters
                    ? React.createElement(getComponent('PlainTextViewer'), null, props.children)
                    : React.createElement(Original, { ...props, getConfigs: () => ({ ...props.getConfigs(), syntaxHighlight: { theme } }) }), [props.children, props.language, theme]);
            },
            HighlightCode: (Original, { React }) => (props) => {
                const h = React.createElement;
                const { canCopy, downloadable, fileName = 'response.txt', children } = props;

                return canCopy
                    ? h('div', { className: 'api-doc-code' },
                        h('div', { className: 'api-doc-code__bar' },
                            h('span', null, fileName.split('.').pop().toUpperCase()),
                            h(CopyButton, { React, textOf: () => children, name: 'Copy the response body' }),
                            downloadable && h('button', { type: 'button', className: 'api-doc-button api-doc-button--ghost', onClick: () => download(children, fileName) }, 'Download')),
                        h(Original, { ...props, canCopy: false, downloadable: false }))
                    : h(Original, props);
            },
            liveResponse: (Original, { React, fn }) => {
                const h = React.createElement;

                const Request = ({ request, getComponent }) => {
                    const [isOpen, setIsOpen] = React.useState(false);
                    const curl = fn.requestSnippetGenerator_curl_bash(request);
                    const url = request.get('url');

                    return h('div', { className: 'api-doc-response__request' },
                        h('div', { className: 'api-doc-response__row' },
                            h('button', { type: 'button', className: 'api-doc-disclosure', 'aria-expanded': isOpen, onClick: () => setIsOpen(!isOpen) }, 'Request'),
                            h(CopyButton, { React, textOf: () => curl, label: 'Copy curl' }),
                            h(CopyButton, { React, textOf: () => url, label: 'Copy URL' })),
                        isOpen && h(React.Fragment, null,
                            h('pre', { className: 'api-doc-response__text', tabIndex: 0, 'aria-label': 'Request URL' }, url),
                            h(getComponent('HighlightCode', true), { language: 'bash' }, curl)));
                };

                const Response = ({ response, getComponent, getConfigs, specSelectors, path, method }) => {
                    const request = getConfigs().showMutatedRequest ? specSelectors.mutatedRequestFor(path, method) : specSelectors.requestFor(path, method);
                    const headers = response.get('headers')?.toJS() ?? {};
                    const headerNames = Object.keys(headers);
                    const body = response.get('text');
                    const status = response.get('status');
                    const duration = response.get('duration');
                    const profilerUrl = headers['x-debug-token-link'];
                    const isFailed = !status || status >= 400;
                    const error = response.get('error') && (!status || response.get('message') !== response.get('statusText'))
                        && h(getComponent('Markdown', true), { source: [response.get('name'), response.get('message')].filter(Boolean).join(': ') });
                    const size = body instanceof Blob ? body.size : new Blob([body ?? '']).size;

                    return h('div', { className: 'api-doc-response' },
                        h('div', { className: 'api-doc-response__row' },
                            h('h4', null, 'Server response'),
                            h('p', { role: 'status' },
                                h('b', { className: isFailed ? 'is-failed' : undefined }, status ? [status, response.get('statusText')].filter(Boolean).join(' ') : 'No response'),
                                duration ? ` · ${duration} ms` : '',
                                status ? ` · ${formatBytes(size)}` : '',
                                response.get('notDocumented') ? ' · Undocumented' : ''),
                            profilerUrl && h('a', { className: 'api-doc-button', href: profilerUrl, target: '_blank', rel: 'noopener' }, 'Open in Profiler ↗')),
                        !status && h('p', null, 'The browser got no answer. Check your connection or VPN and that the API is running. The server may also be blocking requests from this page (CORS).'),
                        error && (status ? error : h('details', null, h('summary', { className: 'api-doc-disclosure' }, 'Technical details'), error)),
                        body && h(getComponent('responseBody'), { content: body, contentType: headers['content-type'], url: request?.get('url'), headers, getConfigs, getComponent }),
                        headerNames.length > 0 && h('details', null,
                            h('summary', { className: 'api-doc-disclosure' }, `Response headers (${headerNames.length})`),
                            h('pre', { className: 'api-doc-response__text', tabIndex: 0, 'aria-label': 'Response headers' }, headerNames.map((name) => `${name}: ${headers[name]}`).join('\n'))),
                        request && h(Request, { request, getComponent }));
                };

                return (props) => React.useMemo(() => h(Response, props), [props.response, props.path, props.method]);
            },
            modelExample: (Original, { React }) => {
                const h = React.createElement;
                const CopyTypes = copyTypesButton(React);

                return (props) => h('div', { className: 'api-doc-model-example' },
                    ['requestBody', 'responses'].includes(props.specPath.get(3)) && props.specSelectors.specJson().hasIn(props.specPath) && h(CopyTypes, { specPath: props.specPath, specSelectors: props.specSelectors }),
                    h(Original, props));
            },
            Models: (Original, { React }) => {
                const h = React.createElement;
                const CopyTypes = copyTypesButton(React);

                return (props) => {
                    const isListEmpty = props.specSelectors.operations().size > 0 && !props.specSelectors.taggedOperations().size;
                    const getComponent = React.useMemo(() => {
                        const ModelWrapper = (wrapperProps) => h(props.getComponent('ModelWrapper'), { ...wrapperProps, getComponent: props.getComponent });
                        const CopySchema = ({ path }) => h(CopyTypes, { specPath: path, specSelectors: props.specSelectors });
                        const replacements = { JumpToPath: CopySchema, ModelWrapper };

                        return (name, ...rest) => replacements[name] ?? props.getComponent(name, ...rest);
                    }, [props.getComponent]);

                    return isListEmpty ? null : h(Original, { ...props, getComponent });
                };
            },
        },
    };
}
