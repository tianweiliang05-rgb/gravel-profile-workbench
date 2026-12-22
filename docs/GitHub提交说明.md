# GitHub 提交说明

本文件夹就是仓库根目录。README、源代码、安装与启动脚本、合成示例、界面截图及测试可一并提交。真实剖面照片与完整项目应另存于工作目录之外。仓库内需要临时存放研究数据时可用 `local-data/`，输出可用 `exports/`，两者均已加入忽略规则。

## 首次提交到空仓库

在 GitHub 建立一个空仓库并复制其 HTTPS 地址。在本文件夹打开 PowerShell，运行以下命令。将引号中的仓库地址替换为自己的地址。

```powershell
git init -b main
git add .
git status --short
git diff --cached --stat
git commit -m "发布剖面砾石分析工作台 5.6.0"
git remote add origin "https://github.com/你的用户名/你的仓库名.git"
git push -u origin main
```

如果远程仓库已有文件和提交记录，先克隆该仓库，再将本文件夹内容复制到克隆目录，核对变更后提交。采用网页上传时，将本目录内各文件和子目录作为根目录内容上传，同时带上 `.gitignore` 和 `.gitattributes`。

## 发布内容

- `git status` 中应能看到 `vendor/`、`examples/` 和 `docs/figures/`。缺少浏览器依赖会影响面积计算或 Excel 导出。
- `models/`、虚拟环境、本机 `config.json`、日志和识别结果已设为忽略。IG2 权重由使用者从原发布页获取。
- 第三方组件的许可和来源记录在 `THIRD_PARTY_NOTICES.md`。本包自研部分的再使用许可由权利人决定，当前未指定。

发布版本时可用 `git tag v5.6.0` 和 `git push origin v5.6.0` 为提交加上标签。

## 上传前检查

1. 解压后进入含有 `README.md` 的文件夹。源码仓库应直接显示 README、入口和 docs 等目录。若要保留 ZIP 下载件，可另外放入 Release 附件。
2. 暂存后用 `git diff --cached --name-only` 逐项检查。不要提交真实照片、带照片的 JSON、网页报告、个人参数、令牌和模型。忽略规则不能保护已经纳入版本管理的文件。
3. 用 `git check-ignore config.json models/IG2_full_set_cp_SAM .venv_cellpose/Scripts/python.exe` 检查忽略规则。预期三项均被列出。
4. 如准备授予他人修改和再分发的权利，发布前请由权利人确定自研部分的许可，并将许可文本加入仓库。第三方代码和模型分别依各自条款处理。
5. 发布前从干净副本运行 `npm test`，再按开发说明执行浏览器测试。新用户首次运行识别功能时仍需准备权重和依赖。
