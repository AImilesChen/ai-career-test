import { mapJourneyError } from '@/lib/server/journey';
import { downloadResumeExport } from '@/lib/server/journey-resume';

type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context): Promise<Response> {
  try {
    const { id } = await context.params;
    return await downloadResumeExport(request, id);
  } catch (error) {
    return mapJourneyError(error);
  }
}
