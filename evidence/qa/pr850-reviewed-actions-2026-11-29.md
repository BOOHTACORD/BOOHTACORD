# PR850 immutable Actions review

Base master6b1d3040ba3d47336c67be54029c0615cb357e73; original Dependabot head22addc1a23b8b258eae9aa6318748607518eaeb3. Original CI2333 failed the unchanged reviewed-pin guard, not SDK execution. The dependency-cache acceptance passed separately and did not replace that guard.

Official refs verified with git ls-remote and upstream commit metadata on2026-11-29:
- setup-go v7.1.0: d8cbb8045d7f43706b9177cceb36c1f91a6644d5, https://github.com/actions/setup-go/commit/d8cbb8045d7f43706b9177cceb36c1f91a6644d5
- setup-java v6.3.0: d1374f8ac74474200d16ef8ecee22c7ae7a51880, https://github.com/actions/setup-java/commit/d1374f8ac74474200d16ef8ecee22c7ae7a51880

The reviewed update keeps the existing major/runtime and SDK selectors. Go adds environment outputs/version syntax handling and updates its internal dependencies. Java makes compiler problem annotations opt-in; compilation failures still fail the command. This project does not consume those annotations as a gate. No permissions, secrets, triggers, cache keys, retention, SDK versions or production-authority checks change.

The exact existing action guard fails before registry correction. Registry changes accept only these two new full SHAs, retire the old full SHAs, and leave mutable/unknown Actions rejected. All10workflow changes remain the original Dependabot pin replacements. Native guard/unit/workflow tests and exact-head CI are required before merge. Production delivery is a separate proof recorded by the trusted installer and live runtime, not inferred from this source review.

Native results:27pin/trust/local/lint/release-boundary tests PASS; all39workflows/2composite actions pass strict SHA validation; native GitHub workflow verifier PASS. Its first Windows run exposed an existing environment-restoration issue: after patch.dict(clear=True), inherited Git loses an empty GIT_CONFIG_VALUE_0; explicitly restored mapping succeeds. The complete native verifier then passes in a child-only environment without injected Git-config overrides; no product/policy assertions or source tests were changed. Exact-head hosted CI remains required.

First revised-head CI2336 retains a real stale-hash failure: product-map network evidence bound ci-contracts.yaml before the reviewed Actions replacement. A new source-only companion retains all original routing hashes and adds the reviewed workflow/registry hashes; historical records, network model and assertions remain unchanged. The existing model test reproduces RED before this companion. Fresh complete CI on the follow-up head remains required; the failed attempt is not accepted.

Final corrected-source native Linux Contracts PASS, including complete Python suite and28existing guarded skips, OpenAPI29tests, traceability, workflows, toolchains, dependency policy and Compose. Additional noncanonical Windows full-Python errors are retained in local output and not accepted as a gate; no failing test was deleted, skipped or weakened. Exact committed-source hosted CI is still mandatory.
