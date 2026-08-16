import { tokenRotate } from '@/lib/server/blog-publisher-token';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) { return tokenRotate(request, (await params).id); }
