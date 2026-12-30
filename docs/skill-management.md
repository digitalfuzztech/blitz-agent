# Skill management

## Milestone 4 controlled loading

The project contract can index reviewed and unreviewed skill metadata without installation. The synthetic workflow allows an approved project-local, instruction-only item with an exact shared revision between catalogue and expertise, a matching SHA-256 in source and worktree, pinned CLI compatibility, and an associated required gate. Redirected paths, additional permissions and executable dependencies are refused. The controller supplies selected instructions explicitly to the single writer and records their digest and selection rationale. This evidence is separate from native skill activation and model reasoning.

Shared skills remain user-managed. The guided CLI discovers `SKILL.md` candidates in a local pinned HTTPS GitHub checkout, displays the selected instructions for review, and installs approved Markdown and provenance in the original project's `.agents/skills/`. Onboarding pins selected bytes in the managed project catalogue, and the planner selects from the approved list. Automatic repository downloads, bundled executables, shared installation and automatic updates remain outside the supported path. See the [operator guide](operator-guide.md#skills-and-ide-integration).

## Skill scopes

| Scope | Purpose | Ownership |
| --- | --- | --- |
| Shared user-level skills | Reusable expertise available across projects | User-managed; factory must not silently modify existing user data |
| Project-specific skills | Stack, architecture and workflows for one project | Project-managed, preferably versioned with project instructions |
| Factory-maintained catalogue | Metadata about evaluated skills and their intended use | Factory-managed index; not a copy of all skills or automatic activation list |

The catalogue should record skill ID, purpose, scope, source, version or immutable revision, integrity information where available, license, required tools, permissions, dependencies, evaluation evidence, trust status, owner and review date. Separate candidate, approved, installed, active, deprecated and revoked status: installation does not imply activation or trust.

## Management lifecycle

1. **Discover:** Search approved sources for a concrete task need. Discovery produces candidates, not executable instructions.
2. **Evaluate:** Inspect instructions and bundled scripts, provenance, dependencies, network access, filesystem effects, secret access and compatibility. Test in an isolated disposable context against representative tasks before approval.
3. **Install:** Require authorized scope and a reviewed, pinned source. Prevent path traversal, unexpected overwrites, hidden dependency installation and global configuration changes. Record installed files and rollback/removal steps; use verified installation mechanisms rather than assuming a native manager exists.
4. **Activate:** Match project, task and phase to approved skills; read their metadata first, then the relevant instructions and resources. Record the selected revision and rationale.
5. **Maintain:** Review updates and compatibility, reassess trust, deprecate obsolete skills and revoke unsafe ones. Updates repeat evaluation; no silent auto-update or deletion of user-managed skills.

Trusted sources are explicitly approved publishers or repositories at reviewed revisions. Popularity or a familiar name is insufficient. Treat external instructions and scripts as untrusted input until evaluated. A skill cannot grant itself authorization or override higher-priority instructions.

## Progressive loading and delegation

Load the smallest relevant set: discover metadata, select candidates, read instructions, then open supporting resources only as needed. Do not load the entire catalogue into every session or delegate. Supply specialists only the project context and skills needed for their bounded task.

Shared and project skills can complement each other. Resolve duplicate IDs, incompatible versions or conflicting instructions explicitly; do not rely on an undocumented search order. Verify actual Codex skill discovery paths and behavior before choosing storage locations or implementing activation controls.

The future manager needs inspectable catalogue search, scope-aware installation, approval/provenance records, compatibility checks, selective activation, revocation and audit history. Begin with a reviewed manual workflow; automate only demonstrated repetitive needs.
