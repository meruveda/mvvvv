import { query } from '../db';
import { insertRow, inClause } from './sql';
import { hasColumn } from '../../services/schemaGuard';

export async function insertMedia(data: Record<string, any>): Promise<any> {
  return insertRow('media', data);
}

export async function listMedia(opts: { folder?: string; search?: string }): Promise<any[]> {
  const clauses: string[] = [];
  const params: any[] = [];

  if (opts.folder) {
    params.push(opts.folder);
    clauses.push(`bucket = $${params.length}`);
  }
  if (opts.search) {
    params.push(`%${opts.search}%`);
    clauses.push(`filename ILIKE $${params.length}`);
  }

  return query(
    `SELECT * FROM media
     ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''}
     ORDER BY created_at DESC`,
    params,
  );
}

export async function getMediaById(id: string): Promise<any | null> {
  const rows = await query('SELECT storage_path, bucket FROM media WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function deleteMediaById(id: string): Promise<void> {
  await query('DELETE FROM media WHERE id = $1', [id]);
}

export async function findMediaByUrls(urls: string[]): Promise<any[]> {
  if (urls.length === 0) return [];
  return query(
    `SELECT id, storage_path, bucket, public_url FROM media WHERE public_url IN ${inClause(urls.length)}`,
    urls,
  );
}

/**
 * Return the subset of `urls` still referenced by any product, banner, blog, or
 * category so removing a shared image from one record does not delete it out
 * from under another.
 */
export async function findReferencedUrls(urls: string[]): Promise<Set<string>> {
  if (urls.length === 0) return new Set();
  const referenced = new Set<string>();
  const urlSet = new Set(urls);
  const placeholderList = inClause(urls.length);

  const productRows = await query<{ url: string }>(
    `SELECT DISTINCT COALESCE(
        NULLIF(elem->>'url', ''),
        CASE WHEN jsonb_typeof(elem) = 'string' THEN elem #>> '{}' ELSE NULL END
      ) AS url
       FROM products,
            jsonb_array_elements(
              CASE WHEN jsonb_typeof(images) = 'array' THEN images ELSE '[]'::jsonb END
            ) AS elem
      WHERE COALESCE(
        NULLIF(elem->>'url', ''),
        CASE WHEN jsonb_typeof(elem) = 'string' THEN elem #>> '{}' ELSE NULL END
      ) IN ${placeholderList}`,
    urls,
  );
  for (const row of productRows) {
    if (row.url && urlSet.has(row.url)) referenced.add(row.url);
  }

  const bannerRows = await query<{ url: string }>(
    `SELECT DISTINCT image_url AS url FROM banners WHERE image_url IN ${placeholderList}`,
    urls,
  );
  for (const row of bannerRows) {
    if (row.url && urlSet.has(row.url)) referenced.add(row.url);
  }

  if (await hasColumn('blogs', 'featured_image')) {
    const blogRows = await query<{ url: string }>(
      `SELECT DISTINCT featured_image AS url FROM blogs WHERE featured_image IN ${placeholderList}`,
      urls,
    );
    for (const row of blogRows) {
      if (row.url && urlSet.has(row.url)) referenced.add(row.url);
    }
  }

  const catCols = [
    (await hasColumn('categories', 'image')) ? 'image' : null,
    (await hasColumn('categories', 'banner')) ? 'banner' : null,
  ].filter(Boolean) as string[];
  for (const col of catCols) {
    const catRows = await query<{ url: string }>(
      `SELECT DISTINCT "${col}" AS url FROM categories WHERE "${col}" IN ${placeholderList}`,
      urls,
    );
    for (const row of catRows) {
      if (row.url && urlSet.has(row.url)) referenced.add(row.url);
    }
  }

  return referenced;
}

export async function deleteMediaByIds(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await query(`DELETE FROM media WHERE id IN ${inClause(ids.length)}`, ids);
}
