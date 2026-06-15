# RELEASE.md — 发布流程

## 产物

- `Bili2Text-Portable-x64.zip`：Windows x64 绿色版

## 构建触发

- 推送到 `main` 分支 → 构建 artifact（不发布）
- 推送 `v*` 标签（如 `v0.1.0`）→ 构建并发布 GitHub Release

## 发布步骤

### 1. 打标签

```bash
git tag -a v0.1.0 -m "v0.1.0: MVP release"
git push origin v0.1.0
```

### 2. 等待 GitHub Actions

- 推送到 GitHub 后，Actions 自动构建。
- 确认 `build-windows` 任务通过。
- 下载 artifact 做本地冒烟测试。

### 3. 冒烟测试清单

在干净的 Windows 10/11 虚拟机或实体机上：

- [ ] 解压 zip，双击 `Bili2Text.exe` 可正常启动
- [ ] 首次启动向导页面正常显示
- [ ] 选择语言、引擎、完成初始配置
- [ ] 主界面正常显示
- [ ] 粘贴 B站链接，选择引擎，开始转写
- [ ] 进度条/日志正常更新
- [ ] 转写完成后结果正确显示
- [ ] 结果可复制、可打开文件夹
- [ ] 选择本地音视频文件可正常转写
- [ ] 批量输入多条链接均可正常处理
- [ ] 关闭程序后，再次启动可恢复之前的配置
- [ ] data/ 目录下所有数据文件正常
- [ ] 将整个 Bili2Text 文件夹移到其他位置后仍可正常运行

### 4. 创建 GitHub Release

- 在 GitHub Releases 页面创建新 Release。
- 选择对应的 tag。
- 上传 `Bili2Text-Portable-x64.zip`。
- 填写 Release Notes（参考下方模板）。

### Release Notes 模板

```markdown
## Bili2Text Desktop v0.1.0

### 新功能

- Electron 桌面 GUI，双击启动
- 首次启动配置向导
- 支持 Bilibili 链接和本地音视频文件
- 支持 Whisper 本地引擎和火山引擎云端转写
- 批量输入支持
- 任务进度和实时日志
- 免安装绿色版，解压即用

### 下载

[Bili2Text-Portable-x64.zip](下载链接)

解压后双击 `Bili2Text.exe` 即可使用。
```

## 版本号规则

采用 `MAJOR.MINOR.PATCH` 语义化版本号：

- `MAJOR`：架构重大变更或不兼容修改
- `MINOR`：新功能发布
- `PATCH`：Bug 修复
