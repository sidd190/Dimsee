export async function securityRequest<T>(apiUrl: string, path: string, data?: unknown): Promise<T> {
  const response = await fetch(apiUrl + path, {
    method: data === undefined ? 'GET' : 'POST',
    credentials: 'include',
    ...(data === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    })
  });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('This authentication method is unavailable.');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Authentication failed. Try again.');
  return result;
}
