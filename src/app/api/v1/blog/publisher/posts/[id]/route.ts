import { publisherGet, publisherPatch } from '@/lib/server/blog-publisher-api';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) { return publisherGet(request, (await params).id); }
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) { return publisherPatch(request, (await params).id); }
