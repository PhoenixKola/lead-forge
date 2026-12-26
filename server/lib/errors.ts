export class HttpError extends Error {
  readonly status: 400 | 403 | 404 | 409 | 422 | 502 | 503;
  constructor(status: HttpError['status'], message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export const notFound = (what: string) => new HttpError(404, `${what} not found`);
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
