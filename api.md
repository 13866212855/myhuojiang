# API 接口文档

所有接口均位于 Next.js Route Handler（`/api/**`）下，返回 JSON（文件下载接口除外）。除 `/api/health`、`/api/auth/login` 外均需要携带登录 Cookie（`mo_token`，HttpOnly）。

错误统一返回格式：

```json
{ "error": "错误说明" }
```

常见状态码：`400` 参数错误、`401` 未登录/登录失效、`403` 无权限/需先改密、`404` 资源不存在（含跨用户访问记录/文件）、`409` 冲突、`429` 登录限流、`502/503/504` 图片识别服务异常。

## 1. 系统与认证

| 方法 | 路径 | 说明 | 请求体 / 参数 | 返回 |
| --- | --- | --- | --- | --- |
| GET | `/api/health` | 健康检查 | — | `{ ok, name, time }` |
| POST | `/api/auth/login` | 登录 | `{ username, password }` | `{ user, must_change_password }` + 设置 Cookie |
| POST | `/api/auth/logout` | 退出当前会话 | — | `{ ok: true }` |
| POST | `/api/auth/logout-all` | 退出该账号全部会话 | — | `{ ok: true }` |
| GET | `/api/auth/me` | 获取当前登录用户（允许待改密状态） | — | `{ user, must_change_password }` |
| PATCH | `/api/auth/me` | 修改个人资料 | `{ display_name?, department? }` | `{ user }` |
| POST | `/api/auth/me/password` | 修改密码 | `{ old_password, new_password }` | `{ ok: true, user }` |

说明：
- `must_change_password=true` 时，除 `/api/auth/me`、`/api/auth/me/password`、`/api/auth/logout*` 外其他接口返回 `403` 并带 `must_change_password: true`。
- 登录限流：同 IP 每分钟最多 20 次登录请求；同一账号 10 分钟内连续失败 5 次将锁定 10 分钟。
- 写操作会校验 `Origin` 与 `Host` 是否同源。

## 2. 材料记录

记录结构（`AwardRecord`）：

```ts
{
  id: string;
  title: string;
  category: string;
  awardLevel: string;
  awardDate: string;        // YYYY-MM-DD
  issuer: string;
  tags: string[];
  notes: string;
  files: Array<{
    id: string;
    name: string;
    path: string;
    status: 'unchecked' | 'valid' | 'missing' | 'path_only';
    statusMessage?: string;
    lastCheckedAt?: string;
    size?: number;
    mimeType?: string;
    hasServerFile?: boolean;
    storedName?: string;
  }>;
  createdAt: string;
  updatedAt: string;
  owner_id?: string;
  owner_name?: string;
  owner_username?: string;
}
```

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/records` | 查询材料列表 |
| POST | `/api/records` | 新增材料记录（支持上传附件） |
| GET | `/api/records/:id` | 获取单条记录（仅所有者或管理员） |
| PATCH | `/api/records/:id` | 更新记录（仅所有者或管理员），可附带新附件 |
| DELETE | `/api/records/:id` | 删除记录及已上传附件（仅所有者或管理员） |
| GET | `/api/records/:id/files/:fileId` | 下载/预览服务器保存的附件 |

### GET `/api/records` 查询参数

- `scope`：`mine`（默认，仅本人记录）或 `all`（仅管理员可用，返回全站记录）
- `owner_id`：管理员在 `scope=all` 下按成员筛选
- `q`：关键词（标题、类型、等级、颁发单位、备注、标签、文件路径、提交人）
- `category` / `year` / `awardLevel` / `status`
- `page`（默认 1）、`pageSize`（默认 50，最大 1000）

返回：`{ items: AwardRecord[], total, page, pageSize }`

### 创建 / 更新请求格式

支持两种 `Content-Type`：

1. `multipart/form-data`（推荐，带附件时使用）：
   - `record` 字段：记录的 JSON 字符串
   - `file__<fileId>` 字段：对应文件二进制（`fileId` 需与 `record.files[].id` 一致）
2. `application/json`：`{ record: AwardRecord }` 或直接提交记录对象（不含二进制附件）

规则：
- 单个文件最大 20MB，扩展名白名单：`jpg/jpeg/png/webp/gif/bmp/pdf/doc/docx/xls/xlsx/ppt/pptx/txt/md/csv/zip`。
- 服务器保存后的文件 `hasServerFile=true`、`status='valid'`。
- `POST` 时若记录 ID 已被其他用户占用，服务端会自动生成新 ID，避免跨用户冲突；同一用户重复提交相同 ID 返回 `409`。
- 更新/删除时仅所有者或管理员可操作，否则返回 `404`。
- 更新时移除的文件及被替换的旧版本文件会从磁盘清理。

### 下载附件

`GET /api/records/:id/files/:fileId` 返回文件流，带 `Content-Type`、`Content-Disposition: inline; filename*=UTF-8''...`、`X-Content-Type-Options: nosniff`、`Cache-Control: private, no-store`。

## 3. 成员管理（仅管理员）

| 方法 | 路径 | 说明 | 请求体 | 返回 |
| --- | --- | --- | --- | --- |
| GET | `/api/members` | 成员列表 | 查询参数：`q`、`role`、`status`、`page`、`pageSize`（默认 10，最大 100） | `{ items: PublicUser[], total, page, pageSize }` |
| POST | `/api/members` | 新增成员 | `{ username, display_name, department?, role? }` | `{ user, initial_password }`（初始密码仅返回一次） |
| PATCH | `/api/members/:id` | 修改成员资料/角色/状态 | `{ display_name?, department?, role?, status? }` | `{ user }` |
| POST | `/api/members/:id/password` | 重置密码 | — | `{ user, initial_password }`（旧会话全部失效） |
| DELETE | `/api/members/:id` | 删除成员及其全部材料与附件 | — | `{ ok: true, deleted_records }` |

约束：
- 用户名格式 `^[a-z0-9_]{3,32}$`，唯一。
- 不能停用/删除自己，不能修改自己的角色；系统至少保留一名启用状态的管理员。
- 停用成员或重置密码后，其所有会话立即失效。
- 成员资料字段：`id, username, display_name, department, role('admin'|'member'), status('active'|'disabled'), must_change_password, last_login_at, created_at, updated_at, record_count?, last_submit_at?`。

## 4. 审计日志（仅管理员）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/audit` | 查询审计日志，按时间倒序 |

查询参数：`page`（默认 1）、`pageSize`（默认 20，最大 100）、`action`（按操作类型筛选）。

返回：`{ items: AuditEntry[], total, page, pageSize }`，条目包含 `id, actor_id, actor_username, target_type, target_id, target_name, action, detail, ip, created_at`。

主要操作类型：`auth.login`、`auth.login_failed`、`auth.login_disabled`、`auth.logout`、`auth.logout_all`、`auth.profile_update`、`auth.password_change`、`record.create`、`record.update`、`record.delete`、`member.create`、`member.update`、`member.disable`、`member.enable`、`member.delete`、`member.reset_password`。

## 5. 图片智能识别

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/recognize` | 上传获奖证书图片，识别并提取证书字段 |

请求：`multipart/form-data`，字段名 `image`（或 `file`），支持 `jpg/jpeg/png/webp/gif/bmp`，大小不超过 10MB。

返回：

```json
{
  "data": {
    "title": "2025年全国青少年科技创新大赛优秀指导教师",
    "category": "证书",
    "awardLevel": "优秀指导教师",
    "awardDate": "2025-06-18",
    "issuer": "中国科协青少年科技中心",
    "tags": ["科技辅导员", "青少年科技创新"],
    "notes": "获奖人：张三"
  }
}
```

说明：
- 依赖环境变量 `LLM_API_BASE_URL`、`LLM_API_KEY`（或 `AGNES_API_KEY`）、`LLM_VISION_MODEL`。
- 未配置密钥返回 `503`；上游异常返回 `502`；超时（90 秒）返回 `504`；无法提取有效信息返回 `422`。
- 识别失败不会阻断文件关联与手动填写。
