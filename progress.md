Original prompt: исправляй все одну за одной

# Audit fixes — 4 December 2026

Base: `50eb4c5fbebf627262382bf8ed8b62e450db0c70`.
Branch: `fix/audit-2026-12-04`.

Implement and verify F01–F14 in order. Preserve gameplay and mobile input.
No merge to main or production deployment is included.
Use the existing Playwright suites and targeted regression cases.

| Finding | State | Verification |
|---|---|---|
| F01: transient wrong cat saved | Fixed | 18 browser cases; keyboard/touch at 0/300/500ms; visual smoke passed |
| F02: stale tab overwrite | Fixed | Browser-owned single writer; handoff flush; 9 Chromium and10 WebKit cases; visual smoke |
| F03: active puzzle variant changes | Fixed | Full puzzle pin; owner-only completion; 20 combined Chromium and 18 WebKit cases; lint/typecheck; visual smoke |
| F04: reversed adaptation | Pending | Actual variants at phase boundaries |
| F05: Undo count lost | Pending | Resume then complete |
| F06: hidden time lost | Pending | Hidden lifecycle then flush |
| F07: update interrupts another tab | Pending | Two clients and active input |
| F08: headers excluded from release | Pending | Headers-only release |
| F09: invalid cache metadata | Pending | Corruption and recovery |
| F10: offline icon URL mismatch | Pending | Exact manifest URLs offline |
| F11: vulnerable development tools | Pending | Full npm audit and gates |
| F12: release hardening | Pending | Immutable actions, tested artifact, branch rules |
| F13: WebKit instability | Pending | Instrument and verify touch setup |
| F14: cold 10×10 generation | Pending | Cold readiness budget and puzzle quality |

Audit reproductions and baseline logs remain in the sibling `audit-work` directory.

## F03 notes

- Activation saves the full puzzle before play; background preparation never replaces the active puzzle.
- New sessions include puzzle identity. Legacy sessions search compatible v5 cached variants and preserve the original payload.
- Legacy saves without geometry can be ambiguous. A compatible board does not prove the original puzzle.
- Unmatched saves show a recovery notice. Failed backups prevent replacing or clearing the original payload.
- Completion updates adaptation and achievements only for the owner's first result. A finished board remains persistable until victory commits.
- `readLegacyGenerated` intentionally keeps v5 keys independent of future adaptive cache versions for F04 migration.
- Targeted validation: `e2e/puzzle-identity.spec.ts`, 9/9 Chromium passed in 8.5s; `npm run lint` and `npm run typecheck` passed.
- Test log: `../audit-work/fixes/f03-tests.log`. Browser output: `../audit-work/fixes/f03-results`.

- F03 integration: F01–F03 combined Chromium 20/20; F03 WebKit 18/18; visual smoke 25 cells, no console errors.
