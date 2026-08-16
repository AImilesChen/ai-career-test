import { publisherUnpublish } from '@/lib/server/blog-publisher-api';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) { return publisherUnpublish(request, (await params).id); }
