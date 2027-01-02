# Repository instructions

## Shared PR review rule

Read and follow [the shared CodeRabbit PR review rule](.agents/rules/shared/coderabbit.md) when creating or updating a pull request.

Source: [Agent Ops canonical rule](https://github.com/altsun/agent-ops/blob/1c6afd39cee29efbf3e2190030cbe87530b690e4/catalog/rules/core/coderabbit.md).

## Shared verification and independent reviewer rule

Read and follow [the shared verification and independent reviewer rule](.agents/rules/shared/verification.md) when working on changes and reviewing pull requests.

Source: [Agent Ops canonical rule](https://github.com/altsun/agent-ops/blob/1c6afd39cee29efbf3e2190030cbe87530b690e4/catalog/rules/core/verification.md).

## Reviewer designations

Generated from `catalog/agents.yaml`; edit that source, not this section.
Use the creating agent's stable `agent:<slug>` attribution as the key.

- Default for agents without an entry: `gpt-6.2-astra`.
- `deepseek` (DeepSeek): reviewer model `deepseek-flash`.
- `mana` (Mana): reviewer model `gpt-6.2-astra`.

Source: [Agent Ops reviewer registry](https://github.com/altsun/agent-ops/blob/16f31278cfba635fb4770d369ee252f9edb7d95c/catalog/agents.yaml).

## Shared agent-created pull request attribution

Read and follow [the shared PR attribution rule](.agents/rules/shared/pr-attribution.md) when creating a pull request.

Source: [Agent Ops canonical attribution section](https://github.com/altsun/agent-ops/blob/375b4d6ef149fd72670e6fec854d3d3aefab9951/catalog/rules/core/git.md#agent-created-pull-request-attribution).

## Shared agent-created issue attribution rule

Read and follow [the issue attribution section](.agents/rules/shared/pr-attribution.md#agent-created-issue-attribution) when creating an issue. Apply the [preceding PR attribution requirements](.agents/rules/shared/pr-attribution.md#agent-created-pull-request-attribution) as prerequisites for issue attribution; the existing PR rule remains unchanged.

Pinned source: [Agent Ops canonical issue attribution rule](https://github.com/altsun/agent-ops/blob/2415ba5ff57e52eb5e72416fa6374fae5c8cb8e7/catalog/rules/core/git.md#agent-created-issue-attribution). See the [local distribution verification](verification/issue-attribution/README.md) and [canonical bounded issue verification](https://github.com/altsun/agent-ops/blob/2415ba5ff57e52eb5e72416fa6374fae5c8cb8e7/verification/issue-attribution/README.md).

## Shared merge-commit and post-merge governance (Phase 1)

Read and follow [the shared merge and cleanup governance sections](.agents/rules/shared/merge-cleanup-governance.md).
This adoption is limited to merge-commit governance and read-only cleanup
preview. Preserve all real refs and worktrees; **no operational cleanup,
automatic branch deletion, cleanup task, executor or hook installation**.
Phase 2 remains HOLD under Agent Ops #309; overall #288 remains open.
Repository merge settings and protected-branch rules require separate
authorized, verified changes; this file does not make or authorize them.
All existing attribution, verification and independent review rules remain in effect.

Pinned canonical sections: [Merge commits](https://github.com/altsun/agent-ops/blob/320b1385ca3cde6140c07b17b60bebab3d491efb/catalog/rules/core/git.md#merge-commits-required)
and [Post-merge cleanup](https://github.com/altsun/agent-ops/blob/320b1385ca3cde6140c07b17b60bebab3d491efb/catalog/rules/core/git.md#post-merge-cleanup).
See the [offline adoption evidence](verification/shared-rule-merge-cleanup-adoption/README.md).
