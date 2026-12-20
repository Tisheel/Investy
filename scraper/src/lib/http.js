const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

export class HttpError extends Error {
  constructor(status, url) {
    super(`HTTP ${status} for ${url}`);
    this.status = status;
    this.url = url;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * GET a URL as text, retrying network errors and 5xx responses with backoff.
 * 4xx responses are thrown immediately (callers use 404 to detect missing files).
 */
export async function fetchText(url, { retries = 2, timeoutMs = 45_000, headers = {} } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': USER_AGENT, accept: '*/*', ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new HttpError(res.status, url);
      return await res.text();
    } catch (err) {
      if (err instanceof HttpError && err.status < 500) throw err;
      lastError = err;
      if (attempt < retries) await sleep(1000 * 2 ** attempt);
    }
  }
  // fetch() hides the useful reason (e.g. a TLS error code) in err.cause.
  const code = lastError?.cause?.code;
  throw new Error(`Failed to fetch ${url}: ${code ?? lastError?.message}`, { cause: lastError });
}
