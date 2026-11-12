# 第一次发布 GitHub 完整步骤（小熊蕃茄 PomoCub）

> 本文档面向第一次使用 GitHub 的开发者，照做即可完成：建仓 → 上传 → 发布带 exe 的 Release。

## 〇、准备

1. 注册 GitHub 账号：<https://github.com/signup>
2. 新电脑安装：
   - **Git**：<https://git-scm.com/download/win>（安装一路默认）
   - **Node.js ≥ 20**（继续开发用）：<https://nodejs.org>
3. 把 `code` 目录改名为 `PomoCub`，放到任意位置（如 `D:\develop\PomoCub`）

## 一、在 GitHub 上创建空仓库

1. 登录后点右上角 **＋** → **New repository**
2. Repository name 填 `PomoCub`
3. 选 **Public**（公开，别人才能下载）
4. **不要**勾选 "Add a README"（本地已有一份，避免冲突）
5. 点 **Create repository**

## 二、把代码推上去（命令行方式）

在 `PomoCub` 目录右键 → **Open Git Bash here**（或用 CMD），依次执行：

```bash
# 1. 初始化仓库
git init
git branch -M main

# 2. 配置你的身份（第一次用 Git 才需要，邮箱随意填你常用的）
git config --global user.name "你的名字"
git config --global user.email "you@example.com"

# 3. 添加全部文件并提交（.gitignore 会自动排除 node_modules 等垃圾）
git add .
git commit -m "小熊蕃茄 PomoCub v0.1.4：MVP 首发"

# 4. 关联你的 GitHub 仓库并推送（把 <用户名> 换成你的）
git remote add origin https://github.com/<用户名>/PomoCub.git
git push -u origin main
```

推送时会弹出 GitHub 登录窗口，按提示授权即可。

> 💡 首次 push 若提示需要 Personal Access Token，用浏览器弹窗登录（Git Credential Manager）即可，无需手动建 token。

## 三、发布带便携版 exe 的 Release（正式发布方式）

仓库内 `release/` 目录已附 exe 方便直接克隆，但**正式的发布入口是 Releases 页**：

1. 打开你的仓库页 → 顶部 **Releases** → **Draft a new release**

2. **Choose a tag** → 输入 `v0.1.4` → **Create new tag on publish**

3. Release title：`小熊蕃茄 v0.1.4（首个公开版本）`

4. 描述可写：
   
   ```markdown
   ### 🐻 小熊蕃茄 PomoCub v0.1.4
   - 番茄专注三模式 + 两档防分心（温和/学霸强拦截）
   - 浙江 7 选 3 选科 + 高考/首考双倒计时
   - 悬浮窗双模式 / 托盘 / 全局快捷键
   - 本地单机，数据不出本机
   
   **下载**：`小熊蕃茄便携版-0.1.4.exe`，双击即用（Windows 10+）
   ```

5. **Attach binaries**：把 `release\小熊蕃茄便携版-0.1.4.exe` 拖进去

6. 点 **Publish release** ✅

之后别人访问仓库就能在首页右侧看到 Releases 下载。

## 四、日常开发循环（换新电脑后）

```bash
cd PomoCub
npm install        # 装依赖（.npmrc 已配国内镜像）
npm run dev        # 开发调试

# 改完代码后
npm run typecheck && npm test     # 自检
npm run dist                      # 打新包（记得先升 package.json 的 version）
node scripts/ui-verify.mjs        # 自动化验证（隔离库，不影响你的使用数据）

git add .
git commit -m "描述这次改了什么"
git push
```

## 五、常见问题

| 问题                       | 处理                                                                |
| ------------------------ | ----------------------------------------------------------------- |
| push 很慢/失败               | 网络问题，重试或配置代理；`git config --global http.proxy http://127.0.0.1:端口` |
| 误把 node_modules 传上去了     | `git rm -r --cached node_modules` 再 commit；.gitignore 已配好，正常不会发生  |
| 想撤销最后一次 commit           | `git reset --soft HEAD~1`                                         |
| exe 太大（71MB）能不能传         | 单文件 <100MB 可以直接进仓库/Release；本项目的 exe 在限额内                          |
| Releases 和 release/ 目录重复 | 仓库内的目录方便「克隆即得」，Releases 是正式发布入口，两者共存没问题；介意的话可删掉仓库内目录              |
