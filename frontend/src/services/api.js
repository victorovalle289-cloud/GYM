const API_BASE = import.meta.env.VITE_API_URL || '/api';

export async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const storedToken = token || localStorage.getItem('titan_token');
  if (storedToken) {
    headers.Authorization = `Bearer ${storedToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Error en la comunicación con el servidor.');
  }
  return data;
}
