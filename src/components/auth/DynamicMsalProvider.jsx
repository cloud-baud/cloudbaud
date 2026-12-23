import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { MsalProvider } from "@azure/msal-react";
import {
    createMsalInstance,
    getAzureClientId,
    getAzureTenantId,
    loginRequest,
} from "../../shared/lib/authConfig";

export const AUTH_CONFIG_CHANGE_EVENT = 'auth-config-change';

const MsalBridgeContext = createContext({
    isConfigured: false,
    isReady: false,
    clientId: '',
    tenantId: 'common',
    instance: null,
    account: null,
    accounts: [],
    error: null,
    signIn: async () => {
        throw new Error('Microsoft 365 Entra App Client ID is not configured.');
    },
    signOut: async () => {},
});

export const useMsalBridge = () => useContext(MsalBridgeContext);

const DynamicMsalProvider = ({ children }) => {
    const [configVersion, setConfigVersion] = useState(0);
    const [state, setState] = useState({
        instance: null,
        isReady: false,
        isConfigured: false,
        clientId: '',
        tenantId: 'common',
        accounts: [],
        error: null,
    });

    useEffect(() => {
        const handleConfigChange = () => setConfigVersion((v) => v + 1);
        window.addEventListener(AUTH_CONFIG_CHANGE_EVENT, handleConfigChange);
        return () => window.removeEventListener(AUTH_CONFIG_CHANGE_EVENT, handleConfigChange);
    }, []);

    useEffect(() => {
        let cancelled = false;
        const clientId = getAzureClientId();
        const tenantId = getAzureTenantId();

        if (!clientId) {
            setState({
                instance: null,
                isReady: true,
                isConfigured: false,
                clientId: '',
                tenantId,
                accounts: [],
                error: null,
            });
            return undefined;
        }

        const init = async () => {
            try {
                const instance = createMsalInstance(clientId, tenantId);
                await instance.initialize();
                const redirectResponse = await instance.handleRedirectPromise().catch(() => null);
                if (redirectResponse?.account) {
                    instance.setActiveAccount(redirectResponse.account);
                }
                const accounts = instance.getAllAccounts();
                if (!instance.getActiveAccount() && accounts.length > 0) {
                    instance.setActiveAccount(accounts[0]);
                }
                if (!cancelled) {
                    setState({
                        instance,
                        isReady: true,
                        isConfigured: true,
                        clientId,
                        tenantId,
                        accounts,
                        error: null,
                    });
                }
            } catch (err) {
                console.error("DynamicMsalProvider initialization error:", err);
                if (!cancelled) {
                    setState({
                        instance: null,
                        isReady: true,
                        isConfigured: false,
                        clientId,
                        tenantId,
                        accounts: [],
                        error: err?.message || 'Failed to initialize Microsoft 365 authentication.',
                    });
                }
            }
        };

        void init();
        return () => {
            cancelled = true;
        };
    }, [configVersion]);

    const signIn = useCallback(async (request = loginRequest) => {
        if (!state.instance) {
            throw new Error('Microsoft 365 Entra App Client ID is not configured. Add it in Settings > Integrations.');
        }
        const response = await state.instance.loginPopup(request);
        if (response?.account) {
            state.instance.setActiveAccount(response.account);
        }
        const accounts = state.instance.getAllAccounts();
        setState((prev) => ({ ...prev, accounts, error: null }));
        return response;
    }, [state.instance]);

    const signOut = useCallback(async () => {
        if (!state.instance) return;
        await state.instance.logoutPopup().catch(() => null);
        setState((prev) => ({ ...prev, accounts: [] }));
    }, [state.instance]);

    const bridgeValue = useMemo(() => ({
        isConfigured: state.isConfigured,
        isReady: state.isReady,
        clientId: state.clientId,
        tenantId: state.tenantId,
        instance: state.instance,
        account: state.accounts[0] || null,
        accounts: state.accounts,
        error: state.error,
        signIn,
        signOut,
    }), [state, signIn, signOut]);

    if (state.instance) {
        return (
            <MsalProvider instance={state.instance}>
                <MsalBridgeContext.Provider value={bridgeValue}>
                    {children}
                </MsalBridgeContext.Provider>
            </MsalProvider>
        );
    }

    return (
        <MsalBridgeContext.Provider value={bridgeValue}>
            <div data-msal-unconfigured={!state.isConfigured ? "true" : undefined}>
                {children}
            </div>
        </MsalBridgeContext.Provider>
    );
};

export default DynamicMsalProvider;
