import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DB_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DB_DIR, "quotes.db");

let _db: Database.Database | null = null;
let _initialized = false;

export function getDb(): Database.Database {
  if (!_db) {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    _db = new Database(DB_PATH);
    // COSFS/FUSE 无法可靠扩展 WAL 的 -shm 文件（SQLITE_IOERR_SHMSIZE）。
    // 生产 data 目录挂载在 Lighthouse COS，必须使用 rollback journal。
    _db.pragma("journal_mode = DELETE");
    _db.pragma("synchronous = NORMAL");
    _db.pragma("busy_timeout = 5000");
    _db.pragma("foreign_keys = ON");
  }
  return _db;
}

/**
 * 名言数据是否已由 Excel 导入接管。
 * 接管后 seed 的自愈逻辑（固定 id 的种子名言 / 大师去重 / 全量初始化）必须跳过，
 * 否则每次查询都会把被替换掉的种子名言重新插回库里。
 */
export function isImportedData(): boolean {
  try {
    const row = getDb()
      .prepare("SELECT value FROM app_settings WHERE key = 'data_source'")
      .get() as { value: string } | undefined;
    return row?.value === "import";
  } catch {
    return false;
  }
}

export function initDb() {
  const db = getDb();
  // COSFS 上 DDL 检查极慢；表结构在同一进程内只会检查一次。
  if (_initialized) return db;

  db.exec(`
    CREATE TABLE IF NOT EXISTS masters (
      id TEXT PRIMARY KEY,
      name_cn TEXT NOT NULL,
      name_en TEXT,
      avatar_url TEXT,
      title TEXT,
      bio TEXT,
      born_year INTEGER,
      nationality TEXT,
      category TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS quotes (
      id TEXT PRIMARY KEY,
      content_cn TEXT NOT NULL,
      content_en TEXT,
      master_id TEXT NOT NULL,
      source TEXT,
      source_year INTEGER,
      is_featured INTEGER DEFAULT 0,
      favorite_count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (master_id) REFERENCES masters(id)
    );

    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS quote_tags (
      quote_id TEXT NOT NULL,
      tag_id TEXT NOT NULL,
      PRIMARY KEY (quote_id, tag_id),
      FOREIGN KEY (quote_id) REFERENCES quotes(id),
      FOREIGN KEY (tag_id) REFERENCES tags(id)
    );

    CREATE TABLE IF NOT EXISTS daily_quotes (
      id TEXT PRIMARY KEY,
      quote_id TEXT NOT NULL,
      display_date TEXT NOT NULL UNIQUE,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (quote_id) REFERENCES quotes(id)
    );

    -- 用户提交的名言（对外开放接口收集）
    -- status: pending(待处理) / approved(已入库) / merged(与现有名言合并) / rejected(重复度过高)
    CREATE TABLE IF NOT EXISTS quote_submissions (
      id TEXT PRIMARY KEY,
      content_cn TEXT NOT NULL,
      content_en TEXT,
      master_name TEXT NOT NULL,
      source TEXT,
      source_year INTEGER,
      tags TEXT,
      submitter TEXT,
      submitter_ip TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      matched_quote_id TEXT,
      matched_master_id TEXT,
      similarity_score REAL,
      dedupe_reason TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      processed_at TEXT
    );

    -- 名言 4 块深度解读（核心解读 / 应用实操 / 生动案例 / 大师视角）
    CREATE TABLE IF NOT EXISTS quote_interpretations (
      quote_id TEXT PRIMARY KEY,
      core TEXT NOT NULL,         -- 核心解读
      practice TEXT NOT NULL,     -- 应用实操（JSON 数组，4 条）
      story TEXT NOT NULL,        -- 生动案例
      master_view TEXT,           -- 大师视角（可空）
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (quote_id) REFERENCES quotes(id)
    );

    -- API 调用日志（每次调用一条）
    CREATE TABLE IF NOT EXISTS api_call_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      endpoint TEXT NOT NULL,       -- 例如 POST /api/submit
      method TEXT NOT NULL,         -- GET / POST
      status_code INTEGER NOT NULL, -- HTTP 状态码
      is_success INTEGER NOT NULL,  -- 1 成功 0 失败
      is_batch INTEGER DEFAULT 0,   -- 是否批量
      item_count INTEGER DEFAULT 1, -- 该调用涉及的名言条数
      approved_count INTEGER DEFAULT 0,
      rejected_count INTEGER DEFAULT 0,
      failed_count INTEGER DEFAULT 0,
      duration_ms INTEGER,          -- 耗时（毫秒）
      client_ip TEXT,
      user_agent TEXT,
      called_at TEXT NOT NULL DEFAULT (datetime('now')),
      call_date TEXT NOT NULL       -- YYYY-MM-DD，便于按日聚合
    );

    CREATE INDEX IF NOT EXISTS idx_quotes_master ON quotes(master_id);
    CREATE INDEX IF NOT EXISTS idx_quotes_featured ON quotes(is_featured);
    CREATE INDEX IF NOT EXISTS idx_quote_tags_tag ON quote_tags(tag_id);
    CREATE INDEX IF NOT EXISTS idx_daily_quotes_date ON daily_quotes(display_date);
    CREATE INDEX IF NOT EXISTS idx_submissions_status ON quote_submissions(status);
    CREATE INDEX IF NOT EXISTS idx_submissions_created ON quote_submissions(created_at);
    CREATE INDEX IF NOT EXISTS idx_api_log_date ON api_call_log(call_date);
    CREATE INDEX IF NOT EXISTS idx_api_log_endpoint ON api_call_log(endpoint);
    CREATE INDEX IF NOT EXISTS idx_api_log_called_at ON api_call_log(called_at);
    CREATE INDEX IF NOT EXISTS idx_interp_created ON quote_interpretations(created_at);

    -- 应用级配置：data_source=import 表示名言数据已由 Excel 导入接管
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 账号体系：注册用户（is_admin=1 为管理员）
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 登录会话（token -> user）
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    -- 用户收藏（按账号隔离，替代原来的浏览器本地收藏）
    CREATE TABLE IF NOT EXISTS user_favorites (
      user_id TEXT NOT NULL,
      quote_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, quote_id),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (quote_id) REFERENCES quotes(id)
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_favorites_user ON user_favorites(user_id);
    CREATE INDEX IF NOT EXISTS idx_favorites_quote ON user_favorites(quote_id);
  `);

  // 兼容旧库：若 users 表缺少 is_admin 列则补充（低版本 SQLite 不支持 ADD COLUMN IF NOT EXISTS）
  try {
    db.exec("ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0");
  } catch {
    /* 列已存在则忽略 */
  }

  // 确保管理员账号存在（懒加载，避免与 auth 形成循环依赖）
  if (typeof (globalThis as Record<string, unknown>).__iqAdminSeed === "undefined") {
    (globalThis as Record<string, unknown>).__iqAdminSeed = import("./auth")
      .then((m) => m.ensureAdminUser())
      .catch((e) => console.error("[seed] 管理员账号初始化失败", e));
  }

  _initialized = true;
  return db;
}
