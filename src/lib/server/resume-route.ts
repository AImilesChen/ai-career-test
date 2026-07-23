import { errorResponse, jsonResponse } from './http';

export type RouteError = Error & { status?: number; code?: string };
export async function resumeRoute(run: () => Promise<unknown>): Promise<Response> {
  try { return jsonResponse(await run()); }
  catch (error) {
    const value = error as RouteError;
    return errorResponse(value.message || 'The private resume service could not complete this request.', value.status || 500, value.code || 'resume_request_failed');
  }
}
export async function resumeBinaryRoute(run: () => Promise<Response>): Promise<Response> {
  try { return await run(); }
  catch (error) {
    const value = error as RouteError;
    return errorResponse(value.message || 'The private resume service could not complete this request.', value.status || 500, value.code || 'resume_request_failed');
  }
}
