// 本地开发用：往本地库里种一个可登录的账号（绕过邮件验证码）
//
// 用法（在 E:\AI调香 下）：
//   node local\seed-user.mjs
//   node local\seed-user.mjs --email demo@qq.com --password Demo-123456 --username demo
//
// 说明：
//   · 只写 E:\AI调香\local\data\sunshine.sqlite（本地库），不会碰线上
//   · 密码用与线上完全相同的算法（scrypt + 16 字节随机 salt，base64url 编码）
//   · 重复执行会覆盖同邮箱的账号（便于重置密码）
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const DB = opt('db', path.resolve('local/data/sunshine.sqlite'));
const EMAIL = opt('email', 'demo@qq.com').toLowerCase();
const PASSWORD = opt('password', 'Demo-123456');
const USERNAME = opt('username', 'demo');

if (!fs.existsSync(DB)) {
  console.error(`找不到本地库：${DB}`);
  console.error('先跑一次 local\\run-local.ps1（启动时会把库建出来），或者检查路径');
  process.exit(1);
}

const db = new DatabaseSync(DB);
const now = new Date().toISOString();
const salt = crypto.randomBytes(16);
const hash = crypto.scryptSync(PASSWORD, salt, 64).toString('base64url');

const id = 'u_local_' + crypto.randomBytes(8).toString('hex');
const uid = 'SP-' + crypto.randomBytes(3).toString('hex').toUpperCase();

const user = {
  id,
  uid,
  username: USERNAME,
  usernameKey: USERNAME.toLowerCase(),
  email: EMAIL,
  emailVerifiedAt: now,
  passwordSalt: salt.toString('base64url'),
  passwordHash: hash,
  balanceCents: 0,
  createdAt: now,
  updatedAt: now,
};

// 同邮箱/同名先删掉，保证可重复执行
db.prepare("DELETE FROM records WHERE namespace='users' AND (lower(json_extract(value,'$.email'))=? OR json_extract(value,'$.usernameKey')=?)")
  .run(EMAIL, USERNAME.toLowerCase());
db.prepare("INSERT INTO records(namespace,id,value) VALUES('users',?,?)")
  .run(id, JSON.stringify(user));

const count = db.prepare("SELECT count(*) AS c FROM records WHERE namespace='users'").get()?.c;
db.close();

console.log('已种入本地账号：');
console.log('  邮箱    ' + EMAIL);
console.log('  密码    ' + PASSWORD);
console.log('  用户名  ' + USERNAME);
console.log('  用户数  ' + count);
console.log('  数据库  ' + DB);
