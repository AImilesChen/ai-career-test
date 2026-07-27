import { createGrowthShare, listGrowthShares } from '@/lib/server/growth';
import { growthRoute } from '@/lib/server/growth-route';
export async function GET(request: Request) { return growthRoute(() => listGrowthShares(request)); }
export async function POST(request: Request) { return growthRoute(() => createGrowthShare(request)); }
