import { db } from './index.ts';
import { collections, users } from './schema.ts';
import { eq } from 'drizzle-orm';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  photoUrl?: string | null
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
        photoUrl: photoUrl ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(displayName !== undefined ? { displayName } : {}),
          ...(photoUrl !== undefined ? { photoUrl } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    const user = result[0];

    // Ensure every new user starts with starter editorial collections if they have none
    const existingCollections = await db
      .select({ id: collections.id })
      .from(collections)
      .where(eq(collections.userId, user.id))
      .limit(1);

    if (existingCollections.length === 0) {
      await db.insert(collections).values([
        {
          userId: user.id,
          name: 'Interesting AI & Local Systems',
          description: 'Local-first inference engines, agent frameworks, and retrieval tooling.',
        },
        {
          userId: user.id,
          name: 'Visual Development & Creative Tech',
          description: 'Node editors, canvases, design systems, and multimedia primitives.',
        },
      ]);
    }

    return user;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('Failed to retrieve user profile.', { cause: error });
  }
}
