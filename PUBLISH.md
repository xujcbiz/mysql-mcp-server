# npm 发布步骤

本文档记录 `mysql-mcp-server` 发布到 npm，并在 MCP 客户端中通过 `npx` 使用的流程。

## 1. 确认 npm 登录账号

先查看当前登录的 npm 用户：

```bash
npm whoami
```

如果命令报错或没有登录，先登录：

```bash
npm login
```

## 2. 确认 package scope

`package.json` 中的包名目前是 scoped package：

```json
{
  "name": "@xujc/mysql-mcp-server"
}
```

`@xujcbiz` 必须是你 npm 账号拥有权限的 scope。scope 通常是：

- 你的 npm 用户名，例如 `@your-name/mysql-mcp-server`
- 你有发布权限的 npm organization，例如 `@your-org/mysql-mcp-server`

如果发布时报：

```text
Scope not found
```

说明该 scope 不存在，或当前 npm 账号没有权限。此时需要：

```bash
npm whoami
```

然后把 `package.json` 的 `name` 改成当前账号有权限的 scope，例如：

```json
{
  "name": "@你的npm用户名/mysql-mcp-server"
}
```

同时同步修改 `README.md` 和 `mcp-config.example.json` 里的包名。

## 3. 发布前检查

安装依赖：

```bash
npm install
```

修正 npm package 元数据格式：

```bash
npm pkg fix
```

构建项目：

```bash
npm run build
```

检查包内容：

```bash
npm pack --dry-run
```

确认 tarball 中至少包含：

```text
README.md
dist/config.js
dist/database.js
dist/index.js
dist/sqlSafety.js
package.json
```

## 4. 发布命令

首次发布 public scoped package：

```bash
npm publish --access public
```

如果要求 OTP：

```bash
npm publish --access public --otp=你的6位验证码
```

后续版本发布前，需要先提升版本号：

```bash
npm version patch
npm publish --access public
```

可选版本号命令：

```bash
npm version patch  # 1.0.0 -> 1.0.1
npm version minor  # 1.0.0 -> 1.1.0
npm version major  # 1.0.0 -> 2.0.0
```

## 5. 发布后验证

查看 npm 包信息：

```bash
npm view @你的scope/mysql-mcp-server
```

使用 `npx` 验证命令是否可执行：

```bash
npx -y @你的scope/mysql-mcp-server
```

由于这是 MCP stdio server，直接运行后通常会等待 MCP 客户端通过 stdio 通信，不会像 Web 服务一样打印 URL。

## 6. MCP 客户端配置

发布成功后，MCP 客户端可以使用：

```json
{
  "mcpServers": {
    "mysql": {
      "command": "npx",
      "args": [
        "-y",
        "@你的scope/mysql-mcp-server"
      ],
      "env": {
        "MYSQL_HOST": "127.0.0.1",
        "MYSQL_PORT": "3306",
        "MYSQL_USER": "readonly_user",
        "MYSQL_PASSWORD": "change-me",
        "MYSQL_DATABASE": "",
        "MYSQL_SSL": "false",
        "MYSQL_MAX_ROWS": "500"
      }
    }
  }
}
```

如果包名最终是 `@xujc/mysql-mcp-server`，则配置为：

```json
"args": ["-y", "@xujc/mysql-mcp-server"]
```

## 7. 常见错误

### `E403 Two-factor authentication ... is required`

账号开启了发布 2FA。解决方式：

```bash
npm publish --access public --otp=你的6位验证码
```

或者使用开启了 Bypass 2FA for publishing 的 Access Token。

### `EOTP`

OTP 未通过。常见原因：

- 验证码过期
- 验证码输错
- 电脑时间不同步
- 用错认证器条目
- 使用的是 Security Key / Windows Hello，而不是 Authenticator App 的 6 位码

### `E404 Scope not found`

scope 不存在，或当前账号没有权限向该 scope 发布。

解决方式：

```bash
npm whoami
```

确认当前账号后，把 `package.json` 的 `name` 改成当前账号拥有权限的 scope。

### `npm auto-corrected some errors in your package.json`

运行：

```bash
npm pkg fix
```

然后检查 `package.json` 是否发生变化，再重新发布。
