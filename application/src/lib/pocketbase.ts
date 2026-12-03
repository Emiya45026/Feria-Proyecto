import PocketBase, { BaseAuthStore } from 'pocketbase';

// Use the current origin by default so PocketBase single-port serving,
// reverse proxies, and Cloudflare Tunnels (HTTPS on 443 without :8090) all work seamlessly.
const resolveDynamicBaseUrl = (): string => {
  if (typeof window === 'undefined') {
    return 'http://localhost:8090';
  }
  const envUrl = import.meta.env.VITE_POCKETBASE_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }
  return window.location.origin;
};

const dynamicBaseUrl = resolveDynamicBaseUrl();

// Define available API endpoints
export const API_ENDPOINTS = {
  REMOTE: dynamicBaseUrl
};

// Get the current endpoint from localStorage or use same-origin endpoint as default
export const getCurrentEndpoint = (): string => {
  if (typeof window !== 'undefined') {
    const savedEndpoint = localStorage.getItem('pocketbase_endpoint');
    if (savedEndpoint) {
      try {
        const parsed = new URL(savedEndpoint);
        const isCurrentLocal =
          window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        const isSavedLocal =
          parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
        if (!isSavedLocal || isCurrentLocal) {
          return savedEndpoint;
        }
      } catch {
        return savedEndpoint;
      }
    }
  }
  return API_ENDPOINTS.REMOTE;
};

// Set the API endpoint and reinitialize PocketBase
export const setApiEndpoint = (endpoint: string): void => {
  if (typeof window !== 'undefined') {
    localStorage.setItem('pocketbase_endpoint', endpoint);
    window.location.reload(); // Reload to reinitialize PocketBase with new endpoint
  }
};

// Initialize the PocketBase client with an in-memory auth store so auth tokens
// are not persisted in localStorage where XSS can trivially exfiltrate them.
export const pb = new PocketBase(getCurrentEndpoint(), new BaseAuthStore());

// Helper to check if user is authenticated
export const isAuthenticated = () => {
  return pb.authStore.isValid;
};

// Export the auth store for use in components
export const authStore = pb.authStore;

// Remove any auth tokens that may have been persisted by earlier versions.
if (typeof window !== 'undefined') {
  localStorage.removeItem('pocketbase_auth');
}
