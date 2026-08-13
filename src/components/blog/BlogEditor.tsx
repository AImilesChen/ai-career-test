'use client';

import { useEffect, useState } from 'react';
import { BLOG_CATEGORIES } from '@/lib/blog/contract';

type EditorPost = Record<string, unknown> & { version?: number };

function csrfToken() {
  return decodeURIComponent(document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith('__aict_csrf='))?.slice(12) || '');
}

export function BlogEditor({ id }: { id?: string }) {
  const [post, setPost] = useState<EditorPost | null>(id ? null : {});
  const [message, setMessage] = useState(id ? 'Loading article…' : '');
  const [saving, setSaving] = useState(false);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverKey, setCoverKey] = useState('');
  const [coverAlt, setCoverAlt] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    fetch(`/v1/admin/blog/posts/${id}`, { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error?.message || 'Article could not be loaded.');
        if (active) {
          setPost(body.post);
          setCoverKey(typeof body.post?.cover_image_key === 'string' ? body.post.cover_image_key : '');
          setCoverAlt(typeof body.post?.cover_image_alt === 'string' ? body.post.cover_image_alt : '');
          setMessage('');
        }
      })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : 'Article could not be loaded.'); });
    return () => { active = false; };
  }, [id]);

  async function save(form: FormData) {
    if (saving) return;
    setSaving(true);
    setMessage('Saving draft…');
    const input = Object.fromEntries(form);
    delete input.version;
    try {
      const response = await fetch(id ? `/v1/admin/blog/posts/${id}` : '/v1/admin/blog/posts', {
        method: id ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken(),
          ...(id ? { 'If-Match': String(post?.version || 1) } : { 'Idempotency-Key': crypto.randomUUID() }),
        },
        body: JSON.stringify(input),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error?.message || 'Draft was not saved.');
      if (id) {
        setPost((current) => ({ ...current, ...input, version: body.version }));
        setMessage('Draft saved.');
      } else {
        window.location.assign(`/admin/blog/posts/${body.id}/edit`);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Draft was not saved.');
    } finally {
      setSaving(false);
    }
  }

  async function uploadCover() {
    if (!coverFile || uploading) return;
    setUploading(true);
    setMessage('Uploading cover…');
    try {
      const form = new FormData();
      form.set('file', coverFile);
      form.set('alt_text', coverAlt);
      const response = await fetch('/v1/admin/blog/media', {
        method: 'POST',
        headers: { 'X-CSRF-Token': csrfToken(), 'Idempotency-Key': crypto.randomUUID() },
        body: form,
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error?.message || 'Cover could not be uploaded.');
      setCoverKey(String(body.object_key || ''));
      setMessage('Cover uploaded. Save the draft to attach it.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Cover could not be uploaded.');
    } finally {
      setUploading(false);
    }
  }

  if (!post) return <section className="blog-admin-card" aria-live="polite"><p>{message}</p></section>;
  const value = (field: string) => typeof post[field] === 'string' ? String(post[field]) : '';

  return (
    <form className="blog-editor" action={save}>
      <header className="blog-admin-heading">
        <div><p className="eyebrow">AI Career Test Blog CMS</p><h1>{id ? 'Edit article' : 'New article'}</h1></div>
        <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save draft'}</button>
      </header>
      <div className="blog-editor-grid">
        <section className="blog-admin-card blog-editor-main">
          <label>Title<input name="title" required minLength={10} maxLength={120} defaultValue={value('title')} /></label>
          <label>Slug<input name="slug" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" defaultValue={value('slug')} /></label>
          <label>Excerpt<textarea name="excerpt" required minLength={50} maxLength={320} defaultValue={value('excerpt')} /></label>
          <label>Markdown<textarea name="content_source" rows={22} required defaultValue={value('content_source')} /></label>
        </section>
        <aside className="blog-editor-rail">
          <section className="blog-admin-card">
            <h2>Publishing details</h2>
            <label>Category<select name="category_id" defaultValue={value('category_id') || BLOG_CATEGORIES[0].id}>{BLOG_CATEGORIES.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
            <label>Author name<input name="author_name" defaultValue={value('author_name')} /></label>
            <label>Author bio<textarea name="author_bio" defaultValue={value('author_bio')} /></label>
            <label>Cover image<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => setCoverFile(event.target.files?.[0] || null)} /></label>
            <button className="btn btn-secondary" type="button" disabled={!coverFile || uploading} onClick={uploadCover}>{uploading ? 'Uploading…' : 'Upload cover'}</button>
            <input name="cover_image_key" type="hidden" value={coverKey} />
            {coverKey ? <p className="muted">Cover uploaded and ready to save.</p> : null}
            <label>Cover alt<input name="cover_image_alt" value={coverAlt} onChange={(event) => setCoverAlt(event.target.value)} /></label>
          </section>
          <section className="blog-admin-card">
            <h2>Search fields</h2>
            <label>SEO title<input name="seo_title" maxLength={60} defaultValue={value('seo_title')} /></label>
            <label>Meta description<textarea name="meta_description" maxLength={160} defaultValue={value('meta_description')} /></label>
            <label>Primary query intent<textarea name="primary_query_intent" defaultValue={value('primary_query_intent')} /></label>
            <label>Intent conflict checked at<input type="datetime-local" name="intent_conflict_checked_at" defaultValue={value('intent_conflict_checked_at').slice(0, 16)} /></label>
          </section>
        </aside>
      </div>
      <p className="blog-editor-message" role="status" aria-live="polite">{message}</p>
    </form>
  );
}
