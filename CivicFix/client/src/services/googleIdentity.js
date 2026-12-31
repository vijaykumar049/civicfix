import api from './api';

// Only a public OAuth Web client ID can be included in the static bundle.
// The API independently verifies the audience and identity of every credential.
const configured = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
export const publicClient = /^[\w.-]+\.apps\.googleusercontent\.com$/.test(configured) ? configured : '';
let scriptPromise;
let configPromise;
let activeClient;
let credentialHandler;

export function googleConfig() {
  // Share one request across navigation, locale changes and React StrictMode.
  // With a build-time ID this wakes the API without holding up the Google UI.
  if (!configPromise) {
    configPromise = api.get('/auth/google-config', { timeout: 60000 })
      .then(({ data }) => {
        if (typeof data?.enabled !== 'boolean') throw new Error('Invalid Google configuration');
        if (!data.enabled) configPromise = undefined;
        return data.enabled ? data.clientId : '';
      })
      .catch(error => { configPromise = undefined; throw error; });
  }
  return configPromise;
}

export function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const existing = document.getElementById('google-identity');
      const script = existing || document.createElement('script');
      const timer = setTimeout(failed, 12000);
      function cleanup() {
        clearTimeout(timer);
        script.removeEventListener('load', loaded);
        script.removeEventListener('error', failed);
      }
      function failed() {
        cleanup();
        script.remove();
        scriptPromise = undefined;
        reject(new Error('Google Identity Services unavailable'));
      }
      function loaded() {
        if (!window.google?.accounts?.id) return failed();
        cleanup();
        resolve(window.google.accounts.id);
      }
      script.addEventListener('load', loaded);
      script.addEventListener('error', failed);
      if (!existing) {
        script.id = 'google-identity';
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        document.head.appendChild(script);
      }
    });
  }
  return scriptPromise;
}

export function listenForCredential(handler) {
  credentialHandler = handler;
  return () => { if (credentialHandler === handler) credentialHandler = null; };
}

export function getButtonRenderer(google, clientId) {
  if (activeClient !== clientId) {
    google.initialize({
      client_id: clientId,
      callback: response => credentialHandler?.(response?.credential),
    });
    activeClient = clientId;
  }
  return google;
}
