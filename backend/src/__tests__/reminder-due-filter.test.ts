import { PGlite } from '@electric-sql/pglite';
import { readdir, readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';

it('claims only due reminders owned by live tasks and respects the lease', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
    `);
    const migrations = new URL('../database/migrations/', import.meta.url);
    const files = (await readdir(migrations)).filter(name => /^\d{3}_.*\.sql$/.test(name)).sort();
    for (const file of files) {
      await db.exec(await readFile(new URL(file, migrations), 'utf8'));
    }

    // PostgreSQL keeps now() fixed throughout the transaction, including the claim.
    await db.transaction(async tx => {
      const user = await tx.query<{ id: string }>('INSERT INTO auth.users DEFAULT VALUES RETURNING id');
      const task = await tx.query<{ id: string }>(
        "INSERT INTO public.tasks (user_id, title) VALUES ($1, 'Synthetic reminder task') RETURNING id",
        [user.rows[0].id],
      );
      await tx.exec('SET LOCAL ROLE service_role');
      const overdue = '00000000-0000-4000-8000-000000000001';
      const dueNow = '00000000-0000-4000-8000-000000000002';
      const future = '00000000-0000-4000-8000-000000000003';
      await tx.query(`
        INSERT INTO public.reminders (user_id, task_id, id, remind_at) VALUES
          ($1, $2, $3, now() - interval '1 day'),
          ($1, $2, $4, now()),
          ($1, $2, $5, now() + interval '90 days')
      `, [user.rows[0].id, task.rows[0].id, overdue, dueNow, future]);

      const deletedTask = await tx.query<{ id: string }>(
        "INSERT INTO public.tasks (user_id, title, deleted_at) VALUES ($1, 'Removed task', now()) RETURNING id",
        [user.rows[0].id],
      );
      const removed = '00000000-0000-4000-8000-000000000004';
      await tx.query('INSERT INTO public.reminders (user_id, task_id, id, remind_at) VALUES ($1, $2, $3, now())',
        [user.rows[0].id, deletedTask.rows[0].id, removed]);

      const claimed = await tx.query(`
        SELECT id FROM public.claim_due_reminders('synthetic-worker', 10, 300) ORDER BY remind_at
      `);
      expect(claimed.rows).toEqual([{ id: overdue }, { id: dueNow }]);

      const pending = await tx.query(
        'SELECT claimed_at, locked_by FROM public.reminders WHERE id IN ($1, $2)', [future, removed],
      );
      expect(pending.rows).toEqual([{ claimed_at: null, locked_by: null }, { claimed_at: null, locked_by: null }]);
      const secondClaim = await tx.query("SELECT id FROM public.claim_due_reminders('worker-b', 10, 300)");
      expect(secondClaim.rows).toEqual([]);
      await tx.query("UPDATE public.reminders SET claimed_at = now() - interval '301 seconds' WHERE id = $1", [overdue]);
      const retry = await tx.query("SELECT id FROM public.claim_due_reminders('worker-b', 10, 300)");
      expect(retry.rows).toEqual([{ id: overdue }]);
    });
  } finally {
    await db.close();
  }
}, 30_000);
