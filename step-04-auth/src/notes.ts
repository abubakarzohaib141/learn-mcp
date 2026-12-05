
import { env } from "cloudflare:workers";
import { z } from "zod/v4";
import {
  noteKey,
  notePrefix,
  canListCompanyMembers,
  type TenantIdentity
} from "./tenant";

export const categories = [
  "general",
  "sales",
  "follow_up",
  "meeting"
] as const;

export const noteSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  content: z.string(),
  category: z.enum(categories),
  createdAt: z.string()
});

export type Note = z.infer<typeof noteSchema>;

export async function listNotes(
  identity: TenantIdentity,
  category?: typeof categories[number],
  limit = 50
): Promise<Note[]> {
  const notes: Note[] = [];
  let cursor: string | undefined;

  do {
    const page = await env.NOTES.list({
      prefix: notePrefix(identity),
      limit: 1000,
      ...(cursor ? { cursor } : {})
    });

    const values = await Promise.all(
      page.keys.map((key) =>
        env.NOTES.get<Note>(key.name, "json")
      )
    );

    for (const value of values) {
      if (!value) continue;

      const parsed = noteSchema.safeParse(value);
      if (!parsed.success) continue;

      if (category && parsed.data.category !== category) {
        continue;
      }

      notes.push(parsed.data);
    }

    if (page.list_complete || notes.length >= limit) {
      break;
    }

    cursor = page.cursor;
  } while (cursor);

  notes.sort(
    (a, b) =>
      new Date(b.createdAt).getTime() -
      new Date(a.createdAt).getTime()
  );

  return notes.slice(0, limit);
}

export async function getNote(
  identity: TenantIdentity,
  id: string
): Promise<Note | null> {
  const value = await env.NOTES.get<unknown>(
    noteKey(identity, id),
    "json"
  );

  if (!value) return null;

  const parsed = noteSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export async function createNote(
  identity: TenantIdentity,
  input: {
    title: string;
    content: string;
    category: typeof categories[number];
  }
): Promise<Note> {
  const note: Note = {
    id: crypto.randomUUID(),
    title: input.title,
    content: input.content,
    category: input.category,
    createdAt: new Date().toISOString()
  };

  await env.NOTES.put(
    noteKey(identity, note.id),
    JSON.stringify(note)
  );

  return note;
}

export async function deleteNote(
  identity: TenantIdentity,
  id: string
): Promise<boolean> {
  const key = noteKey(identity, id);
  const existing = await env.NOTES.get(key);

  if (existing === null) {
    return false;
  }

  await env.NOTES.delete(key);
  return true;
}

export async function listCompanyMembers(
  identity: TenantIdentity
) {
  if (!canListCompanyMembers(identity)) {
    throw new Error("FORBIDDEN: Admin role required.");
  }

  const result = await env.AUTH_DB
    .prepare(`
      SELECT
        "user".id,
        "user".name,
        "user".email,
        member.role
      FROM member
      INNER JOIN "user"
        ON "user".id = member.user_id
      WHERE member.organization_id = ?
      ORDER BY member.created_at ASC
    `)
    .bind(identity.organizationId)
    .all();

  return result.results;
}
