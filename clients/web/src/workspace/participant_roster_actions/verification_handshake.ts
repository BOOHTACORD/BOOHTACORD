import { ref, type Ref } from 'vue'

/** The cold-directory handshake record (issue #963 U09 B, Web profile boundary follow-up): the
 * account whose directory-owner lookup was still in flight when a menu opened. It names no
 * identity — the verified user id stays the directory owner's alone — only that the owner's
 * settle may be admitted for this very account. */
export interface VerificationHandshake {
  /** The account named by the in-flight record, or `null` when nothing is pending. */
  pendingFor: Ref<string | null>
  /** Begins one opening's handshake: records the warmed lookup only when `accountID` names the
   * profile-origin opening the composition admits to the record; every other opening passes
   * `null` and clears it. A wiring without a promise tracks nothing. The settle clears the record
   * only for the very account it names, so a replaced lookup's late settle never touches a newer
   * record and a pending observation never settles through another account's owner. */
  begin(accountID: string | null, lookup: void | Promise<void>): void
}

export function useVerificationHandshake(): VerificationHandshake {
  const pendingFor = ref<string | null>(null)
  function begin(accountID: string | null, lookup: void | Promise<void>): void {
    pendingFor.value = null
    if (accountID === null || lookup === undefined) return
    pendingFor.value = accountID
    void Promise.resolve(lookup).finally(() => { if (pendingFor.value === accountID) pendingFor.value = null })
  }
  return { pendingFor, begin }
}