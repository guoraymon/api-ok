# api-ok

一个基于 [NSH (Native Shell)](https://nsh.dev)（TSX + Rust）构建的本地优先桌面端 HTTP API 客户端，直接以本地 `.http` / `.rest` 文件目录作为工作区，天然适配 Git 版本控制。

## 核心功能

- **本地工作区管理**
  - 打开任意本地目录作为工作区，自动扫描 `.http` 和 `.rest` 文件（忽略 `.git` 目录）。
  - 支持右键菜单对目录与请求文件进行新建、克隆、移动、重命名和删除。
- **多环境与变量系统**
  - 通过工作区根目录的 `.workspace.json` 管理多套环境与环境变量。
  - 在 URL、Headers、Body 中支持 `{{variable}}` 占位符高亮与发送时自动插值替换。
- **请求编辑与安全保障**
  - 支持常见 HTTP Method（`GET` / `POST` / `PUT` / `PATCH` / `DELETE`）、Headers 与 JSON Body 编辑。
  - 内置 Rust 端 JSON 语法校验（兼容 `{{var}}` 占位符），在编辑器中实时标注错误位置与信息。
  - 基于内容快照精确检测未保存变更，切换请求或工作区时弹出未保存变更提醒。
- **响应面板**
  - 展示 HTTP 状态码、请求耗时（ms）与响应体积（`B` / `KiB` / `MiB`）。
  - 支持 **JSON**（自动格式化）、**HTML**（内置 WebView 渲染预览）与 **Text** 三种视图模式，并按 `Content-Type` 自动匹配默认视图。
  - 完整的响应 Headers 查看。

## 项目结构

```text
api-ok/
├── App.tsx                      # 应用入口与主界面编排
├── nsh.json                     # NSH 项目配置与亮/暗色主题 Token
├── components/
│   ├── ui/                      # 基于 nsh/base 封装的通用基础组件（Button, Input, Select, Tabs, Dialog 等）
│   └── features/                # 业务功能组件（WorkspaceTree, RequestPanel, ResponsePanel, EnvManagerDialog 等）
└── ext/
    └── api-ok-native/           # Rust 原生扩展（文件读写、.http 解析、JSON 校验、HTTP 请求）
        ├── Cargo.toml
        └── src/
            ├── lib.rs           # 导出给 TSX 的 native_module 接口
            ├── workspace.rs     # 目录树遍历与文件管理
            ├── http_file.rs     # .http / .rest 文件解析与序列化
            ├── config.rs        # .workspace.json 环境配置读写
            └── json_lint.rs     # 支持 {{var}} 的 JSON 语法校验
```

## 开发与运行

确保已安装 [NSH CLI](https://nsh.dev) 和 Rust 工具链：

```sh
# 启动桌面端应用（TSX 支持热更新，Rust 变更会自动重新编译重启）
nsh run

# 检查 Rust 扩展并生成/校验 TypeScript 类型声明
nsh check

# 运行测试
nsh test

# 打包发布（可选目标：windows, macos, linux 等）
nsh package --target windows
```

## 工作区文件格式

### `.http` / `.rest` 请求文件示例

```http
POST {{host}}/api/users
Content-Type: application/json
Authorization: Bearer {{token}}

{
  "name": "Alice",
  "role": "admin"
}
```

### `.workspace.json` 环境配置示例

```json
{
  "name": "My API",
  "active": "dev",
  "environments": [
    {
      "name": "dev",
      "variables": [
        { "key": "host", "value": "http://localhost:3000" },
        { "key": "token", "value": "dev-token" }
      ]
    },
    {
      "name": "prod",
      "variables": [
        { "key": "host", "value": "https://api.example.com" },
        { "key": "token", "value": "prod-token" }
      ]
    }
  ]
}
```
