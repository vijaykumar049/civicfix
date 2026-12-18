import axios from 'axios';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', timeout: 30000 });
api.interceptors.request.use(config => {
  const token = localStorage.getItem('civicfix_token');
  if (token) config.headers.Authorization = 'Bearer ' + token;
  return config;
});
api.interceptors.response.use(response => response, error => {
  const request = error.config;
  if (error.response?.status === 401 && !request?.url?.startsWith('/auth/login') &&
      request?.headers?.Authorization === 'Bearer ' + localStorage.getItem('civicfix_token')) {
    window.dispatchEvent(new Event('civicfix:expired'));
  }
  return Promise.reject(error);
});
export function extractErrorMessage(err, fallback = 'Please try again.') {
  return err?.response?.data?.error || err?.message || fallback;
}
export default api;
