import { transition } from '@/lib/server/blog-admin';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return transition(request, (await params).id, 'draft');
}
