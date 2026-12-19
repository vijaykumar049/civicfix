const SCRIPT_ID = 'civicfix-google-maps-script';
const CALLBACK_NAME = '__civicfixGoogleMapsReady';
const AUTH_FAILURE_EVENT = 'civicfix:gm-auth-failure';

let loadPromise = null;
let authFailed = false;
let rejectPending = null;
export function hasGoogleMapsAuthFailed() { return authFailed; }
export function subscribeMapsAuthFailure(listener) {
  const handler = () => listener();
  window.addEventListener(AUTH_FAILURE_EVENT, handler);
  return () => window.removeEventListener(AUTH_FAILURE_EVENT, handler);
}
function handleAuthFailure() {
  authFailed = true;
  rejectPending?.(new Error('Google Maps authorization failed.'));
  window.dispatchEvent(new CustomEvent(AUTH_FAILURE_EVENT));
}
export function loadGoogleMaps(apiKey) {
  if (!apiKey) return Promise.reject(new Error('Google Maps browser key not configured.'));
  if (authFailed) return Promise.reject(new Error('Google Maps authorization failed.'));
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (loadPromise) return loadPromise;
  loadPromise = new Promise((resolve, reject) => {
    window.gm_authFailure = handleAuthFailure;
    const script = document.createElement('script');
    let settled = false;
    const timer = setTimeout(() => fail(new Error('Google Maps timed out.')), 12000);
    function fail(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      rejectPending = null;
      script.remove();
      delete window[CALLBACK_NAME];
      loadPromise = null;
      reject(error);
    }
    rejectPending = fail;
    const params = new URLSearchParams({ key: apiKey, v: 'weekly', loading: 'async', callback: CALLBACK_NAME });
    window[CALLBACK_NAME] = () => {
      if (!window.google?.maps?.Map) return fail(new Error('Google Maps did not initialise.'));
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      rejectPending = null;
      delete window[CALLBACK_NAME];
      resolve(window.google.maps);
    };
    script.id = SCRIPT_ID;
    script.async = true;
    script.src = 'https://maps.googleapis.com/maps/api/js?' + params.toString();
    script.onerror = () => fail(new Error('Unable to reach Google Maps.'));
    document.head.appendChild(script);
  });
  return loadPromise;
}
