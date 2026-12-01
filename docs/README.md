# Rotli documentation map

This directory holds current engineering contracts and historical material.
Code remains the executable truth; when code and a current contract diverge,
fix both in the same change.

## Start here

| Need | Canonical source |
|---|---|
| Public product promise and setup | [`../README.md`](../README.md) |
| Product users, purpose, positioning, and design principles | [`../PRODUCT.md`](../PRODUCT.md) |
| Planned features (Inbox's return, mobile/tablet, handwriting notebook) | [`../ROADMAP.md`](../ROADMAP.md) |
| Human contribution workflow | [`../CONTRIBUTING.md`](../CONTRIBUTING.md) |
| AI contribution and safety rules | [`../AGENTS.md`](../AGENTS.md) |
| Public security reporting | [`../SECURITY.md`](../SECURITY.md) |
| Public privacy boundary | [`../PRIVACY.md`](../PRIVACY.md) |
| Public beta support boundary | [`../SUPPORT.md`](../SUPPORT.md) |
| Project-level system architecture | [`../ARCHITECTURE.md`](../ARCHITECTURE.md) |
| Languages, frameworks, libraries, and tools (the stack inventory) | [`architecture/tech-stack.md`](architecture/tech-stack.md) |
| How AI reads and (next) edits sheets and Word documents; what fits from Univer 1.0 | [`design/univer-ai-integration.md`](design/univer-ai-integration.md) |
| Product interface and interaction design | [`../DESIGN.md`](../DESIGN.md) |
| Syntax, naming, and formatting | [`../SYNTAX.md`](../SYNTAX.md) |
| Clean architecture and dependency direction | [`architecture/clean-architecture.md`](architecture/clean-architecture.md) |
| Vault storage, Rotli's metadata layer, retrieval, and secure notes | [`architecture/memex-data-contract.md`](architecture/memex-data-contract.md) |
| File editing and no-preview-only product law | [`architecture/memex-data-contract.md#editing-capabilities`](architecture/memex-data-contract.md#editing-capabilities) |
| FileSurface capability matrix | [`architecture/file-surface-capability-audit-2026-07-11.md`](architecture/file-surface-capability-audit-2026-07-11.md) |
| Launch plan, readiness matrix, and fresh-vault acceptance | [`architecture/launch-readiness-2026-09-07.md`](architecture/launch-readiness-2026-09-07.md) |
| Current system-wide findings and priorities | [`architecture/system-audit-2026-09-01.md`](architecture/system-audit-2026-09-01.md) (supersedes [`system-audit-2026-07-29.md`](architecture/system-audit-2026-07-29.md)) |
| Cross-window and host event registry | [`architecture/window-events.md`](architecture/window-events.md) |
| Code quality, redundancy, and AI-readiness scorecard | [`architecture/code-quality-and-ai-readiness-2026-09-01.md`](architecture/code-quality-and-ai-readiness-2026-09-01.md) |
| Production readiness, security, integrity, lifecycle, IPC, and scale audit | [`architecture/production-readiness-audit-2026-08-10.md`](architecture/production-readiness-audit-2026-08-10.md) |
| Canvas, Graph, and setup round — audit and fix list (2026-10-06) | [`architecture/canvas-graph-audit-2026-10-06.md`](architecture/canvas-graph-audit-2026-10-06.md) |
| Performance audit (async · imports · bundle) | [`architecture/perf-audit-2026-07-30.md`](architecture/perf-audit-2026-07-30.md) |
| Bun 1.4 architecture audit and promotion record | [`architecture/bun-1.4-audit-2026-08-21.md`](architecture/bun-1.4-audit-2026-08-21.md) |
| Egress threat model (can secure content reach a remote model?) | [`architecture/egress-threat-model.md`](architecture/egress-threat-model.md) |
| Code organization audit | [`architecture/code-audit.md`](architecture/code-audit.md) |
| Quality guards (oxc, checks, ratchets) and agent-skill proposals | [`architecture/quality-guards-and-agent-tooling-audit-2026-09-23.md`](architecture/quality-guards-and-agent-tooling-audit-2026-09-23.md) |
| Managed Breve runtime | [`../breve-runtime/README.md`](../breve-runtime/README.md) |
| Brand implementation | [`../src/brand/README.md`](../src/brand/README.md) |
| AI-assisted development workflow | [`development/ai-workflow.md`](development/ai-workflow.md) |
| Testing, linting, and regression evidence | [`development/testing.md`](development/testing.md) |
| The self-hosted CI runner (setup + hardening) | [`development/ci-runner.md`](development/ci-runner.md) |
| Egress map, security checks, and the threat model | [`development/security.md`](development/security.md) |
| Assets, actors, trust boundaries, and residual risk | [`security/threat-model.md`](security/threat-model.md) |
| What each class of model may see and edit (secure vs locked, reference lanes) | [`design/ai-visibility-matrix.md`](design/ai-visibility-matrix.md) |
| Sidebar information architecture (Home/Chat fronts, System zone, front keys) | [`design/sidebar-home-chat.md`](design/sidebar-home-chat.md) |
| Local-model output quality, speed, and heat — the measured plan | [`design/local-model-quality-and-performance.md`](design/local-model-quality-and-performance.md) |
| Why rotli stays on Tauri, and how idle cost is kept honest | [`design/shell-runtime-decision.md`](design/shell-runtime-decision.md) |
| rotli.co structure: nav, Resources/Blog/About, download + web actions, link card | [`design/site-ia-and-link-card-2026-09-18.md`](design/site-ia-and-link-card-2026-09-18.md) |
| rotli.co landing layout: the audit, the section order, cards, tour, closing banner | [`design/landing-layout-2026-10-05.md`](design/landing-layout-2026-10-05.md) |
| rotli.co long-form pages (posts, privacy, roadmap): how width works, measured, and the options | [`design/article-pages-width-2026-10-07.md`](design/article-pages-width-2026-10-07.md) |
| Freeform canvas, task tables, and Logseq lessons — evaluation | [`design/canvas-tasks-logseq-eval-2026-09-23.md`](design/canvas-tasks-logseq-eval-2026-09-23.md) |
| Canvas and Graph — exploration (Graph built; JSON Canvas spike) | [`design/canvas-and-graph-2026-10-05.md`](design/canvas-and-graph-2026-10-05.md) |
| Talk to the Librarian (`/librarian`) — slice 1 plan and the `anchors` key | [`design/librarian-bar.md`](design/librarian-bar.md) |
| Librarian rules — secure keywords, People groups, filing sentences | [`design/librarian-rules.md`](design/librarian-rules.md) |
| Ambient audio and the sidebar player — tab media, the studio's tracks | [`design/ambient-audio.md`](design/ambient-audio.md) |
| Show in Rotli — hiding parts of the title bar, sidebar and tabs | [`design/show-in-rotli.md`](design/show-in-rotli.md) |
| Chat as a work surface — tools, rendering, and the path to media (evaluation) | [`design/chat-work-surface-eval-2026-09-27.md`](design/chat-work-surface-eval-2026-09-27.md) |
| The empty pane's scenes and the Settings banners: one per theme, where Rotli lives (quokkas only in the banners) | [`design/empty-pane-scenes.md`](design/empty-pane-scenes.md) |
| Chat: live HTML previews and videos made from them (evaluation) | [`design/chat-live-html-video-eval-2026-09-28.md`](design/chat-live-html-video-eval-2026-09-28.md) |
| Round Three on Rotli Web: what was fixed, what is Mac-only, what is next (evaluation) | [`design/web-parity-round-three-2026-09-28.md`](design/web-parity-round-three-2026-09-28.md) |
| Quokka expressions — the chat buddy's moments, and new expressions to draw | [`design/quokka-emotions.md`](design/quokka-emotions.md) |
| Rotli Web experience review — what a fresh vault walk found and fixed | [`design/web-experience-review-2026-09-27.md`](design/web-experience-review-2026-09-27.md) |
| Durable schemas, compatibility, migrations, and downgrade behavior | [`architecture/compatibility-and-migrations.md`](architecture/compatibility-and-migrations.md) |
| One shell with or without a host: the build-time identity, shared state that fails closed, the vault refusal, the host entry and Settings registry | [`architecture/host-seams.md`](architecture/host-seams.md) |
| Repository privacy, main/dev protection, reviewers, and PR flow | [`operations/repository-access.md`](operations/repository-access.md) |
| Release integrity, provenance, SBOM, keys, and rollback | [`operations/release-and-supply-chain.md`](operations/release-and-supply-chain.md) |
| The default update feed, an opt-in alternate channel, and rehearsal builds | [`operations/update-channels.md`](operations/update-channels.md) |
| Privacy-safe support, diagnostics, backup, and incident triage | [`operations/support-and-diagnostics.md`](operations/support-and-diagnostics.md) |
| Usage stats without tracking (`bun run stats`) | [`operations/usage-stats.md`](operations/usage-stats.md) |
| Cross-boundary architecture decision records | [`decisions/README.md`](decisions/README.md) |
| Where new code, dependencies, and shared constants go | [`development/adding-things.md`](development/adding-things.md) |
| Token-efficient AI context and project CARL | [`architecture/ai-context-architecture.md`](architecture/ai-context-architecture.md) |
| Claude/Codex workspace CLI and MCP | [`architecture/agent-workspace.md`](architecture/agent-workspace.md) |
| Opt-in cloud MCP relay boundary | [`architecture/remote-agent-relay.md`](architecture/remote-agent-relay.md) |
| Vault threads protocol v1: a vault as a T3 project, the Librarian in its threads, no project (shared with Tesven) | [`architecture/vault-thread-protocol.md`](architecture/vault-thread-protocol.md) |
| The Librarian MCP route, Rotli chat on T3, and what shrinks (proposal) | [`design/librarian-mcp-and-t3-chat.md`](design/librarian-mcp-and-t3-chat.md) |
| Obsidian's agent layer (skills, CLI, MCP, OpenClaw, Grok Bot) against Rotli; a skill pack; learning an existing vault's layout (evaluation) | [`design/agent-ecosystem-compat-2026-11-19.md`](design/agent-ecosystem-compat-2026-11-19.md) |
| Librarian MCP and T3 vault threads validated end to end with a real AI (2026-11-08) | [`architecture/librarian-t3-validation-2026-11-08.md`](architecture/librarian-t3-validation-2026-11-08.md) |
| Rotli Web: the required vault, Rotli Helper's vault lane, staying connected, and the no-egress rule | [`architecture/web-vault-connection.md`](architecture/web-vault-connection.md) |
| Native command availability on web and its exhaustive inventory gate | [`architecture/web-vault-connection.md#native-command-availability`](architecture/web-vault-connection.md#native-command-availability) |

## Source-of-truth boundaries

- The repository owns code-facing architecture, security, operations,
  development, testing, brand, decision, and runtime contracts.
- A development vault may hold broader product knowledge, research, decision context, and
  model-readable protocols. It does not replace current repository contracts.
- `.carl/carl.json` is a compact, project-scoped recall layer shared through the
  local CARL MCP server. It summarizes stable facts and decisions and links back
  to canonical documentation.
- `CHANGELOG.md` records shipped history. It does not define current behavior.
- `archive/` is read-only historical context. Never implement a rule solely
  because it appears there.

## Keeping documentation healthy

- Put a rule in the document that owns it and link to that rule elsewhere.
- Prefer short tool adapters that point to `AGENTS.md`; do not maintain multiple
  copies of AI instructions.
- Use dated filenames for audits and proposals. Move superseded proposals to
  `archive/` rather than leaving two apparently current specifications.
- Use an ADR only for a cross-boundary decision that is expensive to reverse.
  Current capability contracts still own the normative rule.
- Run `bun run check:docs` after changing contributor guidance, themes, commands,
  or source-of-truth boundaries.
