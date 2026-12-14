import crypto from "crypto";
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

/** 上传图片大小上限（字节）。 */
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

/** 本地回退目录；COS 可用时新头像直接写入对象存储。 */
export const AVATAR_DIR = path.join(process.cwd(), "data", "avatars");
export const AVATAR_URL_PREFIX = "/api/avatars/";

const COS_NODE = process.env.COS_NODE || process.execPath;
const COS_HELPER =
  process.env.COS_UPLOAD_HELPER || path.resolve(process.cwd(), "scripts", "cos_upload.cjs");
const COS_ENV_FILE = process.env.COS_ENV_FILE || path.resolve(process.cwd(), "cos-credentials.env");
const COS_ENV = fs.existsSync(COS_ENV_FILE)
  ? { ...process.env, COS_ENV_FILE }
  : process.env;

function runCosHelper(args: string[], input?: Buffer): Record<string, unknown> | null {
  if (process.env.COS_ENABLED === "false") return null;
  try {
    const out = execFileSync(COS_NODE, [COS_HELPER, ...args], {
      input: input || Buffer.alloc(0),
      encoding: "utf8",
      timeout: 30000,
      maxBuffer: 4 * 1024 * 1024,
      env: COS_ENV,
    });
    const parsed = JSON.parse(out);
    return parsed && parsed.ok ? parsed : null;
  } catch (err) {
    console.error("[cos] helper failed", err instanceof Error ? err.message : String(err));
    return null;
  }
}

function cosKeyFromUrl(value: string): string | null {
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    return decodeURIComponent(new URL(value).pathname.replace(/^\//, "")) || null;
  } catch {
    return null;
  }
}

export interface AvatarFormat {
  ext: "png" | "jpg" | "webp" | "gif";
  mime: string;
}

const MIME_BY_EXT: Record<AvatarFormat["ext"], string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

const SAFE_MASTER_ID = /^[A-Za-z0-9_-]{1,100}$/;
const SAFE_FILE_NAME = /^[A-Za-z0-9_-]+\.(png|jpg|webp|gif)$/;

export function isSafeMasterId(id: string): boolean {
  return SAFE_MASTER_ID.test(id);
}

export function isSafeAvatarFile(file: string): boolean {
  return SAFE_FILE_NAME.test(file);
}

/** 依据文件魔术字节识别格式，不信任客户端声明的 Content-Type。 */
export function detectAvatarFormat(bytes: Uint8Array): AvatarFormat | null {
  const has = (offset: number, signature: number[]) =>
    signature.every((b, i) => bytes[offset + i] === b);

  if (bytes.length >= 8 && has(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { ext: "png", mime: MIME_BY_EXT.png };
  }
  if (bytes.length >= 3 && has(0, [0xff, 0xd8, 0xff])) {
    return { ext: "jpg", mime: MIME_BY_EXT.jpg };
  }
  if (bytes.length >= 4 && has(0, [0x47, 0x49, 0x46, 0x38])) {
    return { ext: "gif", mime: MIME_BY_EXT.gif };
  }
  if (
    bytes.length >= 12 &&
    has(0, [0x52, 0x49, 0x46, 0x46]) &&
    has(8, [0x57, 0x45, 0x42, 0x50])
  ) {
    return { ext: "webp", mime: MIME_BY_EXT.webp };
  }
  return null;
}

/**
 * 保存头像并返回数据库里应存的 URL。
 * 优先写入 COS；失败时回退到本地数据卷。文件名带一次性随机后缀，替换头像后 URL 随之变化，可安全使用强缓存。
 */
export function saveAvatar(
  masterId: string,
  bytes: Buffer,
  format: AvatarFormat,
): string {
  if (!isSafeMasterId(masterId)) {
    throw new Error("非法的大师 ID");
  }

  const token = `${Date.now().toString(36)}${crypto.randomBytes(4).toString("hex")}`;
  const filename = `${masterId}-${token}.${format.ext}`;
  const key = `investmentquotes/avatars/${filename}`;
  const cos = runCosHelper([key], bytes);
  if (cos?.url && typeof cos.url === "string") return cos.url;

  fs.mkdirSync(AVATAR_DIR, { recursive: true });
  fs.writeFileSync(path.join(AVATAR_DIR, filename), bytes, { flag: "wx" });

  // 清理该大师之前的上传文件，避免数据卷里不断堆积旧图
  try {
    for (const existing of fs.readdirSync(AVATAR_DIR)) {
      if (existing === filename || !existing.startsWith(`${masterId}-`)) continue;
      if (isSafeAvatarFile(existing)) {
        fs.rmSync(path.join(AVATAR_DIR, existing), { force: true });
      }
    }
  } catch (err) {
    console.error("[avatar] 清理旧头像失败（不影响本次上传）", err);
  }

  return `${AVATAR_URL_PREFIX}${filename}`;
}

/** 删除 COS 上的旧头像；本地文件或无效 URL 会被忽略。 */
export function deleteAvatarObject(url: string | null | undefined): void {
  if (!url) return;
  const key = cosKeyFromUrl(url);
  if (key && process.env.COS_ENABLED !== "false") runCosHelper(["--delete", key]);
}

/** 读取已上传的头像；非法文件名或文件不存在时返回 null。 */
export function readAvatar(file: string): { bytes: Buffer; mime: string } | null {
  if (!isSafeAvatarFile(file)) return null;
  const ext = file.slice(file.lastIndexOf(".") + 1) as AvatarFormat["ext"];
  const mime = MIME_BY_EXT[ext];
  if (!mime) return null;
  try {
    const bytes = fs.readFileSync(path.join(AVATAR_DIR, path.basename(file)));
    return { bytes, mime };
  } catch {
    return null;
  }
}
