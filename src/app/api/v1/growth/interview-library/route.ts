import { getGrowthLibrary, updateGrowthLibraryStatus } from '@/lib/server/growth';
import { growthRoute } from '@/lib/server/growth-route';
export async function GET(request: Request) { return growthRoute(() => getGrowthLibrary(request, 'interview')); }
export async function POST(request: Request) { return growthRoute(() => updateGrowthLibraryStatus(request, 'interview')); }
