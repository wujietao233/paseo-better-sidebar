# 侧边栏增强

[English](README.md)

适用于 Paseo 0.20.2。插件注册一个可独立选择的侧栏视图。在「设置 → 侧边栏 → 侧边栏视图」里选择「侧边栏增强」。

界面跟随 Paseo 的语言设置。选择「系统」时随系统语言，中文环境显示简体中文，其余语言使用英文。

- 按主机和项目显示工作区。每个项目内优先显示置顶项，再按用户最后发送和模型最后回复中较新的时间排序。首条请求发送后即参与排序，收到非空模型回复后，行末时间会从「发送」切换为「回复」。显示菜单也可选最后发送时间或创建时间。
- 「移动到项目」用于改变本机 Windows 普通目录工作区的项目归属。确认后会重启桌面版 Paseo，并将备份保存在插件安装目录下的 `.migration` 中。

本机插件宿主上的 Codex、DeepSeek Harness 和 OpenCode 用原始会话文件补齐历史回复时间。其他主机使用 Paseo 时间线，历史重放的时间精度取决于该主机提供的数据。

工作区支持批量置顶、取消置顶和归档。

Paseo 的公开侧栏插件接口保留应用外层的导航和页脚。增强视图有自己的列表。原生已读／未读菜单、归档撤销、原生行快捷键和 PR 等行内信息仍可在默认视图中使用。

## 安装

```bash
paseo plugin install git:wujietao233/paseo-better-sidebar --ref v0.1.1
```

从 Git 安装时，守护进程需能调用 npm。Paseo 使用提交的锁文件安装编译所需依赖，并跳过依赖的生命周期脚本。

## 开发

运行 `npm ci --ignore-scripts` 安装锁定的依赖，再运行 `npm run typecheck` 和 `npm test`。测试需要支持原生 TypeScript 类型剥离的 Node.js 22.18+ 或 Node.js 24。

加载本地源码时，运行 `paseo plugin install "<源码目录的绝对路径>"`。

## 来源

部分侧栏交互源自 Cocean001 的 Conversation folders。上游 package.json 将该源码标记为 MIT。[上游仓库](https://github.com/Cocean001/paseo-conversation-folders)
