import { env } from './env';
import { BlogAccessError, blogPrivateHeaders, requireBlog, requireBlogWrite } from './blog-auth';
import { withBlogIdempotency } from './blog-idempotency';
import { mediaObjectKey } from '@/lib/blog/contract';

const allowed = new Map([
  ['image/jpeg', ['jpg', 'jpeg']], ['image/png', ['png']], ['image/webp', ['webp']], ['image/gif', ['gif']],
]);
function validMagic(type: string, bytes: Uint8Array): boolean {
  if (type === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === 'image/png') return bytes.slice(0, 8).every((value, i) => value === [137,80,78,71,13,10,26,10][i]);
  if (type === 'image/webp') return new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP';
  if (type === 'image/gif') return ['GIF87a', 'GIF89a'].includes(new TextDecoder().decode(bytes.slice(0, 6)));
  return false;
}
export async function uploadBlogMedia(request: Request): Promise<Response> {
  try {
    const { session } = await requireBlog(request, 'edit');
    requireBlogWrite(request, session, true);
    const form = await request.clone().formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) throw new BlogAccessError(400, 'MEDIA_REQUIRED', 'A multipart file is required.');
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    if (!allowed.get(file.type)?.includes(extension)) throw new BlogAccessError(400, 'MEDIA_TYPE_INVALID', 'File MIME type and extension must match.');
    if (file.size > 5 * 1024 * 1024) throw new BlogAccessError(413, 'MEDIA_TOO_LARGE', 'Blog media is limited to 5 MB.');
    const bytes = await file.arrayBuffer();
    if (!validMagic(file.type, new Uint8Array(bytes))) throw new BlogAccessError(400, 'MEDIA_CONTENT_INVALID', 'File content does not match its declared image type.');
    const metadata = new TextEncoder().encode(`${file.name}\0${file.type}\0${file.size}\0${String(form?.get('alt_text') || '')}\0`);
    const requestHashInput = new Uint8Array(metadata.byteLength + bytes.byteLength);
    requestHashInput.set(metadata); requestHashInput.set(new Uint8Array(bytes), metadata.byteLength);
    return await withBlogIdempotency(request, session.userId!, '/v1/admin/blog/media', '', async () => {
      if (!env().BLOG_BUCKET) throw new BlogAccessError(503, 'BLOG_MEDIA_UNAVAILABLE', 'Blog media storage is unavailable.');
      const assetId = crypto.randomUUID().replaceAll('-', '');
      const key = mediaObjectKey(new Date(), assetId);
      await env().BLOG_BUCKET.put(key, bytes, { httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' } });
      const time = new Date().toISOString();
      try {
        await env().DB.batch([
          env().DB.prepare('INSERT INTO blog_media(id,object_key,mime_type,byte_size,alt_text,uploaded_by,created_at) VALUES(?,?,?,?,?,?,?)')
            .bind(assetId, key, file.type, file.size, String(form?.get('alt_text') || '') || null, session.userId, time),
          env().DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'media_upload','media',?,?,?)")
            .bind(crypto.randomUUID(), session.userId, assetId, JSON.stringify({ mime_type: file.type, byte_size: file.size }), time),
        ]);
      } catch (error) {
        await env().BLOG_BUCKET.delete(key).catch(() => undefined);
        throw error;
      }
      return blogPrivateHeaders(Response.json({ id: assetId, object_key: key, url: `/v1/blog/media/${key.slice(5)}`, mime_type: file.type, byte_size: file.size }, { status: 201 }));
    }, requestHashInput.buffer);
  } catch (error) {
    const value = error instanceof BlogAccessError ? error : new BlogAccessError(503, 'BLOG_UNAVAILABLE', 'Blog operation unavailable.');
    return blogPrivateHeaders(Response.json({ error: { code: value.code, message: value.message } }, { status: value.status }));
  }
}
