/** An error that is safe to show to the user. Rendered as {title, status, detail, errors, requestId}. */
export class ApiError extends Error {
  errors: Record<string, string> = {};
  extra: Record<string, unknown> = {};
  constructor(public status: number, detail: string) { super(detail); }
  field(name: string, message: string) { this.errors[name] = message; return this; }
  with(key: string, value: unknown) { this.extra[key] = value; return this; }
  static bad(detail: string, field?: string, fieldMsg?: string) { const e = new ApiError(400, detail); if (field) e.field(field, fieldMsg ?? detail); return e; }
  static unauthorized(d: string) { return new ApiError(401, d); }
  static forbidden(d: string) { return new ApiError(403, d); }
  static notFound(what: string) { return new ApiError(404, `${what} not found`); }
  static conflict(d: string) { return new ApiError(409, d); }
  static tooMany(d: string) { return new ApiError(429, d); }
}

const TITLES: Record<number, string> = { 400: 'Validation failed', 401: 'Unauthorized', 402: 'Payment Required', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 429: 'Too Many Requests', 500: 'Internal Server Error', 503: 'Service Unavailable' };
export const titleFor = (s: number) => TITLES[s] ?? 'Error';
