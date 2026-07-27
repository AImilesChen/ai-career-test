import { getGrowthShare, revokeGrowthShare } from '@/lib/server/growth';
import { growthRoute } from '@/lib/server/growth-route';
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) { const { id } = await context.params; return growthRoute(() => getGrowthShare(request, id)); }
export async function DELETE(request: Request, context: Context) { const { id } = await context.params; return growthRoute(() => revokeGrowthShare(request, id)); }
