import { existsSync } from 'node:fs';
import { hostname } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';
import type { FastifyBaseLogger } from 'fastify';
import { Db, MIGRATIONS_DIR } from './db.js';
import { loadMigrations, migrationStatus } from './migrate.js';
import { writeAudit } from './audit.js';
import { AdminStore, generatePassword, hashPassword, normalizeUsername, validateNewPassword, type AdminUserRow } from './auth.js';

/**
 * 管理者 CLI（docs/admin-design.md）
 *   node server/dist/cli.js create-admin <username>
 *   node server/dist/cli.js reset-password <username>
 *   node server/dist/cli.js reset-totp <username>
 *   node server/dist/cli.js unlock <username>
 *   node server/dist/cli.js list-admins
 *   node server/dist/cli.js migrations      列出 schema migration 狀態（不修改資料庫）
 *   node server/dist/cli.js migrate         套用尚未套用的 migration（app 啟動時也會自動套用）
 * 讀 DATABASE_URL。有 TTY 時從 stdin 讀密碼（不回顯）；沒有 TTY 時自動產生 24 字隨機密碼並印出一次。
 * 所有操作都寫進稽核紀錄，actor = 'cli'。
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, '../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const USAGE = `用法：node server/dist/cli.js <command> [username]
  create-admin <username>    建立管理者（第一次登入時在網頁上設定 TOTP）
  reset-password <username>  重設密碼，撤銷所有 session 與信任裝置
  reset-totp <username>      清除 TOTP（下次登入重新設定），撤銷所有 session 與信任裝置
  unlock <username>          清除失敗次數與鎖定
  list-admins                列出管理者
  migrations                 列出 schema migration 狀態（已套用 / 待套用 / 被修改），不修改資料庫
  migrate                    套用尚未套用的 migration（app 啟動時也會自動套用）`;

// CLI 不需要結構化日誌，只把警告印到 stderr
const noop = () => {};
const logger = {
  info: noop,
  debug: noop,
  trace: noop,
  warn: (o: unknown, msg?: string) => console.error(msg ?? '', typeof o === 'object' ? JSON.stringify(o) : o),
  error: (o: unknown, msg?: string) => console.error(msg ?? '', typeof o === 'object' ? JSON.stringify(o) : o),
  fatal: (o: unknown, msg?: string) => console.error(msg ?? '', typeof o === 'object' ? JSON.stringify(o) : o),
  silent: noop,
  level: 'warn',
  child: () => logger,
} as unknown as FastifyBaseLogger;

/** 從 TTY 讀一行，不回顯 */
function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    process.stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let buf = '';
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          cleanup();
          process.stdout.write('\n');
          return resolve(buf);
        }
        if (ch === '\u0003') {
          cleanup();
          process.stdout.write('\n');
          return reject(new Error('已取消'));
        }
        if (ch === '\u007f' || ch === '\b') buf = buf.slice(0, -1);
        else buf += ch;
      }
    };
    const cleanup = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
    };
    stdin.on('data', onData);
  });
}

/** 有 TTY：輸入兩次；沒有 TTY：自動產生並印出一次 */
async function obtainPassword(): Promise<{ password: string; generated: boolean }> {
  if (!process.stdin.isTTY) return { password: generatePassword(), generated: true };
  console.log('輸入新密碼（至少 12 字，不會顯示）；直接按 Enter 則自動產生');
  for (;;) {
    const a = await readHidden('密碼：');
    if (!a) return { password: generatePassword(), generated: true };
    const weak = validateNewPassword(a);
    if (weak) {
      console.log(weak.message);
      continue;
    }
    const b = await readHidden('再輸入一次：');
    if (a !== b) {
      console.log('兩次輸入不一致，請重新輸入');
      continue;
    }
    return { password: a, generated: false };
  }
}

function printPassword(username: string, p: { password: string; generated: boolean }) {
  if (p.generated) {
    console.log(`\n${username} 的密碼（只顯示這一次，請立即保存）：\n\n  ${p.password}\n`);
  }
}

async function main() {
  const [cmd, rawName] = process.argv.slice(2);
  if (!cmd || cmd === '-h' || cmd === '--help') {
    console.log(USAGE);
    return cmd ? 0 : 1;
  }
  if (!process.env.DATABASE_URL) {
    console.error('未設定 DATABASE_URL');
    return 1;
  }
  if (cmd === 'migrations') return showMigrations(process.env.DATABASE_URL);
  const db = new Db(logger, process.env.DATABASE_URL, `cli@${hostname()}`);
  try {
    if (!(await db.init())) {
      console.error('無法連線到資料庫');
      return 1;
    }

    if (cmd === 'migrate') {
      // db.init() 已經套用完所有 migration
      console.log('schema 已是最新版本');
      return 0;
    }

    if (cmd === 'list-admins') {
      const users = await db.exec((p) => AdminStore.listUsers(p));
      if (!users.length) console.log('（還沒有管理者）');
      for (const u of users) {
        const flags = [
          u.disabled ? '停用' : '啟用',
          u.totp_enabled ? 'TOTP 已設定' : 'TOTP 未設定',
          u.locked_until && u.locked_until.getTime() > Date.now() ? `鎖定到 ${u.locked_until.toISOString()}` : null,
          u.failed_attempts ? `失敗 ${u.failed_attempts} 次` : null,
        ].filter(Boolean);
        console.log(
          `${String(u.id).padStart(4)}  ${u.username.padEnd(32)}  ${flags.join('，')}  最後登入：${u.last_login_at?.toISOString() ?? '—'}`,
        );
      }
      return 0;
    }

    const COMMANDS = ['create-admin', 'reset-password', 'reset-totp', 'unlock'];
    if (!COMMANDS.includes(cmd)) {
      console.error(`未知的指令：${cmd}\n\n${USAGE}`);
      return 1;
    }
    const username = normalizeUsername(rawName);
    if (!username) {
      console.error('帳號需為 3–32 字的小寫英數字或 _ . -');
      return 1;
    }

    if (cmd === 'create-admin') {
      if (await db.exec((p) => AdminStore.userByName(p, username))) {
        console.error(`帳號 ${username} 已經存在`);
        return 1;
      }
      const pw = await obtainPassword();
      const hash = await hashPassword(pw.password);
      const user = await db.tx(async (c) => {
        const u = await AdminStore.createUser(c, username, hash, 'cli');
        if (u) await writeAudit(c, { actor: 'cli', action: 'admin.create', target: `user:${username}` });
        return u;
      });
      if (!user) {
        console.error(`帳號 ${username} 已經存在`);
        return 1;
      }
      console.log(`已建立管理者 ${username}（第一次登入時會要求設定 TOTP）`);
      printPassword(username, pw);
      return 0;
    }

    const user = await db.exec((p) => AdminStore.userByName(p, username));
    if (!user) {
      console.error(`找不到帳號 ${username}`);
      return 1;
    }
    const run = (action: string, fn: (c: import('pg').PoolClient, u: AdminUserRow) => Promise<unknown>) =>
      db.tx(async (c) => {
        await fn(c, user);
        await writeAudit(c, { actor: 'cli', action, target: `user:${username}` });
      });

    if (cmd === 'reset-password') {
      const pw = await obtainPassword();
      const hash = await hashPassword(pw.password);
      await run('admin.reset_password', async (c, u) => {
        await c.query(`UPDATE admin_users SET password_hash = $2, password_changed_at = now() WHERE id = $1`, [u.id, hash]);
        await AdminStore.revokeAll(c, u.id);
      });
      console.log(`已重設 ${username} 的密碼，所有 session 與信任裝置已撤銷`);
      printPassword(username, pw);
    } else if (cmd === 'reset-totp') {
      await run('admin.reset_totp', async (c, u) => {
        await c.query(`UPDATE admin_users SET totp_secret = NULL, totp_enabled = false WHERE id = $1`, [u.id]);
        await AdminStore.revokeAll(c, u.id);
      });
      console.log(`已清除 ${username} 的 TOTP，下次登入時重新設定；所有 session 與信任裝置已撤銷`);
    } else if (cmd === 'unlock') {
      await run('admin.unlock', async (c, u) => {
        await c.query(`UPDATE admin_users SET failed_attempts = 0, locked_until = NULL WHERE id = $1`, [u.id]);
      });
      console.log(`已解除 ${username} 的鎖定`);
    }
    return 0;
  } finally {
    await db.close();
  }
}

/** 只讀：列出每個 migration 檔案與資料庫紀錄的對照 */
async function showMigrations(url: string): Promise<number> {
  const migrations = loadMigrations(MIGRATIONS_DIR);
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    const list = await migrationStatus(client, migrations);
    const label = { applied: '已套用', pending: '待套用', modified: '已修改！', unknown: '程式裡沒有' } as const;
    for (const m of list) {
      const at = 'appliedAt' in m ? m.appliedAt.toISOString() : '';
      const extra = m.state === 'applied' ? `  ${m.executionMs} ms  ${m.appliedBy ?? ''}` : '';
      console.log(`${label[m.state].padEnd(6, '　')}  ${m.file.padEnd(40)} ${at}${extra}`);
    }
    return list.some((m) => m.state === 'modified') ? 2 : 0;
  } finally {
    await client.end();
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error((err as Error).message);
    process.exit(1);
  },
);
