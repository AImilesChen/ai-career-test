import { createGrowthCheckin } from '@/lib/server/growth';
import { growthRoute } from '@/lib/server/growth-route';
type Context = { params: Promise<{ id: string; itemId: string }> };
export async function POST(request: Request, context: Context) { const { id, itemId } = await context.params; return growthRoute(() => createGrowthCheckin(request, id, itemId)); }
