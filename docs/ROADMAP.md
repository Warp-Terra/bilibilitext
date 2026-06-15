# ROADMAP.md — 版本规划

## v0.1.0 — MVP（第一版）

目标：Windows 绿色版可下载使用，核心流程打通。

### 功能范围

- [x] 项目架构定稿（架构、开发环境、上游复用）
- [x] Electron + React 桌面壳（骨架完成）
- [x] Python backend FastAPI（骨架完成，/health + /api/config）
- [x] 首次启动向导（骨架完成，语言/引擎选择/API 配置页）
- [x] 后端任务 API（提交转写、状态查询）
- [x] 主界面（输入链接/文件、选择引擎/模型、开始转写）
- [x] 任务进度页（实时进度条、阶段文案、状态流转）
- [ ] 结果预览页（Home 内结果预览已完成；独立结果页待后续）
- [ ] 设置页（引擎配置、API Key、代理、cookie）
- [ ] B站链接下载（待 006）
- [ ] 火山引擎转写（待 007）
- [x] 本地音视频文件转写（Whisper CPU，tiny 模型）
- [ ] 批量输入支持
- [ ] ffmpeg 内置到 bin/
- [ ] 数据全部写入程序目录 data/
- [ ] GitHub Actions Windows 自动打包
- [ ] 输出 Bili2Text-Portable-x64.zip
- [ ] Windows 冒烟测试

### 不做

- SenseVoice 本地引擎
- 一键下载模型
- 自动更新
- macOS/Linux 发布
- 安装包

---

## v0.2.0 — 本地引擎增强

- SenseVoice 本地转写引擎
- 模型下载/导入向导
- 历史记录页（已转写视频列表、搜索、分类标签）
- 转写文本在线编辑
- 基础版和专业版两个下载包

---

## v0.3.0 — 体验提升

- 自动更新检测
- 系统托盘常驻
- 拖拽文件到窗口即可转写
- 导出格式支持 SRT 字幕
- 设置导入/导出
- 多语言界面（简体中文、English、日本語）

---

## v0.4.0 — 跨平台

- macOS Portable 版本
- Linux AppImage 版本
- 各平台构建流水线
- macOS 签名与公证

---

## v1.0.0 — 稳定版

- 全部功能稳定
- Windows 安装包（.exe installer / .msi）
- 更多转写引擎（Azure Speech、讯飞等）
- 性能优化（并发转写、GPU 加速检测）
- 完整的冒烟测试和 CI/CD
