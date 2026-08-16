type ApiError = {
  error?: {
    code?: string;
    message?: string;
    fields?: Array<{ field?: string; message?: string }>;
  };
};

const fieldLabel = (field: string) => field
  .split('_')
  .map((part, index) => part === 'seo' ? 'SEO' : index === 0 ? `${part.charAt(0).toUpperCase()}${part.slice(1)}` : part)
  .join(' ');

export function blogActionErrorMessage(result: ApiError, fallback: string): string {
  const fields = result.error?.fields?.filter((field) => field.field && field.message) || [];
  if (fields.length) {
    return `Before publishing, fix: ${fields.map((field) => `${fieldLabel(field.field!)} — ${field.message}`).join(' ')}`;
  }
  return result.error?.message || fallback;
}