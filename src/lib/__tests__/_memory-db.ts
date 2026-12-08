import fs from 'node:fs';
import path from 'node:path';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import {
  clearPublishedConfigCache,
  clearServerCache,
  commitTransactionCacheInvalidations,
  discardTransactionCacheInvalidations,
  registerTransactionCacheScope,
} from '../../server/cache';
import {
  type DbClient,
  type DbQueryClient,
  type SqlParam,
  translatePlaceholders,
  wrapPgError,
} from '../../server/db';
import { DEFAULT_BASE_FIREWALL_TEMPLATE } from '../../server/default-template';
import { computeConfigHash, generateFirewall } from '../config-generator';

export interface InMemoryTestDb extends DbClient {
  queryLog: string[];
}

let templateDumpPromise: Promise<File | Blob> | null = null;

async function getTemplateDump(): Promise<File | Blob> {
  if (!templateDumpPromise) {
    templateDumpPromise = (async () => {
      const pg = await PGlite.create();
      await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');

      const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
      const migrationFiles = fs
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith('.sql'))
        .sort();

      for (const file of migrationFiles) {
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
        await pg.exec(sql);
      }

      const now = new Date().toISOString();
      const initialFirewall = generateFirewall({
        baseFirewallTemplate: DEFAULT_BASE_FIREWALL_TEMPLATE,
        groups: [],
        devices: [],
        allowAllMode: false,
      });
      const initialHash = computeConfigHash(initialFirewall, '');

      await pg.query(
        `INSERT INTO accounts (id, email, firebase_uid, name, avatar_url, role, status, token_version, created_at, updated_at)
         VALUES
           ('acc_admin_primary', 'admin@example.com', NULL, 'OpenWrt Admin', NULL, 'ADMIN', 'ACTIVE', 1, $1, $1),
           ('acc_member_manager', 'sadia@home.local', NULL, 'Sadia Rahman', NULL, 'MEMBER', 'ACTIVE', 1, $1, $1)`,
        [now]
      );

      await pg.query(
        `INSERT INTO groups (id, name, description, enabled, start_date, stop_date, start_time, stop_time, weekdays, created_at, updated_at)
         VALUES
           ('grp_family', 'Family Devices', '', TRUE, NULL, NULL, NULL, NULL, '', $1, $1),
           ('grp_homelab', 'Home Lab', '', TRUE, NULL, NULL, NULL, NULL, '', $1, $1)`,
        [now]
      );

      await pg.query(
        `INSERT INTO group_permissions (id, account_id, group_id, permission)
         VALUES ('gp_1', 'acc_member_manager', 'grp_family', 'MANAGE')`
      );

      await pg.query(
        `UPDATE router_settings
         SET base_firewall_template = $1, allow_all_mode = FALSE, allow_all_until = NULL, allow_all_set_by_role = NULL, has_unpublished_changes = FALSE, updated_at = $2
         WHERE id = 1`,
        [DEFAULT_BASE_FIREWALL_TEMPLATE, now]
      );

      await pg.query(
        `UPDATE published_configs
         SET hash = $1, firewall_text = $2, ethers_text = '', snapshot_json = NULL, published_by_id = 'acc_admin_primary', published_by_label = 'OpenWrt Admin (admin@example.com)', created_at = $3
         WHERE id = 'pub_initial'`,
        [initialHash, initialFirewall, now]
      );

      const dump = await pg.dumpDataDir('none');
      await pg.close();
      return dump;
    })();
  }
  return templateDumpPromise;
}

/**
 * PGLite-backed in-memory PostgreSQL DbClient test adapter executing real SQL,
 * constraints (UNIQUE, FOREIGN KEY, CHECK), and transactions under `bun test`.
 */
export function createInMemoryTestDb(): InMemoryTestDb {
  clearPublishedConfigCache();
  const queryLog: string[] = [];
  const pgPromise = getTemplateDump().then((dump) => PGlite.create({ loadDataDir: dump }));

  const makeRunner = (
    getExecutor: () => Promise<{ query: PGlite['query'] } | Transaction>
  ): DbQueryClient => ({
    dialect: 'postgres',
    bool: (v) => v,

    async queryOne<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const norm = sql.replace(/\s+/g, ' ').trim();
      queryLog.push(norm);
      const exec = await getExecutor();
      try {
        const res = await exec.query(translatePlaceholders(sql), params);
        return (res.rows[0] as T | undefined) ?? null;
      } catch (err) {
        wrapPgError(err);
      }
    },

    async queryAll<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const norm = sql.replace(/\s+/g, ' ').trim();
      queryLog.push(norm);
      const exec = await getExecutor();
      try {
        const res = await exec.query(translatePlaceholders(sql), params);
        return res.rows as T[];
      } catch (err) {
        wrapPgError(err);
      }
    },

    async execute(sql: string, params: SqlParam[] = []) {
      const norm = sql.replace(/\s+/g, ' ').trim();
      queryLog.push(norm);
      const exec = await getExecutor();
      try {
        await exec.query(translatePlaceholders(sql), params);
      } catch (err) {
        wrapPgError(err);
      }
    },
  });

  const rootRunner = makeRunner(() => pgPromise);

  const dbClient: InMemoryTestDb = {
    ...rootRunner,
    queryLog,

    async transaction<T>(fn: (tx: DbQueryClient) => Promise<T>): Promise<T> {
      const pg = await pgPromise;
      return pg.transaction(async (pgTx) => {
        const txRunner = makeRunner(async () => pgTx);
        registerTransactionCacheScope(txRunner, dbClient);
        try {
          const result = await fn(txRunner);
          commitTransactionCacheInvalidations(txRunner);
          return result;
        } catch (err) {
          discardTransactionCacheInvalidations(txRunner);
          throw err;
        }
      });
    },

    async close() {
      clearServerCache(dbClient);
      const pg = await pgPromise;
      await pg.close();
    },
  };

  return dbClient;
}
