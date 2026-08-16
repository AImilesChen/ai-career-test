import { publisherPublish } from '@/lib/server/blog-publisher-api';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) { return publisherPublish(request, (await params).id); }
