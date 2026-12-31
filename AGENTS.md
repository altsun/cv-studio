# Repository instructions

## Shared PR review rule

Read and follow [the shared CodeRabbit PR review rule](.agents/rules/shared/coderabbit.md) when creating or updating a pull request.

Source: [Agent Ops canonical rule](https://github.com/altsun/agent-ops/blob/6f0c8fcab073060cee64319b3311d4fd50867c1f/catalog/rules/core/coderabbit.md).

## Shared verification and independent reviewer rule

Read and follow [the shared verification and independent reviewer rule](.agents/rules/shared/verification.md) when working on changes and reviewing pull requests.

Source: [Agent Ops canonical rule](https://github.com/altsun/agent-ops/blob/16f31278cfba635fb4770d369ee252f9edb7d95c/catalog/rules/core/verification.md).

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
