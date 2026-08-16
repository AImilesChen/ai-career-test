import { tokenRevoke } from '@/lib/server/blog-publisher-token';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) { return tokenRevoke(request, (await params).id); }
