import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('lms_admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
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
