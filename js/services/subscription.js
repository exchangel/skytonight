/**
 * subscription.js — Talks to the subscription server (server/Code.gs, a Google Apps Script
 * web app). Its URL comes from config.json; when it is empty, email is simply unavailable.
 *
 * Requests are POSTs with a text/plain JSON body: Apps Script cannot answer CORS preflight
 * requests, and text/plain avoids them.
 */

let apiUrl = null;

export async function loadConfig() {
  try {
    const res = await fetch('config.json', { cache: 'no-cache' });
    apiUrl = res.ok ? (await res.json()).subscribeApi || '' : '';
  } catch {
    apiUrl = '';
  }
  return apiUrl;
}

export function isConfigured() {
  return Boolean(apiUrl);
}

async function call(action, payload) {
  if (!apiUrl) throw new Error('not-configured');
  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, ...payload }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'error');
  return data;
}

export const subscribe = (email, settings) => call('subscribe', { email, settings });
export const confirm = (token) => call('confirm', { token });
export const update = (token, settings) => call('update', { token, settings });
export const unsubscribe = (token) => call('unsubscribe', { token });
