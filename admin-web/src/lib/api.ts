import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE,
});

// Global loading progress listeners (for top progress bar)
let activeRequests = 0;
const listeners = new Set<(count: number) => void>();
export function onApiLoadingChange(cb: (count: number) => void) {
  listeners.add(cb);
  cb(activeRequests);
  return () => {
    listeners.delete(cb);
  };
}
function notifyLoading() {
  listeners.forEach((cb) => cb(activeRequests));
}

api.interceptors.request.use((config) => {
  activeRequests++;
  notifyLoading();
  const token = localStorage.getItem('lms_admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => {
    activeRequests = Math.max(0, activeRequests - 1);
    notifyLoading();
    return res;
  },
  (err) => {
    activeRequests = Math.max(0, activeRequests - 1);
    notifyLoading();
    if (err.response?.status === 401) {
      localStorage.removeItem('lms_admin_token');
      localStorage.removeItem('lms_admin_user');
    }
    return Promise.reject(err);
  }
);

export interface UserInfo {
  id: number;
  name: string;
  email: string;
  role: string;
  department?: string;
}
