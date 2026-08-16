import { publisherCreate, publisherList } from '@/lib/server/blog-publisher-api';
export const dynamic = 'force-dynamic';
export const GET = publisherList;
export const POST = publisherCreate;
