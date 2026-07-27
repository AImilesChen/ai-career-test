import { createGrowthPlan, listGrowthPlans } from '@/lib/server/growth';
import { growthRoute } from '@/lib/server/growth-route';
export async function GET(request: Request) { return growthRoute(() => listGrowthPlans(request)); }
export async function POST(request: Request) { return growthRoute(() => createGrowthPlan(request)); }
