import { downloadResumeExport } from '@/lib/server/journey-workspace';
import { mapJourneyError } from '@/lib/server/journey';
type Context={params:Promise<{handle:string}>};
export async function GET(request:Request,{params}:Context){try{return await downloadResumeExport(request,(await params).handle);}catch(error){return mapJourneyError(error);}}
