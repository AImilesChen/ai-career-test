import { mapJourneyError } from '@/lib/server/journey';
import { downloadCoverLetterExport } from '@/lib/server/journey-cover-letter';
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context): Promise<Response> { try { const { id } = await context.params; return await downloadCoverLetterExport(request, id); } catch (error) { return mapJourneyError(error); } }
