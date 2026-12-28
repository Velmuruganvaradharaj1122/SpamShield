let configCache = null;
let insightsCache = null;

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    ...options,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    throw new Error(data?.detail || `Request failed (${res.status}).`);
  }
  return data;
}

export async function getConfig() {
  if (!configCache) {
    configCache = await fetchJson('/api/config');
  }
  return configCache;
}

export async function getInsights() {
  if (!insightsCache) {
    insightsCache = await fetchJson('/api/insights');
  }
  return insightsCache;
}

export async function predictMessage(message) {
  return fetchJson('/api/predict', {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
}

export async function predictBatch(messages) {
  return fetchJson('/api/predict-batch', {
    method: 'POST',
    body: JSON.stringify({ messages }),
  });
}
