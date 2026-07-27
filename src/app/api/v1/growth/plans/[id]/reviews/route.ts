import { createWeeklyReview } from '@/lib/server/growth';
import { growthRoute } from '@/lib/server/growth-route';
type Context = { params: Promise<{ id: string }> };
export async function POST(request: Request, context: Context) { const { id } = await context.params; return growthRoute(() => createWeeklyReview(request, id)); }
