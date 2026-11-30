#!/usr/bin/env node
/**
 * Migrates the entire local EmDash site (schema, block types, content, revisions,
 * native SEO, 76 media binaries, custom Byline fields & profiles, taxonomies,
 * Sections, Widget Areas, Menus, Redirects, and Settings) from `http://localhost:4321`
 * to Cloudflare Workers (`https://the-leftovers.kyletaylored.workers.dev`) using
 * EmDash's official `.emdash` site transfer pipeline (`emdash site export` -> `import`).
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { generatePrefixedToken, TRANSFER_SCOPES, VALID_SCOPES } from '@emdash-cms/auth';
import { ulid } from 'ulidx';

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();
const EMDASH_CLI = path.join(ROOT, 'node_modules/emdash/dist/cli/index.mjs');
const WRANGLER_BIN = path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js');
const LOCAL_URL = (process.env.LOCAL_URL || 'http://localhost:4321').replace(/\/$/, '');
const REMOTE_URL = (process.env.WORKER_URL || 'https://the-leftovers.kyletaylored.workers.dev').replace(/\/$/, '');
// Admin addresses come from the environment so they stay out of this public repo.
// OWNER_EMAIL owns the imported content; FOUNDER_EMAIL is linked to Matt's byline.
const OWNER_EMAIL = (process.env.OWNER_EMAIL || '').toLowerCase();
const FOUNDER_EMAIL = (process.env.FOUNDER_EMAIL || '').toLowerCase();

const ALL_SCOPES = [...new Set([...VALID_SCOPES, ...TRANSFER_SCOPES])];

function sqlLit(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}

async function d1Exec(sql) {
  await execFileAsync(
    process.execPath,
    [WRANGLER_BIN, 'd1', 'execute', 'the-leftovers-cms', '--remote', '--yes', '--command', sql],
    { cwd: ROOT, maxBuffer: 10 * 1024 * 1024 },
  );
}

async function main() {
  const tmpDir = path.join(ROOT, '.emdash');
  fs.mkdirSync(tmpDir, { recursive: true });
  const pkgPath = path.join(tmpDir, 'leftovers-site.emdash');

  // 1. Ensure remote D1 core migrations have run (hit an endpoint that initializes emdash.db)
  console.log(`1/4 Initializing remote Worker D1 (${REMOTE_URL})...`);
  const modeRes = await fetch(`${REMOTE_URL}/_emdash/api/auth/mode`);
  const homeRes = await fetch(`${REMOTE_URL}/`);
  console.log(`    Remote auth/mode: HTTP ${modeRes.status}, home: HTTP ${homeRes.status}`);

  // 2. Mint temporary local PAT & bootstrap remote admin users + temporary remote PAT
  const db = new DatabaseSync(path.join(ROOT, 'data.db'));
  const localAdmins = db
    .prepare("SELECT id, email, name, role FROM users WHERE email <> 'dev@emdash.local'")
    .all();
  const primaryLocalAdmin =
    localAdmins.find((u) => u.email.toLowerCase() === OWNER_EMAIL) ??
    db.prepare('SELECT id, email, name, role FROM users WHERE role >= 50 LIMIT 1').get();

  const localTokenId = `exp_${Date.now()}`;
  const localPat = generatePrefixedToken('ec_pat_');
  const remoteTokenId = `imp_${Date.now()}`;
  const remotePat = generatePrefixedToken('ec_pat_');
  const now = new Date().toISOString();
  const exp = new Date(Date.now() + 20 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO _emdash_api_tokens (id, name, token_hash, prefix, user_id, scopes, expires_at, created_at)
     VALUES (?, 'Temp Site Export Token', ?, ?, ?, ?, ?, ?)`,
  ).run(
    localTokenId,
    localPat.hash,
    localPat.prefix,
    primaryLocalAdmin.id,
    JSON.stringify(ALL_SCOPES),
    exp,
    now,
  );
  db.close();

  if (localAdmins.length === 0 && !OWNER_EMAIL) {
    throw new Error('No local admin users found. Set OWNER_EMAIL to the address that should own the site.');
  }
  const remoteAdminUsers =
    localAdmins.length > 0
      ? localAdmins
      : [{ id: ulid(), email: OWNER_EMAIL, name: 'Site owner', role: 50 }];
  const remoteOwner =
    remoteAdminUsers.find((u) => u.email.toLowerCase() === OWNER_EMAIL) ?? remoteAdminUsers[0];

  try {
    console.log('2/4 Provisioning production Admin accounts & ensuring clean target on remote D1...');
    const dropDynamicTables = [
      'ec_events',
      'ec_faqs',
      'ec_galleries',
      'ec_landing',
      'ec_pages',
      'ec_posts',
      'ec_preorders',
      'ec_products',
      'ec_site_config',
      'ec_sponsors',
      'ec_videos',
      'ec_team',
      '_emdash_fts_events',
      '_emdash_fts_faqs',
      '_emdash_fts_landing',
      '_emdash_fts_pages',
      '_emdash_fts_posts',
      '_emdash_fts_preorders',
    ];
    const clearDomainTables = [
      '_emdash_transfer_staged_files',
      '_emdash_transfer_package_index',
      '_emdash_transfer_identity_map',
      '_emdash_transfer_media_blobs',
      '_emdash_transfer_approvals',
      '_emdash_transfer_operations',
      '_emdash_media_usage',
      '_emdash_media_usage_sources',
      '_emdash_media_usage_work',
      '_emdash_media_usage_collection_deletions',
      '_emdash_media_usage_reconciliations',
      '_emdash_media_usage_index_status',
      'content_taxonomies',
      '_emdash_content_references',
      '_emdash_content_bylines',
      '_emdash_byline_field_values',
      '_emdash_byline_field_group_values',
      '_emdash_byline_fields',
      '_emdash_bylines',
      '_emdash_seo',
      '_emdash_comments',
      '_emdash_comment_reactions',
      '_emdash_redirects',
      'revisions',
      'media',
      'media_folders',
      '_emdash_fields',
      '_emdash_relations',
      '_emdash_collections',
      '_emdash_block_type_versions',
      '_emdash_block_types',
      'taxonomies',
      '_emdash_taxonomy_defs',
      '_emdash_taxonomy_def_groups',
      '_emdash_menu_items',
      '_emdash_menus',
      '_emdash_widgets',
      '_emdash_widget_areas',
      '_emdash_sections',
    ];
    const bootstrapSql = [
      'PRAGMA defer_foreign_keys = true;',
      ...dropDynamicTables.map((t) => `DROP TABLE IF EXISTS "${t}";`),
      ...clearDomainTables.map((t) => `DELETE FROM "${t}";`),
      `INSERT INTO options (name, value) VALUES ('emdash:setup_complete', 'true') ON CONFLICT(name) DO UPDATE SET value = 'true';`,
      ...remoteAdminUsers.map(
        (u) =>
          `INSERT OR IGNORE INTO users (id, email, name, role, email_verified, created_at, updated_at) VALUES (${sqlLit(u.id)}, ${sqlLit(u.email)}, ${sqlLit(u.name)}, ${Number(u.role) || 50}, 1, ${sqlLit(now)}, ${sqlLit(now)});`,
      ),
      `INSERT INTO _emdash_api_tokens (id, name, token_hash, prefix, user_id, scopes, expires_at, created_at) VALUES (${sqlLit(remoteTokenId)}, 'Temp Site Import Token', ${sqlLiteralOrStr(remotePat.hash)}, ${sqlLiteralOrStr(remotePat.prefix)}, (SELECT id FROM users WHERE lower(email) = ${sqlLit(remoteOwner.email.toLowerCase())} LIMIT 1), ${sqlLit(JSON.stringify(ALL_SCOPES))}, ${sqlLit(exp)}, ${sqlLit(now)});`,
    ].join(' ');
    await d1Exec(bootstrapSql);

    // 3. Export local site to .emdash package
    console.log(`3/4 Exporting local EmDash site (${LOCAL_URL}) to package...`);
    fs.rmSync(pkgPath, { force: true });
    const expOut = await execFileAsync(
      process.execPath,
      [
        EMDASH_CLI,
        'site',
        'export',
        '--url',
        LOCAL_URL,
        '--token',
        localPat.raw,
        '--no-comments',
        '--output',
        pkgPath,
      ],
      { cwd: ROOT, maxBuffer: 20 * 1024 * 1024 },
    );
    if (expOut.stdout) console.log(expOut.stdout.trim());
    console.log(`    Package size: ${(fs.statSync(pkgPath).size / (1024 * 1024)).toFixed(2)} MB`);

    // 4. Analyze & Execute import on remote Cloudflare Worker
    console.log(`4/4 Uploading & importing package into ${REMOTE_URL} ...`);
    const analyzeArgs = [
      EMDASH_CLI,
      'site',
      'import',
      pkgPath,
      '--url',
      REMOTE_URL,
      '--token',
      remotePat.raw,
      '--map-principal',
      `dev@emdash.local=${remoteOwner.email}`,
      '--analyze',
      '--json',
    ];
    for (const u of remoteAdminUsers) {
      analyzeArgs.push('--map-principal', `${u.email}=${u.email}`);
    }

    const analyzeRes = await execFileAsync(process.execPath, analyzeArgs, {
      cwd: ROOT,
      maxBuffer: 20 * 1024 * 1024,
    });
    const analyzeJson = JSON.parse(analyzeRes.stdout.trim());
    const planDigest = analyzeJson.planDigest ?? analyzeJson.data?.planDigest;
    if (!planDigest) {
      throw new Error(`Missing planDigest in analyze output: ${analyzeRes.stdout.slice(0, 500)}`);
    }
    console.log(`    Import plan verified (digest: ${planDigest}). Executing import...`);

    const confirmArgs = [
      EMDASH_CLI,
      'site',
      'import',
      pkgPath,
      '--url',
      REMOTE_URL,
      '--token',
      remotePat.raw,
      '--plan',
      planDigest,
      '--confirm',
    ];
    const confirmRes = await execFileAsync(process.execPath, confirmArgs, {
      cwd: ROOT,
      maxBuffer: 20 * 1024 * 1024,
    });
    if (confirmRes.stdout) console.log(confirmRes.stdout.trim());

    // Link user_id on remote _emdash_bylines so author profiles link to admin users
    await d1Exec(
      `UPDATE _emdash_bylines SET user_id = (SELECT id FROM users WHERE lower(email) = ${sqlLit(remoteOwner.email.toLowerCase())} LIMIT 1) WHERE slug = 'kyle-taylor' AND user_id IS NULL;` +
        (FOUNDER_EMAIL
          ? ` UPDATE _emdash_bylines SET user_id = (SELECT id FROM users WHERE lower(email) = ${sqlLit(FOUNDER_EMAIL)} LIMIT 1) WHERE slug = 'matt-engles' AND user_id IS NULL;`
          : ''),
    ).catch(() => {});

    console.log('✅ Official EmDash site transfer to Cloudflare Workers complete!');
  } finally {
    // Clean up temporary tokens and package artifact
    fs.rmSync(pkgPath, { force: true });
    try {
      const cleanupDb = new DatabaseSync(path.join(ROOT, 'data.db'));
      cleanupDb.prepare('DELETE FROM _emdash_api_tokens WHERE id = ?').run(localTokenId);
      cleanupDb.close();
    } catch {}
    await d1Exec(`DELETE FROM _emdash_api_tokens WHERE id = ${sqlLit(remoteTokenId)};`).catch(() => {});
  }
}

const sqlLiteralOrStr = sqlLit;

main().catch((err) => {
  console.error('❌ Site transfer failed:', err?.message || err);
  if (err?.stderr) console.error(err.stderr);
  if (err?.stdout) console.error(err.stdout);
  process.exit(1);
});
