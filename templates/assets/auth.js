const apiDocMoment = (at, timeStyle = 'short', otherDay = { dateStyle: 'medium', timeStyle }) =>
    at.toLocaleString([], at.toDateString() === new Date().toDateString() ? { timeStyle } : otherDay);

function apiDocAuth({ scheme, path: signInPath, renewPath, usernameField, passwordField, tokenField, testLogin }) {
    const renewBeforeSeconds = 5 * 60;
    const checkEveryMilliseconds = 30 * 1000;
    const warnBelowSeconds = renewBeforeSeconds - checkEveryMilliseconds / 1000;
    const feedbackMilliseconds = 1500;
    const noNotice = { text: '', isExpired: false };
    let notice = noNotice;
    let requestedView = null;
    let renewing = false;
    let lastSignIn = 0;

    const currentToken = () => window.ui.authSelectors.authorized()?.getIn([scheme, 'value']) ?? null;

    const secondsLeft = (token) => {
        try {
            const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));

            return Number.isFinite(payload.exp) ? payload.exp - Date.now() / 1000 : null;
        } catch (e) {
            return null;
        }
    };

    const expiryOf = (left) => new Date(Date.now() + left * 1000);

    const timeLeft = (left) => {
        const minutes = Math.ceil(left / 60);
        const hours = Math.floor(minutes / 60);

        return hours >= 48 ? `${Math.floor(hours / 24)} days` : [hours && `${hours} h`, (minutes % 60 || !hours) && `${minutes % 60} min`].filter(Boolean).join(' ');
    };

    const requestToken = async (path, options) => {
        let response;
        try {
            response = await fetch(path, { method: 'POST', credentials: 'omit', ...options });
        } catch (e) {
            throw new Error('The sign-in service could not be reached. Check your connection and try again.');
        }

        const body = await response.json().catch(() => null);
        if (response.ok && body?.[tokenField]) {
            return body[tokenField];
        }

        throw new Error(401 === response.status && body?.message
            ? body.message
            : `Sign-in is not available (HTTP ${response.status}). Try again in a moment.`);
    };

    const authorize = (token) => window.ui.authActions.authorize({
        [scheme]: { name: scheme, schema: { type: 'http', scheme: 'bearer' }, value: token },
    });

    const signIn = async (username, password) => {
        const current = ++lastSignIn;
        const token = await requestToken(signInPath, {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ [usernameField]: username, [passwordField]: password }),
        });
        if (current === lastSignIn) {
            authorize(token);
        }
    };

    const sessionOf = (token) => {
        const left = secondsLeft(token);
        if (!token || (null !== left && 0 >= left)) {
            const isExpired = null !== token || notice.isExpired;

            return isExpired
                ? { state: 'expired', label: 'Expired', name: 'Expired', title: 'Your session expired', detail: notice.text }
                : { state: 'signed-out', label: 'Account', name: 'Signed out', title: 'Signed out', detail: notice.text };
        }
        if (null === left) {
            return { state: 'active', label: 'Signed in', name: 'Signed in', title: 'Signed in', detail: 'This token has no expiry time.' };
        }

        const title = `Signed in until ${apiDocMoment(expiryOf(left))}`;
        const label = apiDocMoment(expiryOf(left), 'short', { day: 'numeric', month: 'short' });

        return left > warnBelowSeconds
            ? { state: 'active', label, name: `Signed in until ${label}`, title, detail: `${timeLeft(left)} left${renewPath ? ', renews by itself' : ''}` }
            : { state: 'expiring', label: timeLeft(left), name: `${timeLeft(left)} left`, title, detail: `${timeLeft(left)} left.${renewPath ? ' It could not be renewed by itself.' : ''}` };
    };

    const announce = (text) => {
        document.querySelector('.api-doc-session__status').textContent = text;
    };

    const showStatus = () => {
        const token = currentToken();
        if (token) {
            notice = noNotice;
        }

        const root = document.querySelector('.api-doc-session');
        const toggle = root.querySelector('.api-doc-session__toggle');
        const { state, label, name, title, detail } = sessionOf(token);
        const isSignedIn = ['active', 'expiring'].includes(state);
        if (state !== root.dataset.state) {
            announce(title);
        }
        root.dataset.state = state;
        toggle.setAttribute('aria-label', `Account: ${name}`);
        root.querySelector('.api-doc-session__label').textContent = label;
        root.querySelector('.api-doc-session__sign-in span').textContent = 'expired' === state ? 'Expired · Sign in' : 'Sign in';
        root.querySelector('.api-doc-session__sign-in').hidden = isSignedIn;
        root.querySelector('.api-doc-menu__title').textContent = title;
        root.querySelector('.api-doc-menu__detail').textContent = detail;
        root.querySelector('.api-doc-menu__sign-in').hidden = isSignedIn;
        root.querySelector('.api-doc-menu__renew').hidden = !isSignedIn || !renewPath;
        root.querySelector('.api-doc-menu__sign-out').hidden = !isSignedIn;
        root.querySelector('.api-doc-menu__token span').textContent = isSignedIn ? 'Use another token' : 'Use a bearer token';
    };

    const showNotice = (changes) => {
        notice = { ...notice, ...changes };
        showStatus();
    };

    const signInWithTestLogin = async () => {
        try {
            await signIn(testLogin.username, testLogin.password);
        } catch (e) {
            showNotice({ text: 'Automatic sign-in failed.' });
        }
    };

    const renew = async () => {
        const token = currentToken();
        if (renewing || !token || !renewPath) {
            return false;
        }

        renewing = true;
        try {
            const renewed = await requestToken(renewPath, { headers: { Authorization: `Bearer ${token}` } });
            if (token === currentToken()) {
                authorize(renewed);
            }

            return true;
        } catch (e) {
            console.warn('Token renewal failed.', e);

            return false;
        } finally {
            renewing = false;
        }
    };

    const renewNow = async ({ currentTarget: item }) => {
        if (renewing) {
            return;
        }

        const label = item.querySelector('span');
        item.setAttribute('aria-disabled', 'true');
        label.textContent = 'Renewing…';
        const renewed = await renew();
        item.removeAttribute('aria-disabled');
        label.textContent = renewed ? 'Renewed ✓' : 'Renewal failed, try again';
        announce(renewed ? 'Token renewed' : 'Renewal failed, try again');
        showStatus();
        setTimeout(() => {
            if (!renewing) {
                label.textContent = 'Renew token';
            }
        }, renewed ? feedbackMilliseconds : feedbackMilliseconds * 4);
    };

    const openSignIn = (view = null) => {
        requestedView = view;
        window.ui.authActions.showDefinitions(window.ui.authSelectors.definitionsToAuthorize());
    };

    const signOut = () => {
        lastSignIn++;
        window.ui.authActions.logout([scheme]);
    };

    const keepSignedIn = async () => {
        const token = currentToken();
        const left = secondsLeft(token);
        if (null === left || left > renewBeforeSeconds) {
            showStatus();

            return;
        }

        if (0 >= left) {
            window.ui.authActions.logout([scheme]);
            showNotice({ isExpired: true });
            if (testLogin) {
                await signInWithTestLogin();
            }

            return;
        }

        await renew();
        showStatus();
    };

    const plugin = () => ({
        wrapComponents: {
            authorizeBtn: (Original, { React }) => {
                const h = React.createElement;

                const AccountForm = ({ onDone }) => {
                    const [pending, setPending] = React.useState(false);
                    const [error, setError] = React.useState('');

                    const submit = async (event) => {
                        event.preventDefault();
                        if (pending) {
                            return;
                        }

                        const data = new FormData(event.currentTarget);
                        setPending(true);
                        setError('');
                        try {
                            await signIn(data.get('username').trim(), data.get('password'));
                            onDone();
                        } catch (e) {
                            setPending(false);
                            setError(e.message);
                        }
                    };

                    return h('form', { onSubmit: submit },
                        h('label', { htmlFor: 'api-doc-username' }, 'email' === usernameField ? 'Email' : 'Username'),
                        h('input', { id: 'api-doc-username', name: 'username', type: 'email' === usernameField ? 'email' : 'text', autoComplete: 'username', required: true, defaultValue: testLogin?.username }),
                        h('label', { htmlFor: 'api-doc-password' }, 'Password'),
                        h('input', { id: 'api-doc-password', name: 'password', type: 'password', autoComplete: 'current-password', required: true, defaultValue: testLogin?.password }),
                        h('p', { className: 'api-doc-dialog__error', role: 'alert' }, error),
                        h('button', { type: 'submit', className: 'api-doc-button api-doc-button--primary', 'aria-disabled': pending }, pending ? 'Signing in…' : 'Sign in'),
                        h('p', { className: 'api-doc-dialog__note' }, 'You stay signed in while this tab is open.'));
                };

                const TokenForm = ({ onDone }) => {
                    const [error, setError] = React.useState('');

                    const submit = (event) => {
                        event.preventDefault();
                        const token = new FormData(event.currentTarget).get('token').trim().replace(/^Bearer\s+/i, '');
                        const left = secondsLeft(token);
                        if (!token) {
                            setError('Paste a token first.');
                        } else if (null !== left && 0 >= left) {
                            setError(`This token expired on ${expiryOf(left).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.`);
                        } else {
                            lastSignIn++;
                            authorize(token);
                            keepSignedIn();
                            onDone();
                        }
                    };

                    return h('form', { onSubmit: submit },
                        h('label', { htmlFor: 'api-doc-token' }, 'Token'),
                        h('input', { id: 'api-doc-token', name: 'token', type: 'text', autoComplete: 'off', spellCheck: false, required: true }),
                        h('p', { className: 'api-doc-dialog__error', role: 'alert' }, error),
                        h('button', { type: 'submit', className: 'api-doc-button api-doc-button--primary' }, 'Use this token'));
                };

                const views = [...(signInPath ? [['account', 'Account', AccountForm]] : []), ['token', 'Bearer token', TokenForm]];

                const SignInDialog = () => {
                    const dialog = React.useRef(null);
                    const backdrop = useApiDocBackdrop(React, dialog);
                    const [view, setView] = React.useState(() => requestedView ?? (currentToken() ? 'session' : views[0][0]));
                    const session = sessionOf(currentToken());
                    const isSession = 'session' === view && ['active', 'expiring'].includes(session.state);
                    const selected = 'session' === view ? views[0][0] : view;
                    const close = () => dialog.current?.close();

                    React.useEffect(() => {
                        requestedView = null;
                        dialog.current.showModal();
                    }, []);
                    React.useEffect(() => {
                        dialog.current.querySelector('[id^="api-doc-panel-"]:not([hidden]) input, .api-doc-dialog__session button')?.focus();
                    }, [isSession]);

                    const onClose = ({ currentTarget }) => {
                        const isFocusLost = document.body === document.activeElement || currentTarget.contains(document.activeElement);
                        window.ui.authActions.showDefinitions(false);
                        if (isFocusLost) {
                            document.querySelector('.api-doc-session__toggle').focus();
                        }
                    };

                    const moveTab = (event) => {
                        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
                            event.preventDefault();
                            const other = { Home: 'account', End: 'token' }[event.key] ?? ('account' === selected ? 'token' : 'account');
                            setView(other);
                            document.getElementById(`api-doc-tab-${other}`).focus();
                        }
                    };

                    return h('dialog', { ref: dialog, className: 'api-doc-dialog', 'aria-labelledby': 'api-doc-dialog-title', onClose, ...backdrop },
                        h('div', { className: 'api-doc-dialog__panel' },
                            h('div', { className: 'api-doc-dialog__header' },
                                h('h2', { id: 'api-doc-dialog-title' }, isSession ? 'Signed in' : 'Sign in'),
                                h('button', { type: 'button', className: 'api-doc-icon-button', 'aria-label': 'Close', onClick: close }, '×')),
                            isSession
                                ? h('div', { className: 'api-doc-dialog__session' },
                                    h('p', null, session.title === 'Signed in' ? session.detail : `${session.title}.`),
                                    h('button', { type: 'button', className: 'api-doc-button', onClick: () => setView('token') }, 'Use another token'),
                                    h('button', { type: 'button', className: 'api-doc-button', onClick: signOut }, 'Sign out'))
                                : h(React.Fragment, null,
                                    ('expired' === session.state || notice.text) && h('div', { className: 'api-doc-notice' },
                                        h('svg', { className: 'api-doc-icon', viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false }, h('path', { d: 'M12 4L2.8 19.5h18.4zM12 10v4M12 17v.1' })),
                                        h('p', null, ['expired' === session.state && 'Your session expired.', notice.text].filter(Boolean).join(' '))),
                                    views.length > 1 && h('div', { className: 'api-doc-segments', role: 'tablist', 'aria-label': 'Sign in with', onKeyDown: moveTab },
                                        views.map(([name, label]) => h('button', {
                                            key: name,
                                            id: `api-doc-tab-${name}`,
                                            type: 'button',
                                            role: 'tab',
                                            className: 'api-doc-segment',
                                            'aria-selected': name === selected,
                                            'aria-controls': `api-doc-panel-${name}`,
                                            tabIndex: name === selected ? 0 : -1,
                                            onClick: () => setView(name),
                                        }, label))),
                                    views.map(([name, , Form]) => h('div', { key: name, id: `api-doc-panel-${name}`, ...(views.length > 1 && { role: 'tabpanel', 'aria-labelledby': `api-doc-tab-${name}` }), hidden: name !== selected },
                                        h(Form, { onDone: close }))))));
                };

                return ({ showPopup }) => showPopup ? h(SignInDialog) : null;
            },
            authorizeOperationBtn: (Original, { React }) => ({ isAuthorized, onClick, getComponent }) => React.createElement('button', {
                type: 'button',
                className: 'authorization__btn',
                'aria-label': isAuthorized ? 'Signed in, manage token' : 'Sign in to call this endpoint',
                onClick: (event) => {
                    event.stopPropagation();
                    onClick();
                },
            }, React.createElement(getComponent(isAuthorized ? 'LockAuthOperationIcon' : 'UnlockAuthOperationIcon', true), { className: isAuthorized ? 'locked' : 'unlocked' })),
        },
    });

    const start = async () => {
        const root = document.querySelector('.api-doc-session');
        const toggle = root.querySelector('.api-doc-session__toggle');
        const menu = root.querySelector('.api-doc-menu');
        const onItem = (name, action = () => {}) => root.querySelector(`.api-doc-menu__${name}`).addEventListener('click', () => {
            menu.hidePopover();
            action();
        });

        window.ui.getStore().subscribe(showStatus);
        showStatus();
        toggle.hidden = false;
        apiDocPopover(toggle, menu);
        root.querySelector('.api-doc-session__sign-in').addEventListener('click', () => openSignIn());
        onItem('sign-in', openSignIn);
        onItem('token', () => openSignIn('token'));
        onItem('sign-out', signOut);
        onItem('theme');
        root.querySelector('.api-doc-menu__renew').addEventListener('click', renewNow);
        setInterval(keepSignedIn, checkEveryMilliseconds);
        document.addEventListener('visibilitychange', () => document.hidden || keepSignedIn());

        if (testLogin && !currentToken()) {
            await signInWithTestLogin();
        } else {
            await keepSignedIn();
        }
    };

    return { plugin, start };
}
