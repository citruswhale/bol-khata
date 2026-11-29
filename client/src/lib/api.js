const SESSION_KEY = 'bolkhata.session';

export function sessionId() {
  try {
    let id = localStorage.getItem(SESSION_KEY);
    if (!id) {
      id = 'dev-' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return 'dev-anon';
  }
}

async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  meta: () => request('GET', '/api/meta'),
  home: () => request('GET', '/api/home'),
  customer: (id) => request('GET', `/api/customers/${id}`),
  updateCustomer: (id, patch) => request('PATCH', `/api/customers/${id}`, patch),
  setup: (body) => request('POST', '/api/setup', body),
  updateShop: (patch) => request('PATCH', '/api/shop', patch),
  turn: (body) => request('POST', '/api/voice/turn', { sessionId: sessionId(), ...body }),
  cancelTurn: () => request('POST', '/api/voice/cancel', { sessionId: sessionId() }),
  addEntry: (body) => request('POST', '/api/entries', body),
  undo: (id) => request('POST', `/api/entries/${id}/undo`, { sessionId: sessionId() }),
  confirmEntry: (id) => request('POST', `/api/entries/${id}/confirm`),
  editEntry: (id, patch) => request('PATCH', `/api/entries/${id}`, patch),
  remind: (body) => request('POST', '/api/reminders', body),
  resetDemo: () => request('POST', '/api/demo/reset'),
  freshShop: () => request('POST', '/api/demo/fresh'),
};
