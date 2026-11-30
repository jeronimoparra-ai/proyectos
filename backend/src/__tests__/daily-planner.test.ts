import { expect, it } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

it('schedules the first review, deduplicates submissions and claims only due reminders', async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT null::uuid';
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;`);
    const dir = new URL('../database/migrations/', import.meta.url);
    for (const name of (await readdir(dir)).filter(n => n.endsWith('.sql')).sort()) {
      await db.exec(await readFile(new URL(name, dir), 'utf8'));
    }
    const user = crypto.randomUUID();
    await db.query('INSERT INTO auth.users VALUES ($1)', [user]);
    const task = await db.query<{task_id: string}>("SELECT task_id FROM create_academic_task_atomic($1,'Study')", [user]);
    expect((await db.query('SELECT id FROM academic_tasks WHERE next_review_at <= now()')).rows).toHaveLength(1);
    const args = [user, task.rows[0].task_id, crypto.randomUUID()];
    const record = () => db.query('SELECT total_reviews,is_duplicate FROM record_review_atomic($1,$2,4,NULL,NULL,$3)', args);
    expect((await record()).rows[0]).toEqual({total_reviews: 1, is_duplicate: false});
    expect((await record()).rows[0]).toEqual({total_reviews: 1, is_duplicate: true});
    const id = crypto.randomUUID();
    await db.query("INSERT INTO tasks(id,user_id,title) VALUES ($1,$2,'Plan')", [id,user]);
    await db.query("INSERT INTO reminders(task_id,user_id,remind_at) VALUES ($1,$2,now()),($1,$2,now()+ interval '1 day')", [id,user]);
    const claim = () => db.query("SELECT * FROM claim_due_reminders('test',25,300)");
    expect((await claim()).rows).toHaveLength(1);
    expect((await claim()).rows).toHaveLength(0);
  } finally {
    await db.close();
  }
}, 30000);
