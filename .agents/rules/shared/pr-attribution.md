# Shared agent-created pull request attribution

Canonical source: [Agent Ops Git rule, attribution section](https://github.com/altsun/agent-ops/blob/375b4d6ef149fd72670e6fec854d3d3aefab9951/catalog/rules/core/git.md#agent-created-pull-request-attribution).

The section below is copied byte-for-byte from the pinned source (excluding the inter-section blank line). Its final
relative checker link refers to the Agent Ops tree; use the [pinned offline
attribution checks](https://github.com/altsun/agent-ops/blob/375b4d6ef149fd72670e6fec854d3d3aefab9951/verification/pr-attribution/README.md) in that upstream repository.

## Agent-created pull request attribution

For a new PR actually created by an agent under this adopted rule, add these
repository **GitHub labels**, subject to authorization and the checks below:

- Exactly one `agent-authored` marker.
- An optional `agent:<stable-public-slug>` for the original, publicly named
  primary creating agent (for example `agent:mana`). Omit if unnamed,
  unknown, ambiguous, or nonpublic.
- Exactly one `model:<observed-normalized-id>`, or `model:unknown`.
- Exactly one `harness:<stable-public-slug>`, or `harness:unknown` (for
  example `harness:chatgpt-dot` for the observed ChatGPT Dot harness).

Only use an explicit observation of the actual primary **creator**, not the
reviewer, later contributor, user's account, other co-author, model wish,
routing guess, or the model that reviewed the PR. If the PR is known to be
agent-created but the primary creator cannot be uniquely established, omit
the agent name and use both unknown labels. Human-created PRs, Dependabot,
external contributors and PRs created before the rule's adoption are exempt;
do not retroactively mass-label or relabel another author's PR. If rule
applicability itself is uncertain, report HOLD instead of guessing labels
or claiming exemption. A later agent edit or review does not transfer authorship.

Normalize only explicitly observed, public, non-sensitive values: strip
surrounding ASCII spaces and lowercase ASCII letters. A canonical slug is
1-32 ASCII characters, starts and ends with an alphanumeric character, and
uses only lowercase letters, digits, period, underscore and hyphen internally.
Do not replace punctuation, collapse separators, transliterate, truncate,
invent or guess. Unsupported, unobserved, ambiguous, or nonpublic values
are unknown (omit the optional agent). The reserved slug `unknown` is not
an agent name. When normalization changes an observed public model ID, retain
its exact safe public spelling in the PR body as declared source context;
do not publish unsafe raw content. More detailed public self-declared context
may go in the PR body when useful; do not create cross-product, model-version
history, private account/session/device IDs, personal paths, credential,
prompt or billing labels. A declared label is searchable attribution, **not**
cryptographic identity, model provenance, billing evidence, security proof,
or approval.

Before applying labels, read the exact PR and complete current label snapshot.
The canonical marker and `agent:`, `model:`, `harness:` namespaces are
reserved for this convention. Check their case variants, bare namespaces and
malformed reserved names as conflicts, not unrelated labels. An existing
conflicting, duplicate, unexpected or malformed reserved label must not be
silently accepted or destructively removed. Preserve all unrelated labels and
other authors' labels; report the conflict and obtain explicit authorization
for any correction. Never infer an existing label is true merely because it
was present.

Use authorized existing label definitions and attach only the missing exact
labels. Creating missing definitions requires explicit authorization; do not
create case variants or alter existing definitions/settings without approval.
A complete/current observation of the exact PR and its expected labels
(including required unknown values, without conflicts) is necessary to
report label presence. If it already shows the complete exact set, no
write permission or separate label-definition inventory is needed: no
mutation is required. If a missing label requires a write and its exact
definition or write permission is unavailable, or the complete/current PR
label observation cannot be established, report attribution incomplete
(HOLD for merge readiness under this rule, unless a named applicable
exception is explicitly approved and recorded). A partial/ambiguous write
is not success. Re-read the actual PR labels after an authorized action;
only a complete exact set counts as present. Do not relax the independent
review, CI, signing, merge, or deploy gate. This rule grants no new write
permission or automated action.

The [offline attribution decision checks](../../../verification/pr-attribution/README.md)
exercise the bounded contract without GitHub requests or live label writes.

## Agent-created issue attribution

For a new issue actually created by an agent under this adopted rule, attach
the same repository **GitHub labels** as for agent-created pull requests:
exactly one `agent-authored` marker, optional `agent:<stable-public-slug>`
only for the uniquely established public primary creator, exactly one
`model:<observed-normalized-id>` or `model:unknown`, and exactly one
`harness:<stable-public-slug>` or `harness:unknown`.

Apply the preceding PR attribution section's creator observation,
public-value normalization, reserved-family conflict, exact label definition,
authorization, missing-only attachment, unrelated-label preservation and
complete post-action readback requirements identically to the **exact issue**,
not a PR, reviewer, assignee, later editor or contributor. Preserve the exact
safe public model spelling in the issue body if normalization changes it.
Do not publish sensitive raw identity fields or invent any creator dimension.
For an ambiguous primary creator omit the agent label and use both unknowns.
Human-created, Dependabot, external-contributor and pre-adoption issues are
exempt; unknown applicability is HOLD. A later agent edit or assignment does
not transfer authorship. Do not retrospectively mass-label historical issues.

Keep all existing unrelated task, priority and contributor labels. Use only
authorized existing definitions; creating definitions or correcting reserved
conflicts requires separate explicit authorization. Do not silently delete
or replace labels. Before applying, verify exact repository/issue identity and
complete current label snapshot; attach only missing exact labels and re-read
the actual issue afterwards. Completion requires both complete snapshots of
the same exact issue: the final reserved labels must match the expected set
and every unrelated label captured before the action must still be present.
Allow unrelated concurrent additions; report HOLD for any lost prior label,
without silently restoring or overwriting it. A presence-only PASS is not
a write-completion receipt. If permission, exact definitions, applicability,
complete labels or readback cannot be verified, report attribution incomplete
(HOLD) and identify the blocker; partial/ambiguous writes do not count as
completion. An explicitly approved named exception is recorded as such, not
label presence. A fully exact set already present requires no mutation.

This rule does not itself authorize issue creation, label writes, contacting
contributors, assignment, closure, automation, scheduling, PR merge or
deployment. Existing unclaimed-issue and contributor governance is unchanged.
Labels are declared attribution, not identity, billing, security or approval
evidence. A successful issue creation without verified attribution is not
completed attribution; report the issue reference and the missing evidence
without silently retrying or creating a duplicate issue.

The [offline issue attribution checks](https://github.com/altsun/agent-ops/blob/2415ba5ff57e52eb5e72416fa6374fae5c8cb8e7/verification/issue-attribution/README.md)
reuse the existing PR decision reference and verify issue-specific scope
without creating actual issues or writing labels.
