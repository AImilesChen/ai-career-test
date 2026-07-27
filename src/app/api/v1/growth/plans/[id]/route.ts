import { getGrowthPlan, updateGrowthPlan } from '@/lib/server/growth';
import { growthRoute } from '@/lib/server/growth-route';
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) { const { id } = await context.params; return growthRoute(() => getGrowthPlan(request, id)); }
export async function PATCH(request: Request, context: Context) { const { id } = await context.params; return growthRoute(() => updateGrowthPlan(request, id)); }
