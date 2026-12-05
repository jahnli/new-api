---
name: git-commit-push
description: 用户要求提交或推送代码时，创建英文 Conventional Commit，默认将同一次提交推送到 github 和 gitlab，并核验结果。
---

# Git 提交与推送

用户说“提交”时默认包含推送到 `github` 和 `gitlab` 仓库明确要求仅本地、指定远端或分支时，以用户要求为准。编辑本技能不触发提交或推送。

## 目标

- 读取仓库适用的 `AGENTS.md`。远端地址、push URL、refspec 和分支跟踪关系直接通过 Git 命令读取，不依赖额外项目配置文件，不修改 Git 配置
- 每个远端分别解析目标分支：用户指定优先，其次明确适用的 Git 推送映射或该远端的分支跟踪配置，没有映射时使用当前分支同名分支。
- 目标缺失、映射多义或处于 detached HEAD 时，说明缺项，不猜测替代目标。
- GitLab 普通推送明确因提交信息格式或 commitlint 被拒绝时，调用`git-push-skip-lint`，技能缺失时保持原目标和 refspec，添加 `-o skip-lint` 重试一次；其他错误不适用。

## 执行

1.. 使用英文 Conventional Commit：`<type>[optional scope][!]: <description>`。标题描述用祈使语气、小写开头、不加句号；正文和页脚也用英文。破坏性变更使用 `breaking change` type。
2. 固定本次提交哈希，对两个目标分别使用显式 refspec 普通推送：`git push <remote> <commit>:refs/heads/<branch>`。两个远端接收同一次提交，不自动 force、amend、rebase 或回滚远端。
3. 用 `git ls-remote` 查询每个实际 push URL 的目标分支，确认远端哈希等于本次提交；不能仅凭 tracking ref 或 “Everything up-to-date” 判定完成。最后报告提交哈希、英文标题、各远端及分支结果与剩余工作区改动，URL 中的凭据须脱敏。
