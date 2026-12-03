/**
 * 邮件发送 —— 邮箱验证码、系统通知。
 *
 * 走阿里云「邮件推送 DirectMail」的 SMTP 入口，不是企业邮箱。
 * 这一点踩过坑：两套服务的入口和凭据是独立的，
 *   smtp.qiye.aliyun.com   企业邮箱   → 本项目的凭据在这里返回 526
 *   smtpdm.aliyun.com      邮件推送   → 同一份凭据可用（实测 235 认证通过）
 * 判断依据是域名 SPF 里的 include:spf1.dm.aliyun.com（dm = DirectMail）。
 *
 * 端口
 * ----
 *   25  阿里云默认封禁，不要用（实测 timeout）
 *   465 隐式 SSL ← 用这个（实测可用）
 *   587 STARTTLS 企业邮箱入口可通，DirectMail 下不通
 *
 * 设计取舍
 * --------
 * 用 nodemailer 而不是自己写 SMTP 客户端。SMTP 的边角（超时重试、
 * 编码、多行响应、TLS 协商）比看上去多，自己实现的出错面更大。
 * 它不引入传递依赖，只有一个包。
 *
 * 未配置时不影响其它功能：返回 { ok:false }，调用方据此提示，
 * 绝不让「发不出信」把注册/绑定这类主流程搞崩。
 */
import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

/**
 * 配置在**调用时**读取，不在模块加载时缓存。
 *
 * 这不是洁癖，是被坑过：ESM 的 import 会先于 index.ts 里的
 * dotenv.config() 执行，所以在模块顶层写
 *   const SMTP_USER = process.env.SMTP_USER ?? ""
 * 拿到的永远是空字符串 —— 表现为「邮件配置好了但服务说没配置」。
 * 实测复现过：进程内自检 mailConfigured() 返回 true，
 * 而线上接口返回 available=false，就是这个原因。
 */
interface MailConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  fromName: string;
}

function config(): MailConfig {
  return {
    host: process.env.SMTP_HOST?.trim() || "smtpdm.aliyun.com",
    port: Number(process.env.SMTP_PORT ?? 465),
    user: process.env.SMTP_USER?.trim() || "",
    password: process.env.SMTP_PASSWORD?.trim() || "",
    fromName: process.env.SMTP_FROM_NAME?.trim() || "阳光调香师",
  };
}

let transporter: Transporter | null = null;
/** 记住建 transporter 时用的配置，配置变了要重建。 */
let transporterKey = "";

export function mailConfigured(): boolean {
  const c = config();
  return Boolean(c.user && c.password);
}

/** 延迟创建，避免没配邮件时也建连接池。 */
function getTransporter(): Transporter {
  const c = config();
  const key = `${c.host}:${c.port}:${c.user}`;
  if (!transporter || transporterKey !== key) {
    transporter = nodemailer.createTransport({
      host: c.host,
      port: c.port,
      // 465 是隐式 TLS；587 才用 STARTTLS
      secure: c.port === 465,
      auth: { user: c.user, pass: c.password },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 30000,
      pool: true,
      maxConnections: 2,
    });
    transporterKey = key;
  }
  return transporter;
}

export interface SendResult {
  ok: boolean;
  /** 失败原因，可以直接给用户看。 */
  reason?: string;
  /** 技术细节，只进日志。 */
  detail?: string;
  /** 服务端返回的 messageId，便于向阿里云查投递状态。 */
  messageId?: string;
}

/**
 * 收信人脱敏，用于日志 —— 不要把完整邮箱写进日志。
 *   zhangsan@qq.com → z***n@qq.com
 */
export function maskEmail(email: string): string {
  const [name, domain] = String(email).split("@");
  if (!domain) return "***";
  if (name.length <= 2) return `${name[0] ?? "*"}***@${domain}`;
  return `${name[0]}***${name[name.length - 1]}@${domain}`;
}

export async function sendMail(opts: {
  to: string;
  subject: string;
  text: string;
}): Promise<SendResult> {
  if (!mailConfigured()) {
    return { ok: false, reason: "邮件服务还没配置" };
  }
  const c = config();
  try {
    const info = await getTransporter().sendMail({
      from: { name: c.fromName, address: c.user },
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
    });
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[mail] 发送失败:", detail);
    // 认证类错误是配置问题，给客服看具体原因；其余给用户一句可操作的
    const isAuth = /auth|535|526|credentials/i.test(detail);
    return {
      ok: false,
      reason: isAuth ? "邮件服务认证失败，请联系客服" : "验证码发送失败，稍后再试",
      detail,
    };
  }
}

/** 验证码邮件的正文（绑定邮箱）。 */
export function verificationBody(code: string, minutes: number): string {
  return [
    "你好，",
    "",
    "你正在把邮箱绑定到阳光调香师账号。验证码是：",
    "",
    `        ${code}`,
    "",
    `${minutes} 分钟内有效。`,
    "",
    "如果这不是你本人操作，忽略这封邮件即可。",
    "",
    "—— SUNSHINE PERFUMER",
    "把生活线索，变成专属香味",
  ].join("\n");
}

/** 注册验证码邮件。 */
export function registrationBody(code: string, minutes: number): string {
  return [
    "你好，",
    "",
    "欢迎使用阳光调香师。注册验证码是：",
    "",
    `        ${code}`,
    "",
    `${minutes} 分钟内有效。`,
    "",
    "如果这不是你本人操作，忽略这封邮件即可，不会有任何影响。",
    "",
    "—— SUNSHINE PERFUMER",
    "把生活线索，变成专属香味",
  ].join("\n");
}

/** 启动时自检，把配置问题早暴露出来。 */
export async function verifyMailConnection(): Promise<SendResult> {
  if (!mailConfigured()) return { ok: false, reason: "未配置" };
  try {
    await getTransporter().verify();
    return { ok: true };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[mail] 连接自检失败:", detail);
    return { ok: false, reason: "邮件服务连不上", detail };
  }
}
