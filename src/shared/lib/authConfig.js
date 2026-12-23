import { PublicClientApplication } from "@azure/msal-browser";

export const getAzureClientId = (customClientId) =>
    (customClientId || localStorage.getItem('azure_client_id') || import.meta.env.VITE_AZURE_CLIENT_ID || "").trim();

export const getAzureTenantId = (customTenantId) =>
    (customTenantId || localStorage.getItem('azure_tenant_id') || import.meta.env.VITE_AZURE_TENANT_ID || "common").trim();

export const isMsalConfigured = (customClientId) => Boolean(getAzureClientId(customClientId));

export const createMsalConfig = (customClientId, customTenantId) => {
    const clientId = getAzureClientId(customClientId);
    const tenantId = getAzureTenantId(customTenantId);
    const explicitAuthority = import.meta.env.VITE_AZURE_AUTHORITY;
    const authority = customTenantId || localStorage.getItem('azure_tenant_id')
        ? `https://login.microsoftonline.com/${tenantId}`
        : (explicitAuthority || `https://login.microsoftonline.com/${tenantId}`);

    return {
        auth: {
            clientId,
            authority,
            redirectUri: window.location.origin + (import.meta.env.VITE_AZURE_CALLBACK_ROUTE || "/portal/settings"),
        },
        cache: {
            cacheLocation: "sessionStorage",
            storeAuthStateInCookie: false,
        },
    };
};

export const createMsalInstance = (customClientId, customTenantId) => {
    return new PublicClientApplication(createMsalConfig(customClientId, customTenantId));
};

export const msalConfig = createMsalConfig();

export const loginRequest = {
    scopes: ["User.Read", "Mail.Read", "Calendars.ReadWrite"]
};

export const calendarReadRequest = {
    scopes: ["User.Read", "Calendars.Read"]
};

export const calendarWriteRequest = {
    scopes: ["User.Read", "Calendars.ReadWrite"]
};

export const onlineMeetingRequest = {
    scopes: ["User.Read", "Calendars.ReadWrite", "OnlineMeetings.ReadWrite"]
};

// Initialize the default MSAL instance only when a clientId is present
export const msalInstance = msalConfig.auth.clientId
    ? new PublicClientApplication(msalConfig)
    : null;

