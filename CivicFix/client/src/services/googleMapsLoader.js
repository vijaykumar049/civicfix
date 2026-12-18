const SCRIPT_ID = 'civicfix-google-maps-script';
const CALLBACK_NAME = '__civicfixGoogleMapsReady';
const AUTH_FAILURE_EVENT = 'civicfix:gm-auth-failure';

let loadPromise = null;
let authFailed = false;

export function hasGoogleMapsAuthFailed() {
  return authFailed;
}

export function subscribeMapsAuthFailure(listener) {
  const handler = () => listener();
  window.addEventListener(AUTH_FAILURE_EVENT, handler);
  return () => window.removeEventListener(AUTH_FAILURE_EVENT, handler);
}

function handleAuthFailure() {
  authFailed = true;
  window.dispatchEvent(new CustomEvent(AUTH_FAILURE_EVENT));
}

export function loadGoogleMaps(apiKey) {
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (loadPromise) return loadPromise;
  if (!apiKey) return Promise.reject(new Error('Google Maps API key is not configured.'));

  loadPromise = new Promise((resolve, reject) => {
    // Google invokes this when the key is invalid, restricted or the project has no billing.
    window.gm_authFailure = handleAuthFailure;

    const script = document.createElement('script');
    const params = new URLSearchParams({
      key: apiKey,
      v: 'weekly',
      libraries: 'places',
      loading: 'async',
      callback: CALLBACK_NAME,
    });

    window[CALLBACK_NAME] = () => {
      if (window.google?.maps?.Map) resolve(window.google.maps);
      else reject(new Error('Google Maps did not initialise.'));
    };

    script.id = SCRIPT_ID;
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.onerror = () => {
      loadPromise = null;
      script.remove();
      reject(new Error('Unable to reach Google Maps.'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}
